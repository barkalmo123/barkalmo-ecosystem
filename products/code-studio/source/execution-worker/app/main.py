"""Barkalmo's isolated WASI cloud runtime: C/C++, WAT, and multi-file project builds.

Only WASI modules are accepted. No host directories, sockets, environment variables,
or network capabilities are granted to guest code. This is an initial engine adapter,
not a claim that every language has a compiler/runtime in the worker yet.
"""
from __future__ import annotations

import os
import signal
import multiprocessing
import resource
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path, PurePosixPath
from threading import BoundedSemaphore, Lock
from typing import Any

import wasmtime
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .go_adapter import execute_go
from .rust_adapter import execute_rust

app = FastAPI(title="Barkalmo Isolated Runtime Worker", version="0.2.0")
_jobs: dict[str, dict[str, Any]] = {}
_jobs_lock = Lock()
MAX_SOURCE_BYTES = 128 * 1024
MAX_OUTPUT_BYTES = 128 * 1024
MAX_STDIN_BYTES = 64 * 1024
MAX_PROJECT_FILES = 100
MAX_PROJECT_BYTES = 2 * 1024 * 1024
MAX_FUEL = 100_000_000
MAX_MEMORY_BYTES = 384 * 1024 * 1024
JOB_TTL_SECONDS = 900
MAX_CONCURRENT_JOBS = 1
MAX_STORED_JOBS = 1000
_job_slots = BoundedSemaphore(MAX_CONCURRENT_JOBS)


class ProjectFile(BaseModel):
    path: str = Field(min_length=1, max_length=500)
    content: str = Field(max_length=256 * 1024)

    @field_validator("path")
    @classmethod
    def validate_relative_path(cls, value: str) -> str:
        if chr(92) in value or value.startswith("/") or chr(0) in value:
            raise ValueError("Project file paths must be relative POSIX paths.")
        parts = PurePosixPath(value).parts
        if not parts or any(part in {"", ".", ".."} for part in parts):
            raise ValueError("Project file paths cannot contain traversal segments.")
        return value


class JobRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    language: str = Field(min_length=1, max_length=80)
    source: str = Field(max_length=MAX_SOURCE_BYTES)
    stdin: str = Field(default="", max_length=MAX_STDIN_BYTES)
    filename: str | None = Field(default=None, max_length=240)
    files: list[ProjectFile] = Field(default_factory=list, max_length=MAX_PROJECT_FILES)
    owner_id: str | None = Field(default=None, max_length=128)
    limits: dict[str, Any] = Field(default_factory=dict)

    @field_validator("filename")
    @classmethod
    def validate_filename(cls, value: str | None) -> str | None:
        if value is None:
            return value
        return ProjectFile(path=value, content="").path


def _authorized(authorization: str | None) -> None:
    expected = os.environ.get("EXECUTION_GATEWAY_TOKEN", "")
    if not expected:
        raise HTTPException(status_code=503, detail="Worker authentication is not configured.")
    if authorization != f"Bearer {expected}":
        raise HTTPException(status_code=401, detail="Invalid worker credential.")


def _trim_file(path: Path) -> str:
    try:
        with path.open("rb") as stream:
            raw = stream.read(MAX_OUTPUT_BYTES + 1)
        truncated = len(raw) > MAX_OUTPUT_BYTES
        text = raw[:MAX_OUTPUT_BYTES].decode("utf-8", errors="replace")
        return text + ("\n[output truncated at 128 KiB]" if truncated else "")
    except FileNotFoundError:
        return ""


def _run_wasm(wasm_bytes: bytes, stdout_path: Path, stderr_path: Path, stdin_path: Path, memory_limit_bytes: int | None = MAX_MEMORY_BYTES) -> dict[str, Any]:
    started = time.monotonic()
    exit_code = 0
    status = "completed"
    message = ""
    config = wasmtime.Config()
    config.consume_fuel = True
    engine = wasmtime.Engine(config)
    store = wasmtime.Store(engine)
    store.set_fuel(MAX_FUEL)
    store.set_limits(memory_size=memory_limit_bytes if memory_limit_bytes is not None else -1, table_elements=10_000, instances=8, memories=4, tables=4)
    wasi = wasmtime.WasiConfig()
    wasi.argv = ["program.wasm"]
    wasi.stdin_file = str(stdin_path)
    wasi.stdout_file = str(stdout_path)
    wasi.stderr_file = str(stderr_path)
    store.set_wasi(wasi)
    try:
        module = wasmtime.Module(engine, wasm_bytes)
        linker = wasmtime.Linker(engine)
        linker.define_wasi()
        instance = linker.instantiate(store, module)
        exports = instance.exports(store)
        try:
            entry = exports["_start"]
        except KeyError as exc:
            raise ValueError("WASI module must export the _start entry point.") from exc
        entry(store)
    except wasmtime.ExitTrap as exc:
        # proc_exit is a distinct Wasmtime exception carrying the guest's exit code.
        exit_code = int(exc.code)
        status = "completed" if exit_code == 0 else "failed"
    except wasmtime.WasmtimeError as exc:
        raw_message = str(exc)
        marker = "Exited with i32 exit status "
        guest_exit_code = getattr(exc, "code", None)
        if not isinstance(guest_exit_code, int) and marker in raw_message:
            try:
                guest_exit_code = int(raw_message.split(marker, 1)[1].splitlines()[0].strip().split()[0])
            except (TypeError, ValueError, IndexError):
                guest_exit_code = None
        if isinstance(guest_exit_code, int):
            exit_code = guest_exit_code
            status = "completed" if exit_code == 0 else "failed"
        else:
            status = "failed"
            exit_code = 1
            message = raw_message[:4000]
    except Exception as exc:
        status = "failed"
        exit_code = 1
        message = str(exc)[:4000]
    return {
        "status": status, "stdout": _trim_file(stdout_path), "stderr": _trim_file(stderr_path),
        "compile_output": "", "exit_code": exit_code,
        "time_ms": round((time.monotonic() - started) * 1000, 2),
        "memory_kb": None, "artifacts": [], "message": message,
    }


def _execute_wat(source: str, stdin: str = "") -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="barkalmo-wasi-") as tmp:
        root = Path(tmp)
        try:
            wasm_bytes = wasmtime.wat2wasm(source)
        except Exception as exc:
            return {
                "status": "failed", "stdout": "", "stderr": "",
                "compile_output": str(exc)[:4000], "exit_code": 1,
                "time_ms": 0, "memory_kb": None, "artifacts": [],
                "message": "WAT compilation failed.",
            }
        stdin_path = root / "stdin.txt"
        stdin_path.write_text(stdin, encoding="utf-8")
        return _run_wasm(wasm_bytes, root / "stdout.txt", root / "stderr.txt", stdin_path)


def _compiler_limits() -> None:
    resource.setrlimit(resource.RLIMIT_CPU, (15, 16))
    resource.setrlimit(resource.RLIMIT_FSIZE, (64 * 1024 * 1024, 64 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_NOFILE, (512, 512))
    resource.setrlimit(resource.RLIMIT_AS, (3 * 1024 * 1024 * 1024, 3 * 1024 * 1024 * 1024))


def _execute_c_family(language: str, source: str, stdin: str = "", files: list[ProjectFile] | None = None, filename: str | None = None) -> dict[str, Any]:
    started = time.monotonic()
    compiler_name = "clang++" if language in {"cpp", "c++", "cxx"} else "clang"
    compiler = shutil.which(compiler_name)
    if not compiler:
        return {
            "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
            "exit_code": 127, "time_ms": 0, "memory_kb": None, "artifacts": [],
            "message": f"The managed WASI compiler {compiler_name} is not installed.",
        }
    with tempfile.TemporaryDirectory(prefix="barkalmo-compile-") as tmp:
        root = Path(tmp)
        wasm_path = root / "program.wasm"
        default_name = "main.cpp" if compiler_name == "clang++" else "main.c"
        source_name = filename or default_name
        source_path = root.joinpath(*PurePosixPath(source_name).parts)
        source_path.parent.mkdir(parents=True, exist_ok=True)
        source_path.write_text(source, encoding="utf-8")
        written_paths = {source_name}
        for project_file in files or []:
            if project_file.path in written_paths:
                return {
                    "status": "failed", "stdout": "", "stderr": "",
                    "compile_output": "", "exit_code": 1,
                    "time_ms": round((time.monotonic() - started) * 1000, 2),
                    "memory_kb": None, "artifacts": [],
                    "message": f"Duplicate project path: {project_file.path}",
                }
            written_paths.add(project_file.path)
            destination = root.joinpath(*PurePosixPath(project_file.path).parts)
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_text(project_file.content, encoding="utf-8")

        source_extensions = {".cpp", ".cc", ".cxx"} if compiler_name == "clang++" else {".c"}
        header_extensions = {".h", ".hpp", ".hh", ".hxx"}
        unsupported = [
            path for path in written_paths
            if Path(path).suffix.lower() not in source_extensions | header_extensions
        ]
        if unsupported:
            return {
                "status": "failed", "stdout": "", "stderr": "",
                "compile_output": "", "exit_code": 1,
                "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [],
                "message": "Unsupported C/C++ project file extension(s): " + ", ".join(unsupported[:8]),
            }
        source_paths = sorted(
            root.joinpath(*PurePosixPath(path).parts)
            for path in written_paths
            if Path(path).suffix.lower() in source_extensions
        )
        include_dirs = sorted({root, *(root.joinpath(*PurePosixPath(path).parts).parent for path in written_paths)})
        command = [
            compiler, "--target=wasm32-wasip1", "-O2", "-Wl,--strip-all",
            *(["-fno-exceptions"] if compiler_name == "clang++" else []),
            *(arg for directory in include_dirs for arg in ("-I", str(directory))),
            *(str(path) for path in source_paths), "-o", str(wasm_path)
        ]
        safe_env = {"PATH": "/opt/wasi-sdk/bin:/usr/local/bin:/usr/bin:/bin", "HOME": str(root), "TMPDIR": str(root), "LC_ALL": "C"}
        try:
            compiled = subprocess.run(command, cwd=root, env=safe_env, capture_output=True, text=True, timeout=20, check=False, preexec_fn=_compiler_limits)
        except subprocess.TimeoutExpired as exc:
            diagnostic = exc.stderr.decode("utf-8", errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or "")
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": diagnostic[:MAX_OUTPUT_BYTES],
                "exit_code": 124, "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [], "message": "Compilation exceeded the 20-second time limit.",
            }
        except Exception as exc:
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
                "exit_code": 1, "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [], "message": f"Compiler could not be started: {str(exc)[:1000]}",
            }
        compile_output = (compiled.stdout + compiled.stderr)[:MAX_OUTPUT_BYTES]
        if compiled.returncode != 0:
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": compile_output,
                "exit_code": compiled.returncode, "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [], "message": "C/C++ compilation failed.",
            }
        if not wasm_path.is_file() or wasm_path.stat().st_size > 64 * 1024 * 1024:
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": compile_output,
                "exit_code": 1, "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [],
                "message": "Compiler did not produce a valid WebAssembly module within the 64 MiB artifact limit.",
            }
        stdin_path = root / "stdin.txt"
        stdin_path.write_text(stdin, encoding="utf-8")
        result = _run_wasm(wasm_path.read_bytes(), root / "stdout.txt", root / "stderr.txt", stdin_path)
        result["compile_output"] = compile_output
        result["time_ms"] = round((time.monotonic() - started) * 1000, 2)
        return result

@app.middleware("http")
async def request_size_guard(request: Request, call_next):
    if request.url.path == "/v1/jobs" and request.method == "POST":
        length = request.headers.get("content-length")
        if length:
            try:
                declared_length = int(length)
            except ValueError:
                return JSONResponse(status_code=400, content={"error": "Invalid Content-Length header."})
            if declared_length < 0:
                return JSONResponse(status_code=400, content={"error": "Invalid Content-Length header."})
            if declared_length > MAX_PROJECT_BYTES + MAX_SOURCE_BYTES + MAX_STDIN_BYTES + 256 * 1024:
                return JSONResponse(status_code=413, content={"error": "Job request is too large."})
    return await call_next(request)


@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {"service": "Barkalmo Isolated Runtime Worker", "status": "online", "health": "/health"}


@app.api_route("/health", methods=["GET", "HEAD"])
async def health():
    return {
        "ok": True,
        "engine": "wasmtime-wasi",
        "supported_languages": ["wat", "c", "cpp", "go", "rust"],
        "max_concurrent_jobs": MAX_CONCURRENT_JOBS,
        "max_stored_jobs": MAX_STORED_JOBS,
        "max_source_bytes": MAX_SOURCE_BYTES,
        "max_output_bytes": MAX_OUTPUT_BYTES,
        "max_stdin_bytes": MAX_STDIN_BYTES,
        "max_project_files": MAX_PROJECT_FILES,
        "max_project_bytes": MAX_PROJECT_BYTES,
    }


def _job_child(send_conn, language: str, source: str, stdin: str, files: list[ProjectFile], filename: str | None):
    """Run one isolated job in its own process group so DELETE can kill the whole tree."""
    try:
        os.setsid()
        if language in {"wat", "webassembly-text"}:
            result = _execute_wat(source, stdin)
        elif language in {"go", "golang"}:
            result = execute_go(source, stdin, files, filename)
        elif language in {"rust", "rs"}:
            result = execute_rust(source, stdin, files, filename)
        else:
            result = _execute_c_family(language, source, stdin, files, filename)
        send_conn.send(result)
    except BaseException as exc:
        try:
            send_conn.send({"status":"failed","stdout":"","stderr":"","compile_output":"","exit_code":1,"time_ms":0,"memory_kb":None,"artifacts":[],"message":str(exc)[:4000]})
        except Exception:
            pass
    finally:
        send_conn.close()


@app.post("/v1/jobs")
async def create_job(payload: JobRequest, authorization: str | None = Header(default=None)):
    _authorized(authorization)
    if len(payload.source.encode("utf-8")) > MAX_SOURCE_BYTES:
        raise HTTPException(status_code=413, detail="Source exceeds the 128 KiB worker limit.")
    if len(payload.stdin.encode("utf-8")) > MAX_STDIN_BYTES:
        raise HTTPException(status_code=413, detail="Standard input exceeds the 64 KiB worker limit.")
    project_bytes = sum(len(item.content.encode("utf-8")) for item in payload.files)
    if project_bytes > MAX_PROJECT_BYTES:
        raise HTTPException(status_code=413, detail="Project files exceed the 2 MiB worker limit.")
    file_paths = [item.path for item in payload.files]
    if len(file_paths) != len(set(file_paths)) or (payload.filename and payload.filename in file_paths):
        raise HTTPException(status_code=422, detail="Project file paths must be unique and cannot replace the main source file.")
    language = payload.language.strip().lower()
    if language not in {"wat", "webassembly-text", "c", "cpp", "c++", "cxx", "go", "golang", "rust", "rs"}:
        raise HTTPException(status_code=422, detail="This worker supports C, C++, Go, Rust, and WAT. Other language adapters are not installed yet.")
    if not payload.owner_id or len(payload.owner_id.strip()) < 8:
        raise HTTPException(status_code=400, detail="A verified account owner is required for runtime jobs.")

    with _jobs_lock:
        now = time.time()
        expired = [key for key, item in _jobs.items() if now - item["created_at"] > JOB_TTL_SECONDS and item.get("status") != "running"]
        for key in expired:
            old = _jobs.pop(key, None)
            try:
                old.get("recv_conn") and old["recv_conn"].close()
            except Exception:
                pass
        active = sum(1 for item in _jobs.values() if item.get("status") == "running")
        if active >= MAX_CONCURRENT_JOBS:
            raise HTTPException(status_code=429, detail="The runtime worker is at capacity. Retry shortly.")
        while len(_jobs) >= MAX_STORED_JOBS:
            oldest = min((key for key,item in _jobs.items() if item.get("status") != "running"), key=lambda key: _jobs[key]["created_at"], default=None)
            if oldest is None:
                raise HTTPException(status_code=429, detail="The runtime job queue is full.")
            _jobs.pop(oldest, None)

        job_id = str(uuid.uuid4())
        process_context = multiprocessing.get_context("spawn")
        recv_conn, send_conn = process_context.Pipe(duplex=False)
        process = process_context.Process(
            target=_job_child,
            args=(send_conn, language, payload.source, payload.stdin, payload.files, payload.filename),
            name="barkalmo-job-" + job_id,
        )
        process.start()
        send_conn.close()
        # Wait briefly until the child has created its dedicated process group.
        # This closes the race where an immediate DELETE could arrive before setsid().
        group_deadline = time.monotonic() + 1.0
        while process.is_alive() and time.monotonic() < group_deadline:
            try:
                if os.getpgid(process.pid) == process.pid:
                    break
            except ProcessLookupError:
                break
            time.sleep(0.005)
        _jobs[job_id] = {
            "created_at": now, "owner_id": payload.owner_id, "status": "running",
            "process": process, "recv_conn": recv_conn,
        }
    return {"job_id": job_id, "status": "running"}


@app.get("/v1/jobs/{job_id}")
async def get_job(
    job_id: str,
    authorization: str | None = Header(default=None),
    x_barkalmo_owner_id: str | None = Header(default=None),
):
    _authorized(authorization)
    with _jobs_lock:
        job = _jobs.get(job_id)
        if not job or not x_barkalmo_owner_id or job.get("owner_id") != x_barkalmo_owner_id:
            raise HTTPException(status_code=404, detail="Runtime job was not found or has expired.")
        if job.get("status") == "running":
            conn = job.get("recv_conn")
            process = job.get("process")
            if conn and conn.poll():
                try:
                    result = conn.recv()
                except EOFError:
                    result = {"status":"failed","stdout":"","stderr":"","compile_output":"","exit_code":1,"time_ms":0,"memory_kb":None,"artifacts":[],"message":"Runtime worker exited without a result."}
                job.update(result)
                job["status"] = result.get("status", "failed")
                if process:
                    process.join(timeout=0.1)
                conn.close()
                job.pop("recv_conn", None)
                job.pop("process", None)
            elif process and not process.is_alive():
                process.join(timeout=0.1)
                job.update({"status":"failed","stdout":"","stderr":"","compile_output":"","exit_code":1,"time_ms":0,"memory_kb":None,"artifacts":[],"message":"Runtime worker exited before returning a result."})
                if conn:
                    conn.close()
                job.pop("recv_conn", None)
                job.pop("process", None)
        return {key: value for key, value in job.items() if key not in {"created_at", "owner_id", "process", "recv_conn"}}


@app.delete("/v1/jobs/{job_id}")
async def cancel_job(
    job_id: str,
    authorization: str | None = Header(default=None),
    x_barkalmo_owner_id: str | None = Header(default=None),
):
    _authorized(authorization)
    with _jobs_lock:
        job = _jobs.get(job_id)
        if not job or not x_barkalmo_owner_id or job.get("owner_id") != x_barkalmo_owner_id:
            raise HTTPException(status_code=404, detail="Runtime job was not found or has expired.")
        if job.get("status") == "running":
            process = job.get("process")
            if process and process.is_alive():
                try:
                    os.killpg(process.pid, signal.SIGTERM)
                    process.join(timeout=1.5)
                    if process.is_alive():
                        os.killpg(process.pid, signal.SIGKILL)
                        process.join(timeout=1.0)
                except ProcessLookupError:
                    if process.is_alive():
                        process.terminate()
                        process.join(timeout=1.0)
                        if process.is_alive():
                            process.kill()
                            process.join(timeout=1.0)
                    else:
                        process.join(timeout=0.2)
            conn = job.get("recv_conn")
            if conn:
                conn.close()
            job.update({"status":"cancelled","stdout":"","stderr":"","compile_output":"","exit_code":130,"time_ms":0,"memory_kb":None,"artifacts":[],"message":"Execution was terminated by the user."})
            job.pop("process", None)
            job.pop("recv_conn", None)
        return {"status": job.get("status", "cancelled"), "cancelled": job.get("status") == "cancelled"}

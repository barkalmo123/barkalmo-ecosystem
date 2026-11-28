from __future__ import annotations

import shutil
import subprocess
import tempfile
import time
from pathlib import Path, PurePosixPath
from typing import Any


def execute_rust(source: str, stdin: str = "", files: list[Any] | None = None,
                 filename: str | None = None) -> dict[str, Any]:
    """Compile Rust to WASI Preview 1 and execute it with Wasmtime."""
    from .main import MAX_OUTPUT_BYTES, _compiler_limits, _run_wasm

    started = time.monotonic()
    compiler = shutil.which("rustc")
    if not compiler:
        return {
            "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
            "exit_code": 127, "time_ms": 0, "memory_kb": None, "artifacts": [],
            "message": "The managed Rust compiler is not installed in this worker.",
        }

    entry = filename or "main.rs"
    entry_path = PurePosixPath(entry)
    if entry_path.suffix.lower() != ".rs" or any(part in {"", ".", ".."} for part in entry_path.parts):
        return {
            "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
            "exit_code": 1, "time_ms": 0, "memory_kb": None, "artifacts": [],
            "message": "Rust cloud jobs require a relative .rs entry file inside the project.",
        }

    with tempfile.TemporaryDirectory(prefix="barkalmo-rust-wasi-") as tmp:
        root = Path(tmp)
        (root / entry).parent.mkdir(parents=True, exist_ok=True)
        (root / entry).write_text(source, encoding="utf-8")
        paths = {entry}
        for item in files or []:
            path = PurePosixPath(item.path)
            if path.suffix.lower() != ".rs" or any(part in {"", ".", ".."} for part in path.parts):
                return {
                    "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
                    "exit_code": 1, "time_ms": round((time.monotonic() - started) * 1000, 2),
                    "memory_kb": None, "artifacts": [],
                    "message": "Rust cloud projects currently accept relative .rs source files only.",
                }
            if item.path in paths:
                return {
                    "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
                    "exit_code": 1, "time_ms": round((time.monotonic() - started) * 1000, 2),
                    "memory_kb": None, "artifacts": [], "message": "Duplicate project path: " + item.path,
                }
            paths.add(item.path)
            destination = root.joinpath(*path.parts)
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_text(item.content, encoding="utf-8")

        wasm = root / "program.wasm"
        env = {
            "PATH": "/usr/local/cargo/bin:/usr/local/rustup/toolchains/1.100.1-x86_64-unknown-linux-gnu/bin:/usr/local/bin:/usr/bin:/bin",
            "HOME": str(root), "TMPDIR": str(root), "CARGO_HOME": str(root / ".cargo"),
            "RUSTUP_HOME": "/usr/local/rustup",
            "LC_ALL": "C",
        }
        command = [
            compiler, "--edition=2021", "--target=wasm32-wasip1", "-O",
            "-C", "debuginfo=0",
            "-C", "link-arg=--initial-memory=16777216",
            "-C", "link-arg=--max-memory=402653184",
            str(root / entry), "-o", str(wasm),
        ]
        try:
            built = subprocess.run(
                command, cwd=root, env=env, capture_output=True, text=True,
                timeout=30, check=False, preexec_fn=_compiler_limits,
            )
        except subprocess.TimeoutExpired as exc:
            diagnostic = exc.stderr.decode("utf-8", errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or "")
            return {
                "status": "failed", "stdout": "", "stderr": "",
                "compile_output": diagnostic[:MAX_OUTPUT_BYTES], "exit_code": 124,
                "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [], "message": "Rust compilation exceeded 30 seconds.",
            }

        diagnostics = (built.stdout + built.stderr)[:MAX_OUTPUT_BYTES]
        if built.returncode != 0:
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": diagnostics,
                "exit_code": built.returncode, "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [], "message": "Rust WASI compilation failed.",
            }
        if not wasm.is_file() or wasm.stat().st_size > 64 * 1024 * 1024:
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": diagnostics,
                "exit_code": 1, "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [],
                "message": "Rust compiler did not produce a module within the 64 MiB artifact limit.",
            }

        stdin_path = root / "stdin.txt"
        stdin_path.write_text(stdin, encoding="utf-8")
        result = _run_wasm(wasm.read_bytes(), root / "stdout.txt", root / "stderr.txt", stdin_path, memory_limit_bytes=None)
        result["compile_output"] = diagnostics
        result["time_ms"] = round((time.monotonic() - started) * 1000, 2)
        return result

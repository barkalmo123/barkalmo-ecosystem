from __future__ import annotations

import shutil
import subprocess
import tempfile
import time
from pathlib import Path, PurePosixPath
from typing import Any



def execute_go(source: str, stdin: str = "", files: list[Any] | None = None,
               filename: str | None = None) -> dict[str, Any]:
    """Compile Go to WASI Preview 1 and run it in the Wasmtime sandbox."""
    from .main import MAX_OUTPUT_BYTES, _compiler_limits, _run_wasm

    started = time.monotonic()
    compiler = shutil.which("go")
    if not compiler:
        return {
            "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
            "exit_code": 127, "time_ms": 0, "memory_kb": None, "artifacts": [],
            "message": "The managed Go compiler is not installed in this worker.",
        }

    with tempfile.TemporaryDirectory(prefix="barkalmo-go-wasi-") as tmp:
        root = Path(tmp)
        entry = filename or "main.go"
        if Path(entry).suffix.lower() != ".go" or len(PurePosixPath(entry).parts) != 1:
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
                "exit_code": 1, "time_ms": 0, "memory_kb": None, "artifacts": [],
                "message": "Go cloud jobs require a root-level .go entry file.",
            }

        paths = {entry}
        (root / entry).write_text(source, encoding="utf-8")
        for item in files or []:
            if Path(item.path).suffix.lower() != ".go" or len(PurePosixPath(item.path).parts) != 1:
                return {
                    "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
                    "exit_code": 1, "time_ms": round((time.monotonic() - started) * 1000, 2),
                    "memory_kb": None, "artifacts": [],
                    "message": "Go cloud projects currently accept only root-level .go files.",
                }
            if item.path in paths:
                return {
                    "status": "failed", "stdout": "", "stderr": "", "compile_output": "",
                    "exit_code": 1, "time_ms": round((time.monotonic() - started) * 1000, 2),
                    "memory_kb": None, "artifacts": [], "message": "Duplicate project path: " + item.path,
                }
            paths.add(item.path)
            (root / item.path).write_text(item.content, encoding="utf-8")

        wasm = root / "program.wasm"
        env = {
            "PATH": "/usr/local/go/bin:/usr/local/bin:/usr/bin:/bin",
            "HOME": str(root), "TMPDIR": str(root), "GOCACHE": str(root / ".gocache"),
            "GOTOOLCHAIN": "local", "GOOS": "wasip1", "GOARCH": "wasm",
            "CGO_ENABLED": "0", "GO111MODULE": "off", "GOPROXY": "off",
            "GOSUMDB": "off", "LC_ALL": "C",
        }
        command = [compiler, "build", "-trimpath", "-buildvcs=false", "-o", str(wasm), *sorted(paths)]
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
                "memory_kb": None, "artifacts": [], "message": "Go compilation exceeded 30 seconds.",
            }

        diagnostics = (built.stdout + built.stderr)[:MAX_OUTPUT_BYTES]
        if built.returncode != 0:
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": diagnostics,
                "exit_code": built.returncode, "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [], "message": "Go WASI compilation failed.",
            }
        if not wasm.is_file() or wasm.stat().st_size > 64 * 1024 * 1024:
            return {
                "status": "failed", "stdout": "", "stderr": "", "compile_output": diagnostics,
                "exit_code": 1, "time_ms": round((time.monotonic() - started) * 1000, 2),
                "memory_kb": None, "artifacts": [],
                "message": "Go compiler did not produce a module within the 64 MiB artifact limit.",
            }

        stdin_path = root / "stdin.txt"
        stdin_path.write_text(stdin, encoding="utf-8")
        result = _run_wasm(wasm.read_bytes(), root / "stdout.txt", root / "stderr.txt", stdin_path)
        result["compile_output"] = diagnostics
        result["time_ms"] = round((time.monotonic() - started) * 1000, 2)
        return result

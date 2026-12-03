import asyncio
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from app.main import MAX_OUTPUT_BYTES, JobRequest, _execute_c_family, _execute_wat, _trim_file, cancel_job, create_job, get_job, health, root
from app.go_adapter import execute_go
from app.rust_adapter import execute_rust


class WasiExecutionTests(unittest.TestCase):
    def test_empty_wasi_entrypoint_completes(self):
        result = _execute_wat('(module (func (export "_start")))')

        self.assertEqual(result["status"], "completed")
        self.assertEqual(result["exit_code"], 0)
        self.assertEqual(result["stdout"], "")

    @unittest.skipUnless(shutil.which("go"), "Go toolchain is not installed in this test environment")
    def test_go_program_compiles_and_runs(self):
        result = execute_go('package main\nimport "fmt"\nfunc main() { fmt.Println("hello from Go") }')
        self.assertEqual(result["status"], "completed", result["compile_output"] + result["message"])
        self.assertIn("hello from Go", result["stdout"])

    @unittest.skipUnless(shutil.which("rustc"), "Rust toolchain is not installed in this test environment")
    def test_rust_program_compiles_and_runs(self):
        result = execute_rust('fn main() { println!("hello from Rust"); }')
        self.assertEqual(result["status"], "completed", result["compile_output"] + result["message"])
        self.assertIn("hello from Rust", result["stdout"])

    def test_invalid_wat_returns_diagnostic(self):
        result = _execute_wat("(module (func")

        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["exit_code"], 1)
        self.assertTrue(result["message"])

    def test_missing_wasi_entrypoint_returns_diagnostic(self):
        result = _execute_wat("(module)")

        self.assertEqual(result["status"], "failed")
        self.assertIn("_start", result["message"])

    def test_nonzero_wasi_exit_is_preserved(self):
        source = '(module (import "wasi_snapshot_preview1" "proc_exit" (func $exit (param i32))) (func (export "_start") i32.const 7 call $exit) (memory (export "memory") 1))'
        result = _execute_wat(source)

        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["exit_code"], 7, result["message"])

    @unittest.skipUnless(shutil.which("clang"), "WASI SDK clang is not installed in this test environment")
    def test_c_program_compiles_and_runs(self):
        result = _execute_c_family("c", '#include <stdio.h>\nint main(void) { puts("hello from C"); return 0; }')
        self.assertEqual(result["status"], "completed", result["compile_output"] + result["message"])
        self.assertEqual(result["stdout"].strip(), "hello from C")

    @unittest.skipUnless(shutil.which("clang"), "WASI SDK clang is not installed in this test environment")
    def test_c_program_receives_standard_input(self):
        source = "\\n".join([
            "#include <stdio.h>",
            "int main(void) { char value[32] = {0}; if (!fgets(value, sizeof(value), stdin)) return 2; printf(\\"received:%s\\", value); return 0; }",
        ])
        result = _execute_c_family("c", source, "hello from stdin\n")
        self.assertEqual(result["status"], "completed", result["compile_output"] + result["message"])
        self.assertEqual(result["stdout"].strip(), "received:hello from stdin")

    @unittest.skipUnless(shutil.which("clang++"), "WASI SDK clang++ is not installed in this test environment")
    def test_cpp_program_compiles_and_runs(self):
        source = "\\n".join(["#include <stdio.h>", "int main(void) { puts(\\"hello from C++\\"); return 0; }"])
        result = _execute_c_family("cpp", source)
        self.assertEqual(result["status"], "completed", result["compile_output"] + result["message"])
        self.assertEqual(result["stdout"].strip(), "hello from C++")


    @unittest.skipUnless(shutil.which("clang"), "WASI SDK clang is not installed in this test environment")
    def test_c_project_compiles_multiple_sources_and_headers(self):
        from app.main import ProjectFile
        source = '#include "math.h"\n#include <stdio.h>\nint main(void) { printf("%d\\n", add(19, 23)); return 0; }'
        files = [
            ProjectFile(path="src/math.h", content="int add(int left, int right);\n"),
            ProjectFile(path="src/math.c", content='#include "math.h"\nint add(int left, int right) { return left + right; }\n'),
        ]
        result = _execute_c_family("c", source, files=files, filename="src/main.c")
        self.assertEqual(result["status"], "completed", result["compile_output"] + result["message"])
        self.assertEqual(result["stdout"].strip(), "42")

    def test_project_file_rejects_unsafe_paths(self):
        for path in ("../escape.c", "/absolute.c", "folder/../../escape.c", "folder\\\\escape.c"):
            with self.subTest(path=path):
                with self.assertRaises(ValidationError):
                    JobRequest(language="c", source="int main(void) { return 0; }", files=[{"path": path, "content": ""}])

    def test_job_request_caps_project_file_count(self):
        with self.assertRaises(ValidationError):
            JobRequest(language="c", source="", files=[{"path": f"f{i}.h", "content": ""} for i in range(101)])

    def test_output_reader_does_not_return_unbounded_output(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "stdout.txt"
            output.write_bytes(b"x" * (MAX_OUTPUT_BYTES + 100))
            result = _trim_file(output)

        self.assertLessEqual(len(result), MAX_OUTPUT_BYTES + 40)
        self.assertIn("output truncated", result)


class WorkerApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_worker_rejects_invalid_token(self):
        payload = JobRequest(language="wat", source='(module (func (export "_start")))', owner_id="verified-account-uuid")
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": "test-secret"}):
            with self.assertRaises(HTTPException) as raised:
                await create_job(payload, authorization="Bearer wrong")
        self.assertEqual(raised.exception.status_code, 401)

    async def test_worker_rejects_unconfigured_authentication(self):
        payload = JobRequest(language="wat", source='(module (func (export "_start")))', owner_id="verified-account-uuid")
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": ""}):
            with self.assertRaises(HTTPException) as raised:
                await create_job(payload, authorization="Bearer test-secret")
        self.assertEqual(raised.exception.status_code, 503)

    async def test_unsupported_language_is_explicitly_rejected(self):
        payload = JobRequest(language="python", source="print('hello')", owner_id="verified-account-uuid")
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": "test-secret"}):
            with self.assertRaises(HTTPException) as raised:
                await create_job(payload, authorization="Bearer test-secret")
        self.assertEqual(raised.exception.status_code, 422)

    async def _wait_for_job(self, job_id, owner="verified-account-uuid"):
        for _ in range(100):
            result = await get_job(job_id, authorization="Bearer test-secret", x_barkalmo_owner_id=owner)
            if result.get("status") in {"completed", "failed", "cancelled"}:
                return result
            await asyncio.sleep(0.02)
        self.fail("Runtime job did not finish within the test deadline.")

    async def test_job_result_can_be_retrieved_after_submission(self):
        payload = JobRequest(language="wat", source='(module (func (export "_start")))', owner_id="verified-account-uuid")
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": "test-secret"}):
            submitted = await create_job(payload, authorization="Bearer test-secret")
            self.assertEqual(submitted["status"], "running")
            result = await self._wait_for_job(submitted["job_id"])
        self.assertEqual(result["status"], "completed")
        self.assertEqual(result["exit_code"], 0)

    async def test_running_job_can_be_cancelled_and_owner_is_enforced(self):
        payload = JobRequest(
            language="wat",
            source='(module (func (export "_start") (loop $forever br $forever)))',
            owner_id="verified-account-uuid",
        )
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": "test-secret"}):
            submitted = await create_job(payload, authorization="Bearer test-secret")
            self.assertEqual(submitted["status"], "running")
            with self.assertRaises(HTTPException) as raised:
                await cancel_job(submitted["job_id"], authorization="Bearer test-secret", x_barkalmo_owner_id="another-account-uuid")
            self.assertEqual(raised.exception.status_code, 404)
            cancelled = await cancel_job(submitted["job_id"], authorization="Bearer test-secret", x_barkalmo_owner_id="verified-account-uuid")
            self.assertTrue(cancelled["cancelled"])
            result = await get_job(submitted["job_id"], authorization="Bearer test-secret", x_barkalmo_owner_id="verified-account-uuid")
        self.assertEqual(result["status"], "cancelled")


    async def test_health_endpoint_reports_supported_runtime_languages(self):
        response = await health()
        self.assertTrue(response["ok"])
        self.assertIn("cpp", response["supported_languages"])
        self.assertIn("rust", response["supported_languages"])

    async def test_root_endpoint_reports_service_identity(self):
        response = await root()
        self.assertEqual(response["service"], "Barkalmo Isolated Runtime Worker")
        self.assertEqual(response["status"], "online")

    async def test_job_result_is_not_visible_to_another_account(self):
        payload = JobRequest(language="wat", source='(module (func (export "_start")))', owner_id="verified-account-uuid")
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": "test-secret"}):
            submitted = await create_job(payload, authorization="Bearer test-secret")
            with self.assertRaises(HTTPException) as raised:
                await get_job(submitted["job_id"], authorization="Bearer test-secret", x_barkalmo_owner_id="another-account-uuid")
            await cancel_job(submitted["job_id"], authorization="Bearer test-secret", x_barkalmo_owner_id="verified-account-uuid")
        self.assertEqual(raised.exception.status_code, 404)

    async def test_worker_rejects_aggregate_project_size_over_limit(self):
        payload = JobRequest(
            language="c",
            source="int main(void) { return 0; }",
            owner_id="verified-account-uuid",
            files=[{"path": f"part{i}.h", "content": "x" * (256 * 1024)} for i in range(9)],
        )
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": "test-secret"}):
            with self.assertRaises(HTTPException) as raised:
                await create_job(payload, authorization="Bearer test-secret")
        self.assertEqual(raised.exception.status_code, 413)

    async def test_worker_rejects_duplicate_project_paths(self):
        payload = JobRequest(
            language="c",
            source="int main(void) { return 0; }",
            owner_id="verified-account-uuid",
            files=[{"path": "shared.h", "content": ""}, {"path": "shared.h", "content": ""}],
        )
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": "test-secret"}):
            with self.assertRaises(HTTPException) as raised:
                await create_job(payload, authorization="Bearer test-secret")
        self.assertEqual(raised.exception.status_code, 422)

    async def test_worker_returns_retryable_capacity_error(self):
        payload = JobRequest(language="wat", source='(module (func (export "_start")))', owner_id="verified-account-uuid")
        with patch.dict(os.environ, {"EXECUTION_GATEWAY_TOKEN": "test-secret"}):
            with patch("app.main._jobs", {"busy-job": {"status": "running", "created_at": 0}}):
                with self.assertRaises(HTTPException) as raised:
                    await create_job(payload, authorization="Bearer test-secret")
        self.assertEqual(raised.exception.status_code, 429)
        self.assertIn("capacity", raised.exception.detail.lower())


if __name__ == "__main__":
    unittest.main()

# Barkalmo isolated execution worker

This is the first concrete adapter for Barkalmo's provider-neutral runtime gateway.

## Current support

- **C and C++** compile through the pinned WASI SDK 34 toolchain, then execute under Wasmtime/WASI. Multi-file projects with nested source/header paths are supported.
- **WAT / WebAssembly Text** source compiled with Wasmtime and executed as WASI.
- Fuel and linear-memory limits are enforced by Wasmtime.
- C/C++ compiler subprocesses use argument arrays, a sanitized environment, a 20-second wall timeout, CPU/address-space/file-size/file-descriptor limits, and a 64 MiB output-module cap.
- Guest modules receive no preopened host directories, host environment, or network sockets.
- C/C++ jobs accept up to 100 project files and 2 MiB of additional file content; paths are relative, traversal-safe, and limited to C/C++ source/header extensions. Standard input is capped at 64 KiB; output is capped and job records expire after 15 minutes.
- Synchronous Wasmtime work runs in a threadpool, not on the ASGI event loop.
- At most two jobs execute concurrently per worker instance; excess submissions receive HTTP 429 and can be retried.
- Job records are capped at 1,000 per instance, and output files are read through a fixed-size buffer to avoid unbounded result reads.

This is deliberately not advertised as support for all 65 catalogue languages. C/C++ and WAT are the currently implemented worker adapters; other languages need a verified compiler/runtime adapter and conformance tests before being enabled.

## Local run

```sh
docker build -t barkalmo-runtime-worker .
docker run --rm -p 10000:10000 -e EXECUTION_GATEWAY_TOKEN='replace-with-a-long-random-secret' barkalmo-runtime-worker
```

Health check: `GET /health`. It reports the supported language list, source/output caps, and per-instance concurrency limit.

The API accepts `POST /v1/jobs` with a bearer token and JSON containing `language: "c"`, `"cpp"`, or `"wat"`, source code, optional `stdin` text (maximum 64 KiB), and optional `filename` plus `files: [{path, content}]` for multi-file C/C++ builds. It returns a job ID; `GET /v1/jobs/{job_id}` returns the completed result.

## Render

Create a private/secured web service from this directory using its Dockerfile. Set `EXECUTION_GATEWAY_TOKEN` to a long random secret. Configure the Barkalmo API with the same value in `BARKALMO_EXECUTION_GATEWAY_TOKEN`, and set `BARKALMO_EXECUTION_GATEWAY_URL` to the worker's HTTPS origin.

Do not expose this worker without the bearer token. Keep one instance while job state is held in process memory. A later queue-backed implementation should move job state to durable shared storage before horizontal scaling.

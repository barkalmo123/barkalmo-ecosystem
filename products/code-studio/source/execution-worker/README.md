# Barkalmo isolated execution worker

This is the isolated, provider-neutral execution worker used by Code Studio through the authenticated Ecosystem runtime gateway.

## Verified language adapters

- **C and C++** compile through the pinned WASI SDK 34 toolchain, then execute under Wasmtime/WASI. Multi-file projects with nested source/header paths are supported.
- **Go** compiles to WASI Preview 1 and executes under Wasmtime. The current adapter accepts root-level `.go` project files.
- **Rust** compiles to `wasm32-wasip1` and executes under Wasmtime. The current adapter accepts relative `.rs` source files, including nested module paths.
- **WAT / WebAssembly Text** is compiled with Wasmtime and executed as WASI.

The `GET /health` response is the runtime source of truth for the enabled language identifiers: `wat`, `c`, `cpp`, `go`, and `rust`. This is not support for all 65 languages in the Code Studio catalogue; other languages must remain disabled for managed cloud execution until a compiler/runtime adapter and conformance tests are added.

## Isolation and limits

- Guest WASI modules receive no preopened host directories, host environment, or network sockets.
- Wasmtime fuel and linear-memory limits are applied to WASI guest execution.
- Compiler subprocesses use argument arrays, a sanitized environment, CPU/address-space/file-size/file-descriptor limits, and bounded wall-clock timeouts (20 seconds for C/C++; 30 seconds for Go/Rust).
- C/C++ projects support up to 100 relative, traversal-safe source/header files and 2 MiB of additional file content. Go currently accepts root-level `.go` files; Rust accepts relative `.rs` files.
- Standard input is capped at 64 KiB; source and output are bounded. Job records expire after 15 minutes.
- Runtime work is isolated in a child process. The worker is configured for **one concurrent job per instance**; excess submissions receive HTTP 429 and can be retried.
- Job records are held in process memory and capped at 1,000 per instance. Keep one instance while this storage model is used; move job state to durable shared storage before horizontal scaling.

## Local run

```sh
docker build -t barkalmo-runtime-worker .
docker run --rm -p 10000:10000 -e EXECUTION_GATEWAY_TOKEN='replace-with-a-long-random-secret' barkalmo-runtime-worker
```

Health check: `GET /health`. It reports the enabled language list, source/output caps, and per-instance concurrency limit.

The API accepts `POST /v1/jobs` with a bearer token and JSON containing a supported language, source code, optional `stdin`, and optional `filename` plus `files: [{path, content}]`. It returns a job ID. `GET /v1/jobs/{job_id}` retrieves the result and `DELETE /v1/jobs/{job_id}` cancels an active job. Both retrieval and cancellation require the authenticated gateway's owner ID; jobs cannot be read or cancelled by another account.

## Render and gateway configuration

Set `EXECUTION_GATEWAY_TOKEN` on the worker to a long random secret. Configure the Ecosystem API with the same value in `BARKALMO_EXECUTION_GATEWAY_TOKEN`, and set `BARKALMO_EXECUTION_GATEWAY_URL` to the worker's HTTPS origin.

The worker requires its bearer token even though its Render endpoint is network-reachable. Never remove this authentication check or expose the token to browser code. Code Studio users must submit and retrieve jobs through the authenticated Ecosystem API; browser clients must never call the worker directly.

Because job state is in process memory, keep one instance until durable shared job storage is implemented and tested.

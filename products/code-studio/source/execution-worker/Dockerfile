FROM golang:1.24-alpine AS go-toolchain

FROM rust:1.100.0-slim AS rust-toolchain
RUN rustup target add wasm32-wasip1

FROM python:3.12-slim

COPY --from=go-toolchain /usr/local/go /usr/local/go
COPY --from=rust-toolchain /usr/local/cargo /usr/local/cargo
COPY --from=rust-toolchain /usr/local/rustup /usr/local/rustup

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    WASI_SDK_PATH=/opt/wasi-sdk \
    CARGO_HOME=/usr/local/cargo \
    RUSTUP_HOME=/usr/local/rustup \
    PATH="/usr/local/cargo/bin:/usr/local/go/bin:/opt/wasi-sdk/bin:${PATH}"

ARG WASI_SDK_VERSION=34.0
ARG WASI_SDK_SHA256=b761e3a0721dbae9c09a0059e5fdb2bf917d1b4a8a7b430fb3b5aafb0984b2c4

WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl tar \
    && rm -rf /var/lib/apt/lists/* \
    && curl --fail --location --retry 3 \
       "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-34/wasi-sdk-${WASI_SDK_VERSION}-x86_64-linux.tar.gz" \
       --output /tmp/wasi-sdk.tar.gz \
    && echo "${WASI_SDK_SHA256}  /tmp/wasi-sdk.tar.gz" | sha256sum --check --status \
    && mkdir -p /opt/wasi-sdk \
    && tar -xzf /tmp/wasi-sdk.tar.gz --strip-components=1 -C /opt/wasi-sdk \
    && rm /tmp/wasi-sdk.tar.gz

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY tests ./tests
RUN go version \
    && rustc --version \
    && test -d "$(rustc --print target-libdir --target wasm32-wasip1)" \
    && printf 'fn main() { println!("rust wasi ok"); }\n' > /tmp/rust-smoke.rs \
    && rustc --edition=2021 --target=wasm32-wasip1 -O /tmp/rust-smoke.rs -o /tmp/rust-smoke.wasm \
    && test -s /tmp/rust-smoke.wasm \
    && mkdir -p /tmp/rust-smoke/src \
    && printf 'pub fn message() -> String { String::from("nested rust module ok") }\n' > /tmp/rust-smoke/src/message.rs \
    && printf '#[path="src/message.rs"] mod message; fn main() { println!("{}", message::message()); }\n' > /tmp/rust-smoke/main.rs \
    && rustc --edition=2021 --target=wasm32-wasip1 -O /tmp/rust-smoke/main.rs -o /tmp/rust-smoke-nested.wasm \
    && test -s /tmp/rust-smoke-nested.wasm \
    && mkdir -p /tmp/go-smoke \
    && printf 'package main\nfunc main() { println(message()) }\n' > /tmp/go-smoke/main.go \
    && printf 'package main\nfunc message() string { return "multi-file go ok" }\n' > /tmp/go-smoke/helper.go \
    && (cd /tmp/go-smoke && GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 GO111MODULE=off GOPROXY=off go build -o /tmp/go-smoke.wasm main.go helper.go) \
    && test -s /tmp/go-smoke.wasm \
    && /opt/wasi-sdk/bin/clang --version \
    && /opt/wasi-sdk/bin/clang++ --version \
    && python -m unittest discover -s tests -v
USER 10001:10001
EXPOSE 10000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "10000", "--workers", "1"]

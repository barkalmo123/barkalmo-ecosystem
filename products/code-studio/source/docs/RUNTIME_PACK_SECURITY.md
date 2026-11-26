# Managed runtime pack release policy

This document defines the next runtime-delivery milestone. The machine-readable planning catalogue is [manifest.json](../runtime-packs/manifest.json).

## Non-negotiable installation gate

A runtime pack is **not installable** until all of these fields are committed for a specific release:

- Exact semantic version and immutable upstream asset URL.
- Target OS and CPU architecture.
- SHA-256 digest obtained from the publisher's release metadata or a separately authenticated publisher checksum.
- Expected executable paths and a version probe.
- Licence and redistribution review.
- A passing smoke/conformance test for the exact platform artifact.

A moving `latest` URL, an unpinned GitHub release asset, TLS alone, or a checksum fetched from the same untrusted mirror is not sufficient. Missing or malformed digests must fail closed. Never silently fall back to a host-installed runtime after a managed install fails.

## Install transaction

1. Download to a temporary file with HTTPS-only redirects and a strict size limit.
2. Verify SHA-256 before extraction.
3. Inspect archive entries and reject absolute paths, parent traversal, links escaping the staging directory, and unexpected top-level layouts.
4. Extract into a versioned staging directory under Barkalmo's application data folder.
5. Verify expected executable files and run a bounded version probe.
6. Atomically activate the new version; retain the previous working version until activation succeeds.
7. Record installed version, digest, platform, install time, and manifest schema version.
8. Support repair, rollback, and uninstall without touching system-wide runtimes.

## First supported pack wave

The manifest tracks Node.js, CPython, Temurin JDK, Go, Rust, .NET, PHP, Ruby, R, and GCC. Windows, Linux, and macOS x64/ARM64 are targets, not current availability claims. Each platform asset must be independently pinned and tested. A runtime marked planned must remain disabled in the Run menu.

## Current repository state

The existing native pack installer has Windows-only entries and verifies expected files plus staged activation/rollback. It does **not yet** verify publisher SHA-256 digests or archive path safety. The manifest intentionally contains null digests and is not consumed by the installer yet. Do not present these entries as ready-to-install packs. The next implementation step is to populate one platform's immutable release assets and trusted digests, then wire the fail-closed verifier before adding more platforms.

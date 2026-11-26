# Language Runtime Coverage Plan

Barkalmo targets 60+ runnable languages. A language is not marked **Ready** merely because Monaco can highlight its syntax or because an executable name exists on PATH. Each runtime must pass install, version, compile/execute, stdout/stderr, timeout, and representative project tests on the target operating system.

## Runtime states

- **Browser-ready (implemented, needs automated smoke-test coverage):** runs in a browser using a Web Worker or WebAssembly runtime.
- **Native executor (implemented, platform/toolchain dependent):** has an execution path in `src-tauri/src/executor.rs`; availability depends on the required local compiler/interpreter.
- **Planned:** editor/runtime metadata or execution adapter is not yet complete. Do not show a Run action as available until an engine is installed and verified.
- **Specialized:** requires a database server, vendor SDK, hardware toolchain, or application host; it cannot be truthfully represented as a generic single-file interpreter.

## Current browser execution

| Language | Engine | Current state | Important constraints |
|---|---|---|---|
| JavaScript | Isolated Web Worker | Browser-ready | Browser APIs are not available in the worker |
| TypeScript | TypeScript transpiler + Web Worker | Browser-ready | Transpilation is not full project type-check/build |
| Python | Pyodide / WebAssembly worker | Browser-ready | Not every native extension/package is supported |
| SQL (SQLite) | sql.js / WebAssembly | Browser-ready | In-memory database; PostgreSQL/MySQL syntax is not implied |
| HTML | Sandboxed preview tab | Preview | Preview is not a server-side web host |
| CSS | Sandboxed preview tab | Preview | Preview is not a compiler |

## Current cloud execution paths

| Language | Engine | Current state | Important constraints |
|---|---|---|---|
| C | WASI SDK 34 + Wasmtime | Cloud worker adapter | Multi-file C projects; no host filesystem or network; worker must be deployed and configured |
| C++ | WASI SDK 34 + Wasmtime | Cloud worker adapter | Multi-file C++ projects; no host filesystem or network; worker must be deployed and configured |
| WAT | Wasmtime | Cloud worker adapter | WASI `_start` modules only |

## Current native execution paths

These languages have dispatch paths in the Tauri executor. They still require platform-specific smoke tests and installed toolchains; the presence of a dispatch path is not a guarantee that every source file or dependency will work.

| Language | Native engine |
|---|---|
| Python | CPython |
| JavaScript | Node.js |
| TypeScript | tsx / ts-node |
| Java | JDK |
| C | GCC / Clang |
| C++ | G++ / Clang++ |
| C# | .NET SDK |
| Go | Go toolchain |
| Rust | rustc |
| PHP | PHP CLI |
| Ruby | Ruby |
| Kotlin | kotlinc + JDK |
| Swift | Swift compiler |
| Dart | Dart SDK |
| R | Rscript |
| VBA / VBScript | Windows Script Host compatibility conversion |

Cloud worker project inputs support relative nested source/header files (up to 100 files and 2 MiB total additional content). The API broker validates and forwards those files; the worker independently validates paths and file types before compilation. This does not enable other language adapters.

## 60+ language target matrix

The following is the planned coverage catalogue, not a claim that every row is already executable. Multiple languages share toolchains, but each still needs its own compile/run adapter and conformance tests.

| # | Language | Preferred engine family | State |
|---:|---|---|---|
| 1 | Python | CPython / Pyodide | Browser + native path |
| 2 | JavaScript | Node.js / Web Worker | Browser + native path |
| 3 | TypeScript | TypeScript + Node.js | Browser + native path |
| 4 | Java | OpenJDK | Native path |
| 5 | C | GCC / Clang | Native path |
| 6 | C++ | GCC / Clang | Native path |
| 7 | C# | .NET SDK | Native path |
| 8 | Go | Go | Native path |
| 9 | Rust | rustc / Cargo | Native path |
| 10 | PHP | PHP CLI | Native path |
| 11 | Ruby | Ruby | Native path |
| 12 | Kotlin | Kotlin/JVM | Native path |
| 13 | Swift | Swift | Native path |
| 14 | Dart | Dart SDK | Native path |
| 15 | R | R | Native path |
| 16 | VBA | Windows Office / host integration | Limited compatibility path |
| 17 | VBScript | Windows Script Host | Native path |
| 18 | Bash | Bash | Planned |
| 19 | PowerShell | PowerShell 7 | Planned |
| 20 | Perl | Perl | Planned |
| 21 | Lua | LuaJIT / Lua | Planned |
| 22 | Julia | Julia | Planned |
| 23 | MATLAB | MATLAB Runtime / licensed MATLAB | Specialized |
| 24 | Stata | Stata executable / license | Specialized |
| 25 | Fortran | GNU Fortran / LLVM Flang | Planned |
| 26 | Objective-C | Clang + Apple frameworks where required | Planned |
| 27 | Scala | Scala CLI / JVM | Planned |
| 28 | Groovy | Groovy / JVM | Planned |
| 29 | Clojure | Clojure CLI / JVM | Planned |
| 30 | F# | .NET SDK | Planned |
| 31 | Visual Basic .NET | .NET SDK | Planned |
| 32 | Elixir | BEAM / Elixir | Planned |
| 33 | Erlang | BEAM / Erlang/OTP | Planned |
| 34 | Haskell | GHC | Planned |
| 35 | OCaml | OCaml toolchain | Planned |
| 36 | Scheme | Racket / Guile implementation | Planned |
| 37 | Racket | Racket | Planned |
| 38 | Common Lisp | SBCL / implementation selector | Planned |
| 39 | Prolog | SWI-Prolog | Planned |
| 40 | Ada | GNAT | Planned |
| 41 | COBOL | GnuCOBOL | Planned |
| 42 | x86-64 Assembly | NASM + platform linker | Planned |
| 43 | WebAssembly Text (WAT) | WABT / Wasmtime | Planned |
| 44 | Zig | Zig | Planned |
| 45 | Nim | Nim + C toolchain | Planned |
| 46 | Crystal | Crystal + LLVM | Planned |
| 47 | D | DMD / LDC | Planned |
| 48 | Pascal | Free Pascal | Planned |
| 49 | Delphi Object Pascal | Free Pascal-compatible subset / Delphi tooling | Specialized |
| 50 | Solidity | solc + local EVM | Specialized |
| 51 | SQL (SQLite) | sql.js / SQLite | Browser-ready |
| 52 | PostgreSQL SQL | PostgreSQL server / psql | Specialized |
| 53 | MySQL SQL | MySQL server / client | Specialized |
| 54 | MariaDB SQL | MariaDB server / client | Specialized |
| 55 | T-SQL | SQL Server / compatible engine | Specialized |
| 56 | PL/SQL | Oracle Database | Specialized |
| 57 | HTML | Browser preview | Preview |
| 58 | CSS | Browser preview | Preview |
| 59 | JSX | TypeScript/Babel + browser preview | Planned |
| 60 | TSX | TypeScript/Babel + browser preview | Planned |
| 61 | CoffeeScript | CoffeeScript compiler + Node.js | Planned |
| 62 | GDScript | Godot Engine | Specialized |
| 63 | CUDA C++ | NVIDIA CUDA toolkit + GPU | Specialized |
| 64 | OpenCL C | OpenCL SDK + compatible device | Specialized |

## Reliability requirements before a language is marked Ready

1. **Versioned manifests:** pin supported runtime versions, artifact URLs, hashes/signatures, platform/architecture and license notes. Never install an arbitrary latest binary without validation.
2. **Install transaction:** download to a temporary location, verify checksum/signature, extract safely, run version and smoke tests, then atomically mark the runtime installed. Failed installs roll back and retain actionable logs.
3. **Runtime health:** detect executable path and version, compile/run a known minimal program, and distinguish missing toolchain, broken toolchain, compile error, runtime error, timeout and user-code exit.
4. **Project-aware builds:** preserve folder structure, resolve dependencies from a project manifest, support multiple source files, and keep generated artifacts in a project build directory.
5. **Process controls:** bounded execution time/output, process-tree termination, safe temporary directories, stdin support, and clear warnings that local native code has the user's OS permissions.
6. **Offline behavior:** cache verified runtime installers and packages where licenses permit; show offline-ready status. A runtime not cached cannot be promised to install without network access.
7. **Conformance suite:** per-language Hello World, standard input, non-zero exit, compile failure, Unicode, multiple files, dependency restore, timeout, and platform-specific tests in CI on Windows, macOS and Linux.

## Important guarantees

Barkalmo will not claim 100% error-free execution: compiler bugs, unsupported language features, missing vendor licenses, OS differences, network failures, and user-code defects cannot be eliminated. The product requirement is instead that supported runtimes are installed and verified before Run is enabled, failures are diagnosed accurately, and no language is advertised as Ready when its toolchain is unavailable.

The browser app and native desktop app have different capabilities. Full native compiler coverage requires the desktop runtime. The hosted browser version must not execute arbitrary native programs on the Render API.

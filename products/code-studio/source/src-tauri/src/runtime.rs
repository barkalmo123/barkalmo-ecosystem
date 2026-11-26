use crate::executor::{
    apply_env, command_for_path, find_program, hide_window, CPP_COMPILERS, C_COMPILERS, PYTHON,
    TYPESCRIPT,
};
use crate::packs;
use serde::Serialize;
use std::process::Command;
use std::thread;

#[derive(Debug, Serialize, Clone)]
pub struct RuntimeInfo {
    pub id: String,
    pub name: String,
    pub executable: String,
    pub installed: bool,
    pub version: Option<String>,
    pub pack_available: bool,
    pub pack_size_mb: u32,
    pub execution_supported: bool,
    pub execution_target: String,
    pub hint: String,
}

struct Spec {
    id: &'static str,
    name: &'static str,
    candidates: &'static [&'static str],
    version_args: &'static [&'static str],
    execution_supported: bool,
    target: &'static str,
    hint: &'static str,
}

// This catalogue describes detection and truthful execution readiness.
// A detected executable is not automatically an enabled Run target: only
// languages dispatched by executor.rs and covered by the UI may run locally.
static SPECS: &[Spec] = &[
    Spec { id:"python", name:"Python", candidates:PYTHON, version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Barkalmo Python runtime pack or compatible CPython." },
    Spec { id:"javascript", name:"JavaScript", candidates:&["node"], version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Barkalmo Node.js runtime pack or compatible Node.js." },
    Spec { id:"typescript", name:"TypeScript", candidates:TYPESCRIPT, version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires Node.js and tsx/ts-node; Barkalmo pack manager handles supported Windows packs." },
    Spec { id:"java", name:"Java", candidates:&["java","javac"], version_args:&["-version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires a JDK (Java 11+)." },
    Spec { id:"c", name:"C", candidates:C_COMPILERS, version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires GCC or Clang." },
    Spec { id:"cpp", name:"C++", candidates:CPP_COMPILERS, version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires G++ or Clang++." },
    Spec { id:"csharp", name:"C#", candidates:&["dotnet"], version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires the .NET SDK." },
    Spec { id:"go", name:"Go", candidates:&["go"], version_args:&["version"], execution_supported:true, target:"cloud-wasi-or-desktop", hint:"Cloud Go compiles to WASI and runs in Wasmtime; desktop execution uses a managed or local Go toolchain." },
    Spec { id:"rust", name:"Rust", candidates:&["rustc"], version_args:&["--version"], execution_supported:true, target:"cloud-wasi-or-desktop", hint:"Cloud Rust compiles to WASI Preview 1 and runs in Wasmtime; desktop execution uses a managed or local Rust toolchain." },
    Spec { id:"php", name:"PHP", candidates:&["php"], version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires PHP CLI." },
    Spec { id:"ruby", name:"Ruby", candidates:&["ruby"], version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires Ruby." },
    Spec { id:"kotlin", name:"Kotlin", candidates:&["kotlinc"], version_args:&["-version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires Kotlin compiler and JDK." },
    Spec { id:"swift", name:"Swift", candidates:&["swiftc"], version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Swift compiler support varies by operating system." },
    Spec { id:"dart", name:"Dart", candidates:&["dart"], version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires Dart SDK." },
    Spec { id:"r", name:"R", candidates:&["Rscript"], version_args:&["--version"], execution_supported:true, target:"desktop-managed-or-local", hint:"Requires R." },
    Spec { id:"vba", name:"VBA", candidates:&["cscript"], version_args:&[], execution_supported:true, target:"windows-host", hint:"Windows Script Host compatibility only; not full Microsoft Office VBA." },
    Spec { id:"vbscript", name:"VBScript", candidates:&["cscript"], version_args:&[], execution_supported:true, target:"windows-host", hint:"Windows Script Host is available only on supported Windows versions." },
    Spec { id:"bash", name:"Bash", candidates:&["bash"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Bash adapter and verified runtime pack are not yet integrated." },
    Spec { id:"powershell", name:"PowerShell", candidates:&["pwsh","powershell"], version_args:&["-Version"], execution_supported:false, target:"desktop-managed-planned", hint:"PowerShell 7 runtime pack and execution adapter are not yet integrated." },
    Spec { id:"perl", name:"Perl", candidates:&["perl"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Perl adapter and managed runtime pack are not yet integrated." },
    Spec { id:"lua", name:"Lua", candidates:&["lua","luajit"], version_args:&["-v"], execution_supported:false, target:"desktop-managed-planned", hint:"Lua adapter and managed runtime pack are not yet integrated." },
    Spec { id:"julia", name:"Julia", candidates:&["julia"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Julia adapter and managed runtime pack are not yet integrated." },
    Spec { id:"matlab", name:"MATLAB", candidates:&[], version_args:&[], execution_supported:false, target:"specialized-license", hint:"Requires a valid MATLAB installation and licence; no redistributable general runtime." },
    Spec { id:"stata", name:"Stata", candidates:&[], version_args:&[], execution_supported:false, target:"specialized-license", hint:"Requires a licensed Stata installation; adapter is not yet integrated." },
    Spec { id:"fortran", name:"Fortran", candidates:&["gfortran","flang"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Fortran compiler adapter and managed toolchain are not yet integrated." },
    Spec { id:"objective-c", name:"Objective-C", candidates:&["clang"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Requires Clang and platform frameworks; adapter is not yet integrated." },
    Spec { id:"scala", name:"Scala", candidates:&["scala","scala-cli"], version_args:&["-version"], execution_supported:false, target:"desktop-managed-planned", hint:"Scala CLI/JVM runtime pack and adapter are not yet integrated." },
    Spec { id:"groovy", name:"Groovy", candidates:&["groovy"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Groovy/JVM runtime pack and adapter are not yet integrated." },
    Spec { id:"clojure", name:"Clojure", candidates:&["clojure"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Clojure CLI/JVM runtime pack and adapter are not yet integrated." },
    Spec { id:"fsharp", name:"F#", candidates:&["dotnet","fsi"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"F# project adapter is not yet integrated." },
    Spec { id:"vbnet", name:"Visual Basic .NET", candidates:&["dotnet"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"VB.NET project adapter is not yet integrated." },
    Spec { id:"elixir", name:"Elixir", candidates:&["elixir"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Elixir/BEAM runtime pack and adapter are not yet integrated." },
    Spec { id:"erlang", name:"Erlang", candidates:&["erl"], version_args:&["-version"], execution_supported:false, target:"desktop-managed-planned", hint:"Erlang/OTP runtime pack and adapter are not yet integrated." },
    Spec { id:"haskell", name:"Haskell", candidates:&["ghc","runghc"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"GHC runtime pack and adapter are not yet integrated." },
    Spec { id:"ocaml", name:"OCaml", candidates:&["ocaml"], version_args:&["-version"], execution_supported:false, target:"desktop-managed-planned", hint:"OCaml runtime pack and adapter are not yet integrated." },
    Spec { id:"scheme", name:"Scheme", candidates:&["guile","scheme"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Scheme implementation selector and adapter are not yet integrated." },
    Spec { id:"racket", name:"Racket", candidates:&["racket"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Racket runtime pack and adapter are not yet integrated." },
    Spec { id:"common-lisp", name:"Common Lisp", candidates:&["sbcl","clisp"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Common Lisp implementation selector and adapter are not yet integrated." },
    Spec { id:"prolog", name:"Prolog", candidates:&["swipl"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"SWI-Prolog runtime pack and adapter are not yet integrated." },
    Spec { id:"ada", name:"Ada", candidates:&["gnatmake","gcc"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"GNAT runtime pack and Ada project adapter are not yet integrated." },
    Spec { id:"cobol", name:"COBOL", candidates:&["cobc"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"GnuCOBOL runtime pack and adapter are not yet integrated." },
    Spec { id:"assembly", name:"x86-64 Assembly", candidates:&["nasm"], version_args:&["-v"], execution_supported:false, target:"desktop-managed-planned", hint:"Assembler, linker and target-specific adapter are not yet integrated." },
    Spec { id:"wat", name:"WebAssembly Text", candidates:&[], version_args:&[], execution_supported:true, target:"cloud-wasi", hint:"Runs through Barkalmo Cloud Wasmtime with WASI fuel and memory limits. Cloud worker must be configured." },
    Spec { id:"zig", name:"Zig", candidates:&["zig"], version_args:&["version"], execution_supported:false, target:"desktop-managed-planned", hint:"Zig runtime pack and adapter are not yet integrated." },
    Spec { id:"nim", name:"Nim", candidates:&["nim"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Nim compiler and C toolchain adapter are not yet integrated." },
    Spec { id:"crystal", name:"Crystal", candidates:&["crystal"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"Crystal/LLVM runtime pack and adapter are not yet integrated." },
    Spec { id:"dlang", name:"D", candidates:&["dmd","ldc2"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"D compiler runtime pack and adapter are not yet integrated." },
    Spec { id:"pascal", name:"Pascal", candidates:&["fpc"], version_args:&["-iV"], execution_supported:false, target:"desktop-managed-planned", hint:"Free Pascal runtime pack and adapter are not yet integrated." },
    Spec { id:"solidity", name:"Solidity", candidates:&["solc"], version_args:&["--version"], execution_supported:false, target:"specialized-toolchain", hint:"Requires solc and a local EVM/test-chain adapter; not yet integrated." },
    Spec { id:"sql", name:"SQLite SQL", candidates:&["sqlite3"], version_args:&["--version"], execution_supported:true, target:"browser-wasm", hint:"Browser SQLite runs through the sql.js WebAssembly engine." },
    Spec { id:"postgresql", name:"PostgreSQL SQL", candidates:&["psql"], version_args:&["--version"], execution_supported:false, target:"specialized-service", hint:"Requires a PostgreSQL server/connection and a secure query adapter." },
    Spec { id:"mysql", name:"MySQL SQL", candidates:&["mysql"], version_args:&["--version"], execution_supported:false, target:"specialized-service", hint:"Requires a MySQL server/connection and a secure query adapter." },
    Spec { id:"mariadb", name:"MariaDB SQL", candidates:&["mariadb","mysql"], version_args:&["--version"], execution_supported:false, target:"specialized-service", hint:"Requires a MariaDB server/connection and a secure query adapter." },
    Spec { id:"tsql", name:"T-SQL", candidates:&["sqlcmd"], version_args:&["--version"], execution_supported:false, target:"specialized-service", hint:"Requires SQL Server or compatible engine and credentials." },
    Spec { id:"plsql", name:"PL/SQL", candidates:&["sqlplus"], version_args:&["-V"], execution_supported:false, target:"specialized-service", hint:"Requires Oracle Database/client and appropriate licensing." },
    Spec { id:"html", name:"HTML", candidates:&[], version_args:&[], execution_supported:true, target:"browser-preview", hint:"Rendered in a sandboxed browser preview; not a native compiler." },
    Spec { id:"css", name:"CSS", candidates:&[], version_args:&[], execution_supported:true, target:"browser-preview", hint:"Rendered in a sandboxed browser preview; not a native compiler." },
    Spec { id:"jsx", name:"JSX", candidates:&["node"], version_args:&["--version"], execution_supported:false, target:"browser-build-planned", hint:"JSX build pipeline is not yet integrated." },
    Spec { id:"tsx", name:"TSX", candidates:&["node"], version_args:&["--version"], execution_supported:false, target:"browser-build-planned", hint:"TSX build pipeline is not yet integrated." },
    Spec { id:"coffeescript", name:"CoffeeScript", candidates:&["coffee"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"CoffeeScript compiler and Node.js adapter are not yet integrated." },
    Spec { id:"gdscript", name:"GDScript", candidates:&["godot"], version_args:&["--version"], execution_supported:false, target:"specialized-engine", hint:"Requires Godot Engine project/runtime integration." },
    Spec { id:"cuda", name:"CUDA C++", candidates:&["nvcc"], version_args:&["--version"], execution_supported:false, target:"specialized-hardware", hint:"Requires NVIDIA CUDA toolkit, compatible GPU and drivers." },
    Spec { id:"opencl", name:"OpenCL C", candidates:&["clinfo"], version_args:&["--version"], execution_supported:false, target:"specialized-hardware", hint:"Requires an OpenCL SDK and compatible device/driver." },
    Spec { id:"fsharp-script", name:"F# Script", candidates:&["dotnet","fsi"], version_args:&["--version"], execution_supported:false, target:"desktop-managed-planned", hint:"F# interactive script adapter is not yet integrated." },
    Spec { id:"powershell-data", name:"PowerShell Data", candidates:&["pwsh","powershell"], version_args:&["-Version"], execution_supported:false, target:"desktop-managed-planned", hint:"PowerShell data-file execution is not yet integrated." },
];

fn make_info(spec: &Spec, executable: &str, version: Option<String>) -> RuntimeInfo {
    let installed = version.is_some();
    RuntimeInfo {
        id: spec.id.to_string(),
        name: spec.name.to_string(),
        executable: executable.to_string(),
        installed,
        version,
        pack_available: !installed && packs::available_for(spec.id),
        pack_size_mb: if installed { 0 } else { packs::missing_size_mb(spec.id) },
        execution_supported: spec.execution_supported,
        execution_target: spec.target.to_string(),
        hint: spec.hint.to_string(),
    }
}

fn missing(spec: &Spec) -> RuntimeInfo {
    make_info(spec, spec.candidates.first().copied().unwrap_or("browser"), None)
}

fn detect(spec: &'static Spec) -> RuntimeInfo {
    if spec.candidates.is_empty() {
        let browser_runtime = spec.target == "browser-preview" || spec.target == "browser-wasm";
        return make_info(spec, "browser", if browser_runtime { Some("Browser engine".to_string()) } else { None });
    }
    for candidate in spec.candidates {
        let Some(path) = find_program(candidate) else { continue; };
        if spec.version_args.is_empty() {
            return make_info(spec, candidate, Some("Host runtime".to_string()));
        }
        let mut command = command_for_path(path);
        command.args(spec.version_args);
        apply_env(&mut command);
        hide_window(&mut command);
        let Ok(output) = command.output() else { continue; };
        if !output.status.success() { continue; }
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let text = if !stdout.is_empty() { stdout } else { stderr };
        let version = text.lines().next().map(|line| line.trim().to_string())
            .filter(|line| !line.is_empty()).unwrap_or_else(|| "Installed".to_string());
        return make_info(spec, candidate, Some(version));
    }
    missing(spec)
}

pub fn get_runtimes() -> Vec<RuntimeInfo> {
    let handles: Vec<_> = SPECS.iter().map(|spec| thread::spawn(move || detect(spec))).collect();
    handles.into_iter().zip(SPECS.iter())
        .map(|(handle, spec)| handle.join().unwrap_or_else(|_| missing(spec)))
        .collect()
}


#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn catalogue_covers_at_least_sixty_languages_and_tools() {
        assert!(SPECS.len() >= 60, "catalogue unexpectedly shrank");
    }

    #[test]
    fn catalogue_ids_are_unique() {
        let ids: HashSet<&str> = SPECS.iter().map(|spec| spec.id).collect();
        assert_eq!(ids.len(), SPECS.len(), "duplicate runtime catalogue identifier");
    }

    #[test]
    fn browser_preview_targets_are_explicit() {
        for id in ["html", "css"] {
            let spec = SPECS.iter().find(|spec| spec.id == id).expect("preview language missing");
            assert_eq!(spec.target, "browser-preview");
            assert!(spec.execution_supported);
        }
    }

    #[test]
    fn licensed_engines_are_not_claimed_as_bundled() {
        for id in ["matlab", "stata", "plsql"] {
            let spec = SPECS.iter().find(|spec| spec.id == id).expect("specialized language missing");
            assert!(!spec.execution_supported, "{id} must not be marked ready without its licensed engine");
        }
    }
}

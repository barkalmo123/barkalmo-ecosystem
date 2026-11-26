use serde::Serialize;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use crate::packs;

// A normal program is stopped after this long (infinite loops, waiting for input...).
const RUN_TIMEOUT: Duration = Duration::from_secs(60);

// Compile + run in one step (Java, Kotlin, C#, Swift...) can be slow the first time.
const COMPILE_TIMEOUT: Duration = Duration::from_secs(180);

// Program names to look for, in order. Shared with runtime.rs.
pub const PYTHON: &[&str] = &["py", "python", "python3"];
pub const TYPESCRIPT: &[&str] = &["tsx", "ts-node"];
pub const C_COMPILERS: &[&str] = &["gcc", "clang"];
pub const CPP_COMPILERS: &[&str] = &["g++", "clang++"];

static RUN_COUNTER: AtomicUsize = AtomicUsize::new(0);


#[derive(Debug, Serialize)]
pub struct ExecutionResult {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
}


/* =========================================================
   SMALL HELPERS
========================================================= */

fn failure(message: impl Into<String>) -> ExecutionResult {
    ExecutionResult {
        success: false,
        stdout: String::new(),
        stderr: message.into(),
        exit_code: None,
    }
}

fn temporary_directory() -> Result<PathBuf, String> {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let directory = std::env::temp_dir().join(format!(
        "barkalmo-{}-{}-{}",
        std::process::id(),
        timestamp,
        RUN_COUNTER.fetch_add(1, Ordering::Relaxed)
    ));

    fs::create_dir_all(&directory).map_err(|e| e.to_string())?;

    Ok(directory)
}

fn write_source(
    directory: &Path,
    name: &str,
    code: &str,
) -> Result<PathBuf, ExecutionResult> {
    let path = directory.join(name);

    fs::write(&path, code)
        .map_err(|e| failure(format!("Could not write {}: {}", name, e)))?;

    Ok(path)
}

fn exe_name(base: &str) -> String {
    if cfg!(windows) {
        format!("{}.exe", base)
    } else {
        base.to_string()
    }
}

/// Stops a console window from flashing up on Windows.
pub fn hide_window(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }

    #[cfg(not(windows))]
    {
        let _ = command;
    }
}

/// Resolve executables exclusively from Barkalmo-managed runtime packs.
/// Host PATH is intentionally not searched: a user's unrelated system
/// compiler must never silently become Barkalmo's execution engine.
pub fn find_program(name: &str) -> Option<PathBuf> {
    let directories: Vec<PathBuf> = packs::bin_dirs();

    let extensions: Vec<&str> = if cfg!(windows) {
        vec![".exe", ".cmd", ".bat", ".com"]
    } else {
        vec![""]
    };

    for directory in directories {
        for extension in &extensions {
            let candidate = directory.join(format!("{}{}", name, extension));

            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    None
}

/// Expose only Barkalmo-managed runtime directories and their private
/// environment configuration. No host toolchain directories are inherited.
pub fn apply_env(command: &mut Command) {
    let paths: Vec<PathBuf> = packs::bin_dirs();

    if let Ok(joined) = std::env::join_paths(paths) {
        command.env("PATH", joined);
    }

    for (key, value) in packs::extra_env() {
        command.env(key, value);
    }
}

/// Construct a process command for a discovered executable. Windows batch
/// launchers (.cmd/.bat), including npm/tsx/kotlinc shims, must be invoked
/// through cmd.exe; CreateProcess cannot execute them as native binaries.
pub fn command_for_path(path: PathBuf) -> Command {
    #[cfg(windows)]
    {
        let is_script = path.extension()
            .and_then(|extension| extension.to_str())
            .map(|extension| extension.eq_ignore_ascii_case("cmd") || extension.eq_ignore_ascii_case("bat"))
            .unwrap_or(false);

        if is_script {
            let command_shell = std::env::var_os("COMSPEC")
                .unwrap_or_else(|| "cmd.exe".into());
            let mut command = Command::new(command_shell);
            command.arg("/D").arg("/S").arg("/C");
            // /S requires the command to be enclosed in an outer quote pair.
            command.arg(format!("\"{}\"", path.display()));
            return command;
        }
    }

    Command::new(path)
}

/// Builds a command for the first program in `candidates` that exists,
/// or a friendly "please install it" error.
fn tool(
    candidates: &[&str],
    label: &str,
    hint: &str,
) -> Result<Command, ExecutionResult> {
    for name in candidates {
        if let Some(path) = find_program(name) {
            return Ok(command_for_path(path));
        }
    }

    Err(failure(format!(
        "{} was not found on this computer.\nLooked for: {}\nInstall it ({}), make sure it is on your PATH, then restart Barkalmo.",
        label,
        candidates.join(", "),
        hint
    )))
}

#[cfg(all(test, windows))]
mod launcher_tests {
    use super::*;

    #[test]
    fn batch_launchers_use_cmd_exe() {
        let command = command_for_path(PathBuf::from(r"C:\\tools\\node_modules\\.bin\\tsx.cmd"));
        assert!(command.get_program().to_string_lossy().to_ascii_lowercase().ends_with("cmd.exe"));
        let args: Vec<String> = command.get_args().map(|arg| arg.to_string_lossy().into_owned()).collect();
        assert!(args.iter().any(|arg| arg == "/D"));
        assert!(args.iter().any(|arg| arg == "/S"));
        assert!(args.iter().any(|arg| arg.contains("tsx.cmd")));
    }

    #[test]
    fn native_executables_are_not_wrapped() {
        let command = command_for_path(PathBuf::from(r"C:\\tools\\node.exe"));
        assert!(command.get_program().to_string_lossy().ends_with("node.exe"));
    }
}

fn dotnet_env(command: &mut Command) {
    command
        .env("DOTNET_NOLOGO", "1")
        .env("DOTNET_CLI_TELEMETRY_OPTOUT", "1")
        .env("DOTNET_SKIP_FIRST_TIME_EXPERIENCE", "1");
}


/* =========================================================
   RUNNING A PROCESS (captures output, enforces a timeout)
========================================================= */

type Shared = Arc<Mutex<Vec<u8>>>;

fn spawn_reader<R: Read + Send + 'static>(
    pipe: Option<R>,
) -> (Shared, Option<JoinHandle<()>>) {
    let buffer: Shared = Arc::new(Mutex::new(Vec::new()));

    let handle = pipe.map(|mut pipe| {
        let shared = Arc::clone(&buffer);

        thread::spawn(move || {
            let mut chunk = [0u8; 4096];

            loop {
                match pipe.read(&mut chunk) {
                    Ok(0) | Err(_) => break,
                    Ok(count) => {
                        if let Ok(mut data) = shared.lock() {
                            data.extend_from_slice(&chunk[..count]);
                        }
                    }
                }
            }
        })
    });

    (buffer, handle)
}

fn snapshot(buffer: &Shared) -> String {
    match buffer.lock() {
        Ok(data) => String::from_utf8_lossy(&data).to_string(),
        Err(_) => String::new(),
    }
}

fn run(mut command: Command, timeout: Duration) -> ExecutionResult {
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    apply_env(&mut command);
    hide_window(&mut command);

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            return failure(format!("Could not start the program: {}", error));
        }
    };

    let (stdout_buffer, stdout_handle) = spawn_reader(child.stdout.take());
    let (stderr_buffer, stderr_handle) = spawn_reader(child.stderr.take());

    let started = Instant::now();
    let mut timed_out = false;

    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),

            Ok(None) => {
                if started.elapsed() >= timeout {
                    timed_out = true;
                    let _ = child.kill();
                    let _ = child.wait();
                    break None;
                }

                thread::sleep(Duration::from_millis(20));
            }

            Err(error) => return failure(error.to_string()),
        }
    };

    // Let the readers finish so no output is lost. (After a timeout we
    // do not wait, in case a leftover child process keeps the pipe open.)
    if !timed_out {
        if let Some(handle) = stdout_handle {
            let _ = handle.join();
        }

        if let Some(handle) = stderr_handle {
            let _ = handle.join();
        }
    }

    let mut stderr = snapshot(&stderr_buffer);

    if timed_out {
        if !stderr.is_empty() && !stderr.ends_with('\n') {
            stderr.push('\n');
        }

        stderr.push_str(&format!(
            "Stopped: the program ran for more than {} seconds.",
            timeout.as_secs()
        ));
    }

    ExecutionResult {
        success: status.map(|s| s.success()).unwrap_or(false),
        stdout: snapshot(&stdout_buffer),
        stderr,
        exit_code: status.and_then(|s| s.code()),
    }
}

fn compile_and_run(compiler: Command, binary: &Path) -> ExecutionResult {
    let compiled = run(compiler, COMPILE_TIMEOUT);

    if !compiled.success {
        return compiled;
    }

    run(Command::new(binary), RUN_TIMEOUT)
}


/* =========================================================
   ENTRY POINT
========================================================= */

pub fn execute(
    language: &str,
    code: &str,
) -> Result<ExecutionResult, String> {
    let directory = temporary_directory()?;

    let result = try_run(language, code, &directory)
        .unwrap_or_else(|failed| failed);

    let _ = fs::remove_dir_all(&directory);

    Ok(result)
}

fn try_run(
    language: &str,
    code: &str,
    directory: &Path,
) -> Result<ExecutionResult, ExecutionResult> {
    match language {

        // ---------------- Python ----------------
        "python" => {
            let file = write_source(directory, "main.py", code)?;

            let mut command = tool(
                PYTHON,
                "Python",
                "https://www.python.org/downloads/ or: winget install Python.Python.3.12",
            )?;

            command
                .arg(&file)
                .env("PYTHONIOENCODING", "utf-8")
                .env("PYTHONUTF8", "1");

            Ok(run(command, RUN_TIMEOUT))
        }

        // ---------------- JavaScript ----------------
        "javascript" => {
            let file = write_source(directory, "main.js", code)?;

            let mut command = tool(
                &["node"],
                "Node.js",
                "winget install OpenJS.NodeJS.LTS",
            )?;

            command.arg(&file);

            Ok(run(command, RUN_TIMEOUT))
        }

        // ---------------- TypeScript ----------------
        "typescript" => {
            let file = write_source(directory, "main.ts", code)?;

            let mut command = tool(
                TYPESCRIPT,
                "A TypeScript runner (tsx)",
                "run: npm install -g tsx",
            )?;

            command.arg(&file);

            Ok(run(command, RUN_TIMEOUT))
        }

        // ---------------- Java ----------------
        // `java File.java` compiles and runs in one step (JDK 11 or newer),
        // and works whatever the class is called.
        "java" => {
            let file = write_source(directory, "Main.java", code)?;

            let mut command = tool(
                &["java"],
                "Java JDK 11 or newer",
                "winget install EclipseAdoptium.Temurin.21.JDK",
            )?;

            command.arg(&file);

            Ok(run(command, COMPILE_TIMEOUT))
        }

        // ---------------- C ----------------
        "c" => {
            let source = write_source(directory, "main.c", code)?;
            let binary = directory.join(exe_name("barkalmo_c"));

            let mut compiler = tool(
                C_COMPILERS,
                "A C compiler (gcc)",
                "MinGW-w64 / WinLibs: winget install BrechtSanders.WinLibs.POSIX.UCRT",
            )?;

            compiler
                .arg(&source)
                .arg("-o")
                .arg(&binary)
                .arg("-lm");

            Ok(compile_and_run(compiler, &binary))
        }

        // ---------------- C++ ----------------
        "cpp" => {
            let source = write_source(directory, "main.cpp", code)?;
            let binary = directory.join(exe_name("barkalmo_cpp"));

            let mut compiler = tool(
                CPP_COMPILERS,
                "A C++ compiler (g++)",
                "MinGW-w64 / WinLibs: winget install BrechtSanders.WinLibs.POSIX.UCRT",
            )?;

            compiler.arg(&source).arg("-o").arg(&binary);

            Ok(compile_and_run(compiler, &binary))
        }

        // ---------------- C# ----------------
        "csharp" => {
            let project = directory.join("app");

            let mut create = tool(
                &["dotnet"],
                ".NET SDK",
                "winget install Microsoft.DotNet.SDK.8",
            )?;

            create
                .args(["new", "console", "--force", "-o"])
                .arg(&project);

            dotnet_env(&mut create);

            let created = run(create, COMPILE_TIMEOUT);

            if !created.success {
                return Ok(created);
            }

            fs::write(project.join("Program.cs"), code).map_err(|e| {
                failure(format!("Could not write Program.cs: {}", e))
            })?;

            let mut build = tool(
                &["dotnet"],
                ".NET SDK",
                "winget install Microsoft.DotNet.SDK.8",
            )?;

            build.arg("run").arg("--project").arg(&project);

            dotnet_env(&mut build);

            Ok(run(build, COMPILE_TIMEOUT))
        }

        // ---------------- Go ----------------
        "go" => {
            let file = write_source(directory, "main.go", code)?;

            let mut command = tool(
                &["go"],
                "Go",
                "winget install GoLang.Go",
            )?;

            command.arg("run").arg(&file);

            Ok(run(command, COMPILE_TIMEOUT))
        }

        // ---------------- Rust ----------------
        "rust" => {
            let source = write_source(directory, "main.rs", code)?;
            let binary = directory.join(exe_name("barkalmo_rs"));

            let mut compiler = tool(
                &["rustc"],
                "Rust (rustc)",
                "winget install Rustlang.Rustup",
            )?;

            compiler.arg(&source).arg("-o").arg(&binary);

            Ok(compile_and_run(compiler, &binary))
        }

        // ---------------- PHP ----------------
        "php" => {
            let file = write_source(directory, "main.php", code)?;

            let mut command = tool(
                &["php"],
                "PHP",
                "https://windows.php.net/download/ - then add the folder to PATH",
            )?;

            command.arg(&file);

            Ok(run(command, RUN_TIMEOUT))
        }

        // ---------------- Ruby ----------------
        "ruby" => {
            let file = write_source(directory, "main.rb", code)?;

            let mut command = tool(
                &["ruby"],
                "Ruby",
                "winget install RubyInstallerTeam.RubyWithDevKit.3.2",
            )?;

            command.arg(&file);

            Ok(run(command, RUN_TIMEOUT))
        }

        // ---------------- Kotlin ----------------
        "kotlin" => {
            let source = write_source(directory, "main.kt", code)?;
            let jar = directory.join("main.jar");

            let mut compiler = tool(
                &["kotlinc"],
                "Kotlin compiler (kotlinc)",
                "winget install JetBrains.Kotlin.Compiler - then add its bin folder to PATH",
            )?;

            compiler
                .arg(&source)
                .arg("-include-runtime")
                .arg("-d")
                .arg(&jar);

            let compiled = run(compiler, COMPILE_TIMEOUT);

            if !compiled.success {
                return Ok(compiled);
            }

            let mut java = tool(
                &["java"],
                "Java (needed to run Kotlin programs)",
                "winget install EclipseAdoptium.Temurin.21.JDK",
            )?;

            java.arg("-jar").arg(&jar);

            Ok(run(java, RUN_TIMEOUT))
        }

        // ---------------- Swift ----------------
        "swift" => {
            let source = write_source(directory, "main.swift", code)?;
            let binary = directory.join(exe_name("barkalmo_swift"));

            let mut compiler = tool(
                &["swiftc"],
                "Swift compiler (swiftc)",
                "https://www.swift.org/install/windows/",
            )?;

            compiler.arg(&source).arg("-o").arg(&binary);

            Ok(compile_and_run(compiler, &binary))
        }

        // ---------------- Dart ----------------
        "dart" => {
            let file = write_source(directory, "main.dart", code)?;

            let mut command = tool(
                &["dart"],
                "Dart SDK",
                "winget install Google.DartSDK",
            )?;

            command.arg("run").arg(&file);

            Ok(run(command, COMPILE_TIMEOUT))
        }

        // ---------------- R ----------------
        "r" => {
            let file = write_source(directory, "main.R", code)?;

            let mut command = tool(
                &["Rscript"],
                "R (Rscript)",
                "winget install RProject.R - then add C:\\Program Files\\R\\R-<version>\\bin to PATH",
            )?;

            command.arg(&file);

            Ok(run(command, RUN_TIMEOUT))
        }

        // ---------------- VBA (run through Windows Script Host) ----------------
        "vba" | "vbscript" => {
            if !cfg!(windows) {
                return Err(failure(
                    "VBA can only run on Windows (it uses cscript.exe).",
                ));
            }

            let script = convert_vba_to_vbscript(code);
            let file = write_source(directory, "main.vbs", &script)?;

            let mut command = tool(
                &["cscript"],
                "Windows Script Host (cscript.exe)",
                "it ships with Windows - check that C:\\Windows\\System32 is on your PATH",
            )?;

            command.arg("//NoLogo").arg(&file);

            Ok(run(command, RUN_TIMEOUT))
        }

        _ => Err(failure(format!(
            "Barkalmo does not support running \"{}\" yet.",
            language
        ))),
    }
}


/* =========================================================
   VBA -> VBScript
   cscript runs VBScript, which is close to VBA but has no
   "As Type", no "Next i", no Debug.Print and does not auto-run Main.
   Every input line stays one output line, so error line
   numbers still match the editor.
========================================================= */

fn is_ident(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

fn is_word_at(chars: &[char], index: usize, word: &str) -> bool {
    let length = word.chars().count();

    if index > 0 && is_ident(chars[index - 1]) {
        return false;
    }

    if index + length > chars.len() {
        return false;
    }

    let candidate: String = chars[index..index + length]
        .iter()
        .collect::<String>()
        .to_lowercase();

    if candidate != word {
        return false;
    }

    index + length == chars.len() || !is_ident(chars[index + length])
}

/// Skips the type that follows "As" (and "New" if present).
fn skip_as_clause(chars: &[char], mut index: usize) -> usize {
    let mut first = true;

    loop {
        while index < chars.len() && chars[index].is_whitespace() {
            index += 1;
        }

        let start = index;

        while index < chars.len()
            && (is_ident(chars[index]) || chars[index] == '.')
        {
            index += 1;
        }

        let word: String = chars[start..index]
            .iter()
            .collect::<String>()
            .to_lowercase();

        if first && word == "new" {
            first = false;
            continue;
        }

        break;
    }

    index
}

fn convert_vba_line(line: &str) -> String {
    let trimmed = line.trim_start();
    let lowered = trimmed.to_lowercase();
    let indent = &line[..line.len() - trimmed.len()];

    // Statements VBScript does not understand: keep the line, drop the text.
    if lowered.starts_with("attribute ")
        || lowered.starts_with("option compare")
        || lowered.starts_with("option base")
        || lowered.starts_with("option private")
    {
        return String::new();
    }

    let mut body = trimmed.to_string();
    let mut is_print = false;

    // Debug.Print  ->  WScript.Echo
    if lowered.starts_with("debug.print") {
        if let Some(rest) = trimmed.get("debug.print".len()..) {
            body = format!("WScript.Echo{}", rest);
            is_print = true;
        }
    }

    let chars: Vec<char> = body.chars().collect();
    let mut out = String::new();
    let mut in_string = false;
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];

        if in_string {
            out.push(c);

            if c == '"' {
                in_string = false;
            }

            i += 1;
            continue;
        }

        if c == '"' {
            in_string = true;
            out.push(c);
            i += 1;
        } else if c == '\'' {
            // comment: copy the rest of the line unchanged
            out.extend(chars[i..].iter());
            break;
        } else if c == ';' && is_print {
            // Debug.Print a; b  ->  WScript.Echo a & b
            out.push_str(" & ");
            i += 1;
        } else if is_word_at(&chars, i, "next") {
            // VBScript does not allow a counter after Next ("Next i" -> "Next")
            out.push_str("Next");
            i += 4;

            while i < chars.len()
                && (chars[i].is_whitespace() || is_ident(chars[i]) || chars[i] == ',')
            {
                i += 1;
            }
        } else if is_word_at(&chars, i, "as") {
            // remove "As Long", "As String", "As New Foo" ...
            i = skip_as_clause(&chars, i + 2);
        } else {
            out.push(c);
            i += 1;
        }
    }

    format!("{}{}", indent, out)
}

fn defines_main(line: &str) -> bool {
    let lowered = line.trim().to_lowercase();

    let text = lowered
        .trim_start_matches("public ")
        .trim_start_matches("private ")
        .trim_start_matches("friend ");

    text == "sub main" || text.starts_with("sub main(") || text.starts_with("sub main ")
}

fn convert_vba_to_vbscript(code: &str) -> String {
    let normalized = code.replace("\r\n", "\n");

    let mut output = String::new();
    let mut has_main = false;

    for line in normalized.lines() {
        if defines_main(line) {
            has_main = true;
        }

        output.push_str(&convert_vba_line(line));
        output.push_str("\r\n");
    }

    // VBA never runs Main by itself; here pressing Run should.
    if has_main {
        output.push_str("Main\r\n");
    }

    output
}
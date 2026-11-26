#![allow(dead_code)]
//! On-demand language packs.
//!
//! Instead of shipping every toolchain inside the installer, Barkalmo
//! downloads a language's toolchain the first time it is needed and keeps it
//! in its own data folder. `runtime.rs` adds those folders to its search path,
//! so a downloaded pack is found exactly like a system install.
//!
//! No extra crates: downloads use `curl` and unpacking uses `tar`/`unzip`,
//! both of which ship with Windows 10/11.

use serde::Serialize;
use std::env;
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use crate::executor::{command_for_path, hide_window};

const MARKER: &str = ".barkalmo-installed";

// ---------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------

pub enum Source {
    /// A fixed download URL.
    Url(&'static str),
    /// Newest GitHub release asset whose name contains every `includes`
    /// string, none of `excludes`, and ends with `suffix`.
    Github {
        repo: &'static str,
        includes: &'static [&'static str],
        excludes: &'static [&'static str],
        suffix: &'static str,
    },
    /// Newest Node.js LTS (Windows x64 zip).
    NodeLts,
    /// Newest stable Go (Windows x64 zip).
    GoLatest,
}

pub enum Install {
    /// Download an archive and unpack it.
    Archive { source: Source, ext: &'static str },
    /// Download an Inno Setup installer and run it silently into the pack folder.
    Inno {
        source: Source,
        args: &'static [&'static str],
    },
    /// Microsoft's dotnet-install script.
    Dotnet { channel: &'static str },
    /// rustup with the GNU toolchain (links with the gcc pack).
    Rustup,
    /// `npm install <package>` using the node pack.
    Npm { package: &'static str },
}

pub struct Pack {
    pub id: &'static str,
    pub name: &'static str,
    pub size_mb: u32,
    pub install: Install,
    /// Folders (relative to the pack) that hold executables.
    pub bin_dirs: &'static [&'static str],
}

#[cfg(windows)]
pub const CATALOG: &[Pack] = &[
    Pack {
        id: "python",
        name: "Python",
        size_mb: 12,
        install: Install::Archive {
            source: Source::Url(
                "https://www.python.org/ftp/python/3.12.8/python-3.12.8-embed-amd64.zip",
            ),
            ext: "zip",
        },
        bin_dirs: &[""],
    },
    Pack {
        id: "node",
        name: "Node.js",
        size_mb: 35,
        install: Install::Archive { source: Source::NodeLts, ext: "zip" },
        bin_dirs: &[""],
    },
    Pack {
        id: "tsx",
        name: "TypeScript runner (tsx)",
        size_mb: 15,
        install: Install::Npm { package: "tsx" },
        bin_dirs: &["node_modules/.bin"],
    },
    Pack {
        id: "jdk",
        name: "Java JDK",
        size_mb: 200,
        install: Install::Archive {
            source: Source::Url(
                "https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jdk/hotspot/normal/eclipse",
            ),
            ext: "zip",
        },
        bin_dirs: &["bin"],
    },
    Pack {
        id: "gcc",
        name: "C/C++ compiler (GCC)",
        size_mb: 260,
        install: Install::Archive {
            source: Source::Github {
                repo: "brechtsanders/winlibs_mingw",
                includes: &["winlibs-x86_64-posix-seh-gcc", "ucrt"],
                excludes: &["llvm"],
                suffix: ".zip",
            },
            ext: "zip",
        },
        bin_dirs: &["bin"],
    },
    Pack {
        id: "go",
        name: "Go",
        size_mb: 80,
        install: Install::Archive { source: Source::GoLatest, ext: "zip" },
        bin_dirs: &["bin"],
    },
    Pack {
        id: "rust",
        name: "Rust",
        size_mb: 400,
        install: Install::Rustup,
        bin_dirs: &["cargo/bin"],
    },
    Pack {
        id: "dotnet",
        name: ".NET SDK",
        size_mb: 250,
        install: Install::Dotnet { channel: "8.0" },
        bin_dirs: &[""],
    },
    Pack {
        id: "php",
        name: "PHP",
        size_mb: 30,
        install: Install::Archive {
            source: Source::Url(
                "https://windows.php.net/downloads/releases/latest/php-8.3-nts-Win32-vs16-x64-latest.zip",
            ),
            ext: "zip",
        },
        bin_dirs: &[""],
    },
    Pack {
        id: "ruby",
        name: "Ruby",
        size_mb: 60,
        install: Install::Inno {
            source: Source::Url(
                "https://github.com/oneclick/rubyinstaller2/releases/download/RubyInstaller-3.3.6-1/rubyinstaller-3.3.6-1-x64.exe",
            ),
            args: &["/MERGETASKS=!modpath,!assocfiles"],
        },
        bin_dirs: &["bin"],
    },
    Pack {
        id: "kotlin",
        name: "Kotlin compiler",
        size_mb: 90,
        install: Install::Archive {
            source: Source::Github {
                repo: "JetBrains/kotlin",
                includes: &["kotlin-compiler-"],
                excludes: &["native", "js"],
                suffix: ".zip",
            },
            ext: "zip",
        },
        bin_dirs: &["bin"],
    },
    Pack {
        id: "dart",
        name: "Dart SDK",
        size_mb: 230,
        install: Install::Archive {
            source: Source::Url(
                "https://storage.googleapis.com/dart-archive/channels/stable/release/latest/sdk/dartsdk-windows-x64-release.zip",
            ),
            ext: "zip",
        },
        bin_dirs: &["bin"],
    },
    Pack {
        id: "r",
        name: "R",
        size_mb: 120,
        install: Install::Inno {
            source: Source::Url(
                "https://cran.r-project.org/bin/windows/base/old/4.4.2/R-4.4.2-win.exe",
            ),
            args: &["/COMPONENTS=main,x64"],
        },
        bin_dirs: &["bin", "bin/x64"],
    },
];

/// Downloadable packs exist for Windows only for now.
#[cfg(not(windows))]
pub const CATALOG: &[Pack] = &[];

/// Packs a language needs, in install order.
pub fn packs_for(language: &str) -> &'static [&'static str] {
    match language {
        "python" => &["python"],
        "javascript" => &["node"],
        "typescript" => &["node", "tsx"],
        "java" => &["jdk"],
        "c" | "cpp" => &["gcc"],
        "csharp" => &["dotnet"],
        "go" => &["go"],
        "rust" => &["gcc", "rust"],
        "php" => &["php"],
        "ruby" => &["ruby"],
        "kotlin" => &["jdk", "kotlin"],
        "dart" => &["dart"],
        "r" => &["r"],
        _ => &[],
    }
}

fn find_pack(id: &str) -> Option<&'static Pack> {
    CATALOG.iter().find(|p| p.id == id)
}

/// Can Barkalmo download everything this language needs?
pub fn available_for(language: &str) -> bool {
    let ids = packs_for(language);
    !ids.is_empty() && ids.iter().all(|id| find_pack(id).is_some())
}

/// Download size still needed for a language, in MB.
pub fn missing_size_mb(language: &str) -> u32 {
    packs_for(language)
        .iter()
        .filter(|id| !is_installed(id))
        .filter_map(|id| find_pack(id))
        .map(|p| p.size_mb)
        .sum()
}

// ---------------------------------------------------------------------
// Where packs live
// ---------------------------------------------------------------------

pub fn data_dir() -> PathBuf {
    if let Some(custom) = env::var_os("BARKALMO_DATA_DIR") {
        return PathBuf::from(custom);
    }

    #[cfg(windows)]
    {
        let base = env::var_os("LOCALAPPDATA")
            .or_else(|| env::var_os("APPDATA"))
            .map(PathBuf::from)
            .unwrap_or_else(env::temp_dir);
        base.join("Barkalmo")
    }
    #[cfg(target_os = "macos")]
    {
        let home = env::var_os("HOME").map(PathBuf::from).unwrap_or_else(env::temp_dir);
        home.join("Library/Application Support/Barkalmo")
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
            .unwrap_or_else(env::temp_dir)
            .join("barkalmo")
    }
}

fn packs_root() -> PathBuf {
    data_dir().join("runtimes")
}

fn pack_dir(id: &str) -> PathBuf {
    packs_root().join(id)
}

pub fn is_installed(id: &str) -> bool {
    pack_dir(id).join(MARKER).is_file()
}

/// Executable folders of every installed pack (added to the search path).
pub fn bin_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for pack in CATALOG {
        if !is_installed(pack.id) {
            continue;
        }
        let root = pack_dir(pack.id);
        for sub in pack.bin_dirs {
            dirs.push(if sub.is_empty() { root.clone() } else { root.join(sub) });
        }
    }
    dirs
}

/// Environment variables some toolchains need to find their own files.
pub fn extra_env() -> Vec<(&'static str, OsString)> {
    let mut vars: Vec<(&'static str, OsString)> = Vec::new();

    if is_installed("jdk") {
        vars.push(("JAVA_HOME", pack_dir("jdk").into_os_string()));
    }
    if is_installed("dotnet") {
        vars.push(("DOTNET_ROOT", pack_dir("dotnet").into_os_string()));
    }
    if is_installed("rust") {
        vars.push(("RUSTUP_HOME", pack_dir("rust").join("rustup").into_os_string()));
        vars.push(("CARGO_HOME", pack_dir("rust").join("cargo").into_os_string()));
    }
    vars
}

// ---------------------------------------------------------------------
// Progress (polled by the UI)
// ---------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct InstallStatus {
    pub active: bool,
    pub language: String,
    pub pack: String,
    pub stage: String,
    pub downloaded_mb: f64,
    pub total_mb: Option<f64>,
    pub step: u32,
    pub steps: u32,
    pub error: Option<String>,
}

static STATUS: Mutex<InstallStatus> = Mutex::new(InstallStatus {
    active: false,
    language: String::new(),
    pack: String::new(),
    stage: String::new(),
    downloaded_mb: 0.0,
    total_mb: None,
    step: 0,
    steps: 0,
    error: None,
});

fn update(change: impl FnOnce(&mut InstallStatus)) {
    if let Ok(mut status) = STATUS.lock() {
        change(&mut status);
    }
}

pub fn status() -> InstallStatus {
    STATUS.lock().map(|s| s.clone()).unwrap_or(InstallStatus {
        active: false,
        language: String::new(),
        pack: String::new(),
        stage: String::new(),
        downloaded_mb: 0.0,
        total_mb: None,
        step: 0,
        steps: 0,
        error: None,
    })
}

fn stage(text: &str) {
    update(|s| {
        s.stage = text.to_string();
        s.downloaded_mb = 0.0;
        s.total_mb = None;
    });
}

// ---------------------------------------------------------------------
// Helpers: tools, HTTP, archives
// ---------------------------------------------------------------------

fn system_tool(name: &str) -> PathBuf {
    #[cfg(windows)]
    {
        let root = env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        let path = PathBuf::from(root).join("System32").join(format!("{name}.exe"));
        if path.is_file() {
            return path;
        }
    }
    PathBuf::from(name)
}

fn run(program: &Path, args: &[OsString], envs: &[(String, OsString)]) -> Result<String, String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .envs(envs.iter().map(|(k, v)| (k, v)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_window(&mut cmd);

    let output = cmd
        .output()
        .map_err(|e| format!("Could not start {}: {}", program.display(), e))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        let mut text = String::from_utf8_lossy(&output.stderr).trim().to_string();
        if text.is_empty() {
            text = String::from_utf8_lossy(&output.stdout).trim().to_string();
        }
        let text: String = text.chars().take(600).collect();
        Err(format!("{} failed: {}", program.display(), text))
    }
}

fn os(s: &str) -> OsString {
    OsString::from(s)
}

fn fetch_text(url: &str) -> Result<String, String> {
    run(
        &system_tool("curl"),
        &[
            os("-sSL"),
            os("--fail"),
            os("--retry"),
            os("2"),
            os("--connect-timeout"),
            os("20"),
            os("-H"),
            os("User-Agent: Barkalmo-Code-Studio"),
            os(url),
        ],
        &[],
    )
    .map_err(|e| format!("Could not reach {url}. Check your internet connection. ({e})"))
}

/// All string values for `"key": "value"` in a JSON document.
/// (A tiny scanner, so no JSON crate is needed.)
fn json_strings(text: &str, key: &str) -> Vec<String> {
    let pattern = format!("\"{key}\"");
    let mut out = Vec::new();
    let mut rest = text;

    while let Some(i) = rest.find(&pattern) {
        rest = &rest[i + pattern.len()..];
        let Some(after_colon) = rest.trim_start().strip_prefix(':') else {
            continue;
        };
        let Some(value) = after_colon.trim_start().strip_prefix('"') else {
            continue;
        };
        if let Some(end) = value.find('"') {
            out.push(value[..end].replace("\\/", "/"));
        }
    }
    out
}

fn resolve_url(source: &Source) -> Result<String, String> {
    match source {
        Source::Url(url) => Ok(url.to_string()),

        Source::Github { repo, includes, excludes, suffix } => {
            let api = format!("https://api.github.com/repos/{repo}/releases/latest");
            let text = fetch_text(&api)?;
            json_strings(&text, "browser_download_url")
                .into_iter()
                .find(|url| {
                    let name = url.rsplit('/').next().unwrap_or("");
                    includes.iter().all(|i| name.contains(i))
                        && !excludes.iter().any(|x| name.contains(x))
                        && name.ends_with(suffix)
                })
                .ok_or_else(|| format!("No matching download found in {repo}'s latest release."))
        }

        Source::NodeLts => {
            let text = fetch_text("https://nodejs.org/dist/index.json")?;
            text.split("{\"version\":\"")
                .skip(1)
                .find(|chunk| !chunk.contains("\"lts\":false"))
                .and_then(|chunk| chunk.split('"').next())
                .map(|v| format!("https://nodejs.org/dist/{v}/node-{v}-win-x64.zip"))
                .ok_or_else(|| "Could not find a Node.js LTS release.".to_string())
        }

        Source::GoLatest => {
            let text = fetch_text("https://go.dev/dl/?mode=json")?;
            json_strings(&text, "version")
                .into_iter()
                .find(|v| v.starts_with("go"))
                .map(|v| format!("https://go.dev/dl/{v}.windows-amd64.zip"))
                .ok_or_else(|| "Could not find the latest Go release.".to_string())
        }
    }
}

/// Size announced by the server (follows redirects), in bytes.
fn remote_size(url: &str) -> Option<u64> {
    let headers = run(
        &system_tool("curl"),
        &[os("-sIL"), os("--max-time"), os("20"), os(url)],
        &[],
    )
    .ok()?;

    headers
        .lines()
        .filter_map(|line| {
            let (name, value) = line.split_once(':')?;
            if name.trim().eq_ignore_ascii_case("content-length") {
                value.trim().parse::<u64>().ok()
            } else {
                None
            }
        })
        .filter(|n| *n > 0)
        .last()
}

fn download(url: &str, out: &Path) -> Result<(), String> {
    let total = remote_size(url);
    update(|s| s.total_mb = total.map(|t| t as f64 / 1_048_576.0));

    let mut cmd = Command::new(system_tool("curl"));
    cmd.args([
        "-L",
        "--fail",
        "--silent",
        "--show-error",
        "--retry",
        "3",
        "--connect-timeout",
        "20",
        "--max-time",
        "3600",
        "-o",
    ])
    .arg(out)
    .arg(url)
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::piped());
    hide_window(&mut cmd);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Could not start curl: {e}"))?;

    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if let Ok(meta) = fs::metadata(out) {
                    update(|s| s.downloaded_mb = meta.len() as f64 / 1_048_576.0);
                }
                thread::sleep(Duration::from_millis(250));
            }
            Err(e) => return Err(e.to_string()),
        }
    };

    if !status.success() {
        let mut message = String::new();
        if let Some(mut stderr) = child.stderr.take() {
            use std::io::Read;
            let _ = stderr.read_to_string(&mut message);
        }
        return Err(format!(
            "Download failed ({}). Check your internet connection.\n{}",
            url,
            message.trim()
        ));
    }

    if let Ok(meta) = fs::metadata(out) {
        update(|s| s.downloaded_mb = meta.len() as f64 / 1_048_576.0);
    }
    Ok(())
}

fn extract(archive: &Path, dest: &Path) -> Result<(), String> {
    let name = archive
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    let (program, args): (PathBuf, Vec<OsString>) = if name.ends_with(".zip") && !cfg!(windows) {
        (
            PathBuf::from("unzip"),
            vec![os("-q"), os("-o"), archive.into(), os("-d"), dest.into()],
        )
    } else if name.ends_with(".7z") && !cfg!(windows) {
        let mut out = OsString::from("-o");
        out.push(dest);
        (PathBuf::from("7z"), vec![os("x"), os("-y"), out, archive.into()])
    } else {
        // Windows' built-in tar.exe (bsdtar) also reads .zip and .7z.
        (
            system_tool("tar"),
            vec![os("-xf"), archive.into(), os("-C"), dest.into()],
        )
    };

    run(&program, &args, &[]).map(|_| ())
}

/// Archives usually contain one top-level folder (`node-v22-win-x64/…`);
/// move its contents up so the pack folder holds the files directly.
fn hoist_single_folder(dest: &Path) -> Result<(), String> {
    let entries: Vec<PathBuf> = fs::read_dir(dest)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|e| e.path())
        .collect();

    if entries.len() != 1 || !entries[0].is_dir() {
        return Ok(());
    }

    let top = entries[0].clone();
    for entry in fs::read_dir(&top).map_err(|e| e.to_string())?.flatten() {
        let target = dest.join(entry.file_name());
        fs::rename(entry.path(), target).map_err(|e| e.to_string())?;
    }
    fs::remove_dir(&top).map_err(|e| e.to_string())
}

/// The embeddable Python ships with `site` disabled; turn it on so
/// `site-packages` works if the user adds libraries.
fn enable_python_site(dest: &Path) {
    let Ok(entries) = fs::read_dir(dest) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().map(|e| e == "_pth").unwrap_or(false) {
            if let Ok(text) = fs::read_to_string(&path) {
                let _ = fs::write(&path, text.replace("#import site", "import site"));
            }
        }
    }
}

// ---------------------------------------------------------------------
// Installing
// ---------------------------------------------------------------------

fn downloads_dir() -> PathBuf {
    packs_root().join("_downloads")
}

fn install_steps(pack: &Pack, dest: &Path) -> Result<(), String> {
    match &pack.install {
        Install::Archive { source, ext } => {
            stage("Finding the download");
            let url = resolve_url(source)?;

            fs::create_dir_all(downloads_dir()).map_err(|e| e.to_string())?;
            let file = downloads_dir().join(format!("{}.{}", pack.id, ext));
            let _ = fs::remove_file(&file);

            stage(&format!("Downloading {}", pack.name));
            download(&url, &file)?;

            stage(&format!("Unpacking {}", pack.name));
            extract(&file, dest)?;
            let _ = fs::remove_file(&file);
            hoist_single_folder(dest)?;

            if pack.id == "python" {
                enable_python_site(dest);
            }
            Ok(())
        }

        Install::Inno { source, args } => {
            stage("Finding the download");
            let url = resolve_url(source)?;

            fs::create_dir_all(downloads_dir()).map_err(|e| e.to_string())?;
            let file = downloads_dir().join(format!("{}-setup.exe", pack.id));
            let _ = fs::remove_file(&file);

            stage(&format!("Downloading {}", pack.name));
            download(&url, &file)?;

            stage(&format!("Installing {} (this can take a minute)", pack.name));
            let mut dir_arg = OsString::from("/DIR=");
            dir_arg.push(dest);

            let mut all: Vec<OsString> = vec![
                os("/VERYSILENT"),
                os("/SUPPRESSMSGBOXES"),
                os("/NORESTART"),
                os("/CURRENTUSER"),
                os("/NOICONS"),
                dir_arg,
            ];
            all.extend(args.iter().map(|a| os(a)));

            let result = run(&file, &all, &[]);
            let _ = fs::remove_file(&file);
            result.map(|_| ())
        }

        Install::Dotnet { channel } => {
            stage(&format!("Installing {} (this can take a few minutes)", pack.name));
            let script = format!(
                "$ProgressPreference='SilentlyContinue'; \
                 & ([scriptblock]::Create((Invoke-WebRequest -UseBasicParsing 'https://dot.net/v1/dotnet-install.ps1').Content)) \
                 -Channel {} -InstallDir '{}' -NoPath",
                channel,
                dest.display()
            );
            run(
                &system_tool("powershell"),
                &[
                    os("-NoProfile"),
                    os("-ExecutionPolicy"),
                    os("Bypass"),
                    os("-Command"),
                    os(&script),
                ],
                &[],
            )
            .map(|_| ())
        }

        Install::Rustup => {
            fs::create_dir_all(downloads_dir()).map_err(|e| e.to_string())?;
            let file = downloads_dir().join("rustup-init.exe");
            let _ = fs::remove_file(&file);

            stage("Downloading rustup");
            download(
                "https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-gnu/rustup-init.exe",
                &file,
            )?;

            stage("Installing Rust (this can take several minutes)");
            let envs = vec![
                ("RUSTUP_HOME".to_string(), dest.join("rustup").into_os_string()),
                ("CARGO_HOME".to_string(), dest.join("cargo").into_os_string()),
            ];
            let result = run(
                &file,
                &[
                    os("-y"),
                    os("--default-host"),
                    os("x86_64-pc-windows-gnu"),
                    os("--profile"),
                    os("minimal"),
                    os("--no-modify-path"),
                ],
                &envs,
            );
            let _ = fs::remove_file(&file);
            result.map(|_| ())
        }

        Install::Npm { package } => {
            stage(&format!("Installing {}", pack.name));
            let node = pack_dir("node");
            if !node.join(MARKER).is_file() {
                return Err("Node.js must be installed first.".to_string());
            }

            fs::create_dir_all(dest).map_err(|e| e.to_string())?;
            let npm = if cfg!(windows) { node.join("npm.cmd") } else { node.join("bin/npm") };

            let mut path = OsString::from(&node);
            path.push(if cfg!(windows) { ";" } else { ":" });
            path.push(env::var_os("PATH").unwrap_or_default());

            run(
                &npm,
                &[os("install"), os("--prefix"), dest.into(), os(package), os("--no-audit"), os("--no-fund")],
                &[("PATH".to_string(), path)],
            )
            .map(|_| ())
        }
    }
}

/// Confirm that the package produced its expected launch files before it
/// can be marked as installed. This is deliberately a file-level check:
/// some Windows launchers are .cmd/.bat files and cannot be spawned directly
/// by std::process::Command without an explicit command-shell wrapper.
fn verify_pack(pack: &Pack, root: &Path) -> Result<(), String> {
    let required: &[&str] = match pack.id {
        "python" => &["python.exe", "python312.dll"],
        "node" => &["node.exe", "npm.cmd"],
        "tsx" => &["node_modules/.bin/tsx.cmd"],
        "jdk" => &["bin/javac.exe", "bin/java.exe"],
        "gcc" => &["bin/gcc.exe", "bin/g++.exe"],
        "go" => &["bin/go.exe"],
        "rust" => &["cargo/bin/rustc.exe", "cargo/bin/cargo.exe"],
        "dotnet" => &["dotnet.exe"],
        "php" => &["php.exe"],
        "ruby" => &["bin/ruby.exe"],
        "kotlin" => &["bin/kotlinc.bat"],
        "dart" => &["bin/dart.exe"],
        "r" => &["bin/x64/Rscript.exe"],
        _ => return Err(format!("No installation verification rule exists for {}.", pack.id)),
    };

    let missing: Vec<&str> = required.iter()
        .copied()
        .filter(|relative| !root.join(relative).is_file())
        .collect();

    if !missing.is_empty() {
        return Err(format!(
            "{} installation is incomplete; missing: {}. The previous installation, if any, was preserved.",
            pack.name,
            missing.join(", ")
        ));
    }
    Ok(())
}

pub fn install_pack(pack: &Pack) -> Result<(), String> {
    let root = packs_root();
    fs::create_dir_all(&root)
        .map_err(|e| format!("Cannot create {}: {}", root.display(), e))?;

    // Build beside the live directory so the final rename stays on one volume.
    // Keep the previous version available until the replacement passes checks.
    let dest = pack_dir(pack.id);
    let staging = root.join(format!(".install-{}-{}", pack.id, std::process::id()));
    let backup = root.join(format!(".backup-{}-{}", pack.id, std::process::id()));
    let _ = fs::remove_dir_all(&staging);
    let _ = fs::remove_dir_all(&backup);
    fs::create_dir_all(&staging)
        .map_err(|e| format!("Cannot create staging directory: {}", e))?;

    update(|s| s.pack = pack.name.to_string());

    if let Err(error) = install_steps(pack, &staging).and_then(|_| verify_pack(pack, &staging)) {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }

    stage("Verifying installation");
    fs::write(staging.join(MARKER), b"verified-v1")
        .map_err(|e| {
            let _ = fs::remove_dir_all(&staging);
            format!("Could not write installation marker: {}", e)
        })?;

    let had_previous = dest.exists();
    if had_previous {
        fs::rename(&dest, &backup).map_err(|e| {
            let _ = fs::remove_dir_all(&staging);
            format!("Could not preserve the existing {} installation: {}", pack.name, e)
        })?;
    }

    if let Err(error) = fs::rename(&staging, &dest) {
        if had_previous {
            let _ = fs::rename(&backup, &dest);
        }
        let _ = fs::remove_dir_all(&staging);
        return Err(format!("Could not activate the new {} installation: {}", pack.name, error));
    }

    if had_previous {
        let _ = fs::remove_dir_all(&backup);
    }
    Ok(())
}

/// Downloads everything a language needs. Blocks until finished; the UI
/// polls `status()` for progress.
pub fn install_language(language: &str) -> Result<(), String> {
    if !available_for(language) {
        return Err(format!(
            "Barkalmo cannot download {language} automatically on this system. \
             Install it yourself and restart Barkalmo."
        ));
    }

    let missing: Vec<&'static Pack> = packs_for(language)
        .iter()
        .filter(|id| !is_installed(id))
        .filter_map(|id| find_pack(id))
        .collect();

    {
        let mut s = STATUS.lock().map_err(|e| e.to_string())?;
        if s.active {
            return Err("Another download is already running.".to_string());
        }
        *s = InstallStatus {
            active: true,
            language: language.to_string(),
            pack: String::new(),
            stage: "Starting".to_string(),
            downloaded_mb: 0.0,
            total_mb: None,
            step: 0,
            steps: missing.len() as u32,
            error: None,
        };
    }

    for pack in missing {
        update(|s| s.step += 1);

        if let Err(error) = install_pack(pack) {
            update(|s| {
                s.active = false;
                s.stage = "Failed".to_string();
                s.error = Some(error.clone());
            });
            return Err(error);
        }
    }

    update(|s| {
        s.active = false;
        s.stage = "Done".to_string();
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn leak(s: String) -> &'static str {
        Box::leak(s.into_boxed_str())
    }

    #[test]
    fn scans_json_strings() {
        let text = r#"{"assets":[{"name":"a","browser_download_url": "https:\/\/x.test\/a.zip"},{"browser_download_url":"https://x.test/b.7z"}]}"#;
        assert_eq!(
            json_strings(text, "browser_download_url"),
            vec!["https://x.test/a.zip", "https://x.test/b.7z"]
        );
    }

    #[test]
    fn language_to_packs() {
        assert_eq!(packs_for("typescript"), &["node", "tsx"]);
        assert_eq!(packs_for("rust"), &["gcc", "rust"]);
        assert!(packs_for("swift").is_empty());
        assert!(!available_for("swift"));
    }

    #[test]
    fn installs_are_verified_and_failed_replacements_preserve_previous_pack() {
        let root = env::temp_dir().join(format!("barkalmo-pack-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("src/python-3.12")).unwrap();
        fs::write(root.join("src/python-3.12/python.exe"), b"test executable").unwrap();
        fs::write(root.join("src/python-3.12/python312.dll"), b"test runtime").unwrap();

        // Build a tar.gz with one top-level folder, like real toolchain archives.
        let archive = root.join("python.tar.gz");
        let tar = Command::new("tar")
            .args(["-czf"])
            .arg(&archive)
            .arg("-C")
            .arg(root.join("src"))
            .arg("python-3.12")
            .status()
            .unwrap();
        assert!(tar.success());

        env::set_var("BARKALMO_DATA_DIR", root.join("data"));

        let pack = Pack {
            id: "python",
            name: "Python",
            size_mb: 1,
            install: Install::Archive {
                source: Source::Url(leak(format!("file://{}", archive.display()))),
                ext: "tar.gz",
            },
            bin_dirs: &[""],
        };

        install_pack(&pack).expect("verified install should succeed");
        assert!(pack_dir("python").join("python.exe").is_file());
        assert!(is_installed("python"));
        assert!(!downloads_dir().join("python.tar.gz").exists());

        // A failed replacement must not destroy the working installation.
        let broken = Pack {
            id: "python",
            name: "Python",
            size_mb: 1,
            install: Install::Archive {
                source: Source::Url("file:///definitely/not/here.zip"),
                ext: "zip",
            },
            bin_dirs: &[""],
        };
        assert!(install_pack(&broken).is_err());
        assert!(pack_dir("python").join("python.exe").is_file());
        assert!(is_installed("python"));

        // An archive that downloads but lacks the required runtime files is rejected.
        let incomplete_dir = root.join("incomplete");
        fs::create_dir_all(&incomplete_dir).unwrap();
        fs::write(incomplete_dir.join("python.exe"), b"only half the runtime").unwrap();
        assert!(verify_pack(&pack, &incomplete_dir).is_err());

        let _ = fs::remove_dir_all(&root);
        env::remove_var("BARKALMO_DATA_DIR");
    }
}

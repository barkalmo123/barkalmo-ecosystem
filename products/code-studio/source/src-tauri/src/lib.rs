mod executor;
mod packs;
mod runtime;
mod sandbox;

use executor::ExecutionResult;
use packs::InstallStatus;
use runtime::RuntimeInfo;

// `async` commands run on a worker thread, so a slow run or download
// never freezes the window.

#[tauri::command(async)]
fn get_runtimes() -> Vec<RuntimeInfo> {
    runtime::get_runtimes()
}

#[tauri::command(async)]
fn execute_code(
    language: String,
    code: String,
) -> Result<ExecutionResult, String> {
    sandbox::execute(&language, &code)
}

/// Downloads the toolchain(s) a language needs. Returns when finished.
#[tauri::command(async)]
fn install_language(language: String) -> Result<(), String> {
    packs::install_language(&language)
}

/// Progress of the running download (the UI polls this).
#[tauri::command]
fn get_install_status() -> InstallStatus {
    packs::status()
}

#[tauri::command]
fn barkalmo_ping() -> String {
    "Barkalmo native backend is running.".to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(
            tauri::generate_handler![
                get_runtimes,
                execute_code,
                install_language,
                get_install_status,
                barkalmo_ping
            ]
        )
        .run(tauri::generate_context!())
        .expect(
            "error while running Barkalmo Code Studio"
        );
}

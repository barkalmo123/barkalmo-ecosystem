#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_offline_company_device_keys::init())
        .run(tauri::generate_context!())
        .expect("Barkalmo Offline Company native application failed to start");
}

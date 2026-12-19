use serde::{Deserialize, Serialize};
use tauri::{plugin::{Builder, PluginApi, TauriPlugin}, AppHandle, Runtime};

#[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
mod desktop_provider;

#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager, State};

#[cfg(target_os = "android")]
const ANDROID_PLUGIN_ID: &str = "co.ke.barkalmo.offlinecompany.security";
#[cfg(target_os = "android")]
const ANDROID_PLUGIN_CLASS: &str = "OfflineCompanyDeviceKeysPlugin";

#[cfg(target_os = "android")]
#[derive(Clone)]
struct DeviceKeyPluginState<R: Runtime>(PluginHandle<R>);

#[cfg(target_os = "android")]
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateIdentityRequest {
    algorithm: String,
    extractable: bool,
    storage: String,
}

#[cfg(target_os = "android")]
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SignChallengeRequest {
    key_handle: String,
    challenge: String,
}

#[cfg(target_os = "android")]
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PublicKeyRequest {
    key_handle: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceIdentity {
    key_handle: String,
    public_key_pem: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SignatureResponse {
    signature: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PublicKeyResponse {
    public_key_pem: String,
}

fn initialize<R: Runtime>(
    app: &AppHandle<R>,
    api: PluginApi<R, ()>,
) -> Result<(), Box<dyn std::error::Error>> {
    #[cfg(target_os = "android")]
    {
        let handle = api.register_android_plugin(ANDROID_PLUGIN_ID, ANDROID_PLUGIN_CLASS).map_err(|error| Box::new(error) as Box<dyn std::error::Error>)?;
        app.manage(DeviceKeyPluginState(handle));
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, api);
    }
    Ok(())
}

#[cfg(target_os = "android")]
#[tauri::command]
async fn create_identity<R: Runtime>(
    state: State<'_, DeviceKeyPluginState<R>>,
    algorithm: String,
    extractable: bool,
    storage: String,
) -> Result<DeviceIdentity, String> {
    if algorithm != "Ed25519" || extractable || storage != "os-keystore" {
        return Err("Only non-exportable Ed25519 OS-keystore identities are permitted.".into());
    }
    state.0.run_mobile_plugin(
        "createIdentity",
        CreateIdentityRequest { algorithm, extractable, storage },
    ).map_err(|error| error.to_string())
}

#[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
#[tauri::command]
async fn create_identity(
    algorithm: String,
    extractable: bool,
    storage: String,
) -> Result<DeviceIdentity, String> {
    if algorithm != "Ed25519" || extractable || storage != "os-keystore" {
        return Err("Only non-exportable Ed25519 OS-keystore identities are permitted.".into());
    }
    desktop_provider::create_identity()
}

#[cfg(not(any(target_os = "android", target_os = "windows", target_os = "macos", target_os = "linux")))]
#[tauri::command]
async fn create_identity(
    _algorithm: String,
    _extractable: bool,
    _storage: String,
) -> Result<DeviceIdentity, String> {
    Err("The Offline Company secure-key provider is not implemented for this platform.".into())
}

#[cfg(target_os = "android")]
#[tauri::command]
async fn sign_challenge<R: Runtime>(
    state: State<'_, DeviceKeyPluginState<R>>,
    key_handle: String,
    challenge: String,
) -> Result<SignatureResponse, String> {
    if key_handle.len() < 16 || !(16..=8192).contains(&challenge.len()) {
        return Err("Invalid device key handle or server challenge.".into());
    }
    state.0.run_mobile_plugin(
        "signChallenge",
        SignChallengeRequest { key_handle, challenge },
    ).map_err(|error| error.to_string())
}

#[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
#[tauri::command]
async fn sign_challenge(
    key_handle: String,
    challenge: String,
) -> Result<SignatureResponse, String> {
    if key_handle.len() < 16 || !(16..=8192).contains(&challenge.len()) {
        return Err("Invalid device key handle or server challenge.".into());
    }
    desktop_provider::sign_challenge(&key_handle, &challenge)
}

#[cfg(not(any(target_os = "android", target_os = "windows", target_os = "macos", target_os = "linux")))]
#[tauri::command]
async fn sign_challenge(
    _key_handle: String,
    _challenge: String,
) -> Result<SignatureResponse, String> {
    Err("The Offline Company secure-key provider is not implemented for this platform.".into())
}

#[cfg(target_os = "android")]
#[tauri::command]
async fn get_public_key<R: Runtime>(
    state: State<'_, DeviceKeyPluginState<R>>,
    key_handle: String,
) -> Result<PublicKeyResponse, String> {
    if key_handle.len() < 16 {
        return Err("Invalid device key handle.".into());
    }
    state.0.run_mobile_plugin(
        "getPublicKey",
        PublicKeyRequest { key_handle },
    ).map_err(|error| error.to_string())
}

#[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
#[tauri::command]
async fn get_public_key(
    key_handle: String,
) -> Result<PublicKeyResponse, String> {
    if key_handle.len() < 16 {
        return Err("Invalid device key handle.".into());
    }
    desktop_provider::get_public_key(&key_handle)
}

#[cfg(not(any(target_os = "android", target_os = "windows", target_os = "macos", target_os = "linux")))]
#[tauri::command]
async fn get_public_key(
    _key_handle: String,
) -> Result<PublicKeyResponse, String> {
    Err("The Offline Company secure-key provider is not implemented for this platform.".into())
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("offline-company-device-keys")
        .invoke_handler(tauri::generate_handler![
            create_identity,
            sign_challenge,
            get_public_key
        ])
        .setup(initialize)
        .build()
}

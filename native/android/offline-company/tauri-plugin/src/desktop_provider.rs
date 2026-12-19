use base64::{engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}, Engine as _};
use ed25519_dalek::{Signer, SigningKey};
use keyring::Entry;
use rand::rngs::OsRng;
use uuid::Uuid;
use zeroize::Zeroize;

use crate::{DeviceIdentity, PublicKeyResponse, SignatureResponse};

const SERVICE: &str = "co.ke.barkalmo.offlinecompany.device-identity.v1";
const KEY_PREFIX: &str = "barkalmo-offline-company-ed25519:";
const PRIMARY_HANDLE_ACCOUNT: &str = "device-key-handle-v1";
const ED25519_SPKI_PREFIX: [u8; 12] = [
    0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
];

fn entry_for(handle: &str) -> Result<Entry, String> {
    if !handle.starts_with(KEY_PREFIX) || handle.len() > 128 {
        return Err("Invalid Offline Company device-key handle.".into());
    }
    Entry::new(SERVICE, handle).map_err(|e| format!("OS credential store unavailable: {e}"))
}

fn pem_for_public_key(public_key: &[u8; 32]) -> String {
    let mut der = Vec::with_capacity(ED25519_SPKI_PREFIX.len() + public_key.len());
    der.extend_from_slice(&ED25519_SPKI_PREFIX);
    der.extend_from_slice(public_key);
    let encoded = STANDARD.encode(der);
    let lines = encoded.as_bytes().chunks(64)
        .map(|line| std::str::from_utf8(line).unwrap_or(""))
        .collect::<Vec<_>>()
        .join("\n");
    format!("-----BEGIN PUBLIC KEY-----\n{lines}\n-----END PUBLIC KEY-----")
}

fn load_signing_key(handle: &str) -> Result<SigningKey, String> {
    let entry = entry_for(handle)?;
    let mut secret = entry.get_secret()
        .map_err(|e| format!("Device identity is unavailable in the OS credential store: {e}"))?;
    if secret.len() != 32 {
        secret.zeroize();
        return Err("Stored device identity has an invalid key length.".into());
    }
    let mut seed = [0u8; 32];
    seed.copy_from_slice(&secret);
    let signing_key = SigningKey::from_bytes(&seed);
    seed.zeroize();
    secret.zeroize();
    Ok(signing_key)
}

fn read_primary_handle() -> Result<Option<String>, String> {
    let pointer = Entry::new(SERVICE, PRIMARY_HANDLE_ACCOUNT)
        .map_err(|e| format!("OS credential store unavailable: {e}"))?;
    match pointer.get_password() {
        Ok(handle) => Ok(Some(handle)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("Could not read the device identity pointer from the OS credential store: {error}")),
    }
}

pub fn create_identity() -> Result<DeviceIdentity, String> {
    if let Some(existing_handle) = read_primary_handle()? {
        let existing_key = load_signing_key(&existing_handle)
            .map_err(|_| "A prior device identity is registered in the OS credential store but its private key is unavailable. Do not silently replace it; contact a Barkalmo Superadmin for device recovery.".to_string())?;
        return Ok(DeviceIdentity {
            key_handle: existing_handle,
            public_key_pem: pem_for_public_key(&existing_key.verifying_key().to_bytes()),
        });
    }

    let signing_key = SigningKey::generate(&mut OsRng);
    let handle = format!("{KEY_PREFIX}{}", Uuid::new_v4());
    let entry = entry_for(&handle)?;
    let mut seed = signing_key.to_bytes();
    let store_result = entry.set_secret(&seed)
        .map_err(|e| format!("Could not persist device identity in the OS credential store: {e}"));
    seed.zeroize();
    store_result?;
    let pointer = Entry::new(SERVICE, PRIMARY_HANDLE_ACCOUNT)
        .map_err(|e| format!("Could not access the OS credential store identity pointer: {e}"))?;
    if let Err(error) = pointer.set_password(&handle) {
        let _ = entry.delete_credential();
        return Err(format!("Could not preserve the device identity handle across application reinstalls: {error}"));
    }
    let public_key_pem = pem_for_public_key(&signing_key.verifying_key().to_bytes());
    Ok(DeviceIdentity { key_handle: handle, public_key_pem })
}

pub fn sign_challenge(handle: &str, challenge: &str) -> Result<SignatureResponse, String> {
    if !(16..=8192).contains(&challenge.len()) {
        return Err("Invalid server challenge.".into());
    }
    let signing_key = load_signing_key(handle)?;
    let signature = signing_key.sign(challenge.as_bytes());
    Ok(SignatureResponse {
        signature: URL_SAFE_NO_PAD.encode(signature.to_bytes()),
    })
}

pub fn get_public_key(handle: &str) -> Result<PublicKeyResponse, String> {
    let signing_key = load_signing_key(handle)?;
    Ok(PublicKeyResponse {
        public_key_pem: pem_for_public_key(&signing_key.verifying_key().to_bytes()),
    })
}

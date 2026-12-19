fn main() {
    tauri_plugin::Builder::new(&[
        "create_identity",
        "sign_challenge",
        "get_public_key",
    ])
    .build();
}

import { invoke, isTauri } from "@tauri-apps/api/core";

const COMMANDS = Object.freeze({
  create: "plugin:offline-company-device-keys|create_identity",
  sign: "plugin:offline-company-device-keys|sign_challenge",
  publicKey: "plugin:offline-company-device-keys|get_public_key"
});

function requireNativeRuntime() {
  if (!isTauri()) {
    throw new Error("The native secure-storage bridge is available only inside a signed Barkalmo native application.");
  }
}

function validateIdentity(value) {
  if (!value || typeof value.keyHandle !== "string" || value.keyHandle.length < 16 ||
      typeof value.publicKeyPem !== "string" || !value.publicKeyPem.includes("BEGIN PUBLIC KEY")) {
    throw new Error("The native security provider returned an invalid device identity.");
  }
  return Object.freeze({ keyHandle: value.keyHandle, publicKey: value.publicKeyPem });
}

export async function createNativeDeviceIdentity() {
  requireNativeRuntime();
  const result = await invoke(COMMANDS.create, {
    algorithm: "Ed25519",
    extractable: false,
    storage: "os-keystore"
  });
  return validateIdentity(result);
}

export async function signNativeDeviceChallenge(keyHandle, challenge) {
  requireNativeRuntime();
  if (typeof keyHandle !== "string" || keyHandle.length < 16 ||
      typeof challenge !== "string" || challenge.length < 16 || challenge.length > 8192) {
    throw new Error("The device key handle or server challenge is invalid.");
  }
  const result = await invoke(COMMANDS.sign, {
    keyHandle,
    challenge
  });
  if (!result || typeof result.signature !== "string" || !/^[A-Za-z0-9_-]+$/.test(result.signature)) {
    throw new Error("The native security provider returned an invalid signature.");
  }
  return result.signature;
}

export async function getNativeDevicePublicKey(keyHandle) {
  requireNativeRuntime();
  if (typeof keyHandle !== "string" || keyHandle.length < 16) {
    throw new Error("The device key handle is invalid.");
  }
  const result = await invoke(COMMANDS.publicKey, { keyHandle });
  return validateIdentity({ ...result, keyHandle }).publicKey;
}

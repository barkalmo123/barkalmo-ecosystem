import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function decodeKey(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const key = Buffer.from(value, "base64");
  return key.length === 32 ? key : null;
}
function aad({ accountId, authorizationId }) {
  if (![accountId, authorizationId].every(v => typeof v === "string" && v.trim())) {
    throw new TypeError("Account and authorization identifiers are required.");
  }
  return Buffer.from("barkalmo:ai-card-authorization:v1:" + accountId + ":" + authorizationId, "utf8");
}
export function createAiCardAuthorizationVault({ key, keyVersion = 1 } = {}) {
  const secret = decodeKey(key);
  if (!secret) throw new TypeError("BARKALMO_AI_CARD_AUTHORIZATION_KEY must be a base64-encoded 32-byte key.");
  if (!Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 32767) throw new TypeError("A positive authorization key version is required.");
  return Object.freeze({
    seal({ accountId, authorizationId, value } = {}) {
      if (!value || typeof value !== "object" || typeof value.authorizationCode !== "string" || !value.authorizationCode.trim() ||
          typeof value.email !== "string" || !value.email.trim()) throw new TypeError("Reusable authorization code and original transaction email are required.");
      const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", secret, iv);
      cipher.setAAD(aad({ accountId, authorizationId }));
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
      return Object.freeze({ ciphertext: ciphertext.toString("base64url"), iv: iv.toString("base64url"), tag: cipher.getAuthTag().toString("base64url"), keyVersion });
    },
    open({ accountId, authorizationId, ciphertext, iv, tag, keyVersion: storedVersion } = {}) {
      if (storedVersion !== keyVersion || ![ciphertext, iv, tag].every(v => typeof v === "string" && v.length > 0)) throw new Error("Unsupported or invalid Barkalmo AI card authorization envelope.");
      const decipher = createDecipheriv("aes-256-gcm", secret, Buffer.from(iv, "base64url"));
      decipher.setAAD(aad({ accountId, authorizationId }));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      const clear = Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
      const value = JSON.parse(clear);
      if (typeof value.authorizationCode !== "string" || typeof value.email !== "string") throw new Error("Invalid card authorization payload.");
      return Object.freeze(value);
    }
  });
}

import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

/** SHA-256 of the full key (same scheme as v0.2, so migrated keys keep working). */
export function hashApiKey(key) { return crypto.createHash("sha256").update(key).digest("hex"); }

/** Keys keep the v0.2 format: bdb_live_<43 url-safe chars>. */
export function newApiKey() { return "bdb_live_" + crypto.randomBytes(32).toString("base64url"); }

export const randomId = (prefix, bytes = 8) => `${prefix}_${crypto.randomBytes(bytes).toString("hex")}`;

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const dk = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${dk.toString("base64url")}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [alg, N, r, p, salt, hash] = String(stored).split("$");
    if (alg !== "scrypt") return false;
    const expected = Buffer.from(hash, "base64url");
    const dk = await scrypt(password, Buffer.from(salt, "base64url"), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
    return dk.length === expected.length && crypto.timingSafeEqual(dk, expected);
  } catch { return false; }
}

/** A stored hash to compare against when the account does not exist (keeps login timing uniform). */
export const DUMMY_HASH = await hashPassword("barkalmo-dummy-password");

export function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---- minimal HS256 JWT (no external dependency) ----
const b64 = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
const ISSUER = "barkalmo-db";

export function signToken(claims, secret, expiresInSeconds = 8 * 3600) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ ...claims, iss: ISSUER, iat: now, exp: now + expiresInSeconds });
  const sig = crypto.createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

export function verifyToken(token, secret) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("malformed token");
  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString());
  if (header.alg !== "HS256") throw new Error("unsupported algorithm");
  const expected = crypto.createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest();
  const actual = Buffer.from(parts[2], "base64url");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) throw new Error("bad signature");
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  if (claims.iss !== ISSUER) throw new Error("bad issuer");
  if (!Number.isInteger(claims.exp) || claims.exp < Math.floor(Date.now() / 1000)) throw new Error("token expired");
  return claims;
}

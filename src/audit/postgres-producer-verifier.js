import { createHmac, timingSafeEqual } from "node:crypto";
const invalid = () => Object.assign(new Error("Producer signature is invalid."), { code: "PRODUCER_UNVERIFIED" });
export function createPostgresProducerVerifier({ pool, resolveSecret, clock = () => Date.now(), maxClockSkewSeconds = 300 } = {}) {
  if (!pool || typeof pool.query !== "function" || typeof resolveSecret !== "function") throw new TypeError("Producer registry and secret resolver are required.");
  if (!Number.isInteger(maxClockSkewSeconds) || maxClockSkewSeconds < 30 || maxClockSkewSeconds > 900) throw new TypeError("Invalid producer timestamp window.");
  return async function verifyProducer({ producerId, signature, timestamp, rawBody } = {}) {
    if (typeof producerId !== "string" || typeof signature !== "string" || !/^v1=[a-f0-9]{64}$/i.test(signature) || typeof timestamp !== "string" || !/^\d{10}$/.test(timestamp) || !(rawBody instanceof Uint8Array)) throw invalid();
    const seconds = Number(timestamp);
    if (!Number.isSafeInteger(seconds) || Math.abs(Math.floor(clock() / 1000) - seconds) > maxClockSkewSeconds) throw invalid();
    const q = await pool.query("select product_id, active, key_version, revoked_at from audit_private.producer_registry where producer_id = $1", [producerId]);
    const row = q.rows?.[0];
    if (!row || row.active !== true || row.revoked_at != null || !Number.isInteger(row.key_version)) throw invalid();
    const secret = await resolveSecret({ producerId, keyVersion: row.key_version });
    if (typeof secret !== "string" || secret.length < 32) throw invalid();
    const expected = createHmac("sha256", secret).update(timestamp, "utf8").update(".", "utf8").update(rawBody).digest();
    const supplied = Buffer.from(signature.slice(3), "hex");
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw invalid();
    return Object.freeze({ verified: true, producerId, productId: row.product_id, keyVersion: row.key_version });
  };
}

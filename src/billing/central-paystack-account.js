import {createDecipheriv} from "node:crypto";

const text = value => typeof value === "string" && value.trim().length > 0;
const fail = (code, message, status = 503) => Object.assign(new Error(message), {code, status});

function encryptionKey(env) {
  const value = env?.BARKALMO_PAYMENT_CREDENTIALS_ENCRYPTION_KEY;
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value)) {
    throw fail("PAYMENT_ENCRYPTION_NOT_CONFIGURED", "The central payment credential encryption key is not configured.");
  }
  return Buffer.from(value, "hex");
}

function decryptCredentials(row, env) {
  if (!row?.credentials_ciphertext || !row.credentials_iv || !row.credentials_auth_tag || row.credential_key_version !== 1) {
    throw fail("CENTRAL_PAYMENT_CREDENTIALS_MISSING", "The selected central payment account has no usable credentials.", 409);
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(env), Buffer.from(row.credentials_iv, "base64"));
    decipher.setAuthTag(Buffer.from(row.credentials_auth_tag, "base64"));
    const raw = Buffer.concat([
      decipher.update(Buffer.from(row.credentials_ciphertext, "base64")),
      decipher.final()
    ]).toString("utf8");
    const credentials = JSON.parse(raw);
    if (!text(credentials?.secretKey) || !/^sk_(test|live)_/.test(credentials.secretKey)) {
      throw fail("CENTRAL_PAYMENT_CREDENTIALS_INVALID", "The selected central Paystack account credentials are invalid.", 409);
    }
    const expectedPrefix = row.environment === "production" ? "sk_live_" : "sk_test_";
    if (!credentials.secretKey.startsWith(expectedPrefix)) {
      throw fail("CENTRAL_PAYMENT_ENVIRONMENT_MISMATCH", "The Paystack key does not match the configured account environment.", 409);
    }
    return Object.freeze({ secretKey: credentials.secretKey });
  } catch (error) {
    if (error?.code?.startsWith("CENTRAL_PAYMENT_") || error?.code === "PAYMENT_ENCRYPTION_NOT_CONFIGURED") throw error;
    throw fail("CENTRAL_PAYMENT_CREDENTIALS_UNREADABLE", "The selected central payment credentials could not be decrypted.", 409);
  }
}

/**
 * Resolves the enabled, verified default Barkalmo-owned Paystack account.
 * Pass accountId to resolve the exact account previously attached to a payment,
 * even if the administrator has since changed the default account.
 */
export function createCentralPaystackAccountResolver({ pool, env = process.env } = {}) {
  if (!pool?.query) throw new TypeError("The central Paystack account resolver requires a database pool.");
  return async function resolveCentralPaystackAccount({ currency = "KES", accountId = null } = {}) {
    const normalizedCurrency = String(currency || "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
      throw fail("INVALID_PAYMENT_CURRENCY", "A valid three-letter payment currency is required.", 400);
    }
    if (accountId !== null && !text(String(accountId))) {
      throw fail("INVALID_PAYMENT_ACCOUNT", "A valid central payment account ID is required.", 400);
    }
    const result = await pool.query(
      accountId === null
        ? `select account_id,provider,method,display_name,environment,currency,customer_prompt_required,
             credentials_ciphertext,credentials_iv,credentials_auth_tag,credential_key_version
           from billing_private.platform_payment_accounts
           where provider='paystack' and enabled=true and is_default=true
             and verification_status='verified' and currency=$1
           limit 1`
        : `select account_id,provider,method,display_name,environment,currency,customer_prompt_required,
             credentials_ciphertext,credentials_iv,credentials_auth_tag,credential_key_version
           from billing_private.platform_payment_accounts
           where account_id=$1 and provider='paystack' and enabled=true
             and verification_status='verified' and currency=$2
           limit 1`,
      accountId === null ? [normalizedCurrency] : [String(accountId), normalizedCurrency]
    );
    const row = result.rows?.[0];
    if (!row) {
      throw fail(
        "CENTRAL_PAYMENT_ACCOUNT_UNAVAILABLE",
        accountId === null
          ? "No enabled, verified default Barkalmo Paystack account is configured for this currency."
          : "The original Barkalmo Paystack account for this payment is unavailable or not verified.",
        503
      );
    }
    const credentials = decryptCredentials(row, env);
    return Object.freeze({
      accountId: row.account_id,
      provider: row.provider,
      method: row.method,
      displayName: row.display_name,
      environment: row.environment,
      currency: String(row.currency).trim().toUpperCase(),
      customerPromptRequired: row.customer_prompt_required !== false,
      credentials
    });
  };
}

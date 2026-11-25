/**
 * Server-side service delivery and preview access policy.
 * This is a pure decision module: callers must load payment, entitlement,
 * schedule and authority data from trusted stores and enforce the result
 * before streaming any protected file or rendering a final export.
 */
const ACTIONS = new Set(["preview", "download", "export", "final-delivery", "screenshot-quality"]);
const OVERRIDE_PERMISSION = "admin:service-access:override";

function validDate(value, name) {
  if (value === null || value === undefined) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError(`${name} must be a valid date or null.`);
  return date;
}

function validOverride(override, { accountId, serviceId, now }) {
  if (!override || override.enabled !== true) return false;
  if (override.authorityVerified !== true ||
      !Array.isArray(override.permissions) ||
      !override.permissions.includes(OVERRIDE_PERMISSION)) return false;
  if (override.accountId !== accountId || override.serviceId !== serviceId) return false;
  if (typeof override.reason !== "string" || override.reason.trim().length < 8) return false;
  if (typeof override.authorityId !== "string" || !override.authorityId.trim()) return false;
  const expiresAt = validDate(override.expiresAt, "override.expiresAt");
  return !expiresAt || expiresAt.getTime() > now.getTime();
}

export function evaluateServiceAccess({
  accountId, serviceId, action, paymentStatus = "unpaid",
  accessStartsAt = null, accessEndsAt = null, now = new Date(),
  override = null
}) {
  if (typeof accountId !== "string" || !accountId.trim() ||
      typeof serviceId !== "string" || !serviceId.trim()) {
    throw new TypeError("accountId and serviceId are required.");
  }
  if (!ACTIONS.has(action)) throw new TypeError("Unsupported service access action.");
  const current = validDate(now, "now");
  const starts = validDate(accessStartsAt, "accessStartsAt");
  const ends = validDate(accessEndsAt, "accessEndsAt");
  if (starts && ends && ends.getTime() <= starts.getTime()) {
    throw new TypeError("accessEndsAt must be later than accessStartsAt.");
  }

  const authorityGranted = validOverride(override, { accountId, serviceId, now: current });
  const started = !starts || current.getTime() >= starts.getTime();
  const notExpired = !ends || current.getTime() < ends.getTime();
  const paid = paymentStatus === "paid";
  const entitled = authorityGranted || (paid && started && notExpired);

  if (action === "preview") {
    return Object.freeze({
      allowed: true,
      mode: entitled ? "unrestricted-preview" : "protected-preview",
      reason: authorityGranted ? "AUTHORITY_OVERRIDE" : paid && !started ? "ACCESS_NOT_STARTED" :
        paid && !notExpired ? "ACCESS_EXPIRED" : paid ? "ENTITLED" : "PAYMENT_REQUIRED",
      watermark: !entitled,
      disableDownload: !entitled,
      disableExport: !entitled,
      disableScreenshotQuality: !entitled
    });
  }

  if (!entitled) {
    const reason = !paid && !authorityGranted ? "PAYMENT_REQUIRED" :
      !started && !authorityGranted ? "ACCESS_NOT_STARTED" :
      !notExpired && !authorityGranted ? "ACCESS_EXPIRED" : "ACCESS_NOT_GRANTED";
    return Object.freeze({ allowed: false, reason });
  }
  return Object.freeze({
    allowed: true,
    reason: authorityGranted ? "AUTHORITY_OVERRIDE" : "ENTITLED",
    accessEndsAt: ends?.toISOString() ?? null
  });
}

export const SERVICE_ACCESS_ACTIONS = Object.freeze([...ACTIONS]);
export const SERVICE_ACCESS_OVERRIDE_PERMISSION = OVERRIDE_PERMISSION;

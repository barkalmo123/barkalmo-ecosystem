const LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const RESERVED_LABELS = new Set([
  "www", "mail", "ftp", "admin", "administrator", "api", "app", "auth",
  "billing", "cdn", "community", "dashboard", "dev", "docs", "help",
  "localhost", "login", "m", "ns1", "ns2", "portal", "root", "smtp",
  "staging", "status", "support", "test"
]);

export function normalizeHostname(input) {
  if (typeof input !== "string" || !input.trim()) throw new TypeError("Hostname is required.");
  const value = input.trim().toLowerCase().replace(/\.$/, "");
  if (value.length > 253 || value.includes("://") || /[\\s/@?#%\\\\]/.test(value)) {
    throw new TypeError("Hostname is not valid.");
  }
  let hostname;
  try {
    hostname = new URL(`https://${value}`).hostname.toLowerCase();
  } catch {
    throw new TypeError("Hostname is not valid.");
  }
  if (!hostname || hostname.length > 253 || hostname.includes("..")) throw new TypeError("Hostname is not valid.");
  const labels = hostname.split(".");
  if (labels.length < 2 || labels.some(label => !LABEL_PATTERN.test(label))) {
    throw new TypeError("Hostname must contain valid DNS labels.");
  }
  return hostname;
}

export function validateFreeSubdomainLabel(input, reserved = RESERVED_LABELS) {
  if (typeof input !== "string") return { valid: false, reason: "invalid_type" };
  const label = input.trim().toLowerCase();
  if (!LABEL_PATTERN.test(label)) return { valid: false, reason: "invalid_label" };
  if (reserved.has(label)) return { valid: false, reason: "reserved_label" };
  return { valid: true, label };
}

export function createFreeSubdomainHostname(label, baseDomain, reserved) {
  const result = validateFreeSubdomainLabel(label, reserved);
  if (!result.valid) {
    const error = new TypeError(`Free subdomain label rejected: ${result.reason}`);
    error.code = result.reason;
    throw error;
  }
  const base = normalizeHostname(baseDomain);
  return `${result.label}.${base}`;
}
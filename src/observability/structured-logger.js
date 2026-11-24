const SECRET_KEY = /(authorization|cookie|password|passwd|secret|token|api.?key|private.?key|credential)/i;

function redact(value, key = "", depth = 0) {
  if (SECRET_KEY.test(key)) return "[REDACTED]";
  if (depth > 5) return "[TRUNCATED]";
  if (Array.isArray(value)) return value.slice(0, 50).map(item => redact(item, "", depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).slice(0, 80).map(([childKey, childValue]) => [
      childKey,
      redact(childValue, childKey, depth + 1)
    ]));
  }
  if (typeof value === "string") return value.slice(0, 4000);
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  return String(value).slice(0, 500);
}

export function createStructuredLogger({ serviceId, write = line => console.log(line), now = () => new Date() } = {}) {
  if (typeof serviceId !== "string" || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(serviceId)) {
    throw new TypeError("A valid serviceId is required.");
  }
  if (typeof write !== "function" || typeof now !== "function") {
    throw new TypeError("write and now must be functions.");
  }

  function log(level, event, fields = {}) {
    if (!["debug", "info", "warn", "error"].includes(level)) throw new TypeError("Unsupported log level.");
    if (typeof event !== "string" || !event.trim()) throw new TypeError("event is required.");
    const record = {
      timestamp: now().toISOString(),
      level,
      serviceId,
      event: event.slice(0, 160),
      ...redact(fields)
    };
    write(JSON.stringify(record));
    return record;
  }

  return Object.freeze({
    debug: (event, fields) => log("debug", event, fields),
    info: (event, fields) => log("info", event, fields),
    warn: (event, fields) => log("warn", event, fields),
    error: (event, fields) => log("error", event, fields)
  });
}

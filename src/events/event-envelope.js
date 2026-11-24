const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9]*(\\.[a-z][a-z0-9_-]*)+$/;
const VERSION_PATTERN = /^\\d+\\.\\d+\\.\\d+$/;

export function validateEventEnvelope(event) {
  const errors = [];
  if (!event || typeof event !== "object" || Array.isArray(event)) {
    return { valid: false, errors: ["Event must be an object."] };
  }

  for (const field of ["eventId", "sourceService"]) {
    if (typeof event[field] !== "string" || !event[field].trim()) {
      errors.push(`${field} must be a non-empty string.`);
    }
  }
  if (typeof event.eventType !== "string" || !EVENT_TYPE_PATTERN.test(event.eventType)) {
    errors.push("eventType must be a dotted lowercase event name.");
  }
  if (typeof event.schemaVersion !== "string" || !VERSION_PATTERN.test(event.schemaVersion)) {
    errors.push("schemaVersion must use semantic version format.");
  }
  if (typeof event.occurredAt !== "string" || Number.isNaN(Date.parse(event.occurredAt))) {
    errors.push("occurredAt must be a valid date-time string.");
  }
  if (!event.payload || typeof event.payload !== "object" || Array.isArray(event.payload)) {
    errors.push("payload must be an object.");
  }
  for (const field of ["correlationId", "idempotencyKey"]) {
    if (event[field] !== undefined && (typeof event[field] !== "string" || event[field].length > 200)) {
      errors.push(`${field} must be a string no longer than 200 characters.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function createEventEnvelope(input) {
  const event = {
    eventId: input?.eventId,
    eventType: input?.eventType,
    schemaVersion: input?.schemaVersion ?? "1.0.0",
    sourceService: input?.sourceService,
    occurredAt: input?.occurredAt ?? new Date().toISOString(),
    ...(input?.correlationId ? { correlationId: input.correlationId } : {}),
    ...(input?.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    payload: input?.payload
  };
  const result = validateEventEnvelope(event);
  if (!result.valid) {
    const error = new TypeError(`Invalid event envelope: ${result.errors.join(" ")}`);
    error.validationErrors = result.errors;
    throw error;
  }
  return Object.freeze(event);
}
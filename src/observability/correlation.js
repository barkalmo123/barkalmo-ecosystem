const SAFE_CORRELATION_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

export function createCorrelationId({ incoming, idFactory } = {}) {
  if (typeof incoming === "string" && SAFE_CORRELATION_ID.test(incoming)) {
    return incoming;
  }
  if (typeof idFactory !== "function") {
    throw new TypeError("idFactory is required when no valid incoming correlation ID is supplied.");
  }
  const generated = idFactory();
  if (typeof generated !== "string" || !SAFE_CORRELATION_ID.test(generated)) {
    throw new TypeError("idFactory must return a safe correlation ID.");
  }
  return generated;
}

export function withCorrelationContext(context, operation) {
  if (!context || typeof context.correlationId !== "string" ||
      !SAFE_CORRELATION_ID.test(context.correlationId)) {
    throw new TypeError("A valid correlationId is required.");
  }
  if (typeof operation !== "function") throw new TypeError("operation must be a function.");
  return operation(Object.freeze({ ...context }));
}

import { validateEventEnvelope } from "./event-envelope.js";
import { createRetryPolicy } from "./retry-policy.js";

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function errorDetails(error) {
  return {
    name: typeof error?.name === "string" ? error.name.slice(0, 120) : "Error",
    message: String(error?.message ?? error).slice(0, 2000)
  };
}

/**
 * A transport-neutral dispatcher. Supply durable deduplication and delivery
 * adapters in production; this module does not create a queue or worker.
 */
export function createEventDispatcher({
  handle,
  deduplicator,
  retryPolicy = createRetryPolicy(),
  sleep = wait,
  onRetry = async () => {},
  onDeadLetter = async () => {},
  now = () => new Date()
} = {}) {
  if (typeof handle !== "function") throw new TypeError("handle must be a function.");
  if (!deduplicator || typeof deduplicator.has !== "function" || typeof deduplicator.mark !== "function") {
    throw new TypeError("A deduplicator adapter is required.");
  }
  if (!retryPolicy || !Number.isInteger(retryPolicy.maxAttempts) || typeof retryPolicy.delayForAttempt !== "function") {
    throw new TypeError("A valid retryPolicy is required.");
  }

  const inFlight = new Map();

  async function dispatch(event) {
    const validation = validateEventEnvelope(event);
    if (!validation.valid) {
      const error = new TypeError(`Invalid event envelope: ${validation.errors.join(" ")}`);
      error.validationErrors = validation.errors;
      throw error;
    }

    const key = event.idempotencyKey || event.eventId;
    if (inFlight.has(key)) return inFlight.get(key);

    const work = (async () => {
      if (await deduplicator.has(key)) return { status: "duplicate", eventId: event.eventId };

      let lastError;
      for (let attempt = 1; attempt <= retryPolicy.maxAttempts; attempt += 1) {
        try {
          await handle(event, { attempt, idempotencyKey: key });
          await deduplicator.mark(key);
          return { status: "processed", eventId: event.eventId, attempts: attempt };
        } catch (error) {
          lastError = error;
          if (attempt < retryPolicy.maxAttempts) {
            const delayMs = retryPolicy.delayForAttempt(attempt);
            await onRetry({ event, attempt, nextAttempt: attempt + 1, delayMs, error: errorDetails(error) });
            await sleep(delayMs);
          }
        }
      }

      const deadLetter = {
        event,
        failedAt: now().toISOString(),
        attempts: retryPolicy.maxAttempts,
        error: errorDetails(lastError)
      };
      await onDeadLetter(deadLetter);
      return { status: "dead-lettered", eventId: event.eventId, attempts: retryPolicy.maxAttempts };
    })();

    inFlight.set(key, work);
    try {
      return await work;
    } finally {
      inFlight.delete(key);
    }
  }

  return Object.freeze({ dispatch });
}
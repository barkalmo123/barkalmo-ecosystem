export function createRetryPolicy({
  maxAttempts = 4,
  baseDelayMs = 500,
  maxDelayMs = 30_000,
  jitterRatio = 0.2,
  random = Math.random
} = {}) {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new TypeError("maxAttempts must be an integer >= 1.");
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) throw new TypeError("baseDelayMs must be >= 0.");
  if (!Number.isFinite(maxDelayMs) || maxDelayMs < baseDelayMs) throw new TypeError("maxDelayMs must be >= baseDelayMs.");
  if (!Number.isFinite(jitterRatio) || jitterRatio < 0 || jitterRatio > 1) throw new TypeError("jitterRatio must be between 0 and 1.");

  return Object.freeze({
    maxAttempts,
    delayForAttempt(attempt) {
      if (!Number.isInteger(attempt) || attempt < 1) throw new TypeError("attempt must be an integer >= 1.");
      const ceiling = Math.min(maxDelayMs, baseDelayMs * (2 ** (attempt - 1)));
      const factor = 1 - jitterRatio + (2 * jitterRatio * random());
      return Math.max(0, Math.round(ceiling * factor));
    }
  });
}
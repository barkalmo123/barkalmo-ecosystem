/**
 * Adapter contract used by the dispatcher.
 * Production implementations must use durable, atomic storage with a unique key.
 */
export function createEventDeduplicator({ has, mark }) {
  if (typeof has !== "function" || typeof mark !== "function") {
    throw new TypeError("Deduplicator requires async has(key) and mark(key) functions.");
  }
  return Object.freeze({
    has: key => has(key),
    mark: key => mark(key)
  });
}

/**
 * In-memory reference implementation for local development and tests only.
 * It is not durable, shared across processes, or safe as a production ledger.
 */
export function createInMemoryEventDeduplicator() {
  const processed = new Set();
  return createEventDeduplicator({
    has: async key => processed.has(key),
    mark: async key => { processed.add(key); }
  });
}
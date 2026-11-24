import { createFreeSubdomainHostname } from "./hostname.js";

/**
 * Storage adapter contract:
 * reserveHostname({ hostname, ownerAccountId, projectId, createdAt }) must
 * atomically reserve a globally unique hostname and return true only once.
 * A production adapter must enforce a database unique constraint.
 */
export function createSubdomainAllocator({ baseDomain, store, now = () => new Date() } = {}) {
  if (!baseDomain) throw new TypeError("baseDomain is required.");
  if (!store || typeof store.reserveHostname !== "function" || typeof store.getHostname !== "function") {
    throw new TypeError("A hostname store adapter is required.");
  }

  async function allocate({ label, ownerAccountId, projectId }) {
    if (typeof ownerAccountId !== "string" || !ownerAccountId.trim()) throw new TypeError("ownerAccountId is required.");
    if (typeof projectId !== "string" || !projectId.trim()) throw new TypeError("projectId is required.");
    const hostname = createFreeSubdomainHostname(label, baseDomain);
    const existing = await store.getHostname(hostname);
    if (existing) return { status: "unavailable", hostname };

    const reserved = await store.reserveHostname({
      hostname,
      ownerAccountId,
      projectId,
      createdAt: now().toISOString()
    });
    if (!reserved) return { status: "unavailable", hostname };

    return { status: "reserved", hostname, ownerAccountId, projectId };
  }

  async function getOwnedHostname({ hostname, ownerAccountId }) {
    const record = await store.getHostname(hostname);
    if (!record || record.ownerAccountId !== ownerAccountId) return null;
    return record;
  }

  return Object.freeze({ allocate, getOwnedHostname });
}

/**
 * In-memory adapter for tests only. Its uniqueness check is atomic only within
 * this single JavaScript process; it is not a production persistence layer.
 */
export function createInMemoryHostnameStore() {
  const records = new Map();
  return Object.freeze({
    async getHostname(hostname) {
      return records.get(hostname) ?? null;
    },
    async reserveHostname(record) {
      if (records.has(record.hostname)) return false;
      records.set(record.hostname, Object.freeze({ ...record }));
      return true;
    }
  });
}
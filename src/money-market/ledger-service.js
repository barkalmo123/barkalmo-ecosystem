import { createHash } from "node:crypto";

const text = value => typeof value === "string" && value.trim().length > 0;
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });

function normalizeJournal(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw fail(400, "INVALID_JOURNAL", "A journal object is required.");
  if (!text(input.idempotencyKey) || input.idempotencyKey.length > 180) throw fail(400, "INVALID_IDEMPOTENCY_KEY", "A valid idempotency key is required.");
  if (!text(input.reference) || input.reference.length > 180) throw fail(400, "INVALID_REFERENCE", "A bounded source reference is required.");
  if (!text(input.eventType) || input.eventType.length > 100) throw fail(400, "INVALID_EVENT_TYPE", "A bounded event type is required.");
  if (!Array.isArray(input.entries) || input.entries.length < 2 || input.entries.length > 100) throw fail(400, "INVALID_ENTRIES", "A journal must contain between 2 and 100 entries.");
  const currency = input.currency;
  if (!/^[A-Z]{3}$/.test(currency || "")) throw fail(400, "INVALID_CURRENCY", "Currency must be a three-letter uppercase code.");
  const entries = input.entries.map((entry, index) => {
    if (!entry || !text(entry.accountId)) throw fail(400, "INVALID_ACCOUNT", "Every journal line requires an account ID.");
    if (!["debit", "credit"].includes(entry.side)) throw fail(400, "INVALID_SIDE", "Every journal line must be a debit or credit.");
    if (!Number.isSafeInteger(entry.amountMinor) || entry.amountMinor <= 0) throw fail(400, "INVALID_AMOUNT", "Journal amounts must be positive safe integers in minor currency units.");
    if (entry.currency !== undefined && entry.currency !== currency) throw fail(400, "MIXED_CURRENCY", "A journal cannot mix currencies.");
    return Object.freeze({ line: index + 1, accountId: entry.accountId.trim(), side: entry.side, amountMinor: entry.amountMinor, currency });
  });
  const debit = entries.filter(x => x.side === "debit").reduce((sum, x) => sum + BigInt(x.amountMinor), 0n);
  const credit = entries.filter(x => x.side === "credit").reduce((sum, x) => sum + BigInt(x.amountMinor), 0n);
  if (debit === 0n || credit === 0n || debit !== credit) throw fail(422, "UNBALANCED_JOURNAL", "Total debits must equal total credits and both sides must be non-zero.");
  const canonical = JSON.stringify({ reference: input.reference, eventType: input.eventType, currency, entries });
  const fingerprint = createHash("sha256").update(canonical).digest("hex");
  return Object.freeze({
    idempotencyKey: input.idempotencyKey.trim(),
    reference: input.reference.trim(),
    eventType: input.eventType.trim(),
    currency,
    totalMinor: debit.toString(),
    fingerprint,
    entries,
    metadata: input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata) ? input.metadata : {}
  });
}

/**
 * Financial journal domain boundary.
 *
 * The repository must provide withTransaction(work), findJournalByIdempotencyKey,
 * insertJournal and insertJournalEntries on the transaction object. A database
 * implementation must enforce a UNIQUE idempotency key and insert journal plus
 * lines in the same database transaction. This module intentionally has no
 * connection to Commerce, legacy Money Market credentials or a live database.
 */
export function createMoneyMarketLedgerService({ repository } = {}) {
  if (!repository || typeof repository.withTransaction !== "function") {
    throw new TypeError("A transaction-capable Money Market ledger repository is required.");
  }
  return Object.freeze({
    async post(input) {
      const journal = normalizeJournal(input);
      return repository.withTransaction(async tx => {
        const existing = await tx.findJournalByIdempotencyKey(journal.idempotencyKey);
        if (existing) {
          if (existing.fingerprint !== journal.fingerprint) {
            throw fail(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was already used for a different financial event.");
          }
          return Object.freeze({ ...existing, replayed: true });
        }
        const created = await tx.insertJournal({
          idempotencyKey: journal.idempotencyKey,
          reference: journal.reference,
          eventType: journal.eventType,
          currency: journal.currency,
          totalMinor: journal.totalMinor,
          fingerprint: journal.fingerprint,
          metadata: journal.metadata
        });
        if (!created || !text(created.id)) throw fail(500, "JOURNAL_CREATE_FAILED", "The ledger repository did not return a journal ID.");
        await tx.insertJournalEntries(created.id, journal.entries);
        return Object.freeze({ ...created, replayed: false });
      });
    }
  });
}

export { normalizeJournal as validateMoneyMarketJournal };

import test from "node:test";
import assert from "node:assert/strict";
import { createMoneyMarketLedgerService, validateMoneyMarketJournal } from "../src/money-market/ledger-service.js";

const journal = overrides => ({
  idempotencyKey: "paystack:event:evt-100",
  reference: "investment:inv-100",
  eventType: "investment_captured",
  currency: "KES",
  entries: [
    { accountId: "cash:paystack-clearing", side: "debit", amountMinor: 125000 },
    { accountId: "investor:principal", side: "credit", amountMinor: 125000 }
  ],
  ...overrides
});

function memoryRepository() {
  const journals = new Map();
  const lines = new Map();
  return {
    journals, lines,
    async withTransaction(work) {
      // The test adapter serializes calls just like the repository contract
      // must serialize a key with a unique constraint/advisory lock in Postgres.
      return work({
        findJournalByIdempotencyKey: async key => journals.get(key) || null,
        insertJournal: async row => {
          const created = { id: "journal-" + (journals.size + 1), ...row };
          journals.set(row.idempotencyKey, created);
          return created;
        },
        insertJournalEntries: async (id, entries) => lines.set(id, entries)
      });
    }
  };
}

test("accepts a balanced KES journal and preserves minor-unit amounts", () => {
  const normalized = validateMoneyMarketJournal(journal());
  assert.equal(normalized.totalMinor, "125000");
  assert.equal(normalized.entries[0].amountMinor, 125000);
});

test("rejects an unbalanced journal before opening a transaction", async () => {
  const repository = memoryRepository();
  let opened = false;
  const service = createMoneyMarketLedgerService({ repository: {
    withTransaction: async work => { opened = true; return repository.withTransaction(work); }
  }});
  await assert.rejects(service.post(journal({ entries: [
    { accountId: "cash", side: "debit", amountMinor: 125000 },
    { accountId: "investor", side: "credit", amountMinor: 124999 }
  ]})), { code: "UNBALANCED_JOURNAL", status: 422 });
  assert.equal(opened, false);
});

test("posts journal header and lines through one repository transaction", async () => {
  const repository = memoryRepository();
  const service = createMoneyMarketLedgerService({ repository });
  const result = await service.post(journal());
  assert.equal(result.replayed, false);
  assert.equal(repository.lines.get(result.id).length, 2);
});

test("replays an identical idempotency key without creating duplicate journal lines", async () => {
  const repository = memoryRepository();
  const service = createMoneyMarketLedgerService({ repository });
  const first = await service.post(journal());
  const replay = await service.post(journal());
  assert.equal(replay.id, first.id);
  assert.equal(replay.replayed, true);
  assert.equal(repository.journals.size, 1);
  assert.equal(repository.lines.size, 1);
});

test("rejects reuse of an idempotency key for a different financial event", async () => {
  const service = createMoneyMarketLedgerService({ repository: memoryRepository() });
  await service.post(journal());
  await assert.rejects(service.post(journal({ entries: [
    { accountId: "cash", side: "debit", amountMinor: 200000 },
    { accountId: "investor", side: "credit", amountMinor: 200000 }
  ]})), { code: "IDEMPOTENCY_CONFLICT", status: 409 });
});

test("rejects zero, fractional, unsafe and mixed-currency amounts", () => {
  for (const amountMinor of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => validateMoneyMarketJournal(journal({ entries: [
      { accountId: "cash", side: "debit", amountMinor },
      { accountId: "investor", side: "credit", amountMinor }
    ]})), { code: "INVALID_AMOUNT" });
  }
  assert.throws(() => validateMoneyMarketJournal(journal({ entries: [
    { accountId: "cash", side: "debit", amountMinor: 100, currency: "USD" },
    { accountId: "investor", side: "credit", amountMinor: 100 }
  ]})), { code: "MIXED_CURRENCY" });
});

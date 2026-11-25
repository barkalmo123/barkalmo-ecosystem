import test from "node:test";
import assert from "node:assert/strict";
import { createUsageLedgerService } from "../src/billing/usage-ledger.js";

function setup() {
  const events = [];
  const repository = {
    appendIdempotently: async event => {
      const existing = events.find(x => x.idempotencyKey === event.idempotencyKey);
      if (existing) return { eventId: existing.eventId, replayed: true };
      events.push(event); return { eventId: event.eventId, replayed: false };
    },
    getEvent: async ({ accountId, eventId }) => events.find(x => x.accountId === accountId && x.eventId === eventId) ?? null,
    listForAccount: async ({ accountId, limit }) => ({ events: events.filter(x => x.accountId === accountId).slice(0, limit), nextCursor: null })
  };
  const service = createUsageLedgerService({ repository, clock: () => new Date("2026-11-25T00:00:00.000Z") });
  return { service, events };
}

test("records committed usage as an append-only event", async () => {
  const { service, events } = setup();
  const result = await service.recordCommittedUsage({
    accountId:"acct-1",productId:"website-builder",feature:"ai-generation",units:2,
    reservationId:"res-1",outcomeId:"job-1",idempotencyKey:"commit-job-0001"
  });
  assert.equal(result.replayed, false);
  assert.equal(events[0].eventType, "usage_committed");
  assert.equal(events[0].units, 2);
});

test("same idempotency key returns the original event", async () => {
  const { service, events } = setup();
  const input = { accountId:"acct-1",productId:"website-builder",feature:"ai-generation",units:1,reservationId:"res-1",outcomeId:"job-1",idempotencyKey:"commit-job-0002" };
  const first = await service.recordCommittedUsage(input);
  const second = await service.recordCommittedUsage(input);
  assert.equal(second.eventId, first.eventId);
  assert.equal(second.replayed, true);
  assert.equal(events.length, 1);
});

test("records an account-scoped restoration adjustment referencing committed usage", async () => {
  const { service, events } = setup();
  const committed = await service.recordCommittedUsage({
    accountId:"acct-1",productId:"code-studio",feature:"execution",units:3,
    reservationId:"res-2",outcomeId:"run-2",idempotencyKey:"commit-run-0002"
  });
  const adjustment = await service.recordAdjustment({
    accountId:"acct-1",sourceEventId:committed.eventId,direction:"restore",units:1,
    reasonCode:"failed_execution",actor:{type:"system",id:"worker-1"},idempotencyKey:"adjust-run-0002"
  });
  assert.equal(events[1].eventType, "usage_adjusted");
  assert.equal(events[1].direction, "restore");
  assert.equal(adjustment.replayed, false);
});

test("does not allow adjustment of another account's event", async () => {
  const { service } = setup();
  const committed = await service.recordCommittedUsage({
    accountId:"acct-a",productId:"ai",feature:"generation",units:1,
    reservationId:"res-a",outcomeId:"job-a",idempotencyKey:"commit-a-00001"
  });
  await assert.rejects(service.recordAdjustment({
    accountId:"acct-b",sourceEventId:committed.eventId,direction:"restore",units:1,
    reasonCode:"support",actor:{type:"admin",id:"admin-1"},idempotencyKey:"adjust-b-00001"
  }), { code:"USAGE_EVENT_NOT_FOUND" });
});

test("rejects malformed adjustments and unsafe history limits", async () => {
  const { service } = setup();
  await assert.rejects(service.recordAdjustment({
    accountId:"acct-1",sourceEventId:"missing",direction:"restore",units:1,
    reasonCode:"support",actor:{type:"admin",id:"admin-1"},idempotencyKey:"adjust-00001"
  }), { code:"USAGE_EVENT_NOT_FOUND" });
  await assert.rejects(service.history({accountId:"acct-1",limit:101}), { code:"INVALID_USAGE_QUERY" });
});

test("returns a narrow safe history projection", async () => {
  const { service } = setup();
  await service.recordCommittedUsage({
    accountId:"acct-1",productId:"academy",feature:"certificate-export",units:1,
    reservationId:"res-3",outcomeId:"export-3",idempotencyKey:"commit-exp-0003"
  });
  const result = await service.history({accountId:"acct-1"});
  assert.equal(result.events.length,1);
  assert.equal("accountId" in result.events[0],false);
  assert.equal("idempotencyKey" in result.events[0],false);
});

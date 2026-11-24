import test from "node:test";
import assert from "node:assert/strict";
import { createEventEnvelope, validateEventEnvelope } from "../src/events/event-envelope.js";
import { createRetryPolicy } from "../src/events/retry-policy.js";
import { createInMemoryEventDeduplicator } from "../src/events/idempotency-store.js";
import { createEventDispatcher } from "../src/events/event-dispatcher.js";

const event = () => createEventEnvelope({
  eventId: "evt-1001",
  eventType: "academy.enrolment.created",
  sourceService: "academy",
  occurredAt: "2026-11-25T00:00:00.000Z",
  payload: { enrolmentId: "enr-42" }
});

test("creates and validates a versioned event envelope", () => {
  const value = event();
  assert.equal(value.schemaVersion, "1.0.0");
  assert.equal(validateEventEnvelope(value).valid, true);
  assert.equal(Object.isFrozen(value), true);
});

test("rejects malformed event envelopes", () => {
  const result = validateEventEnvelope({ eventId: "", eventType: "Bad Event", payload: [] });
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 4);
});

test("retry policy applies exponential backoff with deterministic jitter", () => {
  const policy = createRetryPolicy({
    maxAttempts: 3,
    baseDelayMs: 100,
    maxDelayMs: 500,
    jitterRatio: 0.2,
    random: () => 0.5
  });
  assert.equal(policy.delayForAttempt(1), 100);
  assert.equal(policy.delayForAttempt(2), 200);
  assert.equal(policy.delayForAttempt(3), 400);
});

test("dispatcher retries failures and records successful processing", async () => {
  let calls = 0;
  const delays = [];
  const dispatcher = createEventDispatcher({
    handle: async () => {
      calls += 1;
      if (calls < 3) throw new Error("temporary");
    },
    deduplicator: createInMemoryEventDeduplicator(),
    retryPolicy: createRetryPolicy({ maxAttempts: 3, baseDelayMs: 10, jitterRatio: 0, random: () => 0.5 }),
    sleep: async ms => delays.push(ms)
  });

  const result = await dispatcher.dispatch(event());
  assert.deepEqual(result, { status: "processed", eventId: "evt-1001", attempts: 3 });
  assert.equal(calls, 3);
  assert.deepEqual(delays, [10, 20]);
  assert.equal((await dispatcher.dispatch(event())).status, "duplicate");
});

test("dispatcher sends exhausted events to the dead-letter adapter", async () => {
  let deadLetter;
  const dispatcher = createEventDispatcher({
    handle: async () => { throw new Error("permanent failure"); },
    deduplicator: createInMemoryEventDeduplicator(),
    retryPolicy: createRetryPolicy({ maxAttempts: 2, baseDelayMs: 0, jitterRatio: 0 }),
    sleep: async () => {},
    onDeadLetter: async record => { deadLetter = record; },
    now: () => new Date("2026-11-25T01:00:00.000Z")
  });

  const result = await dispatcher.dispatch(event());
  assert.equal(result.status, "dead-lettered");
  assert.equal(deadLetter.attempts, 2);
  assert.equal(deadLetter.error.message, "permanent failure");
});

test("concurrent duplicate deliveries share one in-flight handler", async () => {
  let calls = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const dispatcher = createEventDispatcher({
    handle: async () => { calls += 1; await gate; },
    deduplicator: createInMemoryEventDeduplicator()
  });

  const first = dispatcher.dispatch(event());
  const second = dispatcher.dispatch(event());
  await Promise.resolve();
  release();
  const results = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(results[0].status, "processed");
  assert.equal(results[1].status, "processed");
});

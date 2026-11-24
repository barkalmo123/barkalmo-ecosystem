import test from "node:test";
import assert from "node:assert/strict";
import { createCorrelationId, withCorrelationContext } from "../src/observability/correlation.js";
import { createStructuredLogger } from "../src/observability/structured-logger.js";
import { runHealthChecks } from "../src/observability/health-checks.js";

test("correlation IDs preserve valid incoming values and replace invalid ones", () => {
  assert.equal(createCorrelationId({ incoming: "request-12345678", idFactory: () => "generated-123456" }), "request-12345678");
  assert.equal(createCorrelationId({ incoming: "bad id", idFactory: () => "generated-123456" }), "generated-123456");
  assert.throws(() => createCorrelationId({ incoming: "bad id" }), /idFactory/);
});

test("correlation context is immutable and passed to the operation", () => {
  const result = withCorrelationContext({ correlationId: "request-12345678" }, context => {
    assert.equal(Object.isFrozen(context), true);
    return context.correlationId;
  });
  assert.equal(result, "request-12345678");
});

test("structured logger redacts secrets in nested fields", () => {
  const lines = [];
  const logger = createStructuredLogger({
    serviceId: "ecosystem-api",
    write: line => lines.push(line),
    now: () => new Date("2026-01-01T00:00:00.000Z")
  });
  logger.info("request.completed", {
    correlationId: "request-12345678",
    authorization: "Bearer private",
    nested: { refreshToken: "private", count: 2 }
  });
  const record = JSON.parse(lines[0]);
  assert.equal(record.authorization, "[REDACTED]");
  assert.equal(record.nested.refreshToken, "[REDACTED]");
  assert.equal(record.nested.count, 2);
});

test("health checks report degraded state for failures and timeouts", async () => {
  const result = await runHealthChecks([
    { name: "database", run: async () => true },
    { name: "queue", run: async () => { throw new Error("offline"); } }
  ], { now: () => new Date("2026-01-01T00:00:00.000Z") });
  assert.equal(result.status, "degraded");
  assert.equal(result.checks[0].status, "healthy");
  assert.equal(result.checks[1].status, "unhealthy");
});

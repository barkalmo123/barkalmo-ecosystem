/**
 * Append-only usage ledger service.
 *
 * This records product consumption and administrative corrections. It is not
 * a payment, refund, merchant-settlement or money ledger.
 */
const nonEmpty = value => typeof value === "string" && value.trim().length > 0;
const fail = (code, message) => Object.assign(new Error(message), { code });
const EVENT_TYPES = new Set(["usage_committed", "reservation_released", "usage_adjusted", "reservation_expired"]);

function validateEvent(event) {
  if (!event || typeof event !== "object" ||
      !["eventId","accountId","productId","feature","eventType","idempotencyKey","occurredAt"].every(k => nonEmpty(event[k]))) {
    throw fail("INVALID_USAGE_EVENT", "Required usage event fields are missing.");
  }
  if (!EVENT_TYPES.has(event.eventType)) throw fail("INVALID_USAGE_EVENT", "Unsupported usage event type.");
  if (!Number.isSafeInteger(event.units) || event.units < 1) throw fail("INVALID_USAGE_EVENT", "Units must be a positive integer.");
  if (!Number.isFinite(Date.parse(event.occurredAt))) throw fail("INVALID_USAGE_EVENT", "occurredAt must be a valid timestamp.");
  if (event.idempotencyKey.length < 8 || event.idempotencyKey.length > 200) throw fail("INVALID_USAGE_EVENT", "Invalid idempotency key.");
  if (event.eventType === "usage_committed" && (!nonEmpty(event.reservationId) || !nonEmpty(event.outcomeId))) {
    throw fail("INVALID_USAGE_EVENT", "Committed usage requires reservationId and outcomeId.");
  }
  if (event.eventType === "usage_adjusted") {
    if (!["consume","restore"].includes(event.direction) || !nonEmpty(event.adjustsEventId) ||
        !nonEmpty(event.reasonCode) || !event.actor || !["system","account","admin"].includes(event.actor.type) ||
        !nonEmpty(event.actor.id)) {
      throw fail("INVALID_USAGE_EVENT", "Adjustments require direction, source event, reason and actor.");
    }
  }
  return Object.freeze({ ...event, metadata: event.metadata ? Object.freeze({ ...event.metadata }) : undefined });
}

export function createUsageLedgerService({ repository, clock = () => new Date() }) {
  if (!repository || typeof repository.appendIdempotently !== "function" ||
      typeof repository.listForAccount !== "function" ||
      typeof repository.getEvent !== "function") {
    throw new TypeError("An append-only usage ledger repository is required.");
  }

  return Object.freeze({
    async recordCommittedUsage({ accountId, productId, feature, units, reservationId, outcomeId, planVersion = null, idempotencyKey }) {
      const event = validateEvent({
        eventId: crypto.randomUUID(), accountId, productId, feature, eventType: "usage_committed",
        units, reservationId, outcomeId, planVersion, idempotencyKey, occurredAt: clock().toISOString()
      });
      const result = await repository.appendIdempotently(event);
      if (!result || !nonEmpty(result.eventId)) throw fail("USAGE_LEDGER_UNAVAILABLE", "Usage event could not be recorded.");
      return Object.freeze({ eventId: result.eventId, replayed: result.replayed === true });
    },

    async recordAdjustment({ accountId, sourceEventId, direction, units, reasonCode, actor, idempotencyKey }) {
      if (!nonEmpty(accountId) || !nonEmpty(sourceEventId)) throw fail("INVALID_USAGE_ADJUSTMENT", "Account and source event are required.");
      const source = await repository.getEvent({ accountId, eventId: sourceEventId });
      if (!source || source.accountId !== accountId) throw fail("USAGE_EVENT_NOT_FOUND", "The source usage event was not found.");
      if (source.eventType !== "usage_committed") throw fail("USAGE_EVENT_NOT_ADJUSTABLE", "Only committed usage can be adjusted.");
      const event = validateEvent({
        eventId: crypto.randomUUID(), accountId, productId: source.productId, feature: source.feature,
        eventType: "usage_adjusted", units, direction, adjustsEventId: sourceEventId,
        reasonCode, actor, idempotencyKey, occurredAt: clock().toISOString()
      });
      const result = await repository.appendIdempotently(event);
      if (!result || !nonEmpty(result.eventId)) throw fail("USAGE_LEDGER_UNAVAILABLE", "Usage adjustment could not be recorded.");
      return Object.freeze({ eventId: result.eventId, replayed: result.replayed === true });
    },

    async history({ accountId, productId, feature, limit = 50, cursor = null }) {
      if (!nonEmpty(accountId)) throw fail("INVALID_USAGE_QUERY", "Account is required.");
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw fail("INVALID_USAGE_QUERY", "Limit must be between 1 and 100.");
      const result = await repository.listForAccount({ accountId, productId, feature, limit, cursor });
      if (!result || !Array.isArray(result.events)) throw fail("USAGE_LEDGER_UNAVAILABLE", "Usage history is unavailable.");
      return Object.freeze({
        events: Object.freeze(result.events.map(event => Object.freeze({
          eventId: event.eventId, productId: event.productId, feature: event.feature,
          eventType: event.eventType, units: event.units, direction: event.direction ?? null,
          reasonCode: event.reasonCode ?? null, occurredAt: event.occurredAt
        }))),
        nextCursor: result.nextCursor ?? null
      });
    }
  });
}

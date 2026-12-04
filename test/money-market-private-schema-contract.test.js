import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL("../supabase/migrations/20261204160000_money_market_private_schema_foundation.sql", import.meta.url);
const migration = await readFile(migrationUrl, "utf8");

test("Money Market data is isolated in its own private schema", () => {
  assert.match(migration, /create schema if not exists money_market_private/i);
  assert.doesNotMatch(migration, /create table if not exists public\./i);
  assert.doesNotMatch(migration, /(?:from|join|references|into|update|table)\s+commerce\./i);
});

test("the investor and operational records bind to central Ecosystem identity", () => {
  assert.match(migration, /references identity_private\.accounts\(id\)/i);
  for (const table of ["investor_profiles", "investments", "withdrawal_requests", "provider_events", "journals", "journal_entries"]) {
    assert.match(migration, new RegExp("create table if not exists money_market_private\\." + table + "\\b", "i"));
  }
});

test("ledger idempotency and deferred double-entry balancing are enforced in PostgreSQL", () => {
  assert.match(migration, /idempotency_key text not null unique/i);
  assert.match(migration, /unique\(event_type, source_reference\)/i);
  assert.match(migration, /create constraint trigger money_market_journal_header_balanced/i);
  assert.match(migration, /create constraint trigger money_market_journal_entries_balanced/i);
  assert.match(migration, /deferrable initially deferred/i);
  assert.match(migration, /v_debits <> v_credits or v_debits <> v_total/i);
  assert.match(migration, /v_invalid_currency_count/i);
});

test("private schema tables force RLS and grant backend-only access", () => {
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /force row level security/i);
  assert.match(migration, /revoke all on money_market_private\.%I from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant all privileges on money_market_private\.%I to barkalmo_backend/i);
  assert.doesNotMatch(migration, /grant .* to service_role/i);
});

test("assisted access is scoped, consented, expiring and revocable", () => {
  assert.match(migration, /scopes text\[\] not null check \(cardinality\(scopes\) > 0\)/i);
  assert.match(migration, /consented_at timestamptz not null/i);
  assert.match(migration, /expires_at timestamptz not null/i);
  assert.match(migration, /revoked_at timestamptz/i);
});

test("ledger account currency definitions are immutable and trigger execution is private", () => {
  assert.ok(migration.includes("revoke update, delete, truncate on money_market_private.ledger_accounts from barkalmo_backend"));
  assert.ok(migration.includes("revoke all on function money_market_private.assert_journal_balanced() from public, anon, authenticated, service_role"));
  assert.ok(migration.includes("grant execute on function money_market_private.assert_journal_balanced() to barkalmo_backend"));
});

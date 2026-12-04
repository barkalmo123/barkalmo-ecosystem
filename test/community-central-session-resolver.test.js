import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityCentralSessionResolver } from '../src/community/central-session-resolver.js';

const subject = '123e4567-e89b-42d3-a456-426614174000';
const sessionId = '123e4567-e89b-42d3-a456-426614174001';
const identity = {
  subject, sessionId,
  verifiedIdentity: { provider: 'supabase-auth', emailVerified: true }
};

function fixture({ verifiedIdentity = identity.verifiedIdentity, rows = [{ id: subject, email: 'user@example.com', display_name: 'Member' }] } = {}) {
  const calls = [];
  return {
    calls,
    resolver: createCommunityCentralSessionResolver({
      authenticate: async token => {
        assert.equal(token, 'a'.repeat(32));
        return { ...identity, verifiedIdentity };
      },
      pool: { async query(sql, params) { calls.push({ sql, params }); return { rows }; } }
    })
  };
}

test('resolves only an active, email-verified central Supabase account', async () => {
  const { resolver, calls } = fixture();
  const result = await resolver('Bearer ' + 'a'.repeat(32));
  assert.equal(result.authenticated, true);
  assert.equal(result.emailVerified, true);
  assert.equal(result.subject, subject);
  assert.equal(result.email, 'user@example.com');
  assert.deepEqual(calls[0].params, [subject]);
  assert.match(calls[0].sql, /identity_private\.accounts/);
  assert.match(calls[0].sql, /identity_private\.external_identities/);
  assert.match(calls[0].sql, /a\.status = 'active'/);
  assert.match(calls[0].sql, /ei\.provider_subject = \$1/);
  assert.doesNotMatch(calls[0].sql, /a\.id::uuid/);
});

test('rejects absent, malformed and non-bearer authorization without calling auth', async () => {
  let authCalls = 0;
  const resolver = createCommunityCentralSessionResolver({
    authenticate: async () => { authCalls += 1; return identity; },
    pool: { async query() { throw new Error('Must not query'); } }
  });
  assert.equal(await resolver(null), null);
  assert.equal(await resolver('Basic abc'), null);
  assert.equal(await resolver('Bearer short'), null);
  assert.equal(authCalls, 0);
});

test('rejects unverified identities before database access', async () => {
  const { resolver, calls } = fixture({ verifiedIdentity: { provider: 'supabase-auth', emailVerified: false } });
  assert.equal(await resolver('Bearer ' + 'a'.repeat(32)), null);
  assert.equal(calls.length, 0);
});

test('rejects accounts absent, suspended or without active provider mapping', async () => {
  const { resolver } = fixture({ rows: [] });
  assert.equal(await resolver('Bearer ' + 'a'.repeat(32)), null);
});

test('rejects invalid central subjects before database access', async () => {
  let calls = 0;
  const resolver = createCommunityCentralSessionResolver({
    authenticate: async () => ({ ...identity, subject: 'not-a-uuid' }),
    pool: { async query() { calls += 1; return { rows: [] }; } }
  });
  assert.equal(await resolver('Bearer ' + 'a'.repeat(32)), null);
  assert.equal(calls, 0);
});

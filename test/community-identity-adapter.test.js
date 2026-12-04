import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityIdentityAdapter } from '../src/community/community-identity-adapter.js';

function fixture({ session = { authenticated: true, emailVerified: true, subject: 'central-user-1', email: 'person@example.test' }, initial = [] } = {}) {
  const records = [...initial];
  const mappings = {
    async findByCentralSubject(subject) { return records.find(x => x.centralSubject === subject) || null; },
    async findByCommunityUserId(id) { return records.find(x => x.communityUserId === id) || null; },
    async create(record) { records.push({ ...record }); }
  };
  return {
    records,
    adapter: createCommunityIdentityAdapter({ resolveCentralSession: async () => session, mappings })
  };
}

test('identity resolution requires a verified central session and an explicit mapping', async () => {
  const { adapter } = fixture();
  await assert.rejects(adapter.resolve('Bearer central-token'), error => error.code === 'COMMUNITY_PROFILE_LINK_REQUIRED' && error.status === 409);
});

test('identity resolution rejects unverified or unauthenticated central sessions', async () => {
  const { adapter } = fixture({ session: { authenticated: true, emailVerified: false, subject: 'central-user-1' } });
  await assert.rejects(adapter.resolve('Bearer central-token'), error => error.code === 'CENTRAL_SESSION_REQUIRED' && error.status === 401);
});

test('identity resolution checks both directions of the mapping', async () => {
  const { adapter } = fixture({ initial: [{ centralSubject: 'central-user-1', communityUserId: 'community-7' }] });
  const identity = await adapter.resolve('Bearer central-token');
  assert.deepEqual(identity, { centralSubject: 'central-user-1', communityUserId: 'community-7', email: 'person@example.test', displayName: null });
});

test('linking requires proof of control and never links by email alone', async () => {
  const { adapter, records } = fixture();
  await assert.rejects(adapter.link({ authorization: 'Bearer central-token', communityUserId: 'community-7' }), error => error.code === 'COMMUNITY_LINK_PROOF_REQUIRED' && error.status === 403);
  assert.equal(records.length, 0);
});

test('linking creates an explicit one-to-one mapping after proof', async () => {
  const { adapter, records } = fixture();
  const result = await adapter.link({
    authorization: 'Bearer central-token',
    communityUserId: 'community-7',
    proof: { verified: true, centralSubject: 'central-user-1', communityUserId: 'community-7' }
  });
  assert.equal(result.alreadyLinked, false);
  assert.deepEqual(records, [{ centralSubject: 'central-user-1', communityUserId: 'community-7' }]);
});

test('linking refuses conflicting account mappings but is idempotent for the same pair', async () => {
  const initial = [{ centralSubject: 'central-user-1', communityUserId: 'community-7' }];
  const { adapter } = fixture({ initial });
  const proof = { verified: true, centralSubject: 'central-user-1', communityUserId: 'community-7' };
  assert.equal((await adapter.link({ authorization: 'Bearer central-token', communityUserId: 'community-7', proof })).alreadyLinked, true);
  await assert.rejects(adapter.link({
    authorization: 'Bearer central-token',
    communityUserId: 'community-8',
    proof: { ...proof, communityUserId: 'community-8' }
  }), error => error.code === 'COMMUNITY_IDENTITY_MAPPING_CONFLICT' && error.status === 409);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityIdentityMappingRepository } from '../src/community/postgres-community-identity-mapping-repository.js';

const CENTRAL_ID = '123e4567-e89b-42d3-a456-426614174000';

function mockPool(rowsByQuery = []) {
  const calls = [];
  return {
    calls,
    pool: {
      async query(sql, params) {
        calls.push({ sql, params });
        const next = rowsByQuery.shift() || { rows: [], rowCount: 0 };
        if (next.error) throw next.error;
        return next;
      }
    }
  };
}

test('findByCentralSubject reads the existing Community Supabase Auth UUID mapping', async () => {
  const { pool, calls } = mockPool([{ rows: [{ id: 12, supabase_user_id: CENTRAL_ID }] }]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  assert.deepEqual(await repo.findByCentralSubject(CENTRAL_ID), { communityUserId: '12', centralSubject: CENTRAL_ID });
  assert.deepEqual(calls[0].params, [CENTRAL_ID]);
  assert.match(calls[0].sql, /community\\.users/);
  assert.match(calls[0].sql, /supabase_user_id = \$1::uuid/);
});

test('findByCommunityUserId returns null for an unlinked Community profile', async () => {
  const { pool } = mockPool([{ rows: [{ id: 12, supabase_user_id: null }] }]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  assert.equal(await repo.findByCommunityUserId('12'), null);
});

test('create attaches a Supabase Auth UUID only to an unlinked existing profile', async () => {
  const { pool, calls } = mockPool([{ rows: [{ id: 12 }], rowCount: 1 }]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  assert.deepEqual(await repo.create({ centralSubject: CENTRAL_ID, communityUserId: '12' }), { centralSubject: CENTRAL_ID, communityUserId: '12' });
  assert.match(calls[0].sql, /supabase_user_id = \$1::uuid/);
  assert.match(calls[0].sql, /supabase_user_id IS NULL/);
  assert.deepEqual(calls[0].params, [CENTRAL_ID, '12']);
});

test('create rejects a profile already linked to a different central subject', async () => {
  const anotherId = '123e4567-e89b-42d3-a456-426614174001';
  const { pool } = mockPool([
    { rows: [], rowCount: 0 },
    { rows: [{ id: 12, supabase_user_id: anotherId }] }
  ]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  await assert.rejects(repo.create({ centralSubject: CENTRAL_ID, communityUserId: '12' }), error => error.code === 'COMMUNITY_IDENTITY_MAPPING_CONFLICT' && error.status === 409);
});

test('create translates the existing unique index violation into an identity conflict', async () => {
  const duplicate = Object.assign(new Error('duplicate key'), { code: '23505' });
  const { pool } = mockPool([{ error: duplicate }]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  await assert.rejects(repo.create({ centralSubject: CENTRAL_ID, communityUserId: '12' }), error => error.code === 'COMMUNITY_IDENTITY_MAPPING_CONFLICT' && error.status === 409);
});

test('repository rejects malformed Community IDs and non-UUID central subjects before querying', async () => {
  const { pool, calls } = mockPool();
  const repo = createCommunityIdentityMappingRepository({ pool });
  await assert.rejects(repo.findByCommunityUserId('1 OR 1=1'), TypeError);
  await assert.rejects(repo.findByCentralSubject('central-abc'), TypeError);
  await assert.rejects(repo.create({ centralSubject: 'central-abc', communityUserId: '12' }), TypeError);
  assert.equal(calls.length, 0);
});

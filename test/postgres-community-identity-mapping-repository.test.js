import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityIdentityMappingRepository } from '../src/community/postgres-community-identity-mapping-repository.js';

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

test('findByCentralSubject reads the existing explicit mapping column', async () => {
  const { pool, calls } = mockPool([{ rows: [{ id: 12, barkalmo_account_id: 'central-abc' }] }]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  assert.deepEqual(await repo.findByCentralSubject('central-abc'), { communityUserId: '12', centralSubject: 'central-abc' });
  assert.deepEqual(calls[0].params, ['central-abc']);
  assert.match(calls[0].sql, /barkalmo_account_id/);
});

test('findByCommunityUserId returns null for an unlinked Community profile', async () => {
  const { pool } = mockPool([{ rows: [{ id: 12, barkalmo_account_id: null }] }]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  assert.equal(await repo.findByCommunityUserId('12'), null);
});

test('create attaches a central subject only to an unlinked existing profile', async () => {
  const { pool, calls } = mockPool([{ rows: [{ id: 12 }], rowCount: 1 }]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  assert.deepEqual(await repo.create({ centralSubject: 'central-abc', communityUserId: '12' }), { centralSubject: 'central-abc', communityUserId: '12' });
  assert.match(calls[0].sql, /barkalmo_account_id IS NULL/);
  assert.deepEqual(calls[0].params, ['central-abc', '12']);
});

test('create rejects a profile already linked to a different central subject', async () => {
  const { pool } = mockPool([
    { rows: [], rowCount: 0 },
    { rows: [{ id: 12, barkalmo_account_id: 'another-central-id' }] }
  ]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  await assert.rejects(repo.create({ centralSubject: 'central-abc', communityUserId: '12' }), error => error.code === 'COMMUNITY_IDENTITY_MAPPING_CONFLICT' && error.status === 409);
});

test('create translates the existing unique index violation into an identity conflict', async () => {
  const duplicate = Object.assign(new Error('duplicate key'), { code: '23505' });
  const { pool } = mockPool([{ error: duplicate }]);
  const repo = createCommunityIdentityMappingRepository({ pool });
  await assert.rejects(repo.create({ centralSubject: 'central-abc', communityUserId: '12' }), error => error.code === 'COMMUNITY_IDENTITY_MAPPING_CONFLICT' && error.status === 409);
});

test('repository rejects malformed Community user IDs before querying', async () => {
  const { pool, calls } = mockPool();
  const repo = createCommunityIdentityMappingRepository({ pool });
  await assert.rejects(repo.findByCommunityUserId('1 OR 1=1'), TypeError);
  assert.equal(calls.length, 0);
});

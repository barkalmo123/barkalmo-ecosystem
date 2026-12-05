import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityAuthorizationRepository } from '../src/community/postgres-community-authorization-repository.js';

test('reads Community profile authorization fields with a parameterized query', async () => {
  const calls = [];
  const repository = createCommunityAuthorizationRepository({
    pool: { async query(sql, params) {
      calls.push({ sql, params });
      return { rows: [{ id: 17, username: 'member17', role: 'admin', perms: ['groups'] }] };
    } }
  });
  const result = await repository.findUserAuthorization('17');
  assert.deepEqual(result, {
    communityUserId: '17', id: '17', username: 'member17', role: 'admin', permissions: ['groups'], perms: ['groups'], displayName: null, bio: null, email: null, phone: null, aiAutoReply: false
  });
  assert.deepEqual(calls[0].params, ['17']);
  assert.match(calls[0].sql, /SELECT id, username, role, perms, display_name, bio, email, phone, ai_auto_reply FROM community\.users/);
});

test('checks public, member, superadmin and explicitly granted group access in one read-only query', async () => {
  let call;
  const repository = createCommunityAuthorizationRepository({
    pool: { async query(sql, params) { call = { sql, params }; return { rows: [{ '?column?': 1 }] }; } }
  });
  assert.equal(await repository.canAccessGroup('17', 9), true);
  assert.deepEqual(call.params, ['17', '9']);
  assert.match(call.sql, /g\.is_public = true/);
  assert.match(call.sql, /u\.role = 'superadmin'/);
  assert.match(call.sql, /FROM community\.members/);
  assert.match(call.sql, /FROM community\.group_grants/);
  assert.doesNotMatch(call.sql, /INSERT|UPDATE|DELETE|CREATE|ALTER/i);
});

test('rejects malformed Community user and group IDs before querying', async () => {
  let calls = 0;
  const repository = createCommunityAuthorizationRepository({
    pool: { async query() { calls += 1; return { rows: [] }; } }
  });
  await assert.rejects(repository.findUserAuthorization('0'), TypeError);
  await assert.rejects(repository.canAccessGroup('17; DROP TABLE users', 9), TypeError);
  await assert.rejects(repository.canAccessGroup('17', '1 OR 1=1'), TypeError);
  assert.equal(calls, 0);
});

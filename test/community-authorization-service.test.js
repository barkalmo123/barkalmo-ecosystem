import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityAuthorizationService } from '../src/community/community-authorization-service.js';

const linkedIdentity = {
  async resolve(authorization) {
    assert.equal(authorization, 'Bearer central-session');
    return { centralSubject: 'central-user-1', communityUserId: '17' };
  }
};

test('resolves central identity to existing Community role and permissions', async () => {
  const service = createCommunityAuthorizationService({
    identity: linkedIdentity,
    repository: {
      async findUserAuthorization(id) {
        assert.equal(id, '17');
        return { communityUserId: '17', username: 'member17', role: 'admin', permissions: ['groups'] };
      },
      async canAccessGroup() { return true; }
    }
  });
  const principal = await service.resolvePrincipal('Bearer central-session');
  assert.equal(principal.centralSubject, 'central-user-1');
  assert.equal(principal.role, 'admin');
  assert.deepEqual([...principal.permissions], ['groups']);
  assert.equal(service.can(principal, 'groups'), true);
  assert.equal(service.can(principal, 'users'), false);
});

test('preserves superadmin and ordinary member permission semantics', () => {
  const service = createCommunityAuthorizationService({
    identity: linkedIdentity,
    repository: { async findUserAuthorization() {}, async canAccessGroup() { return false; } }
  });
  assert.equal(service.can({ role: 'superadmin', permissions: [] }, 'users'), true);
  assert.equal(service.can({ role: 'member', permissions: [] }, 'groups'), false);
});

test('denies access when the linked Community profile no longer exists', async () => {
  const service = createCommunityAuthorizationService({
    identity: linkedIdentity,
    repository: { async findUserAuthorization() { return null; }, async canAccessGroup() { return false; } }
  });
  await assert.rejects(
    service.resolvePrincipal('Bearer central-session'),
    error => error.code === 'COMMUNITY_PROFILE_UNAVAILABLE' && error.status === 409
  );
});

test('requires existing Community membership or grant for private group access', async () => {
  let allowed = false;
  const service = createCommunityAuthorizationService({
    identity: linkedIdentity,
    repository: {
      async findUserAuthorization() {
        return { communityUserId: '17', username: 'member17', role: 'admin', permissions: [] };
      },
      async canAccessGroup(userId, groupId) {
        assert.equal(userId, '17');
        assert.equal(groupId, 9);
        return allowed;
      }
    }
  });
  const principal = await service.resolvePrincipal('Bearer central-session');
  await assert.rejects(service.requireGroupAccess(principal, 9), error => error.code === 'COMMUNITY_ACCESS_DENIED');
  allowed = true;
  assert.equal(await service.requireGroupAccess(principal, 9), true);
});

test('enforces Community admin permissions without granting global admin rights', () => {
  const service = createCommunityAuthorizationService({
    identity: linkedIdentity,
    repository: { async findUserAuthorization() {}, async canAccessGroup() { return false; } }
  });
  const principal = { role: 'admin', permissions: ['groups'] };
  assert.equal(service.requirePermission(principal, 'groups'), true);
  assert.throws(() => service.requirePermission(principal, 'users'), error => error.code === 'COMMUNITY_PERMISSION_REQUIRED');
});

const forbidden = (message, code = 'COMMUNITY_ACCESS_DENIED') => {
  const error = new Error(message); error.status = 403; error.code = code; return error;
};

export function createCommunityAuthorizationService({ identity, repository }) {
  if (!identity || typeof identity.resolve !== 'function') throw new TypeError('A Community identity adapter is required.');
  if (!repository || typeof repository.findUserAuthorization !== 'function' || typeof repository.canAccessGroup !== 'function') throw new TypeError('A Community authorization repository is required.');
  const can = (principal, permission) => Boolean(principal && typeof permission === 'string' && permission.trim() &&
    (principal.role === 'superadmin' || (principal.role === 'admin' && principal.permissions.includes(permission))));
  async function requireGroupAccess(principal, groupId) {
    if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
    if (!await repository.canAccessGroup(principal.communityUserId, groupId)) throw forbidden('You do not have access to this Community group.');
    return true;
  }
  return Object.freeze({
    async resolvePrincipal(authorization) {
      const linked = await identity.resolve(authorization);
      const user = await repository.findUserAuthorization(linked.communityUserId);
      if (!user) { const error = new Error('The linked Community profile is no longer available.'); error.status = 409; error.code = 'COMMUNITY_PROFILE_UNAVAILABLE'; throw error; }
      return Object.freeze({ centralSubject: linked.centralSubject, communityUserId: user.communityUserId, username: user.username, role: user.role, permissions: Object.freeze([...user.permissions]), displayName: user.displayName, bio: user.bio, email: user.email, phone: user.phone, aiAutoReply: user.aiAutoReply });
    },
    can,
    requireGroupAccess,
    requirePermission(principal, permission) { if (!can(principal, permission)) throw forbidden('You do not have permission for this Community action.', 'COMMUNITY_PERMISSION_REQUIRED'); return true; },
    async listGroups(principal) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      return repository.listGroups(principal.communityUserId);
    },
    async listMessages(principal, groupId, limit=50) {
      await requireGroupAccess(principal, groupId);
      return repository.listMessages(groupId, limit);
    },
    async listGroupMembers(principal, groupId) {
      await requireGroupAccess(principal, groupId);
      return repository.listGroupMembers(groupId);
    }
  });
}

const forbidden = (message, code = 'COMMUNITY_ACCESS_DENIED') => {
  const error = new Error(message);
  error.status = 403;
  error.code = code;
  return error;
};

/**
 * Resolve a verified Ecosystem session to its explicitly linked Community profile,
 * then preserve Community's existing module-scoped role, permission and group rules.
 * No local password or Community JWT is issued or accepted here.
 */
export function createCommunityAuthorizationService({ identity, repository }) {
  if (!identity || typeof identity.resolve !== 'function') throw new TypeError('A Community identity adapter is required.');
  if (!repository || typeof repository.findUserAuthorization !== 'function' ||
      typeof repository.canAccessGroup !== 'function') {
    throw new TypeError('A Community authorization repository is required.');
  }

  return Object.freeze({
    async resolvePrincipal(authorization) {
      const linked = await identity.resolve(authorization);
      const user = await repository.findUserAuthorization(linked.communityUserId);
      if (!user) {
        const error = new Error('The linked Community profile is no longer available.');
        error.status = 409;
        error.code = 'COMMUNITY_PROFILE_UNAVAILABLE';
        throw error;
      }
      return Object.freeze({
        centralSubject: linked.centralSubject,
        communityUserId: user.communityUserId,
        username: user.username,
        role: user.role,
        permissions: Object.freeze([...user.permissions])
      });
    },

    can(principal, permission) {
      if (!principal || typeof permission !== 'string' || !permission.trim()) return false;
      return principal.role === 'superadmin' ||
        (principal.role === 'admin' && principal.permissions.includes(permission));
    },

    async requireGroupAccess(principal, groupId) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      const allowed = await repository.canAccessGroup(principal.communityUserId, groupId);
      if (!allowed) throw forbidden('You do not have access to this Community group.');
      return true;
    },

    requirePermission(principal, permission) {
      if (!this.can(principal, permission)) throw forbidden('You do not have permission for this Community action.', 'COMMUNITY_PERMISSION_REQUIRED');
      return true;
    }
  });
}

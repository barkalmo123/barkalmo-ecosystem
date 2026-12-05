const forbidden = (message, code = 'COMMUNITY_ACCESS_DENIED') => {
  const error = new Error(message); error.status = 403; error.code = code; return error;
};
const invalid = (message, code) => {
  const error = new Error(message); error.status = 400; error.code = code; return error;
};
const unavailable = () => {
  const error = new Error('This Community operation is not available yet.'); error.status = 503; error.code = 'COMMUNITY_OPERATION_UNAVAILABLE'; return error;
};
const positiveId = (value, field) => {
  const id = String(value ?? '').trim();
  if (!/^[1-9][0-9]*$/.test(id)) throw invalid('A valid ' + field + ' is required.', 'COMMUNITY_INVALID_ID');
  return id;
};
const textField = (value, field, max, fallback = '') => {
  if (value == null) return fallback;
  if (typeof value !== 'string') throw invalid(field + ' must be text.', 'COMMUNITY_PROFILE_FIELD_INVALID');
  return value.trim().slice(0, max);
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
      return Object.freeze({ centralSubject: linked.centralSubject, communityUserId: user.communityUserId, id: user.communityUserId, username: user.username, role: user.role, permissions: Object.freeze([...user.permissions]), perms: Object.freeze([...user.permissions]), displayName: user.displayName, bio: user.bio, email: user.email, phone: user.phone, aiAutoReply: user.aiAutoReply });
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
    },
    async sendMessage(principal, input = {}) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('A message object is required.', 'COMMUNITY_MESSAGE_INVALID');
      if (typeof repository.createMessage !== 'function') throw unavailable();
      const groupId = positiveId(input.groupId, 'group ID');
      if (typeof input.body === 'string' && input.body.trim().length > 2000) throw invalid('Messages cannot exceed 2000 characters.', 'COMMUNITY_MESSAGE_TOO_LONG');
      const body = textField(input.body, 'Message', 2000);
      if (!body) throw invalid('Write a message before sending.', 'COMMUNITY_MESSAGE_EMPTY');
      const replyToId = input.replyToId == null || input.replyToId === '' ? null : positiveId(input.replyToId, 'reply message ID');
      await requireGroupAccess(principal, groupId);
      return repository.createMessage({ communityUserId: principal.communityUserId, groupId, body, replyToId });
    },
    async updateOwnProfile(principal, input = {}) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('A profile object is required.', 'COMMUNITY_PROFILE_INVALID');
      if (typeof repository.updateOwnProfile !== 'function') throw unavailable();
      const profile = {
        displayName: textField(input.displayName ?? input.display_name, 'Display name', 40, principal.displayName ?? ''),
        phone: textField(input.phone, 'Phone', 20, principal.phone ?? ''),
        bio: textField(input.bio, 'About me', 300, principal.bio ?? '')
      };
      return repository.updateOwnProfile(principal.communityUserId, profile);
    },
    async listDmConversations(principal) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      if (typeof repository.listDmConversations !== 'function') throw unavailable();
      return repository.listDmConversations(principal.communityUserId);
    },
    async listDmMessages(principal, input = {}) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      if (typeof repository.listDmMessages !== 'function') throw unavailable();
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('A direct conversation target is required.', 'COMMUNITY_DM_INVALID');
      const recipientId = positiveId(input.userId ?? input.recipientId, 'member ID');
      if (recipientId === String(principal.communityUserId)) throw invalid('Choose another member for a direct conversation.', 'COMMUNITY_DM_SELF');
      const requested = Number(input.limit ?? 100);
      const limit = Number.isInteger(requested) ? Math.min(100, Math.max(1, requested)) : 100;
      return repository.listDmMessages(principal.communityUserId, recipientId, limit);
    },
    async sendDmMessage(principal, input = {}) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      if (typeof repository.createDmMessage !== 'function') throw unavailable();
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('A direct message object is required.', 'COMMUNITY_DM_INVALID');
      const recipientId = positiveId(input.userId ?? input.recipientId, 'member ID');
      if (recipientId === String(principal.communityUserId)) throw invalid('Choose another member for a direct conversation.', 'COMMUNITY_DM_SELF');
      if (typeof input.body === 'string' && input.body.trim().length > 2000) throw invalid('Direct messages cannot exceed 2000 characters.', 'COMMUNITY_DM_MESSAGE_TOO_LONG');
      const body = textField(input.body, 'Message', 2000);
      if (!body) throw invalid('Write a direct message before sending.', 'COMMUNITY_DM_MESSAGE_EMPTY');
      return repository.createDmMessage({ communityUserId: principal.communityUserId, recipientId, body });
    },
    async listAnnouncements(principal, input = {}) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      if (typeof repository.listAnnouncements !== 'function') throw unavailable();
      const requested = Number(input.limit ?? 50);
      const limit = Number.isInteger(requested) ? Math.min(100, Math.max(1, requested)) : 50;
      return repository.listAnnouncements(limit);
    },
    async createAnnouncement(principal, input = {}) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      if (!can(principal, 'announce')) throw forbidden('You do not have permission for this Community action.', 'COMMUNITY_PERMISSION_REQUIRED');
      if (typeof repository.createAnnouncement !== 'function') throw unavailable();
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('An announcement object is required.', 'COMMUNITY_ANNOUNCEMENT_INVALID');
      const title = textField(input.title, 'Announcement title', 100);
      const body = textField(input.body, 'Announcement', 2000);
      if (!title || !body) throw invalid('Enter both a title and announcement.', 'COMMUNITY_ANNOUNCEMENT_REQUIRED');
      return repository.createAnnouncement({ communityUserId: principal.communityUserId, title, body });
    },
    async deleteAnnouncement(principal, input = {}) {
      if (!principal?.communityUserId) throw forbidden('A linked Community profile is required.', 'COMMUNITY_PROFILE_REQUIRED');
      if (!can(principal, 'announce')) throw forbidden('You do not have permission for this Community action.', 'COMMUNITY_PERMISSION_REQUIRED');
      if (typeof repository.deleteAnnouncement !== 'function') throw unavailable();
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('An announcement ID is required.', 'COMMUNITY_ANNOUNCEMENT_INVALID');
      const announcementId = positiveId(input.id ?? input.announcementId, 'announcement ID');
      return repository.deleteAnnouncement({ communityUserId: principal.communityUserId, announcementId });
    }
  });
}

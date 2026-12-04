const required = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(name + ' must be a non-empty string.');
  }
  return value.trim();
};

/**
 * Build the Community-to-Ecosystem identity boundary.
 *
 * This adapter is intentionally not wired into the legacy Community server yet.
 * Callers must supply a trusted central-session resolver and a repository that
 * persists an explicit central-subject <-> Community-user mapping.
 */
export function createCommunityIdentityAdapter({ resolveCentralSession, mappings }) {
  if (typeof resolveCentralSession !== 'function') throw new TypeError('resolveCentralSession is required.');
  if (!mappings || typeof mappings.findByCentralSubject !== 'function' ||
      typeof mappings.findByCommunityUserId !== 'function' ||
      typeof mappings.create !== 'function') {
    throw new TypeError('A complete explicit identity mapping repository is required.');
  }

  return Object.freeze({
    async resolve(authorization) {
      const session = await resolveCentralSession(authorization);
      if (!session || session.authenticated !== true || session.emailVerified !== true) {
        const error = new Error('A verified Barkalmo account session is required.');
        error.status = 401;
        error.code = 'CENTRAL_SESSION_REQUIRED';
        throw error;
      }
      const subject = required(session.subject, 'central session subject');
      const mapped = await mappings.findByCentralSubject(subject);
      if (!mapped) {
        const error = new Error('This Barkalmo account has not been explicitly linked to a Community profile.');
        error.status = 409;
        error.code = 'COMMUNITY_PROFILE_LINK_REQUIRED';
        throw error;
      }
      const communityUserId = required(String(mapped.communityUserId ?? ''), 'Community user ID');
      const reverse = await mappings.findByCommunityUserId(communityUserId);
      if (!reverse || reverse.centralSubject !== subject) {
        const error = new Error('The Community account mapping is inconsistent.');
        error.status = 409;
        error.code = 'COMMUNITY_IDENTITY_MAPPING_CONFLICT';
        throw error;
      }
      return Object.freeze({
        centralSubject: subject,
        communityUserId,
        email: typeof session.email === 'string' ? session.email : null,
        displayName: typeof session.displayName === 'string' ? session.displayName : null
      });
    },

    async link({ authorization, communityUserId, proof }) {
      const session = await resolveCentralSession(authorization);
      if (!session || session.authenticated !== true || session.emailVerified !== true) {
        const error = new Error('A verified Barkalmo account session is required.');
        error.status = 401;
        error.code = 'CENTRAL_SESSION_REQUIRED';
        throw error;
      }
      const subject = required(session.subject, 'central session subject');
      const userId = required(String(communityUserId ?? ''), 'Community user ID');
      if (!proof || proof.verified !== true || proof.communityUserId !== userId || proof.centralSubject !== subject) {
        const error = new Error('Explicit proof of control over both accounts is required.');
        error.status = 403;
        error.code = 'COMMUNITY_LINK_PROOF_REQUIRED';
        throw error;
      }
      const [bySubject, byUser] = await Promise.all([
        mappings.findByCentralSubject(subject),
        mappings.findByCommunityUserId(userId)
      ]);
      if (bySubject || byUser) {
        if (bySubject?.communityUserId === userId && byUser?.centralSubject === subject) {
          return Object.freeze({ centralSubject: subject, communityUserId: userId, alreadyLinked: true });
        }
        const error = new Error('One of these accounts is already linked to a different identity.');
        error.status = 409;
        error.code = 'COMMUNITY_IDENTITY_MAPPING_CONFLICT';
        throw error;
      }
      await mappings.create({ centralSubject: subject, communityUserId: userId });
      return Object.freeze({ centralSubject: subject, communityUserId: userId, alreadyLinked: false });
    }
  });
}

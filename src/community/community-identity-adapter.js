const required = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ' must be a non-empty string.');
  return value.trim();
};

/**
 * Build the Community-to-Ecosystem identity boundary.
 * This adapter is not wired into the legacy Community server yet.
 * Proof verification must be implemented by a trusted server-side verifier.
 */
export function createCommunityIdentityAdapter({ resolveCentralSession, verifyCommunityProof, mappings }) {
  if (typeof resolveCentralSession !== 'function') throw new TypeError('resolveCentralSession is required.');
  if (typeof verifyCommunityProof !== 'function') throw new TypeError('verifyCommunityProof is required.');
  if (!mappings || typeof mappings.findByCentralSubject !== 'function' ||
      typeof mappings.findByCommunityUserId !== 'function' || typeof mappings.create !== 'function') {
    throw new TypeError('A complete explicit identity mapping repository is required.');
  }
  const centralSession = async authorization => {
    const session = await resolveCentralSession(authorization);
    if (!session || session.authenticated !== true || session.emailVerified !== true) {
      const error = new Error('A verified Barkalmo account session is required.');
      error.status = 401; error.code = 'CENTRAL_SESSION_REQUIRED'; throw error;
    }
    return { session, subject: required(session.subject, 'central session subject') };
  };
  return Object.freeze({
    async resolve(authorization) {
      const { session, subject } = await centralSession(authorization);
      const mapped = await mappings.findByCentralSubject(subject);
      if (!mapped) {
        const error = new Error('This Barkalmo account has not been explicitly linked to a Community profile.');
        error.status = 409; error.code = 'COMMUNITY_PROFILE_LINK_REQUIRED'; throw error;
      }
      const communityUserId = required(String(mapped.communityUserId ?? ''), 'Community user ID');
      const reverse = await mappings.findByCommunityUserId(communityUserId);
      if (!reverse || reverse.centralSubject !== subject) {
        const error = new Error('The Community account mapping is inconsistent.');
        error.status = 409; error.code = 'COMMUNITY_IDENTITY_MAPPING_CONFLICT'; throw error;
      }
      return Object.freeze({
        centralSubject: subject, communityUserId,
        email: typeof session.email === 'string' ? session.email : null,
        displayName: typeof session.displayName === 'string' ? session.displayName : null
      });
    },
    async link({ authorization, communityUserId, proof }) {
      const { subject, session } = await centralSession(authorization);
      const userId = required(String(communityUserId ?? ''), 'Community user ID');
      const verified = await verifyCommunityProof({ proof, session, centralSubject: subject, communityUserId: userId });
      if (verified !== true) {
        const error = new Error('Explicit proof of control over both accounts is required.');
        error.status = 403; error.code = 'COMMUNITY_LINK_PROOF_REQUIRED'; throw error;
      }
      const [bySubject, byUser] = await Promise.all([
        mappings.findByCentralSubject(subject), mappings.findByCommunityUserId(userId)
      ]);
      if (bySubject || byUser) {
        if (bySubject?.communityUserId === userId && byUser?.centralSubject === subject) {
          return Object.freeze({ centralSubject: subject, communityUserId: userId, alreadyLinked: true });
        }
        const error = new Error('One of these accounts is already linked to a different identity.');
        error.status = 409; error.code = 'COMMUNITY_IDENTITY_MAPPING_CONFLICT'; throw error;
      }
      await mappings.create({ centralSubject: subject, communityUserId: userId });
      return Object.freeze({ centralSubject: subject, communityUserId: userId, alreadyLinked: false });
    }
  });
}

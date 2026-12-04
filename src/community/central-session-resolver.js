const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function bearerToken(value) {
  if (typeof value !== 'string' || value.length > 8300) return null;
  const match = /^Bearer ([A-Za-z0-9._~-]{20,8192})$/.exec(value);
  return match?.[1] ?? null;
}

/**
 * Resolves either a bearer token (for trusted server-side callers) or the
 * already-verified identity object supplied by the Ecosystem API gateway.
 * The latter avoids forwarding raw credentials beyond the gateway boundary.
 * Both paths re-check the active central account/provider link in PostgreSQL.
 */
export function createCommunityCentralSessionResolver({ authenticate, pool } = {}) {
  if ( typeof authenticate !== 'function') throw new TypeError('The root Supabase Auth verifier is required.');
  if (!pool || typeof pool.query !== 'function') throw new TypeError('The Ecosystem PostgreSQL pool is required.');

  return async function resolveCentralSession(credential) {
    let identity = null;
    if (credential && typeof credential === 'object' && !Array.isArray(credential)) {
      identity = credential;
    } else {
      const token = bearerToken(credential);
      if (!token) return null;
      identity = await authenticate(token);
    }
    const subject = identity?.subject;
    if (!identity || typeof subject !== 'string' || !UUID.test(subject) ||
        typeof identity.sessionId !== 'string' || !UUID.test(identity.sessionId) ||
        identity.verifiedIdentity?.provider !== 'supabase-auth' ||
        identity.verifiedIdentity?.emailVerified !== true) return null;

    const result = await pool.query(
      `SELECT a.id, lower(coalesce(u.email, a.email)) AS email,
              coalesce(u.raw_user_meta_data->>'display_name',
                       u.raw_user_meta_data->>'full_name', a.display_name, '') AS display_name
         FROM identity_private.accounts a
         JOIN identity_private.external_identities ei
           ON ei.account_id = a.id
          AND ei.provider = 'supabase-auth'
          AND ei.provider_subject = $1
          AND ei.active = true
         JOIN auth.users u ON u.id = $1::uuid
        WHERE a.status = 'active'
          AND u.deleted_at IS NULL
          AND u.email_confirmed_at IS NOT NULL
        LIMIT 1`,
      [subject]
    );
    const account = result.rows?.[0];
    if (!account) return null;
    return Object.freeze({
      authenticated: true,
      emailVerified: true,
      subject,
      sessionId: identity.sessionId,
      email: typeof account.email === 'string' ? account.email : null,
      displayName: typeof account.display_name === 'string' ? account.display_name : null
    });
  };
}

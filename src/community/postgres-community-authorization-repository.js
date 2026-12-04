const asId = value => {
  const id = String(value ?? '').trim();
  if (!/^[1-9]\d*$/.test(id)) throw new TypeError('Community user ID must be a positive integer.');
  return id;
};

/**
 * Read-only access to Community's existing role, permission, membership and grant data.
 * This repository never creates or changes Community records.
 */
export function createCommunityAuthorizationRepository({ pool, schema = 'community' }) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required.');
  if (!['community', 'public'].includes(schema)) throw new TypeError('Unsupported Community schema.');
  const table = name => schema + '.' + name;
  return Object.freeze({
    async findUserAuthorization(communityUserId) {
      const id = asId(communityUserId);
      const result = await pool.query(
        `SELECT id, username, role, perms FROM ${table('users')} WHERE id = $1 LIMIT 1`,
        [id]
      );
      const row = result.rows?.[0];
      if (!row) return null;
      return Object.freeze({
        communityUserId: String(row.id),
        username: String(row.username),
        role: String(row.role),
        permissions: Array.isArray(row.perms) ? [...row.perms] : []
      });
    },
    async canAccessGroup(communityUserId, groupId) {
      const userId = asId(communityUserId);
      const group = asId(groupId);
      const result = await pool.query(
        `SELECT 1
           FROM ${table('users')} u
           JOIN ${table('chat_groups')} g ON g.id = $2
          WHERE u.id = $1
            AND (
              g.is_public = true
              OR u.role = 'superadmin'
              OR EXISTS (SELECT 1 FROM ${table('members')} m WHERE m.group_id = g.id AND m.user_id = u.id)
              OR (u.role = 'admin' AND EXISTS (
                SELECT 1 FROM ${table('group_grants')} gg WHERE gg.group_id = g.id AND gg.user_id = u.id
              ))
            )
          LIMIT 1`,
        [userId, group]
      );
      return Boolean(result.rows?.length);
    }
  });
}

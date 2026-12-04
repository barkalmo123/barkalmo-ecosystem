const asId = value => {
  const id = String(value ?? '').trim();
  if (!/^[1-9]\d*$/.test(id)) throw new TypeError('Community user ID must be a positive integer.');
  return id;
};

/** Read-only access to Community's existing role, permission, membership and grant data. */
export function createCommunityAuthorizationRepository({ pool, schema = 'community' }) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required.');
  if (!['community', 'public'].includes(schema)) throw new TypeError('Unsupported Community schema.');
  const table = name => schema + '.' + name;
  return Object.freeze({
    async findUserAuthorization(communityUserId) {
      const id = asId(communityUserId);
      const result = await pool.query(`SELECT id, username, role, perms, display_name, bio, email, phone, ai_auto_reply FROM ${table('users')} WHERE id = $1 LIMIT 1`, [id]);
      const row = result.rows?.[0];
      if (!row) return null;
      return Object.freeze({ communityUserId: String(row.id), username: String(row.username), role: String(row.role), permissions: Array.isArray(row.perms) ? [...row.perms] : [], displayName: row.display_name ?? null, bio: row.bio ?? null, email: row.email ?? null, phone: row.phone ?? null, aiAutoReply: row.ai_auto_reply === true });
    },
    async canAccessGroup(communityUserId, groupId) {
      const userId = asId(communityUserId), group = asId(groupId);
      const result = await pool.query(`SELECT 1 FROM ${table('users')} u JOIN ${table('chat_groups')} g ON g.id = $2
        WHERE u.id = $1 AND (g.is_public = true OR u.role = 'superadmin'
          OR EXISTS (SELECT 1 FROM ${table('members')} m WHERE m.group_id = g.id AND m.user_id = u.id)
          OR (u.role = 'admin' AND EXISTS (SELECT 1 FROM ${table('group_grants')} gg WHERE gg.group_id = g.id AND gg.user_id = u.id))) LIMIT 1`, [userId, group]);
      return Boolean(result.rows?.length);
    },
    async listGroups(communityUserId) {
      const userId = asId(communityUserId);
      const result = await pool.query(`SELECT g.id,g.name,g.description,g.is_public,g.ai_assistant,g.created_by,
        (SELECT count(*)::int FROM ${table('members')} m WHERE m.group_id=g.id) AS member_count
        FROM ${table('chat_groups')} g JOIN ${table('users')} u ON u.id=$1
        WHERE g.is_public=true OR u.role='superadmin'
          OR EXISTS (SELECT 1 FROM ${table('members')} m WHERE m.group_id=g.id AND m.user_id=u.id)
          OR (u.role='admin' AND EXISTS (SELECT 1 FROM ${table('group_grants')} gg WHERE gg.group_id=g.id AND gg.user_id=u.id))
        ORDER BY g.ai_assistant DESC,g.name ASC`, [userId]);
      return result.rows || [];
    },
    async listMessages(groupId, limit) {
      const group = asId(groupId);
      const result = await pool.query(`SELECT m.id,m.group_id,m.user_id,m.kind,m.body,m.ts,m.reply_to_id,
        u.username,u.display_name,p.body AS reply_body,pu.username AS reply_username FROM ${table('messages')} m
        JOIN ${table('users')} u ON u.id=m.user_id LEFT JOIN ${table('messages')} p ON p.id=m.reply_to_id LEFT JOIN ${table('users')} pu ON pu.id=p.user_id
        WHERE m.group_id=$1 ORDER BY m.id DESC LIMIT $2`, [group, limit]);
      return (result.rows || []).reverse();
    },
    async listGroupMembers(groupId) {
      const group = asId(groupId);
      const result = await pool.query(`SELECT u.id,u.username,u.display_name,u.role,u.bio
        FROM ${table('users')} u WHERE EXISTS (SELECT 1 FROM ${table('members')} m WHERE m.group_id=$1 AND m.user_id=u.id)
          OR EXISTS (SELECT 1 FROM ${table('chat_groups')} g WHERE g.id=$1 AND g.is_public=true) ORDER BY u.username ASC`, [group]);
      return result.rows || [];
    }
  });
}

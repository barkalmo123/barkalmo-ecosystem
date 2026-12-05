const asId = value => {
  const id = String(value ?? '').trim();
  if (!/^[1-9][0-9]*$/.test(id)) throw new TypeError('Community ID must be a positive integer.');
  return id;
};
const operationError = (status, code, message) => {
  const error = new Error(message); error.status = status; error.code = code; return error;
};
const withNumericTimestamp = row => row && row.ts != null ? { ...row, ts: Number(row.ts) } : row;
const profileFromRow = row => Object.freeze({
  communityUserId: String(row.id), id: String(row.id), username: String(row.username),
  displayName: row.display_name ?? null, bio: row.bio ?? null, email: row.email ?? null,
  phone: row.phone ?? null, aiAutoReply: row.ai_auto_reply === true,
  role: String(row.role), permissions: Array.isArray(row.perms) ? [...row.perms] : [],
  perms: Array.isArray(row.perms) ? [...row.perms] : []
});

/** Access to Community's existing profile, role, membership, message and grant records. */
export function createCommunityAuthorizationRepository({ pool, schema = 'community' }) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required.');
  if (!['community', 'public'].includes(schema)) throw new TypeError('Unsupported Community schema.');
  const table = name => schema + '.' + name;
  return Object.freeze({
    async findUserAuthorization(communityUserId) {
      const id = asId(communityUserId);
      const result = await pool.query(`SELECT id, username, role, perms, display_name, bio, email, phone, ai_auto_reply FROM ${table('users')} WHERE id = $1 LIMIT 1`, [id]);
      const row = result.rows?.[0];
      return row ? profileFromRow(row) : null;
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
      const result = await pool.query(`SELECT g.id,g.name,g.description,g.is_public,g.ai_assistant,g.created_by,true AS joined,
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
        WHERE m.group_id=$1 ORDER BY m.ts DESC,m.id DESC LIMIT $2`, [group, limit]);
      return (result.rows || []).reverse().map(withNumericTimestamp);
    },
    async listGroupMembers(groupId) {
      const group = asId(groupId);
      const result = await pool.query(`SELECT u.id,u.username,u.display_name,u.role,u.bio
        FROM ${table('members')} m JOIN ${table('users')} u ON u.id=m.user_id WHERE m.group_id=$1 ORDER BY u.username ASC`, [group]);
      return result.rows || [];
    },
    async createMessage({ communityUserId, groupId, body, replyToId = null } = {}) {
      const userId = asId(communityUserId), group = asId(groupId);
      const messageBody = typeof body === 'string' ? body.trim() : '';
      if (!messageBody || messageBody.length > 2000) throw operationError(400, 'COMMUNITY_MESSAGE_INVALID', 'Write a message of 1 to 2000 characters.');
      const replyId = replyToId == null || replyToId === '' ? null : asId(replyToId);
      if (typeof pool.connect !== 'function') throw operationError(503, 'COMMUNITY_TRANSACTION_UNAVAILABLE', 'Community writes require a transaction-capable database connection.');
      const client = await pool.connect();
      let inTransaction = false;
      try {
        await client.query('BEGIN'); inTransaction = true;
        const access = await client.query(`SELECT u.id,u.username FROM ${table('users')} u
          JOIN ${table('chat_groups')} g ON g.id=$2
          WHERE u.id=$1 AND u.verified=true AND (g.is_public=true OR u.role='superadmin'
            OR EXISTS (SELECT 1 FROM ${table('members')} m WHERE m.group_id=g.id AND m.user_id=u.id)
            OR (u.role='admin' AND EXISTS (SELECT 1 FROM ${table('group_grants')} gg WHERE gg.group_id=g.id AND gg.user_id=u.id)))
          LIMIT 1 FOR SHARE OF g`, [userId, group]);
        const actor = access.rows?.[0];
        if (!actor) throw operationError(403, 'COMMUNITY_ACCESS_DENIED', 'You do not have access to this Community group.');
        let reply = null;
        if (replyId !== null) {
          const found = await client.query(`SELECT m.id,m.body,u.username FROM ${table('messages')} m
            JOIN ${table('users')} u ON u.id=m.user_id WHERE m.id=$1 AND m.group_id=$2 LIMIT 1 FOR SHARE OF m`, [replyId, group]);
          reply = found.rows?.[0] || null;
          if (!reply) throw operationError(404, 'COMMUNITY_REPLY_NOT_FOUND', 'The message you are replying to is no longer available in this group.');
        }
        const ts = Date.now();
        const inserted = await client.query(`INSERT INTO ${table('messages')}(group_id,user_id,kind,body,ts,reply_to_id)
          VALUES($1,$2,'text',$3,$4,$5) RETURNING id`, [group, userId, messageBody, ts, reply?.id ?? null]);
        const messageId = inserted.rows?.[0]?.id;
        const loaded = await client.query(`SELECT m.id,m.group_id,m.user_id,m.kind,m.body,m.ts,m.reply_to_id,
          u.username,u.display_name,p.body AS reply_body,pu.username AS reply_username
          FROM ${table('messages')} m JOIN ${table('users')} u ON u.id=m.user_id
          LEFT JOIN ${table('messages')} p ON p.id=m.reply_to_id LEFT JOIN ${table('users')} pu ON pu.id=p.user_id
          WHERE m.id=$1 LIMIT 1`, [messageId]);
        const message = loaded.rows?.[0];
        if (!message) throw operationError(503, 'COMMUNITY_MESSAGE_READBACK_FAILED', 'The message was saved but could not be loaded.');
        await client.query(`INSERT INTO ${table('audit_logs')}(actor_id,actor_username,action,target_type,target_id,details,ts)
          VALUES($1,$2,'message.create','group',$3,$4::jsonb,$5)`,
          [userId, actor.username, String(group), JSON.stringify({ messageId: String(messageId), kind: 'text' }), ts]);
        await client.query('COMMIT'); inTransaction = false;
        return withNumericTimestamp(message);
      } catch (error) {
        if (inTransaction) await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally { client.release(); }
    },
    async updateOwnProfile(communityUserId, { displayName = '', phone = '', bio = '' } = {}) {
      const userId = asId(communityUserId);
      const values = [String(displayName ?? '').trim().slice(0, 40), String(phone ?? '').trim().slice(0, 20), String(bio ?? '').trim().slice(0, 300)];
      if (typeof pool.connect !== 'function') throw operationError(503, 'COMMUNITY_TRANSACTION_UNAVAILABLE', 'Community writes require a transaction-capable database connection.');
      const client = await pool.connect();
      let inTransaction = false;
      try {
        await client.query('BEGIN'); inTransaction = true;
        const updated = await client.query(`UPDATE ${table('users')} SET display_name=$1,phone=$2,bio=$3
          WHERE id=$4 AND verified=true
          RETURNING id,username,role,perms,display_name,bio,email,phone,ai_auto_reply`, [...values, userId]);
        const row = updated.rows?.[0];
        if (!row) throw operationError(404, 'COMMUNITY_PROFILE_UNAVAILABLE', 'The linked Community profile is no longer available.');
        await client.query(`INSERT INTO ${table('audit_logs')}(actor_id,actor_username,action,target_type,target_id,details,ts)
          VALUES($1,$2,'profile.update','user',$3,$4::jsonb,$5)`,
          [userId, row.username, String(userId), JSON.stringify({ changedFields: ['display_name', 'phone', 'bio'] }), Date.now()]);
        await client.query('COMMIT'); inTransaction = false;
        return profileFromRow(row);
      } catch (error) {
        if (inTransaction) await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally { client.release(); }
    },
    async listDmConversations(communityUserId) {
      const userId = asId(communityUserId);
      const result = await pool.query(`SELECT u.id,u.username,u.display_name,MAX(m.id) AS last_id,
        (array_agg(m.body ORDER BY m.id DESC))[1] AS last_message,
        (array_agg(m.ts ORDER BY m.id DESC))[1] AS last_ts
        FROM ${table('users')} u JOIN ${table('dm_messages')} m
          ON ((m.sender_id=$1 AND m.recipient_id=u.id) OR (m.recipient_id=$1 AND m.sender_id=u.id))
        WHERE u.id<>$1 AND u.verified=true AND u.role<>'bot'
        GROUP BY u.id ORDER BY MAX(m.id) DESC`, [userId]);
      return (result.rows || []).map(row => ({ ...row, last_ts: row.last_ts == null ? null : Number(row.last_ts) }));
    },
    async listDmMessages(communityUserId, otherUserId, limit = 100) {
      const userId = asId(communityUserId), other = asId(otherUserId);
      if (userId === other) throw operationError(400, 'COMMUNITY_DM_SELF', 'Choose another member for a direct conversation.');
      const target = await pool.query(`SELECT id FROM ${table('users')} WHERE id=$1 AND verified=true AND role<>'bot' LIMIT 1`, [other]);
      if (!target.rows?.length) throw operationError(404, 'COMMUNITY_DM_MEMBER_NOT_FOUND', 'The Community member was not found.');
      const result = await pool.query(`SELECT m.id,m.sender_id,m.recipient_id,m.body,m.ts,m.ai_generated,u.username,u.display_name
        FROM ${table('dm_messages')} m JOIN ${table('users')} u ON u.id=m.sender_id
        WHERE (m.sender_id=$1 AND m.recipient_id=$2) OR (m.sender_id=$2 AND m.recipient_id=$1)
        ORDER BY m.ts DESC,m.id DESC LIMIT $3`, [userId, other, limit]);
      return (result.rows || []).reverse().map(withNumericTimestamp);
    },
    async createDmMessage({ communityUserId, recipientId, body } = {}) {
      const senderId = asId(communityUserId), recipient = asId(recipientId);
      if (senderId === recipient) throw operationError(400, 'COMMUNITY_DM_SELF', 'Choose another member for a direct conversation.');
      const messageBody = typeof body === 'string' ? body.trim() : '';
      if (!messageBody || messageBody.length > 2000) throw operationError(400, 'COMMUNITY_DM_MESSAGE_INVALID', 'Write a direct message of 1 to 2000 characters.');
      if (typeof pool.connect !== 'function') throw operationError(503, 'COMMUNITY_TRANSACTION_UNAVAILABLE', 'Community writes require a transaction-capable database connection.');
      const client = await pool.connect();
      let inTransaction = false;
      try {
        await client.query('BEGIN'); inTransaction = true;
        const participants = await client.query(`SELECT id,username FROM ${table('users')}
          WHERE id IN ($1,$2) AND verified=true AND role<>'bot' ORDER BY id FOR SHARE`, [senderId, recipient]);
        const sender = participants.rows?.find(row => String(row.id) === senderId);
        const target = participants.rows?.find(row => String(row.id) === recipient);
        if (!sender) throw operationError(409, 'COMMUNITY_PROFILE_UNAVAILABLE', 'The linked Community profile is no longer available.');
        if (!target) throw operationError(404, 'COMMUNITY_DM_MEMBER_NOT_FOUND', 'The Community member was not found.');
        const ts = Date.now();
        const inserted = await client.query(`INSERT INTO ${table('dm_messages')}(sender_id,recipient_id,body,ts,ai_generated)
          VALUES($1,$2,$3,$4,false) RETURNING id`, [senderId, recipient, messageBody, ts]);
        const messageId = inserted.rows?.[0]?.id;
        const loaded = await client.query(`SELECT m.id,m.sender_id,m.recipient_id,m.body,m.ts,m.ai_generated,u.username,u.display_name
          FROM ${table('dm_messages')} m JOIN ${table('users')} u ON u.id=m.sender_id WHERE m.id=$1 LIMIT 1`, [messageId]);
        const message = loaded.rows?.[0];
        if (!message) throw operationError(503, 'COMMUNITY_DM_READBACK_FAILED', 'The direct message was saved but could not be loaded.');
        await client.query(`INSERT INTO ${table('audit_logs')}(actor_id,actor_username,action,target_type,target_id,details,ts)
          VALUES($1,$2,'dm.message.create','user',$3,$4::jsonb,$5)`,
          [senderId, sender.username, recipient, JSON.stringify({ messageId: String(messageId), recipientId: recipient }), ts]);
        await client.query('COMMIT'); inTransaction = false;
        return withNumericTimestamp(message);
      } catch (error) {
        if (inTransaction) await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally { client.release(); }
    },
    async listAnnouncements(limit = 50) {
      const result = await pool.query(`SELECT a.id,a.title,a.body,a.ts,u.username
        FROM ${table('announcements')} a LEFT JOIN ${table('users')} u ON u.id=a.user_id
        ORDER BY a.id DESC LIMIT $1`, [limit]);
      return (result.rows || []).map(row => ({ ...row, ts: row.ts == null ? null : Number(row.ts) }));
    },
    async createAnnouncement({ communityUserId, title, body } = {}) {
      const userId = asId(communityUserId);
      if (typeof pool.connect !== 'function') throw operationError(503, 'COMMUNITY_TRANSACTION_UNAVAILABLE', 'Community writes require a transaction-capable database connection.');
      const client = await pool.connect();
      let inTransaction = false;
      try {
        await client.query('BEGIN'); inTransaction = true;
        const authorResult = await client.query(`SELECT id,username FROM ${table('users')} WHERE id=$1 AND verified=true AND role<>'bot' LIMIT 1`, [userId]);
        const author = authorResult.rows?.[0];
        if (!author) throw operationError(409, 'COMMUNITY_PROFILE_UNAVAILABLE', 'The linked Community profile is no longer available.');
        const ts = Date.now();
        const inserted = await client.query(`INSERT INTO ${table('announcements')}(user_id,title,body,ts)
          VALUES($1,$2,$3,$4) RETURNING id,title,body,ts`, [userId, title, body, ts]);
        const row = inserted.rows?.[0];
        if (!row) throw operationError(503, 'COMMUNITY_ANNOUNCEMENT_READBACK_FAILED', 'The announcement could not be loaded after saving.');
        const announcement = { ...row, username: author.username, ts: Number(row.ts) };
        await client.query(`INSERT INTO ${table('audit_logs')}(actor_id,actor_username,action,target_type,target_id,details,ts)
          VALUES($1,$2,'announcement.create','announcement',$3,$4::jsonb,$5)`,
          [userId, author.username, String(row.id), JSON.stringify({ title }), ts]);
        await client.query('COMMIT'); inTransaction = false;
        return announcement;
      } catch (error) {
        if (inTransaction) await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally { client.release(); }
    },
    async deleteAnnouncement({ communityUserId, announcementId } = {}) {
      const userId = asId(communityUserId), id = asId(announcementId);
      if (typeof pool.connect !== 'function') throw operationError(503, 'COMMUNITY_TRANSACTION_UNAVAILABLE', 'Community writes require a transaction-capable database connection.');
      const client = await pool.connect();
      let inTransaction = false;
      try {
        await client.query('BEGIN'); inTransaction = true;
        const authorResult = await client.query(`SELECT id,username FROM ${table('users')} WHERE id=$1 AND verified=true AND role<>'bot' LIMIT 1`, [userId]);
        const author = authorResult.rows?.[0];
        if (!author) throw operationError(409, 'COMMUNITY_PROFILE_UNAVAILABLE', 'The linked Community profile is no longer available.');
        const deleted = await client.query(`DELETE FROM ${table('announcements')} WHERE id=$1 RETURNING id,title`, [id]);
        const row = deleted.rows?.[0];
        if (!row) throw operationError(404, 'COMMUNITY_ANNOUNCEMENT_NOT_FOUND', 'The announcement was not found.');
        const ts = Date.now();
        await client.query(`INSERT INTO ${table('audit_logs')}(actor_id,actor_username,action,target_type,target_id,details,ts)
          VALUES($1,$2,'announcement.delete','announcement',$3,$4::jsonb,$5)`,
          [userId, author.username, String(id), JSON.stringify({ title: row.title }), ts]);
        await client.query('COMMIT'); inTransaction = false;
        return { ok: true, id };
      } catch (error) {
        if (inTransaction) await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally { client.release(); }
    }
  });
}

const identityConflict = (message = 'The Community identity is already linked to another account.') => {
  const error = new Error(message);
  error.status = 409;
  error.code = 'COMMUNITY_IDENTITY_MAPPING_CONFLICT';
  return error;
};

const asCommunityId = value => {
  const id = String(value ?? '').trim();
  if (!/^[1-9]\\d*$/.test(id)) throw new TypeError('Community user ID must be a positive integer.');
  return id;
};

const asCentralSubject = value => {
  const subject = String(value ?? '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subject)) {
    throw new TypeError('Central subject must be a valid Supabase Auth UUID.');
  }
  return subject;
};

/**
 * Uses the existing community.users.supabase_user_id UUID column.
 * This column links a Community profile to the central Supabase Auth user;
 * no table or column is created and no migration is run.
 */
export function createCommunityIdentityMappingRepository({ pool, schema = 'community' }) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required.');
  if (!['community', 'public'].includes(schema)) throw new TypeError('Unsupported Community schema.');
  const table = schema + '.users';

  async function findByCentralSubject(subject) {
    const centralId = asCentralSubject(subject);
    const result = await pool.query(
      `SELECT id, supabase_user_id FROM ${table} WHERE supabase_user_id = $1::uuid LIMIT 1`,
      [centralId]
    );
    const row = result.rows?.[0];
    return row ? Object.freeze({ communityUserId: String(row.id), centralSubject: String(row.supabase_user_id) }) : null;
  }

  async function findByCommunityUserId(communityUserId) {
    const id = asCommunityId(communityUserId);
    const result = await pool.query(
      `SELECT id, supabase_user_id FROM ${table} WHERE id = $1 LIMIT 1`,
      [id]
    );
    const row = result.rows?.[0];
    return row?.supabase_user_id
      ? Object.freeze({ communityUserId: String(row.id), centralSubject: String(row.supabase_user_id) })
      : null;
  }

  return Object.freeze({
    findByCentralSubject,
    findByCommunityUserId,
    async create({ centralSubject, communityUserId }) {
      const centralId = asCentralSubject(centralSubject);
      const id = asCommunityId(communityUserId);
      try {
        const result = await pool.query(
          `UPDATE ${table} SET supabase_user_id = $1::uuid
            WHERE id = $2 AND supabase_user_id IS NULL RETURNING id`,
          [centralId, id]
        );
        if (result.rowCount === 1) return Object.freeze({ centralSubject: centralId, communityUserId: id });
        const existing = await findByCommunityUserId(id);
        if (existing?.centralSubject === centralId) return Object.freeze({ ...existing, alreadyLinked: true });
        throw identityConflict();
      } catch (error) {
        if (error?.code === '23505') throw identityConflict();
        throw error;
      }
    }
  });
}

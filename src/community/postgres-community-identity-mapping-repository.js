const identityConflict = (message = 'The Community identity is already linked to another account.') => {
  const error = new Error(message);
  error.status = 409;
  error.code = 'COMMUNITY_IDENTITY_MAPPING_CONFLICT';
  return error;
};

const asId = value => {
  const id = String(value ?? '').trim();
  if (!/^[1-9]\d*$/.test(id)) throw new TypeError('Community user ID must be a positive integer.');
  return id;
};

/**
 * PostgreSQL repository for the existing Community users.barkalmo_account_id
 * mapping column. It does not create tables or run migrations.
 */
export function createCommunityIdentityMappingRepository({ pool }) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required.');
  return Object.freeze({
    async findByCentralSubject(subject) {
      if (typeof subject !== 'string' || !subject.trim()) throw new TypeError('Central subject is required.');
      const result = await pool.query(
        'SELECT id, barkalmo_account_id FROM users WHERE barkalmo_account_id = $1 LIMIT 1',
        [subject.trim()]
      );
      const row = result.rows?.[0];
      return row ? Object.freeze({ communityUserId: String(row.id), centralSubject: row.barkalmo_account_id }) : null;
    },
    async findByCommunityUserId(communityUserId) {
      const id = asId(communityUserId);
      const result = await pool.query(
        'SELECT id, barkalmo_account_id FROM users WHERE id = $1 LIMIT 1',
        [id]
      );
      const row = result.rows?.[0];
      return row?.barkalmo_account_id
        ? Object.freeze({ communityUserId: String(row.id), centralSubject: row.barkalmo_account_id })
        : null;
    },
    async create({ centralSubject, communityUserId }) {
      if (typeof centralSubject !== 'string' || !centralSubject.trim()) throw new TypeError('Central subject is required.');
      const id = asId(communityUserId);
      try {
        const result = await pool.query(
          'UPDATE users SET barkalmo_account_id = $1 WHERE id = $2 AND barkalmo_account_id IS NULL RETURNING id',
          [centralSubject.trim(), id]
        );
        if (result.rowCount === 1) return Object.freeze({ centralSubject: centralSubject.trim(), communityUserId: id });
        const existing = await this.findByCommunityUserId(id);
        if (existing?.centralSubject === centralSubject.trim()) return Object.freeze({ ...existing, alreadyLinked: true });
        throw identityConflict();
      } catch (error) {
        if (error?.code === '23505') throw identityConflict();
        throw error;
      }
    }
  });
}

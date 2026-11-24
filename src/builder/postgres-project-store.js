function toIso(value) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) return new Date(value).toISOString();
  throw new TypeError("Database timestamp is invalid.");
}

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === "string") return JSON.parse(value);
  return value;
}

function mapProject(row) {
  if (!row) return null;
  return {
    projectId: row.project_id,
    ownerAccountId: row.owner_account_id,
    name: row.name,
    templateId: row.template_id,
    mode: row.editor_mode,
    html: row.html_source,
    css: row.css_source,
    js: row.js_source,
    contentFields: parseJson(row.content_fields, {}),
    customCodeEnabled: row.custom_code_enabled,
    status: row.status,
    currentVersion: row.current_version,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

function mapVersion(row) {
  if (!row) return null;
  return {
    projectId: row.project_id,
    ownerAccountId: row.owner_account_id,
    versionNumber: row.version_number,
    snapshot: parseJson(row.snapshot, {}),
    createdAt: toIso(row.created_at)
  };
}

function projectValues(project) {
  return [
    project.projectId,
    project.ownerAccountId,
    project.name,
    project.templateId,
    project.mode,
    project.html,
    project.css,
    project.js,
    JSON.stringify(project.contentFields),
    project.customCodeEnabled,
    project.status,
    project.currentVersion,
    project.createdAt,
    project.updatedAt
  ];
}

function validateOwnerQuery(projectId, ownerAccountId) {
  if (typeof projectId !== "string" || !projectId.trim() ||
      typeof ownerAccountId !== "string" || !ownerAccountId.trim()) {
    throw new TypeError("projectId and ownerAccountId are required.");
  }
}

export function createPostgresWebsiteProjectStore({ pool } = {}) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL pool with query() and connect() is required.");
  }

  async function transaction(operation) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      client.release();
    }
  }

  async function createProjectWithVersion({ project, version }) {
    return transaction(async client => {
      const inserted = await client.query(
        `insert into builder.website_projects
          (project_id, owner_account_id, name, template_id, editor_mode,
           html_source, css_source, js_source, content_fields, custom_code_enabled,
           status, current_version, created_at, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14)
         returning *`,
        projectValues(project)
      );
      await client.query(
        `insert into builder.website_project_versions
          (project_id, owner_account_id, version_number, snapshot, created_at)
         values ($1,$2,$3,$4::jsonb,$5)`,
        [version.projectId, version.ownerAccountId, version.versionNumber,
          JSON.stringify(version.snapshot), version.createdAt]
      );
      return mapProject(inserted.rows[0]);
    });
  }

  async function getProjectById({ projectId, ownerAccountId }) {
    validateOwnerQuery(projectId, ownerAccountId);
    const result = await pool.query(
      `select * from builder.website_projects
       where project_id = $1 and owner_account_id = $2
       limit 1`,
      [projectId, ownerAccountId]
    );
    return mapProject(result.rows[0]);
  }

  async function listProjectsByOwner(ownerAccountId, { limit, cursor } = {}) {
    if (typeof ownerAccountId !== "string" || !ownerAccountId.trim()) {
      throw new TypeError("ownerAccountId is required.");
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new TypeError("limit must be between 1 and 100.");
    }
    if (cursor !== undefined && (!cursor || typeof cursor.updatedAt !== "string" ||
        typeof cursor.projectId !== "string")) {
      throw new TypeError("cursor must contain updatedAt and projectId.");
    }
    const result = await pool.query(
      `select * from builder.website_projects
       where owner_account_id = $1
         and ($2::timestamptz is null or (updated_at, project_id) < ($2::timestamptz, $3::text))
       order by updated_at desc, project_id desc
       limit $4`,
      [ownerAccountId, cursor?.updatedAt ?? null, cursor?.projectId ?? null, limit + 1]
    );
    const rows = result.rows.map(mapProject);
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);
    return {
      items,
      nextCursor: hasMore && last ? { updatedAt: last.updatedAt, projectId: last.projectId } : null
    };
  }

  async function appendVersionIfCurrent({ projectId, ownerAccountId, expectedVersion, projectPatch, version }) {
    validateOwnerQuery(projectId, ownerAccountId);
    return transaction(async client => {
      const updated = await client.query(
        `update builder.website_projects
         set name = $4, template_id = $5, editor_mode = $6,
             html_source = $7, css_source = $8, js_source = $9,
             content_fields = $10::jsonb, custom_code_enabled = $11,
             current_version = $12, updated_at = $13
         where project_id = $1 and owner_account_id = $2 and current_version = $3
         returning *`,
        [
          projectId, ownerAccountId, expectedVersion, projectPatch.name,
          projectPatch.templateId, projectPatch.mode, projectPatch.html,
          projectPatch.css, projectPatch.js, JSON.stringify(projectPatch.contentFields),
          projectPatch.customCodeEnabled, projectPatch.currentVersion, projectPatch.updatedAt
        ]
      );
      if (!updated.rows[0]) return null;
      await client.query(
        `insert into builder.website_project_versions
          (project_id, owner_account_id, version_number, snapshot, created_at)
         values ($1,$2,$3,$4::jsonb,$5)`,
        [version.projectId, version.ownerAccountId, version.versionNumber,
          JSON.stringify(version.snapshot), version.createdAt]
      );
      return mapProject(updated.rows[0]);
    });
  }

  async function getVersionByNumber({ projectId, ownerAccountId, versionNumber }) {
    validateOwnerQuery(projectId, ownerAccountId);
    const result = await pool.query(
      `select v.* from builder.website_project_versions v
       inner join builder.website_projects p
         on p.project_id = v.project_id and p.owner_account_id = v.owner_account_id
       where v.project_id = $1 and v.owner_account_id = $2 and v.version_number = $3
       limit 1`,
      [projectId, ownerAccountId, versionNumber]
    );
    return mapVersion(result.rows[0]);
  }

  async function listVersions({ projectId, ownerAccountId, limit }) {
    validateOwnerQuery(projectId, ownerAccountId);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new TypeError("limit must be between 1 and 100.");
    }
    const result = await pool.query(
      `select v.* from builder.website_project_versions v
       inner join builder.website_projects p
         on p.project_id = v.project_id and p.owner_account_id = v.owner_account_id
       where v.project_id = $1 and v.owner_account_id = $2
       order by v.version_number desc
       limit $3`,
      [projectId, ownerAccountId, limit]
    );
    return result.rows.map(mapVersion);
  }

  return Object.freeze({
    createProjectWithVersion,
    getProjectById,
    listProjectsByOwner,
    appendVersionIfCurrent,
    getVersionByNumber,
    listVersions
  });
}

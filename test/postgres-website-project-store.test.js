import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresWebsiteProjectStore } from "../src/builder/postgres-project-store.js";

function mockPool({ updateRows = [] } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("update builder.website_projects")) return { rows: updateRows };
      if (sql.includes("insert into builder.website_projects")) return { rows: [{
        project_id: "project-123456",
        owner_account_id: "account-A",
        name: "Site",
        template_id: "studio-business",
        editor_mode: "visual",
        html_source: "<main/>",
        css_source: "",
        js_source: "",
        content_fields: {},
        custom_code_enabled: true,
        status: "draft",
        current_version: 1,
        created_at: new Date("2026-01-01T00:00:00.000Z"),
        updated_at: new Date("2026-01-01T00:00:00.000Z")
      }] };
      return { rows: [] };
    },
    release() { calls.push({ sql: "RELEASE", params: [] }); }
  };
  return {
    calls,
    async query(sql, params = []) { calls.push({ sql, params }); return { rows: [] }; },
    async connect() { return client; }
  };
}

const project = {
  projectId: "project-123456",
  ownerAccountId: "account-A",
  name: "Site",
  templateId: "studio-business",
  mode: "visual",
  html: "<main/>",
  css: "",
  js: "",
  contentFields: {},
  customCodeEnabled: true,
  status: "draft",
  currentVersion: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z"
};
const version = {
  projectId: project.projectId,
  ownerAccountId: project.ownerAccountId,
  versionNumber: 1,
  snapshot: { templateId: "studio-business", mode: "visual", html: "<main/>", css: "", js: "", contentFields: {}, customCodeEnabled: true },
  createdAt: project.createdAt
};

test("create writes project and initial version in one transaction", async () => {
  const pool = mockPool();
  const store = createPostgresWebsiteProjectStore({ pool });
  const result = await store.createProjectWithVersion({ project, version });
  assert.equal(result.ownerAccountId, "account-A");
  assert.equal(pool.calls[0].sql, "BEGIN");
  assert.ok(pool.calls.some(call => call.sql.includes("insert into builder.website_projects")));
  assert.ok(pool.calls.some(call => call.sql.includes("insert into builder.website_project_versions")));
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
  assert.equal(pool.calls.at(-1).sql, "RELEASE");
});

test("project lookup always scopes by both project ID and owner", async () => {
  const pool = mockPool();
  const store = createPostgresWebsiteProjectStore({ pool });
  await store.getProjectById({ projectId: project.projectId, ownerAccountId: "account-A" });
  const call = pool.calls[0];
  assert.match(call.sql, /project_id = \$1 and owner_account_id = \$2/);
  assert.deepEqual(call.params, [project.projectId, "account-A"]);
});

test("version append uses atomic owner and expected-version predicate", async () => {
  const pool = mockPool();
  const store = createPostgresWebsiteProjectStore({ pool });
  const result = await store.appendVersionIfCurrent({
    projectId: project.projectId,
    ownerAccountId: "account-A",
    expectedVersion: 3,
    projectPatch: { ...project, currentVersion: 4 },
    version: { ...version, versionNumber: 4 }
  });
  assert.equal(result, null);
  const update = pool.calls.find(call => call.sql.includes("update builder.website_projects"));
  assert.match(update.sql, /project_id = \$1 and owner_account_id = \$2 and current_version = \$3/);
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
});

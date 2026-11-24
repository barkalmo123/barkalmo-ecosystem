import test from "node:test";
import assert from "node:assert/strict";
import { createWebsiteProjectService } from "../src/builder/project-service.js";
import { createWebsiteProjectHandlers } from "../src/builder/project-handlers.js";

function createStore() {
  const projects = new Map();
  const versions = new Map();
  return {
    async createProjectWithVersion({ project, version }) {
      projects.set(project.projectId, structuredClone(project));
      versions.set(project.projectId, [structuredClone(version)]);
    },
    async getProjectById({ projectId, ownerAccountId }) { const project = projects.get(projectId); return project?.ownerAccountId === ownerAccountId ? structuredClone(project) : null; },
    async listProjectsByOwner(owner, { limit }) {
      return [...projects.values()].filter(p => p.ownerAccountId === owner).slice(0, limit);
    },
    async appendVersionIfCurrent({ projectId, ownerAccountId, expectedVersion, projectPatch, version }) {
      const current = projects.get(projectId);
      if (!current || current.ownerAccountId !== ownerAccountId || current.currentVersion !== expectedVersion) return null;
      const updated = { ...current, ...structuredClone(projectPatch) };
      projects.set(projectId, updated);
      versions.get(projectId).push(structuredClone(version));
      return structuredClone(updated);
    },
    async getVersionByNumber({ projectId, ownerAccountId, versionNumber }) {
      const project = projects.get(projectId);
      if (!project || project.ownerAccountId !== ownerAccountId) return null;
      return structuredClone(versions.get(projectId).find(v => v.versionNumber === versionNumber) ?? null);
    },
    async listVersions({ projectId, ownerAccountId, limit }) {
      const project = projects.get(projectId);
      if (!project || project.ownerAccountId !== ownerAccountId) return null;
      return structuredClone(versions.get(projectId).slice(-limit).reverse());
    }
  };
}

const snapshot = {
  templateId: "studio-business",
  mode: "visual",
  html: "<main>Hello</main>",
  css: "main { color: navy; }",
  js: "",
  contentFields: { headline: "Hello" },
  customCodeEnabled: true
};

function setup() {
  let id = 0;
  const service = createWebsiteProjectService({
    store: createStore(),
    idFactory: () => `project-id-${String(++id).padStart(4, "0")}`
  });
  const handlers = createWebsiteProjectHandlers({
    service,
    verifyAccessToken: async token => token === "account-a"
      ? { authenticated: true, subject: "account-A" }
      : token === "account-b"
        ? { authenticated: true, subject: "account-B" }
        : null
  });
  return handlers;
}

function request(path, { method = "GET", token = "account-a", body } = {}) {
  return new Request(`https://api.example.test/api/v1/builder/projects${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
}

test("project API requires a verified bearer token", async () => {
  const handlers = setup();
  assert.equal((await handlers.handle(request("", { token: null }))).status, 401);
  assert.equal((await handlers.handle(request("", { token: "invalid" }))).status, 401);
});

test("project API derives ownership from verified identity, not request body", async () => {
  const handlers = setup();
  const createdResponse = await handlers.handle(request("", {
    method: "POST",
    body: { name: "Site A", ownerAccountId: "attacker", snapshot }
  }));
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).data;
  assert.equal(created.ownerAccountId, "account-A");
  assert.equal((await handlers.handle(request(`/${created.projectId}`, { token: "account-b" }))).status, 404);
  assert.equal((await handlers.handle(request(`/${created.projectId}`))).status, 200);
});

test("project API returns conflict on stale version writes", async () => {
  const handlers = setup();
  const createdResponse = await handlers.handle(request("", { method: "POST", body: { name: "Site", snapshot } }));
  const created = (await createdResponse.json()).data;
  const updated = await handlers.handle(request(`/${created.projectId}`, {
    method: "PUT",
    body: { expectedVersion: 1, snapshot: { ...snapshot, html: "<main>new</main>" } }
  }));
  assert.equal(updated.status, 200);
  const stale = await handlers.handle(request(`/${created.projectId}`, {
    method: "PUT",
    body: { expectedVersion: 1, snapshot }
  }));
  assert.equal(stale.status, 409);
});

test("project API rejects unknown routes and oversized requests", async () => {
  const handlers = setup();
  assert.equal((await handlers.handle(request("/not-a-route"))).status, 404);
  const tooLarge = new Request("https://api.example.test/api/v1/builder/projects", {
    method: "POST",
    headers: { authorization: "Bearer account-a", "content-length": "900000" },
    body: "{}"
  });
  assert.equal((await handlers.handle(tooLarge)).status, 413);
});

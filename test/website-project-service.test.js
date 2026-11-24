import test from "node:test";
import assert from "node:assert/strict";
import { createWebsiteProjectService } from "../src/builder/project-service.js";

function createStore() {
  const projects = new Map();
  const versions = new Map();
  return {
    async createProjectWithVersion({ project, version }) {
      if (projects.has(project.projectId)) throw new Error("duplicate project");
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

const identity = subject => ({ authenticated: true, subject });
const snapshot = overrides => ({
  templateId: "studio-business",
  mode: "visual",
  html: "<main>Hello</main>",
  css: "main { color: navy; }",
  js: "",
  contentFields: { headline: "Hello" },
  customCodeEnabled: true,
  ...overrides
});

test("project creation requires verified identity and creates version one", async () => {
  const service = createWebsiteProjectService({
    store: createStore(),
    idFactory: () => "project-id-0001",
    now: () => new Date("2026-11-25T00:00:00.000Z")
  });
  await assert.rejects(service.create({ subject: "x" }, { name: "Site", snapshot: snapshot() }), /verified signed-in identity/);
  const created = await service.create(identity("account-A"), { name: "My site", snapshot: snapshot() });
  assert.equal(created.ownerAccountId, "account-A");
  assert.equal(created.currentVersion, 1);
  assert.equal(created.status, "draft");
});

test("users cannot read or list another account's projects", async () => {
  const service = createWebsiteProjectService({ store: createStore(), idFactory: () => "project-id-0002" });
  const created = await service.create(identity("account-A"), { name: "Private site", snapshot: snapshot() });
  assert.equal(await service.get(identity("account-B"), created.projectId), null);
  assert.deepEqual(await service.list(identity("account-B")), []);
  assert.equal(await service.versions(identity("account-B"), created.projectId), null);
});

test("version writes use optimistic concurrency and retain history", async () => {
  const service = createWebsiteProjectService({
    store: createStore(),
    idFactory: () => "project-id-0003",
    now: () => new Date("2026-11-25T00:00:01.000Z")
  });
  const created = await service.create(identity("account-A"), { name: "Site", snapshot: snapshot() });
  const updated = await service.save(identity("account-A"), {
    projectId: created.projectId,
    expectedVersion: 1,
    name: "Updated site",
    snapshot: snapshot({ html: "<main>Updated</main>" })
  });
  assert.equal(updated.currentVersion, 2);
  await assert.rejects(service.save(identity("account-A"), {
    projectId: created.projectId,
    expectedVersion: 1,
    name: "Stale write",
    snapshot: snapshot()
  }), error => error.status === 409 && error.code === "WEBSITE_PROJECT_VERSION_CONFLICT");
  assert.equal((await service.getVersion(identity("account-A"), created.projectId, 1)).versionNumber, 1);
});

test("project snapshots enforce field types and size limits", async () => {
  const service = createWebsiteProjectService({ store: createStore(), idFactory: () => "project-id-0004" });
  await assert.rejects(service.create(identity("account-A"), { name: "Site", snapshot: snapshot({ js: 4 }) }), /js must be text/);
  await assert.rejects(service.create(identity("account-A"), { name: "Site", snapshot: snapshot({ html: "x".repeat(200001) }) }), /html must be text/);
  await assert.rejects(service.create(identity("account-A"), { name: "   ", snapshot: snapshot() }), /Project name/);
});

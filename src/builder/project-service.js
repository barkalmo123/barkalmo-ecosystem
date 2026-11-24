const MAX_NAME_LENGTH = 120;
const MAX_HTML_LENGTH = 200_000;
const MAX_CSS_LENGTH = 200_000;
const MAX_JS_LENGTH = 100_000;
const MAX_CONTENT_FIELDS = 50;
const MAX_FIELD_LENGTH = 10_000;

function requireIdentity(identity) {
  if (!identity || identity.authenticated !== true ||
      typeof identity.subject !== "string" || !identity.subject.trim()) {
    const error = new Error("A verified signed-in identity is required.");
    error.status = 401;
    throw error;
  }
  return identity.subject.trim();
}

function validateName(name) {
  if (typeof name !== "string" || !name.trim() || name.trim().length > MAX_NAME_LENGTH) {
    throw new TypeError("Project name must contain 1 to 120 characters.");
  }
  return name.trim();
}

function validateSnapshot(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Project snapshot must be an object.");
  }
  const { templateId, mode = "visual", html = "", css = "", js = "", contentFields = {}, customCodeEnabled = true } = input;
  if (typeof templateId !== "string" || !templateId.trim() || templateId.length > 120) {
    throw new TypeError("A valid templateId is required.");
  }
  if (!["visual", "custom-code", "hybrid"].includes(mode)) throw new TypeError("Unsupported editor mode.");
  if (typeof customCodeEnabled !== "boolean") throw new TypeError("customCodeEnabled must be boolean.");
  for (const [field, value, limit] of [["html", html, MAX_HTML_LENGTH], ["css", css, MAX_CSS_LENGTH], ["js", js, MAX_JS_LENGTH]]) {
    if (typeof value !== "string" || value.length > limit) throw new TypeError(`${field} must be text no longer than ${limit} characters.`);
  }
  if (!contentFields || typeof contentFields !== "object" || Array.isArray(contentFields) ||
      Object.keys(contentFields).length > MAX_CONTENT_FIELDS) {
    throw new TypeError("contentFields must be an object with at most 50 entries.");
  }
  const normalizedFields = {};
  for (const [key, value] of Object.entries(contentFields)) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(key) ||
        typeof value !== "string" || value.length > MAX_FIELD_LENGTH) {
      throw new TypeError("Content field names or values are invalid.");
    }
    normalizedFields[key] = value;
  }
  return Object.freeze({
    templateId: templateId.trim(),
    mode,
    html,
    css,
    js,
    contentFields: Object.freeze(normalizedFields),
    customCodeEnabled
  });
}

function requireStore(store) {
  const methods = [
    "createProjectWithVersion",
    "getProjectById",
    "listProjectsByOwner",
    "appendVersionIfCurrent",
    "getVersionByNumber",
    "listVersions"
  ];
  if (!store || methods.some(method => typeof store[method] !== "function")) {
    throw new TypeError(`Store must implement: ${methods.join(", ")}.`);
  }
}

export function createWebsiteProjectService({ store, idFactory, now = () => new Date() } = {}) {
  requireStore(store);
  if (typeof idFactory !== "function") throw new TypeError("A secure idFactory is required.");
  if (typeof now !== "function") throw new TypeError("now must be a function.");

  async function create(identity, input) {
    const ownerAccountId = requireIdentity(identity);
    const name = validateName(input?.name);
    const snapshot = validateSnapshot(input?.snapshot);
    const timestamp = now().toISOString();
    const projectId = idFactory();
    if (typeof projectId !== "string" || !/^[A-Za-z0-9_-]{12,160}$/.test(projectId)) {
      throw new TypeError("idFactory must return a safe project identifier.");
    }
    const project = {
      projectId,
      ownerAccountId,
      name,
      ...snapshot,
      status: "draft",
      currentVersion: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    };
    const version = {
      projectId,
      ownerAccountId,
      versionNumber: 1,
      snapshot,
      createdAt: timestamp
    };
    await store.createProjectWithVersion({ project, version });
    return project;
  }

  async function get(identity, projectId) {
    const ownerAccountId = requireIdentity(identity);
    const project = await store.getProjectById({ projectId, ownerAccountId });
    if (!project || project.ownerAccountId !== ownerAccountId) return null;
    return project;
  }

  async function list(identity, { limit = 20, cursor } = {}) {
    const ownerAccountId = requireIdentity(identity);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new TypeError("limit must be between 1 and 100.");
    }
    return store.listProjectsByOwner(ownerAccountId, { limit, cursor });
  }

  async function save(identity, { projectId, expectedVersion, name, snapshot }) {
    const ownerAccountId = requireIdentity(identity);
    if (typeof projectId !== "string" || !projectId.trim()) throw new TypeError("projectId is required.");
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new TypeError("expectedVersion must be a positive integer.");
    }
    const current = await store.getProjectById({ projectId, ownerAccountId });
    if (!current || current.ownerAccountId !== ownerAccountId) return null;

    const nextSnapshot = validateSnapshot(snapshot);
    const timestamp = now().toISOString();
    const nextVersion = expectedVersion + 1;
    const updated = await store.appendVersionIfCurrent({
      projectId,
      ownerAccountId,
      expectedVersion,
      projectPatch: {
        name: validateName(name ?? current.name),
        ...nextSnapshot,
        currentVersion: nextVersion,
        updatedAt: timestamp
      },
      version: {
        projectId,
        ownerAccountId,
        versionNumber: nextVersion,
        snapshot: nextSnapshot,
        createdAt: timestamp
      }
    });
    if (!updated) {
      const error = new Error("Project changed since it was loaded. Refresh before saving again.");
      error.status = 409;
      error.code = "WEBSITE_PROJECT_VERSION_CONFLICT";
      throw error;
    }
    return updated;
  }

  async function getVersion(identity, projectId, versionNumber) {
    const ownerAccountId = requireIdentity(identity);
    if (!Number.isInteger(versionNumber) || versionNumber < 1) {
      throw new TypeError("versionNumber must be a positive integer.");
    }
    const project = await store.getProjectById({ projectId, ownerAccountId });
    if (!project || project.ownerAccountId !== ownerAccountId) return null;
    return store.getVersionByNumber({ projectId, ownerAccountId, versionNumber });
  }

  async function versions(identity, projectId, { limit = 20 } = {}) {
    const ownerAccountId = requireIdentity(identity);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new TypeError("limit must be between 1 and 100.");
    }
    const project = await store.getProjectById({ projectId, ownerAccountId });
    if (!project || project.ownerAccountId !== ownerAccountId) return null;
    return store.listVersions({ projectId, ownerAccountId, limit });
  }

  return Object.freeze({ create, get, list, save, getVersion, versions });
}

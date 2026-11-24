const DEFAULT_FLAGS = Object.freeze({
  SERVICE_HYBRID_CYBER: false,
  SERVICE_ACADEMY: false,
  SERVICE_LMS_SCHOOL: false,
  SERVICE_CODE_STUDIO: false,
  SERVICE_COMMUNITY_HUB: false,
  SERVICE_BARKALMO_AI: false,
  SERVICE_CAREERS: false,
  SERVICE_ORDERING: false,
  SERVICE_INVESTOR_PLATFORM: false,
  SERVICE_DATA_ANALYTICS: false,
  SERVICE_CYBERSECURITY: false
});

function parseBoolean(value) {
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  return undefined;
}

export function createFeatureFlags(overrides = {}) {
  const flags = { ...DEFAULT_FLAGS };
  for (const [key, value] of Object.entries(overrides)) {
    if (Object.hasOwn(flags, key)) {
      const parsed = parseBoolean(value);
      if (parsed !== undefined) flags[key] = parsed;
    }
  }
  return Object.freeze(flags);
}

export const featureFlags = createFeatureFlags(import.meta.env ?? {});
export { DEFAULT_FLAGS };

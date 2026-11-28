const DEFAULT_FLAGS = Object.freeze({
  SERVICE_HYBRID_CYBER: true,
  SERVICE_ACADEMY: true,
  SERVICE_LMS_SCHOOL: false,
  SERVICE_CODE_STUDIO: false,
  SERVICE_COMMUNITY_HUB: false,
  SERVICE_BARKALMO_AI: false,
  SERVICE_CAREERS: false,
  SERVICE_ORDERING: false,
  SERVICE_INVESTOR_PLATFORM: false,
  SERVICE_DATA_ANALYTICS: false,
  SERVICE_CYBERSECURITY: false,
  SERVICE_WEBSITE_BUILDER: true,
  SERVICE_ECOMMERCE_BUILDER: true,
  SERVICE_BUSINESS_ESHOPS: true,
  SERVICE_MERCHANT_PORTAL: true,
  SERVICE_CREATIVE_STUDIO: false,
  SERVICE_WEB_DEVELOPMENT: false,
  SERVICE_DIGITAL_MARKETING: false,
  SERVICE_SOFTWARE_DEVELOPMENT: false,
  SERVICE_DATA_ANALYSIS_CLASSROOM: false,
  SERVICE_PROFESSIONAL_SERVICES: false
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

const viteOverrides = Object.fromEntries(
  Object.entries(import.meta.env ?? {})
    .filter(([key]) => key.startsWith("VITE_SERVICE_"))
    .map(([key, value]) => [key.slice(5), value])
);

export const featureFlags = createFeatureFlags(viteOverrides);
export { DEFAULT_FLAGS };

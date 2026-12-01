const ALLOWED_STATUSES = new Set(["planned", "in-progress", "available", "maintenance", "retired"]);
// "native" represents capabilities served directly by the Barkalmo platform itself.
const ALLOWED_MODES = new Set(["native", "link", "embedded-sdk", "server-api", "webhook", "manual"]);
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;
const FLAG_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/;

export function validateRegistry(registry) {
  const errors = [];
  if (!registry || typeof registry !== "object" || Array.isArray(registry)) {
    return ["Registry must be an object."];
  }
  if (registry.schemaVersion !== "1.0.0") errors.push("Unsupported registry schemaVersion.");
  if (!Array.isArray(registry.services)) return [...errors, "Registry services must be an array."];

  const seen = new Set();
  for (const [index, service] of registry.services.entries()) {
    const prefix = `services[${index}]`;
    if (!service || typeof service !== "object" || Array.isArray(service)) {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    if (typeof service.id !== "string" || !ID_PATTERN.test(service.id)) errors.push(`${prefix}.id is invalid.`);
    else if (seen.has(service.id)) errors.push(`${prefix}.id is duplicated.`);
    else seen.add(service.id);

    if (typeof service.name !== "string" || service.name.trim().length < 2) errors.push(`${prefix}.name is required.`);
    if (!ALLOWED_STATUSES.has(service.status)) errors.push(`${prefix}.status is invalid.`);
    if (!ALLOWED_MODES.has(service.integrationMode)) errors.push(`${prefix}.integrationMode is invalid.`);
    if (service.featureFlag !== undefined && !FLAG_PATTERN.test(service.featureFlag)) errors.push(`${prefix}.featureFlag is invalid.`);
    if (service.publicUrl !== undefined) {
      try {
        const url = new URL(service.publicUrl);
        if (url.protocol !== "https:") errors.push(`${prefix}.publicUrl must use HTTPS.`);
      } catch {
        errors.push(`${prefix}.publicUrl must be a valid URL.`);
      }
    }
  }
  return errors;
}

export function getVisibleServices(registry) {
  const errors = validateRegistry(registry);
  if (errors.length) throw new Error(`Invalid service registry: ${errors.join(" ")}`);
  // Catalogue visibility is separate from operational activation.
  return registry.services.filter((service) => service.status !== "retired");
}

export function isServiceEnabled(service, flags = {}) {
  return !service.featureFlag || flags[service.featureFlag] === true;
}

export function getServiceById(registry, id) {
  return registry.services.find((service) => service.id === id) ?? null;
}

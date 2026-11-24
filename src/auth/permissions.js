/**
 * UI capability hints only. These checks improve navigation and UX;
 * they are NOT authorization. Every API and product must enforce permissions
 * independently on the server using validated identity and product-owned policy.
 */

export const ROLE_CAPABILITIES = Object.freeze({
  visitor: Object.freeze(["catalogue:read"]),
  learner: Object.freeze(["catalogue:read", "learning:access", "community:access"]),
  staff: Object.freeze(["catalogue:read", "learning:access", "community:access", "reports:read"]),
  service_admin: Object.freeze(["catalogue:read", "learning:access", "community:access", "reports:read", "service:manage"]),
  ecosystem_admin: Object.freeze(["catalogue:read", "learning:access", "community:access", "reports:read", "service:manage", "ecosystem:manage"]),
});

export function hasCapability(roles, capability) {
  if (!Array.isArray(roles) || typeof capability !== "string") return false;
  return roles.some(role =>
    Object.prototype.hasOwnProperty.call(ROLE_CAPABILITIES, role) &&
    ROLE_CAPABILITIES[role].includes(capability)
  );
}

export function getCapabilities(roles = []) {
  const capabilities = new Set();
  for (const role of roles) {
    if (Object.prototype.hasOwnProperty.call(ROLE_CAPABILITIES, role)) {
      for (const capability of ROLE_CAPABILITIES[role]) capabilities.add(capability);
    }
  }
  return [...capabilities].sort();
}

const REQUIRED_METHODS = ["checkAvailability", "registerDomain", "renewDomain", "transferDomain", "getDomainStatus"];

export function createRegistrarAdapter(provider) {
  if (!provider || typeof provider !== "object") throw new TypeError("Registrar provider is required.");
  for (const method of REQUIRED_METHODS) {
    if (typeof provider[method] !== "function") throw new TypeError(`Registrar provider must implement ${method}().`);
  }

  return Object.freeze({
    checkAvailability: request => provider.checkAvailability(request),
    registerDomain: request => provider.registerDomain(request),
    renewDomain: request => provider.renewDomain(request),
    transferDomain: request => provider.transferDomain(request),
    getDomainStatus: request => provider.getDomainStatus(request)
  });
}
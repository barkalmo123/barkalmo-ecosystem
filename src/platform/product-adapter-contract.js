/**
 * Optional product-database adapter boundary.
 *
 * The central platform database owns identity access-control and audit only.
 * Product adapters must connect to their own approved stores and enforce their
 * domain-service authorization again. This loader never creates product tables
 * or silently substitutes the central pool for a product database.
 */
export const PRODUCT_DISPATCHER_ALLOWLIST = Object.freeze([
  "adminAccountAdministration",
  "workspaceHome",
  "hrEmployeeOperations",
  "hrPayrollVisibility",
  "companyFinance",
  "hrWorkforcePlanning",
  "careers"
]);

export function validateProductAdapters(adapters) {
  if (!adapters || typeof adapters !== "object" || Array.isArray(adapters)) {
    throw new TypeError("Product adapter factory must return an object.");
  }
  const dispatchers = adapters.dispatchers;
  if (!dispatchers || typeof dispatchers !== "object" || Array.isArray(dispatchers)) {
    throw new TypeError("Product adapters must expose a dispatchers object.");
  }
  const unknown = Object.keys(dispatchers).filter(key => !PRODUCT_DISPATCHER_ALLOWLIST.includes(key));
  if (unknown.length) throw new Error("Unapproved product dispatchers: " + unknown.join(", "));
  for (const [key, dispatch] of Object.entries(dispatchers)) {
    if (typeof dispatch !== "function") throw new TypeError("Product dispatcher " + key + " must be a function.");
  }
  return Object.freeze({ ...dispatchers });
}

export async function loadProductDispatchers({ env = process.env, platform } = {}) {
  const modulePath = env.BARKALMO_PRODUCT_ADAPTER_MODULE;
  if (!modulePath) return Object.freeze({});
  if (typeof modulePath !== "string" || !modulePath.trim()) throw new Error("BARKALMO_PRODUCT_ADAPTER_MODULE must be an absolute module path.");
  const { isAbsolute } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  if (!isAbsolute(modulePath)) throw new Error("BARKALMO_PRODUCT_ADAPTER_MODULE must be absolute.");
  const imported = await import(pathToFileURL(modulePath).href);
  if (typeof imported.createProductAdapters !== "function") {
    throw new Error("Product adapter module must export createProductAdapters({env,platform}).");
  }
  const adapters = await imported.createProductAdapters({ env, platform });
  return validateProductAdapters(adapters);
}

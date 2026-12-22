/**
 * Product adapter boundary for modules sharing the central ecosystem database.
 * Each module receives the same server-only pool but owns a private schema,
 * least-privilege database role, domain repository and API authorization.
 * This loader never creates a second Supabase project connection.
 */
export const PRODUCT_DISPATCHER_ALLOWLIST = Object.freeze([
  "adminAccountAdministration",
  "companyPartners",
  "workspaceHome",
  "hrEmployeeOperations",
  "hrPayrollVisibility",
  "companyFinance",
  "companyDisbursements",
  "companyPayoutCallback",
  "hrWorkforcePlanning",
  "hrEmployeeOnboarding",
  "hrEmployeeExit",
  "hrDomainOperations",
  "hrDepartmentManager",
  "careers",
  "communityCentral",
  "aiChat",
  "aiArtifacts",
  "aiSubscriptions",
  "commerce",
  "commercePayments",
  "merchantCommerce",
  "merchantPaymentSettings",
  "merchantOnboarding",
  "merchantFulfilment",
  "commerceCatalogueAdmin",
  "commerceMerchantPaymentReview",
  "hybridCyber",
  "websiteBuilder",
  "lmsSchoolAdmin",
  "lmsSchoolTenant",
  "lmsSchoolBilling",
  "professionalServices",
  "academy",
  "academyOperations",
  "academyEnrollmentOperations",
  "academyAssessments",
  "academySchedules",
  "academyFiles",
  "cinemaStudio",
  "investorPlatform",
  "connectWorkspaceAdmin",
  "ecosystemAnalytics",
  "moduleAvailability"
]);

export function validateProductAdapters(adapters) {
  if (!adapters || typeof adapters !== "object" || Array.isArray(adapters)) throw new TypeError("Product adapter factory must return an object.");
  const dispatchers=adapters.dispatchers;
  if(!dispatchers||typeof dispatchers!=="object"||Array.isArray(dispatchers))throw new TypeError("Product adapters must expose a dispatchers object.");
  const unknown=Object.keys(dispatchers).filter(key=>!PRODUCT_DISPATCHER_ALLOWLIST.includes(key));
  if(unknown.length)throw new Error("Unapproved product dispatchers: "+unknown.join(", "));
  for(const [key,dispatch] of Object.entries(dispatchers))if(typeof dispatch!=="function")throw new TypeError("Product dispatcher "+key+" must be a function.");
  return Object.freeze({...dispatchers});
}
function resolveModulePaths(env){
 const legacy=env.BARKALMO_PRODUCT_ADAPTER_MODULE,configured=env.BARKALMO_PRODUCT_ADAPTER_MODULES;
 if(legacy&&configured)throw new Error("Configure either BARKALMO_PRODUCT_ADAPTER_MODULE or BARKALMO_PRODUCT_ADAPTER_MODULES, not both.");
 if(configured!==undefined){
  let paths;try{paths=JSON.parse(configured);}catch{throw new Error("BARKALMO_PRODUCT_ADAPTER_MODULES must be a JSON array of absolute module paths.");}
  if(!Array.isArray(paths)||paths.length===0||paths.some(path=>typeof path!=="string"||!path.trim()))throw new Error("BARKALMO_PRODUCT_ADAPTER_MODULES must be a non-empty JSON array of absolute module paths.");
  if(new Set(paths).size!==paths.length)throw new Error("Product adapter module paths must be unique.");
  return paths;
 }
 return legacy?[legacy]:[];
}
/** Load approved product dispatchers with the shared platform pool and trusted access resolvers. */
export async function loadProductDispatchers({env=process.env,platform,pool,importModule=specifier=>import(specifier)}={}){
 const modulePaths=resolveModulePaths(env);
 if(!modulePaths.length)return Object.freeze({});
 if(!pool||typeof pool.query!=="function")throw new TypeError("The shared ecosystem PostgreSQL pool is required.");
 const {isAbsolute}=await import("node:path");
 const {pathToFileURL}=await import("node:url");
 const merged=Object.create(null);
 for(const modulePath of modulePaths){
  if(!isAbsolute(modulePath))throw new Error("BARKALMO_PRODUCT_ADAPTER_MODULE paths must be absolute.");
  const imported=await importModule(pathToFileURL(modulePath).href);
  if(typeof imported.createProductAdapters!=="function")throw new Error("Every product adapter module must export createProductAdapters({env,platform,pool}).");
  const adapters=validateProductAdapters(await imported.createProductAdapters({env,platform,pool}));
  for(const [key,dispatch] of Object.entries(adapters)){
   if(Object.hasOwn(merged,key))throw new Error("Duplicate product dispatcher ownership: "+key);
   merged[key]=dispatch;
  }
 }
 return Object.freeze(merged);
}

const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const text=v=>typeof v==="string"&&v.trim().length>0;
const SECTIONS=Object.freeze(["ecosystem","people","careers","finance","operations"]);
const SAFE_COUNT_KEYS=Object.freeze(["activeAccounts","activeRoles","activeAssignments","activeAdministrators","activeEmployees","employeesOnLeave","openVacancies","applicationsInReview","pendingApprovals","paidEmployees","unpaidEmployees","activeProducts","openOrders","aiBillingStaleCheckouts","aiBillingInitializingCheckouts","aiBillingInitializedCheckouts","aiBillingPaidUnarchivedCheckouts","aiBillingFailedWebhooks","aiBillingReceivedWebhooks","aiBillingStaleWebhookLocks","aiBillingWebhookRetriesDue","aiBillingWebhookRetriesExhausted","aiBillingSubscriptionsPastDue","aiBillingSubscriptionsInGrace","aiBillingSubscriptionsSuspended","aiBillingSubscriptionsUnchanged24h"]);
function safeCounts(value){if(!obj(value))return {};const out={};for(const key of SAFE_COUNT_KEYS){const n=value[key];if(Number.isSafeInteger(n)&&n>=0)out[key]=n;}return Object.freeze(out);}
function safeStatus(value){if(!obj(value))return {status:"unavailable",updatedAt:null};const status=["healthy","degraded","unavailable","pending","attention_required"].includes(value.status)?value.status:"unavailable";const updatedAt=typeof value.updatedAt==="string"&&Number.isFinite(Date.parse(value.updatedAt))?value.updatedAt:null;return {status,updatedAt};}
/**
 * Read-only operational dashboard aggregator. Every source is an injected product
 * adapter; no database is shared and missing adapters are reported as unavailable.
 * Authorization must be supplied from the verified gateway identity.
 */
export function createOperationalDashboardService({authorize,scopeResolver,sources={},clock=()=>new Date()}={}){
 if(typeof authorize!=="function"||typeof scopeResolver!=="function")throw new TypeError("Trusted authorization and scope adapters are required.");
 return Object.freeze({
  async getSnapshot({actor,requestedSections=SECTIONS}={}){
   if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account identity is required.");
   if(!Array.isArray(requestedSections)||requestedSections.some(s=>!SECTIONS.includes(s)))fail("INVALID_SECTIONS","Requested dashboard sections are invalid.");
   if(await authorize({actor,permission:"admin:dashboard:read"})!==true)fail("FORBIDDEN","Dashboard access is not permitted.");
   const scope=await scopeResolver({actor});
   if(!obj(scope)||typeof scope.allDepartments!=="boolean"||(!scope.allDepartments&&(!Array.isArray(scope.departmentIds)||scope.departmentIds.some(x=>!text(x)))))fail("SCOPE_UNAVAILABLE","Trusted department scope is unavailable.");
   const departments=scope.allDepartments?null:[...new Set(scope.departmentIds)];
   const result={generatedAt:clock().toISOString(),scope:{allDepartments:scope.allDepartments,departmentCount:departments?.length??null},sections:{}};
   for(const section of requestedSections){
    const source=sources[section];
    if(!source||typeof source.read!=="function"){result.sections[section]={...safeStatus({status:"unavailable"}),counts:{},message:"Product adapter is not connected."};continue;}
    let data;
    try{data=await source.read({actor,departmentIds:departments});}catch{result.sections[section]={...safeStatus({status:"degraded"}),counts:{},message:"Source could not be reached."};continue;}
    if(!obj(data)){result.sections[section]={...safeStatus({status:"degraded"}),counts:{},message:"Source returned an invalid snapshot."};continue;}
    result.sections[section]={...safeStatus(data),counts:safeCounts(data.counts),message:null};
   }
   return Object.freeze(result);
  }
 });
}

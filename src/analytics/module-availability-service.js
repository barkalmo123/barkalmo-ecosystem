import {randomUUID} from "node:crypto";
import {evaluateModuleAvailability,MODULE_AVAILABILITY_MODES} from "./analytics-contract.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const MODULE=/^[a-z0-9][a-z0-9-]{1,79}$/;
const isDate=value=>{const d=value instanceof Date?value:new Date(value);return Number.isFinite(d.getTime())?d:null;};
export function createModuleAvailabilityService({pool,resolveAccess,idFactory=randomUUID,clock=()=>new Date()}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveAccess!=="function")throw new TypeError("Module availability requires the shared database pool and trusted access resolver.");
 async function access(accountId){if(typeof accountId!=="string"||!accountId.trim())return {accountId:null,isSuperAdmin:false,capabilities:[]};const result=await resolveAccess({accountId});if(!result||!Array.isArray(result.roles)||!Array.isArray(result.capabilities))fail("ACCESS_CONTEXT_UNAVAILABLE","Trusted administrator access is unavailable.");const roles=new Set(result.roles.filter(r=>r&&typeof r.key==="string").map(r=>r.key));return {accountId,isSuperAdmin:roles.has("super-admin")&&result.capabilities.includes("admin:dashboard:read"),capabilities:result.capabilities};}
 async function policy(moduleId){if(typeof moduleId!=="string"||!MODULE.test(moduleId))fail("INVALID_MODULE","Module ID is invalid.");const q=await pool.query("select p.*,m.label from analytics_private.module_availability p join access_private.analytics_module_catalog m on m.module_id=p.module_id and m.active=true where p.module_id=$1",[moduleId]);if(!q.rowCount)fail("MODULE_NOT_FOUND","The module is not registered for availability control.");return q.rows[0];}
 async function transaction(work){const client=await pool.connect();try{await client.query("begin");const value=await work(client);await client.query("commit");return value;}catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}}
 function state(row,actor,method="GET"){const evaluated=evaluateModuleAvailability({mode:row.mode,actor:{authenticated:Boolean(actor.accountId),isSuperAdmin:actor.isSuperAdmin},returnAt:row.return_at,now:clock()});const readOnlyDenied=row.mode==="preview"&&!actor.isSuperAdmin&&!["GET","HEAD"].includes(method);return Object.freeze({...evaluated,allowed:evaluated.allowed&&!readOnlyDenied,maintenancePage:!evaluated.allowed||readOnlyDenied,reason:readOnlyDenied?"PREVIEW_READ_ONLY":evaluated.reason,moduleId:row.module_id,label:row.label,mode:row.mode,message:!evaluated.allowed||readOnlyDenied?row.maintenance_message:null,updatedAt:row.updated_at,version:row.version});}
 function requireSuperAdmin(actor){if(!actor.isSuperAdmin||!actor.capabilities.includes("admin:module-availability:manage"))fail("FORBIDDEN","Only the Superadmin Control Centre can change public module availability.");}
 return Object.freeze({
  async getPublicState({moduleId,accountId=null,method="GET"}={}){const [row,actor]=await Promise.all([policy(moduleId),access(accountId)]);return state(row,actor,method);},
  async listPolicies({accountId}={}){const actor=await access(accountId);requireSuperAdmin(actor);const q=await pool.query("select p.*,m.label from analytics_private.module_availability p join access_private.analytics_module_catalog m on m.module_id=p.module_id and m.active=true order by m.label");return {policies:q.rows.map(row=>({moduleId:row.module_id,label:row.label,mode:row.mode,returnAt:row.return_at,message:row.maintenance_message,updatedAt:row.updated_at,updatedBy:row.updated_by,version:row.version}))};},
  async updatePolicy({accountId,moduleId,mode,returnAt=null,message,expectedVersion}={}){
   const actor=await access(accountId);requireSuperAdmin(actor);
   if(typeof moduleId!=="string"||!MODULE.test(moduleId))fail("INVALID_MODULE","Module ID is invalid.");
   if(!MODULE_AVAILABILITY_MODES.includes(mode))fail("INVALID_MODULE_MODE","Choose Public, Preview, Admin only or Off.");
   const now=isDate(clock()),reopen=returnAt===null?null:isDate(returnAt);
   if(!now||returnAt!==null&&!reopen||reopen&&reopen<=now)fail("INVALID_RETURN_TIME","A scheduled return time must be a valid future date and time.");
   const maintenanceMessage=typeof message==="string"?message.trim():"";
   if(maintenanceMessage.length<3||maintenanceMessage.length>500)fail("INVALID_MESSAGE","Enter a maintenance message between 3 and 500 characters.");
   if(!Number.isInteger(expectedVersion)||expectedVersion<1)fail("INVALID_VERSION","Refresh the module policy before saving.");
   return transaction(async client=>{
    const prior=await client.query("select mode,return_at,maintenance_message,version from analytics_private.module_availability where module_id=$1 for update",[moduleId]);
    if(!prior.rowCount)fail("MODULE_NOT_FOUND","The module is not registered for availability control.");
    if(prior.rows[0].version!==expectedVersion)fail("POLICY_CONFLICT","The module availability policy changed. Refresh and try again.");
    const q=await client.query("update analytics_private.module_availability set mode=$2,return_at=$3,maintenance_message=$4,updated_by=$5,version=version+1,updated_at=$6 where module_id=$1 and version=$7 returning *",[moduleId,mode,reopen,maintenanceMessage,accountId,now,expectedVersion]);
    if(!q.rowCount)fail("POLICY_CONFLICT","The module availability policy changed. Refresh and try again.");
    const updated=q.rows[0],previous=prior.rows[0];
    await client.query("insert into analytics_private.module_availability_events(id,module_id,actor_account_id,previous_mode,new_mode,previous_return_at,new_return_at,previous_message,new_message,version) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",[idFactory(),moduleId,accountId,previous.mode,mode,previous.return_at,reopen,previous.maintenance_message,maintenanceMessage,updated.version]);
    return {moduleId:updated.module_id,mode:updated.mode,returnAt:updated.return_at,message:updated.maintenance_message,updatedAt:updated.updated_at,updatedBy:updated.updated_by,version:updated.version};
   });
  }
 });
}

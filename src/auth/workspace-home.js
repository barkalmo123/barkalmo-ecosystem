const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const WORKSPACES=Object.freeze([
 {id:"admin",label:"Administrator dashboard",group:"Administration",capability:"admin:dashboard:read",href:"/admin-dashboard.html",status:"preview",description:"Preview dashboard only. Live operational metrics and product controls are not yet verified."},
 {id:"hr-employees",label:"Employee administration",group:"People & HR",capability:"hr:employees:read",href:"/admin-employees.html",status:"verification_pending",description:"HR database and API adapter are configured; authenticated end-to-end employee operations still require verification."},
 {id:"hr-departments",label:"Department management",group:"People & HR",capability:"hr:employees:manage",href:"/admin-hr-departments.html",status:"verification_pending",description:"Department API is connected to the separate HR database; live create/update/archive workflows are not yet verified."}
]);
export function createWorkspaceHomeService({resolveAccess}={}){
 if(typeof resolveAccess!=="function")throw new TypeError("Trusted resolveAccess adapter is required.");
 return Object.freeze({async getHome({actor}={}){
  if(!actor||typeof actor.accountId!=="string"||!actor.accountId.trim())fail("AUTH_REQUIRED","Verified account identity is required.");
  const access=await resolveAccess({accountId:actor.accountId});
  if(!access||!Array.isArray(access.capabilities))fail("ACCESS_UNAVAILABLE","Authoritative access grants are unavailable.");
  const granted=new Set(access.capabilities.filter(value=>typeof value==="string"));
  const workspaces=WORKSPACES.filter(item=>granted.has(item.capability)).map(({id,label,group,href,status,description})=>({id,label,group,href,status,description}));
  return Object.freeze({state:workspaces.length?"ready":"no_workspace_assigned",workspaces:Object.freeze(workspaces),generatedAt:new Date().toISOString()});
 }});
}

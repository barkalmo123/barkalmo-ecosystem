const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const WORKSPACES=Object.freeze([
 {id:"admin",label:"Ecosystem control centre",group:"Administration",capability:"admin:dashboard:read",href:"/admin-dashboard.html",status:"connected"},
 {id:"hr-employees",label:"Employee administration",group:"People & HR",capability:"hr:employees:read",href:"/admin-employees.html",status:"connected"},
 {id:"hr-departments",label:"Department management",group:"People & HR",capability:"hr:employees:manage",href:"/admin-hr-departments.html",status:"connected"}
]);
export function createWorkspaceHomeService({resolveAccess}={}){
 if(typeof resolveAccess!=="function")throw new TypeError("Trusted resolveAccess adapter is required.");
 return Object.freeze({async getHome({actor}={}){
  if(!actor||typeof actor.accountId!=="string"||!actor.accountId.trim())fail("AUTH_REQUIRED","Verified account identity is required.");
  const access=await resolveAccess({accountId:actor.accountId});
  if(!access||!Array.isArray(access.capabilities))fail("ACCESS_UNAVAILABLE","Authoritative access grants are unavailable.");
  const granted=new Set(access.capabilities.filter(value=>typeof value==="string"));
  const workspaces=WORKSPACES.filter(item=>granted.has(item.capability)).map(({id,label,group,href,status})=>({id,label,group,href,status}));
  return Object.freeze({state:workspaces.length?"ready":"no_workspace_assigned",workspaces:Object.freeze(workspaces),generatedAt:new Date().toISOString()});
 }});
}

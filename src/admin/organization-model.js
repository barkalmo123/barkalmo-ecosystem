/** Organization administration read model and policy helpers. No persistence or authorization is implemented here. */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const str=v=>typeof v==="string"&&v.trim().length>0;
export function buildOrganizationTree(departments=[]){
 if(!Array.isArray(departments))throw new TypeError("departments must be an array");
 const byId=new Map();
 for(const d of departments){if(!d||!str(d.id)||!str(d.name)||byId.has(d.id))fail("INVALID_DEPARTMENT","Each department needs a unique id and name.");byId.set(d.id,{...d,children:[]});}
 const roots=[];
 for(const d of byId.values()){if(d.parentId){const parent=byId.get(d.parentId);if(!parent)fail("PARENT_NOT_FOUND","Department parent does not exist.");parent.children.push(d);}else roots.push(d);}
 const visiting=new Set(),visited=new Set();
 const walk=n=>{if(visiting.has(n.id))fail("HIERARCHY_CYCLE","Department hierarchy contains a cycle.");if(visited.has(n.id))return;visiting.add(n.id);n.children.forEach(walk);visiting.delete(n.id);visited.add(n.id);};
 roots.forEach(walk);if(visited.size!==byId.size)fail("HIERARCHY_CYCLE","Department hierarchy contains a cycle.");
 const sort=nodes=>{nodes.sort((a,b)=>a.name.localeCompare(b.name));nodes.forEach(n=>sort(n.children));};sort(roots);return roots;
}
export function getOrganizationSummary(departments=[]){
 const active=departments.filter(d=>d.status==="active");
 return Object.freeze({total:departments.length,active:active.length,archived:departments.length-active.length,withoutHead:active.filter(d=>!d.headEmployeeId).length,subdepartments:active.filter(d=>!!d.parentId).length});
}
export function canViewDepartment(departmentId,{allDepartments=false,departmentIds=[]}={}){return allDepartments===true||departmentIds.includes(departmentId);}
export function validateDepartmentChange({departmentId,parentId=null,headEmployeeId=null,reason,expectedVersion,departments=[],employees=[]}={}){
 if(!str(departmentId)||!str(reason)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("INVALID_CHANGE","Department, reason and expected version are required.");
 const current=departments.find(d=>d.id===departmentId);if(!current)fail("DEPARTMENT_NOT_FOUND","Department does not exist.");
 if(parentId===departmentId)fail("HIERARCHY_CYCLE","A department cannot be its own parent.");
 if(parentId&&!departments.some(d=>d.id===parentId&&d.status==="active"))fail("PARENT_NOT_FOUND","Active parent department not found.");
 if(headEmployeeId&&!employees.some(e=>e.id===headEmployeeId&&e.status==="active"&&e.departmentId===departmentId))fail("INVALID_DEPARTMENT_HEAD","Department head must be an active employee assigned to this department.");
 return Object.freeze({departmentId,parentId,headEmployeeId,reason:reason.trim(),expectedVersion,requiresApproval:true,requiresAudit:true});
}
export const ORGANIZATION_PERMISSIONS=Object.freeze(["org:read","org:manage","org:restructure:approve","org:department:scope:manage","org:succession:read","org:budget:read"]);

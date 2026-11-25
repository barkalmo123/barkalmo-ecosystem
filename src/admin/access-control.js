/**
 * Access-control policy primitives for the administrator workspace.
 * These functions are not an identity provider or persistence layer.
 * Production callers must derive actor identity and permissions from a trusted server session.
 */
export const SYSTEM_ROLES = Object.freeze({
  "super-admin": Object.freeze({ label:"Super administrator", protected:true, permissions:Object.freeze(["admin:*"]) }),
  "platform-admin": Object.freeze({ label:"Platform administrator", protected:true, permissions:Object.freeze(["admin:accounts:read","admin:permissions:manage","admin:products:manage","admin:integrations:manage","admin:audit:read"]) }),
  "hr-manager": Object.freeze({ label:"HR manager", protected:false, permissions:Object.freeze(["hr:employees:read","hr:employees:manage","hr:compensation:read","admin:careers:manage"]) }),
  "finance-manager": Object.freeze({ label:"Finance manager", protected:false, permissions:Object.freeze(["finance:dashboard:read","finance:accounting:read","finance:payments:read","admin:audit:read"]) }),
  "department-manager": Object.freeze({ label:"Department manager", protected:false, permissions:Object.freeze(["hr:employees:read","team:collaboration:use"]) }),
  employee: Object.freeze({ label:"Employee", protected:false, permissions:Object.freeze(["team:collaboration:use"]) })
});
export const PERMISSION_CATALOG = Object.freeze([
  { key:"admin:accounts:read", area:"Identity", description:"View account directory and account status" },
  { key:"admin:accounts:manage", area:"Identity", description:"Suspend or reactivate accounts under policy" },
  { key:"admin:permissions:manage", area:"Identity", description:"Propose role and permission changes" },
  { key:"admin:audit:read", area:"Governance", description:"Read administrative audit events" },
  { key:"admin:products:manage", area:"Ecosystem", description:"Manage product availability and lifecycle" },
  { key:"admin:integrations:manage", area:"Governance", description:"Manage approved integration settings" },
  { key:"hr:employees:read", area:"People", description:"View employee records within assigned scope" },
  { key:"hr:employees:manage", area:"People", description:"Manage employee records within assigned scope" },
  { key:"hr:compensation:read", area:"People", description:"View compensation within assigned scope" },
  { key:"finance:dashboard:read", area:"Finance", description:"View company finance dashboards" },
  { key:"finance:accounting:read", area:"Finance", description:"View accounting and reconciliation" },
  { key:"finance:payments:read", area:"Finance", description:"View payment evidence and settlement status" },
  { key:"team:collaboration:use", area:"People", description:"Use approved team collaboration tools" }
]);
export const DEMO_ACCOUNTS = Object.freeze([
  {id:"acct-001",name:"Moses Wanyama",email:"moses@barkalmo.co.ke",department:"Executive",role:"super-admin",status:"active",lastSeen:"Demo record"},
  {id:"acct-002",name:"Finance Manager",email:"finance@example.test",department:"Finance",role:"finance-manager",status:"active",lastSeen:"Demo record"},
  {id:"acct-003",name:"HR Manager",email:"hr@example.test",department:"People & Culture",role:"hr-manager",status:"active",lastSeen:"Demo record"},
  {id:"acct-004",name:"Department Lead",email:"lead@example.test",department:"Operations",role:"department-manager",status:"invited",lastSeen:"Never signed in"},
  {id:"acct-005",name:"Team Member",email:"member@example.test",department:"Technology",role:"employee",status:"suspended",lastSeen:"Demo record"}
]);
export const DEMO_DEPARTMENTS = Object.freeze(["Executive","Finance","People & Culture","Technology","Operations","Academy","Hybrid Cyber","Business Services"]);
/**
 * Validate a proposed role change. Call only after server-side authorization.
 * The function deliberately blocks self-role changes and protected-role reassignment.
 */
export function validateRoleChange({actorId,targetId,currentRole,nextRole,activeSuperAdminCount}={}) {
  if (!actorId || !targetId || !currentRole || !nextRole) return {allowed:false,code:"INVALID_REQUEST"};
  if (!Object.hasOwn(SYSTEM_ROLES,nextRole)) return {allowed:false,code:"UNKNOWN_ROLE"};
  if (actorId===targetId) return {allowed:false,code:"SELF_ROLE_CHANGE_BLOCKED"};
  if (SYSTEM_ROLES[currentRole]?.protected && !SYSTEM_ROLES[nextRole]?.protected) {
    if (currentRole==="super-admin" && Number(activeSuperAdminCount)<=1) return {allowed:false,code:"LAST_SUPER_ADMIN_PROTECTED"};
  }
  if (SYSTEM_ROLES[nextRole]?.protected) return {allowed:false,code:"PROTECTED_ROLE_REQUIRES_BREAK_GLASS"};
  if (SYSTEM_ROLES[currentRole]?.protected && nextRole==="super-admin") return {allowed:false,code:"PROTECTED_ROLE_REQUIRES_BREAK_GLASS"};
  return {allowed:true,code:"PROPOSAL_ALLOWED",requiresApproval:true,auditRequired:true};
}
export function filterAccounts(accounts,{query="",department="all",status="all",role="all"}={}) {
  const q=String(query).trim().toLowerCase();
  return accounts.filter(a=>(department==="all"||a.department===department)&&(status==="all"||a.status===status)&&(role==="all"||a.role===role)&&(!q||[a.name,a.email,a.department,a.role,a.id].join(" ").toLowerCase().includes(q)));
}

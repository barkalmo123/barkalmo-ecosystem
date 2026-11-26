import { ecosystemRoutes } from "../gateway/ecosystem-routes.js";

/**
 * Administrator navigation is a projection of real pages and registered APIs.
 * A module is deliberately omitted until both its page and API route contract exist.
 * These capabilities are UI visibility hints only; gateway authorization remains
 * authoritative for every API request.
 */
const MODULES = [
 {id:"ai-engine",label:"Barkalmo AI control",group:"AI & Intelligence",permission:"admin:ai:manage",href:"/admin-ai.html",routeIds:["ai-admin"],apiBasePath:"/api/admin/ai"},
 {id:"payment-settings",label:"Payment settings",group:"Finance",permission:"admin:billing:manage",href:"/admin-payments.html",routeIds:["commerce-payment-module-settings"],apiBasePath:"/v1/admin/payments/modules"},
 {id:"commerce-moderation",label:"Merchant catalogue review",group:"Commerce",permission:"admin:products:manage",href:"/admin-commerce.html",routeIds:["commerce-admin-catalogue"],apiBasePath:"/v1/admin/commerce"},
 {id:"overview",label:"Overview",group:"Workspace",permission:"admin:dashboard:read",href:"/admin-dashboard.html",routeIds:["admin-workspace-bootstrap","admin-operational-dashboard"],apiBasePath:"/v1/admin/dashboard"},
 {id:"employees",label:"Employee administration",group:"People & HR",permission:"hr:employees:read",href:"/admin-employees.html",routeIds:["hr-employee-directory"],apiBasePath:"/v1/hr/employees"},
 {id:"departments",label:"Department management",group:"People & HR",permission:"hr:employees:manage",href:"/admin-hr-departments.html",routeIds:["hr-departments-list","hr-departments-create","hr-departments-update","hr-departments-archive"],apiBasePath:"/v1/hr/departments"},
 {id:"workforce",label:"Workforce planning",group:"People & HR",permission:"hr:workforce:read",href:"/admin-workforce.html",routeIds:["hr-workforce-positions","hr-workforce-budgets","hr-workforce-analysis"],apiBasePath:"/v1/hr/workforce"},
 {id:"payroll",label:"Payroll workspace",group:"People & HR",permission:"hr:payroll:payment-status:read",href:"/hr-workspace.html",routeIds:["payroll-team-payment-status"],apiBasePath:"/v1/hr/payroll/payment-status"},
 {id:"compensation",label:"Compensation administration",group:"Restricted finance & HR",permission:"hr:payroll:amounts:read",href:"/hr-workspace.html",routeIds:["payroll-compensation-amounts"],apiBasePath:"/v1/hr/payroll/compensation",sensitive:true},
 {id:"company-finance",label:"Company finance",group:"Finance",permission:"finance:company:read",href:"/finance-dashboard.html",routeIds:["finance-dashboard"],apiBasePath:"/v1/finance/dashboard"},
 {id:"roles",label:"Roles & permissions",group:"Access control",permission:"admin:permissions:manage",href:"/admin-permissions.html",routeIds:["admin-role-permissions"],apiBasePath:"/v1/admin/access"},
 {id:"accounts",label:"Account administration",group:"Access control",permission:"admin:accounts:read",additionalPermissions:["admin:accounts:manage"],href:"/admin-accounts.html",routeIds:["admin-account-directory","admin-account-administration"],apiBasePath:"/v1/admin/accounts"},
 {id:"audit",label:"Audit trail",group:"Governance",permission:"admin:audit:read",href:"/admin-audit.html",routeIds:["admin-audit-events"],apiBasePath:"/v1/admin/audit/events"},
 {id:"security-operations",label:"Security operations",group:"Governance",permission:"admin:security:read",href:"/admin-audit.html",routeIds:["admin-security-overview"],apiBasePath:"/v1/admin/security/overview"}
];
const routeById=new Map(ecosystemRoutes.map(route=>[route.id,route]));
export const ADMIN_MODULES=Object.freeze(MODULES.filter(module=>
 module.routeIds.length>0&&module.routeIds.every(id=>routeById.has(id))&&
 module.routeIds.some(id=>routeById.get(id).authenticationRequired)
).map(module=>Object.freeze({...module,routeIds:Object.freeze([...module.routeIds])})));

export function buildAdminNavigation(permissions=[],modules=ADMIN_MODULES){
 const granted=new Set(Array.isArray(permissions)?permissions.filter(value=>typeof value==="string"):[]);
 const groups=[];
 for(const module of modules){
  if(!granted.has(module.permission))continue;
  const routes=module.routeIds.map(id=>routeById.get(id)).filter(Boolean);
  if(routes.length!==module.routeIds.length)continue;
  const group=groups.find(item=>item.label===module.group)??(()=>{const item={label:module.group,items:[]};groups.push(item);return item;})();
  group.items.push(Object.freeze({id:module.id,label:module.label,href:module.href,apiBasePath:module.apiBasePath,routeIds:module.routeIds,requiredCapabilities:Object.freeze([module.permission,...(module.additionalPermissions??[])]),sensitive:Boolean(module.sensitive)}));
 }
 return Object.freeze(groups.map(group=>Object.freeze({label:group.label,items:Object.freeze(group.items)})));
}

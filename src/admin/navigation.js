import { ecosystemRoutes } from "../gateway/ecosystem-routes.js";

/**
 * The Superadmin Control Centre is the single directory for administrator
 * workspaces. Entries are exposed only when their authenticated gateway
 * contracts exist and the trusted access resolver grants the required
 * capability. API authorization remains authoritative.
 */
const MODULES = [
 {id:"overview",label:"Control Centre overview",group:"Control Centre",permission:"admin:dashboard:read",href:"/admin-dashboard.html",routeIds:["admin-workspace-bootstrap","admin-operational-dashboard"],apiBasePath:"/v1/admin/dashboard",status:"connected"},
 {id:"connect-workspace",label:"Barkalmo Connect workspace",group:"Products & community",permission:"connect:workspace:read",additionalPermissions:["connect:workspace:manage","connect:accounts:manage","connect:content:moderate","connect:communities:manage","connect:pages:manage","connect:authorities:manage","connect:security:manage","connect:analytics:read"],href:"https://barkalmo-connect.onrender.com/superadmin/control-center",routeIds:["admin-connect-workspace"],apiBasePath:"/v1/admin/connect/workspace",sensitive:true,status:"verification_pending"},
 {id:"accounts",label:"Account administration",group:"Identity & access",permission:"admin:accounts:read",additionalPermissions:["admin:accounts:manage"],href:"/admin-accounts.html",routeIds:["admin-account-directory","admin-account-administration"],apiBasePath:"/v1/admin/accounts",status:"connected"},
 {id:"company-partners",label:"Partners & collaborators",group:"Company & public presence",permission:"admin:accounts:manage",href:"/admin-company-partners.html",routeIds:["admin-company-partners"],apiBasePath:"/v1/admin/company/partners",status:"connected"},
 {id:"roles",label:"Roles, permissions & assignments",group:"Identity & access",permission:"admin:permissions:manage",href:"/admin-permissions.html",routeIds:["admin-role-permissions"],apiBasePath:"/v1/admin/access",status:"connected"},
 {id:"audit",label:"Audit trail",group:"Security & governance",permission:"admin:audit:read",href:"/admin-audit.html",routeIds:["admin-audit-events"],apiBasePath:"/v1/admin/audit/events",status:"connected"},
 {id:"security-operations",label:"Security operations",group:"Security & governance",permission:"admin:security:read",href:"/admin-audit.html",routeIds:["admin-security-overview"],apiBasePath:"/v1/admin/security/overview",status:"connected"},
 {id:"ai-engine",label:"Barkalmo AI administration",group:"Technology & AI",permission:"admin:ai:manage",href:"/admin-ai.html",routeIds:["ai-admin"],apiBasePath:"/api/admin/ai",status:"connected"},
 {id:"employees",label:"Employee administration",group:"People & HR",permission:"hr:employees:read",href:"/admin-employees.html",routeIds:["hr-employee-directory"],apiBasePath:"/v1/hr/employees",status:"connected"},
 {id:"departments",label:"Department management",group:"People & HR",permission:"hr:employees:manage",href:"/admin-hr-departments.html",routeIds:["hr-departments-list","hr-departments-create","hr-departments-update","hr-departments-archive"],apiBasePath:"/v1/hr/departments",status:"connected"},
 {id:"employee-lifecycle",label:"Employee lifecycle & HR handoffs",group:"People & HR",permission:"hr:employee-exit:read",additionalPermissions:["hr:employee-exit:request","hr:employee-exit:approve","hr:employee-exit:clearance","hr:employee-exit:process"],href:"/admin-employee-lifecycle.html",routeIds:["hr-onboarding-receive-hire","hr-onboarding-departments","hr-onboarding-approve-create-employee","hr-onboarding-tasks","hr-onboarding-documents","hr-onboarding-equipment","hr-onboarding-account-activation","hr-onboarding-directory","hr-exit-directory","hr-exit-request","hr-exit-decision","hr-exit-clearance","hr-exit-final-payroll-review","hr-exit-process","hr-exit-revoke-retry","hr-exit-replacement-draft"],apiBasePath:"/v1/hr/employee-exits",status:"connected"},
 {id:"private-employee-documents",label:"Private employee documents",group:"People & HR",permission:"hr:documents:manage",additionalPermissions:["hr:documents:read","hr:documents:self:upload","hr:documents:self:read"],href:"/hr-private-documents.html",routeIds:["hr-domain-operations"],apiBasePath:"/v1/hr/domain/documents",sensitive:true,status:"connected"},
 {id:"workforce",label:"Workforce planning",group:"People & HR",permission:"hr:workforce:read",href:"/admin-workforce.html",routeIds:["hr-workforce-positions","hr-workforce-budgets","hr-workforce-analysis"],apiBasePath:"/v1/hr/workforce",status:"connected"},
 {id:"payroll",label:"Payroll workspace",group:"People & HR",permission:"hr:payroll:payment-status:read",href:"/hr-workspace.html",routeIds:["payroll-team-payment-status"],apiBasePath:"/v1/hr/payroll/payment-status",status:"connected"},
 {id:"payroll-policy",label:"Company payroll rules",group:"People & HR",permission:"hr:payroll:rules:manage",additionalPermissions:["hr:payroll:rules:approve"],href:"/hr-company-payroll-rules.html",routeIds:["hr-domain-operations"],apiBasePath:"/v1/hr/domain/payroll/rulesets",sensitive:true,status:"connected"},
 {id:"compensation",label:"Restricted compensation administration",group:"People & HR",permission:"hr:payroll:amounts:read",href:"/hr-workspace.html",routeIds:["payroll-compensation-amounts"],apiBasePath:"/v1/hr/payroll/compensation",sensitive:true,status:"connected"},
 {id:"company-finance",label:"Company finance & accounting",group:"Finance & payments",permission:"finance:company:read",href:"/finance-dashboard.html",routeIds:["finance-dashboard"],apiBasePath:"/v1/finance/dashboard",status:"connected"},
 {id:"payment-settings",label:"Payment module settings",group:"Finance & payments",permission:"admin:billing:manage",href:"/admin-payments.html",routeIds:["commerce-payment-module-settings"],apiBasePath:"/v1/admin/payments/modules",status:"connected"},
 {id:"payment-providers",label:"Shared payment provider settings",group:"Finance & payments",permission:"admin:products:manage",href:"/admin-payment-settings.html",routeIds:["admin-payment-provider-settings"],apiBasePath:"/api/admin/payment-provider-settings",status:"connected"},
 {id:"service-pricing",label:"Central service pricing",group:"Finance & payments",permission:"admin:products:manage",href:"/admin-pricing.html",routeIds:["admin-service-pricing"],apiBasePath:"/api/admin/service-pricing",status:"connected"},
 {id:"commerce-moderation",label:"Merchant catalogue & approvals",group:"Commerce & fulfilment",permission:"admin:products:manage",href:"/admin-commerce.html",routeIds:["commerce-admin-catalogue"],apiBasePath:"/v1/admin/commerce",status:"connected"},
 {id:"ride-operations",label:"Ride dispatch & operations",group:"Commerce & fulfilment",permission:"admin:products:manage",href:"/admin-ride-operations.html",routeIds:["ride-admin-operations"],apiBasePath:"/api/admin/rides",status:"connected"},
 {id:"ride-drivers",label:"Ride driver verification",group:"Commerce & fulfilment",permission:"admin:products:manage",href:"/admin-ride-drivers.html",routeIds:["ride-admin-drivers"],apiBasePath:"/api/admin/drivers",status:"connected"},
 {id:"customer-care",label:"Central customer care",group:"Customer experience",permission:"support:cases:manage",href:"/customer-care-admin.html",routeIds:["customer-care-admin-settings","customer-care-admin-cases","customer-care-admin-conversation"],apiBasePath:"/api/admin/customer-care",status:"connected"},
 {id:"hybrid-cyber-catalogue",label:"Hybrid Cyber service catalogue",group:"Cyber & ICT",permission:"cyber:operations:use",href:"/hybrid-cyber-admin.html",routeIds:["hybrid-cyber-admin-options","hybrid-cyber-admin-catalogue","hybrid-cyber-admin-catalogue-update"],apiBasePath:"/api/admin/hybrid-cyber/services",status:"connected"},
 {id:"hybrid-cyber-operations",label:"Hybrid Cyber request operations",group:"Cyber & ICT",permission:"cyber:operations:use",href:"/hybrid-cyber-operations.html",routeIds:["hybrid-cyber-operations-queue","hybrid-cyber-operations-update"],apiBasePath:"/api/admin/hybrid-cyber/requests",status:"connected"},
 {id:"hybrid-cyber-care",label:"Hybrid Cyber customer care",group:"Cyber & ICT",permission:"cyber:care:manage",href:"/hybrid-cyber-care-admin.html",routeIds:["hybrid-cyber-care-queue","hybrid-cyber-care-update","hybrid-cyber-care-admin-thread","hybrid-cyber-care-admin-message"],apiBasePath:"/api/admin/hybrid-cyber/customer-care",status:"connected"},
 {id:"lms-school-admin",label:"LMS School Administration",group:"Academy & Learning",permission:"admin:billing:manage",additionalPermissions:["admin:products:manage"],href:"/lms-schools-admin.html",routeIds:["lms-school-admin-directory","lms-school-admin-users","lms-school-admin-user-approve","lms-school-admin-actions","lms-school-admin-account-link","lms-school-billing-plans","lms-school-billing-subscriptions","lms-school-billing-sync"],apiBasePath:"/api/admin/lms-school-billing",status:"foundation"},
 {id:"website-publishing",label:"Website & Portfolio Publishing",group:"Web & Creative Services",permission:"admin:products:manage",href:"/website-publications-admin.html",routeIds:["website-builder-admin-publications","website-builder-admin-publication-action"],apiBasePath:"/api/admin/builder/publications",status:"connected"},
 {id:"professional-services",label:"Professional Services, Research & Digital Delivery",group:"Professional Services",permission:"admin:products:manage",href:"/professional-services-admin.html",routeIds:["professional-services-operations-queue","professional-services-operations-update","professional-services-catalogue-admin"],apiBasePath:"/api/admin/professional-services/requests",status:"connected"},
 {id:"company-profile",label:"Company identity & public profile",group:"Control Centre",permission:"admin:accounts:manage",href:"/admin-company-profile.html",routeIds:["admin-company-social-links"],apiBasePath:"/v1/admin/company/social-links",status:"connected"},
 {id:"module-availability-control",label:"Public Module Availability",group:"Control Centre",permission:"admin:module-availability:manage",href:"/digital/admin-module-availability.html",routeIds:["admin-module-availability"],apiBasePath:"/v1/admin/module-availability",sensitive:true,status:"foundation"},
 {id:"ecosystem-intelligence",label:"Ecosystem Intelligence & Reports",group:"Control Centre",permission:"analytics:ecosystem:read",additionalPermissions:["analytics:ecosystem:analyze","analytics:reports:export","analytics:analysis:upload","analytics:analysis:review","analytics:access:manage"],href:"/admin-ecosystem-intelligence.html",routeIds:["ecosystem-analytics-report"],apiBasePath:"/v1/admin/analytics",sensitive:true,status:"foundation"},
 {id:"integrations",label:"Product integrations & connector readiness",group:"Technology & Integrations",permission:"admin:integrations:manage",href:"/admin-integrations.html",routeIds:["admin-ecosystem-integrations"],apiBasePath:"/api/admin/ecosystem/integrations",status:"connected"},
 {id:"academy-operations",label:"Academy course administration",group:"Academy & learning",permission:"admin:academy:courses:manage",href:"/academy-operations.html",routeIds:["academy-admin-courses","academy-admin-course-update"],apiBasePath:"/api/admin/academy/courses",status:"connected"},
];
const routeById=new Map(ecosystemRoutes.map(route=>[route.id,route]));
export const ADMIN_MODULES=Object.freeze(MODULES.filter(module=>
 module.routeIds.length>0&&module.routeIds.every(id=>routeById.has(id))&&
 module.routeIds.every(id=>routeById.get(id).authenticationRequired)
).map(module=>Object.freeze({...module,routeIds:Object.freeze([...module.routeIds])})));

export function buildAdminNavigation(permissions=[],modules=ADMIN_MODULES,{includeControlCentre=false}={}){
 const granted=new Set(Array.isArray(permissions)?permissions.filter(value=>typeof value==="string"):[]);
 const groups=[];
 for(const module of modules){
  if(module.id==="overview"&&!includeControlCentre)continue;
  if(!granted.has(module.permission))continue;
  const routes=module.routeIds.map(id=>routeById.get(id)).filter(Boolean);
  if(routes.length!==module.routeIds.length)continue;
  const group=groups.find(item=>item.label===module.group)??(()=>{const item={label:module.group,items:[]};groups.push(item);return item;})();
  group.items.push(Object.freeze({id:module.id,label:module.label,href:module.href,status:module.status??"verification_pending",apiBasePath:module.apiBasePath,routeIds:module.routeIds,requiredCapabilities:Object.freeze([module.permission,...(module.additionalPermissions??[])]),sensitive:Boolean(module.sensitive)}));
 }
 return Object.freeze(groups.map(group=>Object.freeze({label:group.label,items:Object.freeze(group.items)})));
}

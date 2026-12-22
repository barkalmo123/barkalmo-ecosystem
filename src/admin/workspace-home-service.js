import {ADMIN_MODULES} from "./navigation.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const WORKSPACES=Object.freeze([
 {id:"admin",roles:["super-admin"],capability:"admin:dashboard:read",label:"Ecosystem administration",group:"Administration",href:"/admin-dashboard.html",status:"preview",description:"Administrator dashboard preview. Product controls and live metrics are not yet fully verified."},
 {id:"ecosystem-analytics",roles:null,capability:"analytics:ecosystem:read",label:"Ecosystem Intelligence & Reports",group:"Data Analytics",href:"/admin-ecosystem-intelligence.html",status:"preview",description:"Access only to the modules and departments explicitly assigned to your account. Export, analysis upload and review require their own separate permissions."},
 {id:"hr-manager",roles:["hr-manager"],capability:"hr:employees:read",label:"HR management",group:"People & HR",href:"/admin-employees.html",status:"verification_pending",description:"HR records use the separate HR database; end-to-end HR workflows still require verification."},
 {id:"employee",roles:["employee"],capability:"hr:employee:self-service",label:"Employee self-service",group:"People & HR",href:"/employee-dashboard.html",status:"verification_pending",description:"Personal employee dashboard is registered; authenticated self-service workflows still require integration."},
 {id:"candidate",roles:["candidate"],capability:"careers:candidate:workspace",label:"Candidate workspace",group:"Careers",href:"/candidate-workspace.html",status:"verification_pending",description:"Candidate profile and application workspace is registered; live Careers persistence is still being integrated."},
 {id:"recruiter",roles:["recruiter"],capability:"careers:recruitment:manage",label:"Recruitment workspace",group:"Careers",href:"/careers/recruiter/",status:"verification_pending",description:"Recruiter workspace for vacancy publication and applicant pipeline. Live operations are being connected."},
 {id:"finance-manager",roles:["finance-manager"],capability:"finance:dashboard:read",label:"Finance workspace",group:"Finance",href:"/finance-dashboard.html",status:"verification_pending",description:"Authenticated company-finance dashboard is connected to the reporting API; live data availability and finance permissions still require end-to-end verification."},
 {id:"learner",roles:["learner"],capability:"academy:learner:workspace",label:"Learner workspace",group:"Academy",href:null,status:"setup_pending",description:"Learner role is provisioned. Academy enrolment and learner dashboard integration is pending."},
 {id:"tutor",roles:["tutor"],capability:"academy:tutor:workspace",label:"Tutor workspace",group:"Academy",href:null,status:"setup_pending",description:"Tutor role is provisioned. Tutor dashboard and course assignment integration is pending."},
 {id:"school-admin",roles:["school-admin"],capability:"lms:school:manage",label:"LMS School administration",group:"LMS School",href:null,status:"setup_pending",description:"LMS School is a separate product. Its school administration dashboard is not connected yet."},
 {id:"merchant",roles:["merchant"],capability:"commerce:merchant:workspace",label:"Merchant workspace",group:"Commerce",href:"/merchant-workspace.html",status:"verification_pending",description:"Merchant workspace is registered; storefront, inventory and settlement workflows still require end-to-end verification."},
 {id:"customer",roles:["customer"],capability:"commerce:customer:workspace",label:"Customer account",group:"Commerce",href:"/customer-dashboard.html",status:"preview",description:"Customer account hub with verified sign-in and account overview. Orders, purchases and product activity appear only after their separate product adapters are connected."},
 {id:"cyber-operator",roles:["cyber-operator"],capability:"cyber:operations:use",label:"Hybrid Cyber operations",group:"Cyber services",href:null,status:"setup_pending",description:"Cyber operations role is provisioned. Operational queue and service dashboard integration is pending."},
 {id:"code-studio-user",roles:["code-studio-user"],capability:"code-studio:workspace:use",label:"Code Studio",group:"Development",href:"/code-studio",status:"verification_pending",description:"Code Studio is registered; runtime, project persistence and cloud execution still require verification."},
 {id:"ai-user",roles:["customer","business-client","employee","super-admin","code-studio-user","candidate","recruiter","community-member"],capability:"ai:assistant:use",label:"Barkalmo AI",group:"Technology",href:"/barkalmo-ai/",status:"verification_pending",description:"Independent Barkalmo AI assistant integrated through a secure server-side API. Engine deployment and credentials must be verified before live use."},
 {id:"community-member",roles:["community-member"],capability:"community:workspace:use",label:"Community Hub",group:"Community",href:null,status:"setup_pending",description:"Community membership role is provisioned. A verified Community Hub dashboard is not connected yet."},
 {id:"partner",roles:["partner"],capability:"partner:portal:read",label:"Partner portal",group:"Partnerships",href:null,status:"setup_pending",description:"Partner role is provisioned. Partner portal workflows are pending integration."}
]);
export function createWorkspaceHomeService({resolveAccess,resolveModuleScope,resolveDepartmentScope}={}){
 if(typeof resolveAccess!=="function")throw new TypeError("Trusted resolveAccess adapter is required.");
 return Object.freeze({async getHome({actor}={}){
  if(!actor||typeof actor.accountId!=="string"||!actor.accountId.trim())fail("AUTH_REQUIRED","Verified account identity is required.");
  const access=await resolveAccess({accountId:actor.accountId});
  if(!access||!Array.isArray(access.capabilities)||!Array.isArray(access.roles))fail("ACCESS_UNAVAILABLE","Authoritative role and capability grants are unavailable.");
  const granted=new Set(access.capabilities.filter(value=>typeof value==="string"));
  const roleKeys=new Set(access.roles.filter(role=>role&&typeof role.key==="string").map(role=>role.key));
  let hasAnalyticsScope=roleKeys.has("super-admin")&&granted.has("admin:dashboard:read");
  if(!hasAnalyticsScope&&granted.has("analytics:ecosystem:read")&&typeof resolveModuleScope==="function"&&typeof resolveDepartmentScope==="function"){
   try{const [modules,departments]=await Promise.all([resolveModuleScope({accountId:actor.accountId}),resolveDepartmentScope({accountId:actor.accountId})]);hasAnalyticsScope=Array.isArray(modules?.moduleIds)&&modules.moduleIds.length>0&&(departments?.allDepartments===true||(Array.isArray(departments?.departmentIds)&&departments.departmentIds.length>0));}catch{hasAnalyticsScope=false;}
  }
  const workspaces=WORKSPACES.filter(item=>(item.roles===null||item.roles.some(role=>roleKeys.has(role)))&&granted.has(item.capability)&&(item.id!=="ecosystem-analytics"||hasAnalyticsScope)).map(({id,label,group,href,status,description})=>({id,label,group,href,status,description}));
  // The directory is informational only. It never adds a capability or changes
  // the permission-filtered navigation and every product API still authorizes independently.
  const administratorDirectory=ADMIN_MODULES.filter(({id,permission})=>granted.has(permission)&&(id!=="overview"||roleKeys.has("super-admin"))&&(id!=="ecosystem-intelligence"||hasAnalyticsScope)).map(({id,label,group,permission,href,status,sensitive})=>({
   id,label,group,href,status,sensitive:Boolean(sensitive),accessible:true
  }));
  const roleList=access.roles.filter(role=>role&&typeof role.key==="string").map(role=>({key:role.key,name:typeof role.name==="string"?role.name:role.key}));
  const landing=roleKeys.has("super-admin")?"/admin-dashboard.html":workspaces.length===1&&workspaces[0].href?workspaces[0].href:null;
  return Object.freeze({state:workspaces.length?"ready":"no_workspace_assigned",roles:Object.freeze(roleList),workspaces:Object.freeze(workspaces),administratorDirectory:Object.freeze(administratorDirectory),landingHref:landing,generatedAt:new Date().toISOString()});
 }});
}

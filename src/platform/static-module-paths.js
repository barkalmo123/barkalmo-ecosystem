export const STATIC_MODULE_ALIASES = Object.freeze({
  "/digital": "/digital/index.html",
  "/digital/account.html": "/account.html",
  "/digital/candidate-workspace.html": "/candidate-workspace.html",
  "/digital/hybrid-cyber": "/services/hybrid-cyber/index.html",
  "/digital/academy": "/academy.html",
  "/digital/code-studio": "/code-studio/index.html",
  "/digital/careers": "/careers/index.html",
  "/digital/ordering": "/ordering/index.html",
  "/digital/investor-platform": "/digital/investor-platform/index.html",
  "/digital/lms-school": "/lms-school/index.html",
  "/digital/community": "/community/index.html",
  "/digital/ai": "/ai-assistant/",
  "/digital/website-builder": "/builder.html",
  "/digital/ecommerce-builder": "/store-builder.html",
  "/digital/portfolio-builder": "/portfolio-builder.html",
  "/digital/creative-studio": "/studio.html",
  "/digital/cinema-studio": "/cinema-studio/index.html",
  "/digital/business-commerce": "/digital/business-commerce/index.html",
  "/digital/business-eshops": "/business-eshops.html",
  "/digital/merchant-portal": "/merchant-workspace.html",
  "/digital/hr-workspace": "/hr-workspace.html",
  "/digital/payroll": "/hr-workspace.html",
  "/digital/company-finance": "/finance-dashboard.html",
  "/digital/admin-control-centre": "/admin-dashboard.html",
  "/digital/team-operations": "/admin-team-operations.html",
  "/digital/admin-accounts": "/admin-accounts.html",
  "/digital/admin-permissions": "/admin-permissions.html",
  "/digital/admin-audit": "/admin-audit.html",
  "/digital/admin-organization": "/admin-organization.html",
  "/digital/admin-employees": "/admin-employees.html",
  "/digital/admin-departments": "/admin-hr-departments.html",
  "/digital/admin-employee-lifecycle": "/admin-employee-lifecycle.html",
  "/digital/admin-workforce": "/admin-workforce.html",
  "/digital/employee-self-service": "/employee-dashboard.html",
  "/digital/cybersecurity": "/services/cybersecurity/index.html",
  "/digital/data-analysis-classroom": "/services/data-analysis-classroom/index.html",
  "/digital/data-analytics": "/services/data-analytics/index.html",
  "/digital/digital-marketing": "/services/digital-marketing/index.html",
  "/digital/web-development": "/services/web-development/index.html",
  "/digital/software-development": "/services/software-development/index.html",
  "/digital/professional-services": "/services/professional-services/index.html"
});
const MODULE_ID_BY_PREFIX = Object.freeze({
 "/digital/hybrid-cyber":"hybrid-cyber","/digital/academy":"academy","/digital/code-studio":"code-studio","/digital/careers":"careers","/digital/candidate-workspace.html":"careers","/digital/ordering":"business-commerce","/digital/investor-platform":"investor-platform","/digital/lms-school":"lms-school","/digital/community":"community","/digital/ai":"barkalmo-ai","/digital/website-builder":"website-builder","/digital/ecommerce-builder":"website-builder","/digital/portfolio-builder":"website-builder","/digital/cinema-studio":"cinema-studio","/digital/business-commerce":"business-commerce","/digital/business-eshops":"business-commerce","/digital/merchant-portal":"business-commerce","/digital/hr-workspace":"hr","/digital/payroll":"hr","/digital/company-finance":"finance","/digital/admin-control-centre":"admin-control-centre","/digital/team-operations":"team-operations","/digital/admin-accounts":"admin-accounts","/digital/admin-permissions":"admin-permissions","/digital/admin-audit":"admin-audit","/digital/admin-organization":"admin-organization","/digital/admin-employees":"admin-employees","/digital/admin-departments":"admin-departments","/digital/admin-employee-lifecycle":"admin-employee-lifecycle","/digital/admin-workforce":"admin-workforce","/digital/employee-self-service":"hr","/digital/cybersecurity":"hybrid-cyber","/digital/professional-services":"professional-services","/digital/web-development":"website-builder"
});
const DIRECT_MODULE_PREFIXES = Object.freeze([
 ["/academy.html","academy"],["/hybrid-cyber.html","hybrid-cyber"],["/careers","careers"],["/ordering","business-commerce"],["/lms-school","lms-school"],["/community","community"],["/ai-assistant","barkalmo-ai"],["/builder.html","website-builder"],["/cinema-studio","cinema-studio"],["/business-eshops.html","business-commerce"],["/merchant-workspace.html","business-commerce"],["/hr-workspace.html","hr"],["/finance-dashboard.html","finance"],["/employee-dashboard.html","hr"],["/services/cybersecurity","hybrid-cyber"],["/services/professional-services","professional-services"]
]);
const PREFIXES = Object.keys(STATIC_MODULE_ALIASES).sort((a,b)=>b.length-a.length);
export function resolveStaticModulePath(pathname) {
 if(typeof pathname!=="string")return null;
 const prefix=PREFIXES.find(candidate=>pathname===candidate||pathname.startsWith(candidate+"/"));
 if(!prefix){
  const direct=DIRECT_MODULE_PREFIXES.find(([candidate])=>pathname===candidate||pathname.startsWith(candidate.endsWith(".html")?candidate:candidate+"/"));
  if(direct)return {prefix:direct[0],kind:pathname===direct[0]?"entry":"file",targetPath:pathname,entryPath:direct[0],suffix:pathname.slice(direct[0].length),moduleId:direct[1]};
  return null;
 }
 const suffix=pathname.slice(prefix.length),moduleId=MODULE_ID_BY_PREFIX[prefix]??null;
 if(suffix==="/api"||suffix.startsWith("/api/"))return {prefix,kind:"api",targetPath:"/api"+suffix.slice(4),entryPath:STATIC_MODULE_ALIASES[prefix],suffix,moduleId};
 if(prefix==="/digital"){
  if(!suffix||suffix==="/")return {prefix,kind:"entry",targetPath:STATIC_MODULE_ALIASES[prefix],entryPath:STATIC_MODULE_ALIASES[prefix],suffix,moduleId};
  return {prefix,kind:"file",targetPath:suffix,entryPath:STATIC_MODULE_ALIASES[prefix],suffix,moduleId};
 }
 const aliasName=prefix.slice("/digital/".length),entryPath="/digital/"+aliasName+"/index.html";
 if(!suffix||suffix==="/"){
  const mappedEntry=["business-eshops","merchant-portal","account.html","candidate-workspace.html"].includes(aliasName)?STATIC_MODULE_ALIASES[prefix]:entryPath;
  return {prefix,kind:"entry",targetPath:mappedEntry,entryPath:mappedEntry,suffix,moduleId};
 }
 return {prefix,kind:"file",targetPath:"/digital/"+aliasName+suffix,entryPath,suffix,moduleId};
}

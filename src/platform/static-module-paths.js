export const STATIC_MODULE_ALIASES = Object.freeze({
  "/digital": "/digital/index.html",
  "/digital/hybrid-cyber": "/hybrid-cyber.html",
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

const PREFIXES = Object.keys(STATIC_MODULE_ALIASES).sort((a, b) => b.length - a.length);

export function resolveStaticModulePath(pathname) {
  if (typeof pathname !== "string") return null;
  const prefix = PREFIXES.find(candidate => pathname === candidate || pathname.startsWith(candidate + "/"));
  if (!prefix) return null;
  const suffix = pathname.slice(prefix.length);
  if (suffix === "/api" || suffix.startsWith("/api/")) {
    return { prefix, kind: "api", targetPath: "/api" + suffix.slice(4), entryPath: STATIC_MODULE_ALIASES[prefix], suffix };
  }
  if (prefix === "/digital") {
    if (!suffix || suffix === "/") {
      return { prefix, kind: "entry", targetPath: STATIC_MODULE_ALIASES[prefix], entryPath: STATIC_MODULE_ALIASES[prefix], suffix };
    }
    return { prefix, kind: "file", targetPath: suffix, entryPath: STATIC_MODULE_ALIASES[prefix], suffix };
  }
  const moduleId = prefix.slice("/digital/".length);
  const entryPath = "/digital/" + moduleId + "/index.html";
  if (!suffix || suffix === "/") {
    const mappedEntry = ["business-eshops", "merchant-portal"].includes(moduleId) ? STATIC_MODULE_ALIASES[prefix] : entryPath;
    return { prefix, kind: "entry", targetPath: mappedEntry, entryPath: mappedEntry, suffix };
  }
  return { prefix, kind: "file", targetPath: "/digital/" + moduleId + suffix, entryPath, suffix };
}

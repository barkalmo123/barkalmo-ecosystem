/**
 * Permission-driven admin navigation.
 * The permissions passed here must be resolved by a trusted server session.
 * Hiding a menu item is UX only; each API/action must enforce the same right.
 */
export const ADMIN_MODULES = Object.freeze([
  { id: "overview", label: "Overview", group: "Workspace", permission: "admin:dashboard:read", href: "/admin" },
  { id: "accounts", label: "Accounts & identities", group: "Access control", permission: "admin:accounts:read", href: "/admin-accounts.html" },
  { id: "account-management", label: "Account administration", group: "Access control", permission: "admin:accounts:manage", href: "/admin-accounts.html" },
  { id: "roles", label: "Roles & permissions", group: "Access control", permission: "admin:permissions:manage", href: "/admin-permissions.html" },
  { id: "products", label: "Products & services", group: "Ecosystem", permission: "admin:products:manage", href: "/admin/products" },
  { id: "academy-courses", label: "Academy courses", group: "Learning", permission: "admin:academy:courses:manage", href: "/admin/academy/courses" },
  { id: "academy-learners", label: "Learners & enrolments", group: "Learning", permission: "admin:academy:learners:read", href: "/admin/academy/learners" },
  { id: "tutors", label: "Tutors & facilitators", group: "Learning", permission: "admin:academy:tutors:manage", href: "/admin/academy/tutors" },
  { id: "lms-school", label: "LMS School", group: "Learning", permission: "admin:lms:manage", href: "/admin/lms" },
  { id: "cyber-operations", label: "Hybrid cyber operations", group: "Operations", permission: "admin:cyber:manage", href: "/admin/cyber" },
  { id: "community", label: "Community moderation", group: "Operations", permission: "admin:community:manage", href: "/admin/community" },
  { id: "code-studio", label: "Code Studio", group: "Products", permission: "admin:code-studio:manage", href: "/admin/code-studio" },
  { id: "ai", label: "Barkalmo AI", group: "Products", permission: "admin:ai:manage", href: "/admin/ai" },
  { id: "careers", label: "Careers & applications", group: "Business", permission: "admin:careers:manage", href: "/admin/careers" },
  { id: "employees", label: "Employees & HR", group: "People & teams", permission: "hr:employees:read", href: "/hr-workspace.html" },
  { id: "payroll", label: "Payroll & salaries", group: "People & teams", permission: "hr:compensation:read", href: "/hr-workspace.html" },
  { id: "team-collaboration", label: "Team operations", group: "People & teams", permission: "team:collaboration:use", href: "/admin-team-operations.html" },
  { id: "ordering", label: "Orders & fulfilment", group: "Business", permission: "admin:orders:manage", href: "/admin/orders" },
  { id: "investors", label: "Investor workflows", group: "Business", permission: "admin:investors:manage", href: "/admin/investors" },
  { id: "company-finance", label: "Company finance", group: "Finance", permission: "finance:dashboard:read", href: "/admin/finance" },
  { id: "accounting", label: "Accounting & reconciliation", group: "Finance", permission: "finance:accounting:read", href: "/admin/finance/accounting" },
  { id: "billing", label: "Plans, billing & payments", group: "Commerce", permission: "admin:billing:manage", href: "/admin/billing" },
  { id: "usage", label: "Usage & entitlements", group: "Commerce", permission: "admin:usage:read", href: "/admin/usage" },
  { id: "domains", label: "Domains & hosting", group: "Commerce", permission: "admin:domains:manage", href: "/admin/domains" },
  { id: "analytics", label: "Reports & analytics", group: "Insights", permission: "admin:reports:read", href: "/admin/reports" },
  { id: "notifications", label: "Notifications", group: "Operations", permission: "admin:notifications:manage", href: "/admin/notifications" },
  { id: "audit", label: "Audit trail", group: "Governance", permission: "admin:audit:read", href: "/admin-audit.html" },
  { id: "security-operations", label: "Security Operations Centre", group: "Governance", permission: "admin:security:read", href: "/admin-audit.html" },
  { id: "integrations", label: "Integrations & API", group: "Governance", permission: "admin:integrations:manage", href: "/admin/integrations" },
  { id: "settings", label: "System settings", group: "Governance", permission: "admin:settings:manage", href: "/admin/settings" }
]);

export function buildAdminNavigation(permissions = [], modules = ADMIN_MODULES) {
  const granted = new Set(Array.isArray(permissions) ? permissions.filter(value => typeof value === "string") : []);
  const visible = modules.filter(module => granted.has(module.permission));
  const groups = [];
  for (const module of visible) {
    let group = groups.find(item => item.label === module.group);
    if (!group) {
      group = { label: module.group, items: [] };
      groups.push(group);
    }
    group.items.push({ id: module.id, label: module.label, href: module.href });
  }
  return groups.map(group => Object.freeze({
    label: group.label,
    items: Object.freeze(group.items.map(Object.freeze))
  }));
}

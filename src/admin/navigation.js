/**
 * Only routes with a real page and connected API are exposed in the live
 * administrator navigation. Future modules remain in the master scope register
 * until their adapters are connected.
 */
export const ADMIN_MODULES = Object.freeze([
 {id:"overview",label:"Overview",group:"Workspace",permission:"admin:dashboard:read",href:"/admin-dashboard.html"},
 {id:"hr-employees",label:"Employee administration",group:"People & HR",permission:"hr:employees:read",href:"/admin-employees.html"},
 {id:"hr-departments",label:"Department management",group:"People & HR",permission:"hr:employees:manage",href:"/admin-hr-departments.html"},
 {id:"roles",label:"Roles & permissions",group:"Access control",permission:"admin:permissions:manage",href:"/admin-permissions.html"},
 {id:"audit",label:"Audit trail",group:"Governance",permission:"admin:audit:read",href:"/admin-audit.html"},
 {id:"security-operations",label:"Security Operations Centre",group:"Governance",permission:"admin:security:read",href:"/admin-audit.html"}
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

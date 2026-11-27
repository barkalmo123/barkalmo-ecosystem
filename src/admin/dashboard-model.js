import { ADMIN_MODULES, buildAdminNavigation } from "./navigation.js";

export const DASHBOARD_ROLE_PRESETS = Object.freeze({
 "CEO / Director":["admin:dashboard:read","admin:accounts:read","admin:accounts:manage","admin:permissions:manage","admin:products:manage","admin:academy:courses:manage","admin:academy:learners:read","admin:academy:tutors:manage","admin:lms:manage","admin:cyber:manage","admin:community:manage","admin:code-studio:manage","admin:ai:manage","careers:recruitment:access","hr:employees:read","hr:employees:manage","hr:workforce:read","hr:workforce:manage","hr:payroll:payment-status:read","hr:payroll:amounts:read","team:collaboration:use","finance:company:read","finance:company:manage","finance:reconcile","finance:budget:manage","finance:supplier:manage","admin:billing:manage","admin:usage:read","admin:domains:manage","admin:reports:read","admin:notifications:manage","admin:audit:read","admin:security:read","admin:integrations:manage","admin:settings:manage"],
 "Finance manager":["admin:dashboard:read","finance:company:read","finance:company:manage","finance:reconcile","finance:budget:manage","finance:supplier:manage","admin:reports:read","admin:audit:read"],
 "HR manager":["admin:dashboard:read","careers:recruitment:access","hr:employees:read","hr:employees:manage","hr:workforce:read","hr:workforce:manage","hr:payroll:payment-status:read","hr:payroll:workflow:use","team:collaboration:use","admin:reports:read"],
 "Department manager":["admin:dashboard:read","hr:employees:read","hr:workforce:read","hr:payroll:payment-status:read","team:collaboration:use","admin:reports:read"],
 "Administrator":["admin:dashboard:read","admin:accounts:read","admin:products:manage","admin:notifications:manage","admin:integrations:manage"],
 "Employee":["admin:dashboard:read","team:collaboration:use"]
});

export const ECOSYSTEM_SURFACES = Object.freeze([
 {id:"core",name:"Core ecosystem & public site",domain:"Platform",status:"foundation",detail:"Vite service directory and course catalogue; unified identity and account entry pending."},
 {id:"identity",name:"Shared identity & access",domain:"Governance",status:"integration-pending",detail:"Shared identity contracts and APIs; production sessions, MFA and product linking pending."},
 {id:"academy",name:"Barkalmo Academy",domain:"Learning",status:"integration-pending",detail:"Separate Academy workflows; learner, tutor, enrolment and payment integrations pending."},
 {id:"lms",name:"LMS School",domain:"Learning",status:"integration-pending",detail:"Independent school product; not the Academy and not yet operationally connected."},
 {id:"cyber",name:"Hybrid Cyber",domain:"Operations",status:"planned",detail:"Walk-in, ticketing, queue, inventory, staff and payment workflows pending."},
 {id:"code",name:"Code Studio",domain:"Products",status:"integration-pending",detail:"Separate code product; runtime, collaboration and cloud execution need verification."},
 {id:"ai",name:"Barkalmo AI",domain:"Products",status:"integration-pending",detail:"Provider-routing foundations; production governance, quotas and product adapters pending."},
 {id:"community",name:"Community Hub",domain:"Products",status:"integration-pending",detail:"Separate Render product; identity, notifications and provider integration pending."},
 {id:"careers",name:"Careers & recruitment",domain:"People",status:"foundation",detail:"Living profiles, vacancy drafting and matching foundations; production CV parsing and adapters pending."},
 {id:"hr",name:"Employees & HR",domain:"People",status:"foundation",detail:"Employee, onboarding, attendance, leave, asset and lifecycle foundations; live persistence/UI pending."},
 {id:"payroll",name:"Payroll",domain:"People",status:"foundation",detail:"Payroll preparation and visibility controls; statutory verification, persistence and provider integration pending."},
 {id:"finance",name:"Company finance & accounting",domain:"Finance",status:"integration",detail:"Transactional facade and PostgreSQL adapters authored; migrations, routes, live dashboard and tests pending."},
 {id:"team",name:"Team collaboration",domain:"People",status:"planned",detail:"Collaboration contracts and product integration still required."},
 {id:"ordering",name:"Ordering & fulfilment",domain:"Commerce",status:"foundation",detail:"Checkout and order foundations; production operations and delivery integration pending."},
 {id:"investor",name:"Investor platform",domain:"Business",status:"planned",detail:"Workflow scope defined; compliance and operational product not live."},
 {id:"billing",name:"Billing & entitlements",domain:"Commerce",status:"foundation",detail:"Plans, usage metering and webhook foundations; live provider integrations pending."},
 {id:"domains",name:"Domains & hosting",domain:"Commerce",status:"planned",detail:"Domain provider, DNS, SSL and hosting automation pending."},
 {id:"web",name:"Website Builder",domain:"Builders",status:"foundation",detail:"Builder foundation; publishing, hosting, subdomains, custom domains and SSL pending."},
 {id:"store",name:"E-commerce Store Builder",domain:"Builders",status:"foundation",detail:"Store builder and checkout foundations; production publishing and commerce integration pending."},
 {id:"eshops",name:"Business E-shops marketplace",domain:"Commerce",status:"foundation",detail:"Merchant and storefront foundations; KYC, provider onboarding and payouts pending."},
 {id:"portfolio",name:"Portfolio Builder",domain:"Builders",status:"foundation",detail:"Portfolio interface foundation; publishing and custom domains pending."},
 {id:"studio",name:"Creative Studio",domain:"Builders",status:"foundation",detail:"Preview/editor foundation; export, storage and usage entitlements pending."},
 {id:"analytics",name:"Analytics & reporting",domain:"Insights",status:"planned",detail:"Governed cross-product reporting pipelines and live dashboard pending."},
 {id:"offline",name:"Offline company system",domain:"Operations",status:"planned",detail:"Separate offline-first project; deployment and synchronization pending."}
]);

export function getDashboardSnapshot(){
 const counts=ECOSYSTEM_SURFACES.reduce((a,item)=>(a[item.status]=(a[item.status]??0)+1,a),{});
 return Object.freeze({total:ECOSYSTEM_SURFACES.length,counts:Object.freeze(counts),surfaces:ECOSYSTEM_SURFACES});
}
export function getRoleNavigation(role){
 const permissions=DASHBOARD_ROLE_PRESETS[role]??[];
 return buildAdminNavigation(permissions,ADMIN_MODULES);
}
// "live" items have passed the customer-facing release gate and are not roadmap work.
export function filterSurfaces({query="",domain="all",status="roadmap"}={}){
 const q=String(query).trim().toLowerCase();
 return ECOSYSTEM_SURFACES.filter(item=>(domain==="all"||item.domain===domain)&&
  (status==="all"||status==="roadmap"?!["live","complete"].includes(item.status):item.status===status)&&
  (!q||[item.name,item.domain,item.detail].join(" ").toLowerCase().includes(q)));
}

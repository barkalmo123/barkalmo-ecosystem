import { ADMIN_MODULES, buildAdminNavigation } from "./navigation.js";

export const DASHBOARD_ROLE_PRESETS = Object.freeze({
 "CEO / Director":["admin:dashboard:read","admin:accounts:read","admin:accounts:manage","admin:permissions:manage","admin:products:manage","admin:academy:courses:manage","admin:academy:learners:read","admin:academy:tutors:manage","admin:lms:manage","admin:cyber:manage","admin:community:manage","admin:code-studio:manage","admin:ai:manage","careers:recruitment:access","hr:employees:read","hr:employees:manage","hr:employee-exit:read","hr:employee-exit:request","hr:employee-exit:approve","hr:employee-exit:clearance","hr:employee-exit:process","hr:workforce:read","hr:workforce:manage","hr:payroll:payment-status:read","hr:payroll:amounts:read","team:collaboration:use","finance:company:read","finance:company:manage","finance:reconcile","finance:budget:manage","finance:supplier:manage","admin:billing:manage","admin:usage:read","admin:domains:manage","admin:reports:read","admin:notifications:manage","admin:audit:read","admin:security:read","admin:integrations:manage","admin:settings:manage"],
 "Finance manager":["admin:dashboard:read","finance:company:read","finance:company:manage","finance:reconcile","finance:budget:manage","finance:supplier:manage","admin:reports:read","admin:audit:read"],
 "HR manager":["admin:dashboard:read","careers:recruitment:access","hr:employees:read","hr:employees:manage","hr:employee-exit:read","hr:employee-exit:request","hr:employee-exit:approve","hr:employee-exit:clearance","hr:employee-exit:process","hr:workforce:read","hr:workforce:manage","hr:payroll:payment-status:read","hr:payroll:workflow:use","team:collaboration:use","admin:reports:read"],
 "Department manager":["admin:dashboard:read","hr:employees:read","hr:workforce:read","hr:payroll:payment-status:read","team:collaboration:use","admin:reports:read"],
 "Administrator":["admin:dashboard:read","admin:accounts:read","admin:products:manage","admin:notifications:manage","admin:integrations:manage"],
 "Employee":["admin:dashboard:read","team:collaboration:use"]
});

export const ECOSYSTEM_SURFACES = Object.freeze([
 {id:"core",name:"Core ecosystem & public portal",domain:"Platform",status:"integration",detail:"Public discovery, service previews, All Modules navigation, central account entry and customer request portal are implemented; production release verification remains."},
 {id:"identity",name:"Shared identity & access",domain:"Governance",status:"integration",detail:"Supabase identity, account administration, invitations, session checks, role permissions and audit routes are integrated; production email delivery, MFA and cross-product acceptance still require verification."},
 {id:"academy",name:"Barkalmo Academy",domain:"Learning",status:"integration",detail:"Course catalogue, learner enrolment, tutor operations, assessments, schedules, billing and certificates have dedicated gateway routes and administration; final production acceptance remains."},
 {id:"lms",name:"LMS School",domain:"Learning",status:"integration-pending",detail:"Independent multi-school product with editable academic structures, school memberships, fee records, paid or gifted entitlements and a central admin bridge; bridge secrets, school service deployment and end-to-end verification remain."},
 {id:"cyber",name:"Hybrid Cyber Services",domain:"Operations",status:"integration",detail:"Customer intake, service catalogue, operations queue, payment gates and central customer-care workflows are implemented; production provider and operational verification remain."},
 {id:"cybersecurity",name:"Cybersecurity Services",domain:"Cyber & ICT",status:"integration",detail:"Customer enquiry and professional-services queue are connected; written authorization and asset-scope confirmation are enforced before a request is accepted. Security execution tooling is not enabled."},
 {id:"code",name:"Code Studio",domain:"Products",status:"integration-pending",detail:"Standalone Code Studio uses central identity and a gateway runtime adapter; isolated execution depends on configured worker URL/token and verified runtime availability."},
 {id:"ai",name:"Barkalmo AI",domain:"Products",status:"integration-pending",detail:"Shared AI engine, authenticated chat, conversation history and admin settings are connected; provider availability, quotas and media-generation providers remain deployment dependencies."},
 {id:"community",name:"Community Hub",domain:"Products",status:"integration-pending",detail:"Standalone Render product with shared-account identity foundations; group messaging, notifications, AI and product-side service health still require live integration checks."},
 {id:"careers",name:"Careers & recruitment",domain:"People",status:"integration",detail:"Candidate profiles, vacancy workflows, applications, CV handling, matching, interviews, offers, HR handoff and notification outbox have central routes; production acceptance remains."},
 {id:"hr",name:"Employees & HR",domain:"People",status:"integration",detail:"Employee directory, onboarding, exit, departments, attendance, workforce planning and employee self-service have dedicated repositories, APIs and role-scoped admin workspaces; end-to-end production checks remain."},
 {id:"payroll",name:"Payroll",domain:"People",status:"foundation",detail:"Payroll preparation, restricted compensation visibility and payment-status workspaces exist; statutory calculator verification, approved inputs, payroll approvals and payment execution remain gated."},
 {id:"finance",name:"Company finance & accounting",domain:"Finance",status:"foundation",detail:"Finance dashboard, accounting repository contracts and commerce ledger foundations exist; repository contract failures and production reconciliation verification remain."},
 {id:"team",name:"Team & workforce operations",domain:"People",status:"foundation",detail:"Workforce positions, budgets, employee lifecycle and team operations admin foundations are present; full collaboration and workflow automation remain."},
 {id:"ordering",name:"Ordering & fulfilment",domain:"Commerce",status:"integration",detail:"Customer checkout, order ownership, inventory reservation, payment verification, fulfilment, returns and notifications have gateway and database foundations; production payment and delivery acceptance remain."},
 {id:"investor",name:"Investor Platform",domain:"Business",status:"planned",detail:"Public information and enquiry only. No fundraising, investment offer, money collection, advice or return claims are enabled; governance and compliance approval are required before an operational investor product."},
 {id:"billing",name:"Billing & entitlements",domain:"Commerce",status:"foundation",detail:"Central service pricing, payment provider settings, usage reservations and entitlement policy exist; product-by-product live plans, metering and provider acceptance remain."},
 {id:"domains",name:"Domains & hosting",domain:"Commerce",status:"planned",detail:"Domain registrar integration, automated DNS, SSL provisioning and hosting lifecycle controls are not yet connected."},
 {id:"web",name:"Website Builder",domain:"Builders",status:"foundation",detail:"Visual/custom-code projects, cloud storage adapters, asset scanning contracts, publication and admin review foundations exist; production storage/scanner, hosting and domain providers remain."},
 {id:"store",name:"E-commerce Store Builder",domain:"Builders",status:"foundation",detail:"Store creation and catalogue foundations connect to commerce; complete production publishing, domain provisioning and end-to-end merchant acceptance remain."},
 {id:"eshops",name:"Business E-shops marketplace",domain:"Commerce",status:"integration",detail:"Merchant onboarding, storefronts, catalogue moderation, M-Pesa settings, order fulfilment, payment ledgers and settlement controls have central APIs; provider and live merchant verification remain."},
 {id:"portfolio",name:"Portfolio Builder",domain:"Builders",status:"foundation",detail:"Portfolio editor, account-owned cloud project save/restore and publication workflow are connected; custom-domain automation and release acceptance remain."},
 {id:"studio",name:"Creative Studio",domain:"Builders",status:"foundation",detail:"CV/resume, application letters, image editor and design canvas are present with account cloud draft storage for supported documents; image-generation provider, full media cloud sync and usage controls remain."},
 {id:"analytics",name:"Data & Analytics consultancy",domain:"Insights",status:"integration",detail:"Research and analytics enquiries are connected to the shared professional-services request and administration queue; governed cross-product reporting pipelines and customer delivery workspace remain."},
 {id:"classroom",name:"Data Analysis Classroom",domain:"Learning",status:"integration",detail:"R/statistics, Python, Stata/SPSS and machine-learning training enquiries now enter the shared request queue; class scheduling, instructor assignment, enrolment and learning workspace remain."},
 {id:"marketing",name:"Digital Marketing",domain:"Business",status:"integration",detail:"SEO, social media, campaigns and performance support enquiries are connected to the shared service queue; client approval, campaign execution and reporting tools remain."},
 {id:"webdev",name:"Web Development",domain:"Professional Services",status:"integration",detail:"Website design and development requests are connected to the professional-services queue; project delivery, customer approvals and release automation remain."},
 {id:"software",name:"Software Development",domain:"Professional Services",status:"integration",detail:"Custom software and automation requests are connected to the professional-services queue; scoped project execution and customer delivery workspaces remain."},
 {id:"ict",name:"Professional & ICT Services",domain:"Professional Services",status:"integration",detail:"ICT support and consultancy enquiries share the authenticated request, quoting and delivery workflow with central admin operations."},
 {id:"offline",name:"Offline Company System",domain:"Operations",status:"planned",detail:"Separate offline-first project; offline mode remains read-only and the connector remains disabled."}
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

# Product and Service Catalogue

This catalogue defines scope and boundaries. It is not a claim that every listed capability is currently deployed or integrated.

## Core platforms

### Main Barkalmo Digital Platform
Public-facing gateway for Barkalmo services, course discovery, customer entry points and navigation. The existing Pory.io site is the migration source for the replacement public Barkalmo experience. Its content and workflows must be inventoried and rebuilt as native ecosystem modules before the Pory site is retired. Retirement requires content/data parity, account continuity, SEO/redirect, payments, notifications and production acceptance checks plus explicit approval.

### Barkalmo Academy
Training platform for course discovery, enrolment, learning content, assessments, instructor workflows, payments and certificates. Academy is distinct from LMS School.

Course areas include Microsoft Office and Excel; R, Python, Stata and SPSS; data science and statistics; data visualisation and machine learning; web development; databases; AI; cybersecurity; and digital marketing. Course prices and schedules must come from approved course records, not assumptions.

### LMS School
An independent school-oriented learning and management project. It is not another name for the Academy and must retain its own workflows and permissions.

### Hybrid Cyber Services
Customer-facing access to cyber-centre and remote digital services: service discovery, requests, quotations, bookings where applicable, payment status, job tracking, support and operational reporting. Printing is outside the stated service scope.

### Code Studio
Programming and development learning/workspace capabilities, including supported language execution and offline considerations. Runtime availability must be verified per language and environment.

### Barkalmo AI
Existing AI capability integrated through a controlled service interface. Product-specific policies govern where and when the assistant may respond.

### Community Hub
Community and collaboration capabilities: groups, messaging, contacts, calls, file sharing, notifications and AI-assisted interactions where authorized. Group AI responses must respect explicit tagging rules; user-configured auto-reply must respect the user's settings and safety controls.

## Build and create products

### Building with Barkalmo — Website Builder and Domains
A self-service website creation and publishing platform intended to provide a hosted website-builder experience:
- Ready-made, responsive templates for business, portfolio, personal, landing-page, organisation and other approved website types.
- Visual editing for page sections, text, images, navigation, colours, typography and responsive layouts.
- Custom code mode for HTML, CSS and JavaScript, with documented support boundaries for frameworks and build tools.
- Preview, draft, version history, publish/unpublish and restore workflows.
- Free hosted Barkalmo subdomains for eligible accounts, subject to configurable plan limits and acceptable-use rules.
- Custom-domain search, purchase, connection, DNS guidance/management, domain verification, SSL provisioning, renewal reminders and renewal management.
- A customer domain dashboard showing ownership, registration/expiry status, DNS status, SSL status and associated websites.

The domain service should work like a domain-hosting provider such as Truehost from the customer's perspective. Actual registration and renewals require an approved registrar/reseller API or partner; do not claim Barkalmo is an accredited registrar unless that is independently established. Support both domains purchased through Barkalmo and externally owned domains connected by their owners.

Custom code must run within isolated, resource-limited publishing/build infrastructure. Do not execute arbitrary customer code inside the platform control plane. Prevent cross-tenant file access, malicious uploads, unsafe scripts, resource exhaustion and domain/subdomain takeover.

### Barkalmo Creative Studio — CV, Resume, Application Letters and Image Editor
A self-service document and image creation suite:
- CV and resume builders with editable sections, professional templates, preview and PDF export.
- Application-letter and cover-letter drafting with Barkalmo AI, using a user's supplied profile, target role and job description where provided.
- Editable AI drafts; users must review and approve all generated content before export or use. Do not fabricate qualifications, employment history, references or achievements.
- Image editor with common crop, resize, rotate, text, background and export tools, subject to supported implementation and file formats.
- Private document/image workspace, download, deletion and clear ownership controls.

## Freemium and paid usage model

The website builder, free Barkalmo subdomains, CV/resume tools, AI letter generation and image editor should all be accessible on a free plan with configurable limits. Paid plans or credit packs increase usage and unlock higher-value capabilities.

Limits must be enforced server-side through a shared entitlement and metering service, not only by hiding buttons in the browser. Entitlements should support per-product quotas, billing periods, usage counters, feature access, paid add-ons, grace periods and transparent usage history. Examples of metered dimensions include published sites, storage, bandwidth, AI generations, image exports and premium templates. Exact quotas, prices, domain costs and plan names remain commercial decisions and must be configurable rather than hard-coded.

A purchased custom domain is a separately priced third-party registration/renewal item; it is not automatically free because a user has a free website-builder account. Show registration price, renewal price, term, taxes/fees where applicable and provider terms before payment.

## Business and community products

- **Careers:** vacancies, applications, candidate communication and recruitment administration.
- **Ordering Platform:** catalogue, orders, fulfilment, payment confirmation and customer updates.
- **Investor Platform:** opportunity information, applications and investor workflows. Financial claims and transaction features require appropriate review.
- **Cybersecurity:** security awareness, device/network/privacy services and approved security workflows.
- **Data & Analytics:** data cleaning, statistical analysis, modelling, machine learning, visualisation and reporting using supported tools.

## Shared capabilities (not standalone products by default)

- Account linking and authorization
- API gateway and service registry
- Payment provider adapters
- Email/SMS/in-app notifications
- Audit events and operational analytics
- Usage metering, entitlements and subscription management
- Domain registrar/reseller integration and DNS/SSL lifecycle orchestration
- File storage, malware scanning and export processing
- Support and service-status reporting

Shared capabilities must not erase product ownership or create unrestricted cross-product data access.


## Original public-platform content migration

The Pory-era platform inventory is a source checklist, not a claim that every feature is implemented here. Rebuild and improve the following journeys as native ecosystem experiences where they are not already owned by an independent project:

- Public home, company/about information, service catalogue, contact/support and service-request journeys.
- Login, registration, learner/customer profile, account settings and role-aware dashboards.
- Course discovery, Academy enrolment, learning content, online classes, assessments and certificates. Academy remains separate from LMS School.
- Data Analysis Classroom, Machine Learning, Microsoft Office and Professional Development course/service information.
- Cyber Services information and request journeys, including hybrid/physical and remote service workflows; printing remains excluded.
- Jobs, vacancies, applications and candidate communication, integrated with the independent Careers product.
- Payments, invoices, confirmations, certificates, customer notifications and support history, rebuilt around verified provider callbacks and server-side authorization.
- Existing admin operations: users, students, tutors, courses, payments, certificates, community, jobs, applications, cyber services, Code Studio, analytics, notifications, AI and system settings.

Preserve the source content first, then improve its information architecture, copy, accessibility, mobile layout, search, customer journeys, operational ownership and reporting. Do not copy product-owned records into a second database merely to make the public platform look unified.

## Additional builders and merchant commerce

### E-commerce Store Builder
A dedicated builder for businesses to create and operate online shops, separate from the general Website Builder. It covers products, variants, stock, cart, checkout, orders, promotions, customer notifications and shop analytics.

### Portfolio Builder
A focused builder for professional, creative, student and business portfolios, with templates, project galleries, profiles, contact options, accessible layouts and SEO controls.

### Business E-shops
Public, searchable online shops for approved merchants. Each shop has product categories, tags, SEO metadata, product discovery, customer checkout and order tracking.

### Merchant Business Portal
A private workspace provisioned automatically after administrator approval. Merchants manage business details, staff permissions, products, inventory, orders, customer payments, refunds, settlements, payout status, statements and reports. Payment receiving accounts are provider-connected merchant accounts/subaccounts where supported, subject to provider onboarding and KYC approval—not bank accounts created or guaranteed by Barkalmo.

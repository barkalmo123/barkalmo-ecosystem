# Professional Services — customer intake foundation

This module provides a single authenticated client-request workflow for Barkalmo's professional service lines.

## Included service lines
- Data analytics and statistical consulting (R, Python, Stata, SPSS), dashboards, machine learning and research support.
- Digital marketing, SEO, social media, content and campaign analytics.
- Professional ICT support, technical consultancy and digital transformation.
- Website and software development, API integration and automation.
- MS Office and digital productivity training.
- AI and machine-learning solutions.

## Customer workflow
Customers read the active catalogue, submit a scoped project brief, choose remote or onsite delivery, optionally provide a deadline and budget band, and view only their own requests and quote/status.

## Operations workflow
Authorized administrators review the queue, assign an operator, move requests through explicit transitions and issue a quote before a proposal can be marked sent. Updates use optimistic version checks and append a durable event record.

## Security and boundaries
Records are isolated in `professional_services_private`, with forced RLS and backend-only grants. Customer ownership is enforced in every list query. Operations require `admin:products:manage` and are checked again inside the service. HR remains in its independent database; this module does not create HR records or employee assignments.

## Not yet included
Online payment, file uploads, project milestone boards, customer deliverable downloads, automated invoices, timesheets, course enrolment, AI execution and service-level analytics remain later milestones. Clients should not upload confidential datasets or credentials until private document storage and retention controls are enabled.


## Ecosystem service coverage and governance

The shared catalogue now includes the following request paths: Data Analytics & Statistical Consulting, Digital Marketing & Growth, Professional & ICT Services, Website Design & Development, Software & Automation Development, Cybersecurity & Authorized Security Review, Data Analysis Classroom Training, and Investor Platform Information Enquiry.

All of these are enquiries and scoped service requests. They do not represent an automatic service purchase, course enrolment, investment offer, or start of technical work. Administrators review the brief, assign an operator, agree scope, quote, and move the request through the tracked workflow.

Cybersecurity is additionally gated at both the browser and API layers: a customer must confirm written authority and provide a short authorization reference. The server records the confirmation timestamp and reference. This is not a substitute for a signed engagement scope and asset list before testing.

The central administrator workspace is `/professional-services-admin.html`. It includes the request queue and a service catalogue governance panel. Enable/disable changes require the `admin:products:manage` capability, optimistic expected-state checks, and a reason of at least 12 characters. Every catalogue change is written to `professional_services_private.service_catalogue_events`.

The central Control Centre also exposes `/admin-integrations.html` to show whether required environment settings are present for Supabase identity, AI, Code Studio runtime, LMS School bridge, website asset storage/scanning and email delivery. It never returns secret values and does not equate configured settings with a successful live health check.

The two schema changes are recorded in:
- `supabase/migrations/20261128190000_complete_service_catalogue_and_cyber_authorization.sql`
- `supabase/migrations/20261128190500_professional_services_catalogue_audit.sql`

Both have been applied to the connected Barkalmo Supabase project and the new service catalogue entries have been queried successfully.

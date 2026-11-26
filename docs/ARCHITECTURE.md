# Barkalmo Ecosystem Architecture

## One user experience

Barkalmo has one public entry point, one account portal and one authenticated shell. Product routes are same-origin paths such as `/e-commerce`, `/community`, `/careers`, `/lms-school` and `/code-studio`. Legacy domains and Pory are migration sources, not customer-facing destinations.

## Database boundaries

There are two intentionally separate database boundaries:

1. **Barkalmo Ecosystem Supabase project** — central authentication/identity, access control and the consolidated persistence for the older non-HR GitHub projects being imported.
2. **Barkalmo HR Supabase project** — remains the dedicated database for HR departments, employees, onboarding, equipment, employee exits and future payroll records. HR data must not be copied into, queried from, or migrated to the ecosystem database.

The central identity service may authorize a verified user to access an HR operation through a narrowly scoped server-side integration. This is an identity/API boundary, not a database merge. HR repositories use only the dedicated HR connection. The ecosystem product adapters use only the ecosystem connection. Never fall back from one database URL to the other.

Each product retains owned schemas, RLS, least-privilege roles, constraints and migrations. Browser code never receives database URLs, service-role keys or server secrets. Product modules may not read another product's tables without an explicit server-side service contract.

Barkalmo Database v1.0 remains a distinct database-engine product, but its user identity and authorized access integrate with the ecosystem. It is not a second Supabase project.

## Careers-to-HR accepted-hire handoff

Careers remains the source of vacancies, candidate applications and accepted offers in the central Ecosystem database. Candidate acceptance creates a minimal handoff record in the central Careers private schema. An authorised HR user selects an active department from the dedicated HR database, routes the handoff, and explicitly receives it into HR. The HR receiver independently verifies that the offer is accepted and that the handoff is pending before creating an onboarding case.

HR approval is a separate, explicit action. Only after HR approval creates the employee record does the bridge advance the Careers application to `hired` and record stage history. A candidate accepting an offer never creates an employee automatically. Handoff IDs and minimal references cross the boundary; employee, department, onboarding task, equipment, document and payroll data remain in the HR database. The HR service uses the central pool only for the narrowly scoped Careers handoff contract; every HR repository uses the dedicated HR pool. Neither pool is a fallback for the other.

The HR routing queue is department-scoped. If no active HR departments exist, routing is blocked until an authorised HR administrator creates one. After mandatory onboarding tasks are completed, an HR-authorised activation request uses the central identity service to invite the existing verified candidate account to the Employee role; the invitation is idempotent and delivered through the existing encrypted Resend invitation outbox. Private CV/document storage remains blocked until dedicated HR Supabase Storage and a malware scanner are configured. The server-side document verifier downloads objects from the private HR bucket, enforces candidate-owned object paths, accepts only PDF/DOCX signatures under 10 MB, and requires a clean malware verdict before the HR repository records a document. Storage service-role credentials and scanner credentials stay in Render environment variables; no public bucket or browser service key is permitted. Upload initiation and download delivery must remain capability-gated and use signed upload/download tokens. The HR document API issues candidate- and onboarding-scoped signed upload tickets at `POST /v1/hr/onboarding/documents/{onboardingId}/upload`; the browser uploads directly to the private HR bucket using the returned `PUT` URL and required headers. The file is not attached to the employee record until the HR document endpoint retrieves it from private storage, verifies the candidate/onboarding path, checks the PDF/DOCX signature and size, and receives a clean scanner verdict. The upload ticket uses the storage provider signed-upload lifetime (two hours). No public object URL is issued. A separate signed-download flow remains required before HR document viewing is enabled.

Careers email updates use a private transactional outbox in the central database. Interview scheduling/changes, assessment assignments and offer events enqueue notices in the same transaction as the business action. A bounded Resend worker sends only to active, verified central identity accounts, escapes all candidate/recruiter text, retries transient failures with backoff and records provider delivery IDs. The worker runs in the existing API process; no additional Render service is required. These are transactional notices, not marketing subscriptions.

## Source and content consolidation

Legacy GitHub repositories and Pory/Airtable content are imported as source and data, then adapted to internal routes and shared authentication. They are not embedded as external pages or exposed as outbound links for the normal user journey. Preserve source assets and datasets; inventory storage and external dependencies before migration.

## Identity and release

Public customer/business registration remains open. Staff and authority roles are invitation-only and attach to existing verified accounts. Authorization comes from server-verified roles and capabilities, never client metadata.

Keep old deployments, the HR database and Pory intact until data parity, route tests, account continuity, backups, security review and rollback are verified. Keep Render on the existing free/starter arrangement unless the user approves otherwise.

## Barkalmo AI Engine

Barkalmo AI is a shared, provider-neutral service for the ecosystem and its products. Applications call it through a server-only client using an application ID/key and a short-lived HMAC-signed account context. Groq and Gemini are supported provider choices/fallbacks from the existing AI-engine configuration; Anthropic is optional and must remain disabled when its account has no available credit; Ollama is optional and remains off until a managed host is provisioned. Provider API keys stay on the AI Engine service and are never exposed to browsers or individual product databases.

Product adapters pass the verified ecosystem account ID, not a client-supplied identity. The engine is an AI capability service, not a database: it must not merge product data stores. Each product must apply its own authorization, consent, data-minimization, rate limits, audit and human-approval rules before sending contextual data. HR data is never sent to AI without an explicit authorized HR workflow, scoped fields, consent/policy review and a dedicated server-side HR adapter; the AI Engine itself has no direct HR database credentials. Barkalmo DB v1.0 remains a separate product and may call the shared engine through its application credentials.

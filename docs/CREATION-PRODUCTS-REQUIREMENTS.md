# Creation Products — Product Requirements

## 1. Building with Barkalmo

### Customer journey
1. User signs in and creates a website project.
2. User selects a responsive template or starts with a blank project.
3. User edits visually or switches to custom code mode.
4. User previews desktop, tablet and mobile layouts.
5. User saves drafts, reviews versions and publishes.
6. User chooses a free Barkalmo subdomain or connects/purchases a custom domain.
7. User manages publishing, domain, DNS, SSL, usage and billing from one dashboard.

### Website editor
- Template categories should include business, portfolio, personal, landing page, organisation and other approved use cases.
- Visual editor should support reusable sections, navigation, text, images, buttons, layout, colour, typography and responsive settings.
- Custom code mode must support HTML, CSS and JavaScript with syntax editing, preview and clear documentation of supported build tooling.
- Preserve a clear distinction between visual content and custom code. Warn before code changes that may override template-managed sections.
- Include draft autosave, version history, preview links, publish/unpublish and rollback.

### Hosting and domain operations
- Allocate free subdomains from a Barkalmo-controlled namespace only after uniqueness and abuse checks.
- Support custom domains purchased through an approved registrar/reseller and domains already owned by customers.
- Domain lifecycle includes availability search, transparent registration/renewal pricing, checkout, ownership verification, DNS configuration, nameserver guidance, TLS certificate issuance/renewal, expiry notices, transfer and cancellation.
- Use a provider adapter; provider credentials remain server-side. Registrar API errors and pending states must be visible to customers.
- Do not register or renew a domain without explicit customer confirmation and successful payment/authorization.
- A domain name is not guaranteed until the registrar confirms registration.

### Safety and reliability
- Isolate every tenant's project files, assets, build outputs, domain mapping and logs.
- Run custom builds in disposable, resource-limited workers with restricted network access. Never expose platform secrets or internal services to customer code.
- Prevent cross-tenant access, malicious uploads, unsafe redirects, XSS, dependency abuse, build exhaustion, DNS rebinding and dangling-domain takeover.
- Add malware scanning, quotas, audit logs, backups and restore/rollback procedures.

## 2. Barkalmo Creative Studio

### CV and resume builder
- Provide editable sections for contact details, profile, skills, education, experience, projects, certifications and references.
- Offer professional templates, live preview, rearrangement, save-as-draft and PDF export.
- Support multiple versions for different roles without overwriting the user's master profile.
- Allow users to edit every generated section and control what is included.

### AI application letters
- Accept a target role, employer, job description and user-approved profile details.
- Generate an editable application/cover letter draft grounded in the supplied information.
- Never invent experience, qualifications, dates, achievements, references or employer facts.
- Show that the result is AI-generated and requires human review. Do not submit applications automatically without a separate explicit user action.

### Image editor
- Start with core editing: crop, resize, rotate, text overlays, simple adjustments and supported export formats.
- Define format and file-size support before release.
- Keep originals and edited versions in private user storage with deletion controls.
- Apply upload validation, malware scanning, processing limits and export quotas.

## 3. Free access and monetization

Both products must offer meaningful free access. Free users can use the website builder, create a free Barkalmo subdomain, create CVs/resumes, draft application letters with AI and edit images, within configurable limits.

Paid plans and/or credit packs can increase quotas and unlock premium templates, higher storage/bandwidth, more published sites, additional AI generations, more image/document exports and advanced features.

The exact quotas, plans, prices and billing periods are intentionally undecided. Store them in server-managed configuration and obtain business approval before publication. The example plan configuration uses null quota values to mean **not configured**, never unlimited.

Custom-domain registration and renewal are separate pass-through/commerce items with their own term, price and renewal price. Show all costs and obtain explicit confirmation before purchase or renewal. Support cancellation and domain transfer subject to registrar rules.

## 4. Shared platform services required

- Identity and tenant ownership.
- Product entitlements, quota metering and usage history.
- Subscription, one-time payment and credit ledger.
- Secure file/object storage and export jobs.
- AI provider adapter, cost controls, rate limits and safety checks.
- Domain registrar/reseller adapter, DNS and certificate lifecycle.
- Email notifications for publishing, domain verification, expiry and billing.
- Audit logs, monitoring, support and abuse response.

## 5. Acceptance criteria

A release is not ready until:
- a user cannot view or modify another user's projects or documents;
- server-side quotas cannot be bypassed by direct API calls;
- a free subdomain cannot be claimed twice or taken over after release;
- custom domains require verified ownership and correct DNS/TLS state;
- custom code cannot access secrets, internal control-plane services or other tenants;
- paid registration/renewal is not triggered without explicit authorization;
- AI-generated documents are editable and do not fabricate user credentials;
- users can export and delete their own files;
- billing, usage, failures and domain lifecycle events are auditable.

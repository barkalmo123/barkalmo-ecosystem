# Ecosystem root experience — initial public shell milestone

## Scope delivered in this increment
The existing Vite ecosystem shell now acts as the shared ecosystem entry and service-discovery foundation. It includes:
- Public home and company/about sections.
- Service discovery with category filtering, search and registry-backed readiness labels.
- Academy discovery and course catalogue browsing sourced from the example course catalogue.
- Distinct product discovery cards, preserving Academy vs LMS School and other product boundaries.
- Hybrid Cyber Services overview.
- Contact entry that routes to the existing public Barkalmo site while native enquiry workflows are pending.
- Account entry explanation that does not pretend unified authentication is connected.
- Responsive mobile navigation and layouts.

## Data and status safeguards
- Service readiness is read from the service registry and must not be interpreted as proof that a complete product journey is live.
- Course entries are read from the planning catalogue. Prices, schedules, enrolment, facilitators and availability must come from approved Academy records.
- No user accounts, payments, bookings, service requests or enquiries are submitted by this public experience yet.
- Pory remains available as a migration source until service-by-service content/workflow parity, account continuity, payments, notifications, SEO/redirects and production acceptance are verified and retirement is explicitly approved.

## Next migration work
1. Inventory and rebuild all remaining Pory content and workflows.
2. Add approved company content, service detail pages, FAQs and support/enquiry workflows.
3. Connect trusted identity and role-aware customer dashboards.
4. Connect Academy enrolment and course delivery without merging LMS School into Academy.
5. Integrate product-specific journeys through verified APIs and feature flags.
6. Complete SEO, redirects, analytics, privacy and accessibility acceptance before transition.

## Preview
See `previews/native-platform-preview.html`. It is a static visual preview using illustrative content, not a live backend.

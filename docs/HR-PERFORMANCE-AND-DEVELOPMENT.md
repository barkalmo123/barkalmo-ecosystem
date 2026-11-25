# Phase 34 — Employee performance and development

## Delivered foundation
- Measurable employee objectives with owner, department, due date, target, weighting and progress.
- Review cycles with a reviewer, period, ratings (1–5), strengths and improvement areas; employees can acknowledge their own submitted review and add comments.
- Probation records with pending, confirm, extend and end-employment recommendations.
- Skills and training development plans with review dates.
- Promotion recommendations with supporting evidence references and a separate authorized review status. They do not alter job title, salary or payroll automatically.
- Trusted department scope is checked in the domain service; manager and HR access must come from server-side authorization and scope adapters.
- Versioned writes and audit events are required for changes.

## Route declarations
See `src/gateway/performance-development-routes.js` for capability-protected route declarations covering objectives, reviews, probation, development plans and promotion recommendations.

## Production gates
The performance repository and HR employee adapter are injected contracts, not a live database. Routes are declarations only and are not mounted. A durable repository must implement atomic expectedVersion checks and filter department scope inside database queries before pagination. Review confidentiality, retention, employee access rights, appeal workflow, objective weighting and rating calibration need HR policy approval. Tests are authored but not executed. No salary or employment status is changed by a performance recommendation.

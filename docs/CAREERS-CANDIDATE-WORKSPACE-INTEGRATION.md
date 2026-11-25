# Phase 62 — Careers candidate workspace integration boundary

## Delivered
- Added `src/careers/candidate-workspace-service.js` as an orchestration layer over the existing candidate profile AI service and recruitment service.
- Candidate workspace reads the candidate-owned profile, an explicitly applicant-scoped application reader, and only published public vacancies.
- Profile edits retain the existing expected-version check in the Careers profile service.
- Application submission and withdrawal delegate to the recruitment service, which enforces vacancy status, duplicate prevention, applicant identity and ownership.
- Candidate matching delegates to the existing explainable matching service. It remains advisory and excludes hobbies from scoring.
- Added unit contract tests and a standalone HTML integration preview.

## Required composition contracts
- `profileService`: existing `createCandidateProfileAiService` instance.
- `recruitmentService`: existing `createRecruitmentService` instance configured with its candidate profile adapter so applications snapshot the authoritative profile.
- `applicationRepository.listApplicationsByApplicant({actor,limit})`: must resolve the verified applicant identity server-side and return only that applicant's candidate-facing application fields. Do not accept a caller-supplied applicant ID.
- Route handlers must authenticate the session, apply CSRF protection for cookie sessions, validate payloads, and map service errors to safe HTTP responses.

## Security and product rules
- Careers remains the source of truth for candidate profiles, CV extraction, vacancies and applications. HR receives only the verified accepted-hire handoff.
- Never use an unscoped application list for a candidate. The orchestration constructor fails if the applicant-scoped reader is absent.
- Do not expose reviewer notes, other candidates, offer salary, or internal HR data to the candidate workspace.
- CV upload still requires explicit consent, private file ownership and malware scan before AI extraction; candidate confirmation is required before updating the profile.
- AI-generated vacancy text requires authorized administrator editing and approval before publication. Vacancy publication still requires an approved workforce requisition.
- Match percentages are evidence indicators, not hiring decisions. Mandatory job criteria and human review remain necessary; hobbies are not part of the score.

## Not yet live
No production repository adapter, API route mount, identity/session middleware, CSRF layer, private document storage adapter, malware scanner, AI provider, notification delivery or database migration is configured by this phase. The preview is not for real candidate records. Tests were authored but not executed in this environment.

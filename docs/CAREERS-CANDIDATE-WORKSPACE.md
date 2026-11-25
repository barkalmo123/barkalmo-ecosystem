# Phase 61 — Careers candidate self-service workspace

## Delivered
- Added `src/careers/candidate-workspace-model.js` for candidate profile completeness, required-section readiness, safe candidate-facing application/match projections and patch validation.
- Added `candidate-workspace.html`, a responsive candidate workspace with living-profile editing, profile readiness, CV workflow, vacancy match explanations, application status and privacy notes.
- Added `previews/candidate-workspace-preview.html` as a standalone preview.
- Added `test/candidate-workspace-model.test.js` for readiness, optional hobbies, safe projections and patch validation.

## Candidate experience
- One candidate-owned profile covers personal details, education, professional summary, experience, skills, certifications, languages, portfolio/achievements and optional hobbies.
- Candidates can keep their profile current and reuse it across applications.
- CV extraction is designed to require consent, private file ownership, malware scan, backend AI extraction and candidate confirmation before profile merge.
- Vacancy matching is explainable, based on job-related evidence, and not a hiring decision. Hobbies are excluded from eligibility scoring.
- Applications use a profile snapshot at submission; later edits do not silently rewrite submitted applications.

## Reuse and boundaries
- Reuses `src/careers/candidate-profile-ai.js` and `src/careers/recruitment-service.js` as the authoritative Careers service boundaries.
- Careers owns candidate records and application data. HR receives only the verified accepted-hire handoff; no candidate data is copied into HR prematurely.
- The new page does not create a second candidate repository or duplicate AI parser.

## Explicit limitations
- The page currently uses sample records and in-memory browser state only. It does not connect to an authenticated session, candidate repository, CV upload service, AI provider, vacancy matching API or application API.
- The backend service requires injected repository, private-document, AI, identity, authorization and audit adapters. Those production adapters and API route mounts are not confirmed by this phase.
- Supported CV formats depend on the configured secure document/parser adapter; no format support is claimed by this page.
- Tests are authored but not executed. No build, deployment, migration, live candidate update, CV upload, application or hiring decision was performed.

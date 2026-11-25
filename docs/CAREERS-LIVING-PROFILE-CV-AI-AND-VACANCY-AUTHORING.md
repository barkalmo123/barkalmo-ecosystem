# Careers — Living Candidate Profiles, CV Intelligence and Vacancy Authoring

## Candidate profile
Candidates have a persistent profile they can edit at any time: personal details, education, professional summary, work experience, skills, certifications, languages, portfolio and optional hobbies/interests. Profile updates use optimistic versions so concurrent edits cannot silently overwrite one another. Candidates can reuse their profile across vacancies and see when it was last updated.

A CV upload is optional supporting evidence, not the application itself. The private document service must accept supported formats, virus-scan the upload and expose an owner-checked file reference. The backend extraction adapter can normalize PDF, DOC/DOCX and other formats supported by the configured document pipeline. The AI adapter returns structured suggestions, source confidence and section-level extraction; the candidate reviews and confirms what should be merged. The raw CV and extracted personal information must never be exposed to other candidates or public vacancy pages.

## AI eligibility matching
Each vacancy stores job-related criteria by category (education, experience, skills, professional requirements, certifications and languages) with configurable weights. The service produces an indicative 0–100 evidence match, matched evidence, gaps, missing mandatory criteria and a confidence indicator. Hobbies, age, sex, race, religion, disability, family status, photographs, names and other protected or irrelevant personal traits must not be used in ranking. Hobbies may appear on a candidate's own profile but are excluded from scoring. No automated rejection or hiring decision is made; recruiters verify evidence and can correct parsing errors.

The current matching logic is a transparent baseline text-evidence matcher. Production needs a validated skills/qualification taxonomy, synonym mapping, credential verification, role-specific scoring calibration, bias testing, human review and an appeal/correction process. Percentage is a guide, not a probability of job performance or a guarantee of eligibility.

## Admin vacancy workflow
An authorized administrator starts from an approved workforce position/requisition and asks Barkalmo AI to prepare a draft with role specifications, description, responsibilities, qualifications, experience, skills and how to apply. The draft is editable and remains unpublished until a human administrator reviews, completes and explicitly approves it. Existing Careers publication still requires the approved requisition gate and closing date.

## Integration and privacy boundaries
Candidate records remain in the Careers data store, separate from HR employee records. Only an accepted offer proceeds to the HR onboarding handoff. CV bytes belong in private object storage, never database rows or public URLs. Enforce candidate ownership, encryption, malware scanning, retention/deletion schedules, access audit, consent and Kenya Data Protection Act review. The AI provider must have an approved data-processing arrangement and must not train on candidate CVs without a separate lawful basis and explicit consent.

## Adapter contracts and limitations
This milestone adds service contracts and route declarations. It does not include a real CV parser, AI model/provider, private object storage, durable database adapter, gateway mounting, actual vacancy admin UI, production scoring calibration or executed tests. Supported CV formats depend on the deployed document extraction pipeline; the interface is format-neutral, not a claim that every format is currently supported.

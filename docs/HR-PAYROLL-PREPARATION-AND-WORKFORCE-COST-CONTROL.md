# HR Payroll — Company-Configured Rules and Workforce Cost Control

## Payroll policy boundary

Barkalmo payroll is an internal company-controlled workflow. It does not call, import, or depend on a Kenya Government payroll, KRA payroll engine, NSSF/SHA/Housing Levy calculator, or any other government payroll provider. No statutory rates, thresholds, reliefs or deductions are hard-coded.

Super Admin defines the company’s own effective-dated rules, including:
- Base compensation and effective dates per employee.
- Earnings and allowances as fixed amounts or percentages.
- Company-defined deductions and tax rules, including progressive brackets.
- Employer-side costs and benefits.
- Currency, effective period, rule labels, and policy notes.

The company remains responsible for deciding which rules it adopts. A rule change is versioned, audited, and requires a different authorized reviewer from its creator before it becomes active. Only one active ruleset may cover a given currency and pay period.

## Delivered code foundation

- `src/hr/company-payroll-rules.js` provides the company-owned, effective-dated rules service and calculation engine.
- Rule types supported: fixed minor-unit amount, percentage of gross, and progressive brackets.
- The engine calculates earning lines, company deductions, company tax lines, employer cost lines, gross, deductions, net and calculation version.
- Payroll preparation now calls this company rules engine. It no longer requires an employee tax profile tied to statutory assumptions.
- Rulesets and payroll/payslip records are stored in the existing dedicated HR database `hr_private.domain_records`; this does not create a new database or domain-record table. The separate capability-catalog migration committed for new rules and document permissions is still pending explicit production approval.
- The authenticated HR domain API exposes Super Admin ruleset listing, draft creation, independent review and effective-ruleset lookup.
- Payroll draft creation still requires active employment, effective compensation, approved attendance and approved leave reconciliation.
- Draft review, submission for finance approval, department scoping and audit remain separate gates.
- No payment is initiated by payroll preparation. Disbursement remains a separate finance/provider approval workflow.

## Ruleset API

- `GET /v1/hr/domain/payroll/rulesets?status=active|draft|returned|all`
- `POST /v1/hr/domain/payroll/rulesets` — create a draft ruleset with an audit reason.
- `POST /v1/hr/domain/payroll/rulesets/:rulesetId/review` — independently approve or return a draft with an expected version and reason.
- `PATCH /v1/hr/domain/payroll/rulesets/:rulesetId/close` — close an active ruleset period before creating its successor.
- `GET /v1/hr/domain/payroll/rulesets/effective?period=YYYY-MM&currency=KES` — inspect the single active ruleset for a period/currency.

Required capabilities:
- `hr:payroll:rules:manage` to list and create rulesets.
- `hr:payroll:rules:approve` to approve or return rulesets.

The central access-control system must grant these capabilities only to the intended Super Admin/payroll policy authorities. Do not assume that a UI role selector grants access.

## Payroll workflow

1. Super Admin creates the company ruleset and defines effective dates, earnings, deductions, tax rules and employer costs.
2. A separate authorized reviewer checks and approves the ruleset.
3. HR/payroll operator records effective compensation and confirms approved attendance and leave inputs.
4. Payroll preparation calculates each employee using the one active company ruleset for the period and currency.
5. An authorized reviewer other than the preparer approves or returns the versioned payroll draft.
6. HR may publish immutable payslip snapshots from an approved draft. Publication is audited and employee-scoped; it does not mean the payroll has been finance-approved or paid.
7. Approved payroll is submitted to finance approval. The finance/provider workflow performs any eventual payment only after its separate approval and provider verification.
8. Provider-confirmed evidence is reconciled separately. The payslip snapshot remains an immutable record of the approved payroll calculation, not proof of settlement.

## Calculation controls

- All amounts are integer minor units; percentage rates are basis points.
- Progressive brackets must be ascending and end in one unlimited final bracket.
- Rule codes must be unique within a ruleset.
- Deductions cannot exceed gross pay.
- Employer costs are reported separately and are not deducted from employee net pay.
- Ruleset versions are recorded on each payroll entry for reproducibility.
- A missing or ambiguous active ruleset blocks payroll preparation.
- A ruleset creator cannot approve their own ruleset.
- Overlapping active effective periods for the same currency are rejected.

## HR database compatibility migration

A read-only inspection of the separate Barkalmo HR project found that `hr_private.domain_records.domain_key` did not yet allow `company_payroll_ruleset`, although the company payroll rules repository writes that record type. The same check also omitted `employee_payment_destination`, `employee_private_document`, `workplace_request`, and `team_work_item`, which are used by existing HR repositories. The additive HR-only migration `supabase/hr-migrations/20261203120000_extend_hr_domain_record_types.sql` preserves all existing allowed keys and adds these two types. It is committed but **not applied**. It must be reviewed and explicitly authorized before running against the separate Barkalmo HR project; it must never be applied to the central Ecosystem identity/access database.

## Private employee documents

HR documents remain in the separate HR Supabase project and private `hr-private-documents` bucket. They must not be copied into the central Ecosystem database or made publicly readable. The API issues short-lived upload/download tickets, checks owner/case paths, enforces PDF/DOCX type and size limits, validates file signatures, and requires a clean malware scan before download tickets are issued.

The private document adapter is fail-closed. Storage service-role credentials and scanner credentials must be configured on the HR API service before upload/download becomes available. No credential is committed to GitHub or copied into this chat.

## Still outstanding before production payroll

- Verify the dedicated HR database has the expected `hr_private.domain_records` schema and the private bucket migration applied. This read-only check could not be completed with the connected database account; no migration was applied.
- Grant the new rules capabilities to the intended Super Admin accounts through the central permissions workspace.
- Run the Node test suite and deploy the new code; verify the ruleset endpoints with authenticated Super Admin sessions.
- Render configuration checks have previously reported the dedicated HR storage credential and malware scanner as configured. Complete authenticated upload, scan, quarantine, access-denial and signed-download tests against the live dedicated HR database and bucket before production use.
- Complete authenticated upload, scan, quarantine, access-denial and signed-download tests for employee records and onboarding documents.
- Complete end-to-end payroll preparation, review, finance approval and provider-sandbox reconciliation before operational use.

No real payroll was calculated, approved or paid by this implementation work.

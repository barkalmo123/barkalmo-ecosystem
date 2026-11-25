# Phase 43 — Attendance, Leave and Shift Management

## Scope
Adds employee clock-in/clock-out, personal attendance history, department-scoped attendance reporting, shift creation and assignment, leave-balance reads and adjustments, and scoped leave review.

## Security
- Every operation requires a verified account actor and server-side capability check.
- Employee identity for self-service is resolved from the session; browser-supplied employee IDs cannot redirect personal records.
- Manager reports, shift assignment and leave review use trusted department scope.
- Salary and other compensation data are not part of attendance responses.
- Clock-in/out events are audited. Production endpoints must apply rate limits and device/source validation.

## Repository contracts
Inject employee, attendance, shift, leave, leave-balance, authorization, audit and scope adapters. Attendance repository must provide atomic open-session uniqueness and compare-and-set close. Shift assignment must enforce active shift/department matching and effective-date overlap rules. Leave balance updates must use expectedVersion and immutable adjustment history.

## Important production rules still required
1. Persist attendance timestamps in UTC and render in the configured company/employee timezone (Kenya default must be explicit, not inferred from browser).
2. Add approved correction workflow with reason, evidence, actor and immutable before/after audit.
3. Prevent duplicate clock-ins with a database unique/partial index or transactional lock.
4. Handle overnight shifts, breaks, public holidays, weekends, grace periods, lateness, overtime approval and DST-safe timezone logic.
5. Reconcile attendance against approved leave and published shifts; never auto-deduct leave or approve overtime without policy.
6. Leave balances need policy-year accrual, carry-forward, expiry, pro-rating, leave categories and statutory/company policy review.
7. Keep attendance device location optional and minimize personal location retention; disclose collection and obtain appropriate consent.
8. Route declarations are not mounted. Database adapters, migration, device/kiosk integrations, notifications and payroll connector are not implemented.
9. Kenyan employment, working-time and leave rules must be reviewed against current law and company policy before production use.

## Payroll boundary
Attendance may provide approved hours and overtime evidence to payroll as a separate reviewed input. It must not calculate salary or initiate payment. Payroll remains the authoritative compensation and payment domain.

## Verification
Tests are authored but not executed. HTML preview is a static interaction concept with sample data, not a connected HR portal.

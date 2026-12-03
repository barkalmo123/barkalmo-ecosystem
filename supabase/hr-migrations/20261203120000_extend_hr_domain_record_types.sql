-- Barkalmo HR database only.
-- Extends the existing HR domain-record discriminator for record types already
-- used by payroll, payment-destination, private-document, workplace-request,
-- and team-work-item repositories.
-- Apply ONLY to the separate Barkalmo HR Supabase project after explicit approval.
-- Do not apply to the central Ecosystem identity/access database.

alter table hr_private.domain_records
  drop constraint if exists domain_records_domain_key_check;

alter table hr_private.domain_records
  add constraint domain_records_domain_key_check
  check (domain_key = any (array[
    'workforce_position',
    'workforce_budget',
    'workforce_requisition',
    'attendance',
    'shift',
    'shift_assignment',
    'leave_request',
    'leave_balance',
    'asset',
    'asset_assignment',
    'asset_incident',
    'performance_objective',
    'performance_review',
    'probation',
    'development_plan',
    'promotion_recommendation',
    'payroll_compensation',
    'payroll_attendance_approval',
    'payroll_leave_impact',
    'payroll_draft',
    'payroll_payment_status',
    'payroll_payslip',
    'employee_lifecycle_event',
    'employee_onboarding_checklist',
    'payroll_tax_profile',
    'company_payroll_ruleset',
    'employee_payment_destination',
    'workplace_request',
    'team_work_item',
    'employee_private_document'
  ]::text[]));

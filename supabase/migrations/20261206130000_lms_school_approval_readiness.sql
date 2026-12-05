-- School activation readiness: explicit agreement review and auditable final approval.
alter table lms_school_private.schools
  add column if not exists management_agreement_reviewed_by text,
  add column if not exists management_agreement_reviewed_at timestamptz;

create index if not exists lms_school_agreement_review_idx
  on lms_school_private.schools(status,management_agreement_reviewed_at);

comment on column lms_school_private.schools.management_agreement_reviewed_by is
  'Central Barkalmo Super Admin account that verified the signed agreement reference.';
comment on column lms_school_private.schools.management_agreement_reviewed_at is
  'Timestamp of the explicit Super Admin agreement review; separate from final school activation.';

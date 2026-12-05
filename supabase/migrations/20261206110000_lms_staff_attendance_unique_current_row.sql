-- One current attendance row per staff member per date; legacy imports keep their own source IDs.
create unique index if not exists school_staff_attendance_school_staff_date_uq
  on lms_school_private.school_staff_attendance(school_id,staff_id,attendance_date)
  where legacy_source_id is null and staff_id is not null;

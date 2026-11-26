alter table academy_private.enrollments drop constraint if exists enrollments_status_check;
alter table academy_private.enrollments add constraint enrollments_status_check
 check (status in ('awaiting_quote','awaiting_payment','active','completed','cancelled','refunded'));
-- Accept enrolment requests, but do not grant learning access until a payment/entitlement is verified.
update academy_private.courses set enrollment_open=true where published=true;
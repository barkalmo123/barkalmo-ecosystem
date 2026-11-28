alter table careers_private.notification_outbox
 drop constraint if exists notification_outbox_event_type_check;
alter table careers_private.notification_outbox
 add constraint notification_outbox_event_type_check
 check(event_type in ('interview_scheduled','interview_rescheduled','interview_cancelled','assessment_assigned','offer_issued','offer_accepted','offer_declined','application_submitted','application_stage_changed'));

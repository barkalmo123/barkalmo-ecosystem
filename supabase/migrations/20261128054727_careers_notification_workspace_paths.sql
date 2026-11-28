alter table careers_private.notification_outbox
 add column if not exists workspace_path text not null default '/candidate-workspace.html';
alter table careers_private.notification_outbox
 drop constraint if exists notification_outbox_workspace_path_check;
alter table careers_private.notification_outbox
 add constraint notification_outbox_workspace_path_check
 check(workspace_path in ('/candidate-workspace.html','/careers/recruiter/'));

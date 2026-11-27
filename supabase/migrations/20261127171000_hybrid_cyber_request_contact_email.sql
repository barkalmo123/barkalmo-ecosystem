alter table cyber_private.service_requests add column if not exists contact_email text;
do $ begin if not exists(select 1 from pg_constraint where conname='cyber_request_contact_email_check') then alter table cyber_private.service_requests add constraint cyber_request_contact_email_check check(contact_email is null or length(contact_email)<=254) not valid; end if; end $;
alter table cyber_private.service_requests validate constraint cyber_request_contact_email_check;

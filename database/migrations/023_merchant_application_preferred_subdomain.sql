alter table commerce.merchant_applications add column if not exists preferred_subdomain text;
alter table commerce.merchant_applications add constraint merchant_application_preferred_subdomain_check
 check (preferred_subdomain is null or preferred_subdomain ~ '^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$') not valid;
alter table commerce.merchant_applications validate constraint merchant_application_preferred_subdomain_check;
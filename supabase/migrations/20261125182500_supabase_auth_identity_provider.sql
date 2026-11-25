alter table identity_private.external_identities drop constraint if exists external_identities_provider_check;
alter table identity_private.external_identities add constraint external_identities_provider_check
 check (provider in ('supabase-auth','google','facebook','microsoft','github','apple'));

do $$
declare c record;
begin
 for c in select conname from pg_constraint where conrelid='commerce.payment_module_settings'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%automatic_release_enabled%'
 loop execute format('alter table commerce.payment_module_settings drop constraint %I',c.conname); end loop;
end $$;
alter table commerce.payment_module_settings add constraint payment_module_settings_payout_release_check
 check (not automatic_release_enabled or (module_id='automatic_payouts' and provider_status='verified'));
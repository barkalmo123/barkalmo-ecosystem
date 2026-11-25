-- Explicit client-deny policies. Backend service_role remains the only application reader/writer.
create policy audit_events_deny_client_access on audit_private.audit_events for all to anon, authenticated using (false) with check (false);
create policy audit_producers_deny_client_access on audit_private.producer_registry for all to anon, authenticated using (false) with check (false);
create policy audit_chain_deny_client_access on audit_private.audit_chain_heads for all to anon, authenticated using (false) with check (false);
revoke execute on function audit_private.chain_audit_event() from public, anon, authenticated;
revoke execute on function audit_private.reject_audit_mutation() from public, anon, authenticated;

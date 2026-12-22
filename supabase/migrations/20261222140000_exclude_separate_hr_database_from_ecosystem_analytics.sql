alter function analytics_private.read_module_analytics(text[],timestamptz,timestamptz,text[])
 rename to read_module_analytics_internal_20261222;

revoke all on function analytics_private.read_module_analytics_internal_20261222(text[],timestamptz,timestamptz,text[])
 from public,anon,authenticated,barkalmo_backend;

create function analytics_private.read_module_analytics(
 p_module_ids text[], p_from timestamptz default null, p_to timestamptz default null,
 p_department_ids text[] default null
) returns table(module_id text,source_id text,metric_key text,observed_at timestamptz,value numeric,currency text,department_id text)
language sql stable security definer set search_path=pg_catalog
as $fn$
 select * from analytics_private.read_module_analytics_internal_20261222(
  array_remove(p_module_ids,'hr'),p_from,p_to,p_department_ids
 ) aggregated
 where aggregated.module_id <> 'hr'
$fn$;

revoke all on function analytics_private.read_module_analytics(text[],timestamptz,timestamptz,text[])
 from public,anon,authenticated;
grant execute on function analytics_private.read_module_analytics(text[],timestamptz,timestamptz,text[])
 to barkalmo_backend;

import {normalizeAnalyticsFact} from "./analytics-contract.js";
const DAY="date_trunc('day', %s)";
const factRows=(rows,{moduleId,sourceId,metricKey,aggregation="sum",quality="verified"})=>rows.map(row=>({
 moduleId,sourceId,metricKey:row.metric_key||metricKey,value:Number(row.value),currency:row.currency||null,
 observedAt:new Date(row.observed_at).toISOString(),quality,aggregation,
 dimensions:row.dimension_key&&row.dimension_value?{[row.dimension_key]:row.dimension_value}:{}
})).filter(row=>Number.isFinite(row.value)&&Number.isFinite(Date.parse(row.observedAt)));
const ALL_MODULES=Object.freeze(["business-commerce","academy","barkalmo-ai","code-studio","cinema-studio","community","barkalmo-connect","careers","investor-platform","lms-school","professional-services","hybrid-cyber","ride","website-builder","finance","hr"]);
const definitions=Object.freeze({
 "business-commerce":[
  {sourceId:"commerce-orders",metricKey:"orders.count",timeColumn:"created_at",sql:"select date_trunc('day',created_at,'UTC') observed_at,count(*)::numeric value,null::text currency from commerce.orders group by 1"},
  {sourceId:"commerce-orders",metricKey:"sales.total_minor",timeColumn:"created_at",sql:"select date_trunc('day',created_at,'UTC') observed_at,sum(total_minor)::numeric value,currency from commerce.orders where payment_status='paid' group by 1,currency"}
 ],
 academy:[
  {sourceId:"academy-enrollments",metricKey:"enrollments.count",timeColumn:"enrolled_at",sql:"select date_trunc('day',enrolled_at) observed_at,count(*)::numeric value,null::text currency from academy_private.enrollments group by 1"},
  {sourceId:"academy-billing",metricKey:"payments.paid_amount",timeColumn:"paid_at",sql:"select date_trunc('day',paid_at) observed_at,sum(amount)::numeric value,currency from academy_private.billing_payments where status='paid' and paid_at is not null group by 1,currency"}
 ],
 "barkalmo-ai":[
  {sourceId:"ai-usage",metricKey:"usage.committed_units",timeColumn:"occurred_at",sql:"select date_trunc('day',occurred_at) observed_at,sum(units)::numeric value,null::text currency from ai_billing_private.usage_events where product_id='barkalmo-ai' and event_type='usage_committed' group by 1"},
  {sourceId:"ai-usage",metricKey:"usage.adjusted_units",timeColumn:"occurred_at",sql:"select date_trunc('day',occurred_at) observed_at,sum(units)::numeric value,null::text currency from ai_billing_private.usage_events where product_id='barkalmo-ai' and event_type='usage_adjusted' group by 1"}
 ],
 careers:[
  {sourceId:"careers-applications",metricKey:"applications.submitted",timeColumn:"submitted_at",sql:"select date_trunc('day',submitted_at) observed_at,count(*)::numeric value,null::text currency from careers_private.applications where submitted_at is not null group by 1"}
 ],
 "professional-services":[
  {sourceId:"professional-service-requests",metricKey:"requests.created",timeColumn:"created_at",sql:"select date_trunc('day',created_at,'UTC') observed_at,count(*)::numeric value,null::text currency from professional_services_private.service_requests group by 1"}
 ],
 "hybrid-cyber":[
  {sourceId:"cyber-requests",metricKey:"requests.created",timeColumn:"created_at",sql:"select date_trunc('day',created_at,'UTC') observed_at,count(*)::numeric value,null::text currency from cyber_private.service_requests group by 1"},
  {sourceId:"cyber-payments",metricKey:"payments.paid_amount",timeColumn:"paid_at",sql:"select date_trunc('day',paid_at) observed_at,sum(amount)::numeric value,currency from cyber_private.service_payments where status='paid' and paid_at is not null group by 1,currency"}
 ],
 ride:[
  {sourceId:"ride-requests",metricKey:"rides.requested",timeColumn:"requested_at",sql:"select date_trunc('day',requested_at) observed_at,count(*)::numeric value,null::text currency from ride_private.ride_requests group by 1"},
  {sourceId:"ride-completions",metricKey:"rides.completed_amount",timeColumn:"completed_at",sql:"select date_trunc('day',completed_at) observed_at,sum(fare_amount)::numeric value,currency from ride_private.ride_requests where status='completed' and completed_at is not null group by 1,currency"}
 ],
 "investor-platform":[
  {sourceId:"investor-contributions",metricKey:"contributions.verified_minor",timeColumn:"verified_at",sql:"select date_trunc('day',verified_at) observed_at,sum(principal_minor)::numeric value,currency from investor_platform_private.investor_investments where verification_status='verified' and verified_at is not null group by 1,currency"},
  {sourceId:"investor-loans",metricKey:"loans.originated_minor",timeColumn:"opened_at",sql:"select date_trunc('day',opened_at) observed_at,sum(original_principal_minor)::numeric value,currency from investor_platform_private.investor_loans where opened_at is not null group by 1,currency"},
  {sourceId:"investor-earnings",metricKey:"earnings.distributable_minor",timeColumn:"posted_at",sql:"select date_trunc('day',posted_at) observed_at,sum(distributable_minor)::numeric value,currency from investor_platform_private.investor_earnings_batches where status='posted' and posted_at is not null group by 1,currency"}
 ],
 "finance":[
  {sourceId:"company-ledger",metricKey:"finance.cashflow_minor",timeColumn:"occurred_at",departmentColumn:"department_id",sql:"select date_trunc('day',occurred_at) observed_at,sum(amount_minor)::numeric value,currency,department_id as dimension_value,'department_id'::text dimension_key,case when entry_type='income' then 'finance.income_minor' else 'finance.outflow_minor' end as metric_key from finance.company_entries where status='paid' and entry_type in ('income','expense','supplier_invoice','expense_claim') group by 1,currency,department_id,entry_type"}
 ],
 hr:[
  {sourceId:"hr-employees",metricKey:"employees.created",timeColumn:"created_at",departmentColumn:"department_id::text",sql:"select date_trunc('day',created_at,'UTC') observed_at,count(*)::numeric value,null::text currency,department_id::text dimension_value,'department_id'::text dimension_key from hr_private.employees group by 1,department_id"}
 ],
 "lms-school":[
  {sourceId:"lms-schools",metricKey:"schools.created",timeColumn:"created_at",sql:"select date_trunc('day',created_at,'UTC') observed_at,count(*)::numeric value,null::text currency from lms_school_private.schools group by 1"},
  {sourceId:"lms-schools",metricKey:"schools.activated",timeColumn:"activated_at",sql:"select date_trunc('day',activated_at) observed_at,count(*)::numeric value,null::text currency from lms_school_private.schools where status='active' and activated_at is not null group by 1"}
 ],
 "website-builder":[
  {sourceId:"website-projects",metricKey:"projects.created",timeColumn:"created_at",sql:"select date_trunc('day',created_at,'UTC') observed_at,count(*)::numeric value,null::text currency from builder.website_projects group by 1"}
 ],
 "code-studio":[
  {sourceId:"code-studio-projects",metricKey:"projects.created",timeColumn:"created_at",sql:"select date_trunc('day',created_at,'UTC') observed_at,count(*)::numeric value,null::text currency from public.studio_projects group by 1"},
  {sourceId:"code-studio-projects",metricKey:"projects.last_updated",timeColumn:"updated_at",sql:"select date_trunc('day',updated_at) observed_at,count(*)::numeric value,null::text currency from public.studio_projects group by 1"}
 ],
 community:[
  {sourceId:"community-members",metricKey:"members.registered",timeColumn:"to_timestamp(created_at / 1000.0)",sql:"select date_trunc('day',to_timestamp(created_at / 1000.0),'UTC') observed_at,count(*)::numeric value,null::text currency from community.users group by 1"},
  {sourceId:"community-messages",metricKey:"messages.group_created",timeColumn:"to_timestamp(ts / 1000.0)",sql:"select date_trunc('day',to_timestamp(ts / 1000.0),'UTC') observed_at,count(*)::numeric value,null::text currency from community.messages group by 1"},
  {sourceId:"community-direct-messages",metricKey:"messages.direct_created",timeColumn:"to_timestamp(ts / 1000.0)",sql:"select date_trunc('day',to_timestamp(ts / 1000.0),'UTC') observed_at,count(*)::numeric value,null::text currency from community.dm_messages group by 1"},
  {sourceId:"community-announcements",metricKey:"announcements.created",timeColumn:"to_timestamp(ts / 1000.0)",sql:"select date_trunc('day',to_timestamp(ts / 1000.0),'UTC') observed_at,count(*)::numeric value,null::text currency from community.announcements group by 1"},
  {sourceId:"community-files",metricKey:"files.uploaded",timeColumn:"to_timestamp(ts / 1000.0)",sql:"select date_trunc('day',to_timestamp(ts / 1000.0),'UTC') observed_at,count(*)::numeric value,null::text currency from community.files where ts is not null group by 1"},
  {sourceId:"community-logins",metricKey:"sessions.login_successful",timeColumn:"to_timestamp(ts / 1000.0)",sql:"select date_trunc('day',to_timestamp(ts / 1000.0),'UTC') observed_at,count(*)::numeric value,null::text currency from community.login_events where success=true group by 1"},
  {sourceId:"community-logins",metricKey:"members.active_daily",timeColumn:"to_timestamp(ts / 1000.0)",sql:"select date_trunc('day',to_timestamp(ts / 1000.0),'UTC') observed_at,count(distinct user_id)::numeric value,null::text currency from community.login_events where success=true and user_id is not null group by 1"}
 ],
 "cinema-studio":[
  {sourceId:"cinema-jobs",metricKey:"generation.jobs",timeColumn:"created_at",sql:"select date_trunc('day',created_at,'UTC') observed_at,count(*)::numeric value,null::text currency from public.cinema_generation_jobs group by 1"}
 ]
});
export function createPostgresAnalyticsFactLoader({pool,externalLoaders={}}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL query pool is required.");
 return async function loadAnalyticsFacts({moduleIds=null,from=null,to=null,departmentIds=null}={}){
  const requested=moduleIds===null?ALL_MODULES:moduleIds;
  if(!Array.isArray(requested))throw Object.assign(new Error("Module scope must be an array."),{code:"INVALID_MODULE_SCOPE"});
  const facts=[],coverage=[];
  for(const moduleId of requested){
   const externalLoader=externalLoaders?.[moduleId];
   if(typeof externalLoader==="function"){
    try{
     const remote=await externalLoader({from,to});
     if(!remote||!Array.isArray(remote.facts))throw new Error("External analytics source returned an invalid payload.");
     const normalized=remote.facts.map(fact=>normalizeAnalyticsFact({...fact,moduleId,sourceId:"connect-operational",currency:null,quality:"verified",aggregation:"sum",dimensions:{}}));
     facts.push(...normalized);
     coverage.push(remote.coverage??{moduleId,status:normalized.length?"available":"available_no_observations",sourceCount:1,observationCount:normalized.length});
    }catch{
     coverage.push({moduleId,status:"unavailable",reason:"SOURCE_QUERY_FAILED",sourceCount:1,observationCount:0});
    }
    continue;
   }
   const sources=definitions[moduleId];
   if(!sources){coverage.push({moduleId,status:"unavailable",reason:"SOURCE_ADAPTER_NOT_CONFIGURED",sourceCount:0,observationCount:0});continue;}
   let observations=0;
   try{
    for(const source of sources){
     const groupAt=source.sql.toLowerCase().indexOf(" group by ");if(groupAt<0)throw new Error("Analytics source query is missing a grouping clause.");
     const separator=source.sql.toLowerCase().includes(" where ")?" and ":" where ";
     let datePredicate=separator+source.timeColumn+" >= coalesce($1::timestamptz, '-infinity'::timestamptz) and "+source.timeColumn+" <= coalesce($2::timestamptz, 'infinity'::timestamptz)";
     const upperTo=typeof to==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(to)?new Date(to+"T23:59:59.999Z").toISOString():to;
     const params=[from,upperTo];
     if(source.departmentColumn&&Array.isArray(departmentIds)&&!departmentIds.includes("*")){datePredicate+=" and "+source.departmentColumn+" = any($3::text[])";params.push(departmentIds);}
     const sql=source.sql.slice(0,groupAt)+datePredicate+source.sql.slice(groupAt);
     const result=await pool.query(sql,params);
     const rows=factRows(result.rows||[],{moduleId,sourceId:source.sourceId,metricKey:source.metricKey,aggregation:source.aggregation??"sum"});
     facts.push(...rows);observations+=rows.length;
    }
    coverage.push({moduleId,status:observations?"available":"available_no_observations",sourceCount:sources.length,observationCount:observations});
   }catch{
    coverage.push({moduleId,status:"unavailable",reason:"SOURCE_QUERY_FAILED",sourceCount:sources.length,observationCount:0});
   }
  }
  Object.defineProperty(facts,"coverage",{value:Object.freeze(coverage),enumerable:false});
  return facts;
 };
}
export const POSTGRES_ANALYTICS_SOURCE_MODULES=Object.freeze(Object.keys(definitions));

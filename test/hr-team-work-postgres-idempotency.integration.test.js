import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Pool} from "pg";
import {createPostgresHrDomainRepositories} from "../src/hr/postgres-domain-repositories.js";

const databaseUrl=process.env.HR_POSTGRES_TEST_URL;

test("HR task updates commit once under duplicate, retry and conflicting requests",{skip:!databaseUrl},async()=>{
 const adminPool=new Pool({connectionString:databaseUrl,max:8});
 let appPool;
 const actorId="10000000-0000-4000-8000-000000000001";
 const otherActorId="10000000-0000-4000-8000-000000000002";
 const workItemId="20000000-0000-4000-8000-000000000001";
 const operationId="30000000-0000-4000-8000-000000000001";
 const secondOperationId="30000000-0000-4000-8000-000000000002";
 try{
  await adminPool.query("drop schema if exists hr_private cascade");
  await adminPool.query("do $role$ begin if not exists(select 1 from pg_roles where rolname='barkalmo_hr_app') then create role barkalmo_hr_app login password 'hr-test-only'; else alter role barkalmo_hr_app login password 'hr-test-only'; end if; end $role$");
  await adminPool.query("create schema hr_private");
  await adminPool.query(`create table hr_private.domain_records(
   domain_key text not null,record_id uuid not null,employee_id uuid,department_id uuid,
   period_key text,status text,version integer not null,payload jsonb not null,
   created_by uuid,updated_by uuid,created_at timestamptz not null default now(),
   updated_at timestamptz,primary key(domain_key,record_id))`);
  await adminPool.query(`create table hr_private.audit_events(
   id bigserial primary key,actor_id uuid not null,action text not null,target_id text not null,
   reason text not null,occurred_at timestamptz not null)`);
  await adminPool.query("alter table hr_private.domain_records enable row level security");
  await adminPool.query("create policy hr_app_domain_records_all on hr_private.domain_records for all to barkalmo_hr_app using(true) with check(true)");
  await adminPool.query("alter table hr_private.audit_events enable row level security");
  await adminPool.query("create policy hr_app_audit_events_insert on hr_private.audit_events for insert to barkalmo_hr_app with check(true)");
  await adminPool.query("grant select,update on hr_private.domain_records to barkalmo_hr_app");
  const migration=await readFile(new URL("../database/hr/migrations/20261220190000_hr_team_work_update_idempotency.sql",import.meta.url),"utf8");
  assert.equal(migration.includes("\\n"),false,"migration must contain real line breaks, not escaped newline text");
  await adminPool.query(migration);
  const grants=await adminPool.query(`select
   has_schema_privilege('barkalmo_hr_app','hr_private','USAGE') as schema_usage,
   has_table_privilege('barkalmo_hr_app','hr_private.team_work_update_operations','SELECT,INSERT') as operation_access,
   has_table_privilege('barkalmo_hr_app','hr_private.audit_events','INSERT') as audit_access,
   (select relrowsecurity from pg_class where oid='hr_private.team_work_update_operations'::regclass) as rls_enabled`);
  assert.deepEqual(grants.rows[0],{schema_usage:true,operation_access:true,audit_access:true,rls_enabled:true});
  await adminPool.query("insert into hr_private.domain_records(domain_key,record_id,department_id,status,version,payload,created_by) values('team_work_item',$1::uuid,$2::uuid,'todo',1,$3::jsonb,$4::uuid)",[workItemId,"40000000-0000-4000-8000-000000000001",JSON.stringify({id:workItemId,title:"Prepare report",departmentId:"40000000-0000-4000-8000-000000000001",status:"todo",version:1}),actorId]);
  const appDatabaseUrl=new URL(databaseUrl);
  appDatabaseUrl.username="barkalmo_hr_app";
  appDatabaseUrl.password="hr-test-only";
  appPool=new Pool({connectionString:appDatabaseUrl.toString(),max:8});
  const identity=await appPool.query("select current_user as role_name, current_setting('row_security') as row_security");
  assert.deepEqual(identity.rows[0],{role_name:"barkalmo_hr_app",row_security:"on"});
  const repositories=createPostgresHrDomainRepositories({pool:appPool});
  const input={
   actorId,operationId,requestHash:"a".repeat(64),workItemId,expectedVersion:1,
   patch:{status:"done",updatedBy:actorId,updatedAt:"2026-12-20T12:00:00.000Z"},
   auditEvent:{actorId,action:"team.work_item_updated",targetId:workItemId,reason:"Completed task",occurredAt:"2026-12-20T12:00:00.000Z"}
  };
  const concurrent=await Promise.all(Array.from({length:4},()=>repositories.teamWorkRepository.updateIdempotently(input)));
  assert.ok(concurrent.every(result=>result.version===2&&result.status==="done"));
  assert.deepEqual(concurrent[0],concurrent[1]);
  const replay=await repositories.teamWorkRepository.updateIdempotently(input);
  assert.deepEqual(replay,concurrent[0],"retry after a committed response was lost must return the original response");
  const counts=await adminPool.query("select (select count(*) from hr_private.audit_events) as audit_count,(select count(*) from hr_private.team_work_update_operations) as operation_count");
  assert.deepEqual(counts.rows[0],{audit_count:"1",operation_count:"1"});
  await assert.rejects(()=>repositories.teamWorkRepository.updateIdempotently({...input,requestHash:"b".repeat(64)}),{code:"IDEMPOTENCY_KEY_REUSE"});
  await assert.rejects(()=>repositories.teamWorkRepository.updateIdempotently({...input,actorId:otherActorId}),{code:"WORK_ITEM_VERSION_CONFLICT"},"operation IDs must be scoped to the actor");
  await assert.rejects(()=>repositories.teamWorkRepository.updateIdempotently({...input,operationId:secondOperationId,expectedVersion:1,requestHash:"c".repeat(64)}),{code:"WORK_ITEM_VERSION_CONFLICT"});
  const afterConflict=await adminPool.query("select count(*)::int as count from hr_private.team_work_update_operations");
  assert.equal(afterConflict.rows[0].count,1,"a stale-version conflict must not be stored as a successful idempotency result");
  const next=await repositories.teamWorkRepository.updateIdempotently({...input,operationId:secondOperationId,expectedVersion:2,requestHash:"d".repeat(64),patch:{status:"in_progress",updatedBy:actorId,updatedAt:"2026-12-20T12:05:00.000Z"},auditEvent:{...input.auditEvent,reason:"Work resumed",occurredAt:"2026-12-20T12:05:00.000Z"}});
  assert.equal(next.version,3);
  const final=await adminPool.query("select (select count(*) from hr_private.audit_events)::int as audit_count,(select count(*) from hr_private.team_work_update_operations)::int as operation_count");
  assert.deepEqual(final.rows[0],{audit_count:2,operation_count:2});
 }finally{
  await adminPool.query("drop schema if exists hr_private cascade").catch(()=>{});
  await appPool?.end();
  await adminPool.end();
 }
});

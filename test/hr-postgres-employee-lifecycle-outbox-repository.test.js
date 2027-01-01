import test from "node:test";
import assert from "node:assert/strict";
import {createPostgresEmployeeLifecycleOutboxRepository} from "../src/hr/postgres-employee-lifecycle-outbox-repository.js";

const event={idempotencyKey:"emp-123:v2",employeeId:"00000000-0000-4000-8000-000000000001",eventType:"employee.activated",lifecycleVersion:2,status:"active",departmentId:null,positionId:null,managerEmployeeId:null,effectiveAt:null,sourceReference:"onboarding-123",createdAt:"2027-01-01T00:00:00.000Z"};

test("lifecycle outbox inserts idempotently into the dedicated HR schema",async()=>{
 let call;
 const pool={query:async(sql,params)=>{call={sql,params};return{rows:[{id:"00000000-0000-4000-8000-000000000002",idempotency_key:event.idempotencyKey,employee_id:event.employeeId,event_type:event.eventType,lifecycle_version:2,employee_status:"active",delivered_consumers:"[]",failures:"[]",delivery_state:"pending",attempts:0,version:1}]};}};
 const repo=createPostgresEmployeeLifecycleOutboxRepository({pool,idFactory:()=>"00000000-0000-4000-8000-000000000002"});
 const saved=await repo.createIfAbsent({event});
 assert.match(call.sql,/hr_private\.employee_lifecycle_outbox/);
 assert.match(call.sql,/on conflict\(idempotency_key\)/);
 assert.equal(call.params[1],event.idempotencyKey);
 assert.equal(saved.employeeId,event.employeeId);
 assert.equal(saved.deliveryState,"pending");
});

test("lifecycle outbox rejects invalid pools",()=>{
 assert.throws(()=>createPostgresEmployeeLifecycleOutboxRepository({pool:{}}),/dedicated HR PostgreSQL pool/);
});

test("delivery state updates use optimistic version checks",async()=>{
 const calls=[];
 const pool={query:async(sql,params)=>{calls.push({sql,params});return{rows:[]};}};
 const repo=createPostgresEmployeeLifecycleOutboxRepository({pool});
 await repo.markFailed({eventId:"00000000-0000-4000-8000-000000000002",expectedVersion:3,deliveredConsumers:["payroll"],failures:[{consumer:"careers",code:"TIMEOUT"}],nextAttemptAt:"2027-01-01T00:01:00.000Z"});
 await repo.markDelivered({eventId:"00000000-0000-4000-8000-000000000002",expectedVersion:4,deliveredConsumers:["payroll","careers"],deliveredAt:"2027-01-01T00:02:00.000Z"});
 assert.equal(calls.length,2);
 assert.ok(calls.every(x=>/version=version\+1/.test(x.sql)&&/version=\$2/.test(x.sql)));
 assert.deepEqual(JSON.parse(calls[0].params[2]),["payroll"]);
});

test("due-event query only selects pending and retrying events",async()=>{
 let call;
 const pool={query:async(sql,params)=>{call={sql,params};return{rows:[]};}};
 const repo=createPostgresEmployeeLifecycleOutboxRepository({pool});
 assert.deepEqual(await repo.listDue({limit:25,at:"2027-01-01T00:00:00.000Z"}),[]);
 assert.match(call.sql,/delivery_state in \('pending','retrying'\)/);
 assert.equal(call.params[1],25);
});

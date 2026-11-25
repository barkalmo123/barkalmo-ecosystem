import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeLifecycleRelay} from "../src/hr/employee-lifecycle-relay.js";
function setup({allowed=true,failConsumer=null}={}){const events=new Map();let id=0;const delivered=[];const outboxRepository={
 async createIfAbsent({event}){const old=[...events.values()].find(x=>x.idempotencyKey===event.idempotencyKey);if(old)return old;const row={...event,id:"e"+(++id),version:1};events.set(row.id,row);return row;},
 async listDue(){return [...events.values()].filter(x=>x.deliveryState==="pending");},
 async markDelivered({eventId,expectedVersion,deliveredConsumers}){const x=events.get(eventId);if(x.version!==expectedVersion)return null;const n={...x,deliveryState:"delivered",deliveredConsumers,version:x.version+1};events.set(eventId,n);return n;},
 async markFailed({eventId,expectedVersion,deliveredConsumers,failures}){const x=events.get(eventId);if(x.version!==expectedVersion)return null;const n={...x,deliveryState:"pending",deliveredConsumers,failures,attempts:x.attempts+1,version:x.version+1};events.set(eventId,n);return n;},
 async getByIdempotencyKey({idempotencyKey}){return [...events.values()].find(x=>x.idempotencyKey===idempotencyKey)||null;}
 };const consumerAdapters=Object.fromEntries(["employee_dashboard","payroll","careers","collaboration","equipment","identity"].map(name=>[name,{async applyEmployeeLifecycleEvent({event,idempotencyKey}){if(failConsumer===name)throw Error("offline");delivered.push({name,event,idempotencyKey});}}]));return {service:createEmployeeLifecycleRelay({outboxRepository,consumerAdapters,authorization:async()=>allowed,audit:async()=>{},clock:()=>new Date("2026-11-25T10:00:00Z")}),events,delivered};}
const actor={accountId:"hr-service"};
const event={employeeId:"emp-1",eventType:"employee.activated",lifecycleVersion:3,status:"active",departmentId:"dep-1",positionId:"pos-1",idempotencyKey:"emp-1:v3"};
test("publishes a privacy-minimised, idempotent event",async()=>{const {service,events}=setup();const a=await service.publish({actor,event:{...event,salary:90000,bankAccount:"secret"}});const b=await service.publish({actor,event});assert.equal(a.id,b.id);assert.equal(events.size,1);assert.equal("salary" in a,false);assert.equal("bankAccount" in a,false);});
test("delivers to each product adapter without direct cross-database writes",async()=>{const {service,delivered}=setup();await service.publish({actor,event});const r=await service.dispatchDue({actor});assert.equal(r.results[0].complete,true);assert.equal(delivered.length,6);});
test("retains retryable event when a consumer is unavailable",async()=>{const {service,events}=setup({failConsumer:"careers"});await service.publish({actor,event});const r=await service.dispatchDue({actor});assert.equal(r.results[0].complete,false);assert.equal([...events.values()][0].deliveryState,"pending");});
test("fails closed without authorization",async()=>{const {service}=setup({allowed:false});await assert.rejects(()=>service.publish({actor,event}),{code:"FORBIDDEN"});});

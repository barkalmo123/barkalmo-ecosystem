import test from "node:test";
import assert from "node:assert/strict";
import {createAccountingPeriodControl} from "../src/finance/accounting-period-control.js";

function setup({permissions=["finance:period:read","finance:period:manage","finance:period:reopen"],status="open"}={}){
 const calls=[];
 const period={id:"period-1",status,version:3};
 const periodRepository={
  async create(input){calls.push(["create",input]);return {...period,status:"open"};},
  async get(){return period;},
  async list(){return [period];},
  async close(input){calls.push(["close",input]);return {...period,status:"closed",version:4};},
  async reopen(input){calls.push(["reopen",input]);return {...period,status:"open",version:4};}
 };
 const service=createAccountingPeriodControl({periodRepository,authorization:async({permission})=>permissions.includes(permission)});
 return {service,calls,period};
}
const actor={accountId:"finance-admin-1"};

test("accounting period create validates dates and requires manage permission",async()=>{
 const {service,calls}=setup();
 const created=await service.create({actor,periodStart:"2026-01-01",periodEnd:"2026-12-31",reason:"Approved financial calendar"});
 assert.equal(created.status,"open");assert.equal(calls[0][0],"create");
 await assert.rejects(()=>service.create({actor,periodStart:"2026-13-01",periodEnd:"2026-12-31",reason:"x"}),e=>e.code==="INVALID_PERIOD");
});
test("close uses optimistic version and delegates atomic close checks",async()=>{
 const {service,calls}=setup();
 const closed=await service.close({actor,periodId:"period-1",expectedVersion:3,reason:"All reconciliations reviewed"});
 assert.equal(closed.status,"closed");assert.equal(calls[0][0],"close");
 await assert.rejects(()=>service.close({actor,periodId:"period-1",expectedVersion:2,reason:"stale"}),e=>e.code==="PERIOD_CONFLICT");
});
test("reopen requires separate privileged permission and a reason",async()=>{
 const {service,calls}=setup({status:"closed"});
 const reopened=await service.reopen({actor,periodId:"period-1",expectedVersion:3,reason:"Correct a documented prior-period error"});
 assert.equal(reopened.status,"open");assert.equal(calls[0][0],"reopen");
 const denied=setup({status:"closed",permissions:["finance:period:read","finance:period:manage"]});
 await assert.rejects(()=>denied.service.reopen({actor,periodId:"period-1",expectedVersion:3,reason:"Reason"}),e=>e.code==="FORBIDDEN");
});
test("period read fails closed without permission",async()=>{
 const {service}=setup({permissions:[]});
 await assert.rejects(()=>service.list({actor}),e=>e.code==="FORBIDDEN");
});

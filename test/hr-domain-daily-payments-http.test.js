import test from "node:test";
import assert from "node:assert/strict";
import {createHrDomainDispatch} from "../src/hr/hr-domain-http.js";
function setup(departmentPayments){return createHrDomainDispatch({attendance:{},assets:{},performance:{},selfService:{},records:{},taxProfiles:{},departmentPayments});}
const route={id:"hr-domain-operations",productId:"hr"};
const req=(path,search="")=>({identity:{subject:"account-1"},pathname:path,method:"GET",search,requestId:"req-1"});
test("self daily payments endpoint delegates to authenticated employee scope",async()=>{let args;const dispatch=setup({myDailyPayments:async x=>(args=x,[{paymentId:"p1"}])});const response=await dispatch(route,req("/v1/hr/domain/self/daily-payments","from=2026-12-02"));assert.equal(response.status,200);assert.equal(args.actor.accountId,"account-1");assert.equal(args.from,"2026-12-02");assert.equal((await response.json()).data.payments.length,1);});
test("department daily payments endpoint delegates trusted department scope and filters",async()=>{let args;const dispatch=setup({departmentDailyPayments:async x=>(args=x,{payments:[],totals:[]})});const response=await dispatch(route,req("/v1/hr/domain/department/daily-payments","departmentId=d1&limit=25"));assert.equal(response.status,200);assert.equal(args.departmentId,"d1");assert.equal(args.limit,25);});
test("daily payments endpoints fail closed when not configured",async()=>{const dispatch=setup(null);const response=await dispatch(route,req("/v1/hr/domain/self/daily-payments"));assert.equal(response.status,503);assert.equal((await response.json()).error.code,"DEPARTMENT_PAYMENTS_UNAVAILABLE");});
test("daily payments endpoints reject unexpected query parameters",async()=>{const dispatch=setup({myDailyPayments:async()=>[]});const response=await dispatch(route,req("/v1/hr/domain/self/daily-payments","employeeId=someone-else"));assert.equal(response.status,400);});

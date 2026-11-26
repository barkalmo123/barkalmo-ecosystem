import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeExitDispatch} from "../src/hr/employee-exit-http.js";
import {employeeExitRoutes} from "../src/gateway/employee-exit-routes.js";
import {validateEcosystemRoutes,ecosystemDispatcherMap} from "../src/gateway/ecosystem-routes.js";
const route=id=>employeeExitRoutes.find(r=>r.id===id);
const request=({identity={subject:"hr-account"},method="POST",pathname,body}={})=>({identity,method,pathname,body:new TextEncoder().encode(JSON.stringify(body)),requestId:"exit-test"});
test("employee exit routes have unique capability-gated gateway prefixes",()=>{
 assert.deepEqual(validateEcosystemRoutes(),[]);
 for(const r of employeeExitRoutes)assert.equal(ecosystemDispatcherMap[r.id],"hrEmployeeExit");
});
test("employee exit HTTP dispatcher derives actor from verified identity",async()=>{
 let received;
 const dispatch=createEmployeeExitDispatch({exitService:{requestExit:async x=>(received=x,{id:"exit-1"})}});
 const response=await dispatch(route("hr-exit-request"),request({pathname:"/v1/hr/employee-exits/requests",body:{employeeId:"emp-1",type:"resignation",requestedEffectiveAt:"2026-12-01",reason:"Notice",expectedVersion:1}}));
 assert.equal(response.status,201);assert.equal(received.actor.accountId,"hr-account");
});
test("employee exit HTTP rejects caller-supplied identity and unexpected fields",async()=>{
 const dispatch=createEmployeeExitDispatch({exitService:{requestExit:async()=>({id:"exit-1"})}});
 const response=await dispatch(route("hr-exit-request"),request({pathname:"/v1/hr/employee-exits/requests",body:{employeeId:"emp-1",type:"resignation",requestedEffectiveAt:"2026-12-01",reason:"Notice",expectedVersion:1,actorId:"forged"}}));
 assert.equal(response.status,400);
});
test("employee exit HTTP requires authenticated identity",async()=>{
 const dispatch=createEmployeeExitDispatch({exitService:{}});
 const response=await dispatch(route("hr-exit-request"),request({identity:null,pathname:"/v1/hr/employee-exits/requests",body:{}}));
 assert.equal(response.status,401);
});

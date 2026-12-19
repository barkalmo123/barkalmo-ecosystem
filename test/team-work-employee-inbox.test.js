import test from "node:test";
import assert from "node:assert/strict";
import {createTeamWorkOperations} from "../src/hr/team-work-operations.js";
import {createTeamWorkDispatch} from "../src/hr/team-work-http.js";
import {employeeOperationsRoutes} from "../src/gateway/employee-operations-routes.js";

test("employee inbox resolves the signed-in employee and returns only assigned work",async()=>{
 const calls=[];
 const repository={listForAssignee:async q=>{calls.push(q);return [{id:"w1",title:"Prepare report",assigneeId:"e1",departmentId:"d1",status:"todo",version:1},{id:"w2",title:"Other employee",assigneeId:"e2",departmentId:"d1",status:"todo"}];},list:async()=>[],create:async()=>{},get:async()=>null,update:async()=>null};
 const employeeRepository={get:async()=>null,getByAccountId:async({accountId})=>accountId==="acct-1"?{id:"e1",status:"active"}:null};
 const operations=createTeamWorkOperations({repository,employeeRepository,authorization:async()=>true,scopeResolver:async()=>({allDepartments:false,departmentIds:["d1"]}),audit:async()=>{}});
 const rows=await operations.myWork({actor:{accountId:"acct-1"}});
 assert.deepEqual(calls,[{assigneeId:"e1",status:null,limit:100}]);
 assert.deepEqual(rows.map(x=>x.id),["w1"]);
 await assert.rejects(()=>operations.myWork({actor:{accountId:"unknown"}}),{code:"EMPLOYEE_PROFILE_NOT_FOUND"});
});

test("employee inbox HTTP endpoint returns authenticated assigned work only",async()=>{
 const dispatch=createTeamWorkDispatch({operations:{myWork:async({actor,status,limit})=>{assert.equal(actor.accountId,"acct-1");assert.equal(status,"in_progress");assert.equal(limit,10);return [{id:"w1",title:"Prepare report",status:"in_progress"}];}}});
 const inboxRoute=employeeOperationsRoutes.find(route=>route.id==="hr-team-my-work-items");
 assert.deepEqual(inboxRoute?.methods,["GET"]);
 assert.equal(inboxRoute?.pathPrefix,"/v1/hr/team/my-work-items");
 const response=await dispatch({id:"hr-team-my-work-items",productId:"hr"},{identity:{subject:"acct-1"},pathname:"/v1/hr/team/my-work-items",method:"GET",search:"?status=in_progress&limit=10",requestId:"r1"});
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).data.workItems.map(x=>x.id),["w1"]);
});

test("offline task update operation IDs are passed through for persistent idempotent replay",async()=>{
 const operationId="9e64f2d2-6d7a-4b0c-9f54-4d7b8c1e9f20",calls=[];
 let current={id:"w1",title:"Prepare report",assigneeId:"e1",departmentId:"d1",status:"todo",version:1};
 const saved={...current,status:"done",version:2};
 const repository={listForAssignee:async()=>[],list:async()=>[],create:async()=>{},get:async()=>current,update:async()=>null,updateIdempotently:async input=>{calls.push(input);current=saved;return saved;}};
 const operations=createTeamWorkOperations({repository,employeeRepository:{get:async()=>null,getByAccountId:async()=>({id:"e1",status:"active"})},authorization:async()=>true,scopeResolver:async()=>({allDepartments:false,departmentIds:["d1"]}),audit:async()=>{throw new Error("transactional repository must own audit writes");}});
 const input={actor:{accountId:"acct-1"},workItemId:"w1",status:"done",reason:"Completed task",expectedVersion:1,operationId};
 assert.deepEqual(await operations.update(input),saved);
 assert.deepEqual(await operations.update(input),saved);
 assert.equal(calls.length,2);
 assert.equal(calls[0].operationId,operationId);
 assert.equal(calls[0].requestHash,calls[1].requestHash);
 assert.equal(calls[0].auditEvent.action,"team.work_item_updated");
});

test("offline operation fails closed when HR repository lacks persistent idempotency",async()=>{
 let legacyUpdateCalls=0;
 const repository={listForAssignee:async()=>[],list:async()=>[],create:async()=>{},get:async()=>({id:"w1",departmentId:"d1",version:1,status:"todo"}),update:async()=>{legacyUpdateCalls++;return {id:"w1",version:2};}};
 const operations=createTeamWorkOperations({repository,employeeRepository:{get:async()=>null},authorization:async()=>true,scopeResolver:async()=>({allDepartments:false,departmentIds:["d1"]}),audit:async()=>{}});
 await assert.rejects(()=>operations.update({actor:{accountId:"acct-1"},workItemId:"w1",status:"done",reason:"Completed",expectedVersion:1,operationId:"9e64f2d2-6d7a-4b0c-9f54-4d7b8c1e9f20"}),{code:"IDEMPOTENCY_UNAVAILABLE"});
 assert.equal(legacyUpdateCalls,0);
});
test("HTTP maps unavailable persistent idempotency to 503",async()=>{
 const dispatch=createTeamWorkDispatch({operations:{update:async()=>{throw Object.assign(new Error("Unavailable"),{code:"IDEMPOTENCY_UNAVAILABLE"});}}});
 const response=await dispatch({id:"hr-team-work-item",productId:"hr"},{identity:{subject:"acct-1"},pathname:"/v1/hr/team/work-items/w1",method:"PATCH",body:new TextEncoder().encode(JSON.stringify({status:"done",reason:"Completed",expectedVersion:1,operationId:"9e64f2d2-6d7a-4b0c-9f54-4d7b8c1e9f20"})),requestId:"r2"});
 assert.equal(response.status,503);
});

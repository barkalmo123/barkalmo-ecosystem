import test from "node:test";
import assert from "node:assert/strict";
import {createTeamWorkOperations} from "../src/hr/team-work-operations.js";
import {createTeamWorkDispatch} from "../src/hr/team-work-http.js";
import {employeeOperationsRoutes} from "../src/gateway/employee-operations-routes.js";
import {matchGatewayRoute,validateGatewayRoutes} from "../src/gateway/route-policy.js";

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
 const response=await dispatch({id:"hr-team-work-item",productId:"hr"},{identity:{subject:"acct-1"},pathname:"/v1/hr/team/my-work-items",method:"GET",search:"?status=in_progress&limit=10",requestId:"r1"});
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).data.workItems.map(x=>x.id),["w1"]);
});

test("gateway route includes the employee my-work-items endpoint as well as the team work queue",()=>{assert.deepEqual(validateGatewayRoutes(employeeOperationsRoutes),[]);assert.equal(matchGatewayRoute(employeeOperationsRoutes,"/v1/hr/team/my-work-items","GET")?.id,"hr-team-work-item");assert.equal(matchGatewayRoute(employeeOperationsRoutes,"/v1/hr/team/work-items","GET")?.id,"hr-team-work-item");});

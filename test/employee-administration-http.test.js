import test from "node:test";
import assert from "node:assert/strict";
import {createHrAdministrationDispatch} from "../src/hr/employee-administration-http.js";
import {hrAdministrationRoutes} from "../src/gateway/hr-administration-routes.js";

const json=value=>new TextEncoder().encode(JSON.stringify(value));
const identity={subject:"account_verified"};
const base={identity,requestId:"request-hr-001",search:"",method:"GET",pathname:"/v1/hr/employees",body:null};
test("HR routes declare protected capabilities",()=>{
 assert.equal(hrAdministrationRoutes.length,8);
 assert.ok(hrAdministrationRoutes.every(r=>r.authenticationRequired&&r.productId==="hr"));
});
test("employee directory uses service-side scope and returns safe data",async()=>{
 let input;
 const dispatch=createHrAdministrationDispatch({employeeOperations:{directory:async x=>{input=x;return [{id:"e1",displayName:"A"}];}}});
 const response=await dispatch(hrAdministrationRoutes[0],base);
 assert.equal(response.status,200);assert.equal(input.actor.accountId,"account_verified");
 assert.deepEqual((await response.json()).data.employees,[{id:"e1",displayName:"A"}]);
});
test("directory rejects unknown query fields",async()=>{
 const dispatch=createHrAdministrationDispatch({employeeOperations:{directory:async()=>[]}});
 const response=await dispatch(hrAdministrationRoutes[0],{...base,search:"?accountId=other"});
 assert.equal(response.status,400);
});
test("employee creation derives actor from verified identity",async()=>{
 let input;
 const dispatch=createHrAdministrationDispatch({employeeOperations:{addEmployee:async x=>{input=x;return {id:"e1",status:"onboarding"};}}});
 const response=await dispatch(hrAdministrationRoutes[1],{...base,method:"POST",body:json({employee:{displayName:"A"},reason:"Approved hire"})});
 assert.equal(response.status,201);assert.equal(input.actor.accountId,"account_verified");
});
test("lifecycle endpoint requires optimistic version",async()=>{
 const dispatch=createHrAdministrationDispatch({employeeOperations:{changeEmploymentStatus:async()=>({id:"e1"})}});
 const response=await dispatch(hrAdministrationRoutes.find(r=>r.id==="hr-employee-lifecycle"),{...base,method:"PATCH",pathname:"/v1/hr/employees/e1/lifecycle",body:json({status:"terminated",effectiveAt:"2026-11-25",reason:"Exit"})});
 assert.equal(response.status,400);
});
test("payroll submission accepts only an audit reason",async()=>{
 let input;
 const dispatch=createHrAdministrationDispatch({employeeOperations:{submitPayrollForApproval:async x=>{input=x;return {id:x.payrollId,status:"pending_approval"};}}});
 const response=await dispatch(hrAdministrationRoutes.find(r=>r.id==="hr-payroll-submit"),{...base,method:"POST",pathname:"/v1/hr/payroll/pay_1/submit",body:json({reason:"Reviewed"})});
 assert.equal(response.status,200);assert.equal(input.payrollId,"pay_1");assert.equal(input.actor.accountId,"account_verified");
});
test("missing verified identity is rejected",async()=>{
 const dispatch=createHrAdministrationDispatch({employeeOperations:{}});
 const response=await dispatch(hrAdministrationRoutes[0],{...base,identity:null});
 assert.equal(response.status,401);
});
test("payment evidence endpoint is not declared",()=>{
 assert.ok(!hrAdministrationRoutes.some(r=>r.pathPrefix.includes("payment")));
});

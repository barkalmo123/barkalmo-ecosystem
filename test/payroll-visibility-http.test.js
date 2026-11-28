import test from "node:test";
import assert from "node:assert/strict";
import {createPayrollVisibilityDispatch} from "../src/hr/payroll-visibility-http.js";
import {payrollVisibilityRoutes} from "../src/gateway/payroll-visibility-routes.js";

test("payroll route declarations separate status and amount capabilities",()=>{
 assert.deepEqual(payrollVisibilityRoutes.map(r=>r.requiredCapabilities[0]),["hr:payroll:payment-status:read","hr:payroll:amounts:read"]);
 assert.ok(payrollVisibilityRoutes.every(r=>r.authenticationRequired&&r.methods.includes("GET")));
});
test("dispatch derives actor only from verified gateway identity",async()=>{
 let received;
 const dispatch=createPayrollVisibilityDispatch({payrollVisibilityService:{teamPaymentStatus:async input=>{received=input;return [{employeeId:"e1",paymentStatus:"paid"}];}}});
 const route=payrollVisibilityRoutes[0];
 const response=await dispatch(route,{identity:{subject:"acct-verified"},search:"?payPeriod=2026-11",pathname:"/v1/hr/payroll/payment-status",method:"GET",requestId:"request-123"});
 assert.equal(response.status,200);assert.equal(received.actor.accountId,"acct-verified");assert.equal(received.payPeriod,"2026-11");
});
test("dispatch rejects unknown query parameters and missing identity",async()=>{
 const dispatch=createPayrollVisibilityDispatch({payrollVisibilityService:{teamPaymentStatus:async()=>[]}});
 const route=payrollVisibilityRoutes[0];
 const bad=await dispatch(route,{identity:{subject:"acct"},search:"?payPeriod=2026-11&accountId=other",pathname:"/v1/hr/payroll/payment-status",method:"GET",requestId:"request-123"});
 assert.equal(bad.status,400);
 const unauth=await dispatch(route,{identity:null,search:"?payPeriod=2026-11",pathname:"/v1/hr/payroll/payment-status",method:"GET",requestId:"request-124"});
 assert.equal(unauth.status,401);
});
test("compensation audit failure is returned as unavailable, not salary data",async()=>{
 const dispatch=createPayrollVisibilityDispatch({payrollVisibilityService:{compensationAmounts:async()=>{throw new Error("audit unavailable");}}});
 const response=await dispatch(payrollVisibilityRoutes[1],{identity:{subject:"finance"},search:"?payPeriod=2026-11",pathname:"/v1/hr/payroll/compensation",method:"GET",requestId:"request-125"});
 assert.equal(response.status,500);const body=await response.json();assert.equal(body.error.code,"PAYROLL_READ_FAILED");
});

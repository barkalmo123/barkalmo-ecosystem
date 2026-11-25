import test from "node:test";
import assert from "node:assert/strict";
import {createBillingPortalService} from "../src/billing/billing-portal.js";

function setup({allowed=true}={}) {
 const calls=[];
 const repository={
  async getCustomerBilling(args){calls.push(["customer",args]);return {planId:"professional",status:"active"};},
  async listCustomerInvoices(args){calls.push(["invoices",args]);return [{id:"inv_1",scope:args.scope}];},
  async getSubscriptionMetrics(args){calls.push(["metrics",args]);return {scope:args.scope,gross:1000,net:900,currency:"KES"};},
  async listSubscriptions(args){calls.push(["subs",args]);return [{id:"sub_1",status:args.status??"active"}];},
  async listReconciliationCases(args){calls.push(["recon",args]);return [{id:"case_1"}];}
 };
 const service=createBillingPortalService({repository,authorize:async({permission})=>allowed&&permission==="admin:billing:manage",clock:()=>new Date("2026-07-01T00:00:00Z")});
 return {service,calls};
}
test("customer portal scopes billing and invoices to verified account",async()=>{
 const {service,calls}=setup();
 const result=await service.customerOverview({identity:{accountId:"acct_A"}});
 assert.equal(result.billing.planId,"professional");
 assert.deepEqual(calls[0][1],{accountId:"acct_A"});
 assert.equal(calls[1][1].scope,"barkalmo_subscription");
});
test("customer cannot supply another account ID",async()=>{
 const {service,calls}=setup();
 await service.customerOverview({identity:{accountId:"acct_A",requestedAccountId:"acct_B"}});
 assert.equal(calls[0][1].accountId,"acct_A");
});
test("admin revenue is strictly subscription scoped",async()=>{
 const {service,calls}=setup();
 const result=await service.adminOverview({identity:{accountId:"admin_1"}});
 assert.equal(result.scope,"barkalmo_subscription");
 assert.equal(calls[0][1].scope,"barkalmo_subscription");
});
test("admin endpoints require trusted billing permission",async()=>{
 const {service}=setup({allowed:false});
 await assert.rejects(()=>service.adminOverview({identity:{accountId:"admin_1"}}),e=>e.code==="FORBIDDEN");
});
test("admin listing validates status and bounds limit",async()=>{
 const {service}=setup();
 await assert.rejects(()=>service.adminSubscriptions({identity:{accountId:"admin_1"},status:"merchant_paid"}),e=>e.code==="INVALID_FILTER");
 await assert.rejects(()=>service.reconciliationQueue({identity:{accountId:"admin_1"},limit:1000}),e=>e.code==="INVALID_LIMIT");
});
test("reconciliation cases use subscription scope",async()=>{
 const {service,calls}=setup();
 await service.reconciliationQueue({identity:{accountId:"admin_1"}});
 assert.equal(calls[0][1].scope,"barkalmo_subscription");
});

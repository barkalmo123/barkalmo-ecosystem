import test from "node:test";
import assert from "node:assert/strict";
import {createLmsSchoolAccountBillingDispatch} from "../src/lms-school/account-billing-dispatch.js";
import {lmsSchoolBillingRoutes} from "../src/gateway/lms-school-billing-routes.js";

const ADMIN="11111111-1111-4111-8111-111111111111";
const ACCOUNT="22222222-2222-4222-8222-222222222222";
function setup({accountFound=true,planFound=true,syncOk=true}={}){
 const calls=[],client={
  async query(sql,args=[]){
   calls.push({sql,args});
   if(sql==="begin"||sql==="commit"||sql==="rollback")return{rows:[]};
   if(sql.includes("select id from identity_private.accounts"))return{rows:accountFound?[{id:ACCOUNT}]:[]};
   if(sql.includes("pg_advisory_xact_lock"))return{rows:[]};
   if(sql.includes("select plan_code from billing_private.lms_school_subscription_plans"))return{rows:planFound?[{plan_code:"school-standard"}]:[]};
   if(sql.includes("select * from billing_private.lms_school_account_subscriptions"))return{rows:[]};
   if(sql.includes("insert into billing_private.lms_school_account_subscriptions"))return{rows:[{account_id:ACCOUNT,plan_code:"school-standard",status:"active",source_version:1}]};
   if(sql.includes("insert into billing_private.lms_school_subscription_audit"))return{rows:[]};
   if(sql.includes("insert into billing_private.lms_school_entitlement_outbox"))return{rows:[{id:"33333333-3333-4333-8333-333333333333"}]};
   return{rows:[]};
  },release(){calls.push({release:true});}
 };
 const pool={
  calls,
  async query(sql,args=[]){calls.push({sql,args});return{rows:[]};},
  async connect(){return client;}
 };
 const fetchCalls=[];
 const dispatch=createLmsSchoolAccountBillingDispatch({pool,env:{BARKALMO_LMS_ADMIN_URL:"https://lms.example.test",BARKALMO_LMS_ADMIN_BRIDGE_SECRET:"x".repeat(48)},fetchImpl:async(url,options)=>{fetchCalls.push({url,options});return new Response(JSON.stringify(syncOk?{ok:true,entitlement:{status:"active"}}:{error:"not ready"}),{status:syncOk?200:503,headers:{"content-type":"application/json"}});}});
 const req=(method,body={})=>({method,body,identity:{subject:ADMIN}});
 return{dispatch,pool,calls,fetchCalls,req};
}
test("LMS billing exposes only authenticated Superadmin billing routes",()=>{
 assert.deepEqual(lmsSchoolBillingRoutes.map(x=>x.requiredCapabilities[0]),["admin:billing:manage","admin:billing:manage","admin:billing:manage"]);
 assert.ok(lmsSchoolBillingRoutes.every(x=>x.authenticationRequired));
});
test("school plan creation rejects omitted, null, blank and non-numeric prices before writing",async()=>{\n const cases=[{},{monthly_price_kes:null,annual_price_kes:0},{monthly_price_kes:"",annual_price_kes:0},{monthly_price_kes:0,annual_price_kes:"  "},{monthly_price_kes:"free",annual_price_kes:0},{monthly_price_kes:0,annual_price_kes:true}];\n for(const prices of cases){\n  const x=setup();\n  const response=await x.dispatch({id:"lms-school-billing-plans"},x.req("POST",{plan_code:"school-standard",name:"School Standard",...prices}));\n  assert.equal(response.status,400,JSON.stringify(prices));\n  assert.equal(x.calls.length,0,"invalid prices must be rejected before any database write");\n }\n});\n\ntest("account subscription assignment resolves the active ecosystem account and syncs LMS entitlement",async()=>{
 const x=setup();
 const response=await x.dispatch({id:"lms-school-billing-subscriptions"},x.req("POST",{account_email:"school.owner@example.org",plan_code:"school-standard",billing_interval:"year",source:"gift",duration_days:365,reason:"Approved school access agreement ABC-2026"}));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.ok,true);
 assert.equal(body.sync_status,"synced");
 assert.equal(x.fetchCalls.length,1);
 assert.match(x.fetchCalls[0].url,/account-entitlements\/sync$/);
 assert.equal(JSON.parse(x.fetchCalls[0].options.body).account_id,ACCOUNT);
 assert.equal(JSON.parse(x.fetchCalls[0].options.body).source_version,1);
 assert.ok(x.calls.some(x=>String(x.sql).includes("lms_school_subscription_audit")));
 assert.ok(x.calls.some(x=>String(x.sql).includes("lms_school_entitlement_outbox")));
});
test("subscription assignment rejects non-gift/manual sources and missing reason",async()=>{
 const x=setup();
 const bad=await x.dispatch({id:"lms-school-billing-subscriptions"},x.req("POST",{account_email:"school.owner@example.org",plan_code:"school-standard",billing_interval:"year",source:"paid",reason:"manual payment"}));
 assert.equal(bad.status,400);
 const noReason=await x.dispatch({id:"lms-school-billing-subscriptions"},x.req("POST",{account_email:"school.owner@example.org",plan_code:"school-standard",billing_interval:"year",source:"gift",reason:""}));
 assert.equal(noReason.status,400);
 assert.equal(x.calls.length,0);
});
test("subscription assignment rejects unknown accounts and inactive plans",async()=>{
 const noAccount=setup({accountFound:false});
 const a=await noAccount.dispatch({id:"lms-school-billing-subscriptions"},noAccount.req("POST",{account_email:"missing@example.org",plan_code:"school-standard",billing_interval:"year",source:"gift",reason:"Approved gift"}));
 assert.equal(a.status,404);
 const noPlan=setup({planFound:false});
 const p=await noPlan.dispatch({id:"lms-school-billing-subscriptions"},noPlan.req("POST",{account_email:"school.owner@example.org",plan_code:"school-standard",billing_interval:"year",source:"gift",reason:"Approved gift"}));
 assert.equal(p.status,404);
});
test("LMS entitlement sync failure leaves the account subscription recorded and retryable",async()=>{
 const x=setup({syncOk:false});
 const response=await x.dispatch({id:"lms-school-billing-subscriptions"},x.req("POST",{account_email:"school.owner@example.org",plan_code:"school-standard",billing_interval:"month",source:"manual",duration_days:30,reason:"Superadmin approved manual activation"}));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.sync_status,"failed");
 assert.ok(body.sync_error);
 assert.ok(x.calls.some(x=>String(x.sql).includes("status='failed'")));
});

import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createAcademyBillingDispatch} from "../src/academy/academy-billing-http.js";
const actor="11111111-1111-4111-8111-111111111111";
const account="22222222-2222-4222-8222-222222222222";
const secret="sk_test_academy_fixture";
function req(path,method="GET",body,headers=new Headers()){return {identity:{subject:actor},pathname:path,method,body:body===undefined?undefined:new TextEncoder().encode(JSON.stringify(body)),headers};}
function setup({caps=[],paystackEnabled=true,fetchImpl=async()=>new Response(JSON.stringify({status:true,data:{authorization_url:"https://checkout.paystack.com/example",access_code:"access-example"}}),{status:200}),items=[{id:"33333333-3333-4333-8333-333333333333",itemType:"course_fee",description:"Course fee · Data Analysis",amount:"3000.00",currency:"KES",paid:"0.00",arrears:"3000.00"}]}={}){
 const calls=[];
 const client={query:async(sql,values=[])=>{calls.push({sql,values});if(sql==="begin"||sql==="commit"||sql==="rollback")return {rowCount:0,rows:[]};if(sql.includes("select coalesce(sum(i.amount)"))return {rowCount:1,rows:[{total:"3000.00",paid:"0.00"}]};if(sql.includes("select coalesce(sum(amount),0)::numeric(12,2) as amount"))return {rowCount:1,rows:[{amount:"0.00"}]};if(sql.includes("insert into academy_private.billing_payments"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444"}]};return {rowCount:1,rows:[]};},release(){}};
 const pool={query:async(sql,values=[])=>{calls.push({sql,values});
  if(sql.includes("select enabled from billing_private.payment_provider_settings"))return {rowCount:paystackEnabled?1:0,rows:paystackEnabled?[{enabled:true}]:[]};
  if(sql.includes("select provider_account_id from academy_private.billing_payments"))return {rowCount:1,rows:[{provider_account_id:"central-academy-test"}]};
  if(sql.includes("select activation_fee_amount"))return {rowCount:1,rows:[{amount:"500.00",currency:"KES"}]};
  if(sql.includes("select count(*)::int as count"))return {rowCount:1,rows:[{count:1}]};
  if(sql.includes("insert into academy_private.learner_billing_accounts"))return {rowCount:1,rows:[{id:account,learnerAccountId:actor,currency:"KES"}]};
  if(sql.includes("select i.id,i.item_type"))return {rowCount:items.length,rows:items};
  if(sql.includes("select p.id,p.reference"))return {rowCount:0,rows:[]};
  if(sql.includes("select email from identity_private.accounts"))return {rowCount:1,rows:[{email:"learner@example.com"}]};
  if(sql.includes("insert into academy_private.billing_payments"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444"}]};
  return {rowCount:1,rows:[]};
 },connect:async()=>client};
 const dispatch=createAcademyBillingDispatch({pool,resolveAccess:async()=>({capabilities:caps}),resolveCentralPaystackAccount:async({accountId}={})=>({accountId:accountId||"central-academy-test",credentials:{secretKey:secret}}),env:{PAYSTACK_SECRET_KEY:secret,BARKALMO_PUBLIC_APP_URL:"https://academy.example.test"},fetchImpl});
 return {dispatch,calls};
}
test("learner billing combines all course and activation fee items",async()=>{
 const {dispatch,calls}=setup({items:[
  {id:"33333333-3333-4333-8333-333333333333",itemType:"activation_fee",description:"Academy learner activation fee",amount:"500.00",currency:"KES",paid:"200.00",arrears:"300.00"},
  {id:"55555555-5555-4555-8555-555555555555",itemType:"course_fee",description:"Course fee · Data Analysis",amount:"3000.00",currency:"KES",paid:"1000.00",arrears:"2000.00"},
  {id:"66666666-6666-4666-8666-666666666666",itemType:"course_fee",description:"Course fee · Digital Marketing",amount:"2500.00",currency:"KES",paid:"0.00",arrears:"2500.00"}
 ]});
 const r=await dispatch({id:"academy-learner-billing"},req("/api/academy/billing"));
 const j=await r.json();assert.equal(r.status,200);assert.equal(j.data.summary.totalFee,6000);assert.equal(j.data.summary.paid,1200);assert.equal(j.data.summary.arrears,4800);assert.equal(j.data.items.length,3);assert.ok(calls.some(x=>x.sql.includes("academy_private.billing_items")));
});
test("Academy checkout is blocked when the shared Paystack provider is disabled",async()=>{
 const {dispatch,calls}=setup({paystackEnabled:false});
 const r=await dispatch({id:"academy-payment-initialize"},req("/api/academy/payments/initialize","POST",{amount:100}));
 const j=await r.json();assert.equal(r.status,409);assert.equal(j.error.code,"PAYSTACK_DISABLED");
 assert.ok(!calls.some(x=>x.sql.includes("insert into academy_private.billing_payments")));
});
test("learner can initialize a Paystack instalment smaller than the total arrears",async()=>{
 let payload;const {dispatch,calls}=setup({fetchImpl:async(url,init)=>{payload={url,init:JSON.parse(init.body)};return new Response(JSON.stringify({status:true,data:{authorization_url:"https://checkout.paystack.com/example",access_code:"access-example"}}),{status:200});}});
 const r=await dispatch({id:"academy-payment-initialize"},req("/api/academy/payments/initialize","POST",{amount:1250}));
 const j=await r.json();assert.equal(r.status,201);assert.equal(j.data.amount,1250);assert.equal(payload.init.amount,125000);assert.equal(payload.init.currency,"KES");assert.equal(payload.init.email,"learner@example.com");assert.ok(calls.some(x=>x.sql.includes("insert into academy_private.billing_payments")));
});
test("learner cannot initialize an instalment above the outstanding balance",async()=>{
 const {dispatch}=setup();const r=await dispatch({id:"academy-payment-initialize"},req("/api/academy/payments/initialize","POST",{amount:9999}));assert.equal(r.status,400);
});
test("Academy administrators can view payment reconciliation without changing payment state",async()=>{
 const {dispatch,calls}=setup({caps:["admin:academy:courses:manage"]});
 const r=await dispatch({id:"academy-admin-billing-payments"},req("/api/admin/academy/billing-payments"));
 assert.equal(r.status,200);assert.ok(calls.some(x=>x.sql.includes("from academy_private.billing_payments p order by")));
});
test("only Academy course administrators can change the activation fee",async()=>{
 const {dispatch,calls}=setup({caps:[]});const r=await dispatch({id:"academy-admin-billing-settings"},req("/api/admin/academy/billing-settings","PATCH",{activationFeeAmount:500}));assert.equal(r.status,403);assert.equal(calls.length,0);
});
test("Paystack webhook rejects requests with an invalid signature",async()=>{
 const {dispatch}=setup();const headers=new Headers({"x-paystack-signature":"invalid"});
 const r=await dispatch({id:"academy-paystack-webhook"},req("/api/webhooks/paystack/academy","POST",{event:"charge.success",data:{reference:"ref"}},headers));assert.equal(r.status,401);
});
test("signed Paystack success allocates an instalment activation-fee-first and updates course activation",async()=>{
 const allocations=[],statements=[];
 const client={query:async(sql,values=[])=>{statements.push({sql,values});if(sql==="begin"||sql==="commit"||sql==="rollback")return {rowCount:0,rows:[]};if(sql.includes("select * from academy_private.billing_payments"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",billing_account_id:account,learner_account_id:actor,reference:"BKAACADREF",amount:"100.00",currency:"KES",status:"pending"}]};if(sql.includes("select i.id,i.amount-coalesce"))return {rowCount:2,rows:[{id:"55555555-5555-4555-8555-555555555555",remaining:"20.00",item_type:"activation_fee"},{id:"66666666-6666-4666-8666-666666666666",remaining:"80.00",item_type:"course_fee"}]};if(sql.includes("insert into academy_private.billing_allocations")){allocations.push(values);return {rowCount:1,rows:[]};}return {rowCount:1,rows:[]};},release(){}};
 const pool={query:async(sql)=>sql.includes("select provider_account_id from academy_private.billing_payments")?({rowCount:1,rows:[{provider_account_id:"central-academy-test"}]}):sql.includes("select enabled from billing_private.payment_provider_settings")?({rowCount:1,rows:[{enabled:true}]}):({rowCount:0,rows:[]}),connect:async()=>client};
 const dispatch=createAcademyBillingDispatch({pool,resolveAccess:async()=>({capabilities:[]}),resolveCentralPaystackAccount:async({accountId}={})=>({accountId:accountId||"central-academy-test",credentials:{secretKey:secret}}),env:{PAYSTACK_SECRET_KEY:secret}});
 const body=JSON.stringify({event:"charge.success",data:{status:"success",reference:"BKAACADREF",amount:10000,currency:"KES",id:123,channel:"card",paid_at:"2026-11-27T10:00:00.000Z"}});
 const signature=createHmac("sha512",secret).update(body).digest("hex");
 const r=await dispatch({id:"academy-paystack-webhook"},{identity:null,pathname:"/api/webhooks/paystack/academy",method:"POST",body:new TextEncoder().encode(body),headers:new Headers({"x-paystack-signature":signature})});
 assert.equal(r.status,200);assert.equal(allocations.length,2);assert.equal(allocations[0][2],20);assert.equal(allocations[1][2],80);
 assert.ok(statements.some(x=>x.sql.includes("set status='active'")&&x.sql.includes("course.amount=0")));
 assert.ok(statements.some(x=>x.sql.includes("insert into academy_private.billing_events")));
});
test("Paystack webhook accepts a valid signature and ignores unrelated events",async()=>{
 const {dispatch}=setup();const body=JSON.stringify({event:"transfer.success",data:{reference:"ref"}}),signature=createHmac("sha512",secret).update(body).digest("hex");
 const r=await dispatch({id:"academy-paystack-webhook"}, {identity:null,pathname:"/api/webhooks/paystack/academy",method:"POST",body:new TextEncoder().encode(body),headers:new Headers({"x-paystack-signature":signature})});
 assert.equal(r.status,200);assert.equal((await r.json()).ignored,true);
});

test("Academy activation fee changes write a before-and-after central pricing audit",async()=>{
 const statements=[];
 const client={query:async(sql,values=[])=>{statements.push({sql,values});if(sql.includes("select service_key,pricing_mode"))return {rowCount:1,rows:[{service_key:"academy.activation",pricing_mode:"unset",amount:null,currency:"KES",billing_unit:"per learner",active:true,version:1}]};if(sql.includes("returning service_key,pricing_mode"))return {rowCount:1,rows:[{service_key:"academy.activation",pricing_mode:"fixed",amount:500,currency:"KES",billing_unit:"per learner",active:true,version:2,updatedAt:"2026-11-27T10:00:00.000Z"}]};return {rowCount:1,rows:[]};},release(){}};
 const pool={query:async()=>({rowCount:0,rows:[]}),connect:async()=>client};
 const dispatch=createAcademyBillingDispatch({pool,resolveAccess:async()=>({capabilities:["admin:academy:courses:manage"]}),resolveCentralPaystackAccount:async({accountId}={})=>({accountId:accountId||"central-academy-test",credentials:{secretKey:secret}}),env:{PAYSTACK_SECRET_KEY:secret}});
 const response=await dispatch({id:"academy-admin-billing-settings"},req("/api/admin/academy/billing-settings","PATCH",{activationFeeAmount:500}));
 const body=await response.json();assert.equal(response.status,200);assert.equal(body.data.activationFeeAmount,500);
 const audit=statements.find(x=>x.sql.includes("insert into billing_private.service_pricing_audit"));
 assert.ok(audit);assert.equal(audit.values[0],actor);assert.match(audit.values[1],/unset/);assert.match(audit.values[2],/fixed/);
 assert.ok(statements.some(x=>x.sql==="commit"));
});

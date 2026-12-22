import test from "node:test";
import assert from "node:assert/strict";
import {createConnectCentralPaymentsDispatch} from "../src/billing/connect-central-payments-http.js";
import {ecosystemRoutes,validateEcosystemRoutes,ecosystemDispatcherMap} from "../src/gateway/ecosystem-routes.js";
import {createGatewayHandler} from "../src/gateway/handler.js";
const enc=x=>new TextEncoder().encode(JSON.stringify(x));
const request=(pathname,body,authorization="Bearer test-service",headers={})=>({method:"POST",pathname,body:enc(body),rawBody:enc(body),headers:new Headers({"x-barkalmo-service-authorization":authorization,...headers})});
function setup({rows=[],env={BARKALMO_CONNECT_PAYMENT_SERVICE_TOKEN:"test-service",BARKALMO_CONNECT_ACCOUNT_SERVICE_TOKEN:"test-service",BARKALMO_CONNECT_PUBLIC_URL:"https://barkalmo-connect.onrender.com"},fetchImpl=async(url)=>new Response(JSON.stringify(String(url).endsWith("/plan")?{status:true,data:{plan_code:"PLN_test"}}:{status:true,data:{authorization_url:"https://checkout.paystack.com/session",reference:"BKC-test-ref"}}),{status:200}),account={accountId:"11111111-1111-4111-8111-111111111111",credentials:{secretKey:"sk_test_fake"}}}={}){
 const calls=[];
 const pool={async query(sql,values=[]){calls.push({sql,values});if(sql.includes("from auth.users"))return {rowCount:1,rows:[{email:"verified@example.com"}]};if(sql.includes("where idempotency_key"))return {rowCount:0,rows:[]};if(sql.includes("insert into billing_private.connect_creator_payment_requests")&&sql.includes("returning id"))return {rowCount:1,rows:[{id:"55555555-5555-4555-8555-555555555555"}]};return {rowCount:1,rows:[]};}};
 const dispatch=createConnectCentralPaymentsDispatch({pool,env,fetchImpl,resolveCentralPaystackAccount:async()=>account});
 return {dispatch,calls};
}
test("Connect internal routes are registered and dispatched",()=>{
 const ids=["connect-creator-checkout","connect-creator-subscription-cancel","connect-creator-payout-request","connect-creator-paystack-webhook","connect-account-email-resolve"];
 for(const id of ids){assert.ok(ecosystemRoutes.some(x=>x.id===id));assert.equal(ecosystemDispatcherMap[id],"connectCentralPayments");}
 assert.deepEqual(validateEcosystemRoutes(),[]);
});
test("verified email resolver returns only confirmed Central Account email",async()=>{
 const {dispatch}=setup();
 const res=await dispatch({id:"connect-account-email-resolve"},request("/v1/internal/accounts/resolve-email",{centralSubject:"11111111-1111-4111-8111-111111111111"}));
 assert.equal(res.status,200);assert.deepEqual(await res.json(),{email:"verified@example.com",verified:true});
});
test("verified email resolver rejects missing service authentication",async()=>{
 const {dispatch}=setup();
 const res=await dispatch({id:"connect-account-email-resolve"},request("/v1/internal/accounts/resolve-email",{centralSubject:"11111111-1111-4111-8111-111111111111"},"Bearer wrong"));
 assert.equal(res.status,401);
});
test("creator subscription checkout initializes Paystack using the central account",async()=>{
 const {dispatch,calls}=setup();
 const body={module:"connect",subscriptionId:"22222222-2222-4222-8222-222222222222",creatorSubject:"33333333-3333-4333-8333-333333333333",subscriberSubject:"11111111-1111-4111-8111-111111111111",amountMinor:1200,currency:"KES",billingInterval:"monthly",returnUrl:"https://barkalmo-connect.onrender.com/subscriptions?subscription=complete"};
 const res=await dispatch({id:"connect-creator-checkout"},request("/v1/connect/creator-subscriptions/checkout",body,"Bearer test-service",{"idempotency-key":"sub-test-1"}));
 assert.equal(res.status,201);const result=await res.json();assert.equal(result.checkoutUrl,"https://checkout.paystack.com/session");assert.equal(result.reference,"BKC-test-ref");
 assert.ok(calls.some(x=>x.sql.includes("insert into billing_private.connect_creator_payment_requests")));
});
test("creator payout request is queued for review and never silently transferred",async()=>{
 const {dispatch,calls}=setup();
 const body={module:"connect",payoutRequestId:"44444444-4444-4444-8444-444444444444",creatorSubject:"33333333-3333-4333-8333-333333333333",amountMinor:5000,currency:"KES"};
 const res=await dispatch({id:"connect-creator-payout-request"},request("/v1/connect/creator-payouts",body,"Bearer test-service",{"idempotency-key":"payout-test-1"}));
 assert.equal(res.status,202);const result=await res.json();assert.equal(result.status,"review");assert.match(result.message,/no transfer has been initiated/i);
 assert.ok(calls.some(x=>x.sql.includes("values('payout','connect'")));
});

test("gateway forwards service bearer only to Connect internal adapters",async()=>{
 let seen;
 const route=ecosystemRoutes.find(x=>x.id==="connect-account-email-resolve");
 const gateway=createGatewayHandler({routes:[route],authenticate:async()=>null,authorize:async()=>true,rateLimit:async()=>({allowed:true}),dispatch:async(_route,req)=>{seen=req.headers;return new Response("ok");}});
 const response=await gateway(new Request("https://api.barkalmo.co.ke/v1/internal/accounts/resolve-email",{method:"POST",headers:{authorization:"Bearer secret","content-type":"application/json"},body:JSON.stringify({centralSubject:"11111111-1111-4111-8111-111111111111"})}));
 assert.equal(response.status,200);assert.equal(seen.get("authorization"),null);assert.equal(seen.get("x-barkalmo-service-authorization"),"Bearer secret");
});

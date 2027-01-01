import {createHmac} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {createHybridCyberDispatch} from "../src/cyber/hybrid-cyber-http.js";
import {validateEcosystemRoutes,ecosystemRoutes,createEcosystemDispatch} from "../src/gateway/ecosystem-routes.js";
import {createGatewayHandler} from "../src/gateway/handler.js";
function fixture(){
 const calls=[];
 const pool={
  calls,
  query:async(sql)=>{calls.push(sql);if(sql.includes("from cyber_private.service_catalogue s")&&sql.includes("where s.service_key"))return {rowCount:1,rows:[{service_key:"document-support",delivery_modes:["remote","onsite"]}]};if(sql.includes("from cyber_private.service_catalogue where active"))return {rowCount:1,rows:[{id:"document-support"}]};if(sql.includes("from cyber_private.service_options"))return {rowCount:1,rows:[{id:"option-document",service_key:"document-support",fulfilment_type:"online_application",pricing_mode:"free",amount:null,currency:"KES",name:"Document support"}]};return {rowCount:0,rows:[]};},
  connect:async()=>({query:async(sql)=>{calls.push(sql);if(sql.startsWith("insert into cyber_private.service_requests"))return {rowCount:1,rows:[{id:"7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",reference:"HC-261127-ABCDEF12",status:"received",version:1}]};if(sql.startsWith("select r.status,r.version"))return {rowCount:1,rows:[{status:"received",version:1,payment_status:"not_required",fulfilment_type:"online_application"}]};if(sql.startsWith("select status,version"))return {rowCount:1,rows:[{status:"received",version:1}]};if(sql.startsWith("update cyber_private.service_requests"))return {rowCount:1,rows:[{id:"7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",status:"triaged",version:2}]};return {rowCount:1,rows:[]};},release(){}})
 };
 return pool;
}
const req=(identity,method,pathname,body)=>({identity,method,pathname,body:body===undefined?null:new TextEncoder().encode(JSON.stringify(body))});
test("Hybrid Cyber routes are registered without ambiguous matches",()=>{assert.deepEqual(validateEcosystemRoutes(),[]);assert.ok(ecosystemRoutes.some(x=>x.id==="hybrid-cyber-customer-create"));});
test("public catalogue is readable without identity",async()=>{const d=createHybridCyberDispatch({pool:fixture(),resolveAccess:async()=>({capabilities:["cyber:operations:use"]})});const r=await d({id:"hybrid-cyber-public-catalogue"},req(null,"GET","/api/public/hybrid-cyber/services"));assert.equal(r.status,200);});
test("guest request creation validates customer contact details",async()=>{const d=createHybridCyberDispatch({pool:fixture(),resolveAccess:async()=>({capabilities:[]})});const missing=await d({id:"hybrid-cyber-customer-create"},req(null,"POST","/api/hybrid-cyber/requests",{serviceId:"document-support",deliveryMode:"remote",summary:"Please format my CV"}));assert.equal(missing.status,400);const ok=await d({id:"hybrid-cyber-customer-create"},req(null,"POST","/api/hybrid-cyber/requests",{serviceId:"document-support",deliveryMode:"remote",summary:"Please format my CV",optionId:"option-document",customerName:"Test Customer",contactEmail:"test@example.com",contactPhone:"+254700000000"}));assert.equal(ok.status,201);assert.ok((await ok.json()).data.guestTrackingToken);});
test("request creation commits request and timeline event together",async()=>{const pool=fixture(),d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:["cyber:operations:use"]})});const r=await d({id:"hybrid-cyber-customer-create"},req({subject:"acct_123"},"POST","/api/hybrid-cyber/requests",{serviceId:"document-support",deliveryMode:"remote",summary:"Please format my CV",optionId:"option-document"}));assert.equal(r.status,201);assert.ok(pool.calls.includes("begin"));assert.ok(pool.calls.some(x=>x.includes("request_created")));assert.ok(pool.calls.includes("commit"));});
test("operations reject invalid status transitions",async()=>{const pool=fixture(),d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:["cyber:operations:use"]})});const r=await d({id:"hybrid-cyber-operations-update"},req({subject:"operator_1"},"PATCH","/api/admin/hybrid-cyber/requests/7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",{expectedVersion:1,status:"completed"}));assert.equal(r.status,409);});
test("operations status changes are versioned and persisted with timeline",async()=>{const pool=fixture(),d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:["cyber:operations:use"]})});const r=await d({id:"hybrid-cyber-operations-update"},req({subject:"operator_1"},"PATCH","/api/admin/hybrid-cyber/requests/7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",{expectedVersion:1,status:"triaged",note:"Reviewed and assigned"}));assert.equal(r.status,200);assert.ok(pool.calls.some(x=>x.includes("status_changed")));assert.ok(pool.calls.includes("commit"));});
test("central dispatcher maps Hybrid Cyber endpoints to its isolated service dispatcher",async()=>{let called=0;const dispatch=createEcosystemDispatch({dispatchers:{hybridCyber:async()=>{called++;return new Response("ok");}}});await dispatch({id:"hybrid-cyber-customer-create"},{});assert.equal(called,1);});

test("guest-capable Hybrid Cyber create route accepts optional verified sessions",async()=>{
 const route=ecosystemRoutes.find(x=>x.id==="hybrid-cyber-customer-create");
 assert.equal(route.optionalAuthentication,true);
 let authenticated=0,seenIdentity="unset";
 const handler=createGatewayHandler({routes:[route],authenticate:async token=>{authenticated++;return {subject:token};},authorize:async()=>({allowed:true}),rateLimit:async()=>({allowed:true}),dispatch:async(_route,request)=>{seenIdentity=request.identity?.subject??null;return new Response("ok");}});
 const guest=await handler(new Request("https://example.test/api/hybrid-cyber/requests",{method:"POST"}));
 assert.equal(guest.status,200);assert.equal(seenIdentity,null);assert.equal(authenticated,0);
 const member=await handler(new Request("https://example.test/api/hybrid-cyber/requests",{method:"POST",headers:{authorization:"Bearer account-123"}}));
 assert.equal(member.status,200);assert.equal(seenIdentity,"account-123");assert.equal(authenticated,1);
});
test("guest request application remains available when administrator pricing is unset",async()=>{
 const d=createHybridCyberDispatch({pool:fixture(),resolveAccess:async()=>({capabilities:[]})});
 const r=await d({id:"hybrid-cyber-customer-create"},req(null,"POST","/api/hybrid-cyber/requests",{serviceId:"document-support",deliveryMode:"remote",summary:"Please format my CV",optionId:"option-document",customerName:"Test Customer",contactEmail:"test@example.com",contactPhone:"+254700000000"}));
 assert.equal(r.status,201);
});

test("verified Paystack Cyber payment is handed to HR only after the payment transaction commits",async()=>{
 const order=[],events=[];
 const payment={id:"pay-row",request_id:"request-1",amount:125,currency:"KES",status:"pending",provider_account_id:"central-account-1",provider_transaction_id:null,paid_at:null,customer_account_id:"acct-1",guest_token_hash:null,payment_status:"awaiting_payment",assigned_operator_id:"staff-account-1",service_key:"document-support",service_reference:"HC-123",service_name:"Document support"};
 const pool={query:async(sql)=>{if(sql.includes("from cyber_private.service_payments p left join cyber_private.service_request_charges c on c.id=p.charge_id join cyber_private.service_requests"))return {rowCount:1,rows:[payment]};return {rowCount:0,rows:[]};},connect:async()=>({query:async(sql)=>{order.push(sql);return {rowCount:1,rows:[]};},release(){}})};
 const d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:[]}),env:{},resolveCentralPaystackAccount:async()=>({accountId:"central-account-1",displayName:"Barkalmo Main",credentials:{secretKey:"test-secret"}}),fetchImpl:async()=>({ok:true,json:async()=>({status:true,data:{status:"success",reference:"pay-ref",amount:12500,currency:"KES",id:778,paid_at:"2026-12-03T10:00:00Z"}})}),recordDepartmentServicePayment:async p=>{assert.ok(order.includes("commit"));events.push(p);return {recorded:true};}});
 const r=await d({id:"hybrid-cyber-payment-verify"}, {...req({subject:"acct-1"},"POST","/api/hybrid-cyber/payments/verify",{reference:"pay-ref"})});
 assert.equal(r.status,200);assert.equal(events.length,1);assert.equal(events[0].employeeAccountId,"staff-account-1");assert.equal(events[0].amountMinor,12500);assert.equal(events[0].serviceKey,"document-support");assert.equal(events[0].sourceReference,"hybrid-cyber:request-1");
});
test("Paystack Cyber webhook sync is retriable and only records provider-verified events",async()=>{
 const secret="webhook-secret",raw=Buffer.from(JSON.stringify({event:"charge.success",data:{status:"success",reference:"pay-ref",amount:12500,currency:"KES",id:779,paid_at:"2026-12-03T10:05:00Z"}})),signature=createHmac("sha512",secret).update(raw).digest("hex");
 const order=[],events=[];
 const payment={id:"pay-row",request_id:"request-2",amount:125,currency:"KES",status:"pending",provider_account_id:"central-account-1",provider_transaction_id:null,paid_at:null,assigned_operator_id:"staff-account-2",service_key:"web-design",service_reference:"HC-456",customer_account_id:"acct-2",service_name:"Web design"};
 const pool={query:async(sql)=>sql.includes("from cyber_private.service_payments p left join cyber_private.service_request_charges c on c.id=p.charge_id join cyber_private.service_requests")?{rowCount:1,rows:[payment]}:{rowCount:0,rows:[]},connect:async()=>({query:async(sql)=>{order.push(sql);return {rowCount:1,rows:[]};},release(){}})};
 const d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:[]}),env:{},resolveCentralPaystackAccount:async()=>({accountId:"central-account-1",displayName:"Barkalmo Main",credentials:{secretKey:secret}}),recordDepartmentServicePayment:async p=>{assert.ok(order.includes("commit"));events.push(p);return {recorded:true};}});
 const r=await d({id:"hybrid-cyber-paystack-webhook"},{method:"POST",pathname:"/api/public/hybrid-cyber/paystack-webhook",identity:null,headers:new Headers({"x-paystack-signature":signature}),body:new Uint8Array(raw)});
 assert.equal(r.status,200);assert.equal(events.length,1);assert.equal(events[0].employeeAccountId,"staff-account-2");assert.equal(events[0].providerReference,"779");
});
test("assigned Cyber payment reports retryable ledger sync failure instead of silently claiming it was recorded",async()=>{
 const payment={id:"pay-row",request_id:"request-3",amount:125,currency:"KES",status:"pending",provider_account_id:"central-account-1",customer_account_id:"acct-3",guest_token_hash:null,payment_status:"awaiting_payment",assigned_operator_id:"staff-account-3",service_key:"document-support",service_reference:"HC-789",service_name:"Document support"};
 const pool={query:async(sql)=>sql.includes("from cyber_private.service_payments p left join cyber_private.service_request_charges c on c.id=p.charge_id join cyber_private.service_requests")?{rowCount:1,rows:[payment]}:{rowCount:0,rows:[]},connect:async()=>({query:async()=>({rowCount:1,rows:[]}),release(){}})};
 const d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:[]}),env:{},resolveCentralPaystackAccount:async()=>({accountId:"central-account-1",displayName:"Barkalmo Main",credentials:{secretKey:"test-secret"}}),fetchImpl:async()=>({ok:true,json:async()=>({status:true,data:{status:"success",reference:"pay-ref",amount:12500,currency:"KES",id:778}})}),recordDepartmentServicePayment:async()=>({recorded:false})});
 const r=await d({id:"hybrid-cyber-payment-verify"},req({subject:"acct-3"},"POST","/api/hybrid-cyber/payments/verify",{reference:"pay-ref"}));
 assert.equal(r.status,503);assert.equal((await r.json()).error.code,"DEPARTMENT_PAYMENT_SYNC_PENDING");
});

test("legacy Cyber payments without a pinned provider account fail closed",async()=>{
 const payment={id:"legacy-row",request_id:"legacy-request",amount:125,currency:"KES",status:"pending",provider_account_id:null,customer_account_id:"acct-legacy",guest_token_hash:null,payment_status:"awaiting_payment",assigned_operator_id:null,service_key:"document-support",service_reference:"HC-LEGACY",service_name:"Document support"};
 let providerCalls=0,networkCalls=0;
 const pool={query:async(sql)=>sql.includes("from cyber_private.service_payments p left join cyber_private.service_request_charges c on c.id=p.charge_id join cyber_private.service_requests")?{rowCount:1,rows:[payment]}:{rowCount:0,rows:[]},connect:async()=>{throw new Error("must not begin a payment transaction");}};
 const d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:[]}),env:{PAYSTACK_SECRET_KEY:"legacy-secret"},resolveCentralPaystackAccount:async()=>{providerCalls++;return {accountId:"new-default",credentials:{secretKey:"new-secret"}};},fetchImpl:async()=>{networkCalls++;throw new Error("must not contact Paystack");}});
 const r=await d({id:"hybrid-cyber-payment-verify"},req({subject:"acct-legacy"},"POST","/api/hybrid-cyber/payments/verify",{reference:"legacy-ref"}));
 assert.equal(r.status,409);assert.equal((await r.json()).error.code,"PAYMENT_ACCOUNT_UNLINKED");assert.equal(providerCalls,0);assert.equal(networkCalls,0);
});
test("Cyber webhook rejects a signature that does not match the pinned account",async()=>{
 const payment={id:"pay-row",request_id:"request-4",amount:125,currency:"KES",status:"pending",provider_account_id:"original-account",customer_account_id:"acct-4",service_key:"document-support",service_reference:"HC-4",service_name:"Document support"};
 let transactionStarted=false;
 const pool={query:async(sql)=>sql.includes("from cyber_private.service_payments p left join cyber_private.service_request_charges c on c.id=p.charge_id join cyber_private.service_requests")?{rowCount:1,rows:[payment]}:{rowCount:0,rows:[]},connect:async()=>{transactionStarted=true;throw new Error("must not commit invalid webhook");}};
 const d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:[]}),resolveCentralPaystackAccount:async({accountId})=>({accountId,credentials:{secretKey:"original-secret"}})});
 const raw=Buffer.from(JSON.stringify({event:"charge.success",data:{status:"success",reference:"pay-ref",amount:12500,currency:"KES",id:781}}));
 const r=await d({id:"hybrid-cyber-paystack-webhook"},{method:"POST",pathname:"/api/public/hybrid-cyber/paystack-webhook",identity:null,headers:new Headers({"x-paystack-signature":"invalid-signature"}),body:new Uint8Array(raw)});
 assert.equal(r.status,401);assert.equal((await r.json()).error.code,"INVALID_WEBHOOK_SIGNATURE");assert.equal(transactionStarted,false);
});

test("Cyber payment initialization uses the central account and stores its account ID",async()=>{
 const calls=[];let authorization=null;
 const pool={query:async(sql,values=[])=>{
  calls.push({sql,values});
  if(sql.includes("from cyber_private.service_requests r join cyber_private.service_options"))return {rowCount:1,rows:[{id:"7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",reference:"HC-INIT",customer_account_id:"acct-init",guest_email:null,guest_token_hash:null,payment_status:"awaiting_payment",payment_amount:125,payment_currency:"KES",option_name:"Document support"}]};
  if(sql.includes("from billing_private.payment_provider_settings"))return {rowCount:1,rows:[{enabled:true,configuration:{accountName:"Legacy display"}}]};
  if(sql.startsWith("insert into cyber_private.service_payments"))return {rowCount:1,rows:[{id:"payment-init"}]};
  if(sql.includes("from identity_private.accounts"))return {rowCount:1,rows:[{email:"customer@example.com"}]};
  return {rowCount:1,rows:[]};
 },connect:async()=>{throw new Error("initialization does not need a transaction client");}};
 const d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:[]}),env:{PAYSTACK_SECRET_KEY:"must-not-be-used"},resolveCentralPaystackAccount:async args=>{assert.deepEqual(args,{currency:"KES"});return {accountId:"central-account-2",displayName:"Barkalmo Main",credentials:{secretKey:"central-secret"}};},fetchImpl:async(_url,options)=>{authorization=options.headers.authorization;return {ok:true,json:async()=>({status:true,data:{reference:"provider-ref",id:991,status:"pending"}})};}});
 const r=await d({id:"hybrid-cyber-payment-initialize"},req({subject:"acct-init"},"POST","/api/hybrid-cyber/payments/initialize",{requestId:"7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",phone:"0712345678"}));
 assert.equal(r.status,201);assert.equal(authorization,"Bearer central-secret");
 const insert=calls.find(x=>x.sql.startsWith("insert into cyber_private.service_payments"));
 assert.match(insert.sql,/provider_account_id/);assert.ok(insert.values.includes("central-account-2"));
 assert.equal((await r.json()).data.accountName,"Barkalmo Main");
});

test("Cyber upload finalization scans private Supabase bytes with the shared Bouncer runtime",async()=>{
 const uploadId="7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",updates=[],scanned=[],fetches=[];
 const pool={query:async(sql,values=[])=>{
  if(sql.includes("from cyber_private.service_request_uploads u join cyber_private.service_requests r"))return {rowCount:1,rows:[{id:uploadId,request_id:"request-1",storage_key:"requests/request-1/document.pdf",scan_status:"pending",mime_type:"application/pdf",size_bytes:3,customer_account_id:"acct-1",guest_token_hash:null}]};
  if(sql.startsWith("update cyber_private.service_request_uploads")){updates.push(values);return {rowCount:1,rows:[]};}
  return {rowCount:0,rows:[]};
 },connect:async()=>({query:async()=>({rowCount:0,rows:[]}),release(){}})};
 const d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:[]}),env:{SUPABASE_URL:"https://storage.example.test",SUPABASE_SERVICE_ROLE_KEY:"service-role"},scanner:{scan:async input=>{scanned.push(input);return {clean:true,reason:"clean"};}},fetchImpl:async(url,options)=>{fetches.push({url,method:options.method});if(options.method==="HEAD")return {ok:true};if(options.method==="GET")return {ok:true,arrayBuffer:async()=>Uint8Array.from([1,2,3]).buffer};throw new Error("Unexpected storage request");}});
 const r=await d({id:"hybrid-cyber-customer-create"},req({subject:"acct-1"},"POST","/api/hybrid-cyber/requests",{uploadFinalize:true,uploadId}));
 assert.equal(r.status,200);assert.equal((await r.json()).data.scanStatus,"clean");
 assert.equal(scanned.length,1);assert.equal(scanned[0].objectKey,"requests/request-1/document.pdf");assert.equal(scanned[0].contentType,"application/pdf");assert.equal(scanned[0].sizeBytes,3);assert.deepEqual([...scanned[0].bytes],[1,2,3]);
 assert.deepEqual(updates,[[uploadId,"clean"]]);assert.deepEqual(fetches.map(x=>x.method),["HEAD","GET"]);
});

test("Cyber customer uploads reject files larger than the shared Bouncer scanner limit",async()=>{
 const d=createHybridCyberDispatch({pool:fixture(),resolveAccess:async()=>({capabilities:[]}),env:{SUPABASE_URL:"https://storage.example.test",SUPABASE_SERVICE_ROLE_KEY:"service-role"}});
 const r=await d({id:"hybrid-cyber-customer-create"},req({subject:"acct-1"},"POST","/api/hybrid-cyber/requests",{uploadInit:true,requestId:"7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",file:{name:"large.pdf",type:"application/pdf",size:8388609}}));
 assert.equal(r.status,400);assert.equal((await r.json()).error.code,"INVALID_UPLOAD");
});

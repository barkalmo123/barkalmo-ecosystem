import test from "node:test";
import assert from "node:assert/strict";
import {createMerchantFulfilmentDispatch} from "../src/commerce/merchant-fulfilment-http.js";
import {createMerchantPaymentReviewDispatch} from "../src/commerce/merchant-payment-review-http.js";
import {createCommercePaymentAdminDispatch} from "../src/commerce/commerce-payment-admin-http.js";
import {createMerchantOnboardingDispatch} from "../src/commerce/merchant-onboarding-http.js";
import {ecosystemRoutes,ecosystemDispatcherMap,validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";

const route={id:"merchant-fulfilment-settings",productId:"business-eshops"};
const req=(method,pathname,body,identity={subject:"merchant-1"},search="")=>({method,pathname,body:body===undefined?null:new TextEncoder().encode(JSON.stringify(body)),identity,requestId:"req-123456",search});
const json=async response=>({status:response.status,body:await response.json()});

test("merchant fulfilment and admin payment review routes are registered",()=>{
 assert.deepEqual(validateEcosystemRoutes(),[]);
 assert.equal(ecosystemDispatcherMap["merchant-fulfilment-settings"],"merchantFulfilment");
 assert.equal(ecosystemDispatcherMap["commerce-merchant-payment-account-review"],"commerceMerchantPaymentReview");
 assert.ok(ecosystemRoutes.some(x=>x.id==="merchant-fulfilment-settings"));
 assert.ok(ecosystemRoutes.some(x=>x.id==="commerce-merchant-payment-account-review"));
});

test("merchant fulfilment settings require an authenticated identity",async()=>{
 const dispatch=createMerchantFulfilmentDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>({query:async()=>({rows:[]}),release(){}})}});
 const out=await json(await dispatch(route,req("GET","/v1/merchant/fulfilment-policies",undefined,null,"?tenantId=tenant-1")));
 assert.equal(out.status,401);
});

test("merchant shipping zone writes require tenant ownership and create a saved zone",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select t.tenant_id,t.default_currency"))return {rows:[{tenant_id:"tenant-1",default_currency:"KES"}]};if(sql.includes("select shipping_profile_id"))return {rows:[]};if(sql.includes("select shipping_zone_id"))return {rows:[]};if(sql.includes("returning shipping_zone_id"))return {rows:[{shippingZoneId:"zone-1",zoneName:"Kenya",countries:["KE"],rateMinor:25000,currency:"KES",freeShippingThresholdMinor:null}]};return {rows:[]};},release(){}};
 const pool={query:async()=>({rows:[]}),connect:async()=>client};
 let n=0;const dispatch=createMerchantFulfilmentDispatch({pool,idFactory:()=>("id-"+(++n))});
 const out=await json(await dispatch(route,req("POST","/v1/merchant/fulfilment-policies/shipping-zones",{tenantId:"tenant-1",zoneName:"Kenya",countries:["KE"],rateMinor:25000,currency:"KES",reason:"Approved delivery fee"})));
 assert.equal(out.status,201);
 assert.equal(out.body.data.shippingZone.shippingZoneId,"zone-1");
 assert.ok(statements.includes("commit"));
});

test("merchant tax policy rejects unregistered businesses with a non-zero rate",async()=>{
 const dispatch=createMerchantFulfilmentDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>({query:async()=>({rows:[]}),release(){}})}});
 const out=await json(await dispatch(route,req("POST","/v1/merchant/fulfilment-policies/tax",{tenantId:"tenant-1",countryCode:"KE",currency:"KES",taxRegistered:false,taxName:"VAT",ratePercent:16,reason:"Tax settings approved"})));
 assert.equal(out.status,400);
 assert.equal(out.body.error.code,"TAX_RATE_CONFLICT");
});

test("admin payment account review verifies and enables only after a recorded reference",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select payment_account_id,tenant_id,method"))return {rows:[{payment_account_id:"account-1",tenant_id:"tenant-1",method:"daraja_stk",status:"configured",enabled:false,credentials_ciphertext:"encrypted"}]};if(sql.includes("returning payment_account_id as"))return {rows:[{paymentAccountId:"account-1",tenantId:"tenant-1",method:"daraja_stk",status:"verified",enabled:true,verifiedAt:"now",verificationReference:"test-123"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantPaymentReviewDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const out=await json(await dispatch({id:"commerce-merchant-payment-account-review",productId:"admin"},req("PATCH","/v1/admin/commerce/merchant-payment-accounts/account-1",{action:"verify",verificationReference:"test-123",verificationNotes:"Successful provider test",reason:"Daraja test payment checked",enable:true},{subject:"admin-1"})));
 assert.equal(out.status,200);assert.equal(out.body.data.paymentAccount.enabled,true);assert.ok(statements.includes("commit"));
});

test("admin cannot verify Daraja without stored credentials",async()=>{
 const client={query:async(sql)=>sql.includes("select payment_account_id,tenant_id,method")?{rows:[{payment_account_id:"account-1",tenant_id:"tenant-1",method:"daraja_stk",status:"configured",enabled:false,credentials_ciphertext:null}]}:{rows:[]},release(){}};
 const dispatch=createMerchantPaymentReviewDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const out=await json(await dispatch({id:"commerce-merchant-payment-account-review",productId:"admin"},req("PATCH","/v1/admin/commerce/merchant-payment-accounts/account-1",{action:"verify",verificationReference:"test-123",verificationNotes:"Provider test",reason:"Provider credential verification review",enable:true},{subject:"admin-1"})));
 assert.equal(out.status,400);assert.equal(out.body.error.code,"DARAJA_CREDENTIALS_MISSING");
});

const paymentSettingsRow={module_id:"payment_collection",display_name:"Payment collection",enabled:false,currency:"KES",service_amount_minor:10000,minimum_amount_minor:1000,maximum_amount_minor:100000,platform_fee_bps:0,provider_methods:["mpesa"],provider_status:"pending-verification",provider_reference:null,provider_verified_at:null,admin_approval_required:true,automatic_release_enabled:false,version:1,updated_at:"now"};
function paymentSettingsRequest(body){return req("PATCH","/v1/admin/payments/modules/payment_collection",body,{subject:"admin-1"});}
test("payment module cannot be enabled before provider verification",async()=>{
 const statements=[];const client={query:async sql=>{statements.push(sql);if(sql.includes("where module_id=$1 for update"))return {rows:[{...paymentSettingsRow}]};return {rows:[]};},release(){}};
 const dispatch=createCommercePaymentAdminDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const out=await json(await dispatch({id:"commerce-payment-module-settings",productId:"admin"},paymentSettingsRequest({expectedVersion:1,reason:"Enable service payment collection",enabled:true,providerMethods:["mpesa"],providerReference:"merchant-account-123"})));
 assert.equal(out.status,409);assert.equal(out.body.error.code,"PROVIDER_NOT_VERIFIED");assert.ok(statements.includes("rollback"));
});
test("payment module amount limits must remain internally consistent",async()=>{
 const client={query:async sql=>sql.includes("where module_id=$1 for update")?{rows:[{...paymentSettingsRow,provider_status:"verified"}]}:{rows:[]},release(){}};
 const dispatch=createCommercePaymentAdminDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const out=await json(await dispatch({id:"commerce-payment-module-settings",productId:"admin"},paymentSettingsRequest({expectedVersion:1,reason:"Adjust service amount limits",minimumAmountMinor:200000,maximumAmountMinor:100000})));
 assert.equal(out.status,400);assert.equal(out.body.error.code,"INVALID_AMOUNT_RANGE");
});

test("merchant tax policy and its audit record commit atomically",async()=>{
 const statements=[];const client={query:async sql=>{statements.push(sql);if(sql.includes("insert into commerce.merchant_tax_policies"))return {rows:[{taxPolicyId:"tax-1",countryCode:"KE",currency:"KES",taxRegistrationStatus:"registered",taxName:"VAT",rateBasisPoints:1600,applyToShipping:false,status:"active"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantFulfilmentDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const out=await json(await dispatch(route,req("POST","/v1/merchant/fulfilment-policies/tax",{tenantId:"tenant-1",countryCode:"KE",currency:"KES",taxRegistered:true,taxName:"VAT",ratePercent:16,reason:"Confirmed tax registration"})));
 assert.equal(out.status,200);assert.ok(statements.some(x=>x.includes("insert into commerce.merchant_audit_events")));assert.ok(statements.includes("commit"));
});

test("automatic payouts cannot release while the payout module is disabled",async()=>{
 const row={...paymentSettingsRow,module_id:"automatic_payouts",provider_status:"verified",provider_reference:"payout-provider-1",provider_methods:["paystack"],enabled:false};
 const client={query:async sql=>sql.includes("where module_id=$1 for update")?{rows:[row]}:{rows:[]},release(){}};
 const dispatch=createCommercePaymentAdminDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const out=await json(await dispatch({id:"commerce-payment-module-settings",productId:"admin"},req("PATCH","/v1/admin/payments/modules/automatic_payouts",{expectedVersion:1,reason:"Enable automatic payout release",automaticReleaseEnabled:true},{subject:"admin-1"})));
 assert.equal(out.status,409);assert.equal(out.body.error.code,"PAYMENT_MODULE_DISABLED");
});

const onboardingRoute={id:"merchant-onboarding-api",productId:"business-eshops"};
test("merchant application immediately reserves a unique email-based Barkalmo shop URL",async()=>{
 const statements=[];const pool={query:async(sql,values)=>{statements.push({sql,values});if(sql.includes("where applicant_account_id=$1"))return {rows:[]};if(sql.includes("select 1 from commerce.merchant_applications"))return {rows:[]};if(sql.includes("insert into commerce.merchant_applications"))return {rows:[{applicationId:"app-abcdef",businessName:"Kiti Market",preferredSubdomain:"ktixz",status:"submitted",submittedAt:"now"}]};return {rows:[]};}};
 const dispatch=createMerchantOnboardingDispatch({pool,idFactory:()=>"app-abcdef"});
 const out=await json(await dispatch(onboardingRoute,req("POST","/v1/merchant/applications",{businessName:"Kiti Market",businessType:"sole-proprietor",countryCode:"KE",contactEmail:"KtiXz@example.com",contactPhone:"+254700000000",description:"Retail business"})));
 assert.equal(out.status,201);assert.equal(out.body.data.storeUrl,"https://ktixz.barkalmo.co.ke");assert.equal(out.body.data.application.preferredSubdomain,"ktixz");
 const insert=statements.find(x=>x.sql.includes("insert into commerce.merchant_applications"));assert.equal(insert.values[8],"ktixz");
});
test("merchant application rejects an explicitly requested shop URL already reserved",async()=>{
 const pool={query:async sql=>{if(sql.includes("where applicant_account_id=$1"))return {rows:[]};if(sql.includes("select 1 from commerce.merchant_applications"))return {rows:[{exists:1}]};return {rows:[]};}};
 const dispatch=createMerchantOnboardingDispatch({pool,idFactory:()=>"app-abcdef"});
 const out=await json(await dispatch(onboardingRoute,req("POST","/v1/merchant/applications",{businessName:"Another Shop",businessType:"sole-proprietor",countryCode:"KE",contactEmail:"owner@example.com",contactPhone:"+254700000001",preferredSubdomain:"ktixz"})));
 assert.equal(out.status,409);assert.equal(out.body.error.code,"SUBDOMAIN_UNAVAILABLE");
});
test("merchant application adds a deterministic suffix when an automatic email handle is already taken",async()=>{
 let collisionChecks=0;const pool={query:async(sql)=>{if(sql.includes("where applicant_account_id=$1"))return {rows:[]};if(sql.includes("select 1 from commerce.merchant_applications"))return {rows:++collisionChecks===1?[{exists:1}]:[]};if(sql.includes("insert into commerce.merchant_applications"))return {rows:[{applicationId:"app-abcdef",businessName:"Kiti Market",preferredSubdomain:"ktixz-abcdef",status:"submitted",submittedAt:"now"}]};return {rows:[]};}};
 const dispatch=createMerchantOnboardingDispatch({pool,idFactory:()=>"app-abcdef"});
 const out=await json(await dispatch(onboardingRoute,req("POST","/v1/merchant/applications",{businessName:"Kiti Market",businessType:"sole-proprietor",countryCode:"KE",contactEmail:"KtiXz@example.com",contactPhone:"+254700000002"})));
 assert.equal(out.status,201);assert.equal(out.body.data.storeUrl,"https://ktixz-abcdef.barkalmo.co.ke");
});


test("merchant cannot move an unpaid order into fulfilment",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select o.order_id,o.tenant_id,o.payment_status,o.fulfilment_status"))return {rows:[{order_id:"order-1",tenant_id:"tenant-1",payment_status:"pending",fulfilment_status:"new"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantFulfilmentDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const out=await json(await dispatch(route,req("PATCH","/v1/merchant/orders/order-1/fulfilment",{fulfilmentStatus:"processing",reason:"Begin order preparation after payment check"})));
 assert.equal(out.status,409);
 assert.equal(out.body.error.code,"PAYMENT_NOT_CONFIRMED");
 assert.ok(statements.includes("rollback"));
 assert.ok(!statements.some(x=>x.includes("update commerce.orders set fulfilment_status")));
});

test("merchant fulfilment transition checks order ownership before updating",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select o.order_id,o.tenant_id,o.payment_status,o.fulfilment_status"))return {rows:[{order_id:"order-1",tenant_id:"tenant-1",payment_status:"paid",fulfilment_status:"new"}]};if(sql.includes("returning order_id as"))return {rows:[{orderId:"order-1",paymentStatus:"paid",fulfilmentStatus:"processing"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantFulfilmentDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const out=await json(await dispatch(route,req("PATCH","/v1/merchant/orders/order-1/fulfilment",{fulfilmentStatus:"processing",reason:"Payment verified; prepare this order"})));
 assert.equal(out.status,200);
 assert.equal(out.body.data.order.fulfilmentStatus,"processing");
 const lookup=statements.find(x=>x.includes("select o.order_id,o.tenant_id,o.payment_status,o.fulfilment_status"));
 assert.match(lookup,/owner_account_id=\$2/);
 assert.match(lookup,/merchant_memberships/);
 assert.ok(statements.includes("commit"));
});

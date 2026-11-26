import test from "node:test";
import assert from "node:assert/strict";
import {createCustomerNotificationPreferencesDispatch} from "../src/commerce/customer-notification-preferences-http.js";
const request=(method,body,subject="customer-1")=>({method,pathname:"/v1/customer/notification-preferences",identity:{subject},body:new TextEncoder().encode(JSON.stringify(body)),requestId:"request-123"});
test("notification preferences are account scoped and default to opt-out",async()=>{
 let values;
 const pool={query:async(sql,args)=>{values=args;return{rows:[]};}};
 const dispatch=createCustomerNotificationPreferencesDispatch({pool});
 const response=await dispatch({id:"customer-commerce-api"},request("GET"));
 assert.equal(response.status,200);const data=(await response.json()).data;
 assert.equal(data.preferences.marketingEmailEnabled,false);assert.equal(data.preferences.smsEnabled,false);assert.equal(data.transactionalEmailEnabled,true);assert.equal(values[0],"customer-1");
});
test("notification preferences save optional channels and preserve essential email",async()=>{
 let values;
 const pool={query:async(sql,args)=>{values=args;return{rows:[{marketingEmailEnabled:true,smsEnabled:true,whatsappEnabled:false,phoneE164:"+254712345678",updatedAt:"2026-11-27T00:00:00Z"}]};}};
 const dispatch=createCustomerNotificationPreferencesDispatch({pool});
 const response=await dispatch({id:"customer-commerce-api"},request("PATCH",{marketingEmailEnabled:true,smsEnabled:true,whatsappEnabled:false,phoneE164:"+254712345678"}));
 assert.equal(response.status,200);assert.equal(values[0],"customer-1");assert.equal(values[2],true);
 const data=(await response.json()).data;assert.equal(data.transactionalEmailEnabled,true);assert.equal(data.preferences.smsEnabled,true);assert.equal(data.channels.sms,false);
});
test("SMS and WhatsApp opt-in require a valid international phone number",async()=>{
 const dispatch=createCustomerNotificationPreferencesDispatch({pool:{query:async()=>({rows:[]})}});
 const missing=await dispatch({id:"customer-commerce-api"},request("PATCH",{marketingEmailEnabled:false,smsEnabled:true,whatsappEnabled:false,phoneE164:""}));
 assert.equal(missing.status,400);assert.equal((await missing.json()).error.code,"PHONE_REQUIRED");
 const invalid=await dispatch({id:"customer-commerce-api"},request("PATCH",{marketingEmailEnabled:false,smsEnabled:false,whatsappEnabled:false,phoneE164:"0712345678"}));
 assert.equal(invalid.status,400);assert.equal((await invalid.json()).error.code,"INVALID_PHONE");
});
test("notification preferences reject missing authentication",async()=>{
 const dispatch=createCustomerNotificationPreferencesDispatch({pool:{query:async()=>({rows:[]})}});
 const response=await dispatch({id:"customer-commerce-api"},request("GET",{},null));
 assert.equal(response.status,401);
});

import test from "node:test";
import assert from "node:assert/strict";
import {createPaymentProviderSettingsDispatch} from "../src/billing/payment-provider-settings-http.js";
function fixture(){
 const calls=[];
 const client={async query(sql,params=[]){
  calls.push({sql,params});
  if(sql.startsWith("select * from billing_private.payment_provider_settings"))return {rows:[{provider_key:"mpesa_till",configuration:{tillNumber:null,accountName:null,tillType:"buy_goods",paybillAccount:null},enabled:false}]};
  if(sql.startsWith("select preference_value"))return {rows:[{preference_value:"paystack"}]};
  return {rows:[]};
 },release(){calls.push({sql:"release",params:[]})}};
 const pool={calls,query:async()=>({rows:[]}),connect:async()=>client};
 return pool;
}
const request=body=>({method:"PATCH",body:new TextEncoder().encode(JSON.stringify(body)),identity:{subject:"00000000-0000-4000-8000-000000000001"}});
const access=async()=>({capabilities:["admin:products:manage"]});
test("M-Pesa remains inactive when administrator saves provider choice without Till details",async()=>{
 const pool=fixture(),dispatch=createPaymentProviderSettingsDispatch({pool,resolveAccess:access});
 const response=await dispatch({},request({selectedProvider:"paystack",mpesaTill:{tillNumber:"",accountName:"",tillType:"buy_goods",paybillAccount:"",enabled:false},reason:"Initial shared provider setup"}));
 assert.equal(response.status,200);
 const update=pool.calls.find(c=>c.sql.startsWith("update billing_private.payment_provider_settings"));
 assert.equal(update.params[1],false);
 assert.equal(pool.calls.some(c=>typeof c.sql==="string"&&c.sql.toLowerCase()==="commit"),true);
});
test("M-Pesa cannot be activated before required details are supplied",async()=>{
 const pool=fixture(),dispatch=createPaymentProviderSettingsDispatch({pool,resolveAccess:access});
 const response=await dispatch({},request({selectedProvider:"mpesa_till",mpesaTill:{tillNumber:"",accountName:"",tillType:"buy_goods",paybillAccount:"",enabled:true},reason:"Attempt activation without details"}));
 assert.equal(response.status,409);
 assert.equal((await response.json()).error.code,"TILL_DETAILS_REQUIRED");
 assert.equal(pool.calls.some(c=>c.sql==="commit"),false);
 assert.equal(pool.calls.some(c=>typeof c.sql==="string"&&c.sql.toLowerCase()==="rollback"),true);
});
test("payment settings require administrator capability",async()=>{
 const dispatch=createPaymentProviderSettingsDispatch({pool:fixture(),resolveAccess:async()=>({capabilities:[]})});
 const response=await dispatch({},request({selectedProvider:"paystack",reason:"No permission"}));
 assert.equal(response.status,403);
});

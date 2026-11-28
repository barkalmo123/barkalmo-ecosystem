import test from "node:test";
import assert from "node:assert/strict";
import {createCustomerCareDispatch} from "../src/support/customer-care-http.js";

const accountId="11111111-1111-4111-8111-111111111111";
const caseId="22222222-2222-4222-8222-222222222222";
const createdAt="2026-11-28T12:00:00.000Z";
function request(body,{identity=null}={}){
 return {method:"POST",pathname:"/api/customer-care/cases",body:new TextEncoder().encode(JSON.stringify(body)),identity,requestId:"customer-care-test"};
}
function setup(){
 const calls=[];
 const pool={query:async(sql,values=[])=>{
  calls.push({sql,values});
  if(sql.includes("insert into support_private.cases"))return {rowCount:1,rows:[{id:caseId,reference:"BK-1234567890",status:"open",moduleKey:values[5],createdAt}]};
  return {rowCount:1,rows:[]};
 }};
 return {dispatch:createCustomerCareDispatch({pool,resolveAccess:async()=>({capabilities:[]})}),calls};
}
test("accepts a guest request for any registered public service and returns a one-time tracking token",async()=>{
 const {dispatch,calls}=setup();
 const response=await dispatch({id:"customer-care-case-create"},request({
  customerName:"Test Customer",email:"customer@example.com",moduleKey:"portfolio-builder",
  subject:"Portfolio support",message:"I need help publishing my portfolio."
 }));
 const result=await response.json();
 assert.equal(response.status,201);
 assert.equal(result.data.moduleKey,"portfolio-builder");
 assert.match(result.data.guestTrackingToken,/^[A-Za-z0-9_-]{40,}$/);
 const insert=calls.find(call=>call.sql.includes("insert into support_private.cases"));
 assert.ok(insert);
 assert.equal(insert.values[5],"portfolio-builder");
 assert.notEqual(insert.values[4],result.data.guestTrackingToken);
 assert.match(insert.values[4],/^[a-f0-9]{64}$/);
});
test("accepts an authenticated customer request without creating guest credentials",async()=>{
 const {dispatch,calls}=setup();
 const response=await dispatch({id:"customer-care-case-create"},request({
  moduleKey:"academy",subject:"Course enquiry",message:"Please share course details."
 },{identity:{subject:accountId}}));
 const result=await response.json();
 assert.equal(response.status,201);
 assert.equal(result.data.moduleKey,"academy");
 assert.equal(result.data.guestTrackingToken,undefined);
 const insert=calls.find(call=>call.sql.includes("insert into support_private.cases"));
 assert.equal(insert.values[0],accountId);
 assert.equal(insert.values[4],null);
});
test("rejects malformed service identifiers before writing a support case",async()=>{
 const {dispatch,calls}=setup();
 const response=await dispatch({id:"customer-care-case-create"},request({
  customerName:"Test Customer",phone:"+254700000000",moduleKey:"not a valid module",
  subject:"Help",message:"Please help."
 }));
 const result=await response.json();
 assert.equal(response.status,400);
 assert.equal(result.error.code,"INVALID_MODULE");
 assert.equal(calls.length,0);
});
test("requires guest contact details before creating a case",async()=>{
 const {dispatch,calls}=setup();
 const response=await dispatch({id:"customer-care-case-create"},request({
  moduleKey:"general",subject:"Help",message:"Please help."
 }));
 const result=await response.json();
 assert.equal(response.status,400);
 assert.equal(result.error.code,"CONTACT_REQUIRED");
 assert.equal(calls.length,0);
});

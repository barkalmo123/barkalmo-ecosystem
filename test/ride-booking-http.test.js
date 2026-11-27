import test from "node:test";
import assert from "node:assert/strict";
import {createRideBookingDispatch} from "../src/ride/ride-booking-http.js";
const id="11111111-1111-4111-8111-111111111111";
function request(path,method,identity,body){return {pathname:path,method,identity:identity?{subject:identity}:undefined,body:new TextEncoder().encode(JSON.stringify(body??{}))};}
function harness({capabilities=[]}={}){
 const calls=[];const pool={
  query:async(sql,args)=>{calls.push({sql,args});if(sql.includes("from ride_private.ride_requests where ride_id=$1 and customer_account_id=$2"))return {rows:[]};return {rows:[]};},
  connect:async()=>({query:async(sql,args)=>{calls.push({sql,args});if(sql.startsWith("insert into ride_private.ride_requests"))return {rows:[{rideId:id,status:"requested",pickupLabel:"A",destinationLabel:"B",passengerCount:1,currency:"KES"}]};return {rows:[]};},release(){}})
 };
 return {dispatch:createRideBookingDispatch({pool,resolveAccess:async()=>({capabilities}),idFactory:()=>id}),calls};
}
test("ride request requires authentication",async()=>{const {dispatch}=harness();const response=await dispatch({},request("/api/rides","POST",null,{pickupLabel:"A",destinationLabel:"B"}));assert.equal(response.status,401);});
test("ride request validates pickup and destination",async()=>{const {dispatch}=harness();const response=await dispatch({},request("/api/rides","POST","customer",{pickupLabel:"A",destinationLabel:"B"}));assert.equal(response.status,400);});
test("ride request is persisted without trusting client fare or distance",async()=>{const {dispatch,calls}=harness();const response=await dispatch({},request("/api/rides","POST","customer",{pickupLabel:"Westlands",destinationLabel:"CBD",passengerCount:2,distanceKm:999,fareAmount:1}));const body=await response.json();assert.equal(response.status,201);assert.equal(body.data.fareStatus,"awaiting_route_and_admin_pricing");assert.equal(body.data.paymentEnabled,false);assert.equal(calls.some(x=>x.sql.includes("insert into ride_private.ride_events")),true);assert.equal(calls.some(x=>x.sql.includes("distanceKm")),false);});
test("ride management is capability protected",async()=>{const {dispatch}=harness();const response=await dispatch({},request("/api/admin/rides","GET","customer"));assert.equal(response.status,403);});
\ntest("customer GPS projection is limited to active assigned trips",async()=>{const {dispatch,calls}=harness();await dispatch({},request("/api/rides/"+id,"GET","customer"));const query=calls.find(x=>x.sql.includes("from ride_private.ride_requests r left join ride_private.driver_profiles"));assert.ok(query);assert.match(query.sql,/r\.status in \(\x27assigned\x27,\x27accepted\x27,\x27driver_arriving\x27,\x27in_progress\x27\)/);assert.match(query.sql,/location_updated_at > now\(\)-interval \x272 minutes\x27/);});\n
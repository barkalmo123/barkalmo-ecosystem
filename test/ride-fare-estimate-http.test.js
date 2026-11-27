import test from "node:test";
import assert from "node:assert/strict";
import {createRideBookingDispatch} from "../src/ride/ride-booking-http.js";
const rideId="11111111-1111-4111-8111-111111111111";
const pricing=[
 {service_key:"ride.booking-base",pricing_mode:"fixed",amount:100,currency:"KES",active:true},
 {service_key:"ride.minimum-fare",pricing_mode:"fixed",amount:150,currency:"KES",active:true},
 {service_key:"ride.per-kilometre",pricing_mode:"fixed",amount:50,currency:"KES",active:true},
 {service_key:"ride.waiting-minute",pricing_mode:"fixed",amount:5,currency:"KES",active:true}
];
function request(){return {pathname:"/api/rides/"+rideId+"/estimate",method:"POST",identity:{subject:"customer"},body:new TextEncoder().encode("{}")};}
function setup({provider,prices=pricing}={}){const pool={query:async(sql)=>sql.includes("from ride_private.ride_requests")?{rows:[{ride_id:rideId,pickup_latitude:-1.28,pickup_longitude:36.82,destination_latitude:-1.31,destination_longitude:36.92,status:"requested"}]}:sql.includes("billing_private.service_pricing")?{rows:prices}:{rows:[]},connect:async()=>({query:async()=>({rows:[]}),release(){}})};return createRideBookingDispatch({pool,resolveAccess:async()=>({capabilities:[]}),routeProvider:provider});}
test("fare estimate remains unavailable when routing is not configured",async()=>{const dispatch=setup();const response=await dispatch({},request());assert.equal(response.status,503);assert.equal((await response.json()).error.code,"ROUTING_PROVIDER_NOT_CONFIGURED");});
test("fare estimate uses provider road distance and central pricing only",async()=>{const dispatch=setup({provider:{configured:true,getDrivingRoute:async()=>({ok:true,distanceKm:10,durationMinutes:24,provider:"test"})}});const response=await dispatch({},request());const body=await response.json();assert.equal(response.status,200);assert.equal(body.data.route.distanceKm,10);assert.equal(body.data.fareEstimate.total,600);assert.equal(body.data.estimateOnly,true);assert.equal(body.data.paymentEnabled,false);});
test("fare estimate fails closed if central fare settings are incomplete",async()=>{const dispatch=setup({provider:{configured:true,getDrivingRoute:async()=>({ok:true,distanceKm:10,durationMinutes:24,provider:"test"})},prices:pricing.slice(0,3)});const response=await dispatch({},request());assert.equal(response.status,409);assert.equal((await response.json()).error.code,"RIDE_PRICING_NOT_CONFIGURED");});

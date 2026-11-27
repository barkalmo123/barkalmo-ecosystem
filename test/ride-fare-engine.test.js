import test from "node:test";
import assert from "node:assert/strict";
import {calculateRideFare,loadRideFarePricing,RIDE_FARE_PRICING_KEYS} from "../src/ride/fare-engine.js";
const pricing=(overrides={})=>[
 ["ride.booking-base",100],["ride.minimum-fare",150],["ride.per-kilometre",30],["ride.waiting-minute",5]
].map(([service_key,amount])=>({service_key,pricing_mode:"fixed",amount,currency:"KES",active:true,...overrides[service_key]}));
test("ride fare uses base, distance and waiting rates then applies minimum fare",()=>{
 const result=calculateRideFare({pricing:pricing(),distanceKm:2,waitingMinutes:3});
 assert.equal(result.ok,true);assert.equal(result.baseFare,100);assert.equal(result.distanceCharge,60);assert.equal(result.waitingCharge,15);assert.equal(result.total,175);
});
test("ride fare applies minimum fare when calculated subtotal is lower",()=>{
 const result=calculateRideFare({pricing:pricing(),distanceKm:0.5,waitingMinutes:0});
 assert.equal(result.total,150);assert.equal(result.minimumFareAdjustment,35);
});
test("ride fare fails closed when any component is unset or inactive",()=>{
 const rows=pricing();rows[2]={...rows[2],pricing_mode:"unset",amount:null};
 const result=calculateRideFare({pricing:rows,distanceKm:2});
 assert.equal(result.ok,false);assert.equal(result.code,"RIDE_PRICING_NOT_CONFIGURED");assert.deepEqual(result.missing,["ride.per-kilometre"]);
});
test("ride fare rejects mixed currencies",()=>{
 const rows=pricing({"ride.waiting-minute":{currency:"USD"}});
 assert.equal(calculateRideFare({pricing:rows,distanceKm:1}).code,"RIDE_PRICING_CURRENCY_MISMATCH");
});
test("ride fare rejects invalid distance or waiting quantities",()=>{
 assert.equal(calculateRideFare({pricing:pricing(),distanceKm:-1}).code,"INVALID_RIDE_QUANTITY");
 assert.equal(calculateRideFare({pricing:pricing(),distanceKm:1,waitingMinutes:Infinity}).code,"INVALID_RIDE_QUANTITY");
});
test("ride pricing loader reads only the central pricing catalogue keys",async()=>{
 let args;const pool={query:async(sql,values)=>{args=values;return {rows:pricing()};}};
 const rows=await loadRideFarePricing(pool);assert.equal(rows.length,4);assert.deepEqual(args[0],RIDE_FARE_PRICING_KEYS);
});

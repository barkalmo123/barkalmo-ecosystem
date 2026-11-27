import test from "node:test";
import assert from "node:assert/strict";
import {createRideDriverDispatch} from "../src/ride/ride-driver-http.js";
function req(path,method,subject,value){return {pathname:path,method,identity:subject?{subject}:undefined,body:new TextEncoder().encode(JSON.stringify(value??{}))};}
function make(){const calls=[];const pool={query:async(sql,args)=>{calls.push({sql,args});return {rows:[]};},connect:async()=>({query:async(sql,args)=>{calls.push({sql,args});return {rows:[]};},release(){}})};return {dispatch:createRideDriverDispatch({pool,resolveAccess:async()=>({capabilities:[]})}),calls};}
test("driver GPS rejects invalid coordinates",async()=>{const {dispatch,calls}=make();const r=await dispatch({},req("/api/driver/location","PATCH","driver",{latitude:91,longitude:36}));assert.equal(r.status,400);assert.equal(calls.length,0);});
test("driver GPS sharing requires approved online driver",async()=>{const {dispatch,calls}=make();const r=await dispatch({},req("/api/driver/location","PATCH","driver",{latitude:-1.28,longitude:36.82}));assert.equal(r.status,409);assert.match(calls[0].sql,/verification_status='approved'/);assert.match(calls[0].sql,/availability_status in \('available','busy'\)/);});

import test from "node:test";
import assert from "node:assert/strict";
import {createRideDriverDispatch} from "../src/ride/ride-driver-http.js";
function req(path,method,subject,value){return {pathname:path,method,identity:subject?{subject}:undefined,body:new TextEncoder().encode(JSON.stringify(value??{}))};}
function make({capabilities=[]}={}){const calls=[];const pool={query:async(sql,args)=>{calls.push({sql,args});if(sql.includes("from ride_private.driver_profiles where driver_account_id=$1"))return {rows:[]};return {rows:[]};},connect:async()=>({query:async(sql,args)=>{calls.push({sql,args});return {rows:[]};},release(){}})};return {dispatch:createRideDriverDispatch({pool,resolveAccess:async()=>({capabilities}),idFactory:()=>"11111111-1111-4111-8111-111111111111"}),calls};}
test("driver profile requires sign-in",async()=>{const {dispatch}=make();const r=await dispatch({},req("/api/driver/profile","GET",null));assert.equal(r.status,401);});
test("driver profile validates vehicle category",async()=>{const {dispatch}=make();const r=await dispatch({},req("/api/driver/profile","PUT","driver",{displayName:"Test Driver",phoneNumber:"0712345678",vehicleMakeModel:"Toyota",vehicleRegistration:"KAA123A",vehicleCategory:"spaceship"}));assert.equal(r.status,400);});
test("driver availability cannot be changed without approved profile",async()=>{const {dispatch}=make();const r=await dispatch({},req("/api/driver/availability","PATCH","driver",{status:"available"}));assert.equal(r.status,409);});
test("driver directory is admin protected",async()=>{const {dispatch}=make();const r=await dispatch({},req("/api/admin/drivers","GET","customer"));assert.equal(r.status,403);});

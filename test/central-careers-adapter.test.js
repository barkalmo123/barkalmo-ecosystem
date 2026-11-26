import test from "node:test";
import assert from "node:assert/strict";
import {createCentralCareersDispatcher} from "../src/careers/central-careers-adapter.js";
const id="123e4567-e89b-42d3-a456-426614174000";
const request=(overrides={})=>({method:"GET",pathname:"/api/careers/me/profile",identity:{subject:id},body:new Uint8Array(),...overrides});
test("central Careers adapter requires the shared transaction-capable pool",()=>{assert.throws(()=>createCentralCareersDispatcher(),/transaction-capable/);});
test("central Careers adapter refuses requests without a verified UUID subject",async()=>{const dispatch=createCentralCareersDispatcher({pool:{query:async()=>({rows:[]}),connect:async()=>({})}});const response=await dispatch({id:"careers-candidate-api"},request({identity:null}));assert.equal(response.status,401);});
test("central Careers profile endpoint returns an empty private profile for a new candidate",async()=>{const pool={query:async(sql)=>{assert.match(sql,/careers_private\.candidate_profiles/);return {rows:[]};},connect:async()=>({})};const dispatch=createCentralCareersDispatcher({pool});const response=await dispatch({id:"careers-candidate-api"},request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{data:{profile:{},version:0,updatedAt:null}});});
test("central Careers adapter rejects unsupported profile fields",async()=>{const pool={query:async()=>({rows:[{profile:{},version:0}]}),connect:async()=>({})};const dispatch=createCentralCareersDispatcher({pool});const response=await dispatch({id:"careers-candidate-api"},request({method:"PATCH",pathname:"/api/careers/me/profile",body:new TextEncoder().encode(JSON.stringify({expectedVersion:0,patch:{admin:true}}))}));assert.equal(response.status,400);});

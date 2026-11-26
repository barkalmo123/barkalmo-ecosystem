import test from "node:test";
import assert from "node:assert/strict";
import {startInvitationDeliveryLoop} from "../src/identity/invitation-delivery-loop.js";

test("invitation delivery loop runs once and stops without scheduling more work",async()=>{
 let calls=0;let resolveRun;
 const worker={runOnce:()=>{calls++;return new Promise(resolve=>{resolveRun=resolve;});}};
 const loop=startInvitationDeliveryLoop({worker,intervalMs:5000,logger:{info(){},error(){}}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls,1);
 const stopping=loop.stop();
 resolveRun({claimed:0,sent:0,failed:0});
 await stopping;
 assert.equal(calls,1);
});

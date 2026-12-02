import test from "node:test";
import assert from "node:assert/strict";
import {createInventoryReservationExpiryWorker} from "../src/commerce/inventory-reservation-expiry-worker.js";

test("expiry worker invokes the database's atomic bounded release function",async()=>{
 let call;
 const worker=createInventoryReservationExpiryWorker({pool:{query:async(sql,values)=>{call={sql,values};return{rows:[{expired_count:3}]};}},batchSize:25});
 assert.deepEqual(await worker.runOnce(),{expired:3,batchSize:25});
 assert.match(call.sql,/commerce\.release_expired_inventory_reservations\(\$1\)/);
 assert.deepEqual(call.values,[25]);
});
test("expiry worker rejects unsafe batch limits and invalid database results",async()=>{
 assert.throws(()=>createInventoryReservationExpiryWorker({pool:{query:async()=>({rows:[]})},batchSize:1001}));
 const worker=createInventoryReservationExpiryWorker({pool:{query:async()=>({rows:[{expired_count:-1}]})}});
 await assert.rejects(worker.runOnce(),{code:"INVALID_EXPIRY_RESULT"});
});

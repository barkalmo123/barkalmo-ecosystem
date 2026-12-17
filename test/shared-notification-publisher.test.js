import test from "node:test";
import assert from "node:assert/strict";
import {createSharedNotificationPublisher} from "../src/notifications/shared-notification-publisher.js";

test("shared publisher stores one in-app notice and one idempotent email intent",async()=>{
 const calls=[],client={query:async(sql,params=[])=>{calls.push({sql,params});if(sql.startsWith("insert into identity_private.notifications"))return{rows:[{notification_id:"11111111-1111-4111-8111-111111111111"}],rowCount:1};return{rows:[],rowCount:1};},release(){}};
 const publisher=createSharedNotificationPublisher({pool:{connect:async()=>client}});
 const result=await publisher.publish({accountId:"acct-1",productId:"investor-platform",eventType:"loan_application_status",eventId:"request-123",title:"Loan request received",body:"Your request is pending review.",variables:{status:"pending_review"}});
 assert.equal(result.notificationId,"11111111-1111-4111-8111-111111111111");
 assert.deepEqual(result.channels,["in-app","email"]);
 assert.ok(calls.some(call=>call.sql.startsWith("insert into identity_private.notifications")));
 assert.ok(calls.some(call=>call.sql.startsWith("insert into identity_private.notification_delivery_outbox")));
 assert.equal(calls.at(-1).sql,"commit");
});

test("shared publisher validates event identity and bounded message content",async()=>{
 const publisher=createSharedNotificationPublisher({pool:{connect:async()=>({query:async()=>({rows:[],rowCount:1}),release(){}})}});
 await assert.rejects(()=>publisher.publish({accountId:"",productId:"investor-platform",eventType:"event",eventId:"e",title:"Title",body:"Body"}),{code:"INVALID_NOTIFICATION_ACCOUNTID"});
});

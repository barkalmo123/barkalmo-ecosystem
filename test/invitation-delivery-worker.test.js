import test from "node:test";
import assert from "node:assert/strict";
import {createInvitationDeliveryWorker} from "../src/identity/invitation-delivery-worker.js";

test("invitation delivery links point to the built acceptance page and preserve the one-time token in the fragment",async()=>{
 const expiresAt="2026-11-29T10:00:00.000Z";
 const statements=[];
 const row={id:"outbox-1",invitation_id:"invite-1",account_id:"account-1",delivery_envelope:{sealed:true},attempts:0,expires_at:expiresAt,email:"person@example.com",display_name:"Example Person"};
 const client={async query(sql,values=[]){statements.push({sql,values});if(sql.includes("select o.id"))return {rows:[row]};return {rows:[]};},release(){}};
 const pool={async connect(){return client;}};
 let delivered;
 const worker=createInvitationDeliveryWorker({
  pool,
  sealer:{open:({envelope,accountId,invitationId})=>{assert.deepEqual(envelope,{sealed:true});assert.equal(accountId,"account-1");assert.equal(invitationId,"invite-1");return "a".repeat(43);}},
  sender:async message=>{delivered=message;},
  appUrl:"https://barkalmo.co.ke",
  digitalPathEnabled:true,
  clock:()=>new Date("2026-11-26T10:00:00.000Z")
 });
 const result=await worker.runOnce();
 assert.deepEqual(result,{claimed:1,sent:1,failed:0});
 const link=new URL(delivered.invitationUrl);
 assert.equal(link.pathname,"/digital/accept-invitation.html");
 assert.equal(new URLSearchParams(link.hash.slice(1)).get("token"),"a".repeat(43));
 assert.ok(statements.some(s=>s.sql.includes("set status='sent'")));
});

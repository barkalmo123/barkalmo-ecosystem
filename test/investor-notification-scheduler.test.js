import test from "node:test";
import assert from "node:assert/strict";
import {createInvestorNotificationScheduler} from "../src/investor-platform/investor-notification-scheduler.js";

test("queues upcoming and overdue repayment notices with stable event identities",async()=>{
 const now=new Date("2027-01-01T12:00:00.000Z"),published=[];
 const pool={query:async(sql,params)=>({rows:[
  {id:"inst-1",accountId:"acct-1",installmentNumber:1,dueAt:"2027-01-05T00:00:00.000Z",amountMinor:"12000",currency:"KES",loanId:"loan-1"},
  {id:"inst-2",accountId:"acct-2",installmentNumber:2,dueAt:"2026-12-28T00:00:00.000Z",amountMinor:"9000",currency:"KES",loanId:"loan-2"}
 ],rowCount:2})};
 const scheduler=createInvestorNotificationScheduler({pool,clock:()=>now,publishNotification:async event=>published.push(event)});
 const result=await scheduler.runOnce();
 assert.deepEqual(result,{scanned:2,scheduled:2,failed:0,unavailable:false});
 assert.deepEqual(published.map(x=>x.eventType),["repayment_upcoming","repayment_overdue"]);
 assert.ok(published[0].eventId.includes("upcoming"));
 assert.ok(published[1].eventId.includes("overdue"));
 assert.equal(published[0].variables.amountMinor,12000);
});

test("scheduler tolerates the unapplied installment migration without failing worker",async()=>{
 const scheduler=createInvestorNotificationScheduler({pool:{query:async()=>{throw Object.assign(new Error("missing table"),{code:"42P01"});}},publishNotification:async()=>{}});
 assert.deepEqual(await scheduler.runOnce(),{scanned:0,scheduled:0,unavailable:true});
});

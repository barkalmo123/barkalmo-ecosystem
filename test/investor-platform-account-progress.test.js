import test from "node:test";
import assert from "node:assert/strict";
import {buildInvestorAccountProgress,buildInvestorNotificationIntents} from "../src/investor-platform/account-progress.js";

test("account progress separates principal, projected accrual and realized interest",()=>{
 const p=buildInvestorAccountProgress({investmentPrincipalMinor:100000,projectedAccrualMinor:5000,realizedInterestAllocatedMinor:2000,loans:[{outstandingPrincipalMinor:40000}],repayments:[{repaymentId:"r1",loanId:"l1",dueAt:"2027-01-20T00:00:00Z",amountDueMinor:11000,principalPaidMinor:0,interestPaidMinor:0,status:"scheduled"}],asOf:"2027-01-01T00:00:00Z"});
 assert.equal(p.investment.accumulationExcludingProjectionMinor,102000);
 assert.equal(p.investment.projectedTotalForIllustrationMinor,107000);
 assert.equal(p.borrowing.outstandingPrincipalMinor,40000);
 assert.equal(p.repayment.upcomingAmountMinor,11000);
 assert.equal(p.repayment.nextDueAt,"2027-01-20T00:00:00.000Z");
 assert.equal(p.availableCashBalanceIncluded,false);
});
test("repayment timeline includes overdue and scheduled dates without treating them as paid",()=>{
 const p=buildInvestorAccountProgress({repayments:[{dueAt:"2026-12-01",amountDueMinor:500,status:"scheduled"},{dueAt:"2027-01-01",amountDueMinor:600,status:"scheduled"}],asOf:"2026-12-17"});
 assert.equal(p.repayment.overdueCount,1);assert.equal(p.repayment.upcomingCount,1);
 assert.deepEqual(p.timeline.map(x=>x.type),["repayment","repayment"]);
});
test("notification intents default to in-app and transactional email, with optional SMS and WhatsApp",()=>{
 const intents=buildInvestorNotificationIntents({accountId:"acct-1",eventType:"repayment_upcoming",eventId:"rep-1",data:{amountMinor:1200,projected:false},preferences:{smsEnabled:true,whatsappEnabled:true}});
 assert.deepEqual(intents.map(x=>x.channel),["in_app","email","sms","whatsapp"]);
 assert.equal(intents[0].idempotencyKey,intents[1].idempotencyKey.replace(":email",":in_app"));
 assert.ok(intents.every(x=>x.moneyMovement===false));
});
test("notification preferences can disable email but not in-app notices",()=>{
 const intents=buildInvestorNotificationIntents({accountId:"acct-1",eventType:"investment_recorded",eventId:"inv-1",preferences:{emailEnabled:false}});
 assert.deepEqual(intents.map(x=>x.channel),["in_app"]);
});
test("unsupported events and invalid financial values are rejected",()=>{
 assert.throws(()=>buildInvestorAccountProgress({investmentPrincipalMinor:-1}),{code:"INVALID_INVESTMENTPRINCIPALMINOR"});
 assert.throws(()=>buildInvestorNotificationIntents({accountId:"a",eventType:"unknown",eventId:"e"}),{code:"UNSUPPORTED_NOTIFICATION_EVENT"});
});

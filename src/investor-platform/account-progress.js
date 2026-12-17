const fail=(code,message)=>Object.assign(new Error(message),{code});
const minor=(v,name)=>{if(!Number.isSafeInteger(v)||v<0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a non-negative integer in minor currency units.");return v;};
const date=(v,name)=>{const d=new Date(v);if(!v||Number.isNaN(d.getTime()))throw fail("INVALID_"+name.toUpperCase(),name+" must be a valid date.");return d;};
const sum=(rows,key)=>rows.reduce((n,r)=>n+minor(r[key]??0,key),0);

/**
 * Builds a read-only account statement from authoritative records.
 * Projected accrual, realized interest, outstanding principal and repayments
 * remain separate and are never combined into an available cash balance.
 */
export function buildInvestorAccountProgress({
 currency="KES",
 investmentPrincipalMinor=0,
 projectedAccrualMinor=0,
 realizedInterestAllocatedMinor=0,
 investmentEvents=[],
 loans=[],
 repayments=[],
 asOf=new Date().toISOString()
}={}){
 if(!/^[A-Z]{3}$/.test(currency))throw fail("INVALID_CURRENCY","Currency must be a three-letter code.");
 const asOfDate=date(asOf,"asOf");
 for(const [name,rows] of [["investmentEvents",investmentEvents],["loans",loans],["repayments",repayments]])if(!Array.isArray(rows))throw fail("INVALID_"+name.toUpperCase(),name+" must be an array.");
 minor(investmentPrincipalMinor,"investmentPrincipalMinor");minor(projectedAccrualMinor,"projectedAccrualMinor");minor(realizedInterestAllocatedMinor,"realizedInterestAllocatedMinor");
 const investmentAccumulationMinor=investmentPrincipalMinor+realizedInterestAllocatedMinor;
 const paidPrincipalMinor=sum(repayments,"principalPaidMinor");
 const paidInterestMinor=sum(repayments,"interestPaidMinor");
 const outstandingPrincipalMinor=loans.reduce((n,l)=>n+minor(l.outstandingPrincipalMinor??0,"outstandingPrincipalMinor"),0);
 const upcoming=repayments.filter(r=>r.status!=="paid"&&r.status!=="cancelled"&&date(r.dueAt,"repaymentDueAt")>=asOfDate).sort((a,b)=>date(a.dueAt,"repaymentDueAt")-date(b.dueAt,"repaymentDueAt"));
 const overdue=repayments.filter(r=>r.status!=="paid"&&r.status!=="cancelled"&&date(r.dueAt,"repaymentDueAt")<asOfDate).sort((a,b)=>date(a.dueAt,"repaymentDueAt")-date(b.dueAt,"repaymentDueAt"));
 const timeline=[
  ...investmentEvents.map(e=>({type:"investment",eventId:e.eventId||null,occurredAt:date(e.occurredAt,"investmentEventDate").toISOString(),amountMinor:minor(e.amountMinor??0,"investmentEventAmount"),status:e.status||"recorded",label:e.label||"Investment activity"})),
  ...repayments.map(r=>({type:"repayment",eventId:r.repaymentId||null,dueAt:date(r.dueAt,"repaymentDueAt").toISOString(),amountMinor:minor(r.amountDueMinor??0,"repaymentAmountDue"),principalPaidMinor:minor(r.principalPaidMinor??0,"principalPaidMinor"),interestPaidMinor:minor(r.interestPaidMinor??0,"interestPaidMinor"),status:r.status||"scheduled",loanId:r.loanId||null}))
 ].sort((a,b)=>new Date(a.occurredAt||a.dueAt)-new Date(b.occurredAt||b.dueAt));
 return Object.freeze({
  asOf:asOfDate.toISOString(),currency,
  investment:Object.freeze({principalMinor:investmentPrincipalMinor,projectedAccrualMinor,realizedInterestAllocatedMinor,accumulationExcludingProjectionMinor:investmentAccumulationMinor,projectedTotalForIllustrationMinor:investmentAccumulationMinor+projectedAccrualMinor}),
  borrowing:Object.freeze({loanCount:loans.length,outstandingPrincipalMinor,principalRepaidMinor:paidPrincipalMinor,interestPaidMinor:paidInterestMinor}),
  repayment:Object.freeze({upcomingCount:upcoming.length,upcomingAmountMinor:sum(upcoming,"amountDueMinor"),overdueCount:overdue.length,overdueAmountMinor:sum(overdue,"amountDueMinor"),nextDueAt:upcoming[0]?.dueAt?date(upcoming[0].dueAt,"repaymentDueAt").toISOString():null,upcoming:upcoming.map(r=>({repaymentId:r.repaymentId||null,loanId:r.loanId||null,dueAt:date(r.dueAt,"repaymentDueAt").toISOString(),amountDueMinor:minor(r.amountDueMinor??0,"amountDueMinor"),status:r.status||"scheduled"}))}),
  timeline,
  classification:"read_only_account_progress",
  availableCashBalanceIncluded:false
 });
}

/** Creates notification intents only; delivery is delegated to Barkalmo's shared notification service. */
export function buildInvestorNotificationIntents({
 accountId,eventType,eventId,occurredAt=new Date().toISOString(),data={},preferences={}
}={}){
 if(typeof accountId!=="string"||!accountId.trim()||typeof eventId!=="string"||!eventId.trim())throw fail("INVALID_NOTIFICATION_IDENTITY","Account and event identifiers are required.");
 const allowed=new Set(["investment_recorded","daily_accrual_posted","realized_interest_allocated","loan_application_status","loan_disbursed","repayment_upcoming","repayment_received","repayment_overdue","withdrawal_status"]);
 if(!allowed.has(eventType))throw fail("UNSUPPORTED_NOTIFICATION_EVENT","This investor notification event is not supported.");
 const timestamp=date(occurredAt,"occurredAt").toISOString();
 const channels=["in_app"];
 if(preferences.transactionalEmailEnabled!==false&&preferences.emailEnabled!==false)channels.push("email");
 if(preferences.smsEnabled===true)channels.push("sms");
 if(preferences.whatsappEnabled===true)channels.push("whatsapp");
 const safeData={};
 for(const key of ["currency","amountMinor","interestMinor","principalMinor","dueAt","loanReference","investmentReference","status","repaymentNumber","totalRepayments","projected"])if(data[key]!==undefined)safeData[key]=data[key];
 return Object.freeze(channels.map(channel=>Object.freeze({
  accountId,eventType,eventId,channel,templateId:"investor."+eventType,
  idempotencyKey:"investor:"+accountId+":"+eventType+":"+eventId+":"+channel,
  occurredAt:timestamp,variables:safeData,
  delivery:"queued_for_shared_notification_service",
  moneyMovement:false
 })));
}

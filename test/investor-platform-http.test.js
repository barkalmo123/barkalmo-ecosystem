import test from "node:test";
import assert from "node:assert/strict";
process.env.BARKALMO_INVESTOR_ACTIVITY_ENABLED = "true"; // exercise the enabled workflow; closed-mode behavior has dedicated gate tests
const {createInvestorPlatformDispatch} = await import("../src/investor-platform/investor-platform-http.js");
const id="11111111-1111-4111-8111-111111111111";
function harness({rows=[],capabilities=["admin:products:manage"],roles=null,publishNotification=null}={}){const calls=[];const pool={query:async(sql,params=[])=>{calls.push({sql,params});return {rows,rowCount:rows.length};}};return {dispatch:createInvestorPlatformDispatch({pool,resolveAccess:async()=>({capabilities,roles:roles??(capabilities.includes("admin:products:manage")?[{key:"super-admin"}]:[])}),publishNotification}),calls};}
const req=(route,method="GET",body=null,identity={subject:"acct-1"})=>({identity,method,body:body===null?null:new TextEncoder().encode(JSON.stringify(body)),pathname:"/api/investor",requestId:"request-12345678"});
test("public opportunity listing is restricted to approved published issuer opportunities",async()=>{const h=harness();const r=await h.dispatch({id:"investor-public-opportunities"},req("investor-public-opportunities"));assert.equal(r.status,200);assert.match(h.calls[0].sql,/status='published'/);assert.match(h.calls[0].sql,/verification_status='verified'/);});
test("application submission requires identity, eligibility and disclosure acknowledgement",async()=>{const h=harness();const r=await h.dispatch({id:"investor-applications"},req("investor-applications","POST",{opportunityId:id,applicantNote:"Interested",eligibilityConfirmed:true,disclosureAcknowledged:true}));assert.equal(r.status,409);assert.match(h.calls[0].sql,/insert into investor_platform_private\.opportunity_applications/);});
test("issuer opportunity submissions require verified ownership and cannot publish themselves",async()=>{const h=harness();const r=await h.dispatch({id:"investor-issuer-opportunities"},req("investor-issuer-opportunities","POST",{issuerId:id,title:"Example opportunity",summary:"A sufficiently detailed description of the opportunity.",opportunityType:"project",riskLevel:"not-assessed",riskDisclosure:"Risk information is pending independent due diligence.",currency:"KES"}));assert.equal(r.status,403);assert.match(h.calls[0].sql,/verification_status='verified'/);assert.match(h.calls[0].sql,/'submitted'/);});
test("publishing requires a verified issuer and passed due diligence",async()=>{const h=harness();const r=await h.dispatch({id:"investor-admin-review"},req("investor-admin-review","PATCH",{entityType:"opportunity",id,status:"published"}));assert.equal(r.status,409);assert.match(h.calls[0].sql,/due_diligence_reviews/);});
test("review actions require central administrator capability",async()=>{const h=harness({capabilities:[]});const r=await h.dispatch({id:"investor-admin-review"},req("investor-admin-review","GET"));assert.equal(r.status,403);assert.equal(h.calls.length,0);});
test("missing identity is rejected on private workflows",async()=>{const h=harness();const r=await h.dispatch({id:"investor-profile"},req("investor-profile","GET",null,null));assert.equal(r.status,401);assert.equal(h.calls.length,0);});

test("due diligence records are created only through the central administrator review path",async()=>{const h=harness();const r=await h.dispatch({id:"investor-admin-review"},req("investor-admin-review","PATCH",{entityType:"due-diligence",opportunityId:id,status:"passed",findings:{review:"Reviewed"}}));assert.equal(r.status,409);assert.match(h.calls[0].sql,/insert into investor_platform_private\.due_diligence_reviews/);assert.match(h.calls[0].sql,/reviewer_account_id/);});

function creditHarness({verified=true,capabilities=["admin:products:manage"],roles=null,publishNotification=null}={}){
 const calls=[];
 const profile={accountId:"acct-1",profileStatus:"active",verificationStatus:verified?"verified":"pending",investorSince:"2026-01-01T00:00:00.000Z"};
 const policy={planId:"investor-credit",currency:"KES",minimumContributionMinor:"1000",maximumContributionMinor:"1000000000",percentageBps:"7000",minimumLoanMinor:"1000",maximumLoanMinor:"50000000",minimumQualifyingInvestmentMinor:"10000",minimumInvestorDays:"0",loanAnnualRateBps:"1200",loanDayCount:"365",status:"active",version:2};
 const pool={query:async(sql,params=[])=>{calls.push({sql,params});
  if(sql.includes("from investor_platform_private.investor_profiles"))return {rows:[profile],rowCount:1};
  if(sql.includes("from investor_platform_private.investor_credit_policies"))return {rows:[policy],rowCount:1};
  if(sql.includes("from investor_platform_private.investor_investments"))return {rows:[{principal:"100000"}],rowCount:1};
  if(sql.includes("insert into investor_platform_private.investor_loan_applications"))return {rows:[{id,requestedAmountMinor:50000,currency:"KES",status:"pending_review"}],rowCount:1};
  if(sql.includes("update investor_platform_private.investor_loan_applications"))return {rows:[{id,status:params[1]}],rowCount:1};
  if(sql.includes("insert into investor_platform_private.investor_platform_audit_events"))return {rows:[],rowCount:1};
  return {rows:[],rowCount:0};
 }};
 return {dispatch:createInvestorPlatformDispatch({pool,resolveAccess:async()=>({capabilities,roles:roles??(capabilities.includes("admin:products:manage")?[{key:"super-admin"}]:[])}),publishNotification}),calls};
}
test("investor loan account derives its limit from verified investment records and configured formula",async()=>{
 const h=creditHarness();const r=await h.dispatch({id:"investor-loan-account"},req("investor-loan-account"));
 const payload=await r.json();assert.equal(r.status,200);assert.equal(payload.data.qualifyingInvestedPrincipalMinor,100000);assert.equal(payload.data.loanLimitMinor,70000);assert.equal(payload.data.eligibleToRequest,true);
});
test("investor loan requests are server-derived and enter pending review only",async()=>{
 const h=creditHarness();const r=await h.dispatch({id:"investor-loan-requests"},req("investor-loan-requests","POST",{requestedAmountMinor:50000,termDays:90,purpose:"Purchase stock for my retail business"}));
 const payload=await r.json();assert.equal(r.status,201);assert.equal(payload.data.request.status,"pending_review");assert.match(payload.data.notice,/not a loan approval/);assert.ok(h.calls.some(x=>x.sql.includes("sum(principal_minor)")));
});
test("unverified investors cannot submit a loan request",async()=>{
 const h=creditHarness({verified:false});const r=await h.dispatch({id:"investor-loan-requests"},req("investor-loan-requests","POST",{requestedAmountMinor:50000,termDays:90,purpose:"Purchase stock for my retail business"}));
 const payload=await r.json();assert.equal(r.status,409);assert.ok(payload.error.blockers.includes("INVESTOR_NOT_VERIFIED"));assert.equal(h.calls.some(x=>x.sql.includes("insert into investor_platform_private.investor_loan_applications")),false);
});
test("Super Admin loan policy endpoints require central product-management capability",async()=>{
 const h=creditHarness({capabilities:[]});const r=await h.dispatch({id:"investor-admin-loan-policy"},req("investor-admin-loan-policy","GET"));assert.equal(r.status,403);assert.equal(h.calls.length,0);
});
test("loan policy endpoints reject a product manager without the central Super Admin role",async()=>{
 const h=creditHarness({roles:[{key:"product-manager"}]});const r=await h.dispatch({id:"investor-admin-loan-policy"},req("investor-admin-loan-policy","GET"));assert.equal(r.status,403);assert.equal(h.calls.length,0);
});
test("Super Admin can review loan applications without triggering disbursement",async()=>{
 const h=creditHarness();const r=await h.dispatch({id:"investor-admin-loan-review"},req("investor-admin-loan-review","PATCH",{id,status:"accepted_for_credit_review"}));const payload=await r.json();assert.equal(r.status,200);assert.equal(payload.data.loanApproved,false);assert.equal(payload.data.fundsDisbursed,false);
});

test("investor account progress reads verified contributions, holds, loans and repayment schedules",async()=>{
 const h=harness();
 const r=await h.dispatch({id:"investor-account-progress"},req("investor-account-progress"));
 const payload=await r.json();
 assert.equal(r.status,200);
 assert.equal(payload.data.classification,"read_only_account_progress");
 assert.equal(payload.data.investment.availableForFurtherInvestmentMinor,0);
 assert.equal(payload.data.notice.includes("No funds are moved"),true);
 assert.ok(h.calls.length>=6);
 assert.ok(h.calls.every(call=>call.params[0]==="acct-1"));
});
test("Super Admin loan policy persists configured annual interest and day-count basis",async()=>{
 const h=creditHarness();
 const r=await h.dispatch({id:"investor-admin-loan-policy"},req("investor-admin-loan-policy","PUT",{planId:"investor-credit",currency:"KES",percentageBps:7000,minimumLoanMinor:1000,maximumLoanMinor:50000000,minimumQualifyingInvestmentMinor:10000,minimumInvestorDays:30,loanAnnualRateBps:1450,loanDayCount:360,status:"active"}));
 assert.equal(r.status,200);
 const write=h.calls.find(call=>call.sql.includes("insert into investor_platform_private.investor_credit_policies"));
 assert.ok(write);
 assert.equal(write.params[9],1450);
 assert.equal(write.params[10],360);
 assert.match(write.sql,/loan_interest_rate_bps/);
});

test("Super Admin cannot activate loan requests without a positive annual interest rate",async()=>{
 const h=creditHarness();
 const r=await h.dispatch({id:"investor-admin-loan-policy"},req("investor-admin-loan-policy","PUT",{planId:"investor-credit",currency:"KES",percentageBps:7000,minimumLoanMinor:1000,maximumLoanMinor:50000000,minimumQualifyingInvestmentMinor:10000,minimumInvestorDays:30,loanAnnualRateBps:0,loanDayCount:365,status:"active"}));
 const payload=await r.json();
 assert.equal(r.status,400);
 assert.equal(payload.error.code,"LOAN_INTEREST_RATE_REQUIRED");
 assert.equal(h.calls.some(call=>call.sql.includes("insert into investor_platform_private.investor_credit_policies")),false);
});

test("loan request submission publishes an idempotent shared investor notification intent",async()=>{
 const notices=[],h=creditHarness({publishNotification:async event=>notices.push(event)});
 const r=await h.dispatch({id:"investor-loan-requests"},req("investor-loan-requests","POST",{requestedAmountMinor:50000,termDays:90,purpose:"Purchase stock for my retail business"}));
 assert.equal(r.status,201);
 assert.equal(notices.length,1);
 assert.equal(notices[0].productId,"investor-platform");
 assert.equal(notices[0].eventType,"loan_application_status");
 assert.equal(notices[0].variables.status,"pending_review");
});
test("investor notification inbox is scoped to the signed-in account",async()=>{
 const h=harness();
 const r=await h.dispatch({id:"investor-notifications"},req("investor-notifications","GET"));
 assert.equal(r.status,200);
 assert.match(h.calls[0].sql,/account_id=\$1/);
 assert.match(h.calls[0].sql,/product_id='investor-platform'/);
 assert.equal(h.calls[0].params[0],"acct-1");
});

test("investor notification read action is account-scoped",async()=>{
 const h=harness();
 const r=await h.dispatch({id:"investor-notifications"},req("investor-notifications","PATCH",{notificationId:id}));
 assert.equal(r.status,404);
 assert.match(h.calls[0].sql,/notification_id=\$1 and account_id=\$2/);
 assert.equal(h.calls[0].params[0],id);
 assert.equal(h.calls[0].params[1],"acct-1");
});


test("verified repayment posting accrues current simple interest before interest-first allocation",async()=>{
 const evidence={id,loanId:id,accountId:"acct-1",status:"verified",externalReference:"MPESA-REF-12345",verifiedExternalReference:"MPESA-REF-12345",receivedAmountMinor:"500",currency:"KES",overpaymentConsent:false,ledgerPostedAt:null};
 const now=new Date(),from=new Date(now);from.setUTCDate(from.getUTCDate()-2);
 const loan={id,accountId:"acct-1",currency:"KES",outstandingPrincipalMinor:"100000",outstandingInterestMinor:"100",annualInterestRateBps:3650,dayCountBasis:365,lastInterestAccruedAt:from.toISOString(),totalInterestAccruedMinor:"100",status:"active"};
 const calls=[];
 const client={query:async(sql,params=[])=>{calls.push({sql,params});
  if(sql==="begin"||sql==="commit"||sql==="rollback")return{rows:[]};
  if(sql.includes("from investor_platform_private.investor_repayment_evidence where id=$1 for update"))return{rows:[evidence]};
  if(sql.includes("from investor_platform_private.investor_loans where id=$1 and account_id=$2 for update"))return{rows:[loan]};
  if(sql.includes("insert into investor_platform_private.investor_loan_repayments"))return{rows:[{id:"repayment-1"}]};
  return{rows:[]};
 },release(){}};
 const pool={query:async()=>({rows:[]}),connect:async()=>client};
 const dispatch=createInvestorPlatformDispatch({pool,resolveAccess:async()=>({capabilities:["admin:products:manage"],roles:[{key:"super-admin"}]})});
 const response=await dispatch({id:"investor-admin-repayment-evidence"},req("investor-admin-repayment-evidence","PATCH",{action:"post_ledger",id}));
 const payload=await response.json();
 assert.equal(response.status,200);
 const accrual=Math.round(100000*3650*2/(365*10000));
 assert.equal(payload.data.appliedToInterestMinor,100+accrual);
 assert.equal(payload.data.appliedToPrincipalMinor,500-(100+accrual));
 const update=calls.find(x=>x.sql.includes("update investor_platform_private.investor_loans set outstanding_principal_minor"));
 assert.ok(update);
 assert.match(update.sql,/total_interest_accrued_minor=total_interest_accrued_minor\+\$4/);
 assert.match(update.sql,/last_interest_accrued_at=\$5/);
 assert.equal(update.params[3],accrual);
});

test("additional contribution evidence requires a verified investor and does not credit principal before reconciliation",async()=>{
 const calls=[];
 const pool={query:async(sql,params=[])=>{calls.push({sql,params});if(sql.includes("from investor_platform_private.investor_profiles"))return{rows:[{verificationStatus:"verified"}],rowCount:1};if(sql.includes("insert into investor_platform_private.investor_contribution_evidence"))return{rows:[{id,sourceReference:"MPESA-NEW-REF",amountMinor:25000,currency:"KES",status:"pending_reconciliation"}],rowCount:1};return{rows:[],rowCount:1};}};
 const dispatch=createInvestorPlatformDispatch({pool,resolveAccess:async()=>({capabilities:[],roles:[]})});
 const response=await dispatch({id:"investor-contribution-evidence"},req("investor-contribution-evidence","POST",{idempotencyKey:"contribution-request-123",sourceReference:"MPESA-NEW-REF",evidenceReference:"https://evidence.example/receipt-123",amountMinor:25000,currency:"KES"}));
 const payload=await response.json();
 assert.equal(response.status,201);
 assert.equal(payload.data.principalCredited,false);
 assert.match(payload.data.notice,/only after reconciliation/);
 assert.ok(calls.some(x=>x.sql.includes("insert into investor_platform_private.investor_contribution_evidence")));
 assert.equal(calls.some(x=>x.sql.includes("insert into investor_platform_private.investor_investments")),false);
});

test("Super Admin reconciliation creates a separate verified investment for each confirmed contribution",async()=>{
 const evidence={id,accountId:"acct-1",sourceReference:"MPESA-NEW-REF",evidenceReference:"receipt-reference-123",amountMinor:"25000",currency:"KES",status:"pending_reconciliation"};
 const calls=[];
 const client={query:async(sql,params=[])=>{calls.push({sql,params});
  if(["begin","commit","rollback"].includes(sql))return{rows:[]};
  if(sql.includes("from investor_platform_private.investor_contribution_evidence where id=$1 for update"))return{rows:[evidence]};
  if(sql.includes("insert into investor_platform_private.investor_investments"))return{rows:[{id:"verified-investment-1"}]};
  return{rows:[]};
 },release(){}};
 const pool={query:async()=>({rows:[]}),connect:async()=>client};
 const dispatch=createInvestorPlatformDispatch({pool,resolveAccess:async()=>({capabilities:["admin:products:manage"],roles:[{key:"super-admin"}]})});
 const response=await dispatch({id:"investor-admin-contribution-evidence"},req("investor-admin-contribution-evidence","PATCH",{id,decision:"verified",verifiedSourceReference:"MPESA-NEW-REF"}));
 const payload=await response.json();
 assert.equal(response.status,200);
 assert.equal(payload.data.principalCredited,true);
 assert.equal(payload.data.investmentId,"verified-investment-1");
 const insert=calls.find(x=>x.sql.includes("insert into investor_platform_private.investor_investments"));
 assert.ok(insert);
 assert.match(insert.sql,/'reconciled_payment'/);
 assert.match(insert.sql,/'verified'/);
 assert.ok(calls.some(x=>x.sql.includes("update investor_platform_private.investor_contribution_evidence set status='verified'")));
 assert.ok(calls.some(x=>x.sql==="commit"));
});

test("realized earnings administration requires a central Super Admin role",async()=>{
 const calls=[],pool={query:async(sql)=>{calls.push(sql);return{rows:[],rowCount:0};}};
 const dispatch=createInvestorPlatformDispatch({pool,resolveAccess:async()=>({capabilities:["admin:products:manage"],roles:[{key:"admin"}]})});
 const r=await dispatch({id:"investor-admin-earnings"},req("investor-admin-earnings","GET"));
 assert.equal(r.status,403);
 assert.equal(calls.length,0);
});
test("realized earnings policy cannot be activated with a zero distribution share",async()=>{
 const h=creditHarness();
 const r=await h.dispatch({id:"investor-admin-earnings"},req("investor-admin-earnings","PUT",{currency:"KES",distributionShareBps:0,minimumDistributionMinor:100,status:"active",expectedVersion:1}));
 const payload=await r.json();
 assert.equal(r.status,400);
 assert.equal(payload.error.code,"INVALID_EARNINGS_POLICY");
 assert.equal(h.calls.length,0);
});
test("realized earnings policy updates are version checked and inactive policies can be saved",async()=>{
 const calls=[];
 const pool={query:async(sql,params=[])=>{calls.push({sql,params});if(sql.includes("insert into investor_platform_private.investor_earnings_policies"))return{rows:[{policyKey:"default",currency:"KES",distributionShareBps:2500,minimumDistributionMinor:"100",status:"inactive",version:2}],rowCount:1};return{rows:[],rowCount:1};}};
 const dispatch=createInvestorPlatformDispatch({pool,resolveAccess:async()=>({capabilities:["admin:products:manage"],roles:[{key:"super-admin"}]})});
 const r=await dispatch({id:"investor-admin-earnings"},req("investor-admin-earnings","PUT",{currency:"KES",distributionShareBps:2500,minimumDistributionMinor:100,status:"inactive",expectedVersion:1}));
 const payload=await r.json();
 assert.equal(r.status,200);
 assert.equal(payload.data.policy.version,2);
 assert.equal(payload.data.activationDoesNotTriggerDistribution,true);
 assert.equal(calls[0].params[5],1);
});


test("investor earnings history returns only the signed-in account posted ledger credits",async()=>{
 const row={allocationId:id,batchId:"22222222-2222-4222-8222-222222222222",currency:"KES",principalDays:"500000",amountMinor:"1250",batchKey:"earnings:2027-01",periodStart:"2027-01-01T00:00:00.000Z",periodEnd:"2027-02-01T00:00:00.000Z",grossRealizedInterestMinor:"5000",distributionShareBps:2500,policyVersion:2,postedAt:"2027-02-02T00:00:00.000Z",savingsLedgerId:"33333333-3333-4333-8333-333333333333",sources:[{repaymentId:"44444444-4444-4444-8444-444444444444",realizedInterestMinor:"5000",recordedAt:"2027-01-20T00:00:00.000Z"}]};
 const h=harness({rows:[row]});
 const r=await h.dispatch({id:"investor-earnings"},req("investor-earnings"));
 const payload=await r.json();
 assert.equal(r.status,200);
 assert.equal(payload.data.entries.length,1);
 assert.equal(payload.data.entries[0].amountMinor,"1250");
 assert.equal(payload.data.totals[0].creditedMinor,"1250");
 assert.match(h.calls[0].sql,/b.status='posted'/);
 assert.match(h.calls[0].sql,/l.source_earnings_allocation_id=a.id/);
 assert.deepEqual(h.calls[0].params,["acct-1"]);
 assert.equal(payload.data.notice.includes("not cash payouts"),true);
});


test("Super Admin can edit published opportunity content through the audited review route",async()=>{const h=harness();const r=await h.dispatch({id:"investor-admin-review"},req("investor-admin-review","PATCH",{entityType:"opportunity",action:"edit",id,title:"Updated opportunity title",summary:"An updated and sufficiently detailed public summary for this opportunity.",opportunityType:"project",riskLevel:"high",riskDisclosure:"Updated risk disclosure describing material risks and uncertainty.",currency:"KES",eligibilitySummary:"Eligible applicants"}));assert.equal(r.status,409);assert.match(h.calls[0].sql,/update investor_platform_private\.opportunities set title=\$2/);assert.match(h.calls[0].sql,/risk_disclosure=\$6/);});
test("Super Admin archival closes a published listing without deleting historical applications",async()=>{const h=harness();const r=await h.dispatch({id:"investor-admin-review"},req("investor-admin-review","PATCH",{entityType:"opportunity",id,status:"closed"}));assert.equal(r.status,409);assert.match(h.calls[0].sql,/set status=\$2/);assert.doesNotMatch(h.calls[0].sql,/delete from investor_platform_private\.opportunities/i);});
test("opportunity editing rejects incomplete or unsafe public content",async()=>{const h=harness();const r=await h.dispatch({id:"investor-admin-review"},req("investor-admin-review","PATCH",{entityType:"opportunity",action:"edit",id,title:"bad",summary:"short",opportunityType:"project",riskLevel:"high",riskDisclosure:"short",currency:"KES"}));assert.equal(r.status,400);assert.equal(h.calls.length,0);});

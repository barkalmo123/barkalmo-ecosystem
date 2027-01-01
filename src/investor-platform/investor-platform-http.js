import {validateInvestorPlanPolicy} from "./investor-plan-policy.js";
import {calculateInvestorLoanLimit} from "./borrower-eligibility.js";
import {createInvestorLoanRequest} from "./loan-requests.js";
import {prepareInvestorLoanOffer} from "./loan-offers.js";
import {dispatchInvestorLoanAgreement} from "./investor-loan-agreement-http.js";
import {buildInvestorAccountProgress} from "./account-progress.js";
import {calculateLoanInterestForPeriod} from "./loan-repayment-controls.js";
import {prepareRepaymentEvidenceSubmission,decideRepaymentReconciliation} from "./repayment-reconciliation.js";
import {buildDueDateSettlementPreview} from "./due-date-settlement-preview.js";
import {buildDueDatePrincipalSettlement} from "./due-date-principal-settlement.js";
import {buildVerifiedRepaymentLedgerPosting} from "./repayment-ledger-posting.js";
import {buildRealizedEarningsAllocation} from "./realized-earnings-allocation.js";
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const obj=v=>v&&typeof v==="object"&&!Array.isArray(v),str=v=>typeof v==="string"?v.trim():"";
async function body(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw new Error("JSON body required");let v;try{v=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new Error("Invalid JSON");}if(!obj(v))throw new Error("JSON object required");return v;}
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INVESTOR_ACTIVITY_ENABLED=process.env.BARKALMO_INVESTOR_ACTIVITY_ENABLED==="true";
const INVESTOR_ACTIVITY_BLOCKED_ACTIONS=new Set(["investor-public-opportunities:GET","investor-applications:POST","investor-issuer-opportunities:POST","investor-loan-requests:POST","investor-loan-offers:PATCH","investor-loan-agreements:PATCH","investor-contribution-evidence:POST","investor-admin-loan-offers:POST","investor-admin-loan-agreements:POST"]);
const opportunityFields='o.id,o.issuer_id as "issuerId",i.legal_name as "issuerName",o.title,o.summary,o.opportunity_type as "opportunityType",o.country_code as "countryCode",o.currency,o.risk_level as "riskLevel",o.risk_disclosure as "riskDisclosure",o.eligibility_summary as "eligibilitySummary",o.status,o.published_at as "publishedAt",o.closes_at as "closesAt"';
export function createInvestorPlatformDispatch({pool,resolveAccess,publishNotification}={}){
 if(!pool?.query||typeof resolveAccess!=="function")throw new TypeError("Central database and access resolver are required.");
 const audit=async(actor,event,entityType,entityId,requestId)=>pool.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,$2,$3,$4,$5)",[actor,event,entityType,entityId,requestId||null]);
 const notify=async(payload)=>{if(typeof publishNotification==="function"){try{await publishNotification(payload);}catch{}}};
 return async(route,request)=>{const actor=request.identity?.subject;if(!INVESTOR_ACTIVITY_ENABLED&&INVESTOR_ACTIVITY_BLOCKED_ACTIONS.has(route.id+":"+String(request.method||"").toUpperCase()))return reply(503,{error:{code:"INVESTOR_ACTIVITY_PAUSED",message:"Public investor applications, contributions and new loan activity are temporarily disabled pending compliance and operational acceptance.",requestId:request.requestId}});if(route.id!=="investor-public-opportunities"&&!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
 try{
  const agreementResponse=await dispatchInvestorLoanAgreement({route,request,pool,actor,resolveAccess,notify,audit});
  if(agreementResponse)return agreementResponse;
  if(route.id==="investor-public-opportunities"){
   const q=await pool.query("select "+opportunityFields+" from investor_platform_private.opportunities o join investor_platform_private.issuer_organizations i on i.id=o.issuer_id where o.status='published' and i.verification_status='verified' and (o.closes_at is null or o.closes_at>now()) order by o.published_at desc limit 100");
   return reply(200,{data:{opportunities:q.rows||[],notice:"Listings are informational. An application is an expression of interest, not an offer, allocation or investment transaction."}});
  }
  if(route.id==="investor-profile"){
   if(request.method==="GET"){const q=await pool.query("select account_id as \"accountId\",profile_status as \"profileStatus\",verification_status as \"verificationStatus\",created_at as \"createdAt\",updated_at as \"updatedAt\" from investor_platform_private.investor_profiles where account_id=$1",[actor]);return reply(200,{data:{profile:q.rows[0]||null}});}
   const q=await pool.query("insert into investor_platform_private.investor_profiles(account_id) values($1) on conflict(account_id) do update set updated_at=now() returning account_id as \"accountId\",profile_status as \"profileStatus\",verification_status as \"verificationStatus\",created_at as \"createdAt\",updated_at as \"updatedAt\"",[actor]);await audit(actor,"investor.profile.opened","investor",null,request.requestId);return reply(200,{data:{profile:q.rows[0]}});
  }
  if(route.id==="investor-applications"){
   if(request.method==="GET"){const q=await pool.query("select a.id,a.opportunity_id as \"opportunityId\",o.title,a.applicant_note as \"applicantNote\",a.status,a.created_at as \"createdAt\",a.updated_at as \"updatedAt\" from investor_platform_private.opportunity_applications a join investor_platform_private.opportunities o on o.id=a.opportunity_id where a.applicant_account_id=$1 order by a.created_at desc limit 100",[actor]);return reply(200,{data:{applications:q.rows||[]}});}
   const b=await body(request.body);if(!idPattern.test(str(b.opportunityId))||!str(b.applicantNote)||str(b.applicantNote).length>4000||b.eligibilityConfirmed!==true||b.disclosureAcknowledged!==true)return reply(400,{error:{code:"INVALID_APPLICATION",requestId:request.requestId}});
   const q=await pool.query("insert into investor_platform_private.opportunity_applications(opportunity_id,applicant_account_id,applicant_note,eligibility_confirmed,disclosure_acknowledged_at) select o.id,$2,$3,true,now() from investor_platform_private.opportunities o join investor_platform_private.issuer_organizations i on i.id=o.issuer_id where o.id=$1 and o.status='published' and i.verification_status='verified' and (o.closes_at is null or o.closes_at>now()) on conflict(opportunity_id,applicant_account_id) do nothing returning id,status,created_at as \"createdAt\"",[b.opportunityId,actor,str(b.applicantNote)]);
   if(!q.rowCount)return reply(409,{error:{code:"APPLICATION_UNAVAILABLE_OR_EXISTS",requestId:request.requestId}});await audit(actor,"investor.application.submitted","application",q.rows[0].id,request.requestId);return reply(201,{data:{application:q.rows[0],notice:"This records an expression of interest only. No funds have been requested or collected."}});
  }
  if(route.id==="investor-issuers"){
   if(request.method==="GET"){const q=await pool.query("select id,legal_name as \"legalName\",registration_country as \"registrationCountry\",registration_number as \"registrationNumber\",organization_type as \"organizationType\",verification_status as \"verificationStatus\",description,created_at as \"createdAt\" from investor_platform_private.issuer_organizations where owner_account_id=$1 order by created_at desc",[actor]);return reply(200,{data:{issuers:q.rows||[]}});}
   const b=await body(request.body);if(str(b.legalName).length<2||str(b.legalName).length>180||! /^[A-Z]{2}$/.test(str(b.registrationCountry||"KE"))||!["company","partnership","cooperative","nonprofit","other"].includes(b.organizationType||"company"))return reply(400,{error:{code:"INVALID_ISSUER",requestId:request.requestId}});
   const q=await pool.query("insert into investor_platform_private.issuer_organizations(owner_account_id,legal_name,registration_country,registration_number,organization_type,description,contact_email,contact_phone) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,legal_name as \"legalName\",verification_status as \"verificationStatus\",created_at as \"createdAt\"",[actor,str(b.legalName),str(b.registrationCountry||"KE"),str(b.registrationNumber)||null,b.organizationType||"company",str(b.description).slice(0,4000),str(b.contactEmail)||null,str(b.contactPhone)||null]);await audit(actor,"issuer.created","issuer",q.rows[0].id,request.requestId);return reply(201,{data:{issuer:q.rows[0]}});
  }
  if(route.id==="investor-issuer-opportunities"){
   if(request.method==="GET"){const q=await pool.query("select "+opportunityFields+" from investor_platform_private.opportunities o join investor_platform_private.issuer_organizations i on i.id=o.issuer_id where i.owner_account_id=$1 order by o.created_at desc limit 100",[actor]);return reply(200,{data:{opportunities:q.rows||[]}});}
   const b=await body(request.body);if(!idPattern.test(str(b.issuerId))||str(b.title).length<5||str(b.title).length>180||str(b.summary).length<20||str(b.summary).length>5000||!["equity","debt","fund","project","business-partnership","other"].includes(b.opportunityType)||!["low","moderate","high","very-high","not-assessed"].includes(b.riskLevel)||str(b.riskDisclosure).length<20||str(b.riskDisclosure).length>5000||! /^[A-Z]{3}$/.test(str(b.currency||"KES")))return reply(400,{error:{code:"INVALID_OPPORTUNITY",requestId:request.requestId}});
   const q=await pool.query("insert into investor_platform_private.opportunities(issuer_id,created_by_account_id,title,summary,opportunity_type,currency,risk_level,risk_disclosure,eligibility_summary,status) select i.id,$2,$3,$4,$5,$6,$7,$8,$9,'submitted' from investor_platform_private.issuer_organizations i where i.id=$1 and i.owner_account_id=$2 and i.verification_status='verified' returning id,status,created_at as \"createdAt\"",[b.issuerId,actor,str(b.title),str(b.summary),b.opportunityType,str(b.currency||"KES"),b.riskLevel,str(b.riskDisclosure),str(b.eligibilitySummary).slice(0,2000)]);
   if(!q.rowCount)return reply(403,{error:{code:"ISSUER_NOT_VERIFIED_OR_NOT_OWNED",requestId:request.requestId}});await audit(actor,"opportunity.submitted","opportunity",q.rows[0].id,request.requestId);return reply(201,{data:{opportunity:q.rows[0]}});
  }
  if(route.id==="investor-admin-review"){
   const access=await resolveAccess({accountId:actor});if(!access?.capabilities?.includes("admin:products:manage"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const [issuers,opportunities,applications,dueDiligence,investorProfiles,investmentRecords]=await Promise.all([
     pool.query("select id,legal_name as \"legalName\",verification_status as \"verificationStatus\",created_at as \"createdAt\" from investor_platform_private.issuer_organizations order by created_at desc limit 200"),
     pool.query("select "+opportunityFields+" from investor_platform_private.opportunities o join investor_platform_private.issuer_organizations i on i.id=o.issuer_id order by o.created_at desc limit 200"),
     pool.query("select a.id,a.opportunity_id as \"opportunityId\",o.title,a.applicant_account_id as \"applicantAccountId\",a.applicant_note as \"applicantNote\",a.status,a.created_at as \"createdAt\" from investor_platform_private.opportunity_applications a join investor_platform_private.opportunities o on o.id=a.opportunity_id order by a.created_at desc limit 200"),
     pool.query("select id,issuer_id as \"issuerId\",opportunity_id as \"opportunityId\",review_status as \"reviewStatus\",reviewer_account_id as \"reviewerAccountId\",findings,reviewed_at as \"reviewedAt\" from investor_platform_private.due_diligence_reviews order by created_at desc limit 200"),
     pool.query("select account_id as \"accountId\",profile_status as \"profileStatus\",verification_status as \"verificationStatus\",created_at as \"createdAt\" from investor_platform_private.investor_profiles order by created_at desc limit 200"),
     pool.query("select id,account_id as \"accountId\",source_reference as \"sourceReference\",source_type as \"sourceType\",currency,principal_minor as \"principalMinor\",verification_status as \"verificationStatus\",evidence_reference as \"evidenceReference\",created_at as \"createdAt\" from investor_platform_private.investor_investments order by created_at desc limit 200")
    ]);return reply(200,{data:{issuers:issuers.rows||[],opportunities:opportunities.rows||[],applications:applications.rows||[],dueDiligence:dueDiligence.rows||[],investorProfiles:investorProfiles.rows||[],investmentRecords:investmentRecords.rows||[]}});
   }
   const b=await body(request.body);const reviewEntityId=b.entityType==="due-diligence"?(str(b.opportunityId)||str(b.issuerId)):str(b.id);const validReviewId=b.entityType==="investor-profile"?/^[A-Za-z0-9][A-Za-z0-9:_-]{2,127}$/.test(reviewEntityId):idPattern.test(reviewEntityId);if(!["issuer","opportunity","application","due-diligence","investor-profile","investment"].includes(b.entityType)||!validReviewId||!(b.entityType==="opportunity"&&b.action==="edit")&&!["in_review","verified","rejected","suspended","approved","published","closed","under_review","information_requested","accepted_for_discussion","declined","passed","failed","follow_up_required","pending"].includes(b.status))return reply(400,{error:{code:"INVALID_REVIEW_ACTION",requestId:request.requestId}});
   let q;
   if(b.entityType==="issuer"){if(!["in_review","verified","rejected","suspended"].includes(b.status))return reply(400,{error:{code:"INVALID_ISSUER_STATUS",requestId:request.requestId}});q=await pool.query("update investor_platform_private.issuer_organizations set verification_status=$2,updated_at=now() where id=$1 returning id",[b.id,b.status]);}
   else if(b.entityType==="opportunity"){if(b.action==="edit"){if(str(b.title).length<5||str(b.title).length>180||str(b.summary).length<20||str(b.summary).length>5000||!["equity","debt","fund","project","business-partnership","other"].includes(b.opportunityType)||!["low","moderate","high","very-high","not-assessed"].includes(b.riskLevel)||str(b.riskDisclosure).length<20||str(b.riskDisclosure).length>5000||! /^[A-Z]{3}$/.test(str(b.currency||"KES")))return reply(400,{error:{code:"INVALID_OPPORTUNITY_EDIT",requestId:request.requestId}});q=await pool.query("update investor_platform_private.opportunities set title=$2,summary=$3,opportunity_type=$4,risk_level=$5,risk_disclosure=$6,currency=$7,eligibility_summary=$8,updated_at=now() where id=$1 returning id",[b.id,str(b.title),str(b.summary),b.opportunityType,b.riskLevel,str(b.riskDisclosure),str(b.currency||"KES"),str(b.eligibilitySummary).slice(0,2000)]);}else{if(!["in_review","approved","published","suspended","closed","rejected"].includes(b.status))return reply(400,{error:{code:"INVALID_OPPORTUNITY_STATUS",requestId:request.requestId}});q=await pool.query("update investor_platform_private.opportunities o set status=$2,reviewed_by_account_id=$3,reviewed_at=now(),published_at=case when $2='published' then coalesce(published_at,now()) else published_at end,updated_at=now() where id=$1 and ($2<>'published' or exists(select 1 from investor_platform_private.issuer_organizations i where i.id=o.issuer_id and i.verification_status='verified') and exists(select 1 from investor_platform_private.due_diligence_reviews d where d.opportunity_id=o.id and d.review_status='passed')) returning id",[b.id,b.status,actor]);}}
   else if(b.entityType==="application"){if(!["under_review","information_requested","accepted_for_discussion","declined"].includes(b.status))return reply(400,{error:{code:"INVALID_APPLICATION_STATUS",requestId:request.requestId}});q=await pool.query("update investor_platform_private.opportunity_applications set status=$2,reviewed_by_account_id=$3,reviewed_at=now(),updated_at=now() where id=$1 returning id",[b.id,b.status,actor]);}
   else if(b.entityType==="investor-profile"){if(!["verified","rejected"].includes(b.status))return reply(400,{error:{code:"INVALID_INVESTOR_PROFILE_STATUS",requestId:request.requestId}});q=await pool.query("update investor_platform_private.investor_profiles set verification_status=$2,verified_at=case when $2='verified' then now() else null end,updated_at=now() where account_id=$1 returning account_id as id",[b.id,b.status]);if(q.rowCount)await notify({accountId:b.id,productId:"investor-platform",eventType:"investor_profile_status",eventId:request.requestId,title:"Investor profile status updated",body:"Your investor profile verification status is now "+b.status.replaceAll("_"," ")+".",variables:{status:b.status}});}
   else if(b.entityType==="investment"){if(!["verified","rejected"].includes(b.status))return reply(400,{error:{code:"INVALID_INVESTMENT_STATUS",requestId:request.requestId}});q=await pool.query("update investor_platform_private.investor_investments set verification_status=$2,verified_by_account_id=$3,verified_at=case when $2='verified' then now() else null end,updated_at=now() where id=$1 returning id,account_id as \"accountId\"",[b.id,b.status,actor]);if(q.rowCount)await notify({accountId:q.rows[0].accountId,productId:"investor-platform",eventType:"investment_recorded",eventId:request.requestId,title:"Investment verification updated",body:"Your investment record has been "+b.status+".",variables:{status:b.status,investmentReference:b.id}});}
   else {if(!["pending","in_review","passed","failed","follow_up_required"].includes(b.status)||((b.opportunityId&&!idPattern.test(str(b.opportunityId)))||(b.issuerId&&!idPattern.test(str(b.issuerId))))||(!b.opportunityId&&!b.issuerId)||!obj(b.findings||{}))return reply(400,{error:{code:"INVALID_DUE_DILIGENCE_REVIEW",requestId:request.requestId}});q=await pool.query("insert into investor_platform_private.due_diligence_reviews(issuer_id,opportunity_id,reviewer_account_id,review_status,findings,reviewed_at) values($1,$2,$3,$4,$5::jsonb,case when $4 in ('passed','failed','follow_up_required') then now() else null end) returning id",[b.issuerId||null,b.opportunityId||null,actor,b.status,JSON.stringify(b.findings||{})]);}
   if(!q.rowCount)return reply(409,{error:{code:"REVIEW_PREREQUISITE_FAILED_OR_NOT_FOUND",requestId:request.requestId}});await audit(actor,"admin.review."+b.status,b.entityType,q.rows[0].id||reviewEntityId,request.requestId);return reply(200,{data:{updated:true,id:q.rows[0].id||reviewEntityId,status:b.status}});
  }

  if(route.id==="investor-admin-loan-policy"){
   const access=await resolveAccess({accountId:actor});if(!access?.capabilities?.includes("admin:products:manage")||!access?.roles?.some(role=>role?.key==="super-admin"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const q=await pool.query("select plan_id as \"planId\",currency,minimum_contribution_minor as \"minimumContributionMinor\",maximum_contribution_minor as \"maximumContributionMinor\",loan_percentage_bps as \"loanToInvestmentBps\",minimum_loan_minor as \"minimumLoanMinor\",maximum_loan_minor as \"maximumLoanMinor\",loan_interest_rate_bps as \"loanAnnualRateBps\",loan_interest_day_count as \"loanDayCount\",minimum_qualifying_investment_minor as \"minimumQualifyingInvestmentMinor\",minimum_investor_days as \"minimumInvestorDays\",status,version,updated_at as \"updatedAt\" from investor_platform_private.investor_credit_policies where policy_key='default'");
    return reply(200,{data:{policy:q.rows[0]||null}});
   }
   const b=await body(request.body);
   let p;
   try{p=validateInvestorPlanPolicy({planId:str(b.planId)||"investor-credit",currency:str(b.currency||"KES"),minimumContributionMinor:Number(b.minimumContributionMinor??100),maximumContributionMinor:Number(b.maximumContributionMinor??100000000000),loanLimitFormula:{type:"investment_percentage",percentageBps:Number(b.percentageBps),minimumLoanMinor:Number(b.minimumLoanMinor??0),maximumLoanMinor:Number(b.maximumLoanMinor??Number.MAX_SAFE_INTEGER)},minimumQualifyingInvestmentMinor:Number(b.minimumQualifyingInvestmentMinor??100),minimumInvestorDays:Number(b.minimumInvestorDays??0),loanAnnualRateBps:Number(b.loanAnnualRateBps??0),loanDayCount:Number(b.loanDayCount??365),status:b.status==="active"?"active":"draft",version:Number(b.version??1)});}catch(error){return reply(400,{error:{code:error.code||"INVALID_LOAN_POLICY",message:error.message,requestId:request.requestId}});}
   if(p.status==="active"&&p.loanAnnualRateBps<=0)return reply(400,{error:{code:"LOAN_INTEREST_RATE_REQUIRED",message:"Set a positive annual loan interest rate before activating the borrowing policy.",requestId:request.requestId}});
   const q=await pool.query("insert into investor_platform_private.investor_credit_policies(policy_key,plan_id,currency,minimum_contribution_minor,maximum_contribution_minor,loan_percentage_bps,minimum_loan_minor,maximum_loan_minor,minimum_qualifying_investment_minor,minimum_investor_days,loan_interest_rate_bps,loan_interest_day_count,status,version,updated_by_account_id) values('default',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,1,$13) on conflict(policy_key) do update set plan_id=excluded.plan_id,currency=excluded.currency,minimum_contribution_minor=excluded.minimum_contribution_minor,maximum_contribution_minor=excluded.maximum_contribution_minor,loan_percentage_bps=excluded.loan_percentage_bps,minimum_loan_minor=excluded.minimum_loan_minor,maximum_loan_minor=excluded.maximum_loan_minor,minimum_qualifying_investment_minor=excluded.minimum_qualifying_investment_minor,minimum_investor_days=excluded.minimum_investor_days,loan_interest_rate_bps=excluded.loan_interest_rate_bps,loan_interest_day_count=excluded.loan_interest_day_count,status=excluded.status,version=investor_platform_private.investor_credit_policies.version+1,updated_by_account_id=excluded.updated_by_account_id,updated_at=now() returning plan_id as \"planId\",currency,loan_percentage_bps as \"percentageBps\",minimum_loan_minor as \"minimumLoanMinor\",maximum_loan_minor as \"maximumLoanMinor\",loan_interest_rate_bps as \"loanAnnualRateBps\",loan_interest_day_count as \"loanDayCount\",minimum_qualifying_investment_minor as \"minimumQualifyingInvestmentMinor\",minimum_investor_days as \"minimumInvestorDays\",status,version,updated_at as \"updatedAt\"",[p.planId,p.currency,p.minimumContributionMinor,p.maximumContributionMinor,p.loanLimitFormula.percentageBps,p.loanLimitFormula.minimumLoanMinor,p.loanLimitFormula.maximumLoanMinor,p.minimumQualifyingInvestmentMinor,p.minimumInvestorDays,p.loanAnnualRateBps,p.loanDayCount,p.status,actor]);
   await audit(actor,"admin.loan_policy.updated","policy",null,request.requestId);
   return reply(200,{data:{policy:q.rows[0]}});
  }



  if(route.id==="investor-admin-earnings"){
   const access=await resolveAccess({accountId:actor});
   if(!access?.capabilities?.includes("admin:products:manage")||!access?.roles?.some(role=>role?.key==="super-admin"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const [policy,batches,eligibleSources]=await Promise.all([
     pool.query("select policy_key as \"policyKey\",currency,distribution_share_bps as \"distributionShareBps\",minimum_distribution_minor::text as \"minimumDistributionMinor\",status,version,updated_at as \"updatedAt\" from investor_platform_private.investor_earnings_policies where policy_key='default'"),
     pool.query("select id,batch_key as \"batchKey\",currency,period_start as \"periodStart\",period_end as \"periodEnd\",gross_realized_interest_minor::text as \"grossRealizedInterestMinor\",distribution_share_bps as \"distributionShareBps\",distributable_minor::text as \"distributableMinor\",policy_version as \"policyVersion\",status,created_by_account_id as \"createdByAccountId\",approved_by_account_id as \"approvedByAccountId\",created_by_account_id=$1 as \"createdByCurrentAdmin\",approved_by_account_id=$1 as \"approvedByCurrentAdmin\",created_at as \"createdAt\",approved_at as \"approvedAt\",posted_at as \"postedAt\" from investor_platform_private.investor_earnings_batches order by created_at desc limit 100",[actor]),
     pool.query("select r.id,r.account_id as \"accountId\",r.currency,r.applied_to_interest_minor::text as \"realizedInterestMinor\",r.recorded_at as \"recordedAt\",r.source_reference as \"sourceReference\" from investor_platform_private.investor_loan_repayments r join investor_platform_private.investor_repayment_evidence e on e.id=r.source_evidence_id where e.status='verified' and e.ledger_posted_at is not null and r.applied_to_interest_minor>0 and not exists(select 1 from investor_platform_private.investor_earnings_batch_sources s where s.repayment_id=r.id) order by r.recorded_at asc limit 500")
    ]);
    return reply(200,{data:{policy:policy.rows[0]||null,batches:batches.rows||[],eligibleSources:eligibleSources.rows||[],notice:"Only verified borrower repayments already posted to the loan ledger are eligible. Projections and accrued-but-unpaid interest are excluded. Allocations are internal ledger credits, not cash payouts."}});
   }
   if(request.method==="PUT"){
    const b=await body(request.body);
    const currency=str(b.currency||"KES").toUpperCase(),share=Number(b.distributionShareBps),minimum=Number(b.minimumDistributionMinor??1),status=b.status;
    if(!/^[A-Z]{3}$/.test(currency)||!Number.isInteger(share)||share<0||share>10000||!Number.isSafeInteger(minimum)||minimum<1||!["inactive","active","suspended"].includes(status)||(status==="active"&&share===0)||!Number.isSafeInteger(Number(b.expectedVersion??0))||Number(b.expectedVersion??0)<0)return reply(400,{error:{code:"INVALID_EARNINGS_POLICY",message:"An active policy requires a positive distribution share and a valid policy version.",requestId:request.requestId}});
    const q=await pool.query("insert into investor_platform_private.investor_earnings_policies(policy_key,currency,distribution_share_bps,minimum_distribution_minor,status,version,updated_by_account_id) values('default',$1,$2,$3,$4,1,$5) on conflict(policy_key) do update set currency=excluded.currency,distribution_share_bps=excluded.distribution_share_bps,minimum_distribution_minor=excluded.minimum_distribution_minor,status=excluded.status,version=investor_platform_private.investor_earnings_policies.version+1,updated_by_account_id=excluded.updated_by_account_id,updated_at=now() where investor_platform_private.investor_earnings_policies.version=$6 returning policy_key as \"policyKey\",currency,distribution_share_bps as \"distributionShareBps\",minimum_distribution_minor::text as \"minimumDistributionMinor\",status,version,updated_at as \"updatedAt\"",[currency,share,minimum,status,actor,Number(b.expectedVersion??0)]);
    if(!q.rowCount)return reply(409,{error:{code:"POLICY_VERSION_CONFLICT",message:"Refresh the policy before saving changes.",requestId:request.requestId}});
    await audit(actor,"admin.investor_earnings_policy.updated","earnings-batch",null,request.requestId);
    return reply(200,{data:{policy:q.rows[0],activationDoesNotTriggerDistribution:true}});
   }
   if(request.method==="POST"){
    const b=await body(request.body);
    if(!str(b.batchKey)||str(b.batchKey).length<8||str(b.batchKey).length>180||!Array.isArray(b.repaymentIds)||!b.repaymentIds.length||b.repaymentIds.length>500||b.repaymentIds.some(id=>!idPattern.test(str(id))))return reply(400,{error:{code:"INVALID_EARNINGS_BATCH",requestId:request.requestId}});
    const periodStart=new Date(b.periodStart),periodEnd=new Date(b.periodEnd);
    if(!Number.isFinite(periodStart.getTime())||!Number.isFinite(periodEnd.getTime())||periodEnd<=periodStart)return reply(400,{error:{code:"INVALID_EARNINGS_PERIOD",requestId:request.requestId}});
    if(typeof pool.connect!=="function")return reply(503,{error:{code:"TRANSACTIONAL_DATABASE_UNAVAILABLE",requestId:request.requestId}});
    const client=await pool.connect();let created;
    try{
     await client.query("begin");
     const pq=await client.query("select currency,distribution_share_bps as \"distributionShareBps\",minimum_distribution_minor::text as \"minimumDistributionMinor\",status,version from investor_platform_private.investor_earnings_policies where policy_key='default' for update");
     const policy=pq.rows[0];if(!policy||policy.status!=="active"||Number(policy.distributionShareBps)<=0)throw Object.assign(new Error("Earnings distribution policy is not active with a positive share"),{code:"EARNINGS_POLICY_INACTIVE"});
     const rq=await client.query("select r.id,r.recorded_at as \"recordedAt\",r.applied_to_interest_minor::text as \"appliedToInterestMinor\",r.currency from investor_platform_private.investor_loan_repayments r join investor_platform_private.investor_repayment_evidence e on e.id=r.source_evidence_id where r.id=any($1::uuid[]) and e.status='verified' and e.ledger_posted_at is not null and r.currency=$2",[b.repaymentIds,policy.currency]);
     if(rq.rowCount!==b.repaymentIds.length)throw Object.assign(new Error("Every selected source must be a unique, verified repayment already posted to the ledger and match the policy currency"),{code:"INVALID_REALIZED_SOURCES"});
     const iq=await client.query("select account_id as \"accountId\",principal_minor::text as \"principalMinor\",currency,verification_status as \"verificationStatus\",verified_at as \"verifiedAt\",created_at as \"createdAt\" from investor_platform_private.investor_investments where currency=$1 and verification_status='verified' and coalesce(verified_at,created_at)<$2",[policy.currency,periodEnd.toISOString()]);
     const allocation=buildRealizedEarningsAllocation({periodStart:periodStart.toISOString(),periodEnd:periodEnd.toISOString(),currency:policy.currency,distributionShareBps:Number(policy.distributionShareBps),repayments:rq.rows.map(r=>({...r,appliedToInterestMinor:Number(r.appliedToInterestMinor)})),investments:iq.rows.map(i=>({...i,principalMinor:Number(i.principalMinor)}))});
     if(allocation.distributableMinor<Number(policy.minimumDistributionMinor))throw Object.assign(new Error("Calculated distribution is below the policy minimum"),{code:"BELOW_MINIMUM_DISTRIBUTION"});
     const bq=await client.query("insert into investor_platform_private.investor_earnings_batches(batch_key,currency,period_start,period_end,gross_realized_interest_minor,distribution_share_bps,distributable_minor,policy_version,status,created_by_account_id) values($1,$2,$3,$4,$5,$6,$7,$8,'draft',$9) returning id,batch_key as \"batchKey\",status,gross_realized_interest_minor::text as \"grossRealizedInterestMinor\",distributable_minor::text as \"distributableMinor\"",[str(b.batchKey),allocation.currency,allocation.periodStart,allocation.periodEnd,allocation.grossRealizedInterestMinor,allocation.distributionShareBps,allocation.distributableMinor,policy.version,actor]);
     const batch=bq.rows[0];
     for(const id of allocation.sourceRepaymentIds)await client.query("insert into investor_platform_private.investor_earnings_batch_sources(batch_id,repayment_id,realized_interest_minor) select $1,id,applied_to_interest_minor from investor_platform_private.investor_loan_repayments where id=$2",[batch.id,id]);
     for(const item of allocation.allocations)await client.query("insert into investor_platform_private.investor_earnings_allocations(batch_id,account_id,currency,principal_days,amount_minor) values($1,$2,$3,$4,$5)",[batch.id,item.accountId,allocation.currency,item.principalDays,item.amountMinor]);
     await client.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,'admin.investor_earnings_batch.created','earnings-batch',$2,$3)",[actor,batch.id,request.requestId||null]);
     await client.query("commit");created={...batch,currency:allocation.currency,allocationCount:allocation.allocations.length,totalAllocatedMinor:allocation.totalAllocatedMinor,sourceRepaymentCount:allocation.sourceRepaymentIds.length,status:"draft"};
    }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
    return reply(201,{data:{batch:created,approvalRequired:true,creatorCannotApprove:true,externalMoneyMovement:false}});
   }
   if(request.method==="PATCH"){
    const b=await body(request.body);
    if(!idPattern.test(str(b.id))||!["submit","approve","reject","post"].includes(b.action))return reply(400,{error:{code:"INVALID_EARNINGS_BATCH_ACTION",requestId:request.requestId}});
    if(typeof pool.connect!=="function")return reply(503,{error:{code:"TRANSACTIONAL_DATABASE_UNAVAILABLE",requestId:request.requestId}});
    const client=await pool.connect();let response,notifications=[];
    try{
     await client.query("begin");
     const q=await client.query("select id,batch_key as \"batchKey\",currency,status,created_by_account_id as \"createdByAccountId\",approved_by_account_id as \"approvedByAccountId\",distributable_minor::text as \"distributableMinor\" from investor_platform_private.investor_earnings_batches where id=$1 for update",[b.id]);
     const batch=q.rows[0];if(!batch)throw Object.assign(new Error("Earnings batch not found"),{code:"EARNINGS_BATCH_NOT_FOUND"});
     if(b.action==="submit"){
      if(batch.status!=="draft"||batch.createdByAccountId!==actor)throw Object.assign(new Error("Only the batch creator can submit a draft batch"),{code:"INVALID_EARNINGS_BATCH_STATE"});
      await client.query("update investor_platform_private.investor_earnings_batches set status='pending_approval' where id=$1",[batch.id]);
      await client.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,'admin.investor_earnings_batch.submitted','earnings-batch',$2,$3)",[actor,batch.id,request.requestId||null]);
      response={id:batch.id,status:"pending_approval"};
     }else if(b.action==="approve"||b.action==="reject"){
      if(batch.status!=="pending_approval"||batch.createdByAccountId===actor)throw Object.assign(new Error("A different Super Admin must review this submitted batch"),{code:"DUAL_APPROVAL_REQUIRED"});
      const status=b.action==="approve"?"approved":"rejected";
      await client.query("update investor_platform_private.investor_earnings_batches set status=$2,approved_by_account_id=$3,approved_at=now() where id=$1",[batch.id,status,actor]);
      await client.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,$2,'earnings-batch',$3,$4)",[actor,"admin.investor_earnings_batch."+status,batch.id,request.requestId||null]);
      response={id:batch.id,status,approvedByAccountId:actor};
     }else{
      if(batch.status!=="approved"||batch.approvedByAccountId===actor)throw Object.assign(new Error("Only an approved batch may be posted by an administrator other than the approver"),{code:"EARNINGS_BATCH_NOT_POSTABLE"});
      const aq=await client.query("select id,account_id as \"accountId\",currency,amount_minor::text as \"amountMinor\" from investor_platform_private.investor_earnings_allocations where batch_id=$1 order by account_id for update",[batch.id]);
      for(const item of aq.rows){
       if(Number(item.amountMinor)<=0)continue;
       const ledger=await client.query("insert into investor_platform_private.investor_savings_ledger(account_id,currency,entry_type,amount_minor,idempotency_key,source_earnings_allocation_id) values($1,$2,'realized_interest',$3,$4,$5) on conflict(idempotency_key) do nothing returning id",[item.accountId,item.currency,item.amountMinor,"earnings:"+batch.id+":"+item.id,item.id]);
       if(ledger.rowCount!==1)throw Object.assign(new Error("An earnings allocation ledger entry already exists; batch posting halted for review"),{code:"EARNINGS_LEDGER_IDEMPOTENCY_CONFLICT"});
       await client.query("update investor_platform_private.investor_earnings_allocations set savings_ledger_id=$2 where id=$1",[item.id,ledger.rows[0].id]);
       notifications.push({accountId:item.accountId,allocationId:item.id,amountMinor:Number(item.amountMinor),currency:item.currency});
      }
      await client.query("update investor_platform_private.investor_earnings_batches set status='posted',posted_by_account_id=$2,posted_at=now() where id=$1",[batch.id,actor]);
      await client.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,'admin.investor_earnings_batch.posted','earnings-batch',$2,$3)",[actor,batch.id,request.requestId||null]);
      response={id:batch.id,status:"posted",allocationCount:notifications.length,totalPostedMinor:notifications.reduce((s,n)=>s+n.amountMinor,0),externalMoneyMovement:false};
     }
     await client.query("commit");
    }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
    for(const n of notifications)await notify({accountId:n.accountId,productId:"investor-platform",eventType:"investor_realized_interest_credited",eventId:n.allocationId,title:"Realized interest credited",body:"Verified borrower interest has been allocated to your investor savings ledger.",variables:{amountMinor:n.amountMinor,currency:n.currency}});
    return reply(200,{data:response});
   }
  }

  if(route.id==="investor-notifications"){
   if(request.method==="GET"){
    const q=await pool.query("select notification_id as id,event_type as \"eventType\",title,body,created_at as \"createdAt\",read_at as \"readAt\" from identity_private.notifications where account_id=$1 and product_id='investor-platform' order by created_at desc limit 50",[actor]);
    return reply(200,{data:{notifications:q.rows||[]}});
   }
   const b=await body(request.body);
   if(!idPattern.test(str(b.notificationId)))return reply(400,{error:{code:"INVALID_NOTIFICATION_ID",requestId:request.requestId}});
   const q=await pool.query("update identity_private.notifications set read_at=coalesce(read_at,now()) where notification_id=$1 and account_id=$2 and product_id='investor-platform' returning notification_id as id,read_at as \"readAt\"",[b.notificationId,actor]);
   if(!q.rowCount)return reply(404,{error:{code:"NOTIFICATION_NOT_FOUND",requestId:request.requestId}});
   return reply(200,{data:{updated:true,notification:q.rows[0]}});
  }
  if(route.id==="investor-earnings"){
   const q=await pool.query(`
    select a.id as "allocationId",a.batch_id as "batchId",a.currency,
      a.principal_days::text as "principalDays",a.amount_minor::text as "amountMinor",
      a.created_at as "allocatedAt",b.batch_key as "batchKey",
      b.period_start as "periodStart",b.period_end as "periodEnd",
      b.gross_realized_interest_minor::text as "grossRealizedInterestMinor",
      b.distribution_share_bps as "distributionShareBps",
      b.policy_version as "policyVersion",b.posted_at as "postedAt",
      l.id as "savingsLedgerId",
      coalesce(src.sources,'[]'::json) as sources
    from investor_platform_private.investor_earnings_allocations a
    join investor_platform_private.investor_earnings_batches b on b.id=a.batch_id and b.status='posted'
    join investor_platform_private.investor_savings_ledger l on l.id=a.savings_ledger_id
      and l.account_id=a.account_id and l.entry_type='realized_interest'
      and l.source_earnings_allocation_id=a.id
    left join lateral (
      select json_agg(json_build_object(
        'repaymentId',r.id,
        'realizedInterestMinor',s.realized_interest_minor::text,
        'recordedAt',r.recorded_at,
        'sourceReference',r.source_reference
      ) order by r.recorded_at asc) as sources
      from investor_platform_private.investor_earnings_batch_sources s
      join investor_platform_private.investor_loan_repayments r on r.id=s.repayment_id
      where s.batch_id=b.id
    ) src on true
    where a.account_id=$1
    order by b.posted_at desc,a.created_at desc
    limit 200
   `,[actor]);
   const entries=q.rows||[];
   const totals=new Map();
   for(const entry of entries){
    const key=entry.currency;
    const amount=BigInt(entry.amountMinor||"0");
    totals.set(key,(totals.get(key)||0n)+amount);
   }
   return reply(200,{data:{
    entries,
    totals:[...totals.entries()].map(([currency,amount])=>({currency,creditedMinor:amount.toString()})),
    notice:"Only realized-interest allocations already posted to your internal savings ledger are shown. Pending or projected returns are excluded. These credits are not cash payouts."
   }});
  }

  if(route.id==="investor-account-progress"){
   const [investmentsQ,loansQ,holdsQ,installmentsQ,repaymentsQ,savingsQ]=await Promise.all([
    pool.query("select id,source_reference as \"sourceReference\",currency,principal_minor as \"principalMinor\",created_at as \"createdAt\" from investor_platform_private.investor_investments where account_id=$1 and verification_status='verified' order by created_at asc",[actor]),
    pool.query("select id,currency,original_principal_minor as \"originalPrincipalMinor\",outstanding_principal_minor as \"outstandingPrincipalMinor\",outstanding_interest_minor as \"outstandingInterestMinor\",annual_interest_rate_bps as \"annualInterestRateBps\",day_count_basis as \"dayCountBasis\",agreement_due_at as \"agreementDueAt\",last_interest_accrued_at as \"lastInterestAccruedAt\",total_interest_accrued_minor as \"totalInterestAccruedMinor\",status,opened_at as \"openedAt\" from investor_platform_private.investor_loans where account_id=$1 and status in ('active','defaulted') order by opened_at desc",[actor]),
    pool.query("select loan_id as \"loanId\",held_principal_minor as \"heldPrincipalMinor\",currency,hold_until as \"holdUntil\" from investor_platform_private.investor_principal_holds where account_id=$1 and status='active' order by created_at asc",[actor]),
    pool.query("select id,loan_id as \"loanId\",installment_number as \"installmentNumber\",due_at as \"dueAt\",principal_due_minor as \"principalDueMinor\",interest_due_minor as \"interestDueMinor\",total_due_minor as \"totalDueMinor\",status from investor_platform_private.investor_loan_installments where account_id=$1 and status<>'cancelled' order by due_at asc",[actor]),
    pool.query("select id,loan_id as \"loanId\",received_amount_minor as \"receivedAmountMinor\",applied_to_principal_minor as \"appliedToPrincipalMinor\",applied_to_interest_minor as \"appliedToInterestMinor\",savings_credit_minor as \"savingsCreditMinor\",currency,recorded_at as \"recordedAt\" from investor_platform_private.investor_loan_repayments where account_id=$1 order by recorded_at desc limit 200",[actor]),
    pool.query("select currency,coalesce(sum(amount_minor),0)::text as realized from investor_platform_private.investor_savings_ledger where account_id=$1 and entry_type='realized_interest' group by currency",[actor])
   ]);
   const allInvestments=investmentsQ.rows||[],allLoans=loansQ.rows||[],allHolds=holdsQ.rows||[],allInstallments=installmentsQ.rows||[],allRepaymentRows=repaymentsQ.rows||[];
   const safeMinor=(value)=>{const n=Number(value||0);return Number.isSafeInteger(n)&&n>=0?n:0;};
   const currency=allLoans[0]?.currency||allInvestments[0]?.currency||"KES";
   const investments=allInvestments.filter(row=>row.currency===currency),loans=allLoans.filter(row=>row.currency===currency),holds=allHolds.filter(row=>row.currency===currency);
   const loanIds=new Set(loans.map(loan=>loan.id));
   const installments=allInstallments.filter(item=>loanIds.has(item.loanId)),repaymentRows=allRepaymentRows.filter(item=>loanIds.has(item.loanId));
   const principal=investments.reduce((n,row)=>n+safeMinor(row.principalMinor),0);
   const held=holds.reduce((n,row)=>n+safeMinor(row.heldPrincipalMinor),0);
   if(held>principal)return reply(503,{error:{code:"INVESTOR_HOLD_RECONCILIATION_REQUIRED",requestId:request.requestId}});
   const now=new Date();
   const loanViews=loans.map(loan=>{
    const last=loan.lastInterestAccruedAt||loan.openedAt;
    const accrued=calculateLoanInterestForPeriod({outstandingPrincipalMinor:safeMinor(loan.outstandingPrincipalMinor),annualRateBps:safeMinor(loan.annualInterestRateBps),fromDate:last,toDate:now.toISOString(),dayCount:safeMinor(loan.dayCountBasis)||365});
    return {id:loan.id,currency:loan.currency,originalPrincipalMinor:safeMinor(loan.originalPrincipalMinor),outstandingPrincipalMinor:safeMinor(loan.outstandingPrincipalMinor),outstandingInterestMinor:safeMinor(loan.outstandingInterestMinor),annualInterestRateBps:safeMinor(loan.annualInterestRateBps),dayCountBasis:safeMinor(loan.dayCountBasis)||365,agreementDueAt:loan.agreementDueAt,lastInterestAccruedAt:loan.lastInterestAccruedAt,totalInterestAccruedMinor:safeMinor(loan.totalInterestAccruedMinor),projectedInterestSinceLastAccrualMinor:accrued.interestMinor,projectedInterestThroughNowMinor:safeMinor(loan.outstandingInterestMinor)+accrued.interestMinor,status:loan.status,principalHoldMinor:holds.filter(h=>h.loanId===loan.id).reduce((n,h)=>n+safeMinor(h.heldPrincipalMinor),0),holdUntil:holds.find(h=>h.loanId===loan.id)?.holdUntil||loan.agreementDueAt||null,principalSettlementDue:Boolean(loan.agreementDueAt&&new Date(loan.agreementDueAt)<=now)};
   });
   const schedule=installments.map(item=>({repaymentId:item.id,loanId:item.loanId,dueAt:item.dueAt,amountDueMinor:safeMinor(item.totalDueMinor),principalPaidMinor:item.status==="paid"?safeMinor(item.principalDueMinor):0,interestPaidMinor:item.status==="paid"?safeMinor(item.interestDueMinor):0,status:item.status}));
   const history=repaymentRows.map(item=>({repaymentId:item.id,loanId:item.loanId,dueAt:item.recordedAt,amountDueMinor:safeMinor(item.appliedToPrincipalMinor)+safeMinor(item.appliedToInterestMinor),principalPaidMinor:safeMinor(item.appliedToPrincipalMinor),interestPaidMinor:safeMinor(item.appliedToInterestMinor),status:"paid"}));
   const summary=buildInvestorAccountProgress({currency,investmentPrincipalMinor:principal,realizedInterestAllocatedMinor:safeMinor((savingsQ.rows||[]).find(row=>row.currency===currency)?.realized),investmentEvents:investments.map(item=>({eventId:item.id,occurredAt:item.createdAt,amountMinor:safeMinor(item.principalMinor),status:"verified",label:"Verified contribution"})),loans:loanViews,repayments:schedule,asOf:now.toISOString()});
   return reply(200,{data:{...summary,investment:{...summary.investment,activePrincipalHoldsMinor:held,availableForFurtherInvestmentMinor:principal-held,contributions:investments.map(item=>({id:item.id,sourceReference:item.sourceReference,amountMinor:safeMinor(item.principalMinor),currency:item.currency,recordedAt:item.createdAt}))},borrowing:{...summary.borrowing,loans:loanViews},repayment:{...summary.repayment,installments:schedule,history},notice:"Projected loan interest is an estimate only and is not posted to the loan ledger. Principal holds remain reserved until the agreement due date. No funds are moved by this view."}});
  }
  if(route.id==="investor-loan-account"){
   const [profileQ,policyQ]=await Promise.all([
    pool.query("select account_id as \"accountId\",profile_status as \"profileStatus\",verification_status as \"verificationStatus\",created_at as \"investorSince\" from investor_platform_private.investor_profiles where account_id=$1",[actor]),
    pool.query("select plan_id as \"planId\",currency,minimum_contribution_minor as \"minimumContributionMinor\",maximum_contribution_minor as \"maximumContributionMinor\",loan_percentage_bps as \"percentageBps\",minimum_loan_minor as \"minimumLoanMinor\",maximum_loan_minor as \"maximumLoanMinor\",loan_interest_rate_bps as \"loanAnnualRateBps\",loan_interest_day_count as \"loanDayCount\",minimum_qualifying_investment_minor as \"minimumQualifyingInvestmentMinor\",minimum_investor_days as \"minimumInvestorDays\",status,version from investor_platform_private.investor_credit_policies where policy_key='default'")
   ]);
   const profile=profileQ.rows[0]||null,policyRow=policyQ.rows[0]||null;
   if(!profile)return reply(200,{data:{profile:null,policyConfigured:Boolean(policyRow),qualifyingInvestedPrincipalMinor:0,loanLimitMinor:0,eligibleToRequest:false,blockers:["INVESTOR_PROFILE_REQUIRED"]}});
   if(!policyRow)return reply(200,{data:{profile,policyConfigured:false,qualifyingInvestedPrincipalMinor:0,loanLimitMinor:0,eligibleToRequest:false,blockers:["LOAN_POLICY_NOT_CONFIGURED"]}});
   const principalQ=await pool.query("select coalesce(sum(principal_minor),0)::text as principal from investor_platform_private.investor_investments where account_id=$1 and currency=$2 and verification_status='verified'",[actor,policyRow.currency]);
   const principal=Number(principalQ.rows[0]?.principal||0);
   if(!Number.isSafeInteger(principal))return reply(503,{error:{code:"INVESTMENT_BALANCE_OUT_OF_RANGE",requestId:request.requestId}});
   const policy={...policyRow,loanToInvestmentBps:Number(policyRow.percentageBps),minimumContributionMinor:Number(policyRow.minimumContributionMinor),maximumContributionMinor:Number(policyRow.maximumContributionMinor),minimumQualifyingInvestmentMinor:Number(policyRow.minimumQualifyingInvestmentMinor),minimumInvestorDays:Number(policyRow.minimumInvestorDays),loanAnnualRateBps:Number(policyRow.loanAnnualRateBps),loanDayCount:Number(policyRow.loanDayCount),loanLimitFormula:{type:"investment_percentage",percentageBps:Number(policyRow.percentageBps),minimumLoanMinor:Number(policyRow.minimumLoanMinor),maximumLoanMinor:Number(policyRow.maximumLoanMinor)}};
   const loanLimit=calculateInvestorLoanLimit({qualifyingInvestedPrincipalMinor:principal,loanLimitFormula:policy.loanLimitFormula});
   const blockers=[];
   if(policy.status!=="active")blockers.push("PLAN_NOT_ACTIVE");
   if(policy.loanAnnualRateBps<=0)blockers.push("LOAN_INTEREST_RATE_NOT_CONFIGURED");
   if(profile.profileStatus!=="active")blockers.push("INVESTOR_PROFILE_NOT_ACTIVE");
   if(profile.verificationStatus!=="verified")blockers.push("INVESTOR_NOT_VERIFIED");
   if(principal<policy.minimumQualifyingInvestmentMinor)blockers.push("MINIMUM_INVESTMENT_NOT_MET");
   const tenureDays=Math.max(0,Math.floor((Date.now()-new Date(profile.investorSince).getTime())/86400000));
   if(tenureDays<policy.minimumInvestorDays)blockers.push("MINIMUM_INVESTOR_TENURE_NOT_MET");
   if(loanLimit.effectiveLoanLimitMinor<=0)blockers.push("NO_AVAILABLE_LOAN_LIMIT");
   return reply(200,{data:{profile,policyConfigured:true,policy:{planId:policy.planId,currency:policy.currency,version:policy.version,percentageBps:policy.loanLimitFormula.percentageBps,loanAnnualRateBps:policy.loanAnnualRateBps,loanDayCount:policy.loanDayCount},qualifyingInvestedPrincipalMinor:principal,loanLimitMinor:loanLimit.effectiveLoanLimitMinor,formula:loanLimit,investorTenureDays:tenureDays,eligibleToRequest:blockers.length===0,blockers}});
  }
  if(route.id==="investor-loan-requests"){
   if(request.method==="GET"){
    const q=await pool.query("select id,requested_amount_minor as \"requestedAmountMinor\",currency,purpose,term_days as \"termDays\",loan_limit_minor_at_request as \"loanLimitMinor\",status,created_at as \"createdAt\",updated_at as \"updatedAt\" from investor_platform_private.investor_loan_applications where account_id=$1 order by created_at desc limit 100",[actor]);
    return reply(200,{data:{requests:q.rows||[]}});
   }
   const b=await body(request.body),amount=Number(b.requestedAmountMinor),term=Number(b.termDays),purpose=str(b.purpose);
   if(!Number.isSafeInteger(amount)||amount<1||!Number.isSafeInteger(term)||term<1||term>3650||purpose.length<10||purpose.length>2000)return reply(400,{error:{code:"INVALID_LOAN_REQUEST",message:"Enter a valid amount, a term between 1 and 3,650 days, and a purpose of at least 10 characters.",requestId:request.requestId}});
   const [profileQ,policyQ]=await Promise.all([
    pool.query("select account_id as \"accountId\",profile_status as \"profileStatus\",verification_status as \"verificationStatus\",created_at as \"investorSince\" from investor_platform_private.investor_profiles where account_id=$1",[actor]),
    pool.query("select plan_id as \"planId\",currency,minimum_contribution_minor as \"minimumContributionMinor\",maximum_contribution_minor as \"maximumContributionMinor\",loan_percentage_bps as \"percentageBps\",minimum_loan_minor as \"minimumLoanMinor\",maximum_loan_minor as \"maximumLoanMinor\",loan_interest_rate_bps as \"loanAnnualRateBps\",loan_interest_day_count as \"loanDayCount\",minimum_qualifying_investment_minor as \"minimumQualifyingInvestmentMinor\",minimum_investor_days as \"minimumInvestorDays\",status,version from investor_platform_private.investor_credit_policies where policy_key='default'")
   ]);
   const profile=profileQ.rows[0],row=policyQ.rows[0];
   if(!profile||!row)return reply(409,{error:{code:"INVESTOR_PROFILE_OR_LOAN_POLICY_REQUIRED",requestId:request.requestId}});
   const principalQ=await pool.query("select coalesce(sum(principal_minor),0)::text as principal from investor_platform_private.investor_investments where account_id=$1 and currency=$2 and verification_status='verified'",[actor,row.currency]);
   const principal=Number(principalQ.rows[0]?.principal||0);
   if(!Number.isSafeInteger(principal))return reply(503,{error:{code:"INVESTMENT_BALANCE_OUT_OF_RANGE",requestId:request.requestId}});
   const policy={planId:row.planId,currency:row.currency,minimumContributionMinor:Number(row.minimumContributionMinor),maximumContributionMinor:Number(row.maximumContributionMinor),loanToInvestmentBps:Number(row.percentageBps),loanLimitFormula:{type:"investment_percentage",percentageBps:Number(row.percentageBps),minimumLoanMinor:Number(row.minimumLoanMinor),maximumLoanMinor:Number(row.maximumLoanMinor)},minimumQualifyingInvestmentMinor:Number(row.minimumQualifyingInvestmentMinor),minimumInvestorDays:Number(row.minimumInvestorDays),loanAnnualRateBps:Number(row.loanAnnualRateBps),loanDayCount:Number(row.loanDayCount),status:row.status,version:row.version};
   const result=createInvestorLoanRequest({accountId:actor,requestId:request.requestId,requestedLoanMinor:amount,purpose,termDays:term,qualifyingInvestedPrincipalMinor:principal,investorStatus:profile.profileStatus!=="active"?"suspended":profile.verificationStatus,investmentStatus:principal>0?"active":"unverified",investmentVerified:principal>0,investorSince:profile.investorSince,policy,requestedAt:new Date().toISOString()});
   if(!result.accepted)return reply(409,{error:{code:"LOAN_REQUEST_NOT_ELIGIBLE",blockers:result.blockers,loanLimitMinor:result.loanLimit?.effectiveLoanLimitMinor??0,requestId:request.requestId}});
   const q=await pool.query("insert into investor_platform_private.investor_loan_applications(account_id,request_id,requested_amount_minor,currency,purpose,term_days,loan_limit_minor_at_request,policy_version,loan_interest_rate_bps_at_request,loan_interest_day_count_at_request,eligibility_snapshot,status) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,'pending_review') on conflict(account_id,request_id) do nothing returning id,requested_amount_minor as \"requestedAmountMinor\",currency,purpose,term_days as \"termDays\",status,created_at as \"createdAt\"",[actor,request.requestId,amount,policy.currency,purpose,term,result.loanLimit.effectiveLoanLimitMinor,policy.version,policy.loanAnnualRateBps,policy.loanDayCount,JSON.stringify({loanLimit:result.loanLimit,qualifyingInvestedPrincipalMinor:principal,policyVersion:policy.version,loanAnnualRateBps:policy.loanAnnualRateBps,loanDayCount:policy.loanDayCount})]);
   if(!q.rowCount)return reply(409,{error:{code:"DUPLICATE_LOAN_REQUEST",requestId:request.requestId}});
   await audit(actor,"investor.loan_request.submitted","loan-application",q.rows[0].id,request.requestId);
   await notify({accountId:actor,productId:"investor-platform",eventType:"loan_application_status",eventId:request.requestId,title:"Loan request received",body:"Your loan request has been received and is pending credit review.",variables:{status:"pending_review",amountMinor:amount,currency:policy.currency}});
   return reply(201,{data:{request:q.rows[0],notice:"Your request is submitted for credit review. This is not a loan approval, offer or disbursement."}});
  }
  if(route.id==="investor-admin-loan-review"){
   const access=await resolveAccess({accountId:actor});if(!access?.capabilities?.includes("admin:products:manage")||!access?.roles?.some(role=>role?.key==="super-admin"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const q=await pool.query("select l.id,l.account_id as \"accountId\",l.requested_amount_minor as \"requestedAmountMinor\",l.currency,l.purpose,l.term_days as \"termDays\",l.loan_limit_minor_at_request as \"loanLimitMinor\",l.status,l.created_at as \"createdAt\" from investor_platform_private.investor_loan_applications l order by l.created_at desc limit 200");
    return reply(200,{data:{loanRequests:q.rows||[]}});
   }
   const b=await body(request.body);
   if(!idPattern.test(str(b.id))||!["in_review","information_requested","accepted_for_credit_review","declined"].includes(b.status))return reply(400,{error:{code:"INVALID_LOAN_REVIEW_ACTION",requestId:request.requestId}});
   const q=await pool.query("update investor_platform_private.investor_loan_applications set status=$2,reviewed_by_account_id=$3,reviewed_at=now(),updated_at=now() where id=$1 and status in ('pending_review','in_review','information_requested') returning id,status,account_id as \"accountId\"",[b.id,b.status,actor]);
   if(!q.rowCount)return reply(409,{error:{code:"LOAN_APPLICATION_NOT_REVIEWABLE",requestId:request.requestId}});
   await audit(actor,"admin.loan_request."+b.status,"loan-application",q.rows[0].id,request.requestId);
   await notify({accountId:q.rows[0].accountId,productId:"investor-platform",eventType:"loan_application_status",eventId:request.requestId,title:"Loan request status updated",body:"Your loan request status is now "+q.rows[0].status.replaceAll("_"," ")+".",variables:{status:q.rows[0].status}});
   return reply(200,{data:{updated:true,id:q.rows[0].id,status:q.rows[0].status,loanApproved:false,fundsDisbursed:false}});
  }


  if(route.id==="investor-loan-offers"){
   if(request.method==="GET"){
    const q=await pool.query("select id,application_id as \"applicationId\",version,amount_minor as \"amountMinor\",currency,annual_interest_rate_bps as \"annualInterestRateBps\",day_count_basis as \"dayCountBasis\",term_days as \"termDays\",fee_minor as \"feeMinor\",total_interest_minor as \"totalInterestMinor\",total_repayable_minor as \"totalRepayableMinor\",issued_at as \"issuedAt\",expires_at as \"expiresAt\",agreement_due_at as \"agreementDueAt\",installments,status,created_by_account_id as \"createdByAccountId\",accepted_at as \"acceptedAt\",declined_at as \"declinedAt\",created_at as \"createdAt\" from investor_platform_private.investor_loan_offers where account_id=$1 order by created_at desc limit 100",[actor]);
    return reply(200,{data:{offers:q.rows||[],notice:"Accepting an offer records your decision and makes it eligible for a separate agreement process. It does not create a loan or authorize disbursement."}});
   }
   const b=await body(request.body);
   if(!idPattern.test(str(b.offerId))||!["accept","decline"].includes(b.decision))return reply(400,{error:{code:"INVALID_LOAN_OFFER_DECISION",requestId:request.requestId}});
   const q=await pool.query("with changed as (update investor_platform_private.investor_loan_offers set status=$3,accepted_at=case when $3='accepted' then now() else null end,declined_at=case when $3='declined' then now() else null end,decision_version=version,updated_at=now() where id=$1 and account_id=$2 and status='pending_investor_response' and expires_at>=now() returning id,application_id,account_id,version,status,accepted_at,declined_at,amount_minor,currency), logged as (insert into investor_platform_private.investor_loan_offer_events(offer_id,application_id,account_id,actor_account_id,event_type,offer_version,event_data) select id,application_id,account_id,account_id,$4,version,jsonb_build_object('decision',$5) from changed returning offer_id) select c.id,c.application_id as \"applicationId\",c.account_id as \"accountId\",c.version,c.status,c.accepted_at as \"acceptedAt\",c.declined_at as \"declinedAt\",c.amount_minor as \"amountMinor\",c.currency from changed c join logged l on l.offer_id=c.id",[b.offerId,actor,b.decision==="accept"?"accepted":"declined",b.decision==="accept"?"accepted":"declined",b.decision]);
   if(!q.rowCount)return reply(409,{error:{code:"LOAN_OFFER_NOT_PENDING_OR_EXPIRED",requestId:request.requestId}});
   const offer=q.rows[0];
   await audit(actor,"investor.loan_offer."+b.decision,"application",offer.applicationId,request.requestId);
   await notify({accountId:actor,productId:"investor-platform",eventType:"loan_offer_decision",eventId:offer.id,title:b.decision==="accept"?"Loan offer accepted":"Loan offer declined",body:b.decision==="accept"?"Your acceptance has been recorded. A separate agreement and approval process is still required.":"Your decision to decline the loan offer has been recorded.",variables:{offerId:offer.id,status:offer.status,version:offer.version}});
   return reply(200,{data:{offer,agreementEligible:b.decision==="accept",agreementCreated:false,eligibleForDisbursement:false,disbursementAuthorized:false,moneyMovementPerformed:false}});
  }
  if(route.id==="investor-admin-loan-offers"){
   const access=await resolveAccess({accountId:actor});
   if(!access?.capabilities?.includes("admin:products:manage")||!access?.roles?.some(role=>role?.key==="super-admin"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const q=await pool.query("select o.id,o.application_id as \"applicationId\",o.account_id as \"accountId\",o.version,o.amount_minor as \"amountMinor\",o.currency,o.annual_interest_rate_bps as \"annualInterestRateBps\",o.day_count_basis as \"dayCountBasis\",o.term_days as \"termDays\",o.fee_minor as \"feeMinor\",o.total_interest_minor as \"totalInterestMinor\",o.total_repayable_minor as \"totalRepayableMinor\",o.issued_at as \"issuedAt\",o.expires_at as \"expiresAt\",o.agreement_due_at as \"agreementDueAt\",o.installments,o.status,o.created_by_account_id as \"createdByAccountId\",o.created_at as \"createdAt\",a.requested_amount_minor as \"requestedAmountMinor\",a.loan_limit_minor_at_request as \"loanLimitMinor\",a.status as \"applicationStatus\" from investor_platform_private.investor_loan_offers o join investor_platform_private.investor_loan_applications a on a.id=o.application_id order by o.created_at desc limit 200");
    return reply(200,{data:{offers:q.rows||[]}});
   }
   const b=await body(request.body);
   if(request.method==="POST"){
    if(!idPattern.test(str(b.applicationId)))return reply(400,{error:{code:"INVALID_LOAN_APPLICATION_ID",requestId:request.requestId}});
    const aq=await pool.query("select a.id,a.account_id as \"accountId\",a.requested_amount_minor as \"requestedAmountMinor\",a.currency,a.term_days as \"termDays\",a.loan_limit_minor_at_request as \"loanLimitMinor\",a.status,p.profile_status as \"profileStatus\",p.verification_status as \"verificationStatus\" from investor_platform_private.investor_loan_applications a join investor_platform_private.investor_profiles p on p.account_id=a.account_id where a.id=$1",[b.applicationId]);
    const application=aq.rows?.[0];if(!application)return reply(404,{error:{code:"LOAN_APPLICATION_NOT_FOUND",requestId:request.requestId}});
    if(application.profileStatus!=="active"||application.verificationStatus!=="verified")return reply(409,{error:{code:"VERIFIED_ACTIVE_INVESTOR_REQUIRED",requestId:request.requestId}});
    await pool.query("with expired as (update investor_platform_private.investor_loan_offers set status='expired',updated_at=now() where application_id=$1 and status='pending_investor_response' and expires_at<now() returning id,application_id,account_id,version), logged as (insert into investor_platform_private.investor_loan_offer_events(offer_id,application_id,account_id,actor_account_id,event_type,offer_version,event_data) select id,application_id,account_id,$2,'expired',version,'{}'::jsonb from expired returning offer_id) select offer_id from logged",[b.applicationId,actor]);
    const versionQ=await pool.query("select coalesce(max(version),0)::int as version from investor_platform_private.investor_loan_offers where application_id=$1",[b.applicationId]);
    const expiresAt=str(b.expiresAt),issuedAt=new Date().toISOString();
    const prepared=prepareInvestorLoanOffer({application,amountMinor:Number(b.amountMinor),currency:b.currency,annualInterestRateBps:Number(b.annualInterestRateBps),dayCountBasis:Number(b.dayCountBasis||365),termDays:Number(b.termDays),feeMinor:Number(b.feeMinor||0),expiresAt,installments:b.installments,issuedAt,version:Number(versionQ.rows?.[0]?.version||0)+1});
    if(!prepared.accepted)return reply(400,{error:{code:prepared.code,requestId:request.requestId}});
    const o=prepared.offer;
    const q=await pool.query("with created as (insert into investor_platform_private.investor_loan_offers(application_id,account_id,version,amount_minor,currency,annual_interest_rate_bps,day_count_basis,term_days,fee_minor,total_interest_minor,total_repayable_minor,issued_at,expires_at,agreement_due_at,installments,created_by_account_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16) returning *), logged as (insert into investor_platform_private.investor_loan_offer_events(offer_id,application_id,account_id,actor_account_id,event_type,offer_version,event_data) select id,application_id,account_id,created_by_account_id,'created',version,jsonb_build_object('amountMinor',amount_minor,'currency',currency,'expiresAt',expires_at) from created returning offer_id) select c.id,c.application_id as \"applicationId\",c.account_id as \"accountId\",c.version,c.amount_minor as \"amountMinor\",c.currency,c.annual_interest_rate_bps as \"annualInterestRateBps\",c.day_count_basis as \"dayCountBasis\",c.term_days as \"termDays\",c.fee_minor as \"feeMinor\",c.total_interest_minor as \"totalInterestMinor\",c.total_repayable_minor as \"totalRepayableMinor\",c.issued_at as \"issuedAt\",c.expires_at as \"expiresAt\",c.agreement_due_at as \"agreementDueAt\",c.installments,c.status,c.created_at as \"createdAt\" from created c join logged l on l.offer_id=c.id",[o.applicationId,o.accountId,o.version,o.amountMinor,o.currency,o.annualInterestRateBps,o.dayCountBasis,o.termDays,o.feeMinor,o.totalInterestMinor,o.totalRepayableMinor,o.issuedAt,o.expiresAt,o.agreementDueAt,JSON.stringify(o.installments),actor]);
    const offer=q.rows[0];
    await audit(actor,"admin.loan_offer.created","application",offer.applicationId,request.requestId);
    await notify({accountId:offer.accountId,productId:"investor-platform",eventType:"loan_offer_received",eventId:offer.id,title:"A loan offer is available",body:"A formal loan offer is available in your Investor Platform account. Review the complete terms and expiry before deciding.",variables:{offerId:offer.id,version:offer.version,amountMinor:offer.amountMinor,currency:offer.currency,expiresAt:offer.expiresAt}});
    return reply(201,{data:{offer,agreementCreated:false,disbursementAuthorized:false,moneyMovementPerformed:false}});
   }
   if(!idPattern.test(str(b.offerId))||b.action!=="withdraw")return reply(400,{error:{code:"INVALID_LOAN_OFFER_ADMIN_ACTION",requestId:request.requestId}});
   const q=await pool.query("with changed as (update investor_platform_private.investor_loan_offers set status='withdrawn',withdrawn_at=now(),updated_at=now() where id=$1 and status='pending_investor_response' and created_by_account_id<>$2 returning id,application_id,account_id,version,status), logged as (insert into investor_platform_private.investor_loan_offer_events(offer_id,application_id,account_id,actor_account_id,event_type,offer_version,event_data) select id,application_id,account_id,$2,'withdrawn',version,'{}'::jsonb from changed returning offer_id) select c.id,c.application_id as \"applicationId\",c.account_id as \"accountId\",c.version,c.status from changed c join logged l on l.offer_id=c.id",[b.offerId,actor]);
   if(!q.rowCount)return reply(409,{error:{code:"LOAN_OFFER_NOT_WITHDRAWABLE_OR_SECOND_ADMIN_REQUIRED",requestId:request.requestId}});
   const offer=q.rows[0];
   await audit(actor,"admin.loan_offer.withdrawn","application",offer.applicationId,request.requestId);
   await notify({accountId:offer.accountId,productId:"investor-platform",eventType:"loan_offer_withdrawn",eventId:offer.id,title:"Loan offer withdrawn",body:"A pending loan offer has been withdrawn by the Investor Platform administration team.",variables:{offerId:offer.id,status:"withdrawn"}});
   return reply(200,{data:{offer,moneyMovementPerformed:false}});
  }

  if(route.id==="investor-contribution-evidence"){
   if(request.method==="GET"){
    const q=await pool.query("select id,source_reference as \"sourceReference\",amount_minor as \"amountMinor\",currency,evidence_reference as \"evidenceReference\",status,reviewer_note as \"reviewerNote\",created_at as \"createdAt\",reviewed_at as \"reviewedAt\" from investor_platform_private.investor_contribution_evidence where account_id=$1 order by created_at desc limit 100",[actor]);
    return reply(200,{data:{submissions:q.rows||[]}});
   }
   const b=await body(request.body),amount=Number(b.amountMinor),currency=str(b.currency||"KES").toUpperCase();
   if(!Number.isSafeInteger(amount)||amount<=0||! /^[A-Z]{3}$/.test(currency)||str(b.idempotencyKey).length<8||str(b.idempotencyKey).length>180||str(b.sourceReference).length<4||str(b.sourceReference).length>180||str(b.evidenceReference).length<8||str(b.evidenceReference).length>500)return reply(400,{error:{code:"INVALID_CONTRIBUTION_EVIDENCE",requestId:request.requestId}});
   const profile=await pool.query("select verification_status as \"verificationStatus\" from investor_platform_private.investor_profiles where account_id=$1",[actor]);
   if(profile.rows?.[0]?.verificationStatus!=="verified")return reply(409,{error:{code:"INVESTOR_VERIFICATION_REQUIRED",requestId:request.requestId}});
   const q=await pool.query("insert into investor_platform_private.investor_contribution_evidence(account_id,idempotency_key,source_reference,evidence_reference,amount_minor,currency) values($1,$2,$3,$4,$5,$6) on conflict(account_id,idempotency_key) do nothing returning id,source_reference as \"sourceReference\",amount_minor as \"amountMinor\",currency,status,created_at as \"createdAt\"",[actor,str(b.idempotencyKey),str(b.sourceReference),str(b.evidenceReference),amount,currency]);
   if(!q.rowCount)return reply(409,{error:{code:"DUPLICATE_CONTRIBUTION_SUBMISSION",requestId:request.requestId}});
   await audit(actor,"investor.contribution_evidence.submitted","contribution-evidence",q.rows[0].id,request.requestId);
   await notify({accountId:actor,productId:"investor-platform",eventType:"contribution_evidence_status",eventId:q.rows[0].id,title:"Contribution evidence received",body:"Your contribution evidence has been received and is awaiting independent reconciliation.",variables:{status:"pending_reconciliation",amountMinor:amount,currency}});
   return reply(201,{data:{submission:q.rows[0],principalCredited:false,moneyMovementPerformed:false,notice:"This records evidence for a contribution already sent through an independently configured payment channel. Principal is added to your verified investment total only after reconciliation."}});
  }
  if(route.id==="investor-admin-contribution-evidence"){
   const access=await resolveAccess({accountId:actor});
   if(!access?.capabilities?.includes("admin:products:manage")||!access?.roles?.some(role=>role?.key==="super-admin"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const q=await pool.query("select id,account_id as \"accountId\",source_reference as \"sourceReference\",amount_minor as \"amountMinor\",currency,evidence_reference as \"evidenceReference\",status,reviewer_note as \"reviewerNote\",created_at as \"createdAt\" from investor_platform_private.investor_contribution_evidence order by created_at asc limit 200");
    return reply(200,{data:{submissions:q.rows||[]}});
   }
   const b=await body(request.body);
   if(!idPattern.test(str(b.id))||!["verified","rejected","information_requested"].includes(b.decision)||str(b.reviewerNote).length>2000)return reply(400,{error:{code:"INVALID_CONTRIBUTION_REVIEW",requestId:request.requestId}});
   if(b.decision==="verified"){
    if(str(b.verifiedSourceReference)!==str(b.sourceReference||b.verifiedSourceReference))return reply(400,{error:{code:"SOURCE_REFERENCE_CONFIRMATION_REQUIRED",requestId:request.requestId}});
    if(typeof pool.connect!=="function")return reply(503,{error:{code:"TRANSACTIONAL_DATABASE_UNAVAILABLE",requestId:request.requestId}});
    const client=await pool.connect();let result;
    try{
     await client.query("begin");
     const eq=await client.query("select id,account_id as \"accountId\",source_reference as \"sourceReference\",evidence_reference as \"evidenceReference\",amount_minor as \"amountMinor\",currency,status from investor_platform_private.investor_contribution_evidence where id=$1 for update",[b.id]);
     const evidence=eq.rows?.[0];if(!evidence)throw Object.assign(new Error("Contribution evidence not found"),{code:"CONTRIBUTION_EVIDENCE_NOT_FOUND"});
     if(evidence.status!=="pending_reconciliation")throw Object.assign(new Error("Contribution evidence is no longer pending"),{code:"CONTRIBUTION_EVIDENCE_ALREADY_REVIEWED"});
     if(str(b.verifiedSourceReference)!==str(evidence.sourceReference))throw Object.assign(new Error("The reconciled transaction reference must match exactly"),{code:"SOURCE_REFERENCE_MISMATCH"});
     const inv=await client.query("insert into investor_platform_private.investor_investments(account_id,source_reference,source_type,currency,principal_minor,verification_status,evidence_reference,recorded_by_account_id,verified_by_account_id,verified_at) values($1,$2,'reconciled_payment',$3,$4,'verified',$5,$6,$6,now()) returning id",[evidence.accountId,evidence.sourceReference,evidence.currency,evidence.amountMinor,evidence.evidenceReference,actor]);
     await client.query("update investor_platform_private.investor_contribution_evidence set status='verified',reviewer_account_id=$2,reviewer_note=$3,reviewed_at=now(),verified_investment_id=$4,updated_at=now() where id=$1",[evidence.id,actor,str(b.reviewerNote)||null,inv.rows[0].id]);
     await client.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,'admin.contribution_evidence.verified','contribution-evidence',$2,$3)",[actor,evidence.id,request.requestId||null]);
     await client.query("commit");result={id:evidence.id,investmentId:inv.rows[0].id,accountId:evidence.accountId,amountMinor:evidence.amountMinor,currency:evidence.currency,status:"verified"};
    }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release?.();}
    await notify({accountId:result.accountId,productId:"investor-platform",eventType:"investment_recorded",eventId:result.investmentId,title:"Contribution verified",body:"Your additional contribution has been reconciled and added to your verified invested principal.",variables:{investmentReference:result.investmentId,amountMinor:Number(result.amountMinor),currency:result.currency,status:"verified"}});
    return reply(200,{data:{...result,principalCredited:true,moneyMovementPerformed:false}});
   }
   const q=await pool.query("update investor_platform_private.investor_contribution_evidence set status=$2,reviewer_account_id=$3,reviewer_note=$4,reviewed_at=now(),updated_at=now() where id=$1 and status='pending_reconciliation' returning id,status,account_id as \"accountId\"",[b.id,b.decision,actor,str(b.reviewerNote)||null]);
   if(!q.rowCount)return reply(409,{error:{code:"CONTRIBUTION_EVIDENCE_ALREADY_REVIEWED",requestId:request.requestId}});
   await audit(actor,"admin.contribution_evidence."+b.decision,"contribution-evidence",q.rows[0].id,request.requestId);
   await notify({accountId:q.rows[0].accountId,productId:"investor-platform",eventType:"contribution_evidence_status",eventId:q.rows[0].id,title:"Contribution evidence reviewed",body:"Your contribution evidence is now "+b.decision.replaceAll("_"," ")+".",variables:{status:b.decision}});
   return reply(200,{data:{id:q.rows[0].id,status:b.decision,principalCredited:false,moneyMovementPerformed:false}});
  }
  if(route.id==="investor-repayment-evidence"){
   if(request.method==="GET"){
    const q=await pool.query("select id,loan_id as \"loanId\",received_amount_minor as \"receivedAmountMinor\",currency,external_reference as \"externalReference\",evidence_reference as \"evidenceReference\",overpayment_consent as \"overpaymentConsent\",status,reviewer_note as \"reviewerNote\",created_at as \"createdAt\",reviewed_at as \"reviewedAt\" from investor_platform_private.investor_repayment_evidence where account_id=$1 order by created_at desc limit 100",[actor]);
    return reply(200,{data:{submissions:q.rows||[]}});
   }
   const b=await body(request.body);
   if(!idPattern.test(str(b.loanId)))return reply(400,{error:{code:"INVALID_LOAN_ID",requestId:request.requestId}});
   const loanQ=await pool.query("select id,currency,outstanding_principal_minor as \"outstandingPrincipalMinor\",outstanding_interest_minor as \"outstandingInterestMinor\",status from investor_platform_private.investor_loans where id=$1 and account_id=$2",[b.loanId,actor]);
   const loan=loanQ.rows[0];
   if(!loan||!["active","defaulted"].includes(loan.status))return reply(404,{error:{code:"ACTIVE_LOAN_NOT_FOUND",requestId:request.requestId}});
   const prepared=prepareRepaymentEvidenceSubmission({receivedAmountMinor:b.receivedAmountMinor,outstandingPrincipalMinor:Number(loan.outstandingPrincipalMinor),outstandingInterestMinor:Number(loan.outstandingInterestMinor),currency:loan.currency,externalReference:b.externalReference,evidenceReference:b.evidenceReference,idempotencyKey:b.idempotencyKey,overpaymentToSavingsConsent:b.overpaymentToSavingsConsent});
   const q=await pool.query("insert into investor_platform_private.investor_repayment_evidence(loan_id,account_id,idempotency_key,external_reference,evidence_reference,received_amount_minor,currency,overpayment_consent) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(account_id,idempotency_key) do nothing returning id,loan_id as \"loanId\",received_amount_minor as \"receivedAmountMinor\",currency,external_reference as \"externalReference\",status,created_at as \"createdAt\"",[loan.id,actor,prepared.idempotencyKey,prepared.externalReference,prepared.evidenceReference,prepared.receivedAmountMinor,prepared.currency,prepared.overpaymentConsentCaptured]);
   if(!q.rowCount)return reply(409,{error:{code:"DUPLICATE_REPAYMENT_SUBMISSION",requestId:request.requestId}});
   await audit(actor,"investor.repayment_evidence.submitted","repayment-evidence",q.rows[0].id,request.requestId);
   return reply(201,{data:{submission:q.rows[0],allocationPreview:{appliedToInterestMinor:prepared.appliedToInterestMinor,appliedToPrincipalMinor:prepared.appliedToPrincipalMinor,savingsCreditMinor:prepared.savingsCreditMinor,remainingInterestMinor:prepared.remainingInterestMinor,remainingPrincipalMinor:prepared.remainingPrincipalMinor},notice:"Evidence is pending independent reconciliation. No repayment ledger entry or money movement has occurred."}});
  }
  if(route.id==="investor-admin-repayment-evidence"){
   const access=await resolveAccess({accountId:actor});if(!access?.capabilities?.includes("admin:products:manage")||!access?.roles?.some(role=>role?.key==="super-admin"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const q=await pool.query("select e.id,e.loan_id as \"loanId\",e.account_id as \"accountId\",e.received_amount_minor as \"receivedAmountMinor\",e.currency,e.external_reference as \"externalReference\",e.evidence_reference as \"evidenceReference\",e.overpayment_consent as \"overpaymentConsent\",e.status,e.reviewer_note as \"reviewerNote\",e.created_at as \"createdAt\" from investor_platform_private.investor_repayment_evidence e order by e.created_at asc limit 200");
    return reply(200,{data:{submissions:q.rows||[]}});
   }
   const b=await body(request.body);
   if(b.action==="post_ledger"){
    if(!idPattern.test(str(b.id)))return reply(400,{error:{code:"INVALID_REPAYMENT_EVIDENCE_ID",requestId:request.requestId}});
    if(typeof pool.connect!=="function")return reply(503,{error:{code:"TRANSACTIONAL_DATABASE_UNAVAILABLE",requestId:request.requestId}});
    const client=await pool.connect();let posted;
    try{
     await client.query("begin");
     const eq=await client.query("select id,loan_id as \"loanId\",account_id as \"accountId\",received_amount_minor::text as \"receivedAmountMinor\",currency,external_reference as \"externalReference\",verified_external_reference as \"verifiedExternalReference\",overpayment_consent as \"overpaymentConsent\",status,ledger_posted_at as \"ledgerPostedAt\" from investor_platform_private.investor_repayment_evidence where id=$1 for update",[b.id]);
     const evidence=eq.rows[0];if(!evidence)throw Object.assign(new Error("Evidence not found"),{code:"REPAYMENT_EVIDENCE_NOT_FOUND"});
     const lq=await client.query("select id,account_id as \"accountId\",currency,outstanding_principal_minor::text as \"outstandingPrincipalMinor\",outstanding_interest_minor::text as \"outstandingInterestMinor\",annual_interest_rate_bps as \"annualInterestRateBps\",day_count_basis as \"dayCountBasis\",last_interest_accrued_at as \"lastInterestAccruedAt\",total_interest_accrued_minor::text as \"totalInterestAccruedMinor\",status from investor_platform_private.investor_loans where id=$1 and account_id=$2 for update",[evidence.loanId,evidence.accountId]);
     const loan=lq.rows[0];if(!loan)throw Object.assign(new Error("Loan not found"),{code:"LOAN_OWNERSHIP_MISMATCH"});
     const postedAt=new Date();
     const accrual=calculateLoanInterestForPeriod({outstandingPrincipalMinor:Number(loan.outstandingPrincipalMinor),annualRateBps:Number(loan.annualInterestRateBps),fromDate:loan.lastInterestAccruedAt,toDate:postedAt,dayCount:Number(loan.dayCountBasis)});
     const currentLoan={...loan,outstandingInterestMinor:Number(loan.outstandingInterestMinor)+accrual.interestMinor};
     const plan=buildVerifiedRepaymentLedgerPosting({evidence,loan:currentLoan});
     const repayment=await client.query("insert into investor_platform_private.investor_loan_repayments(loan_id,account_id,idempotency_key,received_amount_minor,applied_to_loan_minor,applied_to_principal_minor,applied_to_interest_minor,savings_credit_minor,overpayment_consent,consent_recorded_at,currency,source_reference,source_evidence_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,case when $8>0 then now() else null end,$10,$11,$12) returning id",[loan.id,loan.accountId,plan.idempotencyKey,plan.receivedAmountMinor,plan.appliedToLoanMinor,plan.appliedToPrincipalMinor,plan.appliedToInterestMinor,plan.savingsCreditMinor,plan.overpaymentConsentCaptured,loan.currency,evidence.externalReference,evidence.id]);
     const repaymentId=repayment.rows[0].id;
     await client.query("update investor_platform_private.investor_loans set outstanding_principal_minor=$2,outstanding_interest_minor=$3,total_interest_accrued_minor=total_interest_accrued_minor+$4,last_interest_accrued_at=$5,status=case when $2=0 and $3=0 then 'settled' else status end,settled_at=case when $2=0 and $3=0 then $5 else settled_at end,updated_at=$5 where id=$1",[loan.id,plan.remainingPrincipalMinor,plan.remainingInterestMinor,accrual.interestMinor,postedAt]);
     if(plan.savingsCreditMinor>0)await client.query("insert into investor_platform_private.investor_savings_ledger(account_id,currency,entry_type,amount_minor,source_repayment_id,idempotency_key) values($1,$2,'loan_overpayment_credit',$3,$4,$5)",[loan.accountId,loan.currency,plan.savingsCreditMinor,repaymentId,"overpayment:"+evidence.id]);
     await client.query("update investor_platform_private.investor_repayment_evidence set ledger_posted_at=now(),ledger_posted_by_account_id=$2,updated_at=now() where id=$1 and ledger_posted_at is null",[evidence.id,actor]);
     await client.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,'admin.repayment_evidence.ledger_posted','repayment-evidence',$2,$3)",[actor,evidence.id,request.requestId||null]);
     await client.query("commit");
     posted={repaymentId,evidenceId:evidence.id,accountId:loan.accountId,...plan};
    }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
    await notify({accountId:posted.accountId,productId:"investor-platform",eventType:"repayment_ledger_posted",eventId:posted.repaymentId,title:"Repayment recorded",body:"Your verified repayment has been recorded against your loan balance.",variables:{repaymentId:posted.repaymentId,appliedToLoanMinor:posted.appliedToLoanMinor,savingsCreditMinor:posted.savingsCreditMinor}});
    return reply(200,{data:{...posted,ledgerPosted:true,moneyMovementPerformed:false,notice:"Internal repayment ledger updated atomically from verified evidence. No external payment or transfer was initiated."}});
   }
   if(!idPattern.test(str(b.id))||!["verified","rejected","information_requested"].includes(b.decision)||str(b.reviewerNote).length>2000)return reply(400,{error:{code:"INVALID_RECONCILIATION_REVIEW",requestId:request.requestId}});
   const existing=await pool.query("select id,loan_id as \"loanId\",account_id as \"accountId\",external_reference as \"externalReference\",status from investor_platform_private.investor_repayment_evidence where id=$1",[b.id]);
   const row=existing.rows[0];
   if(!row)return reply(404,{error:{code:"REPAYMENT_EVIDENCE_NOT_FOUND",requestId:request.requestId}});
   const decision=decideRepaymentReconciliation({submission:{status:row.status,externalReference:row.externalReference},decision:b.decision,reviewerAccountId:actor,verifiedExternalReference:b.verifiedExternalReference});
   const q=await pool.query("update investor_platform_private.investor_repayment_evidence set status=$2,reviewer_account_id=$3,reviewer_note=$4,reviewed_at=now(),verified_external_reference=$5,updated_at=now() where id=$1 and status='pending_reconciliation' returning id,status,account_id as \"accountId\"",[b.id,decision.status,actor,str(b.reviewerNote)||null,b.decision==="verified"?str(b.verifiedExternalReference):null]);
   if(!q.rowCount)return reply(409,{error:{code:"REPAYMENT_EVIDENCE_ALREADY_REVIEWED",requestId:request.requestId}});
   await audit(actor,"admin.repayment_evidence."+decision.status,"repayment-evidence",q.rows[0].id,request.requestId);
   await notify({accountId:q.rows[0].accountId,productId:"investor-platform",eventType:"repayment_evidence_status",eventId:request.requestId,title:"Repayment evidence reviewed",body:"Your repayment evidence is now "+decision.status.replaceAll("_"," ")+".",variables:{status:decision.status}});
   return reply(200,{data:{id:q.rows[0].id,status:decision.status,ledgerPostingEligible:decision.ledgerPostingEligible,ledgerPosted:false,moneyMovementPerformed:false}});
  }


  if(route.id==="investor-admin-due-date-settlements"){
   const access=await resolveAccess({accountId:actor});
   if(!access?.capabilities?.includes("admin:products:manage")||!access?.roles?.some(role=>role?.key==="super-admin"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const [q,requests]=await Promise.all([
     pool.query("select l.id as \"loanId\",l.account_id as \"accountId\",l.currency,l.agreement_due_at as \"agreementDueAt\",l.status,l.outstanding_principal_minor::text as \"outstandingPrincipalMinor\",l.outstanding_interest_minor::text as \"outstandingInterestMinor\",coalesce(sum(h.held_principal_minor),0)::text as \"heldPrincipalMinor\" from investor_platform_private.investor_loans l left join investor_platform_private.investor_principal_holds h on h.loan_id=l.id and h.status='active' where l.status in ('active','defaulted') and l.agreement_due_at is not null and l.agreement_due_at<=now()+interval '30 days' group by l.id order by l.agreement_due_at asc limit 200"),
     pool.query("select id,loan_id as \"loanId\",account_id as \"accountId\",currency,held_principal_minor::text as \"heldPrincipalMinor\",applied_to_principal_minor::text as \"appliedToPrincipalMinor\",released_to_savings_minor::text as \"releasedToSavingsMinor\",status,requested_by_account_id as \"requestedByAccountId\",approved_by_account_id as \"approvedByAccountId\",requested_by_account_id=$1 as \"requestedByCurrentAdmin\",requested_at as \"requestedAt\",settled_at as \"settledAt\" from investor_platform_private.investor_due_date_settlements order by requested_at desc limit 200",[actor])
    ]);
    const previews=buildDueDateSettlementPreview({loans:q.rows||[]});
    return reply(200,{data:{settlements:previews,settlementRequests:requests.rows||[],asOf:new Date().toISOString(),notice:"Preview only. Applying principal requires a separate request and approval by a different Super Admin. No balances change in this read operation."}});
   }
   if(request.method!=="PATCH")return reply(405,{error:{code:"METHOD_NOT_ALLOWED",requestId:request.requestId}});
   const b=await body(request.body);
   if(b.action==="request"&&!idPattern.test(str(b.loanId)))return reply(400,{error:{code:"INVALID_LOAN_ID",requestId:request.requestId}});
   if(["approve","reject"].includes(b.action)&&!idPattern.test(str(b.id)))return reply(400,{error:{code:"INVALID_SETTLEMENT_ID",requestId:request.requestId}});
   if(b.action==="request"&&!str(request.requestId))return reply(400,{error:{code:"REQUEST_ID_REQUIRED",requestId:request.requestId}});
   if(b.action==="request"){
    const loanQ=await pool.query("select id,account_id as \"accountId\",currency,agreement_due_at as \"agreementDueAt\",outstanding_principal_minor::text as \"outstandingPrincipalMinor\",outstanding_interest_minor::text as \"outstandingInterestMinor\",status from investor_platform_private.investor_loans where id=$1",[b.loanId]);
    const loan=loanQ.rows[0];if(!loan)return reply(404,{error:{code:"LOAN_NOT_FOUND",requestId:request.requestId}});
    const holdQ=await pool.query("select id,loan_id as \"loanId\",account_id as \"accountId\",currency,held_principal_minor::text as \"heldPrincipalMinor\",status from investor_platform_private.investor_principal_holds where loan_id=$1 and status='active' order by created_at asc",[b.loanId]);
    const plan=buildDueDatePrincipalSettlement({loan,holds:holdQ.rows||[]});
    const key="due-date-settlement:"+loan.id+":"+String(request.requestId||"").slice(0,120);
    const q=await pool.query("insert into investor_platform_private.investor_due_date_settlements(loan_id,account_id,currency,idempotency_key,held_principal_minor,applied_to_principal_minor,released_to_savings_minor,requested_by_account_id) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,status,requested_at as \"requestedAt\"",[loan.id,loan.accountId,loan.currency,key,plan.heldPrincipalMinor,plan.appliedToPrincipalMinor,plan.releasedToSavingsMinor,actor]);
    await audit(actor,"investor.due_date_settlement.requested","due-date-settlement",q.rows[0].id,request.requestId);
    return reply(201,{data:{request:q.rows[0],preview:plan,approvalRequired:true,requesterCannotApprove:true,moneyMovementPerformed:false}});
   }
   if(b.action==="approve"||b.action==="reject"){
    if(!idPattern.test(str(b.id)))return reply(400,{error:{code:"INVALID_SETTLEMENT_ID",requestId:request.requestId}});
    if(typeof pool.connect!=="function")return reply(503,{error:{code:"TRANSACTIONAL_DATABASE_UNAVAILABLE",requestId:request.requestId}});
    const client=await pool.connect();let result;
    try{
     await client.query("begin");
     const rq=await client.query("select id,loan_id as \"loanId\",account_id as \"accountId\",requested_by_account_id as \"requestedByAccountId\",status from investor_platform_private.investor_due_date_settlements where id=$1 for update",[b.id]);
     const settlement=rq.rows[0];if(!settlement)throw Object.assign(new Error("Settlement request not found"),{code:"SETTLEMENT_NOT_FOUND"});
     if(settlement.status!=="pending_approval")throw Object.assign(new Error("Settlement request is no longer pending"),{code:"SETTLEMENT_NOT_PENDING"});
     if(settlement.requestedByAccountId===actor)throw Object.assign(new Error("A different Super Admin must approve this settlement"),{code:"DUAL_APPROVAL_REQUIRED"});
     if(b.action==="reject"){
      await client.query("update investor_platform_private.investor_due_date_settlements set status='rejected',approved_by_account_id=$2 where id=$1",[b.id,actor]);
      await client.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,'investor.due_date_settlement.rejected','due-date-settlement',$2,$3)",[actor,b.id,request.requestId||null]);
      await client.query("commit");result={id:b.id,status:"rejected"};
     }else{
      const lq=await client.query("select id,account_id as \"accountId\",currency,agreement_due_at as \"agreementDueAt\",outstanding_principal_minor::text as \"outstandingPrincipalMinor\",outstanding_interest_minor::text as \"outstandingInterestMinor\",annual_interest_rate_bps as \"annualInterestRateBps\",day_count_basis as \"dayCountBasis\",last_interest_accrued_at as \"lastInterestAccruedAt\",status from investor_platform_private.investor_loans where id=$1 and account_id=$2 for update",[settlement.loanId,settlement.accountId]);
      const loan=lq.rows[0];if(!loan)throw Object.assign(new Error("Loan not found"),{code:"LOAN_OWNERSHIP_MISMATCH"});
      const hq=await client.query("select id,loan_id as \"loanId\",account_id as \"accountId\",currency,held_principal_minor::text as \"heldPrincipalMinor\",status from investor_platform_private.investor_principal_holds where loan_id=$1 and status='active' order by created_at asc for update",[loan.id]);
      const now=new Date(),accrual=calculateLoanInterestForPeriod({outstandingPrincipalMinor:Number(loan.outstandingPrincipalMinor),annualRateBps:Number(loan.annualInterestRateBps),fromDate:loan.lastInterestAccruedAt,toDate:now,dayCount:Number(loan.dayCountBasis)});
      const currentLoan={...loan,outstandingInterestMinor:Number(loan.outstandingInterestMinor)+accrual.interestMinor};
      const plan=buildDueDatePrincipalSettlement({loan:currentLoan,holds:hq.rows||[],asOf:now.toISOString()});
      if(plan.accountId!==settlement.accountId)throw Object.assign(new Error("Settlement ownership mismatch"),{code:"LOAN_OWNERSHIP_MISMATCH"});
      await client.query("update investor_platform_private.investor_loans set outstanding_principal_minor=$2,outstanding_interest_minor=$3,total_interest_accrued_minor=total_interest_accrued_minor+$4,last_interest_accrued_at=$5,status=case when $2=0 and $3=0 then 'settled' else status end,settled_at=case when $2=0 and $3=0 then $5 else settled_at end,updated_at=$5 where id=$1",[loan.id,plan.remainingPrincipalMinor,currentLoan.outstandingInterestMinor,accrual.interestMinor,now]);
      await client.query("update investor_platform_private.investor_principal_holds set status='released',released_at=$2 where loan_id=$1 and status='active'",[loan.id,now]);
      await client.query("update investor_platform_private.investor_due_date_settlements set held_principal_minor=$2,applied_to_principal_minor=$3,released_to_savings_minor=$4,status='settled',approved_by_account_id=$5,settled_at=$6 where id=$1",[b.id,plan.heldPrincipalMinor,plan.appliedToPrincipalMinor,plan.releasedToSavingsMinor,actor,now]);
      if(plan.releasedToSavingsMinor>0)await client.query("insert into investor_platform_private.investor_savings_ledger(account_id,currency,entry_type,amount_minor,source_due_date_settlement_id,idempotency_key) values($1,$2,'principal_hold_release',$3,$4,$5)",[loan.accountId,loan.currency,plan.releasedToSavingsMinor,b.id,"principal-release:"+b.id]);
      await client.query("insert into investor_platform_private.investor_platform_audit_events(actor_account_id,event_type,entity_type,entity_id,request_id) values($1,'investor.due_date_settlement.approved','due-date-settlement',$2,$3)",[actor,b.id,request.requestId||null]);
      await client.query("commit");result={id:b.id,status:"settled",...plan,interestAccruedMinor:accrual.interestMinor};
     }
    }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
    if(result.status==="settled")await notify({accountId:settlement.accountId,productId:"investor-platform",eventType:"principal_hold_settled",eventId:b.id,title:"Loan principal hold settled",body:"Your reserved principal has been applied at the contractual due date and any excess has been released to savings.",variables:{settlementId:b.id,appliedToPrincipalMinor:result.appliedToPrincipalMinor,releasedToSavingsMinor:result.releasedToSavingsMinor}});
    return reply(200,{data:{...result,approvalRequired:false,moneyMovementPerformed:false,notice:"Internal principal and savings ledgers updated atomically. No external debit, transfer or payment was initiated."}});
   }
   return reply(400,{error:{code:"INVALID_SETTLEMENT_ACTION",requestId:request.requestId}});
  }

  return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
 }catch(error){const raw=String(error?.code||"");const conflict=["23505","NOT_YET_DUE","NO_ACTIVE_PRINCIPAL_HOLD","LOAN_NOT_SETTLEABLE","SETTLEMENT_NOT_PENDING","DUAL_APPROVAL_REQUIRED","HOLD_OWNERSHIP_MISMATCH","LOAN_OWNERSHIP_MISMATCH","CONTRIBUTION_EVIDENCE_ALREADY_REVIEWED","SOURCE_REFERENCE_MISMATCH","ACCEPTED_LOAN_OFFER_REQUIRED","AGREEMENT_NOT_AWAITING_INVESTOR_SIGNATURE","AGREEMENT_ACCOUNT_MISMATCH","AGREEMENT_EXPIRED","INVESTOR_SIGNATURE_REQUIRED","INDEPENDENT_COUNTERSIGN_REQUIRED","AGREEMENT_DOCUMENT_HASH_MISMATCH","AGREEMENT_NOT_EXPIRED","AGREEMENT_NOT_EXPIRABLE","INVESTOR_LOAN_AGREEMENT_INVALID_TRANSITION","INVESTOR_LOAN_AGREEMENT_SIGNATURE_IMMUTABLE"].includes(raw);const badRequest=raw.startsWith("INVALID_")||["AMOUNT_OUT_OF_RANGE","EXPLICIT_AGREEMENT_CONSENT_REQUIRED","REQUIRED_DISCLOSURES_NOT_ACKNOWLEDGED"].includes(raw);const status=["SETTLEMENT_NOT_FOUND","CONTRIBUTION_EVIDENCE_NOT_FOUND","AGREEMENT_NOT_FOUND"].includes(raw)?404:conflict?409:badRequest?400:500;const code=raw==="23505"?"DUPLICATE_RECORD":raw||"INVESTOR_PLATFORM_UNAVAILABLE";return reply(status,{error:{code,requestId:request.requestId}});}
 };
}
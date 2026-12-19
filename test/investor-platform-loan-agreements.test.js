import test from "node:test";
import assert from "node:assert/strict";
import {prepareInvestorLoanAgreement,signInvestorLoanAgreement,countersignInvestorLoanAgreement,expireInvestorLoanAgreement} from "../src/investor-platform/loan-agreements.js";

const offer={id:"11111111-1111-4111-8111-111111111111",applicationId:"22222222-2222-4222-8222-222222222222",accountId:"investor-1",version:2,status:"accepted",amountMinor:80000,currency:"KES",annualInterestRateBps:1200,dayCountBasis:360,termDays:90,feeMinor:500,totalInterestMinor:2400,totalRepayableMinor:82900,issuedAt:"2027-01-01T00:00:00.000Z",expiresAt:"2027-01-10T00:00:00.000Z",agreementDueAt:"2027-04-01T00:00:00.000Z",installments:[{installmentNumber:1,totalDueMinor:82900}],createdByAccountId:"admin-creator"};
const base={offer,agreementId:"agreement-1",version:1,agreementText:"This agreement records the accepted offer terms. It does not authorize any transfer until all separate approvals and regulatory requirements are satisfied.",disclosures:[{id:"fees",title:"Fees",text:"The disclosed fee is included in the total repayable amount."},{id:"risk",title:"Risk",text:"Borrowing creates a repayment obligation and may have consequences if unpaid."}],issuedAt:"2027-01-02T00:00:00.000Z",expiresAt:"2027-01-08T00:00:00.000Z"};

test("prepares immutable agreement snapshot tied to accepted offer version",()=>{
 const result=prepareInvestorLoanAgreement(base);
 assert.equal(result.accepted,true);
 assert.equal(result.agreement.offerVersion,2);
 assert.equal(result.agreement.documentHash.length,64);
 assert.equal(result.agreement.status,"pending_investor_signature");
 assert.equal(result.loanCreated,false);
});

test("requires investor ownership, explicit consent, exact document hash and all required disclosures",()=>{
 const agreement=prepareInvestorLoanAgreement(base).agreement;
 const wrong=signInvestorLoanAgreement({agreement,accountId:"someone-else",typedFullName:"Investor Name",documentHash:agreement.documentHash,consent:true,disclosureAcknowledgements:["fees","risk"],now:"2027-01-03T00:00:00.000Z"});
 assert.equal(wrong.code,"AGREEMENT_ACCOUNT_MISMATCH");
 const missing=signInvestorLoanAgreement({agreement,accountId:"investor-1",typedFullName:"Investor Name",documentHash:agreement.documentHash,consent:true,disclosureAcknowledgements:["fees"],now:"2027-01-03T00:00:00.000Z"});
 assert.equal(missing.code,"REQUIRED_DISCLOSURES_NOT_ACKNOWLEDGED");
 const signed=signInvestorLoanAgreement({agreement,accountId:"investor-1",typedFullName:"Investor Name",documentHash:agreement.documentHash,consent:true,disclosureAcknowledgements:["fees","risk"],now:"2027-01-03T00:00:00.000Z"});
 assert.equal(signed.accepted,true);
 assert.equal(signed.agreement.status,"investor_signed");
 assert.equal(signed.executed,false);
 assert.equal(signed.loanCreated,false);
 assert.equal(signed.disbursementAuthorized,false);
});

test("requires independent authorized Super Admin countersignature",()=>{
 const agreement=prepareInvestorLoanAgreement(base).agreement;
 const signed=signInvestorLoanAgreement({agreement,accountId:"investor-1",typedFullName:"Investor Name",documentHash:agreement.documentHash,consent:true,disclosureAcknowledgements:["fees","risk"],now:"2027-01-03T00:00:00.000Z"}).agreement;
 assert.equal(countersignInvestorLoanAgreement({agreement:signed,adminAccountId:"admin-creator",adminAuthorized:true,documentHash:signed.documentHash,now:"2027-01-04T00:00:00.000Z"}).code,"INDEPENDENT_COUNTERSIGN_REQUIRED");
 const executed=countersignInvestorLoanAgreement({agreement:signed,adminAccountId:"admin-reviewer",adminAuthorized:true,documentHash:signed.documentHash,now:"2027-01-04T00:00:00.000Z"});
 assert.equal(executed.accepted,true);
 assert.equal(executed.agreement.status,"executed");
 assert.equal(executed.loanCreated,false);
 assert.equal(executed.disbursementAuthorized,false);
 assert.equal(executed.moneyMovementPerformed,false);
});

test("expires unsigned or signed agreements after their response deadline",()=>{
 const agreement=prepareInvestorLoanAgreement(base).agreement;
 assert.equal(expireInvestorLoanAgreement({agreement,now:"2027-01-07T00:00:00.000Z"}).code,"AGREEMENT_NOT_EXPIRED");
 const expired=expireInvestorLoanAgreement({agreement,now:"2027-01-09T00:00:00.000Z"});
 assert.equal(expired.accepted,true);
 assert.equal(expired.agreement.status,"expired");
});

test("rejects agreements for unaccepted offers and malformed disclosures",()=>{
 assert.equal(prepareInvestorLoanAgreement({...base,offer:{...offer,status:"pending_investor_response"}}).code,"ACCEPTED_LOAN_OFFER_REQUIRED");
 assert.equal(prepareInvestorLoanAgreement({...base,disclosures:[]}).code,"AGREEMENT_DISCLOSURES_REQUIRED");
});

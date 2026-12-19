import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const html=await readFile(new URL("../digital/investor-platform/index.html",import.meta.url),"utf8");

test("investor workspace can review, accept or decline formal loan offers",()=>{
 for(const value of ['id="investor-loan-offers"','/api/investor/loan-offers','Accept offer','Decline offer','Formal loan agreements'])
  assert.ok(html.includes(value),"missing formal offer UI contract: "+value);
});

test("Super Admin workspace can issue offers only from reviewed loan applications",()=>{
 for(const value of ['id="admin-loan-offer-form"','id="admin-loan-offer-application"','accepted_for_credit_review','/api/admin/investor/loan-offers','Issue formal loan offer'])
  assert.ok(html.includes(value),"missing formal offer administration UI contract: "+value);
});

test("investor workspace exposes full-document agreement review and explicit signature consent",()=>{
 for(const value of ['id="investor-loan-agreements"','Read the complete agreement','Your full legal name','I acknowledge: ','consent to sign this exact document version','/api/investor/loan-agreements'])
  assert.ok(html.includes(value),"missing investor agreement UI contract: "+value);
});

test("Super Admin workspace issues accepted-offer agreements and requires review confirmation",()=>{
 for(const value of ['id="admin-agreement-form"','id="admin-agreement-offer"','id="admin-agreement-text"','id="admin-agreement-disclosures"','confirm that the agreement wording and disclosures have been reviewed','/api/admin/investor/loan-agreements','/api/admin/investor/loan-offers','Record agreement expiry'])
  assert.ok(html.includes(value),"missing admin agreement UI contract: "+value);
});

test("Super Admin cannot issue a generated agreement while legal-review placeholders remain",()=>{
 assert.match(html,/Complete and remove all legal-review placeholders before issuing the agreement/);
 assert.ok(html.includes("/DRAFT FOR LEGAL REVIEW|COMPLETE THIS DRAFT|PLACEHOLDER/i"));
});

test("agreement UI keeps signing separate from loan creation and disbursement",()=>{
 assert.match(html,/does not create a loan or trigger disbursement/);
 assert.match(html,/Signing records your acceptance only; it does not create a loan or trigger disbursement/);
 assert.match(html,/different authorized Super Admin/);
});

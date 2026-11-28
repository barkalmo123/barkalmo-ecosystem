import {test} from "node:test";
import assert from "node:assert/strict";
import {createPayrollTaxProfileService} from "../src/hr/payroll-tax-profile.js";
function setup(){
 const rows=new Map(),audit=[];
 const employee={id:"e1",accountId:"u1",departmentId:"d1",displayName:"Test Employee",jobTitle:"Analyst",status:"active"};
 const domainRepository={
  async list(domain,{employeeId}){return [...rows.values()].filter(r=>r.domainKey===domain&&r.employeeId===employeeId);},
  async insert(domain,payload){const r={...payload,id:"p1",domainKey:domain,version:1};rows.set(r.id,r);return r;},
  async update(domain,id,version,patch){const r=rows.get(id);if(!r||r.version!==version)return null;const n={...r,...patch,version:version+1};rows.set(id,n);return n;}
 };
 const service=createPayrollTaxProfileService({
  employeeRepository:{getByAccountId:async()=>employee,get:async()=>employee},
  domainRepository,authorization:async({permission})=>["hr:payroll:tax-profile:self:manage","hr:payroll:tax-profile:review"].includes(permission),
  scopeResolver:async()=>({allDepartments:false,departmentIds:["d1"]}),audit:async e=>audit.push(e),
  clock:()=>new Date("2026-11-28T00:00:00.000Z")
 });
 return {service,rows,audit};
}
const profile={residencyStatus:"resident",employeePensionContributionMinor:10000,employerPensionContributionMinor:0,postRetirementMedicalMinor:0,mortgageInterestMinor:0,insurancePremiumMinor:0,taxableCashAllowancesMinor:0,bonusCommissionMinor:0,taxableCarBenefitMinor:0,taxableHousingBenefitMinor:0,taxableLoanBenefitMinor:0,taxableMealBenefitMinor:0,otherTaxableBenefitsMinor:0,pensionSchemeRegistered:true,mortgageLenderQualifies:false,pwdExemptionClaimed:false,pwdCertificateValidUntil:"",insurancePolicyType:"none",insuranceBeneficiary:"none",educationPolicyMaturityYears:0};
test("employee declaration is saved pending review",async()=>{const {service,audit}=setup();const saved=await service.saveOwn({actor:{accountId:"u1"},profile,expectedVersion:0});assert.equal(saved.status,"pending_review");assert.equal(saved.employeeId,"e1");assert.equal(audit.length,1);});
test("employee update uses optimistic version and resets review",async()=>{const {service}=setup();const first=await service.saveOwn({actor:{accountId:"u1"},profile,expectedVersion:0});const verified=await service.review({actor:{accountId:"u2"},employeeId:"e1",decision:"verified",reason:"Checked evidence",evidenceReference:"DOC-17",expectedVersion:first.version});assert.equal(verified.status,"verified");const second=await service.saveOwn({actor:{accountId:"u1"},profile,expectedVersion:verified.version});assert.equal(second.status,"pending_review");assert.equal(second.verifiedAt,null);});
test("review cannot verify without an evidence reference",async()=>{const {service}=setup();const first=await service.saveOwn({actor:{accountId:"u1"},profile,expectedVersion:0});await assert.rejects(()=>service.review({actor:{accountId:"u2"},employeeId:"e1",decision:"verified",reason:"Reviewed",evidenceReference:"",expectedVersion:first.version}),{code:"TAX_PROFILE_EVIDENCE_REQUIRED"});});
test("invalid pension and mortgage claims are rejected",async()=>{const {service}=setup();await assert.rejects(()=>service.saveOwn({actor:{accountId:"u1"},profile:{...profile,pensionSchemeRegistered:false},expectedVersion:0}),{code:"INVALID_TAX_PROFILE"});await assert.rejects(()=>service.saveOwn({actor:{accountId:"u1"},profile:{...profile,mortgageInterestMinor:10000,mortgageLenderQualifies:false},expectedVersion:0}),{code:"INVALID_TAX_PROFILE"});});

test("prevents an employee from verifying their own profile",async()=>{const {service}=setup();const first=await service.saveOwn({actor:{accountId:"u1"},profile,expectedVersion:0});await assert.rejects(()=>service.review({actor:{accountId:"u1"},employeeId:"e1",decision:"verified",reason:"Self review",evidenceReference:"DOC-1",expectedVersion:first.version}),{code:"SELF_REVIEW_NOT_ALLOWED"});});
test("rejects education insurance relief when policy maturity is below ten years",async()=>{const {service}=setup();await assert.rejects(()=>service.saveOwn({actor:{accountId:"u1"},profile:{...profile,insurancePremiumMinor:10000,insurancePolicyType:"education",insuranceBeneficiary:"self",educationPolicyMaturityYears:9},expectedVersion:0}),{code:"INVALID_TAX_PROFILE"});});
\ntest("requires a current certificate reference for a PWD exemption claim",async()=>{const {service}=setup();await assert.rejects(()=>service.saveOwn({actor:{accountId:"u1"},profile:{...profile,pwdExemptionClaimed:true},expectedVersion:0}),{code:"INVALID_TAX_PROFILE"});});\n
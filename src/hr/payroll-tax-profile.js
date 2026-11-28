const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const amount=v=>Number.isSafeInteger(v)&&v>=0&&v<=100_000_000_00;
const validDate=v=>typeof v==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;\nconst enums=Object.freeze({
 residencyStatus:["resident","non_resident"],
 insurancePolicyType:["none","life","health","education"],
 insuranceBeneficiary:["none","self","spouse","child"]
});
const fields=Object.freeze([
 "employeePensionContributionMinor","employerPensionContributionMinor",
 "postRetirementMedicalMinor","mortgageInterestMinor","insurancePremiumMinor",
 "taxableCashAllowancesMinor","bonusCommissionMinor","taxableCarBenefitMinor",
 "taxableHousingBenefitMinor","taxableLoanBenefitMinor","taxableMealBenefitMinor",
 "otherTaxableBenefitsMinor","educationPolicyMaturityYears"
]);
function normalize(input){
 if(!input||typeof input!=="object"||Array.isArray(input))fail("INVALID_TAX_PROFILE","A tax profile object is required.");
 if(!enums.residencyStatus.includes(input.residencyStatus))fail("INVALID_TAX_PROFILE","Select resident or non-resident tax status.");
 const out={residencyStatus:input.residencyStatus};
 for(const key of fields){const v=input[key]??0;if(key==="educationPolicyMaturityYears"){if(!Number.isSafeInteger(v)||v<0||v>60)fail("INVALID_TAX_PROFILE","Education policy maturity must be between 0 and 60 years.");}else if(!amount(v))fail("INVALID_TAX_PROFILE",key+" must be a non-negative whole number of KES minor units.");out[key]=v;}
 for(const key of ["pensionSchemeRegistered","mortgageLenderQualifies","pwdExemptionClaimed"]){if(typeof input[key]!=="boolean")fail("INVALID_TAX_PROFILE",key+" must be true or false.");out[key]=input[key];}
 if(!enums.insurancePolicyType.includes(input.insurancePolicyType??"none")||!enums.insuranceBeneficiary.includes(input.insuranceBeneficiary??"none"))fail("INVALID_TAX_PROFILE","Insurance policy details are invalid.");
 out.insurancePolicyType=input.insurancePolicyType??"none";out.insuranceBeneficiary=input.insuranceBeneficiary??"none";\n const pwdUntil=input.pwdCertificateValidUntil??"";if(pwdUntil!==""&&!validDate(pwdUntil))fail("INVALID_TAX_PROFILE","PWD certificate expiry must be a valid date.");out.pwdCertificateValidUntil=pwdUntil;
 for(const key of ["pwdEvidenceReference","pensionEvidenceReference","mortgageEvidenceReference","insuranceEvidenceReference","postRetirementMedicalEvidenceReference"]){const v=input[key]??"";if(typeof v!=="string"||v.length>160)fail("INVALID_TAX_PROFILE",key+" must be a short evidence reference.");out[key]=v.trim();}
 if(out.pwdExemptionClaimed&&(!out.pwdEvidenceReference||!out.pwdCertificateValidUntil))fail("INVALID_TAX_PROFILE","A PWD exemption claim requires an evidence reference and certificate expiry date.");\n if((out.employeePensionContributionMinor>0||out.employerPensionContributionMinor>0)&&!out.pensionSchemeRegistered)fail("INVALID_TAX_PROFILE","Registered pension status must be confirmed before claiming a pension deduction.");
 if(out.mortgageInterestMinor>0&&!input.mortgageLenderQualifies)fail("INVALID_TAX_PROFILE","Mortgage interest can only be declared for a qualifying lender.");
 if(out.insurancePremiumMinor>0&&(out.insurancePolicyType==="none"||out.insuranceBeneficiary==="none"))fail("INVALID_TAX_PROFILE","Insurance policy type and beneficiary are required.");
 if(out.insurancePolicyType==="education"&&out.insurancePremiumMinor>0&&out.educationPolicyMaturityYears<10)fail("INVALID_TAX_PROFILE","Education policies must have a maturity period of at least 10 years to claim insurance relief.");
 return out;
}
export function createPayrollTaxProfileService({employeeRepository,domainRepository,authorization,scopeResolver,audit,clock=()=>new Date()}={}){
 if(!employeeRepository||!domainRepository||typeof authorization!=="function"||typeof scopeResolver!=="function"||typeof audit!=="function")throw new TypeError("Payroll tax profile service requires HR repositories, authorization, scope and audit adapters.");
 async function permit(actor,permission){if(!actor?.accountId)fail("AUTH_REQUIRED","Verified account session required.");let ok=false;try{ok=await authorization({actor,permission});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");}
 async function ownEmployee(actor){const e=await employeeRepository.getByAccountId({accountId:actor.accountId});if(!e||!["active","on_leave"].includes(e.status))fail("EMPLOYEE_PROFILE_NOT_FOUND","An active employee record is required.");return e;}
 async function scopedEmployee(actor,employeeId){const e=await employeeRepository.get({employeeId});if(!e)fail("EMPLOYEE_NOT_FOUND","Employee record not found.");const s=await scopeResolver({actor});if(!s||typeof s.allDepartments!=="boolean"||(!s.allDepartments&&(!Array.isArray(s.departmentIds)||!s.departmentIds.includes(e.departmentId))))fail("FORBIDDEN","Employee is outside your department scope.");return e;}
 async function find(employeeId){return (await domainRepository.list("payroll_tax_profile",{employeeId,limit:1}))[0]??null;}
 async function log(actor,action,employeeId,reason){await audit({actorId:actor.accountId,action,targetId:employeeId,reason,occurredAt:clock().toISOString()});}
 return Object.freeze({
  async getOwn({actor}){await permit(actor,"hr:payroll:tax-profile:self:manage");const e=await ownEmployee(actor);return find(e.id);},
  async saveOwn({actor,profile,expectedVersion=0}){await permit(actor,"hr:payroll:tax-profile:self:manage");const e=await ownEmployee(actor),clean=normalize(profile),current=await find(e.id);if(!Number.isSafeInteger(expectedVersion)||expectedVersion<0)fail("INVALID_VERSION","Expected version must be a non-negative integer.");if((current?.version??0)!==expectedVersion)fail("TAX_PROFILE_STALE","The tax profile changed. Reload it before saving.");const now=clock().toISOString();const payload={...clean,employeeId:e.id,departmentId:e.departmentId,status:"pending_review",declaredBy:actor.accountId,declaredAt:now,verifiedBy:null,verifiedAt:null,reviewReason:null,reviewEvidenceReference:null,reviewedBy:null,reviewedAt:null,createdBy:actor.accountId,version:current?current.version+1:1};const saved=current?await domainRepository.update("payroll_tax_profile",current.id,current.version,payload):await domainRepository.insert("payroll_tax_profile",payload);if(!saved)fail("TAX_PROFILE_STALE","The tax profile changed. Reload it before saving.");await log(actor,"hr.payroll.tax_profile.submitted",e.id,"Employee tax and benefits declaration submitted for review.");return saved;},
  async getForReview({actor,employeeId}){await permit(actor,"hr:payroll:tax-profile:review");const e=await scopedEmployee(actor,employeeId);return {employee:{id:e.id,displayName:e.displayName,departmentId:e.departmentId,jobTitle:e.jobTitle},profile:await find(e.id)};},
  async review({actor,employeeId,decision,reason,evidenceReference,expectedVersion}){await permit(actor,"hr:payroll:tax-profile:review");const e=await scopedEmployee(actor,employeeId),current=await find(e.id);if(e.accountId===actor.accountId)fail("SELF_REVIEW_NOT_ALLOWED","Employees cannot review their own payroll tax profile.");if(!current)fail("TAX_PROFILE_NOT_FOUND","No employee tax profile has been submitted.");if(!["verified","returned"].includes(decision)||!txt(reason)||!Number.isSafeInteger(expectedVersion)||current.version!==expectedVersion)fail("INVALID_TAX_PROFILE_REVIEW","Decision, reason and current profile version are required.");if(decision==="verified"&&!txt(evidenceReference))fail("TAX_PROFILE_EVIDENCE_REQUIRED","A reviewer evidence reference is required before verification.");if(decision==="verified"&&current.pwdExemptionClaimed&&(!validDate(current.pwdCertificateValidUntil)||current.pwdCertificateValidUntil<clock().toISOString().slice(0,10)||!txt(current.pwdEvidenceReference)))fail("TAX_PROFILE_EVIDENCE_REQUIRED","The PWD exemption certificate must be current and its evidence reviewed before verification.");const saved=await domainRepository.update("payroll_tax_profile",current.id,current.version,{status:decision,verifiedBy:decision==="verified"?actor.accountId:null,verifiedAt:decision==="verified"?clock().toISOString():null,reviewReason:reason,reviewEvidenceReference:decision==="verified"?evidenceReference.trim():null,reviewedBy:actor.accountId,reviewedAt:clock().toISOString()});if(!saved)fail("TAX_PROFILE_STALE","The tax profile changed during review.");await log(actor,"hr.payroll.tax_profile."+decision,e.id,reason);return saved;}
 });
}

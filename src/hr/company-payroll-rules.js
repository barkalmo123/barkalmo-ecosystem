const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=9_000_000_000_000;
const date=v=>typeof v==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const period=v=>/^\\d{4}-(0[1-9]|1[0-2])$/.test(v??"");
const RIGHTS=Object.freeze({manage:"hr:payroll:rules:manage",approve:"hr:payroll:rules:approve"});
function validateRule(rule,kind){
 if(!rule||typeof rule!=="object"||!text(rule.code)||!text(rule.label)||!["fixed","percent_gross","progressive"].includes(rule.type))fail("INVALID_PAYROLL_RULE","Each payroll rule needs a code, label and supported calculation type.");
 if(rule.type==="fixed"&&!money(rule.amountMinor))fail("INVALID_PAYROLL_RULE","Fixed payroll rule amount must be a non-negative minor-unit integer.");
 if(rule.type==="percent_gross"&&(!Number.isSafeInteger(rule.rateBps)||rule.rateBps<0||rule.rateBps>100000))fail("INVALID_PAYROLL_RULE","Payroll percentage must be between 0 and 1000 percent in basis points.");
 if(rule.type==="progressive"){
  if(!Array.isArray(rule.brackets)||!rule.brackets.length)fail("INVALID_PAYROLL_RULE","Progressive rules require at least one bracket.");
  let previous=0;
  for(let i=0;i<rule.brackets.length;i++){const b=rule.brackets[i];if(!b||!(b.upToMinor===null||money(b.upToMinor))||!Number.isSafeInteger(b.rateBps)||b.rateBps<0||b.rateBps>100000||(b.upToMinor!==null&&b.upToMinor<=previous)||(i===rule.brackets.length-1&&b.upToMinor!==null)||(i<rule.brackets.length-1&&b.upToMinor===null))fail("INVALID_PAYROLL_RULE","Progressive brackets must be ascending, non-overlapping and end with an unlimited bracket.");previous=b.upToMinor??previous;}
 }
 return Object.freeze({code:rule.code.trim(),label:rule.label.trim(),type:rule.type,...(rule.type==="fixed"?{amountMinor:rule.amountMinor}:rule.type==="percent_gross"?{rateBps:rule.rateBps}:{brackets:rule.brackets.map(b=>({upToMinor:b.upToMinor,rateBps:b.rateBps}))})});
}
function normalize(input){
 if(!input||typeof input!=="object"||!text(input.name)||!date(input.effectiveFrom)||!(input.effectiveTo==null||date(input.effectiveTo))||(input.effectiveTo&&input.effectiveTo<input.effectiveFrom)||!/^[A-Z]{3}$/.test(input.currency??""))fail("INVALID_PAYROLL_RULESET","Name, ISO currency and valid effective dates are required.");
 const groups={earningRules:"earning",deductionRules:"deduction",taxRules:"tax",employerCostRules:"employer"};
 const out={name:input.name.trim(),currency:input.currency,effectiveFrom:input.effectiveFrom,effectiveTo:input.effectiveTo??null,notes:text(input.notes)?input.notes.trim().slice(0,1000):""};
 const seen=new Set();
 for(const [key,kind] of Object.entries(groups)){const rows=input[key]??[];if(!Array.isArray(rows)||rows.length>100)fail("INVALID_PAYROLL_RULESET","Payroll rule groups must be arrays of at most 100 rules.");out[key]=rows.map(r=>{const v=validateRule(r,kind);if(seen.has(v.code))fail("INVALID_PAYROLL_RULESET","Rule codes must be unique across a payroll ruleset.");seen.add(v.code);return v;});}
 if(!out.earningRules.length&&!out.deductionRules.length&&!out.taxRules.length&&!out.employerCostRules.length)fail("INVALID_PAYROLL_RULESET","Configure at least one company payroll rule.");
 return out;
}
function evaluate(rule,base){
 if(rule.type==="fixed")return rule.amountMinor;
 if(rule.type==="percent_gross")return Math.round(base*rule.rateBps/10000);
 let amount=0,lower=0;
 for(const bracket of rule.brackets){const upper=bracket.upToMinor??base,portion=Math.max(0,Math.min(base,upper)-lower);amount+=Math.round(portion*bracket.rateBps/10000);if(base<=upper)break;lower=upper;}
 return amount;
}
/** Company-owned, effective-dated payroll rules. No jurisdiction, government rates or statutory provider is assumed. */
export function createCompanyPayrollRulesService({repository,authorization,audit,clock=()=>new Date()}={}){
 if(!repository||typeof repository.list!=="function"||typeof repository.insert!=="function"||typeof repository.update!=="function"||typeof repository.get!=="function"||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("Company payroll rules require HR-domain persistence, authorization and audit adapters.");
 async function permit(actor,permission){if(!actor?.accountId)fail("AUTH_REQUIRED","Verified account session required.");let ok=false;try{ok=await authorization({actor,permission});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");}
 async function log(actor,action,id,reason){await audit({actorId:actor.accountId,action,targetId:id,reason,occurredAt:clock().toISOString()});}
 async function listActive(){return repository.list("company_payroll_ruleset",{status:"active",limit:500});}
 return Object.freeze({
  permissions:RIGHTS,
  async list({actor,status="active",limit=100}){await permit(actor,RIGHTS.manage);if(!["draft","active","returned","all"].includes(status)||!Number.isSafeInteger(limit)||limit<1||limit>500)fail("INVALID_LIMIT","Invalid payroll ruleset filter.");const rows=status==="all"?await repository.list("company_payroll_ruleset",{limit}):await repository.list("company_payroll_ruleset",{status,limit});return rows.map(({id,name,currency,effectiveFrom,effectiveTo,status,version,createdAt,reviewedAt})=>({id,name,currency,effectiveFrom,effectiveTo,status,version,createdAt,reviewedAt}));},
  async createDraft({actor,ruleset,reason}){await permit(actor,RIGHTS.manage);if(!text(reason))fail("INVALID_PAYROLL_RULESET","An audit reason is required.");const clean=normalize(ruleset);const now=clock().toISOString();const saved=await repository.insert("company_payroll_ruleset",{...clean,status:"draft",createdBy:actor.accountId,createdAt:now,version:1});await log(actor,"hr.payroll.ruleset.created",saved.id,reason);return saved;},
  async review({actor,rulesetId,decision,reason,expectedVersion}){await permit(actor,RIGHTS.approve);if(!text(rulesetId)||!["approved","returned"].includes(decision)||!text(reason)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("INVALID_PAYROLL_RULESET_REVIEW","Ruleset, decision, reason and expected version are required.");const current=await repository.get("company_payroll_ruleset",rulesetId);if(!current||current.status!=="draft"||current.version!==expectedVersion)fail("PAYROLL_RULESET_STALE","Only the current draft ruleset can be reviewed.");if(current.createdBy===actor.accountId)fail("SELF_REVIEW_NOT_ALLOWED","The ruleset creator cannot approve their own payroll rules.");if(decision==="approved"){const overlaps=(await listActive()).filter(r=>r.currency===current.currency&&r.id!==current.id&&current.effectiveFrom<=(r.effectiveTo??"9999-12-31")&&(current.effectiveTo??"9999-12-31")>=r.effectiveFrom);if(overlaps.length)fail("PAYROLL_RULESET_OVERLAP","An active ruleset already covers part of these effective dates for this currency.");}const saved=await repository.update("company_payroll_ruleset",rulesetId,current.version,{status:decision==="approved"?"active":"returned",reviewedBy:actor.accountId,reviewedAt:clock().toISOString(),reviewReason:reason});if(!saved)fail("PAYROLL_RULESET_STALE","Ruleset changed during review.");await log(actor,"hr.payroll.ruleset."+decision,rulesetId,reason);return saved;},
  async getEffectiveForPeriod({payPeriod,currency}){if(!period(payPeriod)||!/^[A-Z]{3}$/.test(currency??""))fail("INVALID_PAY_PERIOD","A valid pay period and ISO currency are required.");const start=payPeriod+"-01",end=payPeriod+"-31";const matches=(await listActive()).filter(r=>r.currency===currency&&r.effectiveFrom<=end&&(!r.effectiveTo||r.effectiveTo>=start));if(matches.length!==1)fail(matches.length?"PAYROLL_RULESET_AMBIGUOUS":"PAYROLL_RULESET_NOT_CONFIGURED",matches.length?"More than one active company ruleset covers this pay period.":"Super Admin has not approved company payroll rules for this currency and period.");return matches[0];},
  async calculate({employee,payPeriod,compensation,attendance,leave,currency}){const ruleset=await this.getEffectiveForPeriod({payPeriod,currency});const base=compensation.baseGrossMinor; if(!money(base)||base<1)fail("INVALID_COMPENSATION","A valid base compensation amount is required.");const earningLines=ruleset.earningRules.map(r=>({code:r.code,label:r.label,amountMinor:evaluate(r,base)}));const grossMinor=base+earningLines.reduce((n,r)=>n+r.amountMinor,0);const deductionLines=[...ruleset.deductionRules,...ruleset.taxRules].map(r=>({code:r.code,label:r.label,amountMinor:evaluate(r,grossMinor),category:ruleset.taxRules.some(t=>t.code===r.code)?"company_tax":"company_deduction"}));const deductionsMinor=deductionLines.reduce((n,r)=>n+r.amountMinor,0);if(!money(grossMinor)||!money(deductionsMinor)||deductionsMinor>grossMinor)fail("INVALID_PAYROLL_RESULT","Company rules produce deductions greater than gross pay.");const employerCostLines=ruleset.employerCostRules.map(r=>({code:r.code,label:r.label,amountMinor:evaluate(r,grossMinor)}));return {grossMinor,deductionsMinor,currency,deductionLines,earningLines,employerCostLines,employerCostsMinor:employerCostLines.reduce((n,r)=>n+r.amountMinor,0),calculationVersion:ruleset.id+":v"+ruleset.version,companyRulesetId:ruleset.id};}
 });
}

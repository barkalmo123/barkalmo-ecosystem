/**
 * Immutable double-entry journal orchestration for Barkalmo company books.
 * All amounts are integer minor units. FX requires separately approved journals.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const validCurrency=v=>typeof v==="string"&&/^[A-Z]{3}$/.test(v);
const COMPANY_SOURCES=new Set(["barkalmo_company","barkalmo_subscription","academy","hybrid_cyber","professional_services","ordering","other_company_income"]);
const RIGHTS=Object.freeze({post:"finance:journal:post",reverse:"finance:journal:reverse",read:"finance:journal:read"});
export function createDoubleEntryLedger({accountRepository,journalRepository,authorization,audit,clock=()=>new Date()}={}){
 if(typeof accountRepository?.get!=="function"||typeof journalRepository?.createPosted!=="function"||typeof journalRepository?.get!=="function"||typeof journalRepository?.getReversalForOriginal!=="function"||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("Chart-of-accounts, journal, authorization and audit adapters are required.");
 async function permit(actor,permission){if(!actor||!txt(actor.accountId))fail("AUTH_REQUIRED","Verified finance identity required.");let ok=false;try{ok=await authorization({actor,permission});}catch{}if(ok!==true)fail("FORBIDDEN","Journal permission denied.");}
 function validateLines(lines,currency){if(!Array.isArray(lines)||lines.length<2)fail("INVALID_JOURNAL","A journal requires at least two lines.");let debit=0,credit=0;for(const line of lines){if(!txt(line.accountId)||!Number.isSafeInteger(line.debitMinor)||line.debitMinor<0||!Number.isSafeInteger(line.creditMinor)||line.creditMinor<0||((line.debitMinor===0)===(line.creditMinor===0)))fail("INVALID_JOURNAL_LINE","Each line must contain exactly one positive debit or credit.");if(line.currency!==currency)fail("CURRENCY_MISMATCH","Every line in a journal must use the same currency.");debit+=line.debitMinor;credit+=line.creditMinor;if(!Number.isSafeInteger(debit)||!Number.isSafeInteger(credit))fail("AMOUNT_OVERFLOW","Journal total exceeds safe integer range.");}if(debit<=0||debit!==credit)fail("UNBALANCED_JOURNAL","Total debits must equal total credits and be greater than zero.");return {debitMinor:debit,creditMinor:credit};}
 return Object.freeze({
  permissions:RIGHTS,
  async postJournal({actor,sourceScope,sourceReference,description,currency,occurredAt,lines,reason,idempotencyKey}){
   await permit(actor,RIGHTS.post);
   if(!COMPANY_SOURCES.has(sourceScope))fail("FINANCIAL_BOUNDARY_VIOLATION","Only Barkalmo company-owned sources may be posted to this ledger.");
   if(!txt(sourceReference)||!txt(description)||!txt(reason)||!txt(idempotencyKey)||!validCurrency(currency)||!Number.isFinite(new Date(occurredAt).getTime()))fail("INVALID_JOURNAL","Source, description, reason, idempotency key, currency and date are required.");
   const totals=validateLines(lines,currency);
   const normalized=[];
   for(const line of lines){const account=await accountRepository.get({accountId:line.accountId});if(!account||account.status!=="active"||account.currency!==currency||account.allowPosting!==true)fail("ACCOUNT_NOT_POSTABLE","Every journal account must be active, postable and use the journal currency.");normalized.push(Object.freeze({accountId:line.accountId,debitMinor:line.debitMinor,creditMinor:line.creditMinor,currency}));}
   const journal=await journalRepository.createPosted({scope:"barkalmo_company",sourceScope,sourceReference,description,currency,occurredAt:new Date(occurredAt).toISOString(),lines:normalized,...totals,status:"posted",postedBy:actor.accountId,postedAt:clock().toISOString(),idempotencyKey});
   if(journalRepository.auditIsAtomic!==true)await audit({actorId:actor.accountId,eventType:"finance.journal.posted",targetId:journal.id,reason,occurredAt:clock().toISOString()});return journal;
  },
  async reverseJournal({actor,journalId,reason,idempotencyKey}){
   await permit(actor,RIGHTS.reverse);if(!txt(journalId)||!txt(reason)||!txt(idempotencyKey))fail("INVALID_REVERSAL","Journal, reason and idempotency key are required.");
   const original=await journalRepository.get({journalId,scope:"barkalmo_company"});if(!original||original.status!=="posted"||original.reversalOf)fail("JOURNAL_NOT_REVERSIBLE","Only an original posted journal can be reversed.");const existingReversal=await journalRepository.getReversalForOriginal({journalId,scope:"barkalmo_company"});if(existingReversal)fail("JOURNAL_ALREADY_REVERSED","A posted journal can be reversed only once.");
   const reversalLines=original.lines.map(line=>({accountId:line.accountId,debitMinor:line.creditMinor,creditMinor:line.debitMinor,currency:line.currency}));
   const reversal=await journalRepository.createPosted({scope:"barkalmo_company",sourceScope:"barkalmo_company",sourceReference:original.sourceReference,description:"Reversal of "+original.id,currency:original.currency,occurredAt:clock().toISOString(),lines:reversalLines,debitMinor:original.creditMinor,creditMinor:original.debitMinor,status:"posted",postedBy:actor.accountId,postedAt:clock().toISOString(),reversalOf:original.id,idempotencyKey});
   if(journalRepository.auditIsAtomic!==true)await audit({actorId:actor.accountId,eventType:"finance.journal.reversed",targetId:reversal.id,reason,occurredAt:clock().toISOString()});return reversal;
  }
 });
}

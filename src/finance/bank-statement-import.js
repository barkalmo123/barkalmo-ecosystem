import {createHash} from "node:crypto";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const validDate=v=>Number.isFinite(new Date(v).getTime());
/**
 * Import normalized statement rows after a trusted malware scanner has attested clean.
 * Original file bytes are hashed in memory and never stored in finance tables.
 */
export function createBankStatementImport({transactionRunner,bankStatementRepository,auditRepository,outboxRepository,maxRows=10000,maxBytes=15*1024*1024}={}){
 if(typeof transactionRunner?.withTransaction!=="function"||typeof bankStatementRepository?.createImport!=="function"||typeof bankStatementRepository?.addLines!=="function"||typeof auditRepository?.append!=="function"||typeof outboxRepository?.createIfAbsent!=="function")throw new TypeError("Transactional bank statement, audit and outbox adapters are required.");
 return Object.freeze({async importStatement({actor,scanStatus,fileBytes,bankAccountRefCiphertext,periodStart,periodEnd,lines,idempotencyKey}){
  if(!actor?.accountId||scanStatus!=="clean")fail("FILE_NOT_CLEARED","A verified finance actor and clean malware-scan result are required.");
  if(!(fileBytes instanceof Uint8Array)||fileBytes.byteLength<1||fileBytes.byteLength>maxBytes)fail("INVALID_FILE","Statement file bytes are required and must be within the configured size limit.");
  if(!Buffer.isBuffer(bankAccountRefCiphertext)||!txt(idempotencyKey)||!validDate(periodStart)||!validDate(periodEnd)||new Date(periodEnd)<new Date(periodStart))fail("INVALID_IMPORT","Encrypted bank account reference, period and idempotency key are required.");
  if(!Array.isArray(lines)||lines.length<1||lines.length>maxRows)fail("INVALID_LINES","Statement must contain between 1 and "+maxRows+" normalized lines.");
  const normalized=lines.map((line,index)=>{
   if(!txt(line.externalLineReference)||!validDate(line.transactionAt)||!Number.isSafeInteger(line.amountMinor)||line.amountMinor<=0||!["credit","debit"].includes(line.direction)||! /^[A-Z]{3}$/.test(line.currency??""))fail("INVALID_STATEMENT_LINE","Invalid bank statement line at row "+(index+1)+".");
   return {externalLineReference:line.externalLineReference.trim(),transactionAt:new Date(line.transactionAt).toISOString(),amountMinor:line.amountMinor,direction:line.direction,currency:line.currency,providerReference:txt(line.providerReference)?line.providerReference.trim():null,description:typeof line.description==="string"?line.description.slice(0,500):null};
  });
  const start=new Date(periodStart);start.setUTCHours(0,0,0,0);const end=new Date(periodEnd);end.setUTCHours(23,59,59,999);
  if(normalized.some(x=>new Date(x.transactionAt)<start||new Date(x.transactionAt)>end))fail("LINE_OUTSIDE_STATEMENT_PERIOD","Every statement line must fall within the declared statement period.");
  if(new Set(normalized.map(x=>x.externalLineReference)).size!==normalized.length)fail("DUPLICATE_LINE_REFERENCE","Statement contains duplicate external line references.");
  const digest=createHash("sha256").update(fileBytes).digest("hex");
  return transactionRunner.withTransaction(async tx=>{
   const imported=await bankStatementRepository.createImport({tx,bankAccountRefCiphertext,digest,periodStart:new Date(periodStart).toISOString().slice(0,10),periodEnd:new Date(periodEnd).toISOString().slice(0,10),importedBy:actor.accountId});
   const savedLines=await bankStatementRepository.addLines({tx,importId:imported.id,lines:normalized});
   if(imported.__created){
    await auditRepository.append({tx,actorId:actor.accountId,eventType:"finance.bank_statement.imported",targetId:imported.id,reason:"Bank statement imported after malware scan",metadata:{digest,lineCount:savedLines.length}});
    await outboxRepository.createIfAbsent({tx,eventType:"finance.bank_statement.imported",aggregateType:"bank_statement_import",aggregateId:imported.id,aggregateVersion:1,idempotencyKey,payload:{importId:imported.id,lineCount:savedLines.length,digest}});
   }
   return Object.freeze({importId:imported.id,digest,lineCount:savedLines.length,replayed:imported.__created===false});
  });
 }});
}

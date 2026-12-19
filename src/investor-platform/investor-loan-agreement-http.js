import {randomUUID} from "node:crypto";
import {prepareInvestorLoanAgreement,signInvestorLoanAgreement,countersignInvestorLoanAgreement,expireInvestorLoanAgreement} from "./loan-agreements.js";

const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const string=value=>typeof value==="string"?value.trim():"";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const response=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
async function readBody(request){
 if(!(request.body instanceof Uint8Array)||!request.body.length)throw Object.assign(new Error("JSON body required"),{code:"INVALID_JSON_BODY"});
 let value;try{value=JSON.parse(new TextDecoder().decode(request.body));}catch{throw Object.assign(new Error("Invalid JSON"),{code:"INVALID_JSON_BODY"});}
 if(!object(value))throw Object.assign(new Error("JSON object required"),{code:"INVALID_JSON_BODY"});
 return value;
}
function fromRow(row){
 const document=object(row.agreementDocument)?row.agreementDocument:{};
 return {...document,agreementId:row.id,version:row.agreementVersion,documentHash:row.documentSha256,
  accountId:row.accountId,offerId:row.offerId,offerVersion:row.offerVersion,createdByAccountId:row.createdByAccountId,
  status:row.status,investorSignedAt:row.investorSignedAt,
  investorSignature:row.investorSignedAt?{typedFullName:row.investorTypedFullName,documentHash:row.documentSha256,consent:row.investorConsent,acknowledgedDisclosureIds:row.investorAcknowledgements||[]}:null,
  countersignedAt:row.countersignedAt,countersignedByAccountId:row.countersignedByAccountId,executedAt:row.executedAt,expiredAt:row.expiredAt};
}
const rowFields=`id,offer_id as "offerId",application_id as "applicationId",account_id as "accountId",
 offer_version as "offerVersion",agreement_version as "agreementVersion",created_by_account_id as "createdByAccountId",
 agreement_document as "agreementDocument",document_sha256 as "documentSha256",status,issued_at as "issuedAt",
 expires_at as "expiresAt",investor_signed_at as "investorSignedAt",investor_typed_full_name as "investorTypedFullName",
 investor_consent as "investorConsent",investor_acknowledgements as "investorAcknowledgements",
 countersigned_at as "countersignedAt",countersigned_by_account_id as "countersignedByAccountId",
 executed_at as "executedAt",expired_at as "expiredAt"`;

export async function dispatchInvestorLoanAgreement({route,request,pool,actor,resolveAccess,notify,audit}={}){
 const admin=route?.id==="investor-admin-loan-agreements";
 if(!admin&&route?.id!=="investor-loan-agreements")return null;
 const access=admin?await resolveAccess({accountId:actor}):null;
 if(admin&&(!access?.capabilities?.includes("admin:products:manage")||!access?.roles?.some(role=>role?.key==="super-admin")))
  return response(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
 if(request.method==="GET"){
  const q=admin
   ?await pool.query(`select ${rowFields} from investor_platform_private.investor_loan_agreements order by created_at desc limit 200`)
   :await pool.query(`select ${rowFields} from investor_platform_private.investor_loan_agreements where account_id=$1 order by created_at desc limit 100`,[actor]);
  return response(200,{data:{agreements:(q.rows||[]).map(row=>({...row,agreement:fromRow(row)}))}});
 }
 if(request.method==="POST"&&admin){
  const b=await readBody(request);
  if(!uuid.test(string(b.offerId))||string(b.agreementText).length<100||string(b.agreementText).length>50000||!Array.isArray(b.disclosures))
   return response(400,{error:{code:"INVALID_AGREEMENT_DOCUMENT",requestId:request.requestId}});
  if(typeof pool.connect!=="function")return response(503,{error:{code:"TRANSACTIONAL_DATABASE_UNAVAILABLE",requestId:request.requestId}});
  const client=await pool.connect();let created;
  try{
   await client.query("begin");
   const offerQ=await client.query(`select id,application_id as "applicationId",account_id as "accountId",version,
    amount_minor as "amountMinor",currency,annual_interest_rate_bps as "annualInterestRateBps",
    day_count_basis as "dayCountBasis",term_days as "termDays",fee_minor as "feeMinor",
    total_interest_minor as "totalInterestMinor",total_repayable_minor as "totalRepayableMinor",
    issued_at::text as "issuedAt",expires_at::text as "expiresAt",agreement_due_at::text as "agreementDueAt",
    installments,status,created_by_account_id as "createdByAccountId"
    from investor_platform_private.investor_loan_offers where id=$1 for update`,[b.offerId]);
   const offer=offerQ.rows[0];if(!offer)throw Object.assign(new Error("Accepted offer not found"),{code:"ACCEPTED_LOAN_OFFER_REQUIRED"});
   const now=new Date().toISOString(),expiry=string(b.expiresAt);
   if(Date.parse(expiry)<=Date.parse(now)||Date.parse(expiry)>Date.parse(offer.expiresAt))
    throw Object.assign(new Error("Agreement expiry must be after issue and no later than the accepted offer expiry"),{code:"INVALID_AGREEMENT_EXPIRY"});
   const prepared=prepareInvestorLoanAgreement({offer,agreementId:randomUUID(),version:Number(b.agreementVersion??1),agreementText:b.agreementText,disclosures:b.disclosures,issuedAt:now,expiresAt:expiry});
   if(!prepared.accepted)throw Object.assign(new Error(prepared.code),{code:prepared.code});
   const agreement=prepared.agreement;
   const inserted=await client.query(`insert into investor_platform_private.investor_loan_agreements
    (id,offer_id,application_id,account_id,offer_version,agreement_version,created_by_account_id,
     agreement_document,agreement_text,disclosures,document_sha256,status,issued_at,expires_at)
    values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10::jsonb,$11,$12,$13,$14)
    returning ${rowFields}`,[agreement.agreementId,agreement.offerId,agreement.offer.applicationId,agreement.accountId,
     agreement.offerVersion,agreement.version,actor,JSON.stringify(agreement),agreement.agreementText,
     JSON.stringify(agreement.disclosures),agreement.documentHash,agreement.status,agreement.issuedAt,agreement.expiresAt]);
   created=inserted.rows[0];
   await client.query(`insert into investor_platform_private.investor_loan_agreement_events
    (agreement_id,offer_id,account_id,actor_account_id,event_type,document_sha256,event_data)
    values($1,$2,$3,$4,'issued',$5,$6::jsonb)`,[agreement.agreementId,agreement.offerId,agreement.accountId,actor,agreement.documentHash,JSON.stringify({agreementVersion:agreement.version,offerVersion:agreement.offerVersion})]);
   await client.query("commit");
  }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
  await audit(actor,"investor.loan_agreement.issued","loan-agreement",created.id,request.requestId);
  await notify({accountId:created.accountId,productId:"investor-platform",eventType:"investor_loan_agreement_issued",eventId:created.id,title:"Loan agreement ready for review",body:"A versioned loan agreement is available in your investor account. Review the complete terms and disclosures before signing.",variables:{agreementId:created.id,documentHash:created.documentSha256}});
  return response(201,{data:{agreement:fromRow(created),loanCreated:false,disbursementAuthorized:false,moneyMovementPerformed:false}});
 }
 if(request.method==="PATCH"){
  const b=await readBody(request);
  if(!uuid.test(string(b.agreementId)))return response(400,{error:{code:"INVALID_AGREEMENT_ID",requestId:request.requestId}});
  if(!admin&&b.action!=="sign")return response(400,{error:{code:"INVALID_AGREEMENT_ACTION",requestId:request.requestId}});
  if(admin&&!["countersign","expire"].includes(b.action))return response(400,{error:{code:"INVALID_AGREEMENT_ACTION",requestId:request.requestId}});
  if(typeof pool.connect!=="function")return response(503,{error:{code:"TRANSACTIONAL_DATABASE_UNAVAILABLE",requestId:request.requestId}});
  const client=await pool.connect();let updated,notifyType,notifyTitle,notifyBody,eventType,eventData;
  try{
   await client.query("begin");
   const q=await client.query(`select ${rowFields} from investor_platform_private.investor_loan_agreements
    where id=$1 ${admin?"":"and account_id=$2"} for update`,admin?[b.agreementId]:[b.agreementId,actor]);
   const row=q.rows[0];if(!row)throw Object.assign(new Error("Agreement not found"),{code:"AGREEMENT_NOT_FOUND"});
   const agreement=fromRow(row);let result;
   if(b.action==="sign"){
    result=signInvestorLoanAgreement({agreement,accountId:actor,typedFullName:b.typedFullName,documentHash:b.documentHash,consent:b.consent,disclosureAcknowledgements:b.disclosureAcknowledgements});
    if(!result.accepted)throw Object.assign(new Error(result.code),{code:result.code});
    const signature=result.agreement.investorSignature;
    const u=await client.query(`update investor_platform_private.investor_loan_agreements set status='investor_signed',
     investor_signed_at=$2,investor_typed_full_name=$3,investor_consent=true,investor_acknowledgements=$4::jsonb,updated_at=now()
     where id=$1 returning ${rowFields}`,[b.agreementId,result.agreement.investorSignedAt,signature.typedFullName,JSON.stringify(signature.acknowledgedDisclosureIds)]);
    updated=u.rows[0];eventType="investor_signed";eventData={typedFullName:signature.typedFullName,consent:true,acknowledgedDisclosureIds:signature.acknowledgedDisclosureIds};
    notifyType="investor_loan_agreement_investor_signed";notifyTitle="Investor signed the loan agreement";notifyBody="The investor has signed the agreement. A separate authorized Super Admin countersignature is still required.";
   }else if(b.action==="countersign"){
    result=countersignInvestorLoanAgreement({agreement,adminAccountId:actor,adminAuthorized:true,documentHash:b.documentHash});
    if(!result.accepted)throw Object.assign(new Error(result.code),{code:result.code});
    const u=await client.query(`update investor_platform_private.investor_loan_agreements set status='executed',
     countersigned_at=$2,countersigned_by_account_id=$3,executed_at=$2,updated_at=now() where id=$1 returning ${rowFields}`,
     [b.agreementId,result.agreement.executedAt,actor]);
    updated=u.rows[0];eventType="admin_countersigned";eventData={countersignedByAccountId:actor,executedAt:result.agreement.executedAt};
    notifyType="investor_loan_agreement_executed";notifyTitle="Loan agreement countersigned";notifyBody="The agreement has been countersigned and recorded. This does not itself create a loan or authorize disbursement.";
   }else{
    result=expireInvestorLoanAgreement({agreement});
    if(!result.accepted)throw Object.assign(new Error(result.code),{code:result.code});
    const u=await client.query(`update investor_platform_private.investor_loan_agreements set status='expired',expired_at=$2,updated_at=now()
     where id=$1 returning ${rowFields}`,[b.agreementId,result.agreement.expiredAt]);
    updated=u.rows[0];eventType="expired";eventData={expiredAt:result.agreement.expiredAt};
    notifyType="investor_loan_agreement_expired";notifyTitle="Loan agreement expired";notifyBody="The agreement response period has expired. A new agreement version may be required.";
   }
   await client.query(`insert into investor_platform_private.investor_loan_agreement_events
    (agreement_id,offer_id,account_id,actor_account_id,event_type,document_sha256,event_data)
    values($1,$2,$3,$4,$5,$6,$7::jsonb)`,[updated.id,updated.offerId,updated.accountId,actor,eventType,updated.documentSha256,JSON.stringify(eventData)]);
   await client.query("commit");
  }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
  await audit(actor,"investor.loan_agreement."+eventType,"loan-agreement",updated.id,request.requestId);
  await notify({accountId:updated.accountId,productId:"investor-platform",eventType:notifyType,eventId:updated.id,title:notifyTitle,body:notifyBody,variables:{agreementId:updated.id,status:updated.status}});
  return response(200,{data:{agreement:fromRow(updated),loanCreated:false,disbursementAuthorized:false,moneyMovementPerformed:false}});
 }
 return response(405,{error:{code:"METHOD_NOT_ALLOWED",requestId:request.requestId}});
}

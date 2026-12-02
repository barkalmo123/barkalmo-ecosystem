const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const first=r=>r?.rows?.[0]??null;
const view=r=>r?({...r,approvalId:r.approval_request_id,claimReference:r.claim_reference,departmentId:r.department_id,amountMinor:Number(r.amount_minor),providerReference:r.provider_reference,paymentOccurredAt:r.payment_occurred_at,submittedBy:r.submitted_by,submittedAt:r.submitted_at,version:Number(r.version)}):null;
export function createPostgresExpenseClaimSettlementRepository({pool}={}){
 if(!pool?.query||!pool?.connect)throw new TypeError("PostgreSQL pool is required.");
 async function tx(work){const c=await pool.connect();try{await c.query("BEGIN");const out=await work(c);await c.query("COMMIT");return out;}catch(e){try{await c.query("ROLLBACK");}catch{}throw e;}finally{c.release?.();}}
 return Object.freeze({
  async create(input){return tx(async c=>{
   const r=await c.query("INSERT INTO finance.expense_claim_settlements(approval_request_id,claim_reference,department_id,amount_minor,currency,submitted_by,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(legal_entity_code,approval_request_id) DO NOTHING RETURNING *",[input.approvalId,input.claimReference,input.departmentId,input.amountMinor,input.currency,input.submittedBy,input.idempotencyKey]);
   let saved=first(r);
   if(!saved){saved=first(await c.query("SELECT * FROM finance.expense_claim_settlements WHERE legal_entity_code='barkalmo_company' AND approval_request_id=$1 FOR UPDATE",[input.approvalId]));if(!saved||saved.claim_reference!==input.claimReference||String(saved.amount_minor)!==String(input.amountMinor)||saved.currency!==input.currency||saved.idempotency_key!==input.idempotencyKey)fail("IDEMPOTENCY_CONFLICT","Settlement already exists with different approved claim details or idempotency key.");}
   if(r.rowCount){await c.query("INSERT INTO finance.expense_claim_settlement_events(settlement_id,event_type,actor_id,reason,metadata) VALUES($1,'settlement_submitted',$2,$3,$4::jsonb)",[saved.id,input.submittedBy,input.reason,JSON.stringify({approvalId:input.approvalId})]);await c.query("INSERT INTO finance.audit_events(actor_id,event_type,target_type,target_id,reason,metadata) VALUES($1,'finance.expense_claim_settlement_prepared','expense_claim_settlement',$2,$3,$4::jsonb)",[input.submittedBy,saved.id,input.reason,JSON.stringify({approvalId:input.approvalId})]);await c.query("INSERT INTO finance.outbox_events(event_type,aggregate_type,aggregate_id,aggregate_version,idempotency_key,payload) VALUES('finance.expense_claim_settlement_prepared','expense_claim_settlement',$1,$2,$3,$4::jsonb) ON CONFLICT(idempotency_key) DO NOTHING",[saved.id,saved.version,"expense-claim-settlement-prepared:"+saved.id,JSON.stringify({settlementId:saved.id,status:saved.status})]);}
   return view(saved);
  });},
  async get({settlementId}){return view(first(await pool.query("SELECT * FROM finance.expense_claim_settlements WHERE id=$1 AND legal_entity_code='barkalmo_company'",[settlementId])));},
  async list({departmentIds=null,status=null,limit=100}={}){if(!Number.isInteger(limit)||limit<1||limit>200)fail("INVALID_QUERY","Invalid settlement list limit.");return (await pool.query("SELECT * FROM finance.expense_claim_settlements WHERE legal_entity_code='barkalmo_company' AND ($1::text[] IS NULL OR department_id=ANY($1)) AND ($2::text IS NULL OR status=$2) ORDER BY submitted_at DESC LIMIT $3",[departmentIds,status,limit])).rows.map(view);},
  async submitReference(input){try{return await tx(async c=>{
   const prior=first(await c.query("SELECT * FROM finance.expense_claim_settlements WHERE id=$1 AND legal_entity_code='barkalmo_company' FOR UPDATE",[input.settlementId]));
   if(!prior||prior.status!=="awaiting_payment"||Number(prior.version)!==input.expectedVersion)fail("SETTLEMENT_CONFLICT","Settlement changed or is no longer awaiting payment.");
   const saved=first(await c.query("UPDATE finance.expense_claim_settlements SET status='awaiting_verification',provider=$2,provider_reference=$3,payment_occurred_at=$4,version=version+1 WHERE id=$1 AND version=$5 RETURNING *",[input.settlementId,input.provider,input.providerReference,input.paymentOccurredAt,input.expectedVersion]));
   if(!saved)fail("SETTLEMENT_CONFLICT","Settlement changed; reload and retry.");
   await c.query("INSERT INTO finance.expense_claim_settlement_events(settlement_id,event_type,actor_id,reason,metadata) VALUES($1,'settlement_submitted',$2,$3,$4::jsonb)",[saved.id,input.submittedBy,input.reason,JSON.stringify({provider:input.provider,providerReference:input.providerReference,paymentOccurredAt:input.paymentOccurredAt,verified:false})]);
   await c.query("INSERT INTO finance.audit_events(actor_id,event_type,target_type,target_id,reason,metadata) VALUES($1,'finance.expense_claim_payment_reference_submitted','expense_claim_settlement',$2,$3,$4::jsonb)",[input.submittedBy,saved.id,input.reason,JSON.stringify({provider:input.provider,providerReference:input.providerReference,verified:false})]);
   await c.query("INSERT INTO finance.outbox_events(event_type,aggregate_type,aggregate_id,aggregate_version,idempotency_key,payload) VALUES('finance.expense_claim_payment_reference_submitted','expense_claim_settlement',$1,$2,$3,$4::jsonb) ON CONFLICT(idempotency_key) DO NOTHING",[saved.id,saved.version,"expense-claim-payment-reference:"+saved.id+":"+saved.version,JSON.stringify({settlementId:saved.id,status:saved.status,verified:false})]);
   return view(saved);
  });}catch(error){if(error?.code==="23505")fail("PROVIDER_REFERENCE_CONFLICT","This provider transaction reference is already attached to another reimbursement.");throw error;}}
 });
}

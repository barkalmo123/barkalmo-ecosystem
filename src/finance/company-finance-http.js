const H=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const txt=v=>typeof v==="string"&&v.trim().length>0;
async function read(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw Object.assign(new Error("A JSON object body is required."),{code:"INVALID_BODY"});let v;try{v=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(new Error("Malformed JSON body."),{code:"INVALID_BODY"});}if(!obj(v))throw Object.assign(new Error("JSON body must be an object."),{code:"INVALID_BODY"});return v;}
function only(b,keys){return Object.keys(b).every(k=>keys.includes(k));}
const mapped={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],FORBIDDEN:[403,"FORBIDDEN"],INVALID_BODY:[400,"INVALID_BODY"],INVALID_ENTRY:[400,"INVALID_ENTRY"],INVALID_MONEY:[400,"INVALID_MONEY"],INVALID_DATE:[400,"INVALID_DATE"],INVALID_SETTLEMENT_EVIDENCE:[400,"INVALID_SETTLEMENT_EVIDENCE"],INVALID_MERCHANT_LIABILITY:[400,"INVALID_MERCHANT_LIABILITY"],FINANCIAL_BOUNDARY_VIOLATION:[422,"FINANCIAL_BOUNDARY_VIOLATION"],INVALID_BUDGET:[400,"INVALID_BUDGET"],INVALID_PERIOD:[400,"INVALID_PERIOD"],INVALID_APPROVAL:[400,"INVALID_APPROVAL"],INVALID_APPROVAL_REQUEST:[400,"INVALID_APPROVAL_REQUEST"],INVALID_APPROVAL_DECISION:[400,"INVALID_APPROVAL_DECISION"],STALE_APPROVAL:[409,"STALE_APPROVAL"],STALE_BUDGET:[409,"STALE_BUDGET"],SEGREGATION_OF_DUTIES:[403,"SEGREGATION_OF_DUTIES"],INVALID_SUPPLIER:[400,"INVALID_SUPPLIER"],INVALID_QUERY:[400,"INVALID_QUERY"],CLAIM_NOT_APPROVED:[409,"CLAIM_NOT_APPROVED"],INVALID_SETTLEMENT_REQUEST:[400,"INVALID_SETTLEMENT_REQUEST"],INVALID_PAYMENT_REFERENCE:[400,"INVALID_PAYMENT_REFERENCE"],SETTLEMENT_CONFLICT:[409,"SETTLEMENT_CONFLICT"],PROVIDER_REFERENCE_CONFLICT:[409,"PROVIDER_REFERENCE_CONFLICT"]};
function failed(e,id){const [status,code]=mapped[e?.code]??[500,"FINANCE_OPERATION_FAILED"];return reply(status,{error:{code,message:status===500?"The finance operation could not be completed.":e.message,requestId:id}});}
const schemas={
 "finance-entry":["type","sourceScope","sourceReference","amountMinor","currency","occurredAt","departmentId","description","reason","idempotencyKey"],
 "finance-settlement":["provider","providerReference","settlementReference","amountMinor","currency","settledAt","sourceScope","reason","idempotencyKey"],
 "finance-merchant-liability":["merchantAccountId","liabilityType","amountMinor","currency","providerReference","reason"],
 "finance-budget-write":["departmentId","period","amountMinor","currency","reason"],
 "finance-budget-decision":["expectedVersion","decision","reason"],
 "finance-supplier":["name","registrationReference","taxReference","contactReference","reason"],
 "finance-approval-write":["kind","referenceId","amountMinor","currency","departmentId","reason","idempotencyKey"],
 "finance-approval-decision":["decision","expectedVersion","reason"],"finance-reimbursement-prepare":["approvalId","idempotencyKey","reason"],"finance-reimbursement-reference":["provider","providerReference","paymentOccurredAt","reason","expectedVersion"]
};
/** Fetch-standard adapter. Identity is supplied by trusted gateway authentication; domain service enforces permissions and scope. */
export function createCompanyFinanceDispatch({service,expenseClaimSettlements=null}={}){
 if(!service)throw new TypeError("Company finance service is required.");
 return async function dispatch(route,req){
  const subject=req.identity?.subject;if(typeof subject!=="string"||!subject)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:req.requestId}});
  if(route.productId!=="finance")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
  const actor={accountId:subject},path=req.pathname,method=req.method;
  try{
   const post=async(id,expected,fn)=>{if(route.id!==id||method!=="POST"||path!==expected)return null;const b=await read(req.body);if(!only(b,schemas[id]) )return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(201,{data:await fn(b)});};
   let r;
   r=await post("finance-entry","/v1/finance/company/entries",b=>service.recordCompanyEntry({actor,...b}));if(r)return r;
   r=await post("finance-settlement","/v1/finance/company/settlement-evidence",b=>service.recordSettlementEvidence({actor,...b}));if(r)return r;
   r=await post("finance-merchant-liability","/v1/finance/merchant-liability-evidence",b=>service.recordMerchantLiabilityNotice({actor,...b}));if(r)return r;
   r=await post("finance-budget-write","/v1/finance/budgets",b=>service.createBudget({actor,...b}));if(r)return r;
   r=await post("finance-supplier","/v1/finance/suppliers",b=>service.registerSupplier({actor,...b}));if(r)return r;
   r=await post("finance-approval-write","/v1/finance/approvals",b=>service.requestApproval({actor,...b}));if(r)return r;
   if(route.id==="finance-approval-list"&&method==="GET"&&path==="/v1/finance/approvals"){const q=new URLSearchParams(req.search??"");for(const k of q.keys())if(!["status","limit"].includes(k)||q.getAll(k).length!==1)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});const status=q.get("status")||"submitted",limit=q.has("limit")?Number(q.get("limit")):100;if(!Number.isSafeInteger(limit)||limit<1||limit>500)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});return reply(200,{data:{approvals:await service.listApprovals({actor,status,limit})}});}
   const budget=path.match(/^\/v1\/finance\/budgets\/([A-Za-z0-9_-]{1,100})\/decision$/);
   if(route.id==="finance-budget-write"&&method==="POST"&&budget){const b=await read(req.body);if(!only(b,schemas["finance-budget-decision"])||!Number.isSafeInteger(b.expectedVersion)||!["approved","rejected"].includes(b.decision)||!txt(b.reason))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(200,{data:await service.approveBudget({actor,budgetId:budget[1],...b})});}
   const approval=path.match(/^\/v1\/finance\/approvals\/([A-Za-z0-9_-]{1,100})\/decision$/);
   if(route.id==="finance-approval-write"&&method==="POST"&&approval){const b=await read(req.body);if(!only(b,schemas["finance-approval-decision"])||!Number.isSafeInteger(b.expectedVersion)||!["approved","rejected","returned"].includes(b.decision)||!txt(b.reason))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(200,{data:await service.decideApproval({actor,approvalId:approval[1],...b})});}
   if(["finance-reimbursements-list","finance-reimbursements-prepare","finance-reimbursement-reference"].includes(route.id)&&!expenseClaimSettlements)return reply(503,{error:{code:"REIMBURSEMENT_ADAPTER_UNAVAILABLE",requestId:req.requestId}});
   if(route.id==="finance-reimbursements-list"&&method==="GET"&&path==="/v1/finance/reimbursements"){const q=new URLSearchParams(req.search??"");for(const k of q.keys())if(!["status","limit"].includes(k)||q.getAll(k).length!==1)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});const status=q.get("status")||null,limit=q.has("limit")?Number(q.get("limit")):100;if(!Number.isSafeInteger(limit)||limit<1||limit>200)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});return reply(200,{data:{reimbursements:await expenseClaimSettlements.list({actor,status,limit})}});}
   if(route.id==="finance-reimbursements-prepare"&&method==="POST"&&path==="/v1/finance/reimbursements"){const b=await read(req.body);if(!only(b,schemas["finance-reimbursement-prepare"]))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(201,{data:await expenseClaimSettlements.prepare({actor,...b})});}
   const reimbursement=path.match(/^\/v1\/finance\/reimbursements\/([A-Za-z0-9_-]{1,100})\/payment-reference$/);
   if(route.id==="finance-reimbursement-reference"&&method==="POST"&&reimbursement){const b=await read(req.body);if(!only(b,schemas["finance-reimbursement-reference"]))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(200,{data:await expenseClaimSettlements.submitReference({actor,settlementId:reimbursement[1],...b})});}
   if(route.id==="finance-dashboard"&&method==="GET"&&path==="/v1/finance/dashboard"){const q=new URLSearchParams(req.search??"");for(const k of q.keys())if(!["period","departmentId"].includes(k)||q.getAll(k).length!==1)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});const period=q.get("period");if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period??""))return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});return reply(200,{data:await service.dashboard({actor,period,departmentId:q.get("departmentId")||null})});}
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
  }catch(e){return failed(e,req.requestId);}
 };
}

const H=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const out=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
async function body(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw Object.assign(new Error("JSON body required."),{code:"INVALID_BODY"});let v;try{v=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(new Error("Invalid JSON."),{code:"INVALID_BODY"});}if(!obj(v))throw Object.assign(new Error("Body must be an object."),{code:"INVALID_BODY"});return v;}
const err=(e,id)=>{const map={AUTH_REQUIRED:401,FORBIDDEN:403,INVALID_BODY:400,INVALID_DATE_RANGE:400,INVALID_LIMIT:400,INVALID_DEPARTMENT_SCOPE:403,INVALID_EMPLOYEE:400,UNVERIFIED_PAYMENT:400,INVALID_EMPLOYEE_ID:400,EMPLOYEE_PROFILE_NOT_FOUND:404,DEPARTMENT_PAYMENTS_UNAVAILABLE:503,WORKPLACE_REQUESTS_UNAVAILABLE:503,INVALID_WORKPLACE_REQUEST:400,INVALID_EXPENSE_AMOUNT:400,INVALID_COMPENSATION:400,INVALID_ATTENDANCE_APPROVAL:400,INVALID_LEAVE_RECONCILIATION:400,INVALID_PAYMENT_EVIDENCE:400,INVALID_TAX_PROFILE:400,INVALID_DOCUMENT_UPLOAD:400,INVALID_DOCUMENT:400,INVALID_EMPLOYEE_ID:400,INVALID_PAYROLL_RULE:400,INVALID_PAYROLL_RULESET:400,INVALID_PAYROLL_RULESET_REVIEW:400,INVALID_RULESET_CLOSE:400,INVALID_PAY_PERIOD:400,INVALID_TAX_PROFILE_REVIEW:400,INVALID_VERSION:400,PAYSLIP_PUBLISH_UNAVAILABLE:503,EMPLOYEE_PROFILE_NOT_FOUND:404,EMPLOYEE_NOT_FOUND:404,ASSET_NOT_FOUND:404,TAX_PROFILE_NOT_FOUND:404,TAX_PROFILE_NOT_VERIFIED:409,DOCUMENT_NOT_FOUND:404,DOCUMENT_RECORD_STALE:409,DOCUMENT_STORAGE_NOT_CONFIGURED:503,DOCUMENT_STORAGE_UNAVAILABLE:503,DOCUMENT_SCAN_UNAVAILABLE:503,DOCUMENT_MALWARE_DETECTED:422,DOCUMENT_TYPE_NOT_ALLOWED:400,DOCUMENT_TOO_LARGE:413,DOCUMENT_CONTENT_INVALID:400,DOCUMENT_NOT_SECURE:409,SELF_REVIEW_NOT_ALLOWED:403,SHIFT_NOT_AVAILABLE:409,ALREADY_CLOCKED_IN:409,OPEN_ATTENDANCE_NOT_FOUND:404,STALE_ATTENDANCE:409,LEAVE_NOT_PENDING:409,LEAVE_NOT_RECONCILED:409,ATTENDANCE_RECORDS_REQUIRED:409,COMPENSATION_PERIOD_OVERLAP:409,EMPLOYEE_NOT_PAYROLL_ELIGIBLE:409,TAX_PROFILE_STALE:409,TAX_PROFILE_EVIDENCE_REQUIRED:409,ATTENDANCE_ALREADY_APPROVED:409,LEAVE_ALREADY_RECONCILED:409,PAYMENT_STATUS_ALREADY_RECORDED:409,PAYROLL_RULESET_STALE:409,PAYROLL_RULESET_NOT_CONFIGURED:409,PAYROLL_RULESET_AMBIGUOUS:409,PAYROLL_RULESET_OVERLAP:409,PAYROLL_RULESET_OVERLAP:409,PAYROLL_RULESET_AMBIGUOUS:409,PAYROLL_RULESET_NOT_CONFIGURED:409};const status=map[e?.code]??500;return out(status,{error:{code:e?.code??"HR_DOMAIN_FAILED",message:status===500?"HR operation temporarily unavailable.":e.message,requestId:id}});};
/** Thin HTTP boundary; authorization, employee ownership, department scope and audit remain in domain services. */
export function createHrDomainDispatch({attendance,assets,performance,selfService,records,auditRead,payrollInputs,payrollRules,privateDocuments,departmentPayments,payrollPreparation}={}){
 if(!attendance||!assets||!performance||!selfService||!records)throw new TypeError("All HR domain services are required.");
 return async (route,req)=>{
  const accountId=req.identity?.subject;if(!accountId)return out(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:req.requestId}});
  if(route.id!=="hr-domain-operations"||route.productId!=="hr")return out(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
  const actor={accountId},path=req.pathname,method=req.method,p=new URLSearchParams(req.search??"");
  try{
    let documentMatch=path.match(/^\/v1\/hr\/domain\/documents\/employees\/([A-Za-z0-9_-]+)\/upload$/);if(method==="POST"&&documentMatch){if(!privateDocuments)return out(503,{error:{code:"PRIVATE_DOCUMENTS_UNAVAILABLE",requestId:req.requestId}});const b=await body(req.body);if(Object.keys(b).some(k=>![ "category","filename","contentType","sizeBytes","reason" ].includes(k)))return out(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return out(201,{data:await privateDocuments.createUpload({actor,employeeId:documentMatch[1],...b})});}
   documentMatch=path.match(/^\/v1\/hr\/domain\/documents\/employees\/([A-Za-z0-9_-]+)$/);if(method==="GET"&&documentMatch){if(!privateDocuments)return out(503,{error:{code:"PRIVATE_DOCUMENTS_UNAVAILABLE",requestId:req.requestId}});return out(200,{data:{documents:await privateDocuments.list({actor,employeeId:documentMatch[1]})}});}
   documentMatch=path.match(/^\/v1\/hr\/domain\/documents\/([A-Za-z0-9_-]+)\/download$/);if(method==="POST"&&documentMatch){if(!privateDocuments)return out(503,{error:{code:"PRIVATE_DOCUMENTS_UNAVAILABLE",requestId:req.requestId}});const b=await body(req.body);if(Object.keys(b).some(k=>k!=="reason"))return out(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return out(200,{data:await privateDocuments.createDownload({actor,documentId:documentMatch[1],reason:b.reason})});}
   if(method==="GET"&&path==="/v1/hr/domain/payroll/rulesets"){if(!payrollRules)return out(503,{error:{code:"PAYROLL_RULES_UNAVAILABLE",requestId:req.requestId}});return out(200,{data:{rulesets:await payrollRules.list({actor,status:p.get("status")||"active",limit:p.has("limit")?Number(p.get("limit")):100})}});}
   if(method==="POST"&&path==="/v1/hr/domain/payroll/rulesets"){if(!payrollRules)return out(503,{error:{code:"PAYROLL_RULES_UNAVAILABLE",requestId:req.requestId}});const b=await body(req.body);return out(201,{data:{ruleset:await payrollRules.createDraft({actor,...b})}});}
   let rulesetMatch=path.match(/^\/v1\/hr\/domain\/payroll\/rulesets\/([A-Za-z0-9_-]+)\/review$/);
   let closeRulesetMatch=path.match(/^\/v1\/hr\/domain\/payroll\/rulesets\/([A-Za-z0-9_-]+)\/close$/);if(method==="PATCH"&&closeRulesetMatch){if(!payrollRules)return out(503,{error:{code:"PAYROLL_RULES_UNAVAILABLE",requestId:req.requestId}});const b=await body(req.body);if(Object.keys(b).some(k=>![ "effectiveTo","reason","expectedVersion" ].includes(k)))return out(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return out(200,{data:{ruleset:await payrollRules.closeActive({actor,rulesetId:closeRulesetMatch[1],...b})}});}
if(method==="POST"&&rulesetMatch){if(!payrollRules)return out(503,{error:{code:"PAYROLL_RULES_UNAVAILABLE",requestId:req.requestId}});const b=await body(req.body);return out(200,{data:{ruleset:await payrollRules.review({actor,rulesetId:rulesetMatch[1],...b})}});}
   if(method==="GET"&&path==="/v1/hr/domain/payroll/rulesets/effective"){if(!payrollRules)return out(503,{error:{code:"PAYROLL_RULES_UNAVAILABLE",requestId:req.requestId}});return out(200,{data:{ruleset:await payrollRules.getEffective({actor,payPeriod:p.get("period"),currency:p.get("currency")})}});}
  if(method==="POST"&&path==="/v1/hr/domain/payroll/compensation"){const b=await body(req.body);return out(201,{data:{compensation:await payrollInputs.setCompensation({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/payroll/attendance-approvals"){const b=await body(req.body);return out(201,{data:{approval:await payrollInputs.approveAttendance({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/payroll/leave-reconciliations"){const b=await body(req.body);return out(201,{data:{reconciliation:await payrollInputs.reconcileLeave({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/payroll/payment-status"){const b=await body(req.body);return out(201,{data:{paymentStatus:await payrollInputs.recordPaymentStatus({actor,...b})}});}
   if(method==="GET"&&path==="/v1/hr/domain/audit")return out(200,{data:{rows:await auditRead({actor,limit:p.has("limit")?Number(p.get("limit")):100})}});
   if(method==="GET"&&path==="/v1/hr/domain/self")return out(200,{data:{dashboard:await selfService.dashboard({actor}),record:await records.myRecord({actor,payPeriod:p.get("payPeriod")||null})}});
   if(method==="GET"&&path==="/v1/hr/domain/self/daily-payments"){
    if(!departmentPayments?.myDailyPayments)return out(503,{error:{code:"DEPARTMENT_PAYMENTS_UNAVAILABLE",requestId:req.requestId}});
    for(const k of p.keys())if(!["from","to"].includes(k)||p.getAll(k).length!==1)return out(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});
    return out(200,{data:{payments:await departmentPayments.myDailyPayments({actor,from:p.get("from")||null,to:p.get("to")||null})}});
   }
   if(method==="GET"&&path==="/v1/hr/domain/department/daily-payments"){
    if(!departmentPayments?.departmentDailyPayments)return out(503,{error:{code:"DEPARTMENT_PAYMENTS_UNAVAILABLE",requestId:req.requestId}});
    for(const k of p.keys())if(!["from","to","departmentId","limit"].includes(k)||p.getAll(k).length!==1)return out(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});
    const limit=p.has("limit")?Number(p.get("limit")):250;
    if(!Number.isSafeInteger(limit)||limit<1||limit>500)return out(400,{error:{code:"INVALID_LIMIT",requestId:req.requestId}});
    return out(200,{data:await departmentPayments.departmentDailyPayments({actor,from:p.get("from")||null,to:p.get("to")||null,departmentId:p.get("departmentId")||null,limit})});
   }
   if(method==="GET"&&path==="/v1/hr/domain/self/attendance")return out(200,{data:{rows:await selfService.myAttendance({actor,from:p.get("from"),to:p.get("to")})}});
   if(method==="GET"&&path==="/v1/hr/domain/self/payslips")return out(200,{data:{rows:await selfService.myPayslips({actor})}});
   let payslipPublish=path.match(/^\/v1\/hr\/domain\/payroll\/drafts\/([A-Za-z0-9_-]+)\/payslips$/);
   if(method==="POST"&&payslipPublish){
    if(!payrollPreparation?.publishApprovedPayslips)return out(503,{error:{code:"PAYSLIP_PUBLISH_UNAVAILABLE",requestId:req.requestId}});
    const b=await body(req.body);
    if(Object.keys(b).some(k=>!["reason","expectedVersion"].includes(k))||typeof b.reason!=="string"||!b.reason.trim()||!Number.isSafeInteger(b.expectedVersion)||b.expectedVersion<1)return out(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});
    return out(200,{data:await payrollPreparation.publishApprovedPayslips({actor,payrollId:payslipPublish[1],...b})});
   }
   if(method==="GET"&&path==="/v1/hr/domain/self/assets")return out(200,{data:{rows:await assets.myAssets({actor})}});
   if(method==="GET"&&path==="/v1/hr/domain/self/leave-balance")return out(200,{data:{rows:await attendance.leaveBalance({actor})}});
   if(method==="GET"&&path==="/v1/hr/domain/self/workplace-requests")return out(200,{data:{requests:await selfService.myWorkplaceRequests({actor})}});
   if(method==="POST"&&path==="/v1/hr/domain/self/workplace-requests"){const b=await body(req.body);if(Object.keys(b).some(k=>!["category","title","description","amountMinor","currency"].includes(k)))return out(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return out(201,{data:{request:await selfService.createWorkplaceRequest({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/leave/requests"){const b=await body(req.body);return out(201,{data:{request:await selfService.requestLeave({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/attendance/clock-in"){const b=await body(req.body);return out(201,{data:{attendance:await attendance.clockIn({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/attendance/clock-out"){const b=await body(req.body);return out(200,{data:{attendance:await attendance.clockOut({actor,...b})}});}
   if(method==="GET"&&path==="/v1/hr/domain/attendance/team")return out(200,{data:{rows:await attendance.teamReport({actor,from:p.get("from"),to:p.get("to"),departmentId:p.get("departmentId")||null,limit:p.has("limit")?Number(p.get("limit")):200})}});
   if(method==="GET"&&path==="/v1/hr/domain/leave/queue")return out(200,{data:{rows:await attendance.leaveQueue({actor,departmentId:p.get("departmentId")||null,limit:p.has("limit")?Number(p.get("limit")):100})}});
   let m=path.match(/^\/v1\/hr\/domain\/leave\/requests\/([A-Za-z0-9_-]+)\/review$/);if(method==="POST"&&m){const b=await body(req.body);return out(200,{data:{request:await attendance.reviewLeave({actor,requestId:m[1],...b})}});}
   m=path.match(/^\/v1\/hr\/domain\/leave\/balances\/([A-Za-z0-9_-]+)$/);if(method==="PATCH"&&m){const b=await body(req.body);return out(200,{data:{balance:await attendance.setLeaveBalance({actor,employeeId:m[1],...b})}});}
   if(method==="GET"&&path==="/v1/hr/domain/shifts")return out(200,{data:{rows:await attendance.listShifts({actor,departmentId:p.get("departmentId")||null,limit:p.has("limit")?Number(p.get("limit")):100})}});
   if(method==="POST"&&path==="/v1/hr/domain/shifts"){const b=await body(req.body);return out(201,{data:{shift:await attendance.createShift({actor,...b})}});}
   m=path.match(/^\/v1\/hr\/domain\/shifts\/([A-Za-z0-9_-]+)\/assignments$/);if(method==="POST"&&m){const b=await body(req.body);return out(201,{data:{assignment:await attendance.assignShift({actor,shiftId:m[1],...b})}});}
   if(method==="GET"&&path==="/v1/hr/domain/assets")return out(200,{data:{rows:await assets.inventory({actor,departmentId:p.get("departmentId")||null,status:p.get("status")||null,limit:p.has("limit")?Number(p.get("limit")):100,includeFinancials:p.get("includeFinancials")==="true"})}});
   if(method==="POST"&&path==="/v1/hr/domain/assets"){const b=await body(req.body);return out(201,{data:{asset:await assets.registerAsset({actor,...b})}});}
   m=path.match(/^\/v1\/hr\/domain\/assets\/([A-Za-z0-9_-]+)\/assignments$/);if(method==="POST"&&m){const b=await body(req.body);return out(201,{data:await assets.assignAsset({actor,assetId:m[1],...b})});}
   m=path.match(/^\/v1\/hr\/domain\/assets\/assignments\/([A-Za-z0-9_-]+)\/return$/);if(method==="POST"&&m){const b=await body(req.body);return out(200,{data:await assets.returnAsset({actor,assignmentId:m[1],...b})});}
   m=path.match(/^\/v1\/hr\/domain\/assets\/exit-clearance\/([A-Za-z0-9_-]+)$/);if(method==="POST"&&m){const b=await body(req.body);return out(200,{data:{clearance:await assets.exitClearance({actor,exitCaseId:m[1],reason:b.reason})}});}
   m=path.match(/^\/v1\/hr\/domain\/assets\/([A-Za-z0-9_-]+)\/incidents$/);if(method==="POST"&&m){const b=await body(req.body);return out(200,{data:{asset:await assets.reportIncident({actor,assetId:m[1],...b})}});}
   if(method==="GET"&&path==="/v1/hr/domain/records/team")return out(200,{data:{employees:await records.teamRecords({actor,departmentId:p.get("departmentId")||null,limit:p.has("limit")?Number(p.get("limit")):50})}});
   m=path.match(/^\/v1\/hr\/domain\/records\/employees\/([A-Za-z0-9_-]+)$/);if(method==="GET"&&m)return out(200,{data:{record:await records.employeeRecord({actor,employeeId:m[1]})}});
   if(method==="GET"&&path==="/v1/hr/domain/performance/objectives")return out(200,{data:{rows:await performance.listObjectives({actor,employeeId:p.get("employeeId")||null,limit:p.has("limit")?Number(p.get("limit")):100})}});
   if(method==="POST"&&path==="/v1/hr/domain/performance/objectives"){const b=await body(req.body);return out(201,{data:{objective:await performance.createObjective({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/performance/reviews"){const b=await body(req.body);return out(201,{data:{review:await performance.createReview({actor,...b})}});}
   m=path.match(/^\/v1\/hr\/domain\/performance\/reviews\/([A-Za-z0-9_-]+)\/(submit|acknowledge)$/);if(method==="POST"&&m){const b=await body(req.body);const review=m[2]==="submit"?await performance.submitReview({actor,reviewId:m[1],...b}):await performance.acknowledgeReview({actor,reviewId:m[1],...b});return out(200,{data:{review}});}
   if(method==="POST"&&path==="/v1/hr/domain/performance/probation"){const b=await body(req.body);return out(201,{data:{probation:await performance.recordProbation({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/performance/development-plans"){const b=await body(req.body);return out(201,{data:{plan:await performance.createDevelopmentPlan({actor,...b})}});}
   if(method==="POST"&&path==="/v1/hr/domain/performance/promotion-recommendations"){const b=await body(req.body);return out(201,{data:{recommendation:await performance.recommendPromotion({actor,...b})}});}
   return out(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
  }catch(e){return err(e,req.requestId);}
 };
}

/** Framework-neutral route declarations. Mount behind the authenticated API gateway. */
export function companyFinanceRoutes(service){
 if(!service)throw new TypeError("Company finance service is required.");
 return Object.freeze([
  {method:"POST",path:"/v1/finance/company/entries",permission:service.permissions.manage,handler:req=>service.recordCompanyEntry({actor:req.auth, ...req.body})},
  {method:"POST",path:"/v1/finance/company/settlement-evidence",permission:service.permissions.reconcile,handler:req=>service.recordSettlementEvidence({actor:req.auth,...req.body})},
  {method:"POST",path:"/v1/finance/merchant-liability-evidence",permission:service.permissions.reconcile,handler:req=>service.recordMerchantLiabilityNotice({actor:req.auth,...req.body})},
  {method:"POST",path:"/v1/finance/budgets",permission:service.permissions.budget,handler:req=>service.createBudget({actor:req.auth,...req.body})},
  {method:"POST",path:"/v1/finance/budgets/:budgetId/decision",permission:service.permissions.approve,handler:req=>service.approveBudget({actor:req.auth,budgetId:req.params.budgetId,...req.body})},
  {method:"POST",path:"/v1/finance/suppliers",permission:service.permissions.supplier,handler:req=>service.registerSupplier({actor:req.auth,...req.body})},
  {method:"POST",path:"/v1/finance/approvals",permission:service.permissions.manage,handler:req=>service.requestApproval({actor:req.auth,...req.body})},
  {method:"POST",path:"/v1/finance/approvals/:approvalId/decision",permission:service.permissions.approve,handler:req=>service.decideApproval({actor:req.auth,approvalId:req.params.approvalId,...req.body})},
  {method:"GET",path:"/v1/finance/dashboard",permission:service.permissions.read,handler:req=>service.dashboard({actor:req.auth,period:req.query.period,departmentId:req.query.departmentId??null})}
 ]);
}

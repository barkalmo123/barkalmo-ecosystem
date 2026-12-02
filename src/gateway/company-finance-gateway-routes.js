/** Company finance routes for the central authenticated gateway. */
export const companyFinanceGatewayRoutes=Object.freeze([
 {id:"finance-entry",productId:"finance",pathPrefix:"/v1/finance/company/entries",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:company:manage"]},
 {id:"finance-settlement",productId:"finance",pathPrefix:"/v1/finance/company/settlement-evidence",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:reconcile"]},
 {id:"finance-merchant-liability",productId:"finance",pathPrefix:"/v1/finance/merchant-liability-evidence",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:reconcile"]},
 {id:"finance-budget-write",productId:"finance",pathPrefix:"/v1/finance/budgets",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:budget:manage"]},
 {id:"finance-supplier",productId:"finance",pathPrefix:"/v1/finance/suppliers",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:supplier:manage"]},
 {id:"finance-approval-write",productId:"finance",pathPrefix:"/v1/finance/approvals",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:company:manage"]},
 {id:"finance-approval-list",productId:"finance",pathPrefix:"/v1/finance/approvals",methods:["GET"],authenticationRequired:true,requiredCapabilities:["finance:company:approve"]},
 {id:"finance-reimbursements-list",productId:"finance",pathPrefix:"/v1/finance/reimbursements",methods:["GET"],authenticationRequired:true,requiredCapabilities:["finance:reimbursements:read"]},
 {id:"finance-reimbursement-reference",productId:"finance",pathPrefix:"/v1/finance/reimbursements/payment-reference",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:reimbursements:manage"]},
 {id:"finance-reimbursements-prepare",productId:"finance",pathPrefix:"/v1/finance/reimbursements",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:reimbursements:manage"]},
 {id:"finance-dashboard",productId:"finance",pathPrefix:"/v1/finance/dashboard",methods:["GET"],authenticationRequired:true,requiredCapabilities:["finance:company:read"]}
]);

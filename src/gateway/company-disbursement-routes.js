/** Super Admin company disbursement control routes. */
export const companyDisbursementRoutes=Object.freeze([
 {id:"company-disbursements-list",productId:"finance",pathPrefix:"/v1/finance/disbursements",methods:["GET"],authenticationRequired:true,requiredCapabilities:["finance:disbursements:read"]},
 {id:"company-disbursements-request",productId:"finance",pathPrefix:"/v1/finance/disbursements",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:disbursements:request"]},
 {id:"company-disbursements-decision",productId:"finance",pathPrefix:"/v1/finance/disbursements/",methods:["POST"],authenticationRequired:true,requiredCapabilities:["finance:disbursements:authorize"]},
 {id:"company-payout-provider-callback",productId:"finance",pathPrefix:"/v1/finance/disbursements/provider-callback",methods:["POST"],authenticationRequired:false,requiredCapabilities:[]}
]);

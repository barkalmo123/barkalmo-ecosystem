/** Employee exit endpoints use distinct prefixes so gateway route resolution is unambiguous. */
export const employeeExitRoutes=Object.freeze([
 {id:"hr-exit-directory",productId:"hr",pathPrefix:"/v1/hr/employee-exits/cases",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:read"]},
 {id:"hr-exit-request",productId:"hr",pathPrefix:"/v1/hr/employee-exits/requests",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:request"]},
 {id:"hr-exit-decision",productId:"hr",pathPrefix:"/v1/hr/employee-exits/decisions",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:approve"]},
 {id:"hr-exit-clearance",productId:"hr",pathPrefix:"/v1/hr/employee-exits/clearances",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:clearance"]},
 {id:"hr-exit-final-payroll-review",productId:"hr",pathPrefix:"/v1/hr/employee-exits/final-payroll-reviews",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:clearance"]},
 {id:"hr-exit-process",productId:"hr",pathPrefix:"/v1/hr/employee-exits/process",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:process"]},
 {id:"hr-exit-revoke-retry",productId:"hr",pathPrefix:"/v1/hr/employee-exits/revocation-retries",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:process"]},
 {id:"hr-exit-replacement-draft",productId:"hr",pathPrefix:"/v1/hr/employee-exits/replacement-requisitions",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:approve"]}
].map(Object.freeze));

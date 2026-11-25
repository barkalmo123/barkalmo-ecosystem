/** Protected workforce planning route declarations. Register these in the central gateway route bundle. */
export const workforcePlanningRoutes=Object.freeze([
 {id:"hr-workforce-positions",productId:"hr",pathPrefix:"/v1/hr/workforce/positions",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]},
 {id:"hr-workforce-position-create",productId:"hr",pathPrefix:"/v1/hr/workforce/positions",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:manage"]},
 {id:"hr-workforce-position-update",productId:"hr",pathPrefix:"/v1/hr/workforce/positions",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:workforce:manage"]},
 {id:"hr-workforce-budgets",productId:"hr",pathPrefix:"/v1/hr/workforce/budgets",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]},
 {id:"hr-workforce-budget-create",productId:"hr",pathPrefix:"/v1/hr/workforce/budgets",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:manage"]},
 {id:"hr-workforce-analysis",productId:"hr",pathPrefix:"/v1/hr/workforce/analysis",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]},
 {id:"hr-workforce-requisition-suggest",productId:"hr",pathPrefix:"/v1/hr/workforce/positions",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:manage"]},
 {id:"hr-workforce-requisition-approve",productId:"hr",pathPrefix:"/v1/hr/workforce/positions",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:requisition:approve"]}
]);

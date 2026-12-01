/** Protected workforce routes. Domain services enforce finer permissions for each action. */
export const workforcePlanningRoutes=Object.freeze([
 {id:"hr-workforce-positions",productId:"hr",pathPrefix:"/v1/hr/workforce/positions",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]},
 {id:"hr-workforce-position-write",productId:"hr",pathPrefix:"/v1/hr/workforce/positions",methods:["POST","PATCH"],authenticationRequired:true,requiredCapabilities:["hr:workforce:manage"]},
 {id:"hr-workforce-requisition-bulk",productId:"hr",pathPrefix:"/v1/hr/workforce/requisitions",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:manage"]},
 {id:"hr-workforce-budgets",productId:"hr",pathPrefix:"/v1/hr/workforce/budgets",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]},
 {id:"hr-workforce-budget-write",productId:"hr",pathPrefix:"/v1/hr/workforce/budgets",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:manage"]},
 {id:"hr-workforce-analysis",productId:"hr",pathPrefix:"/v1/hr/workforce/analysis",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]}
]);

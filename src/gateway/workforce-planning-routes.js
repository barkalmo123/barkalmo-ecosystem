/** Protected workforce planning route declarations; mount only behind verified identity and capability checks. */
export const workforcePlanningRoutes=Object.freeze([
 {id:"hr-workforce-positions",productId:"hr",pathPrefix:"/v1/hr/workforce/positions",methods:["GET","POST","PATCH"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]},
 {id:"hr-workforce-budgets",productId:"hr",pathPrefix:"/v1/hr/workforce/budgets",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]},
 {id:"hr-workforce-analysis",productId:"hr",pathPrefix:"/v1/hr/workforce/analysis",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:workforce:read"]},
 {id:"hr-workforce-requisitions",productId:"hr",pathPrefix:"/v1/hr/workforce/requisitions",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:manage"]},
 {id:"hr-workforce-requisition-approval",productId:"hr",pathPrefix:"/v1/hr/workforce/requisitions",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workforce:requisition:approve"]}
]);

/** Employee exit routes; role/capability checks are enforced by trusted gateway middleware and the domain service. */
export const employeeExitRoutes=Object.freeze([
 Object.freeze({id:"hr-exit-request",productId:"hr",pathPrefix:"/v1/hr/employee-exits",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:request"]}),
 Object.freeze({id:"hr-exit-decision",productId:"hr",pathPrefix:"/v1/hr/employee-exits",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:approve"]}),
 Object.freeze({id:"hr-exit-clearance",productId:"hr",pathPrefix:"/v1/hr/employee-exits",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:clearance"]}),
 Object.freeze({id:"hr-exit-final-payroll-review",productId:"hr",pathPrefix:"/v1/hr/employee-exits",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:clearance"]}),
 Object.freeze({id:"hr-exit-process",productId:"hr",pathPrefix:"/v1/hr/employee-exits",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:process"]}),
 Object.freeze({id:"hr-exit-revoke-retry",productId:"hr",pathPrefix:"/v1/hr/employee-exits",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:process"]}),
 Object.freeze({id:"hr-exit-replacement-draft",productId:"hr",pathPrefix:"/v1/hr/employee-exits",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-exit:approve"]})
]);

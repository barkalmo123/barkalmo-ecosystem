/** Employee lifecycle relay routes; mount behind trusted identity/capability middleware. */
export const employeeLifecycleRoutes=Object.freeze([
 {id:"hr-employee-event-publish",pathPrefix:"/v1/hr/employee-events",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-events:publish"]},
 {id:"hr-employee-event-dispatch",pathPrefix:"/v1/hr/employee-events/dispatch",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employee-events:dispatch"]},
 {id:"hr-employee-event-status",pathPrefix:"/v1/hr/employee-events",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:employee-events:read"]}
]);

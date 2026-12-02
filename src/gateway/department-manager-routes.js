/** Department-scoped manager endpoints. Gateway must enforce these capabilities from trusted policy. */
export const departmentManagerRoutes=Object.freeze([
 Object.freeze({id:"hr-manager-team",productId:"hr",pathPrefix:"/v1/hr/manager/team",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:team:read"]}),
 Object.freeze({id:"hr-manager-leave-queue",productId:"hr",pathPrefix:"/v1/hr/manager/leave-queue",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:leave:review"]}),
 Object.freeze({id:"hr-manager-leave-review",productId:"hr",pathPrefix:"/v1/hr/manager/leave-queue",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:leave:review"]}),
 Object.freeze({id:"hr-manager-attendance",productId:"hr",pathPrefix:"/v1/hr/manager/attendance",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:attendance:read"]}),
 Object.freeze({id:"hr-manager-daily-payments",productId:"hr",pathPrefix:"/v1/hr/manager/daily-payments",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:service-payments:department:read"]}),
 Object.freeze({id:"hr-manager-workplace-requests",productId:"hr",pathPrefix:"/v1/hr/manager/workplace-requests",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:workplace-requests:review"]}),
 Object.freeze({id:"hr-manager-workplace-request-review",productId:"hr",pathPrefix:"/v1/hr/manager/workplace-requests",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:workplace-requests:review"]}),
 Object.freeze({id:"hr-finance-approved-expense-claims",productId:"hr",pathPrefix:"/v1/hr/finance/approved-expense-claims",methods:["GET"],authenticationRequired:true,requiredCapabilities:["finance:company:manage"]})
]);

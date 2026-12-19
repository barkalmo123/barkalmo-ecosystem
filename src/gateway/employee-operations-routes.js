/** HR employee, payroll and team routes for central gateway composition. */
export const employeeOperationsRoutes=Object.freeze([
 {id:"hr-employee-directory",productId:"hr",pathPrefix:"/v1/hr/employees",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:employees:read"]},
 {id:"hr-employee-account-link",productId:"hr",pathPrefix:"/v1/hr/employees",pathPattern:"^/v1/hr/employees/[A-Za-z0-9_-]{1,100}/account-link$",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employees:manage"]},
 {id:"hr-employee-create",productId:"hr",pathPrefix:"/v1/hr/employees",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employees:manage"]},
 {id:"hr-employee-item-write",productId:"hr",pathPrefix:"/v1/hr/employees",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:employees:manage"]},
 {id:"hr-payroll-workflow",productId:"hr",pathPrefix:"/v1/hr/payroll/drafts",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:payroll:workflow:use"]},
 {id:"hr-payroll-draft-list",productId:"hr",pathPrefix:"/v1/hr/payroll/drafts",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:payroll:review"]},
 {id:"hr-careers-vacancy-sync",productId:"hr",pathPrefix:"/v1/hr/careers/vacancies/sync",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:vacancies:manage"]},
 {id:"hr-team-work-item",productId:"hr",pathPrefix:"/v1/hr/team/work-items",methods:["GET","POST","PATCH"],authenticationRequired:true,requiredCapabilities:["team:collaboration:use"]},
 {id:"hr-team-my-work-items",productId:"hr",pathPrefix:"/v1/hr/team/my-work-items",methods:["GET"],authenticationRequired:true,requiredCapabilities:["team:collaboration:use"]}
]);

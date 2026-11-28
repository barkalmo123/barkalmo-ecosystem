/** Employee and payroll administration routes. Payment execution/evidence ingestion is deliberately not exposed here. */
export const hrAdministrationRoutes = Object.freeze([
  Object.freeze({id:"hr-employee-directory",productId:"hr",pathPrefix:"/v1/hr/employees",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:employees:read"]}),
  Object.freeze({id:"hr-employee-create",productId:"hr",pathPrefix:"/v1/hr/employees",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employees:manage"]}),
  Object.freeze({id:"hr-employee-department-transfer",productId:"hr",pathPrefix:"/v1/hr/employees",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:employees:department:transfer"]}),
  Object.freeze({id:"hr-employee-lifecycle",productId:"hr",pathPrefix:"/v1/hr/employees",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:employees:manage"]}),
  Object.freeze({id:"hr-payroll-draft-create",productId:"hr",pathPrefix:"/v1/hr/payroll/drafts",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:payroll:draft:create"]}),
  Object.freeze({id:"hr-payroll-draft-list",productId:"hr",pathPrefix:"/v1/hr/payroll/drafts",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:payroll:review"]}),
  Object.freeze({id:"hr-payroll-draft-actions",productId:"hr",pathPrefix:"/v1/hr/payroll/drafts",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:payroll:workflow:use"]}),
  Object.freeze({id:"hr-payroll-submit",productId:"hr",pathPrefix:"/v1/hr/payroll",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:payroll:submit-for-approval"]})
]);

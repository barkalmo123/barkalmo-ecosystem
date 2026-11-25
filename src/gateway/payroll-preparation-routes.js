/** Payroll preparation routes; gateway must enforce authenticated sessions, CSRF protection and capability checks. */
export const payrollPreparationRoutes=Object.freeze([
 {id:"hr-payroll-prepare-draft",pathPrefix:"/v1/hr/payroll/drafts",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:payroll:draft:create"]},
 {id:"hr-payroll-review-draft",pathPrefix:"/v1/hr/payroll/drafts/:payrollId/review",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:payroll:review"]},
 {id:"hr-payroll-submit-approved",pathPrefix:"/v1/hr/payroll/drafts/:payrollId/submit",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:payroll:submit-for-approval"]}
]);

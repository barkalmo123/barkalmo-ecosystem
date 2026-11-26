/** HR onboarding route declarations. Every operation has a non-overlapping, capability-gated path. */
export const employeeOnboardingRoutes=Object.freeze([
 {id:"hr-onboarding-receive-hire",productId:"hr",pathPrefix:"/v1/hr/onboarding/handoffs",methods:["GET","POST","PATCH"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:receive"]},
 {id:"hr-onboarding-departments",productId:"hr",pathPrefix:"/v1/hr/onboarding/departments",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:receive"]},
 {id:"hr-onboarding-approve-create-employee",productId:"hr",pathPrefix:"/v1/hr/onboarding/approvals",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:manage"]},
 {id:"hr-onboarding-tasks",productId:"hr",pathPrefix:"/v1/hr/onboarding/tasks",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:manage"]},
 {id:"hr-onboarding-documents",productId:"hr",pathPrefix:"/v1/hr/onboarding/documents",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:documents:manage"]},
 {id:"hr-onboarding-equipment",productId:"hr",pathPrefix:"/v1/hr/onboarding/equipment",methods:["POST","PATCH"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:equipment:manage"]},
 {id:"hr-onboarding-account-activation",productId:"hr",pathPrefix:"/v1/hr/onboarding/account-activations",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:account:activate"]},
 {id:"hr-onboarding-directory",productId:"hr",pathPrefix:"/v1/hr/onboarding/cases",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:read"]}
]);

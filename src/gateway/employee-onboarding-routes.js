/** HR onboarding route declarations. Every operation has a non-overlapping, capability-gated path. */
export const employeeOnboardingRoutes=Object.freeze([
 {id:"hr-onboarding-receive-hire",productId:"hr",pathPrefix:"/v1/hr/onboarding/handoffs",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:receive"]},
 {id:"hr-onboarding-approve-create-employee",productId:"hr",pathPrefix:"/v1/hr/onboarding/cases/approve",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:manage"]},
 {id:"hr-onboarding-tasks",productId:"hr",pathPrefix:"/v1/hr/onboarding/cases/tasks",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:manage"]},
 {id:"hr-onboarding-documents",productId:"hr",pathPrefix:"/v1/hr/onboarding/cases/documents",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:documents:manage"]},
 {id:"hr-onboarding-equipment",productId:"hr",pathPrefix:"/v1/hr/onboarding/cases/equipment",methods:["POST","PATCH"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:equipment:manage"]},
 {id:"hr-onboarding-account-activation",productId:"hr",pathPrefix:"/v1/hr/onboarding/cases/account-activation",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:account:activate"]},
 {id:"hr-onboarding-directory",productId:"hr",pathPrefix:"/v1/hr/onboarding/cases",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:read"]}
]);

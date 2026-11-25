/** Route declarations; mount behind trusted identity and capability middleware. */
export const employeeOnboardingRoutes=Object.freeze([
 {id:"hr-onboarding-receive-hire",pathPrefix:"/v1/hr/onboarding/handoffs",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:receive"]},
 {id:"hr-onboarding-approve-create-employee",pathPrefix:"/v1/hr/onboarding",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:manage"]},
 {id:"hr-onboarding-tasks",pathPrefix:"/v1/hr/onboarding",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:manage"]},
 {id:"hr-onboarding-documents",pathPrefix:"/v1/hr/onboarding",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:documents:manage"]},
 {id:"hr-onboarding-equipment",pathPrefix:"/v1/hr/onboarding",methods:["POST","PATCH"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:equipment:manage"]},
 {id:"hr-onboarding-account-activation",pathPrefix:"/v1/hr/onboarding",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:account:activate"]},
 {id:"hr-onboarding-directory",pathPrefix:"/v1/hr/onboarding",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:onboarding:read"]}
]);

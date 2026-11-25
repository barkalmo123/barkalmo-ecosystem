/** Route declarations only; private storage, parser, AI and authorization adapters must be mounted by the gateway. */
export const candidateProfileAiRoutes=Object.freeze([
 {id:"candidate-profile",pathPrefix:"/v1/careers/me/profile",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["careers:profile:manage"]},
 {id:"candidate-cv-import",pathPrefix:"/v1/careers/me/cv-imports",methods:["POST"],authenticationRequired:true,rateLimitRequired:true,privateUploadRequired:true},
 {id:"candidate-cv-confirm",pathPrefix:"/v1/careers/me/cv-imports",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["careers:profile:manage"]},
 {id:"candidate-vacancy-matches",pathPrefix:"/v1/careers/me/vacancy-matches",methods:["GET","POST"],authenticationRequired:true},
 {id:"admin-ai-vacancy-drafts",pathPrefix:"/v1/careers/admin/ai-vacancy-drafts",methods:["POST","GET","PATCH"],authenticationRequired:true,requiredCapabilities:["careers:vacancies:manage"]},
 {id:"admin-ai-vacancy-approval",pathPrefix:"/v1/careers/admin/ai-vacancy-drafts",methods:["POST"],authenticationRequired:true,requiredCapabilities:["careers:vacancies:manage"],explicitApprovalRequired:true}
]);

/** Protected Careers routes. Candidate submission routes still require verified applicant identity and rate limiting. */
export const recruitmentRoutes=Object.freeze([
 {id:"careers-public-vacancies",pathPrefix:"/v1/careers/vacancies",methods:["GET"],authenticationRequired:false,rateLimitRequired:true},
 {id:"careers-applications",pathPrefix:"/v1/careers/applications",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]},
 {id:"careers-applicant-withdrawal",pathPrefix:"/v1/careers/applications",methods:["DELETE"],authenticationRequired:true,requiredCapabilities:[]},
 {id:"careers-application-review",pathPrefix:"/v1/careers/admin/applications",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["careers:applications:read","careers:applications:screen"]},
 {id:"careers-interviews",pathPrefix:"/v1/careers/admin/interviews",methods:["POST"],authenticationRequired:true,requiredCapabilities:["careers:interviews:manage"]},
 {id:"careers-assessments",pathPrefix:"/v1/careers/admin/assessments",methods:["POST"],authenticationRequired:true,requiredCapabilities:["careers:interviews:manage"]},
 {id:"careers-offers",pathPrefix:"/v1/careers/admin/offers",methods:["POST","GET","PATCH"],authenticationRequired:true,requiredCapabilities:["careers:offers:manage","careers:offers:read"]},
 {id:"careers-hire-handoff",pathPrefix:"/v1/careers/admin/hire-handoffs",methods:["POST"],authenticationRequired:true,requiredCapabilities:["careers:hire:approve"]}
]);

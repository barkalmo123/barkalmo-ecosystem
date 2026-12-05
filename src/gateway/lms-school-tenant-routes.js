export const lmsSchoolTenantRoutes=Object.freeze([
 Object.freeze({id:"lms-school-tenant-api",productId:"lms-school",pathPrefix:"/api/lms/schools",methods:["GET","POST","PATCH","DELETE"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"lms-school-payment-webhook",productId:"lms-school",pathPrefix:"/api/webhooks/lms-schools/paystack",methods:["POST"],authenticationRequired:false,requiredCapabilities:[],maxBodyBytes:65536})
]);

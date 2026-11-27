export const academyBillingRoutes=Object.freeze([
 Object.freeze({id:"academy-learner-billing",productId:"academy",pathPrefix:"/api/academy/billing",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-payment-initialize",productId:"academy",pathPrefix:"/api/academy/payments/initialize",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-payment-verify",productId:"academy",pathPrefix:"/api/academy/payments/verify",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-paystack-webhook",productId:"academy",pathPrefix:"/api/webhooks/paystack/academy",methods:["POST"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"academy-admin-billing-settings",productId:"academy",pathPrefix:"/api/admin/academy/billing-settings",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:academy:courses:manage"]}),
 Object.freeze({id:"academy-admin-billing-payments",productId:"academy",pathPrefix:"/api/admin/academy/billing-payments",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:academy:courses:manage"]})
]);

export const lmsSchoolBillingRoutes=Object.freeze([
 Object.freeze({id:"lms-school-billing-plans",productId:"billing",pathPrefix:"/api/admin/lms-school-billing/plans",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:["admin:billing:manage"]}),
 Object.freeze({id:"lms-school-billing-subscriptions",productId:"billing",pathPrefix:"/api/admin/lms-school-billing/subscriptions",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:["admin:billing:manage"]}),
 Object.freeze({id:"lms-school-billing-sync",productId:"billing",pathPrefix:"/api/admin/lms-school-billing/sync",methods:["POST"],authenticationRequired:true,requiredCapabilities:["admin:billing:manage"]})
]);

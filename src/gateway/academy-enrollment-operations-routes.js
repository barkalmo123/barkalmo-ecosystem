export const academyEnrollmentOperationsRoutes=Object.freeze([
 Object.freeze({id:"academy-admin-enrollment-queue",productId:"academy",pathPrefix:"/api/admin/academy/enrollments",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:academy:learners:read"]}),
 Object.freeze({id:"academy-admin-enrollment-quote",productId:"academy",pathPrefix:"/api/admin/academy/enrollments",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["admin:academy:courses:manage"]}),
 Object.freeze({id:"academy-admin-payment-review",productId:"academy",pathPrefix:"/api/admin/academy/payment-submissions",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["admin:academy:payments:verify"]})
]);

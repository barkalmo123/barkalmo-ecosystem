export const academyRoutes=Object.freeze([
 Object.freeze({id:"academy-public-catalogue",productId:"academy",pathPrefix:"/api/public/academy/courses",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"academy-enrollments",productId:"academy",pathPrefix:"/api/academy/enrollments",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-course-content",productId:"academy",pathPrefix:"/api/academy/courses",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-progress",productId:"academy",pathPrefix:"/api/academy/progress",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-payment-submissions",productId:"academy",pathPrefix:"/api/academy/payment-submissions",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]})
]);

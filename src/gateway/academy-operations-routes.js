export const academyOperationsRoutes=Object.freeze([
 Object.freeze({id:"academy-admin-courses",productId:"academy",pathPrefix:"/api/admin/academy/courses",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:academy:courses:manage"]}),
 Object.freeze({id:"academy-admin-course-update",productId:"academy",pathPrefix:"/api/admin/academy/courses",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["admin:academy:courses:manage"]}),
 Object.freeze({id:"academy-tutor-courses",productId:"academy",pathPrefix:"/api/tutor/academy/assigned-courses",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-modules",productId:"academy",pathPrefix:"/api/tutor/academy/courses",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-lesson-create",productId:"academy",pathPrefix:"/api/tutor/academy/modules",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-module-publish",productId:"academy",pathPrefix:"/api/tutor/academy/modules",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-lesson-publish",productId:"academy",pathPrefix:"/api/tutor/academy/lessons",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:[]})
]);

export const academyScheduleRoutes=Object.freeze([
 Object.freeze({id:"academy-tutor-sessions",productId:"academy",pathPrefix:"/api/tutor/academy/course-sessions/course",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-session-update",productId:"academy",pathPrefix:"/api/tutor/academy/course-sessions/item",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-attendance",productId:"academy",pathPrefix:"/api/tutor/academy/course-sessions/attendance",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-learner-sessions",productId:"academy",pathPrefix:"/api/academy/course-sessions/course",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-learner-attendance",productId:"academy",pathPrefix:"/api/academy/attendance",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-learner-completion",productId:"academy",pathPrefix:"/api/academy/completion/course",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-admin-completion-candidates",productId:"academy",pathPrefix:"/api/admin/academy/completion-candidates",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:academy:courses:manage","admin:academy:learners:read"]}),
 Object.freeze({id:"academy-admin-completion-override",productId:"academy",pathPrefix:"/api/admin/academy/enrollments",methods:["POST"],authenticationRequired:true,requiredCapabilities:["admin:academy:courses:manage"]}),
 Object.freeze({id:"academy-admin-certificate-revoke",productId:"academy",pathPrefix:"/api/admin/academy/certificates",methods:["POST"],authenticationRequired:true,requiredCapabilities:["admin:academy:courses:manage","admin:academy:learners:read"]}),
 Object.freeze({id:"academy-certificate-verify",productId:"academy",pathPrefix:"/api/public/academy/certificates/verify",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]})
]);

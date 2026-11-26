export const academyAssessmentRoutes=Object.freeze([
 Object.freeze({id:"academy-tutor-assessments",productId:"academy",pathPrefix:"/api/tutor/academy/courses",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-assessment-publish",productId:"academy",pathPrefix:"/api/tutor/academy/assessments",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-learner-assessments",productId:"academy",pathPrefix:"/api/academy/courses",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-learner-assessment-attempt",productId:"academy",pathPrefix:"/api/academy/assessments",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]})
]);

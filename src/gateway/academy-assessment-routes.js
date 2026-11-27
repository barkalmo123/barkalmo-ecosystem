export const academyAssessmentRoutes=Object.freeze([
 Object.freeze({id:"academy-tutor-assessments",productId:"academy",pathPrefix:"/api/tutor/academy/assessments/course",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-assessment-reviews",productId:"academy",pathPrefix:"/api/tutor/academy/assessment-reviews",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-question-bank",productId:"academy",pathPrefix:"/api/tutor/academy/question-bank",methods:["GET","POST","DELETE"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-tutor-assessment-publish",productId:"academy",pathPrefix:"/api/tutor/academy/assessments",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-learner-assessments",productId:"academy",pathPrefix:"/api/academy/assessments/course",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-learner-assessment-attempt",productId:"academy",pathPrefix:"/api/academy/assessments",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]})
]);

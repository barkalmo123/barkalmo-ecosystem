export const lmsSchoolAdminRoutes=Object.freeze([
 Object.freeze({id:"lms-school-admin-directory",productId:"lms-school",pathPrefix:"/api/admin/lms-schools",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"lms-school-admin-actions",productId:"lms-school",pathPrefix:"/api/admin/lms-schools",methods:["POST"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"lms-school-admin-plans",productId:"lms-school",pathPrefix:"/api/admin/lms-school-plans",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]})
]);

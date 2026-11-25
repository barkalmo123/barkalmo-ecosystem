/** Protected department administration routes; no hard-delete operation is exposed. */
export const hrDepartmentRoutes=Object.freeze([
 Object.freeze({id:"hr-departments-list",productId:"hr",pathPrefix:"/v1/hr/departments",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:departments:read"]}),
 Object.freeze({id:"hr-departments-create",productId:"hr",pathPrefix:"/v1/hr/departments",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:departments:manage"]}),
 Object.freeze({id:"hr-departments-update",productId:"hr",pathPrefix:"/v1/hr/departments",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:departments:manage"]}),
 Object.freeze({id:"hr-departments-archive",productId:"hr",pathPrefix:"/v1/hr/departments",methods:["DELETE"],authenticationRequired:true,requiredCapabilities:["hr:departments:manage"]})
]);

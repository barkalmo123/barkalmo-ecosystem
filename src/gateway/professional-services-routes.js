export const professionalServicesRoutes=Object.freeze([
 Object.freeze({id:"professional-services-public-catalogue",productId:"professional-services",pathPrefix:"/api/public/professional-services/catalogue",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"professional-services-customer-create",productId:"professional-services",pathPrefix:"/api/professional-services/requests",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"professional-services-customer-list",productId:"professional-services",pathPrefix:"/api/professional-services/requests",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"professional-services-operations-queue",productId:"professional-services",pathPrefix:"/api/admin/professional-services/requests",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"professional-services-operations-update",productId:"professional-services",pathPrefix:"/api/admin/professional-services/requests",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"professional-services-catalogue-admin",productId:"professional-services",pathPrefix:"/api/admin/professional-services/catalogue",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]})
]);

export const hybridCyberRoutes = Object.freeze([
 Object.freeze({id:"hybrid-cyber-public-catalogue",productId:"hybrid-cyber",pathPrefix:"/api/public/hybrid-cyber/services",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-customer-create",productId:"hybrid-cyber",pathPrefix:"/api/hybrid-cyber/requests",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-customer-list",productId:"hybrid-cyber",pathPrefix:"/api/hybrid-cyber/requests",methods:["GET"],authenticationRequired:true,requiredCapabilities:["cyber:request:create"]}),
 Object.freeze({id:"hybrid-cyber-admin-catalogue",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/services",methods:["GET"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]}),
 Object.freeze({id:"hybrid-cyber-admin-catalogue-update",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/services",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]}),
 Object.freeze({id:"hybrid-cyber-operations-queue",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/requests",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-operations-update",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/requests",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]})
]);

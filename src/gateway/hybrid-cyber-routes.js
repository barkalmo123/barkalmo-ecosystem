export const hybridCyberRoutes = Object.freeze([
 Object.freeze({id:"hybrid-cyber-public-catalogue",productId:"hybrid-cyber",pathPrefix:"/api/public/hybrid-cyber/services",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-public-updates",productId:"hybrid-cyber",pathPrefix:"/api/public/hybrid-cyber/updates",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-public-contacts",productId:"hybrid-cyber",pathPrefix:"/api/public/hybrid-cyber/contacts",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-customer-create",productId:"hybrid-cyber",pathPrefix:"/api/hybrid-cyber/requests",methods:["POST"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-customer-list",productId:"hybrid-cyber",pathPrefix:"/api/hybrid-cyber/requests",methods:["GET"],authenticationRequired:true,requiredCapabilities:["cyber:request:create"]}),
 Object.freeze({id:"hybrid-cyber-guest-track",productId:"hybrid-cyber",pathPrefix:"/api/public/hybrid-cyber/track",methods:["POST"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-admin-catalogue",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/services",methods:["GET"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]}),
 Object.freeze({id:"hybrid-cyber-admin-catalogue-update",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/services",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]}),
 Object.freeze({id:"hybrid-cyber-operations-queue",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/requests",methods:["GET"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]}),
 Object.freeze({id:"hybrid-cyber-operations-update",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/requests",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]}),
 Object.freeze({id:"hybrid-cyber-admin-updates",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/updates",methods:["GET","POST","PATCH","DELETE"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]}),
 Object.freeze({id:"hybrid-cyber-admin-contacts",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/contacts",methods:["GET","POST","PATCH","DELETE"],authenticationRequired:true,requiredCapabilities:["cyber:operations:use"]}),
 Object.freeze({id:"hybrid-cyber-care-create",productId:"hybrid-cyber",pathPrefix:"/api/hybrid-cyber/customer-care",methods:["POST"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"hybrid-cyber-care-queue",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/customer-care",methods:["GET"],authenticationRequired:true,requiredCapabilities:["cyber:care:manage"]}),
 Object.freeze({id:"hybrid-cyber-care-update",productId:"hybrid-cyber",pathPrefix:"/api/admin/hybrid-cyber/customer-care",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["cyber:care:manage"]})
]);
export const customerCareRoutes=Object.freeze([
 Object.freeze({id:"customer-care-case-create",productId:"customer-care",pathPrefix:"/api/customer-care/cases",methods:["POST"],authenticationRequired:false,optionalAuthentication:true,requiredCapabilities:[]}),
 Object.freeze({id:"customer-care-conversation-access",productId:"customer-care",pathPrefix:"/api/customer-care/conversations/access",methods:["POST"],authenticationRequired:false,optionalAuthentication:true,requiredCapabilities:[]}),
 Object.freeze({id:"customer-care-conversation-reply",productId:"customer-care",pathPrefix:"/api/customer-care/conversations/reply",methods:["POST"],authenticationRequired:false,optionalAuthentication:true,requiredCapabilities:[]}),
 Object.freeze({id:"customer-care-public-settings",productId:"customer-care",pathPrefix:"/api/customer-care/settings",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"customer-care-admin-settings",productId:"customer-care",pathPrefix:"/api/admin/customer-care/settings",methods:["GET","PUT"],authenticationRequired:true,requiredCapabilities:["support:cases:manage"]}),
 Object.freeze({id:"customer-care-admin-cases",productId:"customer-care",pathPrefix:"/api/admin/customer-care/cases",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["support:cases:manage"]}),
 Object.freeze({id:"customer-care-admin-conversation",productId:"customer-care",pathPrefix:"/api/admin/customer-care/conversations",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:["support:cases:manage"]})
]);

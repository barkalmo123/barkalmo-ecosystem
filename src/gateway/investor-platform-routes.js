export const investorPlatformRoutes=Object.freeze([
 Object.freeze({id:"investor-public-opportunities",productId:"investor-platform",pathPrefix:"/api/investor/public/opportunities",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"investor-profile",productId:"investor-platform",pathPrefix:"/api/investor/profile",methods:["GET","PUT"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-applications",productId:"investor-platform",pathPrefix:"/api/investor/applications",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-issuers",productId:"investor-platform",pathPrefix:"/api/investor/issuers",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-issuer-opportunities",productId:"investor-platform",pathPrefix:"/api/investor/issuer-opportunities",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-admin-review",productId:"investor-platform",pathPrefix:"/api/admin/investor/review",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]})
]);
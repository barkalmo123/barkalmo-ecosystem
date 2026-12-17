export const investorPlatformRoutes=Object.freeze([
 Object.freeze({id:"investor-public-opportunities",productId:"investor-platform",pathPrefix:"/api/investor/public/opportunities",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"investor-profile",productId:"investor-platform",pathPrefix:"/api/investor/profile",methods:["GET","PUT"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-applications",productId:"investor-platform",pathPrefix:"/api/investor/applications",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-issuers",productId:"investor-platform",pathPrefix:"/api/investor/issuers",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-issuer-opportunities",productId:"investor-platform",pathPrefix:"/api/investor/issuer-opportunities",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-admin-review",productId:"investor-platform",pathPrefix:"/api/admin/investor/review",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"investor-loan-account",productId:"investor-platform",pathPrefix:"/api/investor/loan-account",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-account-progress",productId:"investor-platform",pathPrefix:"/api/investor/account-progress",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-notifications",productId:"investor-platform",pathPrefix:"/api/investor/notifications",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-loan-requests",productId:"investor-platform",pathPrefix:"/api/investor/loan-requests",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-admin-loan-policy",productId:"investor-platform",pathPrefix:"/api/admin/investor/loan-policy",methods:["GET","PUT"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"investor-admin-loan-review",productId:"investor-platform",pathPrefix:"/api/admin/investor/loan-requests",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"investor-repayment-evidence",productId:"investor-platform",pathPrefix:"/api/investor/repayment-evidence",methods:["GET","POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"investor-admin-repayment-evidence",productId:"investor-platform",pathPrefix:"/api/admin/investor/repayment-evidence",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"investor-admin-due-date-settlements",productId:"investor-platform",pathPrefix:"/api/admin/investor/due-date-settlements",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]})
]);
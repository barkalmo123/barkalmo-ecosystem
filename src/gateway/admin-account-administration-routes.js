export const adminAccountAdministrationRoutes=Object.freeze([
 {id:"admin-account-directory",productId:"admin",pathPrefix:"/v1/admin/accounts",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:accounts:read"]},
 {id:"admin-account-administration",productId:"admin",pathPrefix:"/v1/admin/accounts",methods:["POST","PATCH","DELETE"],authenticationRequired:true,requiredCapabilities:["admin:accounts:manage"]}
].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

export const moduleAvailabilityRoutes=Object.freeze([
 {id:"public-module-availability",productId:"admin",pathPrefix:"/v1/public/module-availability",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]},
 {id:"admin-module-availability",productId:"admin",pathPrefix:"/v1/admin/module-availability",methods:["GET","PATCH"],authenticationRequired:true,requiredCapabilities:["admin:module-availability:manage"]}
].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

export const careersGatewayRoutes = Object.freeze([
  Object.freeze({id:"careers-public-vacancies",productId:"careers",pathPrefix:"/api/public/careers/vacancies",methods:Object.freeze(["GET"]),authenticationRequired:false,requiredCapabilities:Object.freeze([])}),
  Object.freeze({id:"careers-public-updates",productId:"careers",pathPrefix:"/api/public/careers/updates",methods:Object.freeze(["GET"]),authenticationRequired:false,requiredCapabilities:Object.freeze([])}),
  Object.freeze({id:"careers-public-alerts",productId:"careers",pathPrefix:"/api/public/careers/alerts",methods:Object.freeze(["GET","POST"]),authenticationRequired:false,requiredCapabilities:Object.freeze([])}),
  Object.freeze({id:"careers-public-jobs-compat",productId:"careers",pathPrefix:"/api/jobs",methods:Object.freeze(["GET"]),authenticationRequired:false,requiredCapabilities:Object.freeze([])}),
  Object.freeze({id:"careers-candidate-api",productId:"careers",pathPrefix:"/api/careers",methods:Object.freeze(["GET","PATCH","POST"]),authenticationRequired:true,requiredCapabilities:Object.freeze([])}),
  Object.freeze({id:"careers-admin-api",productId:"careers",pathPrefix:"/api/admin/careers",methods:Object.freeze(["GET","POST","PATCH","DELETE"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["careers:recruitment:manage"])})
]);

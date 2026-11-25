export const careersGatewayRoutes = Object.freeze([
  Object.freeze({id:"careers-candidate-api",productId:"careers",pathPrefix:"/api/careers",methods:Object.freeze(["GET","PATCH","POST"]),authenticationRequired:true,requiredCapabilities:Object.freeze([])}),
  Object.freeze({id:"careers-admin-api",productId:"careers",pathPrefix:"/api/admin/careers",methods:Object.freeze(["GET","POST","PATCH"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["careers:recruitment:access"])})
]);

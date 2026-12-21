export const adminConnectWorkspaceRoutes=Object.freeze([{
 id:"admin-connect-workspace",
 productId:"admin",
 pathPrefix:"/v1/admin/connect/workspace",
 methods:["GET"],
 authenticationRequired:true,
 requiredCapabilities:["connect:workspace:read"]
}].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

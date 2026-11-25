export const adminWorkspaceRoutes=Object.freeze([{
 id:"admin-workspace-bootstrap",productId:"admin",pathPrefix:"/v1/admin/workspace/bootstrap",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:dashboard:read"]
}].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

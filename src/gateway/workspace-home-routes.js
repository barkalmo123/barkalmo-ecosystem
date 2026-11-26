export const workspaceHomeRoutes=Object.freeze([{
 id:"workspace-home",productId:"workspace",pathPrefix:"/v1/workspace/home",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]
}].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

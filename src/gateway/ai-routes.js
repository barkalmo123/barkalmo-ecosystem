export const aiGatewayRoutes=Object.freeze([
 Object.freeze({id:"ai-chat",productId:"barkalmo-ai",pathPrefix:"/api/ai/chat",methods:Object.freeze(["POST"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["ai:assistant:use"])}),
 Object.freeze({id:"ai-admin",productId:"barkalmo-ai",pathPrefix:"/api/admin/ai",methods:Object.freeze(["GET","PATCH"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["admin:ai:manage"])}),\n Object.freeze({id:"ai-conversations",productId:"barkalmo-ai",pathPrefix:"/api/ai/conversations",methods:Object.freeze(["GET","POST","DELETE"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["ai:assistant:use"])})
]);

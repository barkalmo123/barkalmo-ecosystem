export const aiGatewayRoutes=Object.freeze([
 Object.freeze({id:"ai-chat",productId:"barkalmo-ai",pathPrefix:"/api/ai/chat",methods:Object.freeze(["POST"]),authenticationRequired:false,optionalAuthentication:true,requiredCapabilities:Object.freeze([])}),
 Object.freeze({id:"ai-connect-delegated",productId:"community-hub",pathPrefix:"/api/ai/connect/chat",methods:Object.freeze(["POST"]),authenticationRequired:false,requiredCapabilities:Object.freeze([]),maxBodyBytes:24_000}),
 Object.freeze({id:"ai-admin",productId:"barkalmo-ai",pathPrefix:"/api/admin/ai",methods:Object.freeze(["GET","PATCH"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["admin:ai:manage"])}),
 Object.freeze({id:"ai-conversations",productId:"barkalmo-ai",pathPrefix:"/api/ai/conversations",methods:Object.freeze(["GET","POST","DELETE"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["ai:assistant:use"])}),
 Object.freeze({id:"ai-artifacts",productId:"barkalmo-ai",pathPrefix:"/api/ai/files",methods:Object.freeze(["GET","POST","DELETE"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["ai:assistant:use"]),maxBodyBytes:22_000_000}),
 Object.freeze({id:"ai-python",productId:"barkalmo-ai",pathPrefix:"/api/ai/python/execute",methods:Object.freeze(["POST"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["ai:assistant:use"]),maxBodyBytes:128_000})
]);

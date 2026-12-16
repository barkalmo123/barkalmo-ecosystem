export const aiSubscriptionRoutes=Object.freeze([
 Object.freeze({id:"ai-subscriptions",productId:"barkalmo-ai",pathPrefix:"/api/ai/subscriptions",methods:Object.freeze(["GET","POST"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["ai:assistant:use"]),maxBodyBytes:32768}),
 Object.freeze({id:"ai-subscription-paystack-webhook",productId:"barkalmo-ai",pathPrefix:"/webhooks/paystack/barkalmo-ai-subscriptions",methods:Object.freeze(["POST"]),authenticationRequired:false,requiredCapabilities:Object.freeze([]),maxBodyBytes:262144})
]);

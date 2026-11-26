export const darajaPaymentRoutes=Object.freeze([
 Object.freeze({id:"checkout-stk-push",productId:"business-eshops",pathPrefix:"/v1/checkout/payments/stk-push",methods:Object.freeze(["POST"]),authenticationRequired:true,requiredCapabilities:Object.freeze(["commerce:checkout:create"])}),
 Object.freeze({id:"daraja-stk-callback",productId:"business-eshops",pathPrefix:"/v1/commerce/payments/daraja/callback",methods:Object.freeze(["POST"]),authenticationRequired:false,requiredCapabilities:Object.freeze([])})
]);
export const connectCentralPaymentRoutes=Object.freeze([
 Object.freeze({id:"connect-creator-checkout",productId:"connect-payments",pathPrefix:"/v1/connect/creator-subscriptions/checkout",methods:["POST"],authenticationRequired:false,requiredCapabilities:[],maxBodyBytes:16384}),
 Object.freeze({id:"connect-creator-subscription-cancel",productId:"connect-payments",pathPrefix:"/v1/connect/creator-subscriptions/cancel",methods:["POST"],authenticationRequired:false,requiredCapabilities:[],maxBodyBytes:16384}),
 Object.freeze({id:"connect-creator-payout-request",productId:"connect-payments",pathPrefix:"/v1/connect/creator-payouts",methods:["POST"],authenticationRequired:false,requiredCapabilities:[],maxBodyBytes:16384}),
 Object.freeze({id:"connect-creator-paystack-webhook",productId:"connect-payments",pathPrefix:"/webhooks/paystack/connect-creators",methods:["POST"],authenticationRequired:false,requiredCapabilities:[],maxBodyBytes:262144}),
 Object.freeze({id:"connect-account-email-resolve",productId:"connect-payments",pathPrefix:"/v1/internal/accounts/resolve-email",methods:["POST"],authenticationRequired:false,requiredCapabilities:[],maxBodyBytes:8192})
].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

export const commerceCheckoutRoutes = Object.freeze([
  Object.freeze({id:"marketplace-storefront-list",productId:"business-eshops",pathPrefix:"/v1/marketplace/storefronts",methods:["GET"],authenticationRequired:true,requiredCapabilities:["commerce:marketplace:read"]}),
  Object.freeze({id:"marketplace-storefront-detail",productId:"business-eshops",pathPrefix:"/v1/marketplace/storefronts",methods:["GET"],authenticationRequired:true,requiredCapabilities:["commerce:marketplace:read"]}),
  Object.freeze({id:"marketplace-product-list",productId:"business-eshops",pathPrefix:"/v1/marketplace/products",methods:["GET"],authenticationRequired:true,requiredCapabilities:["commerce:marketplace:read"]}),
  Object.freeze({id:"checkout-order-create",productId:"business-eshops",pathPrefix:"/v1/checkout/orders",methods:["POST"],authenticationRequired:true,requiredCapabilities:["commerce:checkout:create"]}),
  Object.freeze({id:"checkout-order-read",productId:"business-eshops",pathPrefix:"/v1/checkout/orders",methods:["GET"],authenticationRequired:true,requiredCapabilities:["commerce:orders:read"]})
]);
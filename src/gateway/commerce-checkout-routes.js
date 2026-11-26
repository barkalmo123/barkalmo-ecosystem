export const commerceCheckoutRoutes = Object.freeze([
  Object.freeze({id:"checkout-order-create",productId:"business-eshops",pathPrefix:"/v1/checkout/orders",methods:["POST"],authenticationRequired:true,requiredCapabilities:["commerce:checkout:create"]}),
  Object.freeze({id:"checkout-order-read",productId:"business-eshops",pathPrefix:"/v1/checkout/orders",methods:["GET"],authenticationRequired:true,requiredCapabilities:["commerce:orders:read"]}),
  Object.freeze({id:"marketplace-storefront-by-domain",productId:"business-eshops",pathPrefix:"/v1/marketplace/storefront/by-domain",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
  Object.freeze({id:"marketplace-storefront-list",productId:"business-eshops",pathPrefix:"/v1/marketplace/storefronts",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
  Object.freeze({id:"marketplace-product-list",productId:"business-eshops",pathPrefix:"/v1/marketplace/products",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
]);

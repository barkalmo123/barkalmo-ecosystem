/** Unified authenticated gateway entry for the remaining HR domain services. */
export const hrDomainRoutes=Object.freeze([
 Object.freeze({id:"hr-domain-operations",productId:"hr",pathPrefix:"/v1/hr/domain",methods:["GET","POST","PATCH"],authenticationRequired:true,requiredCapabilities:["hr:self-service:use"]})
]);

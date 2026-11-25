/** HR performance and development routes; gateway capabilities must be sourced from trusted identity policy. */
export const performanceDevelopmentRoutes=Object.freeze([
 Object.freeze({id:"hr-performance-objective-create",productId:"hr",pathPrefix:"/v1/hr/performance/objectives",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:performance:objectives:manage"]}),
 Object.freeze({id:"hr-performance-objective-list",productId:"hr",pathPrefix:"/v1/hr/performance/objectives",methods:["GET"],authenticationRequired:true,requiredCapabilities:["hr:performance:reviews:read"]}),
 Object.freeze({id:"hr-performance-objective-update",productId:"hr",pathPrefix:"/v1/hr/performance/objectives",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["hr:performance:objectives:manage"]}),
 Object.freeze({id:"hr-performance-review-create",productId:"hr",pathPrefix:"/v1/hr/performance/reviews",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:performance:reviews:manage"]}),
 Object.freeze({id:"hr-performance-review-submit",productId:"hr",pathPrefix:"/v1/hr/performance/reviews",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:performance:reviews:manage"]}),
 Object.freeze({id:"hr-performance-review-acknowledge",productId:"hr",pathPrefix:"/v1/hr/performance/reviews",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:performance:reviews:read"]}),
 Object.freeze({id:"hr-probation-record",productId:"hr",pathPrefix:"/v1/hr/probation",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:probation:manage"]}),
 Object.freeze({id:"hr-development-plan-create",productId:"hr",pathPrefix:"/v1/hr/development-plans",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:development:manage"]}),
 Object.freeze({id:"hr-promotion-recommend",productId:"hr",pathPrefix:"/v1/hr/promotion-recommendations",methods:["POST"],authenticationRequired:true,requiredCapabilities:["hr:promotion:recommend"]})
]);

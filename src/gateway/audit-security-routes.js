export const auditSecurityRoutes=Object.freeze([
 {id:"audit-event-ingest",productId:"audit",pathPrefix:"/v1/audit/events",methods:["POST"],authenticationRequired:true,requiredCapabilities:["audit:events:write"]},
 {id:"admin-audit-events",productId:"admin",pathPrefix:"/v1/admin/audit/events",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:audit:read"]},
 {id:"admin-security-overview",productId:"admin",pathPrefix:"/v1/admin/security/overview",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:security:read"]}
].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

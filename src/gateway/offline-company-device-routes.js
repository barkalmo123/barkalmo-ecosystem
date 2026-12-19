export const offlineCompanyDeviceRoutes=Object.freeze([
 Object.freeze({id:"offline-company-activation-key-issue",productId:"offline-company",pathPrefix:"/api/admin/offline-company/activation-keys",methods:["POST"],authenticationRequired:true,requiredCapabilities:["offline-company:devices:manage"]}),
 Object.freeze({id:"offline-company-device-enroll",productId:"offline-company",pathPrefix:"/api/offline-company/devices/enroll",methods:["POST"],authenticationRequired:true,requiredCapabilities:["offline-company:device:enroll"]}),
 Object.freeze({id:"offline-company-device-challenge",productId:"offline-company",pathPrefix:"/api/offline-company/devices/challenge",methods:["POST"],authenticationRequired:true,requiredCapabilities:["offline-company:access"]}),
 Object.freeze({id:"offline-company-device-verify",productId:"offline-company",pathPrefix:"/api/offline-company/devices/verify",methods:["POST"],authenticationRequired:true,requiredCapabilities:["offline-company:access"]}),
 Object.freeze({id:"offline-company-device-lease",productId:"offline-company",pathPrefix:"/api/offline-company/devices/lease",methods:["POST"],authenticationRequired:true,requiredCapabilities:["offline-company:access"]}),
 Object.freeze({id:"offline-company-device-self",productId:"offline-company",pathPrefix:"/api/offline-company/devices",methods:["GET"],authenticationRequired:true,requiredCapabilities:["offline-company:device:self:read"]}),
 Object.freeze({id:"offline-company-device-pending",productId:"offline-company",pathPrefix:"/api/admin/offline-company/devices/pending",methods:["GET"],authenticationRequired:true,requiredCapabilities:["offline-company:devices:manage"]}),
 Object.freeze({id:"offline-company-device-decision",productId:"offline-company",pathPrefix:"/api/admin/offline-company/devices/decision",methods:["POST"],authenticationRequired:true,requiredCapabilities:["offline-company:devices:manage"]}),
 Object.freeze({id:"offline-company-device-credential-rotate",productId:"offline-company",pathPrefix:"/api/admin/offline-company/devices/credential-rotate",methods:["POST"],authenticationRequired:true,requiredCapabilities:["offline-company:devices:manage"]})
]);

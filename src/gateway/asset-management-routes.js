/** Company asset routes; mount behind trusted session and capability middleware. */
export const assetManagementRoutes=Object.freeze([
 {id:"asset-inventory",pathPrefix:"/v1/assets",methods:["GET"],authenticationRequired:true,requiredCapabilities:["assets:read"]},
 {id:"asset-register",pathPrefix:"/v1/assets",methods:["POST"],authenticationRequired:true,requiredCapabilities:["assets:manage"]},
 {id:"asset-assignment",pathPrefix:"/v1/assets/assignments",methods:["POST"],authenticationRequired:true,requiredCapabilities:["assets:assign"]},
 {id:"asset-return",pathPrefix:"/v1/assets/assignments",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:["assets:assign"]},
 {id:"asset-incidents",pathPrefix:"/v1/assets/incidents",methods:["POST"],authenticationRequired:true,requiredCapabilities:["assets:assign"]},
 {id:"employee-my-assets",pathPrefix:"/v1/hr/me/assets",methods:["GET"],authenticationRequired:true,requiredCapabilities:["assets:custody:read"]},
 {id:"employee-exit-asset-clearance",pathPrefix:"/v1/hr/exit-cases",methods:["POST"],authenticationRequired:true,requiredCapabilities:["assets:exit-clearance:manage"]}
]);

const route=(id,pathPrefix,methods,capability)=>Object.freeze({id,productId:"admin",pathPrefix,methods:Object.freeze(methods),authenticationRequired:true,requiredCapabilities:Object.freeze([capability])});
export const adminAccountAdministrationRoutes=Object.freeze([
 route("admin-accounts-read","/v1/admin/accounts",["GET"],"admin:accounts:read"),
 route("admin-account-history","/v1/admin/accounts",["GET"],"admin:accounts:read"),
 route("admin-account-invitations","/v1/admin/accounts/invitations",["POST"],"admin:accounts:manage"),
 route("admin-account-status","/v1/admin/accounts",["PATCH"],"admin:accounts:manage"),
 route("admin-account-identities","/v1/admin/accounts",["POST","DELETE"],"admin:accounts:manage")
]);

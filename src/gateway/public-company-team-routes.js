export const publicCompanyTeamRoutes=Object.freeze([
 {id:"public-company-team",productId:"company",pathPrefix:"/v1/public/company/team",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]},
 {id:"admin-company-team",productId:"company",pathPrefix:"/v1/admin/company/team",methods:["GET","POST","PATCH","DELETE"],authenticationRequired:true,requiredCapabilities:["admin:accounts:manage"]}
].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

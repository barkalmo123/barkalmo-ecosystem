export const companyPartnersRoutes=Object.freeze([
 {id:"public-company-partners",productId:"company",pathPrefix:"/v1/public/company/partners",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]},
 {id:"admin-company-partners",productId:"company",pathPrefix:"/v1/admin/company/partners",methods:["GET","POST","PATCH","DELETE"],authenticationRequired:true,requiredCapabilities:["admin:accounts:manage"]}
].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));
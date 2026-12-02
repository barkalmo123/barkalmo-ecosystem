export const companySocialLinksRoutes=Object.freeze([
 {id:"public-company-social-links",productId:"company",pathPrefix:"/v1/public/company/social-links",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]},
 {id:"admin-company-social-links",productId:"company",pathPrefix:"/v1/admin/company/social-links",methods:["GET","PUT"],authenticationRequired:true,requiredCapabilities:["admin:accounts:manage"]}
].map(route=>Object.freeze({...route,methods:Object.freeze(route.methods),requiredCapabilities:Object.freeze(route.requiredCapabilities)})));

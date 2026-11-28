export const websiteBuilderRoutes=Object.freeze([
 Object.freeze({id:"website-builder-publication",productId:"website-builder",pathPrefix:"/api/public/sites",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"website-builder-projects",productId:"website-builder",pathPrefix:"/api/v1/builder/projects",methods:["GET","POST","PUT"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"website-builder-assets",productId:"website-builder",pathPrefix:"/api/v1/builder/assets",methods:["GET","POST","DELETE"],authenticationRequired:true,requiredCapabilities:[]})
]);

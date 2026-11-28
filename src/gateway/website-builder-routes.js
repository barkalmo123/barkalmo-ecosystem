export const websiteBuilderRoutes=Object.freeze([
 Object.freeze({id:"website-builder-admin-publications",productId:"website-builder",pathPrefix:"/api/admin/builder/publications",methods:["GET"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"website-builder-admin-publication-action",productId:"website-builder",pathPrefix:"/api/admin/builder/publications",methods:["POST"],authenticationRequired:true,requiredCapabilities:["admin:products:manage"]}),
 Object.freeze({id:"website-builder-publication",productId:"website-builder",pathPrefix:"/api/public/sites",methods:["GET"],authenticationRequired:false,requiredCapabilities:[]}),
 Object.freeze({id:"website-builder-projects",productId:"website-builder",pathPrefix:"/api/v1/builder/projects",methods:["GET","POST","PUT"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"website-builder-assets",productId:"website-builder",pathPrefix:"/api/v1/builder/assets",methods:["GET","POST","DELETE"],authenticationRequired:true,requiredCapabilities:[]})
]);

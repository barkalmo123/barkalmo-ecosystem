export const academyFileRoutes=Object.freeze([
 Object.freeze({id:"academy-file-list",productId:"academy",pathPrefix:"/api/academy/lessons",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-file-upload-init",productId:"academy",pathPrefix:"/api/academy/file-uploads",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-file-finalize",productId:"academy",pathPrefix:"/api/academy/files",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"academy-file-download",productId:"academy",pathPrefix:"/api/academy/files",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]})
]);

export const communityGatewayRoutes=Object.freeze([
 Object.freeze({id:"community-central-session",productId:"community-hub",pathPrefix:"/api/community/me",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-profile-update",productId:"community-hub",pathPrefix:"/api/community/me",methods:["PATCH"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-central-link",productId:"community-hub",pathPrefix:"/api/community/link",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-groups-read",productId:"community-hub",pathPrefix:"/api/community/groups",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-messages-read",productId:"community-hub",pathPrefix:"/api/community/messages",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-message-create",productId:"community-hub",pathPrefix:"/api/community/messages",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-members-read",productId:"community-hub",pathPrefix:"/api/community/members",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-dm-conversations",productId:"community-hub",pathPrefix:"/api/community/dm/conversations",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-dm-messages-read",productId:"community-hub",pathPrefix:"/api/community/dm/messages",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-dm-message-create",productId:"community-hub",pathPrefix:"/api/community/dm/messages",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-announcements-read",productId:"community-hub",pathPrefix:"/api/community/announcements",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-announcement-create",productId:"community-hub",pathPrefix:"/api/community/announcements",methods:["POST"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-announcement-delete",productId:"community-hub",pathPrefix:"/api/community/announcements",methods:["DELETE"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-files-read",productId:"community-hub",pathPrefix:"/api/community/files",methods:["GET"],authenticationRequired:true,requiredCapabilities:[]}),
 Object.freeze({id:"community-file-upload",productId:"community-hub",pathPrefix:"/api/community/files",methods:["POST"],authenticationRequired:true,requiredCapabilities:[],maxBodyBytes:8*1024*1024}),
 Object.freeze({id:"community-file-delete",productId:"community-hub",pathPrefix:"/api/community/files",methods:["DELETE"],authenticationRequired:true,requiredCapabilities:[]})
]);
const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:JSON_HEADERS});
const bodyOf=req=>{try{const value=JSON.parse(new TextDecoder().decode(req.body||new Uint8Array()));return value&&typeof value==="object"&&!Array.isArray(value)?value:null;}catch{return null;}};
const safeError=(error)=>({status:Number.isInteger(error?.status)?error.status:503,code:typeof error?.code==="string"?error.code:"COMMUNITY_OPERATION_UNAVAILABLE"});
const queryOf=req=>new URLSearchParams(req.search||"");
const profilePayload=p=>({communityUserId:p.communityUserId,id:p.communityUserId,username:p.username,displayName:p.displayName,bio:p.bio,email:p.email,phone:p.phone,aiAutoReply:p.aiAutoReply,role:p.role,permissions:p.permissions,perms:p.permissions});

/** Central Community session, verified profile linking, reads and narrowly-scoped writes. */
export function createCommunityCentralDispatcher({authorization}={}) {
  if(!authorization||typeof authorization.resolvePrincipal!=="function"||typeof authorization.linkProfile!=="function") {
    throw new TypeError("Community central authorization, read and linking services are required.");
  }
  return async function dispatch(route,req) {
    const contracts={
      "community-central-session":["GET","/api/community/me"],
      "community-profile-update":["PATCH","/api/community/me"],
      "community-central-link":["POST","/api/community/link"],
      "community-groups-read":["GET","/api/community/groups"],
      "community-messages-read":["GET","/api/community/messages"],
      "community-message-create":["POST","/api/community/messages"],
      "community-members-read":["GET","/api/community/members"],
      "community-dm-conversations":["GET","/api/community/dm/conversations"],
      "community-dm-messages-read":["GET","/api/community/dm/messages"],
      "community-dm-message-create":["POST","/api/community/dm/messages"],
      "community-announcements-read":["GET","/api/community/announcements"],
      "community-announcement-create":["POST","/api/community/announcements"]
    };
    const contract=contracts[route?.id];
    if(contract&&(req.method!==contract[0]||req.pathname!==contract[1])) return reply(404,{error:{code:"COMMUNITY_ROUTE_NOT_FOUND",message:"The Community API route was not found."}});
    if(route?.id==="community-central-session"&&req.method==="GET"&&req.pathname==="/api/community/me"){
      try{const p=await authorization.resolvePrincipal(req.identity);return reply(200,{data:profilePayload(p)});}
      catch(error){const e=safeError(error);return reply(e.status,{error:{code:e.code,message:e.status===409?"This Barkalmo account needs an explicit Community profile link.":e.status===401?"A verified Barkalmo account session is required.":e.status===403?"You do not have access to this Community profile.":"Community is temporarily unavailable."}});}
    }
    if(route?.id==="community-central-link"&&req.method==="POST"&&req.pathname==="/api/community/link"){
      const body=bodyOf(req);if(!body)return reply(400,{error:{code:"INVALID_JSON",message:"A valid JSON request is required."}});
      try{return reply(200,{data:await authorization.linkProfile({identity:req.identity,identifier:body.identifier,password:body.password})});}
      catch(error){const e=safeError(error);return reply(e.status,{error:{code:e.code,message:e.status===400?"Enter your existing Community username or email and password.":e.status===401?"The Community credentials or Barkalmo session could not be verified.":e.status===409?"This Community profile or Barkalmo account is already linked elsewhere.":"Community account linking is temporarily unavailable."}});}
    }
    try{
      const principal=await authorization.resolvePrincipal(req.identity);
      if(route?.id==="community-profile-update"&&req.method==="PATCH"&&req.pathname==="/api/community/me"){
        const body=bodyOf(req);if(!body)return reply(400,{error:{code:"INVALID_JSON",message:"A valid profile JSON object is required."}});
        if(typeof authorization.updateOwnProfile!=="function")return reply(503,{error:{code:"COMMUNITY_WRITE_UNAVAILABLE",message:"Profile editing is not available yet."}});
        const updated=await authorization.updateOwnProfile(principal,body);
        return reply(200,{data:profilePayload(updated)});
      }
      if(route?.id==="community-groups-read"&&req.method==="GET"&&req.pathname==="/api/community/groups") {
        if(typeof authorization.listGroups!=="function") return reply(503,{error:{code:"COMMUNITY_READ_UNAVAILABLE"}});
        return reply(200,await authorization.listGroups(principal));
      }
      if(route?.id==="community-messages-read"&&req.method==="GET"&&req.pathname==="/api/community/messages"){
        const query=queryOf(req),groupId=query.get("groupId");
        if(!groupId||! /^[1-9][0-9]*$/.test(groupId)) return reply(400,{error:{code:"COMMUNITY_GROUP_REQUIRED",message:"A valid groupId query parameter is required."}});
        const requested=Number(query.get("limit")||50),limit=Number.isInteger(requested)?Math.min(100,Math.max(1,requested)):50;
        if(typeof authorization.listMessages!=="function") return reply(503,{error:{code:"COMMUNITY_READ_UNAVAILABLE"}});
        return reply(200,await authorization.listMessages(principal,groupId,limit));
      }
      if(route?.id==="community-message-create"&&req.method==="POST"&&req.pathname==="/api/community/messages"){
        const body=bodyOf(req);if(!body)return reply(400,{error:{code:"INVALID_JSON",message:"A valid message JSON object is required."}});
        if(typeof authorization.sendMessage!=="function")return reply(503,{error:{code:"COMMUNITY_WRITE_UNAVAILABLE",message:"Message sending is not available yet."}});
        const message=await authorization.sendMessage(principal,body);
        return reply(201,{data:{ok:true,message}});
      }
      if(route?.id==="community-members-read"&&req.method==="GET"&&req.pathname==="/api/community/members"){
        const groupId=queryOf(req).get("groupId");
        if(!groupId||! /^[1-9][0-9]*$/.test(groupId)) return reply(400,{error:{code:"COMMUNITY_GROUP_REQUIRED",message:"A valid groupId query parameter is required."}});
        if(typeof authorization.listGroupMembers!=="function") return reply(503,{error:{code:"COMMUNITY_READ_UNAVAILABLE"}});
        return reply(200,await authorization.listGroupMembers(principal,groupId));
      }
      if(route?.id==="community-dm-conversations"&&req.method==="GET"&&req.pathname==="/api/community/dm/conversations"){
        if(typeof authorization.listDmConversations!=="function")return reply(503,{error:{code:"COMMUNITY_READ_UNAVAILABLE"}});
        return reply(200,await authorization.listDmConversations(principal));
      }
      if(route?.id==="community-dm-messages-read"&&req.method==="GET"&&req.pathname==="/api/community/dm/messages"){
        const query=queryOf(req),userId=query.get("userId");
        if(!userId||! /^[1-9][0-9]*$/.test(userId))return reply(400,{error:{code:"COMMUNITY_DM_MEMBER_REQUIRED",message:"A valid userId query parameter is required."}});
        if(typeof authorization.listDmMessages!=="function")return reply(503,{error:{code:"COMMUNITY_READ_UNAVAILABLE"}});
        const requested=Number(query.get("limit")||100),limit=Number.isInteger(requested)?Math.min(100,Math.max(1,requested)):100;
        return reply(200,await authorization.listDmMessages(principal,{userId,limit}));
      }
      if(route?.id==="community-dm-message-create"&&req.method==="POST"&&req.pathname==="/api/community/dm/messages"){
        const body=bodyOf(req);if(!body)return reply(400,{error:{code:"INVALID_JSON",message:"A valid direct message JSON object is required."}});
        if(typeof authorization.sendDmMessage!=="function")return reply(503,{error:{code:"COMMUNITY_WRITE_UNAVAILABLE",message:"Direct messages are not available yet."}});
        const message=await authorization.sendDmMessage(principal,body);
        return reply(201,{data:{ok:true,message}});
      }
      if(route?.id==="community-announcements-read"&&req.method==="GET"&&req.pathname==="/api/community/announcements"){
        if(typeof authorization.listAnnouncements!=="function")return reply(503,{error:{code:"COMMUNITY_READ_UNAVAILABLE"}});
        const requested=Number(queryOf(req).get("limit")||50),limit=Number.isInteger(requested)?Math.min(100,Math.max(1,requested)):50;
        return reply(200,await authorization.listAnnouncements(principal,{limit}));
      }
      if(route?.id==="community-announcement-create"&&req.method==="POST"&&req.pathname==="/api/community/announcements"){
        const body=bodyOf(req);if(!body)return reply(400,{error:{code:"INVALID_JSON",message:"A valid announcement JSON object is required."}});
        if(typeof authorization.createAnnouncement!=="function")return reply(503,{error:{code:"COMMUNITY_WRITE_UNAVAILABLE",message:"Announcements are not available yet."}});
        const announcement=await authorization.createAnnouncement(principal,body);
        return reply(201,{data:{ok:true,announcement}});
      }
      if(route?.id==="community-announcement-delete"&&req.method==="DELETE"&&/^\/api\/community\/announcements\/[1-9][0-9]*$/.test(req.pathname)){
        if(typeof authorization.deleteAnnouncement!=="function")return reply(503,{error:{code:"COMMUNITY_WRITE_UNAVAILABLE",message:"Announcement deletion is not available yet."}});
        const announcementId=req.pathname.split("/").pop();
        return reply(200,{data:await authorization.deleteAnnouncement(principal,{id:announcementId})});
      }

      if(route?.id==="community-files-read"&&req.method==="GET"){
        if(req.pathname==="/api/community/files"){
          const groupId=queryOf(req).get("groupId");
          if(!groupId||! /^[1-9][0-9]*$/.test(groupId))return reply(400,{error:{code:"COMMUNITY_GROUP_REQUIRED",message:"A valid groupId query parameter is required."}});
          if(typeof authorization.listGroupFiles!=="function")return reply(503,{error:{code:"COMMUNITY_FILE_STORAGE_UNAVAILABLE",message:"Community file storage is not configured."}});
          return reply(200,await authorization.listGroupFiles(principal,groupId));
        }
        const match=/^\\/api\\/community\\/files\\/([A-Za-z0-9_-]{1,128})$/.exec(req.pathname);
        if(match){
          if(typeof authorization.downloadGroupFile!=="function")return reply(503,{error:{code:"COMMUNITY_FILE_STORAGE_UNAVAILABLE",message:"Community file storage is not configured."}});
          return reply(200,{data:await authorization.downloadGroupFile(principal,match[1],{inline:queryOf(req).get("inline")==="1"})});
        }
      }
      if(route?.id==="community-file-upload"&&req.method==="POST"&&req.pathname==="/api/community/files"){
        const query=queryOf(req),groupId=query.get("groupId"),name=query.get("name");
        if(!groupId||!name||!(req.body instanceof Uint8Array)||req.body.byteLength<1)return reply(400,{error:{code:"COMMUNITY_FILE_UPLOAD_INVALID",message:"A group, file name and non-empty file body are required."}});
        if(typeof authorization.uploadGroupFile!=="function")return reply(503,{error:{code:"COMMUNITY_FILE_STORAGE_UNAVAILABLE",message:"Community file storage is not configured."}});
        return reply(201,{data:{ok:true,...await authorization.uploadGroupFile(principal,{groupId,name,bytes:req.body})}});
      }
      if(route?.id==="community-file-delete"&&req.method==="DELETE"){
        const match=/^\\/api\\/community\\/files\\/([A-Za-z0-9_-]{1,128})$/.exec(req.pathname);
        if(!match)return reply(404,{error:{code:"COMMUNITY_FILE_NOT_FOUND",message:"The shared file was not found."}});
        if(typeof authorization.deleteGroupFile!=="function")return reply(503,{error:{code:"COMMUNITY_FILE_STORAGE_UNAVAILABLE",message:"Community file storage is not configured."}});
        return reply(200,{data:await authorization.deleteGroupFile(principal,match[1])});
      }
    }catch(error){
      const e=safeError(error);
      const message=e.status===400||e.status===404?error.message:e.status===403?"You do not have access to this Community resource.":"Community is temporarily unavailable.";
      return reply(e.status,{error:{code:e.code,message}});
    }
    return reply(404,{error:{code:"COMMUNITY_ROUTE_NOT_FOUND",message:"The Community API route was not found."}});
  };
}

const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:JSON_HEADERS});
const bodyOf=req=>{
  try{
    const value=JSON.parse(new TextDecoder().decode(req.body||new Uint8Array()));
    return value&&typeof value==="object"&&!Array.isArray(value)?value:null;
  }catch{return null;}
};

/**
 * Central Community session and verified profile-link endpoints. Linking uses
 * the existing Community password through the shared API; it never matches by
 * email alone, creates profiles, or issues a legacy Community JWT.
 */
export function createCommunityCentralDispatcher({authorization}={}) {
  if(!authorization||typeof authorization.resolvePrincipal!=="function"||
     typeof authorization.linkProfile!=="function") {
    throw new TypeError("Community central authorization and linking services are required.");
  }
  return async function dispatch(route,req) {
    if(route?.id==="community-central-session"&&req.method==="GET"&&req.pathname==="/api/community/me"){
      try{
        const principal=await authorization.resolvePrincipal(req.identity);
        return reply(200,{data:{
          communityUserId:principal.communityUserId,
          username:principal.username,
          role:principal.role,
          permissions:principal.permissions
        }});
      }catch(error){
        const status=Number.isInteger(error?.status)?error.status:503;
        const code=typeof error?.code==="string"?error.code:"COMMUNITY_SESSION_UNAVAILABLE";
        const message=status===409?"This Barkalmo account needs an explicit Community profile link.":
          status===401?"A verified Barkalmo account session is required.":
          status===403?"You do not have access to this Community profile.":"Community is temporarily unavailable.";
        return reply(status,{error:{code,message}});
      }
    }
    if(route?.id==="community-central-link"&&req.method==="POST"&&req.pathname==="/api/community/link"){
      const body=bodyOf(req);
      if(!body)return reply(400,{error:{code:"INVALID_JSON",message:"A valid JSON request is required."}});
      try{
        const result=await authorization.linkProfile({
          identity:req.identity,
          identifier:body.identifier,
          password:body.password
        });
        return reply(200,{data:result});
      }catch(error){
        const status=Number.isInteger(error?.status)?error.status:503;
        const code=typeof error?.code==="string"?error.code:"COMMUNITY_LINK_UNAVAILABLE";
        const message=status===400?"Enter your existing Community username or email and password.":
          status===401?"The Community credentials or Barkalmo session could not be verified.":
          status===409?"This Community profile or Barkalmo account is already linked elsewhere.":
          "Community account linking is temporarily unavailable.";
        return reply(status,{error:{code,message}});
      }
    }
    return reply(404,{error:{code:"COMMUNITY_ROUTE_NOT_FOUND",message:"The Community API route was not found."}});
  };
}

const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:JSON_HEADERS});

/**
 * Minimal central Community session endpoint. It deliberately requires an
 * explicit pre-existing identity mapping; it never links by matching email,
 * creates a Community user, or issues a legacy Community JWT.
 */
export function createCommunityCentralDispatcher({authorization}={}) {
  if(!authorization||typeof authorization.resolvePrincipal!=="function") {
    throw new TypeError("Community central authorization services are required.");
  }
  return async function dispatch(route,req) {
    if(route?.id!=="community-central-session"||req.method!=="GET"||req.pathname!=="/api/community/me") {
      return reply(404,{error:{code:"COMMUNITY_ROUTE_NOT_FOUND",message:"The Community API route was not found."}});
    }
    try {
      const principal=await authorization.resolvePrincipal(req.identity);
      return reply(200,{data:{
        communityUserId:principal.communityUserId,
        username:principal.username,
        role:principal.role,
        permissions:principal.permissions
      }});
    } catch(error) {
      const status=Number.isInteger(error?.status)?error.status:503;
      const code=typeof error?.code==="string"?error.code:"COMMUNITY_SESSION_UNAVAILABLE";
      const message=status===409?"This Barkalmo account needs an explicit Community profile link.":
        status===401?"A verified Barkalmo account session is required.":
        status===403?"You do not have access to this Community profile.":"Community is temporarily unavailable.";
      return reply(status,{error:{code,message}});
    }
  };
}

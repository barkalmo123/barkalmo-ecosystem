const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function claimsFromToken(token){
 try{const part=token.split(".")[1];if(!part)return null;const value=JSON.parse(Buffer.from(part,"base64url").toString("utf8"));return value&&typeof value==="object"?value:null;}catch{return null;}
}
export function createSupabaseAuthVerifier({supabaseUrl,publishableKey,fetchImpl=fetch,isSessionActive=async()=>true,timeoutMs=8000}={}){
 if(typeof supabaseUrl!=="string"||typeof publishableKey!=="string"||!publishableKey.trim()||typeof fetchImpl!=="function"||typeof isSessionActive!=="function")throw new TypeError("Supabase URL, publishable key and session verifier are required.");
 const base=new URL(supabaseUrl);if(base.protocol!=="https:")throw new TypeError("Supabase Auth must use HTTPS.");
 const endpoint=new URL("/auth/v1/user",base);
 return async function authenticate(accessToken){
  if(typeof accessToken!=="string"||accessToken.length<20||accessToken.length>8192)return null;
  try{
   const response=await fetchImpl(endpoint,{method:"GET",headers:{apikey:publishableKey,authorization:"Bearer "+accessToken,accept:"application/json"},cache:"no-store",signal:AbortSignal.timeout(timeoutMs)});
   if(!response.ok)return null;
   const user=await response.json();if(!user||typeof user.id!=="string"||!UUID.test(user.id)||user.is_anonymous===true||user.deleted_at)return null;const bannedUntil=Date.parse(user.banned_until||"");if(Number.isFinite(bannedUntil)&&bannedUntil>Date.now())return null;
   const claims=claimsFromToken(accessToken);if(claims?.sub!==user.id||typeof claims.session_id!=="string"||!UUID.test(claims.session_id))return null;
   if(await isSessionActive({sessionId:claims.session_id,subject:user.id})!==true)return null;
   const email=typeof user.email==="string"?user.email.trim().toLowerCase():null;
   const emailVerified=Boolean(user.email_confirmed_at);
   return Object.freeze({subject:user.id,sessionId:claims.session_id,verifiedIdentity:Object.freeze({provider:"supabase-auth",email,emailVerified})});
  }catch{return null;}
 };
}

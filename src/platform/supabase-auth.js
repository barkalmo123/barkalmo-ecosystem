const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function createSupabaseAuthVerifier({supabaseUrl,publishableKey,fetchImpl=fetch,timeoutMs=8000}={}){
 if(typeof supabaseUrl!=="string"||typeof publishableKey!=="string"||!publishableKey.trim()||typeof fetchImpl!=="function")throw new TypeError("Supabase URL, publishable key and fetch implementation are required.");
 const base=new URL(supabaseUrl);if(base.protocol!=="https:")throw new TypeError("Supabase Auth must use HTTPS.");
 const endpoint=new URL("/auth/v1/user",base);
 return async function authenticate(accessToken){
  if(typeof accessToken!=="string"||accessToken.length<20||accessToken.length>8192)return null;
  try{
   const response=await fetchImpl(endpoint,{method:"GET",headers:{apikey:publishableKey,authorization:"Bearer "+accessToken,accept:"application/json"},cache:"no-store",signal:AbortSignal.timeout(timeoutMs)});
   if(!response.ok)return null;
   const user=await response.json();if(!user||typeof user.id!=="string"||!UUID.test(user.id)||user.is_anonymous===true||user.deleted_at)return null;const bannedUntil=Date.parse(user.banned_until||"");if(Number.isFinite(bannedUntil)&&bannedUntil>Date.now())return null;
   const email=typeof user.email==="string"?user.email.trim().toLowerCase():null;\n   const emailVerified=Boolean(user.email_confirmed_at)||user.email_verified===true;\n   return Object.freeze({subject:user.id,verifiedIdentity:Object.freeze({provider:"supabase-auth",email,emailVerified})});
  }catch{return null;}
 };
}

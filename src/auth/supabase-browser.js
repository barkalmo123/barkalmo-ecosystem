import {createClient} from "@supabase/supabase-js";
export function createBarkalmoAuthBridge(client,{redirectTo}={}){
 if(!client?.auth)throw new TypeError("A Supabase Auth client is required.");
 return Object.freeze({
  isConfigured:true,
  async getAccessToken(){const {data,error}=await client.auth.getSession();if(error)return null;return data.session?.access_token||null;},
  signInWithPassword:({email,password})=>client.auth.signInWithPassword({email,password}),
  sendMagicLink:({email})=>client.auth.signInWithOtp({email,options:{emailRedirectTo:redirectTo,shouldCreateUser:false}}),
  signOut:()=>client.auth.signOut(),
  getUser:()=>client.auth.getUser(),
  onAuthStateChange:callback=>client.auth.onAuthStateChange(callback)
 });
}
const env=import.meta.env||{};
if(typeof window!=="undefined"&&!window.barkalmoAuth){
 const url=env.VITE_SUPABASE_URL,key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
 if(typeof url==="string"&&url.startsWith("https://")&&typeof key==="string"&&key.length>10){
  const client=createClient(url,key,{auth:{storage:window.sessionStorage,storageKey:"barkalmo-auth-session",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce"}});
  window.barkalmoAuth=createBarkalmoAuthBridge(client,{redirectTo:new URL("/login.html",window.location.origin).href});
 }else{
  window.barkalmoAuth=Object.freeze({isConfigured:false,getAccessToken:async()=>null,signInWithPassword:async()=>({error:new Error("Supabase browser authentication is not configured.")}),sendMagicLink:async()=>({error:new Error("Supabase browser authentication is not configured.")}),signOut:async()=>({error:new Error("Supabase browser authentication is not configured.")})});
 }
}

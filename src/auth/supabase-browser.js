import {createClient} from "@supabase/supabase-js";
export function createBarkalmoAuthBridge(client,{redirectTo}={}){
 if(!client?.auth)throw new TypeError("A Supabase Auth client is required.");
 return Object.freeze({
  isConfigured:true,
  async getAccessToken(){const {data,error}=await client.auth.getSession();if(error)return null;return data.session?.access_token||null;},
  signInWithPassword:({email,password})=>client.auth.signInWithPassword({email,password}),
  signUp:({email,password,displayName,accountType="customer"})=>client.auth.signUp({email,password,options:{emailRedirectTo:redirectTo,data:{display_name:displayName,account_type:accountType}}}),
  sendMagicLink:({email})=>client.auth.signInWithOtp({email,options:{emailRedirectTo:redirectTo,shouldCreateUser:false}}),
  verifyEmailCode:({email,token})=>client.auth.verifyOtp({email,token,type:"signup"}),
  resendConfirmation:({email})=>client.auth.resend({type:"signup",email,options:{emailRedirectTo:redirectTo}}),
  requestPasswordReset:({email})=>client.auth.resetPasswordForEmail(email,{redirectTo:new URL((window.location.pathname.startsWith("/digital/")?"/digital":"")+"/account.html?mode=reset",window.location.origin).href}),
  updatePassword:({password})=>client.auth.updateUser({password}),
  signOut:()=>client.auth.signOut(),
  getUser:()=>client.auth.getUser(),
  getSession:()=>client.auth.getSession(),
  onAuthStateChange:callback=>client.auth.onAuthStateChange(callback)
 });
}
const env=import.meta.env||{};
if(typeof window!=="undefined"){
 const configuredApiBase=String(env.VITE_BARKALMO_API_URL||document.querySelector('meta[name="barkalmo-api-base"]')?.content||"").trim();
 const localHosts=new Set(["localhost","127.0.0.1"]);
 const apiBase=configuredApiBase||(localHosts.has(window.location.hostname)?window.location.origin:"https://barkalmo-ecosystem-api.onrender.com");
 try{window.barkalmoApiBase=new URL(apiBase,window.location.origin).origin;}catch{window.barkalmoApiBase=window.location.origin;}
}
if(typeof window!=="undefined"&&!window.barkalmoAuth){
 // These two public values are explicitly injected by vite.config.js; server-only credentials are never exposed here.
 const url=env.VITE_SUPABASE_URL,key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
 if(typeof url==="string"&&url.startsWith("https://")&&typeof key==="string"&&key.length>10){
  const client=createClient(url,key,{auth:{storage:window.sessionStorage,storageKey:"barkalmo-auth-session",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce"}});
  const appPrefix=window.location.pathname.startsWith("/digital/")?"/digital":"";
  const callback=new URL(appPrefix+"/login.html",window.location.origin);
  const returnTo=new URLSearchParams(window.location.search).get("returnTo");
  if(returnTo&&returnTo.startsWith("/")&&!returnTo.startsWith("//")&&!returnTo.includes("\\"))callback.searchParams.set("returnTo",returnTo);
  window.barkalmoSupabase=client;
  window.barkalmoAuth=createBarkalmoAuthBridge(client,{redirectTo:callback.href});
 }else{
  window.barkalmoAuth=Object.freeze({isConfigured:false,getAccessToken:async()=>null,signInWithPassword:async()=>({error:new Error("Supabase browser authentication is not configured.")}),signUp:async()=>({error:new Error("Supabase browser authentication is not configured.")}),sendMagicLink:async()=>({error:new Error("Supabase browser authentication is not configured.")}),signOut:async()=>({error:new Error("Supabase browser authentication is not configured.")})});
 }
}

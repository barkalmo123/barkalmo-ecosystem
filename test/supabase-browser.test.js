import test from "node:test";import assert from "node:assert/strict";import {createBarkalmoAuthBridge} from "../src/auth/supabase-browser.js";
test("browser auth bridge supports password, public signup and existing-account magic links",async()=>{
 const client={auth:{getSession:async()=>({data:{session:{access_token:"opaque-token"}},error:null}),signInWithPassword:async x=>x,signUp:async x=>x,signInWithOtp:async x=>x,signOut:async()=>({error:null}),getUser:async()=>({data:{user:{id:"user"}},error:null}),onAuthStateChange:fn=>({data:{subscription:{unsubscribe(){}}},callback:fn})}};
 const bridge=createBarkalmoAuthBridge(client,{redirectTo:"https://barkalmo.co.ke/login.html"});
 assert.equal(await bridge.getAccessToken(),"opaque-token");
 assert.deepEqual(await bridge.signInWithPassword({email:"a@example.test",password:"secret"}),{email:"a@example.test",password:"secret"});
 const signup=await bridge.signUp({email:"a@example.test",password:"secret123",displayName:"A User",accountType:"business_client"});
 assert.equal(signup.options.data.display_name,"A User");assert.equal(signup.options.data.account_type,"business_client");assert.equal(signup.options.emailRedirectTo,"https://barkalmo.co.ke/login.html");
 const link=await bridge.sendMagicLink({email:"a@example.test"});assert.equal(link.options.shouldCreateUser,false);assert.equal(bridge.isConfigured,true);
});
test("browser auth bridge refuses missing Supabase client",()=>assert.throws(()=>createBarkalmoAuthBridge(null),/client is required/));

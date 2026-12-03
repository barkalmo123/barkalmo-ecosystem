(() => {
 const button=document.getElementById("centralSignIn");
 const message=document.getElementById("amsg");
 const accountCentre=document.querySelector('meta[name="barkalmo-account-centre"]')?.content||"https://barkalmo-ecosystem-api.onrender.com/digital/account.html";
 const callbackPath="/auth/barkalmo/callback";
 const appBase=()=>{
  const current=new URL(location.href);
  if(current.pathname.endsWith(callbackPath)){
   current.pathname=current.pathname.slice(0,-callbackPath.length)||"/";
   if(!current.pathname.endsWith("/"))current.pathname+="/";
   current.search="";current.hash="";
   return current.href;
  }
  return new URL(".",document.baseURI).href;
 };
 const baseUri=appBase();
 const redirectUri=new URL("auth/barkalmo/callback",baseUri).href;
 const endpoint=path=>new URL(path,baseUri).href;
 const show=text=>{if(message){message.textContent=text;message.classList.remove("ok");}};
 const encode=value=>btoa(String.fromCharCode(...new Uint8Array(value))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
 const random=()=>{const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return encode(bytes);};
 async function begin(){
  if(!crypto?.subtle||!crypto?.getRandomValues)throw new Error("This browser cannot start secure sign-in. Update your browser and retry.");
  const verifier=random(),state=random(),digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)),challenge=encode(digest);
  sessionStorage.setItem("bk_sso_transaction",JSON.stringify({verifier,state,redirectUri,createdAt:Date.now()}));
  const url=new URL(accountCentre);url.searchParams.set("client_id","community-hub");url.searchParams.set("redirect_uri",redirectUri);url.searchParams.set("state",state);url.searchParams.set("code_challenge",challenge);location.assign(url.href);
 }
 async function finish(){
  const query=new URLSearchParams(location.search),code=query.get("code");if(!code)return;
  let tx;try{tx=JSON.parse(sessionStorage.getItem("bk_sso_transaction")||"null");}catch{}
  if(!tx||!tx.verifier||tx.state!==query.get("state")||tx.redirectUri!==redirectUri||Date.now()-tx.createdAt>5*60*1000){
   sessionStorage.removeItem("bk_sso_transaction");location.replace(baseUri+"?sso_error="+encodeURIComponent("The sign-in response could not be verified. Start Barkalmo sign-in again."));return;
  }
  try{
   show("Verifying your central Barkalmo account…");
   const response=await fetch(endpoint("api/sso/login"),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code,redirectUri:tx.redirectUri,codeVerifier:tx.verifier})});
   const result=await response.json().catch(()=>({}));sessionStorage.removeItem("bk_sso_transaction");history.replaceState(null,"","");
   let session=result;
   if(response.status===409&&result.code==="COMMUNITY_ACCOUNT_LINK_REQUIRED"&&result.ticket){
    const oldPassword=prompt("A Community profile already uses this email. Enter its existing Community password once to link it securely:");
    if(!oldPassword){show("Account linking was cancelled. Your existing Community profile was not changed.");return;}
    const linked=await fetch(endpoint("api/sso/link-confirm"),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ticket:result.ticket,communityPassword:oldPassword})});
    session=await linked.json().catch(()=>({}));if(!linked.ok)throw new Error(session.error||"The Community account could not be linked.");
   }else if(!response.ok)throw new Error(result.error||"Central sign-in could not be completed.");
   if(!session.token)throw new Error("The central sign-in did not return a Community session.");
   localStorage.setItem("bk_token",session.token);
   if(session.user)try{localStorage.setItem("bk_me_profile",JSON.stringify(session.user));}catch{}
   location.replace(baseUri);
  }catch(error){location.replace(baseUri+"?sso_error="+encodeURIComponent(error.message||"Central sign-in failed. Please try again."));}
 }
 if(button)button.onclick=null;
 button?.addEventListener("click",async()=>{button.disabled=true;show("Opening Barkalmo Account Centre…");try{await begin();}catch(error){show(error.message||"Could not open central sign-in.");button.disabled=false;}});
 finish();
 const signInError=new URLSearchParams(location.search).get("sso_error");
 if(signInError)show(signInError);
})();

(() => {
 const button=document.getElementById("barkalmo-sso");
 const accountCentre=document.querySelector('meta[name="barkalmo-account-centre"]')?.content||"/account.html";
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
 const redirectUri=new URL(callbackPath.slice(1),baseUri).href;
 const endpoint=path=>new URL(path,baseUri).href;
 const encode=value=>btoa(String.fromCharCode(...new Uint8Array(value))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
 const random=()=>{const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return encode(bytes);};
 async function begin(){
  if(!crypto?.subtle||!crypto?.getRandomValues)throw new Error("This browser cannot start secure sign-in. Update your browser and retry.");
  const verifier=random(),state=random(),digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)),challenge=encode(digest);
  sessionStorage.setItem("barkalmo.lms.sso.transaction",JSON.stringify({verifier,state,redirectUri,createdAt:Date.now()}));
  const url=new URL(accountCentre,window.location.origin);url.searchParams.set("client_id","lms-school");url.searchParams.set("redirect_uri",redirectUri);url.searchParams.set("state",state);url.searchParams.set("code_challenge",challenge);location.assign(url.href);
 }
 async function linkExistingAccount(ticket){
  const username=prompt("Enter your existing LMS registration number or email to link your school account:");
  if(!username)return;
  const password=prompt("Enter your existing LMS password once. It will only be sent to this LMS login endpoint:");
  if(!password)return;
  const localResponse=await fetch(endpoint("api/login"),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({username,password})});
  const local=await localResponse.json().catch(()=>({}));
  if(!localResponse.ok||!local.token)throw new Error(local.error||"Your existing LMS account could not be verified.");
  const linkResponse=await fetch(endpoint("api/sso/link-confirm"),{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+local.token},body:JSON.stringify({ticket})});
  const linked=await linkResponse.json().catch(()=>({}));
  if(!linkResponse.ok||linked.linked!==true)throw new Error(linked.error||"Your LMS account could not be linked.");
  sessionStorage.removeItem("barkalmo.lms.sso.link-ticket");
  sessionStorage.removeItem("tok");
  alert("Your existing LMS account is now linked to Barkalmo. Your school records and membership are preserved. Select Continue with Barkalmo Account again to enter your school workspace.");
  location.replace(baseUri);
 }
 async function finish(){
  const query=new URLSearchParams(location.search),code=query.get("code");if(!code)return;
  let tx;try{tx=JSON.parse(sessionStorage.getItem("barkalmo.lms.sso.transaction")||"null");}catch{}
  if(!tx||!tx.verifier||tx.state!==query.get("state")||tx.redirectUri!==redirectUri||Date.now()-tx.createdAt>5*60*1000){
   sessionStorage.removeItem("barkalmo.lms.sso.transaction");history.replaceState(null,"",baseUri);alert("The sign-in response could not be verified. Start Barkalmo sign-in again.");return;
  }
  try{
   const response=await fetch(endpoint("api/sso/login"),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code,redirectUri:tx.redirectUri,codeVerifier:tx.verifier})});
   const result=await response.json().catch(()=>({}));sessionStorage.removeItem("barkalmo.lms.sso.transaction");history.replaceState(null,"",baseUri);
   if(response.status===409&&result.code==="ACCOUNT_LINK_REQUIRED"&&result.ticket){await linkExistingAccount(result.ticket);return;}
   if(!response.ok||!result.token)throw new Error(result.error||"Central sign-in could not be completed.");
   sessionStorage.setItem("tok",result.token);location.replace(baseUri);
  }catch(error){alert(error.message||"Central sign-in failed. Please try again.");}
 }
 button?.addEventListener("click",async()=>{button.disabled=true;button.textContent="Opening Barkalmo…";try{await begin();}catch(error){alert(error.message||"Could not open central sign-in.");button.disabled=false;button.textContent="Continue with Barkalmo Account";}});
 finish();
})();
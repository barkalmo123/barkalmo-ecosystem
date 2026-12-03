(() => {
 const button=document.getElementById("barkalmo-sso");
 const accountCentre=document.querySelector('meta[name="barkalmo-account-centre"]')?.content||"https://barkalmo-ecosystem-api.onrender.com/digital/account.html";
 const redirectUri=new URL("auth/barkalmo/callback",document.baseURI).href;
 const endpoint=path=>new URL(path,document.baseURI).href;
 const encode=value=>btoa(String.fromCharCode(...new Uint8Array(value))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
 const random=()=>{const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return encode(bytes);};
 async function begin(){
  if(!crypto?.subtle||!crypto?.getRandomValues)throw new Error("This browser cannot start secure sign-in. Update your browser and retry.");
  const verifier=random(),state=random(),digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)),challenge=encode(digest);
  sessionStorage.setItem("barkalmo.lms.sso.transaction",JSON.stringify({verifier,state,redirectUri,createdAt:Date.now()}));
  const url=new URL(accountCentre);url.searchParams.set("client_id","lms-school");url.searchParams.set("redirect_uri",redirectUri);url.searchParams.set("state",state);url.searchParams.set("code_challenge",challenge);location.assign(url.href);
 }
 async function finish(){
  const query=new URLSearchParams(location.search),code=query.get("code");if(!code)return;
  let tx;try{tx=JSON.parse(sessionStorage.getItem("barkalmo.lms.sso.transaction")||"null");}catch{}
  if(!tx||!tx.verifier||tx.state!==query.get("state")||tx.redirectUri!==redirectUri||Date.now()-tx.createdAt>5*60*1000){sessionStorage.removeItem("barkalmo.lms.sso.transaction");history.replaceState(null,"",document.baseURI);alert("The sign-in response could not be verified. Start Barkalmo sign-in again.");return;}
  try{
   const response=await fetch(endpoint("api/sso/login"),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code,redirectUri:tx.redirectUri,codeVerifier:tx.verifier})});
   const result=await response.json().catch(()=>({}));sessionStorage.removeItem("barkalmo.lms.sso.transaction");history.replaceState(null,"","");
   if(response.status===409&&result.code==="ACCOUNT_LINK_REQUIRED"&&result.ticket){sessionStorage.setItem("barkalmo.lms.sso.link-ticket",result.ticket);alert(result.message||"Sign in once with your existing LMS registration number to link this account.");return;}
   if(!response.ok||!result.token)throw new Error(result.error||"Central sign-in could not be completed.");
   sessionStorage.setItem("tok",result.token);location.replace(document.baseURI);
  }catch(error){alert(error.message||"Central sign-in failed. Please try again.");}
 }
 button?.addEventListener("click",async()=>{button.disabled=true;button.textContent="Opening Barkalmo…";try{await begin();}catch(error){alert(error.message||"Could not open central sign-in.");button.disabled=false;button.textContent="Continue with Barkalmo Account";}});
 finish();
})();

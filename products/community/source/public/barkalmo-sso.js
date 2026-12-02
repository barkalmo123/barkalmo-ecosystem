(() => {
  const button=document.getElementById("barkalmo-sso");
  const message=document.getElementById("amsg");
  const accountCentre=document.querySelector('meta[name="barkalmo-account-centre"]')?.content||new URL("../account.html",document.baseURI).href;
  const redirectUri=location.origin+"/auth/barkalmo/callback";
  const show=text=>{if(message){message.textContent=text;message.classList.remove("ok");}};
  const encode=value=>btoa(String.fromCharCode(...new Uint8Array(value))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
  const random=()=>{const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return encode(bytes);};
  async function begin(){
    if(!crypto?.subtle||!crypto?.getRandomValues)throw new Error("This browser cannot start secure sign-in. Update your browser and retry.");
    const verifier=random(),state=random();
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
    const challenge=encode(digest);
    sessionStorage.setItem("bk_sso_transaction",JSON.stringify({verifier,state,redirectUri,createdAt:Date.now()}));
    const url=new URL(accountCentre);
    url.searchParams.set("client_id","community-hub");
    url.searchParams.set("redirect_uri",redirectUri);
    url.searchParams.set("state",state);
    url.searchParams.set("code_challenge",challenge);
    location.assign(url.href);
  }
  async function finish(){
    const query=new URLSearchParams(location.search),code=query.get("code");
    if(!code)return;
    let tx;
    try{tx=JSON.parse(sessionStorage.getItem("bk_sso_transaction")||"null");}catch{}
    if(!tx||!tx.verifier||!tx.state||tx.state!==query.get("state")||tx.redirectUri!==redirectUri||Date.now()-tx.createdAt>5*60*1000){
      sessionStorage.removeItem("bk_sso_transaction");history.replaceState(null,"","/");show("The sign-in response could not be verified. Start Barkalmo sign-in again.");return;
    }
    try{
      show("Verifying your Barkalmo account…");
      const response=await fetch(new URL("/api/sso/login",document.baseURI).href,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code,redirectUri:tx.redirectUri,codeVerifier:tx.verifier})});
      const result=await response.json().catch(()=>({}));
      sessionStorage.removeItem("bk_sso_transaction");
      history.replaceState(null,"","/");
      if(response.status===409&&result.code==="ACCOUNT_LINK_REQUIRED"&&result.ticket){
        sessionStorage.setItem("bk_sso_link_ticket",result.ticket);
        show(result.message||"Sign in once with your existing Community account to link it securely to Barkalmo.");
        return;
      }
      if(!response.ok||!result.token)throw new Error(result.error||"Central sign-in could not be completed.");
      localStorage.setItem("bk_token",result.token);
      location.replace("/");
    }catch(error){show(error.message||"Central sign-in failed. Please try again.");}
  }
  button?.addEventListener("click",async()=>{button.disabled=true;show("Opening Barkalmo Account Centre…");try{await begin();}catch(error){show(error.message||"Could not open central sign-in.");button.disabled=false;}});
  finish();
})();

export async function mountBarkalmoSignOut(){
 if(typeof document==="undefined"||typeof window==="undefined"||document.getElementById("barkalmo-signout"))return;
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token)return;
 const host=document.querySelector(".top-actions")||document.querySelector("header.top")||document.querySelector("header");
 if(!host)return;
 const button=document.createElement("button");button.id="barkalmo-signout";button.type="button";button.textContent="Sign out";
 button.style.cssText="border:1px solid #8da2c2;border-radius:8px;padding:8px 12px;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;margin-left:10px";
 button.addEventListener("click",async()=>{button.disabled=true;button.textContent="Signing out…";try{const result=await window.barkalmoAuth?.signOut?.();if(result?.error)throw result.error;window.location.replace("/login.html");}catch(error){button.disabled=false;button.textContent="Sign out failed";button.title=error?.message||"Could not sign out";}});
 host.append(button);
}

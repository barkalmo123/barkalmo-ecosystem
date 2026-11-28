import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const state={projectId:null,currentVersion:null,projects:[]};
const $=id=>document.getElementById(id);
const note=message=>{const el=$("notice");if(el)el.textContent=message;};
const snapshot=()=>{
 const data=window.barkalmoPortfolio?.getData?.();if(!data)throw new Error("Portfolio editor is not ready.");
 const contentFields={portfolioType:data.fields.portfolioType||"professional",name:data.fields.name||"",professionalTitle:data.fields.role||"",biography:data.fields.bio||"",location:data.fields.location||"",contactEmail:data.fields.email||"",initials:data.fields.initials||"",theme:data.fields.theme||"ocean",accent:data.fields.accent||"#286d92",seoTitle:data.fields.seoTitle||"",seoDescription:data.fields.seoDescription||"",slug:data.fields.slug||"",skills:JSON.stringify(data.skills||[]),projects:JSON.stringify(data.projects||[])};
 for(const [key,value] of Object.entries(contentFields))if(value.length>10000)throw new Error("The "+key+" field is too long to save.");
 return {name:(data.fields.name||"Professional").trim().slice(0,90)+" Portfolio",snapshot:{templateId:"barkalmo-professional-portfolio-v1",mode:"visual",html:$("portfolio").outerHTML,css:document.querySelector("style")?.textContent||"",js:"",contentFields,customCodeEnabled:false}};
};
function signIn(){
 const url=new URL("/account.html",location.origin);url.searchParams.set("mode","signin");url.searchParams.set("returnTo",location.pathname+location.search+location.hash);location.href=url.href;
}
async function token(){const t=await window.barkalmoAuth?.getAccessToken?.();if(!t){if(window.barkalmoAuth?.isConfigured)signIn();else note("Barkalmo sign-in is not configured in this browser. Your local draft remains available.");throw new Error("Sign in to save or publish a portfolio online.");}return t;}
async function saveCloud(){
 await token();
 const data=snapshot(),local={fields:window.barkalmoPortfolio.getData().fields,skills:window.barkalmoPortfolio.getData().skills,projects:window.barkalmoPortfolio.getData().projects};
 try{localStorage.setItem("barkalmo.portfolio.draft.v1",JSON.stringify(local));}catch{}
 note("Saving portfolio to your Barkalmo account…");
 const result=state.projectId
  ?await api.request("/api/v1/builder/projects/"+encodeURIComponent(state.projectId),{method:"PUT",body:{name:data.name,expectedVersion:state.currentVersion,snapshot:data.snapshot}})
  :await api.request("/api/v1/builder/projects",{method:"POST",body:data});
 const project=result.data;state.projectId=project.projectId;state.currentVersion=project.currentVersion;
 try{localStorage.setItem("barkalmo.portfolio.cloud.v1",JSON.stringify({projectId:state.projectId,currentVersion:state.currentVersion}));}catch{}
 note("Saved securely to your Barkalmo account · version "+state.currentVersion+".");
 await loadCloudProjects(false);
 return project;
}
async function loadCloudProjects(show=true){
 if(!await window.barkalmoAuth?.getAccessToken?.())return;
 try{
  const r=await api.request("/api/v1/builder/projects"),all=r.data?.items||[];
  state.projects=all.filter(p=>p.templateId==="barkalmo-professional-portfolio-v1");
  let box=$("cloud-projects");if(!box){box=document.createElement("button");box.id="cloud-projects";box.className="btn line";box.textContent="Open cloud portfolio";$("save").parentElement.insertBefore(box,$("publish"));}
  box.onclick=async()=>{if(!state.projects.length){note("No cloud portfolios found in this account yet.");return;}const options=state.projects.map((p,i)=>(i+1)+". "+p.name).join("\n");const choice=Number(prompt("Choose a portfolio:\n"+options,"1"));if(!Number.isInteger(choice)||choice<1||choice>state.projects.length)return;try{const project=await api.request("/api/v1/builder/projects/"+encodeURIComponent(state.projects[choice-1].projectId));const fields=project.data.contentFields||{};let data;try{data={fields:{portfolioType:fields.portfolioType,name:fields.name,role:fields.professionalTitle,bio:fields.biography,location:fields.location,email:fields.contactEmail,initials:fields.initials,theme:fields.theme,accent:fields.accent,seoTitle:fields.seoTitle,seoDescription:fields.seoDescription,slug:fields.slug},skills:JSON.parse(fields.skills||"[]"),projects:JSON.parse(fields.projects||"[]")};}catch{throw new Error("This saved portfolio has an invalid content snapshot.");}window.barkalmoPortfolio.setData(data);state.projectId=project.data.projectId;state.currentVersion=project.data.currentVersion;note("Loaded "+project.data.name+" from your Barkalmo account.");}catch(e){note(e.message||"Could not open that portfolio.");}};
  if(show&&state.projects.length)note("Your saved portfolios are available in the cloud portfolio menu.");
 }catch(e){if(show)note(e.message||"Cloud portfolios are temporarily unavailable.");}
}
async function publishCloud(){
 await token();
 if(!state.projectId||!state.currentVersion)await saveCloud();
 const slug=String($("slug")?.value||"").trim().toLowerCase();
 if(!/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/.test(slug))throw new Error("Choose a public slug using lowercase letters, numbers and hyphens.");
 note("Publishing your portfolio…");
 const result=await api.request("/api/v1/builder/projects/"+encodeURIComponent(state.projectId)+"/publish",{method:"POST",body:{slug}});
 const url=result.data.url;
 note("Portfolio published: "+url+" — copy or open the public website link.");
 let link=$("published-link");if(!link){link=document.createElement("a");link.id="published-link";link.className="btn";link.target="_blank";link.rel="noopener";$("publish").insertAdjacentElement("afterend",link);}link.href=url;link.textContent="Open published website ↗";
}
document.addEventListener("click",async event=>{
 if(event.target?.id==="save"){event.preventDefault();event.stopImmediatePropagation();try{await saveCloud();}catch(e){note(e.message||"Cloud save failed. Your local draft is still available.");}}
 if(event.target?.id==="publish"){event.preventDefault();event.stopImmediatePropagation();try{await publishCloud();}catch(e){note(e.message||"Publishing failed. Your saved draft remains available.");}}
},true);
try{const saved=JSON.parse(localStorage.getItem("barkalmo.portfolio.cloud.v1")||"null");if(saved?.projectId){state.projectId=saved.projectId;state.currentVersion=saved.currentVersion;}}catch{}
loadCloudProjects(false);

import {createApiClient} from "../api/client.js";
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>null});
const state=document.querySelector("#state"),frame=document.querySelector("#site");
const showError=message=>{state.hidden=false;state.innerHTML="";const section=document.createElement("section"),h=document.createElement("h1"),p=document.createElement("p");h.textContent="Website unavailable";p.textContent=message;section.append(h,p);state.append(section);};
const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function load(){
 const slug=new URLSearchParams(location.search).get("slug")||"";
 if(!/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/.test(slug))return showError("The website address is invalid.");
 try{
  const response=await api.request("/api/public/sites/"+encodeURIComponent(slug));
  const data=response.data||{},snapshot=data.snapshot||{},fields=snapshot.contentFields||{};
  let html=String(snapshot.html||""),js=String(snapshot.js||"");
  for(const [key,value] of Object.entries(fields))html=html.replaceAll("{{"+key+"}}",escapeHtml(value));
  if(html.startsWith("<!--BARKALMO_PAGES_V1-->")){
   const pages=JSON.parse(html.slice("<!--BARKALMO_PAGES_V1-->".length));
   if(!Array.isArray(pages)||!pages.length||pages.length>30)throw new Error("The published website page bundle is invalid.");
   const rendered=pages.map((page,index)=>{let content=String(page.html||"");for(const [key,value] of Object.entries(page.content||{}))content=content.replaceAll("{{"+key+"}}",escapeHtml(value));return {name:String(page.name||"Page "+(index+1)),path:String(page.path||"page-"+(index+1)),html:content};});
   const nav=rendered.map((page,index)=>'<a href="#/'+encodeURIComponent(page.path)+'" data-site-page="'+index+'">'+escapeHtml(page.name)+'</a>').join("");
   const sections=rendered.map((page,index)=>'<section data-site-section="'+index+'" '+(index?'hidden':'')+'>'+page.html+'</section>').join("");
   html='<nav style="display:flex;gap:16px;flex-wrap:wrap;padding:16px;background:#f3f6f8">'+nav+'</nav>'+sections;
   js='(()=>{const pages='+JSON.stringify(rendered.map(x=>x.path))+';const go=()=>{const key=decodeURIComponent(location.hash.slice(2)||"index");const i=Math.max(0,pages.indexOf(key));document.querySelectorAll("[data-site-section]").forEach((el,n)=>el.hidden=n!==i);};window.addEventListener("hashchange",go);go();})();'+js;
  }
  const css=String(snapshot.css||"").replace(/<\/style/gi,"<\\/style");
  js=js.replace(/<\/script/gi,"<\\/script");
  const description=escapeHtml(fields.seoDescription||"Published with Barkalmo");
  const title=escapeHtml(fields.seoTitle||data.name||"Published website");
  const csp="default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline' https:; script-src 'unsafe-inline'; font-src data: https:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'";
  const doc='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="'+description+'"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><title>'+title+'</title><style>'+css+'</style></head><body>'+html+'<script>'+js+'<\/script></body></html>';
  frame.srcdoc=doc;frame.hidden=false;state.hidden=true;document.title=String(data.name||"Published website")+" · Barkalmo";
 }catch(error){showError(error.message||"This website could not be loaded.");}
}
load();

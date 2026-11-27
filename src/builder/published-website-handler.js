const HTML_HEADERS={"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=60, stale-while-revalidate=300","x-content-type-options":"nosniff","referrer-policy":"strict-origin-when-cross-origin","x-frame-options":"SAMEORIGIN","permissions-policy":"camera=(), microphone=(), geolocation=()"};
const PREFIX="<!--BARKALMO_PAGES_V1-->";
const RESERVED=new Set(["www","api","admin","mail","ftp","sites","builder","support","status"]);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderPageBundle(project){
 let pages=[{name:"Home",path:"index",html:project.html_source||"",content:project.content_fields||{}}];
 if(typeof project.html_source==="string"&&project.html_source.startsWith(PREFIX)){
  try{const parsed=JSON.parse(project.html_source.slice(PREFIX.length));if(Array.isArray(parsed)&&parsed.length&&parsed.length<=30)pages=parsed;}catch{}
 }
 const rendered=pages.map((page,i)=>({name:String(page.name||"Page "+(i+1)),path:String(page.path||"page-"+(i+1)).toLowerCase().replace(/[^a-z0-9-]/g,""),html:Object.entries(page.content||{}).reduce((html,[key,value])=>html.replaceAll("{{"+key+"}}",esc(value)),String(page.html||""))}));
 const nav=rendered.map((p,i)=>'<a href="#/'+encodeURIComponent(p.path)+'" data-barkalmo-nav="'+i+'">'+esc(p.name)+'</a>').join("");
 const sections=rendered.map((p,i)=>'<section data-barkalmo-page="'+i+'" '+(i?'hidden':'')+'>'+p.html+'</section>').join("");
 const paths=JSON.stringify(rendered.map(p=>p.path)).replace(/</g,"\\u003c");
 const js=String(project.js_source||"").replace(/<\/script/gi,"<\\/script");
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src https: data: blob:; img-src https: data: blob:; style-src https: \'unsafe-inline\'; script-src https: \'unsafe-inline\'; font-src https: data:; connect-src https:; object-src \'none\'; base-uri \'self\'; frame-ancestors \'self\'"><title>'+esc(project.name)+'</title><style>'+String(project.css_source||"")+'[hidden]{display:none!important}.barkalmo-published-nav{display:flex;gap:14px;flex-wrap:wrap;padding:12px 18px}.barkalmo-published-nav a{color:inherit;text-decoration:none}</style></head><body><nav class="barkalmo-published-nav" aria-label="Website navigation">'+nav+'</nav><main>'+sections+'</main><script>(function(){const paths='+paths+';const pages=[...document.querySelectorAll("[data-barkalmo-page]")];function show(){let key=decodeURIComponent(location.hash.replace(/^#\\//,""));let i=paths.indexOf(key);if(i<0)i=0;pages.forEach((p,n)=>p.hidden=n!==i);document.querySelectorAll("[data-barkalmo-nav]").forEach((a,n)=>n===i?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));}addEventListener("hashchange",show);if(!location.hash)location.hash="#/"+encodeURIComponent(paths[0]);show();})();</script><script>'+js+'</script></body></html>';
}
export function createPublishedWebsiteHandler({pool,domain="sites.barkalmo.co.ke"}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A database pool is required.");
 const normalized=String(domain).toLowerCase().replace(/^\.+|\.+$/g,"");
 return async function handle(req){
  const host=String(req.headers.host||"").toLowerCase().split(":")[0];
  if(!host.endsWith("."+normalized))return null;
  const slug=host.slice(0,-normalized.length-1);
  if(!slug||slug.includes(".")||!/^([a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9]))$/.test(slug)||RESERVED.has(slug))return null;
  if(req.method!=="GET"&&req.method!=="HEAD")return new Response("Method not allowed.",{status:405,headers:{"allow":"GET, HEAD"}});
  const result=await pool.query(`select p.name,p.html_source,p.css_source,p.js_source,p.content_fields, pub.published_version
   from builder.website_publications pub join builder.website_projects p
    on p.project_id=pub.project_id and p.owner_account_id=pub.owner_account_id
   where pub.site_slug=$1 and p.status='published' limit 1`,[slug]);
  if(!result.rows[0])return new Response("<!doctype html><title>Website not found</title><h1>This Barkalmo website is not published.</h1>",{status:404,headers:{...HTML_HEADERS,"cache-control":"no-store"}});
  const html=renderPageBundle(result.rows[0]);
  return new Response(req.method==="HEAD"?null:html,{status:200,headers:{...HTML_HEADERS,"content-security-policy":"default-src https: data: blob:; img-src https: data: blob:; style-src https: 'unsafe-inline'; script-src https: 'unsafe-inline'; font-src https: data:; connect-src https:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'","content-length":String(new TextEncoder().encode(html).length)}});
 };
}

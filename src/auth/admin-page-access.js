import "./supabase-browser.js";

const aliases=Object.freeze({
 "/digital/admin-control-centre":"/admin-dashboard.html",
 "/digital/admin-module-availability.html":"/admin-module-availability.html",
 "/digital/admin-accounts":"/admin-accounts.html",
 "/digital/admin-permissions":"/admin-permissions.html",
 "/digital/admin-audit":"/admin-audit.html",
 "/digital/admin-organization":"/admin-organization.html",
 "/digital/admin-employees":"/admin-employees.html",
 "/digital/admin-departments":"/admin-hr-departments.html",
 "/digital/admin-employee-lifecycle":"/admin-employee-lifecycle.html",
 "/digital/admin-workforce":"/admin-workforce.html",
 "/digital/team-operations":"/admin-team-operations.html",
 "/digital/company-finance":"/finance-dashboard.html",
 "/digital/payroll":"/hr-workspace.html"
});
const canonicalPath=path=>aliases[path]||path;
const protectedPath=path=>/^\/(?:admin-[a-z0-9-]+|hr-[a-z0-9-]+|[a-z0-9-]+-admin|finance-dashboard|hybrid-cyber-operations)\.html$/.test(canonicalPath(path));
const allowedPaths=new Set();
const hiddenLinks=new WeakSet();
const pathOf=anchor=>{try{return new URL(anchor.href,location.href).pathname;}catch{return "";}};
function hide(anchor){if(!hiddenLinks.has(anchor)){anchor.dataset.barkalmoAdminHidden="true";anchor.hidden=true;hiddenLinks.add(anchor);}}
function show(anchor){anchor.hidden=false;delete anchor.dataset.barkalmoAdminHidden;hiddenLinks.delete(anchor);}
function scan(root=document){
 const anchors=root.querySelectorAll?root.querySelectorAll("a[href]"):[];
 for(const anchor of anchors){const path=canonicalPath(pathOf(anchor));if(!protectedPath(path))continue;if(allowedPaths.has(path))show(anchor);else hide(anchor);}
}
async function initialize(){
 for(const anchor of document.querySelectorAll("a[href]"))if(protectedPath(pathOf(anchor)))hide(anchor);
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(!token)return;
 try{
  const base=window.barkalmoApiBase||location.origin;
  const response=await fetch(new URL("/v1/workspace/home",base),{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  if(!response.ok)return;
  const data=(await response.json())?.data;
  for(const item of data?.workspaces||[])if(typeof item.href==="string")allowedPaths.add(canonicalPath(item.href));
  for(const item of data?.administratorDirectory||[])if(item.accessible===true&&typeof item.href==="string")allowedPaths.add(canonicalPath(item.href));
  scan();
 }catch{return;}
}
document.addEventListener("click",async event=>{
 const anchor=event.target?.closest?.("a[href]");if(!anchor)return;
 const path=canonicalPath(pathOf(anchor));if(!protectedPath(path))return;
 if(!allowedPaths.has(path)){event.preventDefault();hide(anchor);return;}
 event.preventDefault();
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token)return;
 try{
  const response=await fetch("/auth/admin-page-session",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({path}),credentials:"same-origin",cache:"no-store"});
  if(!response.ok){allowedPaths.delete(path);hide(anchor);return;}
  location.assign(anchor.href);
 }catch{return;}
});
const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1){if(node.matches?.("a[href]")){const path=canonicalPath(pathOf(node));if(protectedPath(path)){if(allowedPaths.has(path))show(node);else hide(node);}}scan(node);}});
if(document.documentElement)observer.observe(document.documentElement,{childList:true,subtree:true});
initialize();

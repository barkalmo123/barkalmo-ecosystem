import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const root=document.getElementById("hybrid-cyber-care-admin"),api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const state={items:[],message:"Loading customer care cases…"};
const el=(t,a={},c=[])=>{const n=document.createElement(t);for(const[k,v]of Object.entries(a)){if(k==="text")n.textContent=v;else if(k==="class")n.className=v;else n.setAttribute(k,v)}c.forEach(x=>n.append(x));return n};
const css=`*{box-sizing:border-box}body{margin:0;background:#081321;color:#edf3fc;font:15px system-ui}.shell{max-width:1180px;margin:auto;padding:28px 18px 70px}.top{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.top a{color:#a9c4ff}.card{background:#11243a;border:1px solid #2d4563;border-radius:15px;padding:18px}.grid{display:grid;gap:13px}.head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.muted{color:#9fb2ca;line-height:1.6}.pill{border:1px solid #597493;border-radius:20px;padding:4px 8px;font-size:11px}.form{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.field{display:grid;gap:6px;color:#b8c9dc;font-size:12px}.field input,.field select,.field textarea{background:#081727;border:1px solid #3a5474;border-radius:8px;padding:10px;color:#edf3fc;font:inherit;width:100%}.field textarea{min-height:80px}.wide{grid-column:1/-1}.btn{border:0;border-radius:9px;padding:10px 14px;background:#a9c4ff;color:#081321;font-weight:800;cursor:pointer}.btn.ghost{background:#213b58;color:#dceaff}.actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:12px}.thread{display:grid;gap:9px;margin:12px 0}.message{padding:11px;border-radius:10px;background:#0b1a2b;border:1px solid #2d4563}.message.staff{background:#193451;border-color:#577aa3}.message small,.message time{font-size:11px;color:#9fb7d5}.message p{margin:6px 0;white-space:pre-wrap;line-height:1.6}.conversation{margin-top:14px;padding-top:14px;border-top:1px solid #2d4563}@media(max-width:700px){.form{grid-template-columns:1fr}.wide{grid-column:auto}}`;
const style=el("style");style.textContent=css;root.append(style);
async function openConversation(card,item,button){
 button.disabled=true;button.textContent="Loading conversation…";
 const path="/api/admin/hybrid-cyber/customer-care-cases/"+item.id+"/messages";
 let panel=card.querySelector(".conversation");if(panel)panel.remove();
 panel=el("section",{class:"conversation"},[el("h3",{text:"Conversation thread"})]);
 try{
  const r=await api.request(path);const thread=el("div",{class:"thread"});
  for(const m of r.data.messages||[])thread.append(el("div",{class:"message "+(m.authorType==="staff"?"staff":"customer")},[el("small",{text:m.authorType==="staff"?"Barkalmo support":"Customer"}),el("p",{text:m.message}),el("time",{text:new Date(m.createdAt).toLocaleString()})]));
  if(!(r.data.messages||[]).length)thread.append(el("p",{class:"muted",text:"No messages yet."}));
  const form=el("form"),message=el("textarea",{required:"",maxlength:"4000",placeholder:"Reply to the customer…"}),send=el("button",{class:"btn",type:"submit",text:"Send reply"});
  form.append(el("label",{class:"field"},[el("span",{text:"Staff reply"}),message]),el("div",{class:"actions"},[send]));
  form.addEventListener("submit",async e=>{e.preventDefault();send.disabled=true;try{await api.request(path,{method:"POST",body:{message:message.value.trim()}});item.version=(item.version||1)+1;item.status="assigned";await openConversation(card,item,button)}catch(err){panel.append(el("p",{class:"muted",text:err.message||"Reply could not be sent."}))}finally{send.disabled=false}});
  panel.append(thread,form);card.append(panel);
 }catch(e){panel.append(el("p",{class:"muted",text:e.message||"Could not load this conversation."}));card.append(panel)}
 finally{button.disabled=false;button.textContent="Open conversation";}
}
function render(){
 const shell=el("main",{class:"shell"});
 shell.append(el("header",{class:"top"},[el("a",{href:"/hybrid-cyber-admin.html",text:"← Cyber administration"}),el("nav",{},[el("a",{href:"/hybrid-cyber-operations.html",text:"Service requests"}),el("span",{text:" · "}),el("a",{href:"/hybrid-cyber-content-admin.html",text:"Updates & contacts"})])]));
 const refresh=el("button",{class:"btn ghost",text:"Refresh queue"});refresh.addEventListener("click",load);shell.append(el("h1",{text:"Customer Care Dashboard"}),el("p",{class:"muted",text:"Manage guest and registered customer messages, chat threads, callback requests and email enquiries. Assign a handler, reply in the thread and track each case to resolution."}),el("div",{class:"actions"},[refresh]));
 const grid=el("section",{class:"grid"});
 if(!state.items.length)grid.append(el("article",{class:"card",text:state.message||"No cases in the queue."}));
 for(const x of state.items){
  const status=el("select");for(const s of ["open","assigned","waiting_customer","resolved","closed"])status.append(el("option",{value:s,text:s.replaceAll("_"," ")}));status.value=x.status;
  const assigned=el("input",{value:x.assignedTo||"",placeholder:"Staff account ID"}),note=el("textarea",{placeholder:"Internal note",maxlength:"2000"});note.value=x.internalNote||"";
  const save=el("button",{class:"btn",text:"Save case"});
  const card=el("article",{class:"card"},[el("div",{class:"head"},[el("h2",{text:x.subject+" · "+x.reference}),el("span",{class:"pill",text:x.status.replaceAll("_"," ")})]),el("p",{class:"muted",text:x.message}),el("p",{class:"muted",text:(x.guestName||x.customerAccountId||"Customer")+" · "+(x.guestEmail||"")+" · "+(x.guestPhone||"")+" · "+x.channel+" · "+new Date(x.createdAt).toLocaleString()}),el("div",{class:"form"},[el("label",{class:"field"},[el("span",{text:"Case status"}),status]),el("label",{class:"field"},[el("span",{text:"Assigned staff account ID"}),assigned]),el("label",{class:"field wide"},[el("span",{text:"Internal note"}),note])]),el("div",{class:"actions"},[save])]);
  save.addEventListener("click",async()=>{save.disabled=true;try{await api.request("/api/admin/hybrid-cyber/customer-care/"+x.id,{method:"PATCH",body:{expectedVersion:x.version,status:status.value,assignedTo:assigned.value.trim(),internalNote:note.value}});state.message="Case "+x.reference+" updated.";await load()}catch(e){state.message=e.message||"Could not update this case."}finally{save.disabled=false}});
  const chat=el("button",{class:"btn ghost",text:"Open conversation"});chat.addEventListener("click",()=>openConversation(card,x,chat));card.querySelector(".actions").append(chat);
  grid.append(card);
 }
 shell.append(grid,el("p",{class:"muted",text:state.message}));root.replaceChildren(style,shell);
}
async function load(){if(!await window.barkalmoAuth?.getAccessToken?.()){location.href="/account.html?mode=signin&returnTo=%2Fhybrid-cyber-care-admin.html";return}try{const r=await api.request("/api/admin/hybrid-cyber/customer-care");state.items=r.data||[];state.message=state.items.length+" customer care cases";}catch(e){state.message=e.message||"Customer care management permission is required."}render()}
load();

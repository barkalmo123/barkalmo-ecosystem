import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const root=document.getElementById("service-portal");
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const params=new URLSearchParams(location.search);
const state={catalogue:[],requests:[],busy:false,message:"Loading your service workspace…",error:false};
const css="*{box-sizing:border-box}.shell{max-width:1120px;margin:auto;padding:28px 20px 70px}.top{display:flex;justify-content:space-between;align-items:center;gap:20px;border-bottom:1px solid #263b55;padding-bottom:20px}.brand{font-weight:900;font-size:24px;color:#fff;text-decoration:none}.brand span{color:#8fb4ff}.muted{color:#9fb2cc}.hero{padding:42px 0 26px}.eyebrow{color:#9bbaff;letter-spacing:2px;font-size:11px;font-weight:800}.hero h1{font-size:clamp(34px,6vw,54px);letter-spacing:-2px;line-height:1.04;margin:12px 0}.hero p{max-width:700px;line-height:1.7;color:#b7c5d9}.grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(280px,.8fr);gap:22px;align-items:start}.panel{background:#12243a;border:1px solid #2b4260;border-radius:16px;padding:22px}.panel h2{font-size:19px;margin:0 0 18px}.fields{display:grid;grid-template-columns:1fr 1fr;gap:14px}.field{display:flex;flex-direction:column;gap:7px}.wide{grid-column:1/-1}label{font-size:12px;color:#c3d2e6;font-weight:700}input,select,textarea{width:100%;border:1px solid #3b5270;border-radius:9px;background:#0c1a2b;color:#f5f8ff;padding:12px;font:inherit;font-size:14px}textarea{min-height:120px;resize:vertical}button,.button{border:0;border-radius:9px;background:#a9c4ff;color:#091423;padding:12px 18px;font-weight:800;cursor:pointer;text-decoration:none;display:inline-block}button:disabled{opacity:.55;cursor:not-allowed}.status{margin:16px 0;color:#b8c7da;font-size:13px;line-height:1.5}.status.error{color:#ffb5b5}.items{display:flex;flex-direction:column;gap:10px}.item{padding:14px;border:1px solid #304765;border-radius:11px;background:#0e1d30}.item strong{display:block;margin-bottom:5px}.meta{font-size:11px;color:#9db2ce}.pill{display:inline-block;border:1px solid #506b8b;border-radius:20px;padding:4px 8px;font-size:10px;color:#c8d8ed;margin-top:8px}.empty{color:#9db2ce;font-size:13px;line-height:1.6}.hint{font-size:12px;color:#9db2ce;line-height:1.6;margin-top:12px}@media(max-width:800px){.grid{grid-template-columns:1fr}.fields{grid-template-columns:1fr}.wide{grid-column:auto}.top{align-items:flex-start;flex-direction:column}}";
function el(tag,attrs={},children=[]){const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==="class")n.className=v;else if(k==="text")n.textContent=v;else n.setAttribute(k,v);}for(const child of children)n.append(child);return n;}
function status(message,error=false){state.message=message;state.error=error;const n=root.querySelector("#message");if(n){n.textContent=message;n.className="status"+(error?" error":"");}}
function render(){
 root.replaceChildren();const style=el("style");style.textContent=css;root.append(style);
 const shell=el("div",{class:"shell"});
 const header=el("header",{class:"top"},[el("a",{class:"brand",href:"/"},[el("span",{text:"barkalmo."})]),el("a",{class:"muted",href:"/workspace.html",text:"Back to workspace →"})]);
 const hero=el("section",{class:"hero"},[el("div",{class:"eyebrow",text:"BARKALMO · PROFESSIONAL SERVICES"}),el("h1",{text:"Turn your next idea into a delivered project."}),el("p",{text:"Tell us what you need. Our team will review the scope, clarify requirements and share a proposal before work begins. Track your requests from the same account."})]);
 const grid=el("div",{class:"grid"}),form=el("section",{class:"panel"}),side=el("aside",{class:"panel"});
 form.append(el("h2",{text:"Start a service request"}));
 const fields=el("div",{class:"fields"});
 const service=el("select",{id:"service",required:"required"});service.append(el("option",{value:"",text:"Choose a service"}));
 for(const s of state.catalogue){const o=el("option",{value:s.id,text:s.name});if(params.get("service")===s.id)o.selected=true;service.append(o);}
 const title=el("input",{id:"title",maxlength:"140",placeholder:"e.g. Sales performance dashboard",required:"required"});
 const brief=el("textarea",{id:"brief",maxlength:"1200",placeholder:"Describe the outcome you need, the problem to solve and what success looks like.",required:"required"});
 const details=el("textarea",{id:"details",maxlength:"6000",placeholder:"Optional scope, tools, deliverables or other context"});
 const mode=el("select",{id:"mode"});mode.append(el("option",{value:"remote",text:"Remote"}),el("option",{value:"onsite",text:"Onsite"}));
 const deadline=el("input",{id:"deadline",type:"date"});
 const budget=el("select",{id:"budget"});for(const [v,t] of [["","Prefer not to say"],["under-5k","Under KSh 5,000"],["5k-15k","KSh 5,000–15,000"],["15k-50k","KSh 15,000–50,000"],["50k-150k","KSh 50,000–150,000"],["150k-plus","Above KSh 150,000"],["discuss","Let's discuss"]])budget.append(el("option",{value:v,text:t}));
 const phone=el("input",{id:"phone",maxlength:"30",placeholder:"Optional contact number"});
 const authorization=el("input",{id:"authorization-confirmed",type:"checkbox"});
 const authorizationReference=el("input",{id:"authorization-reference",maxlength:"180",placeholder:"Authorization reference / asset owner approval reference"});
 const authorizationField=el("div",{class:"field wide",id:"cyber-authorization",hidden:""},[el("label",{text:"Cybersecurity work requires written authorization"}),authorization,el("span",{class:"hint",text:"Confirm that you own the systems or have written permission from the asset owner. Provide a reference; do not upload passwords or access tokens."}),authorizationReference]);
 const add=(label,node,wide=false)=>fields.append(el("div",{class:"field"+(wide?" wide":"")},[el("label",{text:label}),node]));
 add("Service",service);add("Project title",title);add("Project brief",brief,true);add("Additional scope",details,true);add("Delivery mode",mode);add("Preferred deadline",deadline);add("Budget range",budget);add("Contact number",phone);fields.append(authorizationField);
 const updateAuthorization=()=>{const active=service.value==="cybersecurity";authorizationField.hidden=!active;authorizationField.style.display=active?"flex":"none";authorization.required=active;authorizationReference.required=active;};
 service.addEventListener("change",updateAuthorization);updateAuthorization();
 const submit=el("button",{id:"submit",type:"button",text:state.busy?"Submitting…":"Submit request"});submit.disabled=state.busy;submit.addEventListener("click",submitRequest);
 form.append(fields,submit,el("p",{class:"hint",text:"Do not include passwords, one-time codes or confidential datasets in this request. Secure file upload will be added separately."}));
 form.append(el("div",{id:"message",class:"status"+(state.error?" error":""),text:state.message}));
 side.append(el("h2",{text:"Your service requests"}));
 const list=el("div",{class:"items"});
 if(!state.requests.length)list.append(el("p",{class:"empty",text:"Your submitted requests will appear here with their reference, status and any proposal amount."}));
 for(const r of state.requests){const card=el("article",{class:"item"},[el("strong",{text:r.title}),el("div",{class:"meta",text:r.reference+" · "+r.serviceName}),el("div",{class:"pill",text:r.status.replaceAll("_"," ").toUpperCase()}),el("div",{class:"meta",text:r.quotedAmount===null?"Proposal not yet issued":"Quoted: KSh "+Number(r.quotedAmount).toLocaleString("en-KE")})]);list.append(card);}
 side.append(list,el("p",{class:"hint",text:"A quote is not a payment request. Work starts only after the scope and proposal are agreed."}));
 grid.append(form,side);shell.append(header,hero,grid);root.append(shell);
}
async function load(){
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(!token){location.replace("/account.html?mode=signin&returnTo="+encodeURIComponent(location.pathname+location.search));return;}
 try{const [catalogue,requests]=await Promise.all([api.request("/api/public/professional-services/catalogue"),api.request("/api/professional-services/requests")]);state.catalogue=catalogue.data||[];state.requests=requests.data||[];state.message="Your service workspace is ready.";render();}
 catch(e){state.message=e.message||"Your service workspace could not be loaded.";state.error=true;render();if(e.status===401)location.replace("/account.html?mode=signin&returnTo=%2Fservice-request.html");}
}
async function submitRequest(){
 if(state.busy)return;
 const service=root.querySelector("#service").value,title=root.querySelector("#title").value.trim(),brief=root.querySelector("#brief").value.trim();
 if(!service||title.length<5||brief.length<20){status("Choose a service, enter a project title and provide a brief of at least 20 characters.",true);return;}
 if(service==="cybersecurity"&&(!root.querySelector("#authorization-confirmed").checked||root.querySelector("#authorization-reference").value.trim().length<4)){status("Cybersecurity requests require your confirmation of written authorization and an authorization reference.",true);return;}
 state.busy=true;const button=root.querySelector("#submit");button.disabled=true;button.textContent="Submitting…";
 try{const result=await api.request("/api/professional-services/requests",{method:"POST",body:{serviceId:service,title,brief,scopeDetails:root.querySelector("#details").value,authorizationConfirmed:root.querySelector("#authorization-confirmed").checked,authorizationReference:root.querySelector("#authorization-reference").value.trim()||null,deliveryMode:root.querySelector("#mode").value,preferredDeadline:root.querySelector("#deadline").value||null,budgetBand:root.querySelector("#budget").value||null,contactPhone:root.querySelector("#phone").value.trim()||null}});state.requests.unshift({...result.data,serviceName:state.catalogue.find(s=>s.id===service)?.name||service,quotedAmount:null});state.message="Request received: "+result.data.reference+". You can track it here.";state.error=false;}
 catch(e){state.message=e.message||"Request could not be submitted.";state.error=true;}
 finally{state.busy=false;render();}
}
render();load();

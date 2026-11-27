import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const root=document.getElementById("academy-enrolments");
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const state={items:[],completionItems:[],billingSettings:null,busy:"",message:"Loading Academy enrolments…"};
const css=`*{box-sizing:border-box}body{margin:0;background:#081321;color:#edf3fc;font:15px Inter,system-ui,sans-serif}.shell{max-width:1150px;margin:auto;padding:28px 20px 70px}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #29405d;padding-bottom:18px}.brand{font-size:23px;font-weight:900;color:#fff;text-decoration:none}.brand b{color:#9dbbff}.muted{color:#9fb2ca}.hero{padding:38px 0 24px}.hero h1{font-size:clamp(32px,5vw,48px);margin:8px 0}.hero p{color:#aebed2;line-height:1.6}.toolbar{display:flex;justify-content:space-between;align-items:center;margin:18px 0}.grid{display:grid;gap:14px}.card{background:#11243a;border:1px solid #2d4563;border-radius:15px;padding:18px}.head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.head h2{font-size:19px;margin:0 0 7px}.pill{border:1px solid #597493;color:#c7d8ee;border-radius:20px;padding:5px 9px;font-size:10px;white-space:nowrap}.meta{font-size:12px;color:#a7bad0;line-height:1.7}.payment{background:#0a1b2d;border:1px solid #344c6a;border-radius:10px;padding:14px;margin-top:14px}.payment h3{font-size:15px;margin:0 0 8px}.form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin-top:10px}.form input,.form textarea{width:100%;min-width:0;background:#081727;border:1px solid #3a5474;border-radius:8px;padding:10px;color:#edf3fc;font:inherit}.form textarea{grid-column:1/-1;min-height:65px}.btn{border:0;border-radius:8px;padding:10px 14px;background:#a9c4ff;color:#081321;font-weight:800;cursor:pointer}.btn.secondary{background:#314965;color:#edf3fc}.btn.reject{background:#542d3b;color:#ffd6de}.btn:disabled{opacity:.5}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.billing-setting{display:flex;gap:10px;align-items:end;flex-wrap:wrap}.billing-setting input{background:#081727;border:1px solid #3a5474;border-radius:8px;padding:10px;color:#edf3fc;min-width:180px}.status{color:#b8c9dc;margin:16px 0;line-height:1.5}.completion{margin-top:30px}.completion h2{font-size:20px}.completion textarea{width:100%;min-height:65px;background:#081727;border:1px solid #3a5474;border-radius:8px;padding:10px;color:#edf3fc;font:inherit;margin-top:10px}.empty{background:#11243a;border:1px solid #2d4563;border-radius:14px;padding:24px;color:#aebed2}@media(max-width:700px){.head{flex-direction:column}.form{grid-template-columns:1fr}.form textarea{grid-column:auto}.top{align-items:flex-start;flex-direction:column}}`;
function el(tag,attrs={},children=[]){const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k==="class")n.className=v;else if(k==="text")n.textContent=v;else n.setAttribute(k,v)}for(const c of children)n.append(c);return n}
function setMessage(v){state.message=v;const n=root.querySelector("#msg");if(n)n.textContent=v}
function money(amount,currency){return amount===null||amount===undefined?"Not quoted":new Intl.NumberFormat("en-KE",{style:"currency",currency:String(currency||"KES").trim()}).format(Number(amount))}
function render(){
 root.replaceChildren(el("style"));root.firstChild.textContent=css;
 const shell=el("main",{class:"shell"});shell.append(el("header",{class:"top"},[el("a",{class:"brand",href:"/"},[el("b",{text:"barkalmo."})]),el("a",{class:"muted",href:"/academy-operations.html",text:"Academy courses and tutors →"}),el("span",{text:" · "}),el("a",{class:"muted",href:"/academy-finance.html",text:"Finance dashboard →"})]));
 shell.append(el("section",{class:"hero"},[el("div",{class:"meta",text:"BARKALMO ACADEMY · FINANCE AND LEARNER OPERATIONS"}),el("h1",{text:"Enrolments & payment review"}),el("p",{text:"Issue quotations for unpriced courses and review learner-submitted payment references. Course access is activated only after an authorized staff member verifies the submitted payment."})]));
 shell.append(el("div",{class:"toolbar"},[el("strong",{text:state.items.length+" enrolments awaiting action"}),el("button",{class:"btn secondary",type:"button",text:"Refresh",onclick:""})]));
 const refresh=shell.querySelector("button");refresh.addEventListener("click",load);
 const grid=el("section",{class:"grid"});
 if(!state.items.length)grid.append(el("div",{class:"empty",text:"There are no enrolments awaiting a quotation or payment review."}));
 for(const item of state.items){
  const card=el("article",{class:"card"});card.append(el("div",{class:"head"},[el("div",{},[el("h2",{text:item.title}),el("div",{class:"meta",text:item.courseKey+" · Learner account "+item.learnerAccountId}),el("div",{class:"meta",text:"Enrolled "+new Date(item.enrolledAt).toLocaleString()})]),el("span",{class:"pill",text:item.status.replaceAll("_"," ").toUpperCase()})]));
  card.append(el("div",{class:"meta",text:"Amount due: "+money(item.amountDue,item.currencyDue)}));
  if(item.status==="awaiting_quote"){
   const amount=el("input",{type:"number",min:"0.01",step:"0.01",placeholder:"Quotation amount"});
   const currency=el("input",{value:"KES",maxLength:"3",placeholder:"Currency"});
   const notes=el("textarea",{placeholder:"Quotation details and conditions (optional)"});
   const issue=el("button",{class:"btn",type:"button",text:state.busy===item.enrollmentId?"Issuing…":"Issue quotation"});issue.disabled=!!state.busy;
   issue.addEventListener("click",()=>run(item.enrollmentId,async()=>{await api.request("/api/admin/academy/enrollments/"+item.enrollmentId+"/quote",{method:"PATCH",body:{amount:Number(amount.value),currency:currency.value.trim().toUpperCase(),notes:notes.value}});setMessage("Quotation issued to the learner.");await load()}));
   card.append(el("section",{class:"payment"},[el("h3",{text:"Issue course quotation"}),el("div",{class:"form"},[amount,currency,notes]),el("div",{class:"actions"},[issue])]));
  }
  if(item.latestPaymentId){
   const payment=el("section",{class:"payment"},[el("h3",{text:"Latest payment submission · "+String(item.paymentStatus||"").replaceAll("_"," ")}),el("div",{class:"meta",text:"Method: "+item.paymentMethod+" · Amount: "+money(item.submittedAmount,item.submittedCurrency)}),el("div",{class:"meta",text:"Reference: "+item.paymentReference}),el("div",{class:"meta",text:"Payer phone: "+(item.payerPhone||"Not supplied")})]);
   if(item.receiptFileId&&item.receiptFileStatus==="available"){
    const view=el("button",{class:"btn secondary",type:"button",text:"View private receipt"});
    view.addEventListener("click",async()=>{try{const result=await api.request("/api/academy/files/"+item.receiptFileId+"/download");window.open(result.data.url,"_blank","noopener,noreferrer");}catch(e){setMessage(e.message||"Could not open the private receipt.");}});
    payment.append(view);
   }else payment.append(el("div",{class:"meta",text:"Receipt attachment: "+(item.receiptFileStatus||"not uploaded")}));

   if(item.paymentStatus==="pending_review"){
    const note=el("textarea",{placeholder:"Verification note or reason for rejection"});
    const verify=el("button",{class:"btn",type:"button",text:"Verify payment & activate access"}),reject=el("button",{class:"btn reject",type:"button",text:"Reject reference"});
    verify.disabled=reject.disabled=!!state.busy;
    verify.addEventListener("click",()=>run(item.latestPaymentId,async()=>{await api.request("/api/admin/academy/payment-submissions/"+item.latestPaymentId,{method:"PATCH",body:{action:"verify",note:note.value}});setMessage("Payment verified; learner access activated.");await load()}));
    reject.addEventListener("click",()=>run(item.latestPaymentId,async()=>{await api.request("/api/admin/academy/payment-submissions/"+item.latestPaymentId,{method:"PATCH",body:{action:"reject",note:note.value}});setMessage("Payment reference rejected; learner remains awaiting payment.");await load()}));
    payment.append(note,el("div",{class:"actions"},[verify,reject]));
   }
   card.append(payment);
  }else if(item.status==="awaiting_payment")card.append(el("div",{class:"payment"},[el("div",{class:"meta",text:"No payment reference has been submitted yet."})]));
  grid.append(card);
 }
 shell.append(grid);
 if(state.billingSettings){
  const fee=el("input",{type:"number",min:"0",step:"0.01",placeholder:"Activation fee in KES",value:state.billingSettings.activationFeeAmount??""});
  const save=el("button",{class:"btn",type:"button",text:"Save activation fee"});
  save.disabled=!!state.busy;
  save.addEventListener("click",()=>run("activation-fee",async()=>{const raw=fee.value.trim();if(raw!==""&&(!Number.isFinite(Number(raw))||Number(raw)<0))throw new Error("Enter a valid non-negative activation fee.");const r=await api.request("/api/admin/academy/billing-settings",{method:"PATCH",body:{activationFeeAmount:raw===""?null:Number(raw)}});state.billingSettings=r.data;setMessage("Learner activation fee saved. Existing paid amounts are preserved; future billing uses the configured fee.");await load()}));
  const settings=el("section",{class:"completion card"},[el("h2",{text:"Consolidated billing settings"}),el("p",{class:"meta",text:"Set the one-time Academy learner activation fee. It is charged once per learner, not once per course. Leave blank to keep the fee unset. Currency is KES."}),el("div",{class:"billing-setting"},[el("label",{class:"meta"},[el("span",{text:"Learner activation fee (KES)"}),fee]),save])]);
  shell.append(settings);
 }
 const completion=el("section",{class:"completion"});
 completion.append(el("h2",{text:"Course completion & certificates"}),el("p",{class:"meta",text:"Review active and completed enrolments, see issued certificate status, and record an audited completion override where authorized."}));
 const completionGrid=el("div",{class:"grid"});
 if(!state.completionItems.length)completionGrid.append(el("div",{class:"empty",text:"No active or completed enrolments are available for certificate administration, or your account lacks the required permissions."}));
 for(const item of state.completionItems){
  const card=el("article",{class:"card"});
  card.append(el("div",{class:"head"},[el("div",{},[el("h2",{text:item.courseTitle}),el("div",{class:"meta",text:(item.learnerName||"Learner")+" · "+item.courseKey}),el("div",{class:"meta",text:"Enrolment "+item.enrollmentId})]),el("span",{class:"pill",text:item.status.replaceAll("_"," ").toUpperCase()})]));
  if(item.certificateNumber){
   card.append(el("div",{class:"meta",text:"Certificate "+item.certificateNumber+" · "+(item.certificateRevokedAt?"REVOKED":"VALID")}));
   if(!item.certificateRevokedAt){
    card.append(el("a",{class:"btn secondary",href:"/academy-certificate.html?number="+encodeURIComponent(item.certificateNumber),text:"View certificate verification"}));
    const reason=el("textarea",{placeholder:"Required audit reason (minimum 8 characters) for certificate revocation."});
    const revoke=el("button",{class:"btn reject",type:"button",text:"Revoke certificate"});
    revoke.disabled=!!state.busy;
    revoke.addEventListener("click",()=>run(item.certificateId,async()=>{if(reason.value.trim().length<8)throw new Error("Enter an audit reason of at least eight characters.");if(!window.confirm("Revoke certificate "+item.certificateNumber+"? This cannot be undone."))return;await api.request("/api/admin/academy/certificates/"+encodeURIComponent(item.certificateId)+"/revoke",{method:"POST",body:{reason:reason.value.trim()}});setMessage("Certificate revoked and the reason recorded in the audit trail.");await load()}));
    card.append(reason,el("div",{class:"actions"},[revoke]));
   }else card.append(el("p",{class:"meta",text:"Revocation reason: "+(item.certificateRevocationReason||"Audit reason unavailable")+(item.certificateRevokedBy?" · Recorded by "+item.certificateRevokedBy:"")+(item.certificateRevocationRecordedAt?" · "+new Date(item.certificateRevocationRecordedAt).toLocaleString():"")}),el("p",{class:"meta",text:"Learner and completion override actions cannot restore a revoked certificate."}));
  }else{
   const note=el("textarea",{placeholder:"Required audit note: explain the evidence and reason for this completion override."});
   const issue=el("button",{class:"btn",type:"button",text:"Record override & issue certificate"});
   issue.disabled=!!state.busy;
   issue.addEventListener("click",()=>run(item.enrollmentId,async()=>{if(note.value.trim().length<8)throw new Error("Enter an audit note of at least eight characters.");await api.request("/api/admin/academy/enrollments/"+item.enrollmentId+"/completion-override",{method:"POST",body:{note:note.value.trim()}});setMessage("Completion override recorded and certificate issued.");await load()}));
   card.append(el("div",{class:"meta",text:"No certificate has been issued for this enrolment."}),note,el("div",{class:"actions"},[issue]));
  }
  completionGrid.append(card);
 }
 completion.append(completionGrid);shell.append(completion,el("p",{id:"msg",class:"status",text:state.message}));root.append(shell);
}
async function run(key,fn){if(state.busy)return;state.busy=key;render();try{await fn()}catch(e){setMessage(e.message||"The operation failed.")}finally{state.busy="";render()}}
async function load(){
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.href="/account.html?mode=signin&returnTo="+encodeURIComponent("/academy-enrolments.html");return}
 try{const r=await api.request("/api/admin/academy/enrollments");state.items=r.data||[];state.completionItems=[];try{const c=await api.request("/api/admin/academy/completion-candidates");state.completionItems=c.data||[]}catch{}try{const b=await api.request("/api/admin/academy/billing-settings");state.billingSettings=b.data||null}catch{state.billingSettings=null}state.message="Enrolment, certificate and billing settings loaded."}catch(e){state.items=[];state.message=e.message||"You need Academy learner-read permission to view this queue."}render();
}
load();

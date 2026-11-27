import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const root=document.getElementById("academy-app");
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const state={courses:[],enrolments:[],paymentSubmissions:[],billing:null,billingBusy:false,message:"Loading Academy courses…",error:false};
const css=`*{box-sizing:border-box}body{background:radial-gradient(circle at 80% 0,#17385a 0,transparent 36%),#091423;color:#edf3fc}.shell{max-width:1180px;margin:auto;padding:28px 20px 72px}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #263b55;padding-bottom:18px}.brand{font-weight:900;font-size:23px;color:#fff;text-decoration:none}.brand span{color:#8fb4ff}.muted{color:#9fb2cc;text-decoration:none}.hero{padding:50px 0 30px}.eyebrow{color:#9bbaff;letter-spacing:2px;font-size:11px;font-weight:800}.hero h1{font-size:clamp(36px,6vw,58px);letter-spacing:-2px;line-height:1.02;margin:12px 0}.hero p{max-width:760px;color:#b7c5d9;line-height:1.7}.toolbar{display:flex;justify-content:space-between;align-items:center;gap:14px;margin:24px 0}.toolbar h2{margin:0;font-size:22px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.course,.panel{background:linear-gradient(145deg,#142a43,#0e1e31);border:1px solid #2b4260;border-radius:16px;padding:20px}.course{display:flex;flex-direction:column;min-height:230px}.tag{font-size:10px;letter-spacing:1px;color:#a9c4ff;font-weight:800;text-transform:uppercase}.course h3{font-size:19px;margin:10px 0}.course p{color:#aebfd4;font-size:13px;line-height:1.6;flex:1}.price{font-size:19px;font-weight:900;margin:10px 0}.meta{font-size:11px;color:#9db2ce;line-height:1.6}.btn{border:0;border-radius:9px;background:#a9c4ff;color:#091423;padding:11px 15px;font-weight:800;cursor:pointer;margin-top:14px}.btn:disabled{opacity:.55;cursor:not-allowed}.status{margin:18px 0;color:#b8c7da;font-size:13px;line-height:1.5}.status.error{color:#ffb5b5}.panel{margin-top:26px}.panel h2{margin:0 0 14px;font-size:19px}.list{display:grid;gap:10px}.row{display:flex;justify-content:space-between;gap:16px;align-items:center;border:1px solid #304765;border-radius:10px;padding:13px}.row strong{display:block;margin-bottom:5px}.pill{display:inline-block;border:1px solid #506b8b;border-radius:20px;padding:4px 8px;font-size:10px;color:#c8d8ed}.empty{color:#9db2ce;font-size:13px;line-height:1.6}.notice{font-size:12px;color:#9db2ce;line-height:1.6;margin-top:12px}.payform{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%;margin-top:12px}.payform input{min-width:0;background:#091827;border:1px solid #39516f;border-radius:8px;padding:9px;color:#edf3fc}.payform .btn{grid-column:1/-1}.receipt-upload{display:grid;gap:8px;margin-top:9px}.receipt-upload input{max-width:100%;color:#b7c5d9;font-size:12px}.billing-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0}.billing-stat{background:#091827;border:1px solid #344d6b;border-radius:10px;padding:14px}.billing-stat strong{display:block;font-size:19px;margin-top:5px}.billing-table{width:100%;border-collapse:collapse;font-size:12px}.billing-table th,.billing-table td{text-align:left;padding:10px;border-bottom:1px solid #2d4562}.billing-table th{color:#a9c4ff}.billing-pay{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}.billing-pay input{background:#091827;border:1px solid #39516f;border-radius:8px;padding:10px;color:#edf3fc;max-width:220px}.billing-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.billing-history{margin-top:18px}.billing-history article{padding:12px 0;border-top:1px solid #2d4562}.billing-history small{display:block;color:#9db2ce;margin-top:5px}@media(max-width:620px){.billing-summary{grid-template-columns:1fr}}@media(max-width:900px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:620px){.grid{grid-template-columns:1fr}.top{align-items:flex-start;flex-direction:column}.row{align-items:flex-start;flex-direction:column}}`;
function el(tag,attrs={},children=[]){const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k==="class")n.className=v;else if(k==="text")n.textContent=v;else n.setAttribute(k,v);}for(const child of children)n.append(child);return n;}
function setMessage(value,error=false){state.message=value;state.error=error;const n=root.querySelector("#academy-message");if(n){n.textContent=value;n.className="status"+(error?" error":"");}}
function money(c){return c.priceAmount===null?"Fee to be confirmed":new Intl.NumberFormat("en-KE",{style:"currency",currency:c.currency||"KES",maximumFractionDigits:0}).format(Number(c.priceAmount));}
function render(){
 root.replaceChildren();const style=el("style");style.textContent=css;root.append(style);
 const shell=el("main",{class:"shell"});
 shell.append(el("header",{class:"top"},[el("a",{class:"brand",href:"/"},[el("span",{text:"barkalmo."})]),el("a",{class:"muted",href:"/workspace.html",text:"Back to workspace →"})]));
 shell.append(el("section",{class:"hero"},[el("div",{class:"eyebrow",text:"BARKALMO · PROFESSIONAL LEARNING"}),el("h1",{text:"Learn skills. Build what’s next."}),el("p",{text:"Explore practical training in digital marketing, productivity, data analysis, machine learning, AI and web development. Study online or through hybrid sessions. Every course request is tied to your Ecosystem account."})]));
 const toolbar=el("div",{class:"toolbar"},[el("h2",{text:"Explore courses"}),el("span",{class:"meta",text:state.courses.length+" course options"})]);shell.append(toolbar);
 const grid=el("section",{class:"grid"});
 for(const c of state.courses){
  const price=el("div",{class:"price",text:money(c)});
  const detail=[c.level?c.level.charAt(0).toUpperCase()+c.level.slice(1):"Level to be confirmed",c.durationWeeks?c.durationWeeks+" weeks":"Duration to be confirmed",(c.deliveryModes||[]).map(x=>x==="online"?"Online":x==="hybrid"?"Hybrid":x).join(" / ")].join(" · ");
  const button=el("button",{class:"btn",type:"button",text:state.busy===c.courseKey?"Submitting…": "Request enrolment"});
  button.disabled=!!state.busy||!c.enrollmentOpen;
  button.addEventListener("click",()=>requestEnrolment(c));
  grid.append(el("article",{class:"course"},[el("div",{class:"tag",text:c.category}),el("h3",{text:c.title}),el("p",{text:c.description}),price,el("div",{class:"meta",text:detail}),el("div",{class:"meta",text:c.facilitator?"Facilitator: "+c.facilitator:"Facilitator to be confirmed"}),el("a",{class:"meta",href:"/academy-learning.html?course="+encodeURIComponent(c.courseKey),text:"Open this course portal → (access after activation)"}),button]));
 }
 shell.append(grid);
 const msg=el("p",{id:"academy-message",class:"status"+(state.error?" error":""),text:state.message});shell.append(msg);
 const panel=el("section",{class:"panel"},[el("h2",{text:"My Academy enrolments"}),el("p",{class:"notice",text:"A request is not a course-access grant. Fixed-fee courses await verified payment; courses without an approved fee await a quotation. Lessons remain locked until activation."})]);
 const list=el("div",{class:"list"});
 if(!state.enrolments.length)list.append(el("p",{class:"empty",text:"Sign in and request a course to see your enrolment status here."}));
 for(const e of state.enrolments){
  const details=el("div",{},[el("strong",{text:e.title}),el("span",{class:"meta",text:e.courseKey})]);
  if(e.quotedAmount!==null&&e.quotedAmount!==undefined)details.append(el("div",{class:"meta",text:"Quotation: "+new Intl.NumberFormat("en-KE",{style:"currency",currency:e.quotedCurrency||"KES"}).format(Number(e.quotedAmount))+(e.quoteNotes?" · "+e.quoteNotes:"")}));
  if(e.status==="active"||e.status==="completed")details.append(el("a",{class:"meta",href:"/academy-learning.html?course="+encodeURIComponent(e.courseKey),text:"Open learning space →"}));
  const row=el("div",{class:"row"},[details,el("span",{class:"pill",text:e.status.replaceAll("_"," ").toUpperCase()})]);
  if(e.status==="awaiting_payment"){
   const amount=el("input",{type:"number",min:"0.01",step:"0.01",placeholder:"Amount",value:e.quotedAmount??e.priceAmount??""});
   const currency=el("input",{value:e.quotedCurrency||e.currency||"KES",maxLength:"3",placeholder:"KES"});
   const method=el("input",{placeholder:"Payment method"});
   const reference=el("input",{placeholder:"Receipt / transaction reference"});
   const phone=el("input",{placeholder:"Payer phone (optional)"});
   const submit=el("button",{class:"btn",type:"button",text:state.busy==="payment:"+e.id?"Submitting…":"Submit payment reference"});
   submit.disabled=state.busy==="payment:"+e.id;
   submit.addEventListener("click",()=>submitPayment(e,{amount,currency,method,reference,phone}));
   const form=el("div",{class:"payform"},[el("div",{class:"meta",text:"Submit your payment details for staff verification. This does not unlock lessons automatically."}),amount,currency,method,reference,phone,submit]);row.append(form);
  }
  const payments=state.paymentSubmissions.filter(p=>p.enrollmentId===e.id);
  for(const payment of payments){
   const paymentBox=el("div",{class:"meta",text:"Payment "+payment.status.replaceAll("_"," ")+": "+payment.paymentReference});
   if(payment.status==="pending_review"){
    const picker=el("input",{type:"file",accept:"application/pdf,image/jpeg,image/png"});
    const upload=el("button",{class:"btn",type:"button",text:"Upload payment receipt"});
    upload.addEventListener("click",()=>picker.click());
    picker.addEventListener("change",()=>{const file=picker.files?.[0];if(file)uploadPaymentReceipt(payment,file);});
    paymentBox.append(el("div",{class:"receipt-upload"},[picker,upload]));
   }
   row.append(paymentBox);
  }
  list.append(row);
 }
 panel.append(list);shell.append(panel);
 const billingPanel=el("section",{class:"panel"},[el("h2",{text:"My consolidated Academy fees"}),el("p",{class:"notice",text:"All your course fees and your one-time learner activation fee appear in one account. You can pay in instalments; verified Paystack payments are allocated to the fee items and update your balance automatically."})]);
 if(!state.billing?.account)billingPanel.append(el("p",{class:"empty",text:"Your consolidated fee account will appear after you request your first course."}));
 else{
  const b=state.billing,s=b.summary||{totalFee:0,paid:0,arrears:0,currency:"KES"},fmt=n=>new Intl.NumberFormat("en-KE",{style:"currency",currency:s.currency||"KES"}).format(Number(n||0));
  billingPanel.append(el("div",{class:"billing-summary"},[
   el("div",{class:"billing-stat"},[el("span",{class:"meta",text:"Total fees"}),el("strong",{text:fmt(s.totalFee)})]),
   el("div",{class:"billing-stat"},[el("span",{class:"meta",text:"Paid"}),el("strong",{text:fmt(s.paid)})]),
   el("div",{class:"billing-stat"},[el("span",{class:"meta",text:"Arrears / balance"}),el("strong",{text:fmt(s.arrears)})])
  ]));
  const table=el("table",{class:"billing-table"});table.append(el("thead",{},[el("tr",{},["Fee item","Total","Paid","Arrears"].map(x=>el("th",{text:x})))]));
  const tbody=el("tbody");
  for(const item of b.items||[])tbody.append(el("tr",{},[el("td",{text:item.description}),el("td",{text:fmt(item.amount)}),el("td",{text:fmt(item.paid)}),el("td",{text:fmt(item.arrears)})]));
  table.append(tbody);billingPanel.append(table);
  const amount=el("input",{type:"number",min:"1",step:"0.01",max:String(s.arrears),value:String(s.arrears),placeholder:"Instalment amount"});
  const pay=el("button",{class:"btn",type:"button",text:state.billingBusy?"Preparing Paystack…":"Pay with Paystack"});
  pay.disabled=state.billingBusy||Number(s.arrears)<=0;
  pay.addEventListener("click",()=>payAcademyFees(amount.value));
  const download=el("button",{class:"btn",type:"button",text:"Download fee statement (CSV)"});
  download.addEventListener("click",downloadFeeStatement);
  const print=el("button",{class:"btn",type:"button",text:"Print / Save statement as PDF"});
  print.addEventListener("click",printFeeStatement);
  billingPanel.append(el("div",{class:"billing-pay"},[amount,pay]),el("div",{class:"billing-actions"},[download,print]));
  if((b.payments||[]).length){const history=el("div",{class:"billing-history"});history.append(el("h3",{text:"Payment history and fee allocation"}));for(const p of b.payments){const alloc=(p.allocations||[]).map(a=>a.description+": "+fmt(a.amount)).join(" · ");history.append(el("article",{},[el("strong",{text:fmt(p.amount)+" · "+String(p.status).toUpperCase()}),el("small",{text:"Reference "+p.reference+" · "+(p.paidAt?new Date(p.paidAt).toLocaleString():"Initiated "+new Date(p.createdAt).toLocaleString())}),el("small",{text:"Fee split: "+(alloc||"Awaiting payment confirmation")})]));}billingPanel.append(history);}
 }
 shell.append(billingPanel);root.append(shell);
}
async function requestEnrolment(course){
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(!token){location.href="/account.html?mode=signin&returnTo="+encodeURIComponent("/academy.html");return;}
 state.busy=course.courseKey;render();
 try{const result=await api.request("/api/academy/enrollments",{method:"POST",body:{courseKey:course.courseKey}});setMessage(result.message||"Your course request has been received.");await loadEnrolments();}
 catch(e){setMessage(e.message||"Could not submit your enrolment request.",true);}
 finally{state.busy="";render();}
}
async function submitPayment(enrolment,fields){
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.href="/account.html?mode=signin&returnTo="+encodeURIComponent("/academy.html");return;}
 state.busy="payment:"+enrolment.id;render();
 try{const result=await api.request("/api/academy/payment-submissions",{method:"POST",body:{enrollmentId:enrolment.id,amount:Number(fields.amount.value),currency:fields.currency.value.trim().toUpperCase(),paymentMethod:fields.method.value.trim(),paymentReference:fields.reference.value.trim(),payerPhone:fields.phone.value.trim()||null}});setMessage(result.message||"Payment reference submitted for review.");await loadEnrolments();}
 catch(e){setMessage(e.message||"Could not submit the payment reference.",true);}
 finally{state.busy="";render();}
}
async function uploadPaymentReceipt(payment,file){
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.href="/account.html?mode=signin&returnTo="+encodeURIComponent("/academy.html");return;}
 if(!["application/pdf","image/jpeg","image/png"].includes(file.type)||file.size>25*1024*1024){setMessage("Choose a PDF, JPEG or PNG receipt no larger than 25 MB.",true);return;}
 state.busy="receipt:"+payment.id;render();
 try{
  const init=await api.request("/api/academy/file-uploads",{method:"POST",body:{purpose:"payment_receipt",paymentSubmissionId:payment.id,filename:file.name,mimeType:file.type,sizeBytes:file.size}});
  const uploaded=await window.barkalmoSupabase.storage.from(init.data.bucket).uploadToSignedUrl(init.data.path,init.data.token,file,{contentType:file.type,upsert:false});
  if(uploaded.error)throw uploaded.error;
  await api.request("/api/academy/files/"+init.data.fileId+"/finalize",{method:"POST",body:{}});
  setMessage("Private receipt uploaded successfully. Academy staff can now review it.");await loadEnrolments();
 }catch(e){setMessage(e.message||"The receipt could not be uploaded.",true);}
 finally{state.busy="";render();}
}
async function loadEnrolments(){
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){state.enrolments=[];return;}
 try{const [r,p,b]=await Promise.all([api.request("/api/academy/enrollments"),api.request("/api/academy/payment-submissions"),api.request("/api/academy/billing")]);state.enrolments=r.data||[];state.paymentSubmissions=p.data||[];state.billing=b.data||null;}catch{state.enrolments=[];state.paymentSubmissions=[];state.billing=null;}
}
async function load(){
 try{const [catalogue]=await Promise.all([api.request("/api/public/academy/courses")]);state.courses=catalogue.data||[];await loadEnrolments();state.message="Academy catalogue loaded.";render();}
 catch(e){state.message=e.message||"Academy catalogue is temporarily unavailable.";state.error=true;render();}
}
async function payAcademyFees(value){
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.href="/account.html?mode=signin&returnTo="+encodeURIComponent("/academy.html");return;}
 state.billingBusy=true;render();
 try{const r=await api.request("/api/academy/payments/initialize",{method:"POST",body:{amount:Number(value)}});if(!r.data?.authorizationUrl)throw new Error("Paystack did not return a checkout link.");location.href=r.data.authorizationUrl;}
 catch(e){setMessage(e.message||"Could not start your Academy payment.",true);state.billingBusy=false;render();}
}
function csvCell(v){return '"'+String(v??"").replaceAll('"','""')+'"';}
function downloadFeeStatement(){
 const b=state.billing;if(!b?.account)return;const rows=[["Barkalmo Academy fee statement"],["Generated",new Date().toISOString()],["Total fees",b.summary.totalFee,b.summary.currency],["Paid",b.summary.paid,b.summary.currency],["Arrears",b.summary.arrears,b.summary.currency],[],["Fee item","Type","Total","Paid","Arrears","Currency"]];
 for(const i of b.items||[])rows.push([i.description,i.itemType,i.amount,i.paid,i.arrears,i.currency]);
 rows.push([],["Payment reference","Date","Amount","Status","Allocated fee item","Allocated amount"]);
 for(const p of b.payments||[]){if(!(p.allocations||[]).length)rows.push([p.reference,p.paidAt||p.createdAt,p.amount,p.status,"",""]);else for(const a of p.allocations)rows.push([p.reference,p.paidAt||p.createdAt,p.amount,p.status,a.description,a.amount]);}
 const blob=new Blob(["\uFEFF"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="barkalmo-academy-fee-statement.csv";a.click();URL.revokeObjectURL(url);
}
function printFeeStatement(){
 const b=state.billing;if(!b?.account)return;const w=window.open("","_blank");if(!w){setMessage("Allow pop-ups to print your fee statement.",true);return;}
 const fmt=n=>new Intl.NumberFormat("en-KE",{style:"currency",currency:b.summary.currency||"KES"}).format(Number(n||0));
 const rows=(b.items||[]).map(i=>"<tr><td>"+escapeHtml(i.description)+"</td><td>"+fmt(i.amount)+"</td><td>"+fmt(i.paid)+"</td><td>"+fmt(i.arrears)+"</td></tr>").join("");
 const payments=(b.payments||[]).map(p=>"<tr><td>"+escapeHtml(p.reference)+"</td><td>"+escapeHtml(p.paidAt||p.createdAt)+"</td><td>"+fmt(p.amount)+"</td><td>"+escapeHtml(p.status)+"</td><td>"+(p.allocations||[]).map(a=>escapeHtml(a.description)+": "+fmt(a.amount)).join("<br>")+"</td></tr>").join("");
 w.document.write("<!doctype html><html><head><title>Barkalmo Academy Fee Statement</title><style>body{font:14px Arial;color:#17243a;padding:28px}h1{margin-bottom:4px}p{color:#536173}.totals{display:flex;gap:24px;margin:24px 0}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;border-bottom:1px solid #ccd3dc;padding:9px}th{background:#edf2f8}@media print{button{display:none}}</style></head><body><h1>Barkalmo Academy</h1><p>Consolidated learner fee statement · "+new Date().toLocaleString()+"</p><div class='totals'><b>Total fees: "+fmt(b.summary.totalFee)+"</b><b>Paid: "+fmt(b.summary.paid)+"</b><b>Arrears: "+fmt(b.summary.arrears)+"</b></div><h2>Fee breakdown</h2><table><thead><tr><th>Fee item</th><th>Total</th><th>Paid</th><th>Arrears</th></tr></thead><tbody>"+rows+"</tbody></table><h2>Payment history and allocations</h2><table><thead><tr><th>Reference</th><th>Date</th><th>Amount</th><th>Status</th><th>Fee split</th></tr></thead><tbody>"+payments+"</tbody></table><button onclick='window.print()'>Print / Save as PDF</button></body></html>");
 w.document.close();
}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function load(){
 try{const [catalogue]=await Promise.all([api.request("/api/public/academy/courses")]);state.courses=catalogue.data||[];await loadEnrolments();
  const reference=new URLSearchParams(location.search).get("payment");
  if(reference&&await window.barkalmoAuth?.getAccessToken?.()){await api.request("/api/academy/payments/verify",{method:"POST",body:{reference}});history.replaceState({},"",location.pathname);await loadEnrolments();state.message="Paystack payment verified and your Academy fees have been updated.";}
  else state.message="Academy catalogue loaded.";
  render();
 }catch(e){state.message=e.message||"Academy catalogue is temporarily unavailable.";state.error=true;render();}
}
load();

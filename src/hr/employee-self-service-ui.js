import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const $=s=>document.querySelector(s);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(className)n.className=className;return n;};
function list(target,items,empty){target.replaceChildren();if(!items?.length){target.append(el("p",empty,"muted"));return;}for(const item of items){const row=el("div",undefined,"item");row.append(el("span",item.label),el("span",item.status||"Recorded","pill"));target.append(row);}}
function setMessage(message,error=false){const n=$(".preview");n.textContent=message;n.classList.toggle("error",error);n.classList.toggle("live",!error);}
async function start(){
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token)throw new Error("Sign in to your Barkalmo account to open your employee workspace.");
 const now=new Date(),from=new Date(now.getFullYear(),now.getMonth(),1).toISOString(),to=now.toISOString();
 const home=await api.request("/v1/hr/domain/self");
 const results=await Promise.allSettled([
  api.request("/v1/hr/domain/self/attendance?from="+encodeURIComponent(from)+"&to="+encodeURIComponent(to)),
  api.request("/v1/hr/domain/self/payslips"),
  api.request("/v1/hr/domain/self/assets"),
  api.request("/v1/hr/domain/self/leave-balance"),
  api.request("/v1/hr/domain/self/daily-payments"),
  api.request("/v1/hr/team/my-work-items")
 ]);
 const value=i=>results[i]?.status==="fulfilled"?results[i].value:{data:{rows:[]}};
 const attendance=value(0),payslips=value(1),assets=value(2),leaveBalance=value(3),dailyPayments=value(4),myWork=value(5);
 const dash=home.data?.dashboard||{},record=home.data?.record||{},employee=record.employee||dash.employee||{};
 setMessage("Connected to your authenticated Barkalmo HR account. Only your own employee information is displayed.");
 const cards=[...document.querySelectorAll(".cards .card strong")];
 if(cards[0])cards[0].textContent=(dash.onboarding?.items||[]).filter(x=>!x.completed).length;
 if(cards[1])cards[1].textContent=(dash.leaveRequests||[]).filter(x=>x.status==="pending").length;
 if(cards[2])cards[2].textContent=(attendance.data?.rows||[]).length+" entries";
 if(cards[3])cards[3].textContent=(payslips.data?.rows||[]).length+" available";
 const workList=$("#my-work .list");if(workList)list(workList,(myWork.data?.workItems||[]).map(x=>({label:(x.title||"Work item")+(x.dueAt?" · Due "+new Date(x.dueAt).toLocaleDateString():""),status:x.status||"todo"})),"No work items are currently assigned to you.");
 const requestList=$("#requests .list");if(requestList)list(requestList,(dash.leaveRequests||[]).map(x=>({label:(x.leaveType||"Leave")+" · "+new Date(x.startDate).toLocaleDateString()+" – "+new Date(x.endDate).toLocaleDateString(),status:x.status})), "No leave requests yet.");
 const attendanceList=$("#attendance .list");if(attendanceList)list(attendanceList,(attendance.data?.rows||[]).map(x=>({label:new Date(x.clockInAt).toLocaleString()+" · "+(x.clockOutAt?new Date(x.clockOutAt).toLocaleTimeString():"Open session"),status:x.status})), "No attendance records for this month.");
 const dailyList=$("#daily-payments .list");if(dailyList){const payments=dailyPayments.data?.payments||[];if(dailyPayments.data?.payments)list(dailyList,payments.map(x=>({label:(x.serviceName||x.serviceKey)+" · "+new Date(x.paidAt).toLocaleString()+" · "+new Intl.NumberFormat(undefined,{style:"currency",currency:x.currency||"KES"}).format(Number(x.amountMinor)/100),status:"Confirmed"})),"No confirmed service payments have been attributed to you yet.");else list(dailyList,[],"Daily payments are not configured yet. Your Super Admin will complete the payment attribution settings.");}
 const payList=$("#pay .list");if(payList)list(payList,(payslips.data?.rows||[]).map(x=>({label:x.payPeriod||x.period||"Payslip",status:x.status||"Available"})), "No payslips have been published to your account.");
 const profile=$("#profile .list");if(profile)list(profile,[{label:employee.displayName||"Employee profile",status:employee.status||"Active"},{label:"Department: "+(employee.departmentId||"Not assigned"),status:"HR record"},{label:"Assets assigned: "+(assets.data?.rows||[]).length,status:"Custody"},{label:"Leave balances: "+(leaveBalance.data?.rows||[]).length,status:"Policy"}],"No profile information is available.");
 const leave=$("#leave");if(leave){const feedback=$("#feedback"),submit=leave.querySelector("button[type=submit]");submit.disabled=false;feedback.textContent="Requests are submitted to HR for approval.";leave.addEventListener("submit",async e=>{e.preventDefault();const fields=leave.querySelectorAll("select,input[type=date],textarea"),button=leave.querySelector("button[type=submit]");button.disabled=true;try{await api.request("/v1/hr/domain/leave/requests",{method:"POST",body:{leaveType:fields[0].value,startDate:fields[1].value,endDate:fields[2].value,reason:fields[3].value}});feedback.textContent="Leave request submitted. HR approval is pending.";leave.reset();}catch(error){feedback.textContent=error.message||"Leave request could not be submitted.";}finally{button.disabled=false;}});}
 const attPanel=$("#attendance");if(attPanel&&!$("#attendance-actions")){const actions=el("div",undefined,"links");actions.id="attendance-actions";for(const [label,path] of [["Clock in","/v1/hr/domain/attendance/clock-in"],["Clock out","/v1/hr/domain/attendance/clock-out"]]){const b=el("button",label);b.type="button";b.addEventListener("click",async()=>{b.disabled=true;try{await api.request(path,{method:"POST",body:{}});location.reload();}catch(error){setMessage(error.message||"Attendance action failed.",true);}finally{b.disabled=false;}});actions.append(b);}attPanel.append(actions);}
}
start().catch(error=>{const submit=$("#leave button[type=submit]");if(submit)submit.disabled=true;setMessage(error.message||"Employee workspace could not load. No sample records are authoritative.",true);for(const selector of [".cards","#my-work .list","#requests .list","#attendance .list","#pay .list","#daily-payments .list","#profile .list"]){const n=$(selector);if(n)n.replaceChildren(el("p","Live HR data is unavailable. Please sign in or try again later.","muted"));}});

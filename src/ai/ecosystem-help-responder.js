import modules from "../../config/ecosystem-modules.json" with { type: "json" };
import services from "../../config/services.example.json" with { type: "json" };
import courses from "../../config/courses.example.json" with { type: "json" };

const clean=value=>String(value||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const tokens=value=>clean(value).split(/\s+/).filter(x=>x.length>2);
const unique=values=>[...new Set(values.filter(Boolean))];

function statusLabel(status){
 const labels={live:"Available",available:"Available",connected:"Connected",foundation:"In development", "in-progress":"In progress",planned:"Planned",maintenance:"Under maintenance",retired:"Retired"};
 return labels[status]||"Status not confirmed";
}
function searchable(row){return clean([row.name,row.title,row.description,row.group,row.category,...(row.keywords||[]),...(row.topics||[])].join(" "));}
function score(query,row){
 const q=tokens(query),hay=searchable(row);
 if(!q.length)return 0;
 let n=0;
 for(const word of q){if(hay.includes(word))n+=word.length>5?3:1;}
 const exact=clean(row.name||row.title);
 if(exact&&clean(query).includes(exact))n+=8;
 return n;
}
function moduleAnswer(row){
 const route=row.path||row.publicPath||null;
 return `**${row.name}** — ${row.description||"Details are available in the platform catalogue."}\nStatus: ${statusLabel(row.status)}.${route?"\nOpen: "+route:""}`;
}

export function createEcosystemHelpResponder(){
 const moduleRows=(modules.modules||[]).filter(m=>!m.private);
 const serviceRows=(Array.isArray(services)?services:services.services||[]);
 const courseRows=(courses.categories||[]).flatMap(c=>(c.courses||[]).map(x=>({...x,category:c.name})));
 return async function respond({message}={}){
  const q=clean(message);
  if(!q)return {text:"Please tell me what you would like help with. You can ask about Barkalmo services, accounts, courses, payments, eShops or technical support.",source:"ecosystem-catalogue"};
  if(/^(hi|hello|hey|good morning|good afternoon|good evening|habari)$/.test(q))
   return {text:"Hello! I can guide you using Barkalmo’s published ecosystem information. What would you like to do—learn about a service, join a course, create a website or shop, find a career opportunity, or get technical support?",source:"ecosystem-catalogue"};
  if(/\b(price|pricing|cost|fee|charge|how much|payment|pay|mpesa|m pesa|till|bank account)\b/.test(q))
   return {text:"I can explain the relevant Barkalmo service, but I can’t confirm a current price or payment destination from the public ecosystem catalogue. Please open the relevant service and use its official checkout or request a quotation. Never send a PIN, OTP or password in chat. For an account-specific payment question, contact Customer Care: /customer-care.html",source:"ecosystem-catalogue"};
  if(/\b(customer care|support|human|agent|complaint|talk to someone|contact)\b/.test(q))
   return {text:"You can contact the Barkalmo Customer Care team through /customer-care.html. Include the service you were using and a short description of the issue. Do not include passwords, PINs or OTPs.",source:"ecosystem-catalogue"};
  const moduleMatches=moduleRows.map(row=>({row,score:score(message,row)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,3);
  const serviceMatches=serviceRows.map(row=>({row,score:score(message,row)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,2);
  const courseMatches=courseRows.map(row=>({row,score:score(message,row)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,3);
  const best=Math.max(moduleMatches[0]?.score||0,serviceMatches[0]?.score||0,courseMatches[0]?.score||0);
  if(best===0)
   return {text:"I can only answer from the information currently published in Barkalmo’s ecosystem catalogue, and I couldn’t find a reliable match for that question. Try naming the service or module, or contact Customer Care at /customer-care.html so the team can clarify it.",source:"ecosystem-catalogue"};
  const sections=[];
  if(moduleMatches.length&&moduleMatches[0].score>=best-2)sections.push("**Relevant Barkalmo module**\n"+moduleMatches.map(x=>moduleAnswer(x.row)).join("\n\n"));
  if(serviceMatches.length&&serviceMatches[0].score>=best-2)sections.push("**Related service information**\n"+serviceMatches.map(({row})=>`**${row.name}** — ${row.description||"See the service page for details."} Status: ${statusLabel(row.status)}.${row.publicUrl?"\nOpen: "+row.publicUrl:""}`).join("\n\n"));
  if(courseMatches.length&&courseMatches[0].score>=best-2)sections.push("**Related courses**\n"+courseMatches.map(({row})=>`**${row.title}** (${row.category}) — topics include ${(row.topics||[]).join(", ")}.`).join("\n\n")+"\nThe course file is a planning catalogue; confirm enrolment, fees and schedules in the official Academy records.");
  return {text:sections.join("\n\n")||"I found related ecosystem information, but it is not enough to answer confidently. Please contact Customer Care at /customer-care.html.",source:"ecosystem-catalogue"};
 };
}

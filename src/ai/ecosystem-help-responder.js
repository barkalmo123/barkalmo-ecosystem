import modules from "../../config/ecosystem-modules.json" with { type: "json" };
import services from "../../config/services.example.json" with { type: "json" };
import courses from "../../config/courses.example.json" with { type: "json" };

const clean=value=>String(value??"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const tokens=value=>clean(value).split(/\s+/).filter(x=>x.length>1);
const unique=values=>[...new Set(values.filter(Boolean))];
const statusLabel=status=>({live:"Available",available:"Available",connected:"Connected; some release checks may remain",foundation:"In development","in-progress":"In progress",planned:"Planned",maintenance:"Under maintenance",retired:"Retired"}[status]||"Status not confirmed");
const routeOf=row=>row.publicPath||row.path||row.publicUrl||null;
const moduleRows=(modules.modules||[]).filter(row=>!row.private&&row.publicPath);
const serviceRows=(Array.isArray(services)?services:services.services||[]);
const courseRows=(courses.categories||[]).flatMap(category=>(category.courses||[]).map(course=>({...course,category:category.name})));
const byId=new Map();
for(const row of [...serviceRows,...moduleRows]){
 const prior=byId.get(row.id)||{};
 byId.set(row.id,{...prior,...row,description:row.description||prior.description,keywords:unique([...(prior.keywords||[]),...(row.keywords||[])])});
}
const catalogue=[...byId.values()];
const aliases={
 "hybrid-cyber":"cyber cafe cyber centre computer support printing online applications e citizen kra helb technical support",
 "cybersecurity":"cyber security antivirus phishing account safety security awareness",
 "academy":"courses training classes lessons enrolment enrollment certificates instructor",
 "lms-school":"school management school portal students teachers attendance fees exams assessments",
 "data-analysis-classroom":"statistics training spss stata r python machine learning data analysis class",
 "code-studio":"coding programming ide compiler code editor software development",
 "barkalmo-ai":"artificial intelligence ai chatbot assistant automation",
 "community-hub":"community groups members chat messaging forum",
 "careers":"jobs vacancies recruitment cv resume job application interview",
 "ordering":"orders checkout fulfilment fulfillment delivery shopping",
 "investor-platform":"investors investment opportunities funding",
 "website-builder":"website web design domain hosting landing page templates",
 "ecommerce-builder":"ecommerce online store shopping cart products checkout",
 "portfolio-builder":"portfolio personal website projects showcase",
 "creative-studio":"design graphics creative canva image editing cv letter",
 "business-eshops":"eshop e shop merchant shop online storefront seller",
 "merchant-portal":"merchant seller inventory products orders settlement sales",
 "digital-marketing":"marketing social media seo adverts campaigns content",
 "data-analytics":"research analytics dashboard statistics actuarial modelling modeling reporting",
 "web-development":"website web application frontend backend",
 "software-development":"custom software api integration workflow automation",
 "professional-services":"ict consulting consultancy technical support digital transformation"
};
const synonyms={
 "fees":["price","pricing","cost","charges","payment","pay"],
 "course":["training","class","lesson","academy","learn"],
 "shop":["store","eshop","ecommerce","merchant","seller"],
 "job":["career","vacancy","recruitment","employment"],
 "website":["web","site","hosting","domain"],
 "programming":["coding","code","developer","ide"],
 "school":["lms","student","teacher","classroom"],
 "research":["data","analytics","statistics","spss","stata","python","r"],
 "security":["cyber","safe","protect","phishing"],
 "community":["group","chat","member","forum"]
};
function expandedTokens(value){
 const base=tokens(value),expanded=[...base];
 for(const word of base)for(const [key,values] of Object.entries(synonyms))if(word===key||values.includes(word))expanded.push(key,...values);
 return unique(expanded);
}
function searchable(row){return clean([row.id,row.name,row.title,row.description,row.group,row.category,...(row.keywords||[]),...(row.topics||[]),aliases[row.id]||""].join(" "));}
function score(query,row){
 const q=expandedTokens(query),hay=searchable(row),name=clean(row.name||row.title);
 let value=0;
 for(const word of q){if(hay.includes(word))value+=word.length>5?3:1;}
 if(name&&clean(query).includes(name))value+=12;
 const words=tokens(name);
 if(words.length&&words.every(word=>q.includes(word)))value+=7;
 return value;
}
function serviceLine(row){
 const route=routeOf(row),status=statusLabel(row.status);
 return {text:"• "+(row.name||row.title)+" — "+(row.description||"See the service page for details")+" Status: "+status+".",links:route?[{label:"Open "+(row.name||row.title),href:route}]:[]};
}
function response(text,links=[],source="ecosystem-catalogue"){return {text,links:uniqueLinks(links),source};}
function uniqueLinks(links){const seen=new Set();return links.filter(link=>link&&typeof link.href==="string"&&link.href.startsWith("/")&&!link.href.startsWith("//")&&!seen.has(link.href)&&seen.add(link.href));}
function helpLinks(){return [{label:"Sign in or create an account",href:"/login.html"},{label:"Customer Care",href:"/customer-care.html"},{label:"Browse all modules",href:"/portal.html"}];}

export function createEcosystemHelpResponder(){
 return async function respond({message}={}){
  const q=clean(message);
  if(!q)return response("Tell me what you need help with. I can guide you through Barkalmo's modules, courses, cyber services, website and e-commerce tools, careers, accounts and customer support.",helpLinks());
  if(/^(hi|hello|hey|good morning|good afternoon|good evening|habari|sasa)$/.test(q))
   return response("Hello! I'm the Barkalmo Help Assistant. I can explain our services, help you find the right module and guide you to the correct page. What would you like to do?",helpLinks());
  if(/\b(show|list|browse|explore|all)\b.*\b(services|modules)\b|\b(services|modules)\b.*\b(show|list|browse|explore|all)\b|\bwhat services\b|\bwhat does barkalmo offer\b|\bwhat can barkalmo do\b/.test(q)){
   const groups=new Map();for(const row of moduleRows){const group=row.group||"Other services";if(!groups.has(group))groups.set(group,[]);groups.get(group).push(row);}
   const lines=[...groups.entries()].map(([group,rows])=>"**"+group+"**\n"+rows.map(row=>"• "+row.name+" — "+row.description).join("\n")).join("\n\n");
   return response("Here is the Barkalmo service directory, grouped by what each area does:\n\n"+lines,moduleRows.map(row=>({label:row.name,href:routeOf(row)})));
  }
  if(/\b(price|pricing|cost|fee|charge|how much|payment|pay|mpesa|m pesa|till|bank account|subscription|subscribe)\b/.test(q)){
   const matches=catalogue.map(row=>({row,score:score(message,row)})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,3);
   const subject=matches.length?" For the related service"+(matches.length>1?"s":"")+": "+matches.map(item=>item.row.name).join(", ")+".":"";
   return response("Barkalmo service prices and payment options are confirmed through the relevant service page and official checkout. The Help Assistant cannot see your account-specific quote, current amount or payment status. Please do not share an M-Pesa PIN, OTP, password or full payment credentials in chat."+subject,uniqueLinks([...matches.map(item=>({label:"Open "+item.row.name,href:routeOf(item.row)})),{label:"Customer Care",href:"/customer-care.html"}]));
  }
  if(/\b(login|log in|sign in|register|registration|create account|new account|forgot password|reset password|account access)\b/.test(q))
   return response("Use the central Barkalmo sign-in page to access your account or start registration. If you cannot sign in or need a password reset, use the account recovery options there. Never share your password or one-time code with anyone.",[{label:"Sign in / create account",href:"/login.html"},{label:"Account security",href:"/account-security.html"},{label:"Customer Care",href:"/customer-care.html"}]);
  if(/\b(customer care|support agent|human|person|complaint|talk to someone|contact|help desk)\b/.test(q))
   return response("I can guide you with public ecosystem information. For an account-specific issue, complaint or request that needs staff action, open Customer Care and submit the affected service and a short description. Do not include passwords, PINs or OTPs.",[{label:"Contact Customer Care",href:"/customer-care.html"}]);
  if(/\b(privacy|personal data|password|pin|otp|security|safe|confidential)\b/.test(q))
   return response("Keep passwords, M-Pesa PINs, OTPs, recovery codes and private employee or customer documents out of this chat. Use the secure account or service workflow for confidential information. For a suspected account issue, contact Customer Care.",[{label:"Account security",href:"/account-security.html"},{label:"Customer Care",href:"/customer-care.html"}]);
  if(/\b(what is barkalmo|about barkalmo|who are you|about the company)\b/.test(q))
   return response("Barkalmo is a digital learning and technology ecosystem bringing together practical training, cyber and ICT support, digital creation tools, commerce, career opportunities and professional services. The platform is organised into dedicated modules so customers can open the service relevant to their needs.",[{label:"About Barkalmo",href:"/about-us/"},{label:"Browse modules",href:"/portal.html"}]);
  const matches=catalogue.map(row=>({row,score:score(message,row)})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,4);
  const best=matches[0]?.score||0;
  const courseMatches=courseRows.map(row=>({row,score:score(message,{...row,id:"course",name:row.title,keywords:row.topics})})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,3);
  if(best===0&&courseMatches.length===0)
   return response("I couldn't find a confident match in the current Barkalmo service directory. Try the name of the service or describe what you want to accomplish—for example, join a course, create a website, open an eShop, analyse data, apply for a job or request cyber support. You can also ask Customer Care for an official clarification.",helpLinks());
  const lines=[],links=[];
  if(matches.length&&best>0){
   lines.push("**Here is the most relevant Barkalmo information:**");
   for(const {row} of matches){const item=serviceLine(row);lines.push(item.text);links.push(...item.links);}
  }
  if(courseMatches.length){
   lines.push("**Related learning options:**");
   for(const {row} of courseMatches){lines.push("• "+row.title+" ("+row.category+") — topics: "+(row.topics||[]).join(", ")+".");}
   links.push({label:"Open Barkalmo Academy",href:"/academy.html"});
  }
  lines.push("If you tell me your intended outcome, I can narrow this down to the right service and next step. Availability and permissions depend on the module's release status and your account.");
  return response(lines.join("\n\n"),links);
 };
}

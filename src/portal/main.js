import modules from "../../config/ecosystem-modules.json";
const grid=document.querySelector("#grid"),search=document.querySelector("#search"),group=document.querySelector("#group"),status=document.querySelector("#status"),count=document.querySelector("#count");
const moduleIcon=id=>({"hybrid-cyber":"💻","cybersecurity":"🛡️","academy":"🎓","lms-school":"🏫","data-analysis-classroom":"📚","code-studio":"⌘","barkalmo-ai":"✦","community-hub":"👥","careers":"💼","ordering":"🛒","investor-platform":"📈","website-builder":"🌐","ecommerce-builder":"🛍️","portfolio-builder":"🗂️","creative-studio":"🎨","business-eshops":"🏪","merchant-portal":"🧾","digital-marketing":"📣","data-analytics":"📊"})[id]||"◆";
const safe=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const groups=[...new Set(modules.modules.filter(m=>!m.private).map(m=>m.group))].sort();
for(const item of groups){const option=document.createElement("option");option.value=item;option.textContent=item;group.append(option);}
const enquiryHref=id=>"/customer-care.html?module="+encodeURIComponent(id);
function render(){
 const q=search.value.trim().toLowerCase(),g=group.value,s=status.value;
 const items=modules.modules.filter(m=>!m.private&&(g==="all"||m.group===g)&&(s==="all"||m.status===s)&&(!q||[m.name,m.description,m.group,...(m.keywords||[])].join(" ").toLowerCase().includes(q)));
 count.textContent=items.length+" MODULES";
 grid.innerHTML=items.map(m=>{
  const detail=m.publicPath||"/customer-care.html?module="+encodeURIComponent(m.id);
  const ready=m.status==="live";
  return `<article class="module">
   <div class="module-top"><span class="module-icon" aria-hidden="true">${moduleIcon(m.id)}</span><span class="group">${safe(m.group)}</span><span class="state state-${safe(m.status)}">${safe(modules.statusLabels[m.status]||m.status)}</span></div>
   <h3>${safe(m.name)}</h3><p>${safe(m.description)}</p>
   <div class="keywords">${(m.keywords||[]).slice(0,3).map(k=>`<span>${safe(k)}</span>`).join("")}</div>
   <div class="module-foot"><a href="${safe(detail)}">Service information ↗</a><a href="${safe(enquiryHref(m.id))}">${ready?"Get support / enquire":"Request this service"} ↗</a></div>
  </article>`;
 }).join("");
 if(!items.length)grid.innerHTML='<div class="empty">No matching modules. Try another search.</div>';
}
search.addEventListener("input",render);group.addEventListener("change",render);status.addEventListener("change",render);render();

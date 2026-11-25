import { DASHBOARD_ROLE_PRESETS, getDashboardSnapshot, getRoleNavigation, filterSurfaces, ECOSYSTEM_SURFACES } from "./dashboard-model.js";
const $=id=>document.getElementById(id);
const snapshot=getDashboardSnapshot();
$("total").textContent=snapshot.total;
$("foundation").textContent=snapshot.counts.foundation??0;
$("integration").textContent=snapshot.counts.integration??0;
$("planned").textContent=(snapshot.counts.planned??0)+(snapshot.counts["integration-pending"]??0);
const domains=[...new Set(ECOSYSTEM_SURFACES.map(x=>x.domain))].sort();
for(const domain of domains){const option=document.createElement("option");option.value=domain;option.textContent=domain;$("domain").append(option);}
const labels={foundation:"Foundation","integration":"Integration","integration-pending":"Integration pending",planned:"Planned"};
function renderRows(){const rows=filterSurfaces({query:$("search").value,domain:$("domain").value,status:$("status").value});$("surface-rows").innerHTML=rows.map(x=>`<tr><td><strong>${x.name}</strong><small>${x.domain}</small></td><td><span class="pill ${x.status}">${labels[x.status]}</span></td><td>${x.detail}</td></tr>`).join("")||'<tr><td colspan="3" class="empty">No matching ecosystem areas.</td></tr>';$("result-count").textContent=`Showing ${rows.length} of ${snapshot.total} mapped areas`;}
function renderCounts(){const order=["foundation","integration","integration-pending","planned"];const total=snapshot.total;$("counts").innerHTML=order.map(key=>{const n=snapshot.counts[key]??0;return `<div><div class="count-row"><span>${labels[key]}</span><b>${n}</b></div><div class="bar"><span style="width:${total?n/total*100:0}%"></span></div></div>`}).join("");}
function renderNavigation(){const groups=getRoleNavigation($("role-select").value);$("role-nav").innerHTML=groups.map(group=>`<section class="group"><h3>${group.label}</h3>${group.items.map(item=>`<a href="${item.href}" title="Preview navigation only">${item.label}</a>`).join("")}</section>`).join("")||'<div class="side-label">No preview permissions</div>';}
["search","domain","status"].forEach(id=>$(id).addEventListener(id==="search"?"input":"change",renderRows));
$("role-select").addEventListener("change",renderNavigation);
$("mobile-menu").addEventListener("click",()=>{const nav=$("role-nav");nav.style.display=nav.style.display==="block"?"none":"block";});
renderRows();renderCounts();renderNavigation();

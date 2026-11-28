// Connects the portal UI to the server (Supabase behind it). Loaded after the main script.
let TOK='',X={},xn=0,RN='',VA=null,ROV=false,ALLU=[];
// Everything shown in the portal is HTML-escaped on load so typed text can never run as code
const SK=new Set(['avatar','logo','file','marked','rs','ru']);
const esc=v=>typeof v=='string'?v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])):Array.isArray(v)?v.map(esc):v&&typeof v=='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,SK.has(k)?x:esc(x)])):v;
const idn=u=>{const k=Object.keys(X).find(n=>X[n]==u);if(k)return +k;X[++xn]=u;return xn};
async function api(m,p,b){if(ROV&&m!='GET')throw new Error('Read-only: you are viewing this portal as admin');const r=await fetch('/api'+p,{method:m,headers:{'Content-Type':'application/json',Authorization:'Bearer '+TOK},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch(e){}if(!r.ok||j.error)throw new Error(j.error||('Error '+r.status));return j}
const T=(t,b)=>api('POST','/t/'+t,b);
const aiMarkup=value=>{
 let s=String(value??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
 if(!s.includes('\n'))s=s.replace(/\\n/g,'\n').replace(/\\t/g,'\t');
 s=s.replace(/\\u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
 const safe=x=>x.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;').replace(/'/g,'&#39;');s=safe(s);
 const blocks=[];s=s.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g,(_,lang,v)=>{blocks.push('<pre class=\"school-ai-code\"><code>'+v.trim()+'</code></pre>');return 'SCHOOLCODE'+(blocks.length-1)+'END';});
 const fmt=x=>x.replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_]+)__/g,'<strong>$1</strong>');
 return s.split(/\n{2,}/).map(p=>{const m=/^SCHOOLCODE(\d+)END$/.exec(p.trim());if(m)return blocks[+m[1]];const a=p.split('\n');if(a.every(x=>/^\s*[-*•]\s+/.test(x)))return '<ul>'+a.map(x=>'<li>'+fmt(x.replace(/^\s*[-*•]\s+/,''))+'</li>').join('')+'</ul>';if(a.every(x=>/^\s*\d+[.)]\s+/.test(x)))return '<ol>'+a.map(x=>'<li>'+fmt(x.replace(/^\s*\d+[.)]\s+/,''))+'</li>').join('')+'</ol>';if(/^#{1,3}\s/.test(a[0])){const n=a[0].match(/^#+/)[0].length;return '<h'+(n+2)+'>'+fmt(a.shift().replace(/^#{1,3}\s*/,''))+'</h'+(n+2)+'><p>'+a.map(fmt).join('<br>')+'</p>';}return '<p>'+a.map(fmt).join('<br>')+'</p>';}).join('');
};
const go=async f=>{try{await f();await load();render()}catch(e){alert(e.message)}};
async function load(){const s=await api('GET','/state'+(VA?'?as='+VA:''));
 s.users.concat(s.pend).forEach(x=>x.id=idn(x.id));s.hw.forEach(h=>{h.id=idn(h.id);h.by=h.by&&idn(h.by)});s.les.forEach(l=>l.t=idn(l.t));s.req.forEach(x=>x.id=idn(x.id));s.users.forEach(u=>u.used=true);
 const mid=idn(s.me);RN=(s.users.find(u=>u.id==mid)||{}).name;s.users.forEach(u=>{u.rs=u.subjects;u.ru=u.unavail});s.meet.forEach(m=>{if(!/^https?:\/\//i.test(m.l||''))m.l='#'});Object.assign(DB,esc(s));DB.pay.forEach(p=>p.date=ts(p.at));DB.cm.forEach(c=>c.date=ts(c.at));DB.rem.forEach(x=>x.date=ts(x.at));if(!VA)ALLU=DB.users;me=DB.users.find(u=>u.id==mid);me.sa=me.role=='superadmin';if(me.sa){me.role='admin';me.title='Super Admin'}mountSchoolAI()}
const plan=async()=>{const r=await api('POST','/timetable/generate');if(r.unplaced.length)alert('Could not place: '+r.unplaced.join(', ')+'. Add teachers, subjects or free periods.')};
Object.assign(window,{
 login:async()=>{try{const r=await api('POST','/login',{username:$('#e').value.trim(),password:$('#pw').value});TOK=r.token;try{sessionStorage.setItem('tok',TOK)}catch(e){}
  await load();const back=/reference=/.test(location.search);await payBack();tab=back&&tabs().includes('Fees')?'Fees':tabs()[0];render()}catch(e){alert(e.message)}},
 register:async()=>{const g=i=>$('#'+i).value.trim();try{await api('POST','/register',{role:g('r1'),name:g('r2'),email:g('r3'),cls:g('r4'),str:g('r5'),child_reg:g('r6')});alert('Submitted. Wait for the approval email.');mode='login';auth()}catch(e){alert(e.message)}},
 approve:id=>go(async()=>{const r=await api('POST','/approve/'+X[id]),m=r.mail||{},v=[m.resend&&'Resend',m.gmail&&'Gmail'].filter(Boolean);alert(v.length?'Registration number emailed via '+v.join(' and ')+'.':'The email could not be sent ('+Object.values(m.err||{}).join(' | ')+'). Give the person this registration number yourself: '+r.reg)}),reject:id=>go(()=>api('POST','/reject/'+X[id])),
 setRole:(id,v)=>{const t=v.split(':');go(()=>api('POST','/role/'+X[id],{role:t[0],title:t[1].replace(' / Principal','')}))},
 cfg:b=>go(()=>api('POST','/config',b)),levy:()=>go(()=>T('levies',{reason:$('#lr').value,amount:+$('#la').value,term:DB.term})),
 upLogo:i=>{const f=i.files[0];if(!f)return;const r=new FileReader();r.onload=()=>go(()=>api('POST','/logo',{image:r.result}));r.readAsDataURL(f)},
 addSal:()=>go(()=>T('salaries',{teacher_id:X[$('#st').value],month:$('#sm').value,amount:+$('#sa').value,note:$('#sn').value})),
 postHw:()=>go(()=>T('homework',{teacher_id:X[me.id],cls:$('#hc').value,str:$('#hs').value,subject:$('#hj').value,title:$('#ht').value,due:$('#hd').value||null})),
 submit:id=>go(()=>T('submissions',{homework_id:X[id],reg_no:me.reg,answer:$('#a'+id).value})),
 mark:(id,r,v)=>go(()=>T('submissions',{homework_id:X[id],reg_no:r,score:+v})),
 setMark:(r,v)=>{if(!window.mj)return alert('Enter subject first');go(()=>T('marks',{reg_no:r,subject:window.mj,term:DB.term,score:+v}))},
 addRem:(r,v)=>v&&go(()=>T('remarks',{reg_no:r,by_name:me.name,body:v})),
 addCm:()=>{const k=kid()||me;go(()=>T('comments',{cls:k.cls,str:k.str,parent_name:me.name,parent_reg:me.reg,topic:$('#ct').value,body:$('#cx').value}))},
 addLes:()=>go(()=>T('lessons',{teacher_id:X[$('#lt').value],cls:$('#lc').value,str:$('#ls').value,subject:$('#lj').value,slot:$('#ld').value})),
 addMeet:()=>go(()=>T('meetings',{title:$('#mt').value,starts_at:$('#ma').value||null,link:$('#ml').value})),
 addCal:()=>go(()=>T('calendar_events',{date:$('#cd').value,title:$('#cn').value,type:$('#cy').value,cls:$('#cc').value})),
 addTT:(kind,cls,str)=>go(()=>T('timetable',{kind,cls,str,when:$('#tw').value,time:$('#ti').value,subject:$('#tj').value,teacher:$('#tr').value})),
 pay:async()=>{const a=+$('#pa').value;if(!(a>0))return;try{location.href=(await api('POST','/pay/init',{amount:a})).authorization_url}catch(e){alert(e.message)}},
 tsub:(id,sb,un)=>{const t=DB.users.find(u=>u.id==id);go(async()=>{await api('POST','/teacher/'+X[id],{subjects:sb??t.rs,unavail:un??t.ru});await plan()})},
 addReq:()=>go(async()=>{await T('requirements',{cls:$('#qc').value,str:$('#qs').value,subject:$('#qj').value.trim(),periods:+$('#qp').value});await plan()}),
 delReq:id=>go(async()=>{await api('DELETE','/t/requirements/'+X[id]);await plan()}),
 regen:()=>go(plan),
 remed:()=>go(async()=>{const r=await api('POST','/timetable/remedial',{cls:$('#xc').value,str:$('#xs').value,subject:$('#xj').value.trim(),day:$('#xd').value,period:+$('#xp').value});alert('Remedial booked with '+r.teacher)}),
 saveAtt:k=>go(()=>api('POST','/attendance',{kind:k,date:window.ad||today(),rows:[...document.querySelectorAll(k=='student'?'.sa':'.ta')].map(e=>({ref:e.dataset.r,status:e.value}))}))
});
V.Scheduler=()=>{const th=DB.users.filter(u=>u.role=='teacher');return `<div class=card><h3>Teachers: subjects and unavailable periods</h3><p class=mu>Subjects separated by commas. Unavailable periods like Mon-1,Fri-8 (day-period 1 to 8). Any change re-plans the timetable automatically; remedials are kept.</p>${sheet(['Teacher','Subjects','Unavailable'],th.map(t=>[t.name,`<input value="${t.subjects||''}" onchange="tsub(${t.id},this.value,null)">`,`<input value="${t.unavail||''}" onchange="tsub(${t.id},null,this.value)">`]))}</div>
<div class=card><h3>Lessons needed per week</h3><div class=row><select id=qc>${opt(CL)}</select><select id=qs>${opt(ST)}</select><input id=qj placeholder=Subject><input id=qp type=number placeholder="Periods/week" style="width:130px"><button class=p onclick=addReq()>Add</button></div>${sheet(['Class','Stream','Subject','Periods',''],DB.req.map(x=>[x.cls,x.str,x.subject,x.periods,`<button onclick=delReq(${x.id})>Remove</button>`]))}<div class=row><button class=p onclick=regen()>Re-plan timetable now</button></div></div>
<div class=card><h3>Remedial lesson</h3><div class=row><select id=xc>${opt(CL)}</select><select id=xs>${opt(ST)}</select><input id=xj placeholder=Subject><select id=xd>${opt(['Monday','Tuesday','Wednesday','Thursday','Friday'])}</select><input id=xp type=number min=1 max=8 placeholder=Period style="width:90px"><button class=p onclick=remed()>Book (picks a free teacher)</button></div></div>`};
V.Attendance=()=>{const fam=['student','parent'].includes(me.role),A=DB.att||[],ct=me.title=='Class Teacher'||me.role=='admin',dp=/^(Deputy )?Headteacher$/.test(me.title||'')||me.role=='admin',c=window.ac||CL[0],s=window.as_||ST[0],d=window.ad||today();
 const st=(k,r)=>{const a=A.find(x=>x.kind==k&&x.ref==r&&x.date==d);return a?a.status:'Present'},S=['Present','Absent','Late','Excused'];
 const pc=k=>{const l=A.filter(a=>a.kind==k);return l.length?Math.round(100*l.filter(a=>a.status!='Absent').length/l.length)+'%':'-'};
 const dt=`<input type=date value=${d} onchange="ad=this.value;render()">`;
 return `${ct?`<div class=card><h3>Student register</h3><div class=row><select onchange="ac=this.value;render()">${opt(CL,c)}</select><select onchange="as_=this.value;render()">${opt(ST,s)}</select>${dt}</div>${sheet(['Reg','Student','Status'],students(c,s).map(u=>[u.reg,u.name,`<select class=sa data-r="${u.reg}">${opt(S,st('student',u.reg))}</select>`]))}<button class=p onclick="saveAtt('student')">Save register</button></div>`:''}
${dp?`<div class=card><h3>Teacher register</h3><div class=row>${dt}</div>${sheet(['Reg','Teacher','Status'],DB.users.filter(u=>u.role=='teacher').map(u=>[u.reg,u.name,`<select class=ta data-r="${u.reg}">${opt(S,st('teacher',u.reg))}</select>`]))}<button class=p onclick="saveAtt('teacher')">Save register</button></div>`:''}
<div class=card><h3>Attendance record</h3><div class=k><div>Students present<b>${pc('student')}</b></div>${fam||!A.some(a=>a.kind=='teacher')?'':`<div>Teachers present<b>${pc('teacher')}</b></div>`}</div>${sheet(['Date','Type','Name','Class','Status','Marked by','Time'],[...A].sort((a,b)=>a.date<b.date?1:-1).map(a=>{const u=byReg(a.ref);return [a.date,a.kind,u?L('u',u.id,u.name):a.ref,u&&u.cls?u.cls+' '+u.str:'Staff',`<span class="${a.status=='Absent'?'bad':'ok'}">${a.status}</span>`,a.by||'',ts(a.at)]}))}</div>`};
setInterval(async()=>{if(me&&['Calendar','Timetable','Attendance'].includes(tab)&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){try{await load();render()}catch(e){}}},30000);
// Profile picture: resized to a 256px square in the browser before upload
window.upAvatar=i=>{const f=i.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=c.height=256;const m=Math.min(im.width,im.height);c.getContext('2d').drawImage(im,(im.width-m)/2,(im.height-m)/2,m,m,0,0,256,256);go(()=>api('POST','/me/avatar',{avatar:c.toDataURL('image/jpeg',.85)}))};im.src=r.result};r.readAsDataURL(f)};
window.rmAvatar=()=>go(()=>api('POST','/me/avatar',{avatar:''}));
V.Settings=()=>`<div class=card><h3>My profile</h3><div class=row style="align-items:center">${me.avatar?`<img src="${me.avatar}" width=96 height=96 style="border-radius:50%;object-fit:cover">`:'<div class=logo>👤</div>'}<div><b>${me.name}</b><div class=mu>${me.title||me.role}${me.reg?' · '+me.reg:''}</div></div></div><div class=row><input type=file accept="image/*" onchange=upAvatar(this)>${me.avatar?'<button onclick=rmAvatar()>Remove photo</button>':''}</div><p class=mu>Your photo is cropped to a square and resized to 256 px.</p></div><div class=card><h3>Change password</h3><p class=mu>Your login username is your registration number. Until you change it, your password is the same number.</p><div class=row><input id=cpw type=password placeholder="Current password"><input id=npw type=password placeholder="New password (8+ characters)"><button class=p onclick=chPw()>Change password</button></div></div>`;
/* ---- v4: downloads/printing, assignment uploads, online pen marking ---- */
document.head.insertAdjacentHTML('beforeend','<style>#md .card.big{max-width:960px}.pr{display:none}@media print{.pr{display:block}#cb,#cp2{display:none!important}}body.pp *{visibility:hidden}body.pp .pt,body.pp .pt *{visibility:visible}body.pp .pt{position:absolute;left:0;top:0;width:100%}</style>');
const csv=tb=>{const q=v=>{v=String(v);if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
 const t='\ufeff'+[...tb.rows].map(r=>[...r.cells].map(c=>{const i=c.querySelector('input,select');return q(i?i.value:c.textContent.trim())}).join(',')).join('\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download=(tab||'report').replace(/\W+/g,'-')+'-'+today()+'.csv';a.click()};
const prt=w=>{w.classList.add('pt');document.body.classList.add('pp');window.print();document.body.classList.remove('pp');w.classList.remove('pt')};
const _render=render;window.render=()=>{_render();hooks();try{if(me&&tab)sessionStorage.setItem('tabv',tab)}catch(e){}document.querySelectorAll('#v .w').forEach(w=>{const tb=w.querySelector('table');if(!tb)return;const d=document.createElement('div');d.className='row noprint';d.innerHTML='<button>Download CSV</button><button>Print / PDF</button>';d.children[0].onclick=()=>csv(tb);d.children[1].onclick=()=>prt(w);w.before(d)})};
const furl=async p=>(await api('GET','/file-url?p='+encodeURIComponent(p))).url;
window.openFile=async p=>{try{window.open(await furl(p),'_blank','noopener')}catch(e){alert(e.message)}};
const rd=f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)});
async function prep(f){if(!/^image\//.test(f.type))return{data:await rd(f),name:f.name};
 const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('Unsupported image. Use JPG or PNG.'));i.src=URL.createObjectURL(f)});
 const k=Math.min(1,1600/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=im.width*k;c.height=im.height*k;c.getContext('2d').drawImage(im,0,0,c.width,c.height);
 return{data:c.toDataURL('image/jpeg',.82),name:'upload.jpg'}}
const upl=async(kind,hid,reg,f)=>{const p=await prep(f);await api('POST','/upload',{kind,homework_id:hid,reg_no:reg,name:p.name,data:p.data})};
Object.assign(window,{
 postHw:()=>go(async()=>{const f=$('#hf').files[0],ti=$('#ht').value.trim();if(!ti&&!f)throw new Error('Type the assignment or attach a file');
  const[h]=await T('homework',{teacher_id:X[me.id],cls:$('#hc').value,str:$('#hs').value,subject:$('#hj').value,title:ti,due:$('#hd').value||null});if(f)await upl('hw',h.id,null,f)}),
 submit:id=>go(async()=>{const a=$('#a'+id).value.trim(),f=$('#f'+id).files[0];if(!a&&!f)throw new Error('Type an answer or attach a file');
  await T('submissions',{homework_id:X[id],reg_no:me.reg,answer:a});if(f)await upl('sub',X[id],me.reg,f)}),
 upMarked:(id,r,i)=>i.files[0]&&go(()=>upl('marked',X[id],r,i.files[0])),
 fbk:(id,r,v)=>go(()=>T('submissions',{homework_id:X[id],reg_no:r,feedback:v})),
 addRem:(r,v)=>v&&go(()=>T('remarks',{reg_no:r,by_name:RN,body:v})),
 addCm:()=>{const k=kid()||me;go(()=>T('comments',{cls:k.cls,str:k.str,parent_name:RN,parent_reg:me.reg,topic:$('#ct').value,body:$('#cx').value}))}
});
V.Homework=()=>{const t=me.role=='teacher',k=t?null:kid(),list=DB.hw.filter(h=>(t?h.by==me.id:h.cls==k?.cls&&h.str==k?.str)&&h.date.startsWith(yr));
 const fb=(f,l)=>f?`<button onclick="openFile('${f}')">${l}</button>`:'';
 const teach=(h)=>Object.entries(h.subs).map(([r,x])=>`<div class=card><b>${byReg(r)?.name||r}</b> <span class=mu>submitted ${ts(x.at)}${x.mat?' · marked '+ts(x.mat):''}</span>${x.text?`<div>${x.text}</div>`:''}<div class=row>${fb(x.file,'View upload')}${fb(x.marked,'View marked copy')}</div><div class=row><button class=p onclick="openMark(${h.id},'${r}')">Mark online (pen)</button><label class=mu>or upload marked copy <input type=file accept="image/*,.pdf,.doc,.docx" onchange="upMarked(${h.id},'${r}',this)"></label></div><div class=row><input type=number placeholder="Score %" value="${x.score??''}" style="width:90px" onchange="mark(${h.id},'${r}',this.value)"><input placeholder="Feedback" value="${x.fb||''}" style="flex:1" onchange="fbk(${h.id},'${r}',this.value)"></div></div>`).join('')||'<div class=mu>No submissions yet</div>';
 const fam=(h,s)=>s?`<div class=mu>Submitted ${ts(s.at)}</div>${s.text?`<div>Submitted: ${s.text}</div>`:''}<div class=row>${fb(s.file,'My upload')}${fb(s.marked,'Marked copy')}</div>${s.score!=null?`<div class=ok>Marked: ${s.score}% <span class=mu>${ts(s.mat)}</span></div>`:'<div class=mu>Awaiting marking</div>'}${s.fb?`<div class=mu>${s.fb}</div>`:''}`:me.role=='student'?`<div class=row><input id=a${h.id} placeholder="Type your answer (optional)" style="flex:1"><input id=f${h.id} type=file accept="image/*,.pdf,.doc,.docx,.txt"><button class=p onclick=submit(${h.id})>Submit</button></div>`:'<div class=bad>Not submitted</div>';
 return `${t?`<div class=card><h3>Post homework</h3><div class=row><select id=hc>${opt(CL)}</select><select id=hs>${opt(ST)}</select><input id=hj placeholder=Subject><input id=ht placeholder="Type the assignment (optional if you attach a file)" style="flex:1"><input id=hd type=date></div><div class=row><input id=hf type=file accept="image/*,.pdf,.doc,.docx,.txt"><button class=p onclick=postHw()>Post</button></div></div>`:''}
<div class=card><div class=row><b style="flex:1">Homework archive</b><select onchange="yr=this.value;render()">${opt([Y,Y-1],yr)}</select></div><p class=mu>Jan 01 – Dec 31 ${yr}</p>${list.map(h=>`<div class=card><b>${h.subject}</b> · ${h.title||''} ${fb(h.file,'Open assignment file')}<div class=mu>${h.cls} ${h.str} · posted ${ts(h.at)} · due ${h.due||'-'}</div>${t?teach(h):fam(h,k&&h.subs[k.reg])}</div>`).join('')||'<p class=mu>No homework.</p>'}</div>`};
const un=t=>{const d=document.createElement('textarea');d.innerHTML=t||'';return d.value};
const wrap=(g,t,w)=>{const o=[];t.split('\n').forEach(p=>{let l='';p.split(' ').forEach(x=>{const n=l?l+' '+x:x;if(g.measureText(n).width>w&&l){o.push(l);l=x}else l=n});o.push(l)});return o};
window.openMark=async(hid,reg)=>{const h=DB.hw.find(x=>x.id==hid),s=h.subs[reg];let im=null;
 if(s.file&&/\.pdf$/i.test(s.file)){try{im=await pdfCanvas(await furl(s.file))}catch(e){return alert('Could not open the PDF')}}else if(s.file){if(!/\.(jpe?g|png|webp)$/i.test(s.file))return alert('Word files cannot be marked with the pen here. Open the file, mark it, then use "upload marked copy".');
  try{im=await new Promise(async(ok,no)=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>ok(i);i.onerror=no;i.src=await furl(s.file)})}catch(e){return alert('Could not load the image')}}
 const cv=document.createElement('canvas'),g=cv.getContext('2d'),W=im?Math.min(im.width,1200):800;let L=[];
 if(!im){g.font='20px sans-serif';L=wrap(g,un(s.text),W-60)}
 const Ht=im?Math.round(im.height*W/im.width):Math.max(500,L.length*28+100);cv.width=W;cv.height=Ht;
 g.fillStyle='#fff';g.fillRect(0,0,W,Ht);
 if(im)g.drawImage(im,0,0,W,Ht);else{g.fillStyle='#111';g.font='20px sans-serif';g.fillText(un(h.subject)+' - '+un(byReg(reg)?.name||reg),30,36);L.forEach((l,i)=>g.fillText(l,30,80+i*28))}
 const base=document.createElement('canvas');base.width=W;base.height=Ht;base.getContext('2d').drawImage(cv,0,0);
 let st=[],tl='pen',cur=null;
 const draw=q=>{if(q.t=='stamp'){g.font='bold 40px sans-serif';g.fillStyle=q.c;g.fillText(q.ch,q.x-14,q.y+14);return}
  g.lineCap=g.lineJoin='round';g.strokeStyle=q.t=='marker'?'rgba(255,225,0,.4)':'#d11';g.lineWidth=q.t=='marker'?20:3;g.beginPath();q.p.forEach((a,i)=>i?g.lineTo(a[0],a[1]):g.moveTo(a[0],a[1]));if(q.p.length==1)g.lineTo(q.p[0][0]+.1,q.p[0][1]);g.stroke()};
 const redraw=()=>{g.drawImage(base,0,0);st.forEach(draw)},pt=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*Ht/r.height]};
 cv.onpointerdown=e=>{const p=pt(e);if(tl=='tick'||tl=='cross'){st.push({t:'stamp',ch:tl=='tick'?'✓':'✗',c:tl=='tick'?'#080':'#d11',x:p[0],y:p[1]});redraw();return}cv.setPointerCapture(e.pointerId);cur={t:tl,p:[p]};st.push(cur);redraw()};
 cv.onpointermove=e=>{if(cur){cur.p.push(pt(e));redraw()}};cv.onpointerup=()=>cur=null;
 window._mk={tool:t=>tl=t,undo:()=>{st.pop();redraw()},clear:()=>{st=[];redraw()},save:async()=>{try{const data=cv.toDataURL('image/jpeg',.85),hv=X[hid];
  await api('POST','/upload',{kind:'marked',homework_id:hv,reg_no:reg,name:'marked.jpg',data});const sc=$('#ms').value;
  await T('submissions',{homework_id:hv,reg_no:reg,feedback:$('#mf').value,...(sc!==''?{score:+sc}:{})});$('#md').style.display='none';await load();render()}
  catch(e){alert(e.name=='SecurityError'?'The browser blocked saving this image. Download the work and use "upload marked copy".':e.message)}}};
 $('#md').innerHTML=`<div class="card big"><div class=row><b style="flex:1">Marking: ${byReg(reg)?.name||reg} · ${h.subject}</b><button onclick="$('#md').style.display='none'">Close</button></div><div class=row><button onclick="_mk.tool('pen')">✏️ Pen</button><button onclick="_mk.tool('marker')">🖍 Marker</button><button onclick="_mk.tool('tick')">✓ Tick</button><button onclick="_mk.tool('cross')">✗ Cross</button><button onclick="_mk.undo()">Undo</button><button onclick="_mk.clear()">Clear</button></div><div id=cvw style="max-height:60vh;overflow:auto"></div><div class=row><input id=ms type=number placeholder="Score %" value="${s.score??''}" style="width:100px"><input id=mf placeholder="Feedback" value="${s.fb||''}" style="flex:1"><button class=p onclick="_mk.save()">Save marked work</button></div></div>`;
 $('#md').style.display='flex';$('#cvw').appendChild(cv);cv.style.cssText='width:100%;touch-action:none;cursor:crosshair;border:1px solid var(--bd)'};
/* ---- v5: timestamps, pen on PDFs, calculator, forums, racing game, view-as ---- */
const ago=t=>{let s=Math.max(0,Math.floor((Date.now()-new Date(t))/1000));if(s<60)return s+'s ago';const m=Math.floor(s/60);if(m<60)return m+'m '+s%60+'s ago';const h=Math.floor(m/60);if(h<24)return h+'h '+m%60+'m ago';return Math.floor(h/24)+'d '+h%24+'h ago'};
const fmt=t=>new Date(t).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})+' · '+ago(t);
const ts=t=>t?`<span class=ts data-t="${t}">${fmt(t)}</span>`:'';
setInterval(()=>document.querySelectorAll('.ts').forEach(e=>e.textContent=fmt(e.dataset.t)),1000);
const lib=src=>new Promise((ok,no)=>{if(window.pdfjsLib)return ok();const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.appendChild(s)});
async function pdfCanvas(url){await lib('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
 const pdf=await pdfjsLib.getDocument(url).promise,n=Math.min(pdf.numPages,6),pg=[];let H=0,W=0;
 for(let i=1;i<=n;i++){const p=await pdf.getPage(i),v=p.getViewport({scale:1000/p.getViewport({scale:1}).width}),c=document.createElement('canvas');c.width=v.width;c.height=v.height;await p.render({canvasContext:c.getContext('2d'),viewport:v}).promise;pg.push(c);H+=c.height+8;W=Math.max(W,c.width)}
 const o=document.createElement('canvas');o.width=W;o.height=H;const g=o.getContext('2d');g.fillStyle='#ccc';g.fillRect(0,0,W,H);let y=0;pg.forEach(c=>{g.drawImage(c,0,y);y+=c.height+8});return o}
window.chPw=()=>go(async()=>{await api('POST','/change-password',{current:$('#cpw').value,password:$('#npw').value});alert('Password changed')});
function extraTabs(){const r=me.role,x=[];if(['student','teacher','board','principal','admin'].includes(r))x.push('Forum');if(['student','teacher','principal','admin'].includes(r))x.push('Exams');if(['student','teacher','principal','admin'].includes(r))x.push('Game');if(me.title=='Class Teacher'||r=='admin'||r=='principal'||/^(Deputy )?Headteacher$/.test(me.title||''))x.push('Analysis');if(r=='admin'||r=='principal')x.push('Activity');if(r=='admin'&&!VA)x.push('Portals');return x}
const calc=e=>{let i=0;const ws=()=>{while(e[i]==' ')i++},
 pri=()=>{ws();let v;if(e[i]=='('){i++;v=add();ws();if(e[i]!=')')throw 0;i++}else if(e[i]=='√'){i++;v=Math.sqrt(pri())}else if(e[i]=='−'||e[i]=='-'){i++;return -pri()}else{const m=/^\d*\.?\d+/.exec(e.slice(i));if(!m)throw 0;i+=m[0].length;v=+m[0]}
  ws();while(e[i]=='%'){i++;v/=100;ws()}return v},
 pw=()=>{let v=pri();ws();if(e[i]=='^'){i++;v=Math.pow(v,pw())}return v},
 mul=()=>{let v=pw();for(ws();e[i]=='×'||e[i]=='÷';ws()){const o=e[i++],r=pw();v=o=='×'?v*r:v/r}return v},
 add=()=>{let v=mul();for(ws();e[i]=='+'||e[i]=='−'||e[i]=='-';ws()){const o=e[i++],r=mul();v=o=='+'?v+r:v-r}return v};
 const v=add();ws();if(i<e.length)throw 0;return v};
/* calculator bar */
(()=>{const b=document.createElement('div');b.innerHTML=`<button id=cb style="position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:8;border-radius:50%;width:48px;height:48px;display:none">🧮</button><div id=cp2 class="card noprint" style="display:none;position:fixed;left:12px;bottom:calc(70px + env(safe-area-inset-bottom,0px));z-index:8;width:250px"><input id=cd2 style="width:100%;text-align:right;font-size:20px" readonly placeholder=0><div id=ck style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px"></div></div>`;document.body.appendChild(b);
 let ans='0';const d=$('#cd2');
 const press=k=>{if(k=='C')d.value='';else if(k=='⌫')d.value=d.value.slice(0,-1);else if(k=='Ans')d.value+=ans;else if(k=='=')try{const v=calc(d.value);if(!isFinite(v))throw 0;ans=String(+v.toPrecision(12));d.value=ans}catch(x){d.value='Error'}else d.value=(d.value=='Error'?'':d.value)+k};
 ['C','(',')','⌫','7','8','9','÷','4','5','6','×','1','2','3','−','0','.','%','+','√(','^','Ans','='].forEach(k=>{const e=document.createElement('button');e.textContent=k;e.onclick=()=>press(k);if(k=='=')e.className='p';$('#ck').appendChild(e)});
 $('#cb').onclick=()=>{const p=$('#cp2');p.style.display=p.style.display=='none'?'block':'none'}})();
/* view as (admin) */
V.Portals=()=>{const f=window.pf||'All',u=(ALLU||[]).filter(x=>x.role!='superadmin'&&(f=='All'||x.role==f));return `<div class=card><h3>Open any user's portal</h3><div class=row><select onchange="pf=this.value;render()">${opt(['All','student','parent','teacher','principal','board','admin'],f)}</select><select id=pu>${u.map(x=>`<option value=${x.id}>${x.name} · ${x.title||x.role} ${x.cls||''} ${x.str||''}</option>`).join('')}</select><button class=p onclick="viewAs($('#pu').value)">Open portal</button></div><p class=mu>Shows exactly what that person sees, read-only. Use Exit view to come back.</p></div>`};
window.viewAs=async id=>{VA=X[id];ROV=true;try{await load();tab=tabs()[0];render()}catch(e){VA=null;ROV=false;alert(e.message)}};
window.exitView=async()=>{VA=null;ROV=false;await load();tab='Portals';render()};
V.Activity=()=>`<div class=card><h3>Activity log (latest 300)</h3>${sheet(['Time','Who','Role','Action','Detail'],(DB.log||[]).map(a=>[ts(a.at),a.name,a.role,a.action,a.detail]))}</div>`;
/* forums */
let FG=[],fk=null;
V.Forum=()=>`<div class=card><div class=row><select id=fs onchange="fk=this.value;forumLoad()"></select></div><div id=fb class=mu>Loading…</div><div class=row><textarea id=ft rows=2 placeholder="Write to this group" style="flex:1"></textarea><button class=p onclick=forumPost()>Post</button></div></div>`;
async function forumLoad(){try{if(!FG.length)FG=await api('GET','/forum/groups');const fs=$('#fs');if(!fs)return;if(!fk||!FG.some(g=>g.key==fk))fk=FG[0]?.key;
 fs.innerHTML=FG.map(g=>`<option value="${esc(g.key)}" ${g.key==fk?'selected':''}>${esc(g.label)}</option>`).join('');if(!fk){$('#fb').textContent='No forum groups for you yet.';return}
 const p=await api('GET','/forum/'+encodeURIComponent(fk)+'/posts'),top=p.filter(x=>!x.parent),del=x=>x.mine||me.role=='admin'?` <button onclick="forumDel('${x.id}')">Delete</button>`:'';
 $('#fb').innerHTML=top.map(x=>`<div class=card><b>${esc(x.name)}</b> <span class=mu>${esc(x.role)} · ${ts(x.at)}</span>${del(x)}<div>${esc(x.body)}</div>${p.filter(r=>r.parent==x.id).reverse().map(r=>`<div style="margin-left:16px;border-left:2px solid var(--bd);padding-left:8px"><b>${esc(r.name)}</b> <span class=mu>${ts(r.at)}</span>${del(r)}<div>${esc(r.body)}</div></div>`).join('')}<div class=row><input id="rp${x.id}" placeholder=Reply style="flex:1"><button onclick="forumPost('${x.id}')">Reply</button></div></div>`).join('')||'<p class=mu>No posts yet. Start the discussion.</p>'}catch(e){}}
window.forumPost=async pid=>{try{const el=pid?$('#rp'+pid):$('#ft');await api('POST','/forum/'+encodeURIComponent(fk)+'/posts',{body:el.value,parent:pid||null});el.value='';forumLoad()}catch(e){alert(e.message)}};
window.forumDel=async id=>{try{await api('DELETE','/forum/post/'+id);forumLoad()}catch(e){alert(e.message)}};
setInterval(()=>{if(me&&tab=='Forum'&&!/TEXTAREA|INPUT/.test(document.activeElement.tagName))forumLoad()},8000);
/* racing game */
let GS={phase:'menu',open:false,night:false,players:[],rank:[],ws:null,goal:3000},RAF=0;
V.Game=()=>me.role=='student'||me.role=='admin'&&0?'<div class=card><h3>🏎 Class Racing</h3><div id=gv>Checking access…</div></div>':`<div class=card><h3>Racing game access</h3><p class=mu>Students can play automatically from 7pm to 6am. In the daytime they can play only while a teacher has allowed their class.</p><div class=row><select id=gcl><option value="">All classes</option>${CL.map(c=>`<option>${c}</option>`).join('')}</select><select id=gst><option value="">All streams</option>${ST.map(c=>`<option>${c}</option>`).join('')}</select><select id=gmn>${[30,60,120].map(m=>`<option value=${m}>${m} min</option>`).join('')}</select><button class=p onclick=gPermit()>Allow</button></div></div><div class=card id=gv>Loading…</div>`;
async function gameLoad(){const el=$('#gv');if(!el)return;try{if(me.role=='student'){const s=await api('GET','/game/status');GS.open=s.open;GS.night=s.night;paintGame()}
 else{const d=await api('GET','/game/requests');el.innerHTML=`<h3>Requests from students</h3>${d.reqs.map(r=>`<div>${esc(r.name)} · ${esc(r.cls)} ${esc(r.str)} <span class=mu>${ts(r.at)}</span> <button onclick="gPermit('${esc(r.cls)}','${esc(r.str)}')">Allow 30 min</button></div>`).join('')||'<p class=mu>None.</p>'}<h3>Active permissions</h3>${d.permits.map(p=>`<div>${esc(p.cls||'All classes')} ${esc(p.str||'')} until ${ts(p.until)} <span class=mu>by ${esc(p.by_name)}</span></div>`).join('')||'<p class=mu>None. (Automatic from 7pm.)</p>'}`}}catch(e){}}
window.gPermit=(c,s)=>go(()=>api('POST','/game/permit',{cls:c??$('#gcl').value,str:s??$('#gst').value,minutes:c?30:+$('#gmn').value}));
window.gAsk=()=>api('POST','/game/request').then(()=>alert('Request sent to your teachers')).catch(e=>alert(e.message));
function paintGame(){const el=$('#gv');if(!el||tab!='Game'||me.role!='student')return;const me_=X[me.id];
 if(GS.phase=='menu')el.innerHTML=`<p>${GS.open?(GS.night?'🌙 Night mode: the game is open.':'✅ Your teacher has opened the game.'):'🔒 The game is closed. It opens at 7pm, or when your teacher allows it.'}</p>${GS.open?`<div class=row><button class=p onclick=gConn({t:'create'})>Create room</button><input id=gj placeholder="Room code" style="width:120px;text-transform:uppercase"><button onclick="gConn({t:'join',code:$('#gj').value})">Join</button></div><p class=mu>One player creates a room and shares the 4-letter code. Everyone else joins with it (up to 20).</p>`:'<button class=p onclick=gAsk()>Ask my teacher</button>'}`;
 else if(GS.phase=='lobby')el.innerHTML=`<h3>Room <span style="letter-spacing:4px">${GS.code}</span></h3><p class=mu>Share this code with classmates.</p>${GS.players.map(p=>`<div>${esc(p.name)}${p.id==GS.host?' (host)':''}</div>`).join('')}<div class=row>${GS.myid==GS.host?'<button class=p onclick=gSend({t:"start"})>Start race</button>':'<span class=mu>Waiting for the host to start…</span>'}<button onclick=gLeave()>Leave</button></div>`;
 else if(GS.phase=='race')el.innerHTML=`<canvas id=gc style="width:100%;max-width:360px;border-radius:8px;touch-action:none"></canvas><div class=row><button onclick=_gm(-1)>◀</button><button onclick=_gm(1)>▶</button><span class=mu>Arrow keys or A / D also work</span></div><div id=gl></div>`;
 else el.innerHTML=`<h3>🏁 Results</h3>${GS.rank.map((r,i)=>`<div>${i+1}. ${esc(r.name)} · ${(r.ms/1000).toFixed(2)} s</div>`).join('')||'<p class=mu>Nobody finished.</p>'}<div class=row>${GS.myid==GS.host?'<button class=p onclick=gSend({t:"again"})>Race again</button>':''}<button onclick=gLeave()>Leave</button></div>`}
const gSend=o=>GS.ws&&GS.ws.send(JSON.stringify(o));
window.gConn=async first=>{if(ROV)return alert('Read-only view');GS.myid=X[me.id];await gLeaveQuiet();
 const w=new WebSocket((location.protocol=='https:'?'wss':'ws')+'://'+location.host+'/ws?token='+encodeURIComponent(TOK));GS.ws=w;w.onopen=()=>w.send(JSON.stringify(first));w.onerror=()=>alert('Could not connect to the game server');
 w.onmessage=e=>{const m=JSON.parse(e.data);
  if(m.t=='err'){alert(m.msg);return}
  if(m.t=='room'){GS.code=m.code;GS.host=m.host;GS.players=m.players;GS.phase='lobby';stopRace();paintGame()}
  if(m.t=='start'){GS.phase='race';paintGame();raceStart(m.seed,m.t0,m.goal)}
  if(m.t=='snap'){GS.players=m.players;lead()}
  if(m.t=='end'){GS.phase='end';GS.rank=m.rank;stopRace();paintGame()}};
 w.onclose=()=>{if(GS.ws===w){GS.phase='menu';GS.ws=null;stopRace();paintGame()}}};
const gLeaveQuiet=async()=>{const w=GS.ws;GS.ws=null;if(w)w.close();GS.phase='menu';stopRace()};
window.gLeave=async()=>{await gLeaveQuiet();paintGame()};
function stopRace(){cancelAnimationFrame(RAF);RAF=0;onkeydown=null}
function lead(){const el=$('#gl');if(!el)return;const k=p=>p.fin?1e12-p.fin:p.d;el.innerHTML=[...GS.players].sort((a,b)=>k(b)-k(a)).map((p,i)=>`<div>${i+1}. ${esc(p.name)} ${p.fin?'🏁':''}<div style="height:6px;background:var(--bd);border-radius:3px"><div style="height:6px;width:${Math.min(100,p.d/GS.goal*100)}%;background:var(--pr);border-radius:3px"></div></div></div>`).join('')}
function raceStart(seed,t0,goal){GS.goal=goal;const cv=$('#gc'),g=cv.getContext('2d'),W=cv.width=360,H=cv.height=480,LX=[60,180,300];
 let a=seed;const rnd=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 const obs=[];for(let z=300;z<goal-100;z+=70+rnd()*90)obs.push({z,l:Math.floor(rnd()*3)});
 let d=0,v=0,x=180,lane=1,hit=0,done=false,last=performance.now(),sent=0;
 window._gm=k=>{if(!done)lane=Math.max(0,Math.min(2,lane+k))};
 onkeydown=e=>{if(e.key=='ArrowLeft'||e.key=='a')_gm(-1);if(e.key=='ArrowRight'||e.key=='d')_gm(1)};
 const loop=n=>{const dt=Math.min(.05,(n-last)/1000);last=n;const now=Date.now(),run=now>=t0&&!done;
  if(run){v=Math.min(70,v+(now<hit?0:25*dt));d+=v*dt;x+=(LX[lane]-x)*Math.min(1,dt*12);
   if(now>=hit&&obs.some(o=>Math.abs(o.z-d)<22&&Math.abs(LX[o.l]-x)<38)){v=15;hit=now+700}
   if(n-sent>100){sent=n;gSend({t:'p',d})}
   if(d>=goal){done=true;gSend({t:'p',d:goal});gSend({t:'fin'})}}
  g.fillStyle='#3a3f4b';g.fillRect(0,0,W,H);g.strokeStyle='#fff';g.lineWidth=3;g.setLineDash([24,24]);g.lineDashOffset=-(d*4)%48;
  [120,240].forEach(lx=>{g.beginPath();g.moveTo(lx,0);g.lineTo(lx,H);g.stroke()});g.setLineDash([]);
  const Y=z=>H-110-(z-d)*4;obs.forEach(o=>{const y=Y(o.z);if(y>-40&&y<H){g.fillStyle='#e8590c';g.fillRect(LX[o.l]-18,y-18,36,36)}});
  const yf=Y(goal);if(yf>-20&&yf<H){for(let i=0;i<18;i++){g.fillStyle=i%2?'#fff':'#000';g.fillRect(i*20,yf-10,20,10)}}
  if(now>=hit||Math.floor(now/80)%2){g.fillStyle='#1f4fd8';g.fillRect(x-20,H-110,40,64);g.fillStyle='#9cc3ff';g.fillRect(x-14,H-100,28,16)}
  g.fillStyle='#fff';g.font='bold 16px sans-serif';g.fillText(Math.round(v*3.6)+' km/h · '+Math.min(100,Math.round(d/goal*100))+'%',10,22);
  if(now<t0){g.font='bold 64px sans-serif';g.fillText(Math.ceil((t0-now)/1000),W/2-18,H/2)}if(done)g.fillText('🏁 Finished!',W/2-60,H/2);
  RAF=requestAnimationFrame(loop)};RAF=requestAnimationFrame(loop)}
function hooks(){const sb=document.querySelector('.scanbtn');if(sb){sb.disabled=DB.scan===false;sb.textContent=DB.scan===false?'📷 Scan is switched off':'📷 Scan a problem'}const c=$('#cb');if(c){c.style.display=me?'block':'none';if(!me)$('#cp2').style.display='none'}
 if(me&&VA&&$('#v'))$('#v').before(Object.assign(document.createElement('div'),{className:'card noprint',style:'background:var(--pr);color:#fff',innerHTML:`Viewing <b>${me.name}</b> (${me.title||me.role}) · read-only <button onclick=exitView()>Exit view</button>`}));
 if(me&&tab!='Game'&&GS.phase!='menu')gLeave();if(me&&tab=='Forum')forumLoad();if(me&&tab=='Game')gameLoad();if(me&&tab=='Exams'&&!EXM)examLoad()}
setInterval(()=>{if(me&&tab=='Game'&&me.role=='student'&&GS.phase=='menu')gameLoad()},20000);
/* ---- v6: analysis reports with charts (class teachers: their class; head/deputy/principal/admin: whole school or any class) ---- */
const avgOf=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,gr=s=>s>=80?'A':s>=70?'B':s>=60?'C':s>=50?'D':'E',GC={A:'#0b6b3a',B:'#3a9d5d',C:'#c9a400',D:'#e8830c',E:'#c0332b'},scc=v=>v>=70?'#12803c':v>=50?'#d99a00':'#c0332b',hi=v=>v>=90?'#12803c':v>=80?'#d99a00':'#c0332b';
const bars=(it,o={})=>{const W=560,lw=120,h=20,mx=o.max||100,H=it.length*(h+8)+8;return it.length?`<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:640px" role="img">${it.map(([l,v],i)=>{const y=8+i*(h+8),w=Math.max(2,(W-lw-70)*Math.min(v,mx)/mx);return `<text x="0" y="${y+14}" font-size="12" fill="currentColor">${l}</text><rect x="${lw}" y="${y}" width="${w}" height="${h}" rx="4" fill="${(o.c||scc)(v)}"/><text x="${lw+w+6}" y="${y+14}" font-size="12" fill="currentColor">${v.toFixed(1)}%</text>`}).join('')}</svg>`:'<p class=mu>No data yet.</p>'};
const stack=c=>{const t=Object.values(c).reduce((a,b)=>a+b,0)||1;let x=0;return `<svg viewBox="0 0 560 56" width="100%" style="max-width:640px" role="img">${Object.entries(c).map(([g,n])=>{const w=560*n/t,r=`<rect x="${x}" y="0" width="${w}" height="28" fill="${GC[g]}"/>${n?`<text x="${x+w/2}" y="19" font-size="13" text-anchor="middle" fill="#fff">${n}</text>`:''}<text x="${x+w/2}" y="46" font-size="12" text-anchor="middle" fill="currentColor">${g}</text>`;x+=w;return r}).join('')}</svg>`};
V.Analysis=()=>{const lead=me.role!='teacher'||/^(Deputy )?Headteacher$/.test(me.title||''),opts=lead?['Whole school',...CL]:[me.cls||CL[0]],c=opts.includes(window.anc)?window.anc:opts[0],t=+(window.ant||DB.term),school=c=='Whole school';
 const sts=DB.users.filter(u=>u.role=='student'&&(school||u.cls==c)),regs=new Set(sts.map(s=>s.reg)),M=DB.marks.filter(m=>m.term==t&&regs.has(m.reg)),grp=s=>(school?s.cls:s.str)||'',keys=[...new Set(sts.map(grp))].sort();
 const per=sts.map(s=>{const m=M.filter(x=>x.reg==s.reg).map(x=>+x.score);return{s,a:m.length?avgOf(m):null}}).filter(p=>p.a!=null).sort((x,y)=>y.a-x.a).map((p,i)=>({...p,i:i+1}));
 const subs=[...new Set(M.map(m=>m.subject))].sort(),sa=subs.map(j=>[j,avgOf(M.filter(m=>m.subject==j).map(m=>+m.score))]);
 const mean=avgOf(per.map(p=>p.a)),pass=per.length?100*per.filter(p=>p.a>=50).length/per.length:0,dist={A:0,B:0,C:0,D:0,E:0};per.forEach(p=>dist[gr(p.a)]++);
 const ga=keys.map(k=>[k,avgOf(per.filter(p=>grp(p.s)==k).map(p=>p.a))]).filter((x,i)=>per.some(p=>grp(p.s)==keys[i]));
 const att=DB.att.filter(a=>a.kind=='student'&&regs.has(a.ref)),ok=l=>100*l.filter(a=>a.status!='Absent').length/l.length,attAll=att.length?ok(att):null;
 const ar=keys.map(k=>[k,att.filter(a=>grp(byReg(a.ref)||{})==k)]).filter(x=>x[1].length).map(([k,l])=>[k,ok(l)]);
 const req=DB.fee+DB.levy.reduce((a,l)=>a+ +l.amt,0),pay=ss=>DB.pay.filter(x=>x.term==t&&ss.some(s=>s.reg==x.reg)).reduce((a,x)=>a+ +x.amt,0),feeAll=sts.length?100*pay(sts)/(req*sts.length):null;
 const fr=keys.map(k=>{const ss=sts.filter(s=>grp(s)==k);return[k,100*pay(ss)/(req*ss.length)]});
 const hr=keys.map(k=>{const hs=DB.hw.filter(h=>(school?h.cls:h.str)==k&&(school||h.cls==c)),n=hs.reduce((a,h)=>a+sts.filter(s=>s.cls==h.cls&&s.str==h.str).length,0);return n?[k,100*hs.reduce((a,h)=>a+Object.keys(h.subs).length,0)/n]:null}).filter(Boolean);
 const cell=(k,j)=>{const l=M.filter(m=>m.subject==j&&grp(byReg(m.reg)||{})==k);return l.length?`<span style="display:block;text-align:center;padding:2px 6px;border-radius:4px;background:${scc(avgOf(l.map(m=>+m.score)))};color:#fff">${avgOf(l.map(m=>+m.score)).toFixed(0)}</span>`:'-'};
 const ins=[];if(sa.length){const s2=[...sa].sort((a,b)=>b[1]-a[1]);ins.push(`Strongest subject: <b>${s2[0][0]}</b> (${s2[0][1].toFixed(1)}%). Weakest: <b>${s2[s2.length-1][0]}</b> (${s2[s2.length-1][1].toFixed(1)}%).`)}
 if(per.length)ins.push(`${per.filter(p=>p.a<50).length} of ${per.length} learners are below 50% and need support.`);if(attAll!=null&&attAll<90)ins.push(`Attendance is ${attAll.toFixed(0)}%, below the 90% target.`);if(feeAll!=null)ins.push(`Fees collected: ${feeAll.toFixed(0)}% of the term total.`);
 const pt=l=>sheet(['#','Learner','Class','Average','Grade'],l.map(p=>[p.i,p.s.name,p.s.cls+' '+p.s.str,p.a.toFixed(1)+'%',gr(p.a)]));
 return `<div class=card><div class=row><select onchange="anc=this.value;render()">${opt(opts,c)}</select><select onchange="ant=this.value;render()">${opt([1,2,3],t)}</select><button class="p noprint" onclick="window.print()">Print / save as PDF</button></div><h2>${school?'Whole-school':c} performance analysis · Term ${t} · ${Y}</h2><p class=mu>Generated ${ts(new Date().toISOString())}</p>
<div class=k><div>Learners<b>${sts.length}</b></div><div>Mean score<b>${mean.toFixed(1)}%</b></div><div>Pass rate (50%+)<b>${pass.toFixed(0)}%</b></div><div>Attendance<b>${attAll==null?'-':attAll.toFixed(0)+'%'}</b></div><div>Fees collected<b>${feeAll==null?'-':feeAll.toFixed(0)+'%'}</b></div></div></div>
<div class=card><h3>Key findings</h3>${ins.map(x=>`<p>• ${x}</p>`).join('')||'<p class=mu>No marks entered for this term yet.</p>'}</div>
<div class=card><h3>Average by subject</h3>${bars(sa)}</div>
<div class=card><h3>Grade distribution (A 80+, B 70+, C 60+, D 50+, E below 50)</h3>${stack(dist)}</div>
<div class=card><h3>${school?'Class':'Stream'} comparison</h3>${bars(ga)}<h3>Subject heat map</h3>${sheet(['',...subs],keys.map(k=>[`<b>${k}</b>`,...subs.map(j=>cell(k,j))]))}</div>
<div class=card><h3>Attendance rate</h3>${bars(ar,{c:hi})}<h3>Fee collection</h3>${bars(fr,{c:hi})}<h3>Homework submission rate</h3>${bars(hr,{c:hi})}</div>
<div class=card><h3>Top performers</h3>${pt(per.slice(0,school?10:5))}<h3>Learners needing support</h3>${pt(per.slice(-5).reverse())}</div>`};
/* ---- v7: camera scan in the calculator: photo of a question -> worked solution ---- */
(()=>{const b=document.createElement('div');b.className='noprint';b.innerHTML='<button class="p scanbtn" style="width:100%;margin-top:8px" onclick="this.nextElementSibling.click()">📷 Scan a problem</button><input type=file accept="image/*" capture="environment" style="display:none" onchange="scanPic(this)">';$('#cp2').appendChild(b)})();
const scanModal=h=>{$('#md').innerHTML=`<div class="card big"><div class=row><b style="flex:1">📷 Worked solution</b><button onclick="$('#md').style.display='none'">Close</button></div>${h}</div>`;$('#md').style.display='flex'};
window.scanPic=async i=>{const f=i.files[0];i.value='';if(!f)return;scanModal('<p>Reading your picture and working it out…</p>');
 try{const p=await prep(f),r=await api('POST','/scan',{image:p.data});showScan(r,p.data)}catch(e){scanModal(`<p class=bad>${esc(e.message)}</p>`)}};
function showScan(r,img){const a=String(r.answer||'').trim();scanModal(`${r.demo?'<p class=mu>Demo: this is a sample result. The real app reads your own photo.</p>':''}<div class=row style="align-items:center"><img src="${img}" style="max-height:140px;border-radius:8px"><div><b>Problem</b><div>${esc(r.problem||'Could not read a school question from this picture. Try again with a clearer, closer photo.')}</div></div></div>${(r.steps||[]).map((s,i)=>`<div class=card><b>Step ${i+1}: ${esc(s.title)}</b><div style="white-space:pre-wrap">${esc(s.work)}</div></div>`).join('')}${a?`<div class=card><b>Answer:</b> ${esc(a)}</div>`:''}${r.tip?`<p class=mu>💡 ${esc(r.tip)}</p>`:''}<p class=mu>Always check the working with your teacher.</p><div class="row noprint">${/^-?\d+(\.\d+)?$/.test(a)?`<button onclick="$('#cd2').value='${a}';$('#md').style.display='none'">Use answer in calculator</button>`:''}<button onclick="window.print()">Print</button></div>`)}
/* ---- v8: e-examinations ---- */
let EX=null,EXM=null,EXL=[];
V.Exams=()=>`${me.role!='student'?`<div class=card><div class=row><b style="flex:1">Camera scan for learners: ${DB.scan===false?'OFF':'ON'}</b><button onclick="scanSwitch()">${DB.scan===false?'Switch scan ON':'Switch scan OFF'}</button></div><p class=mu>Scan also switches off automatically for a class while its exam window is open.</p></div>`:''}<div id=ex><p class=mu>Loading…</p></div>`;
window.scanSwitch=()=>go(()=>api('POST','/scan-switch',{on:DB.scan===false}));
async function examLoad(){const el=$('#ex');if(!el||EX)return;try{
 if(me.role=='student'){EXL=await api('GET','/exam/available');const n=new Date();
  el.innerHTML=EXL.map(e=>{const st=e.start&&new Date(e.start),en=e.end&&new Date(e.end),inWin=st&&n>=st&&n<=en,a=e.attempt;
   return `<div class=card><b>${esc(e.subject)}</b> · ${esc(e.title)}<div class=mu>${e.start?`Opens ${ts(e.start)} · closes ${ts(e.end)}`:'No time set'} · ${e.minutes} min${e.proctored?' · proctored: share your whole screen and stay in full screen':''}</div>`+
   (a?`<div>Status: <b>${esc(a.status)}</b>${a.reason?' ('+esc(a.reason)+')':''}${a.score!=null?` · Score ${a.score}/${a.total}`:''}</div>${a.status=='active'&&inWin?`<button class=p onclick="examStart('${e.id}')">Resume exam</button>`:''}${e.released&&a.status!='active'?`<button onclick="examResult('${a.id}')">View marked paper</button>`:''}`
    :inWin?`<button class=p onclick="examStart('${e.id}')">Start exam</button>`:`<div class=mu>${st&&n<st?'Not open yet. It opens automatically at the set time.':'Closed'}</div>`)+`</div>`}).join('')||'<p class=mu>No exams for your class yet.</p>'}
 else{const l=await api('GET','/exam/slots');el.innerHTML=`<div class=card><h3>Exam timetable slots</h3><p class=mu>Slots come from the exam timetable set by the admin. Create the paper for each; it opens automatically at the timetabled time once published.</p>${sheet(['Class','Subject','When','Paper','Actions'],l.map(t=>[esc(t.cls)+' '+esc(t.str),esc(t.subject),esc(t.when)+' '+esc(t.time)+(t.ok?'':' ⚠ time not readable (use YYYY-MM-DD and 08:00-10:00)'),t.exam?(t.exam.published?'✅ published':'📝 draft'):'⚠ no paper yet',`<button onclick="examEdit('${t.id}')">${t.exam?'Edit paper':'Create paper'}</button>${t.exam?` <button onclick="examPub('${t.exam.id}',${!t.exam.published})">${t.exam.published?'Unpublish':'Publish'}</button> <button onclick="examAtts('${t.exam.id}')">Attempts</button>`:''}`]))}</div>`}}catch(e){el.innerHTML=`<p class=bad>${esc(e.message)}</p>`}}
window.examPub=(id,on)=>api('POST','/exam/'+id+'/publish',{on}).then(()=>examLoad()).catch(e=>alert(e.message));
window.examEdit=async tt=>{try{const l=await api('GET','/exam/slots'),t=l.find(x=>x.id==tt);let e={questions:[]};if(t.exam)e=await api('GET','/exam/'+t.exam.id);
 EX={tt_id:tt,slot:t,title:e.title||t.subject+' exam',minutes:e.minutes||'',calc:!!e.calc,proctored:e.proctored!==false,strikes:e.strikes??0,penalty:e.penalty??50,questions:(e.questions||[]).map(q=>({type:q.type,body:q.body,options:q.options||['','','',''],ci:Math.max(0,(q.options||[]).indexOf(q.answer)),answer:q.answer,marks:q.marks}))};examEditor()}catch(e){alert(e.message)}};
function examEditor(){const e=EX;$('#ex').innerHTML=`<div class=card><h3>${esc(e.slot.subject)} · ${esc(e.slot.cls)} ${esc(e.slot.str)} · ${esc(e.slot.when)} ${esc(e.slot.time)}</h3>
<div class=row><input value="${esc(e.title)}" oninput="EX.title=this.value" placeholder=Title style="flex:1"><input type=number value="${e.minutes}" oninput="EX.minutes=this.value" placeholder="Minutes (default: slot length)" style="width:210px"></div>
<div class=row><label><input type=checkbox ${e.proctored?'checked':''} onchange="EX.proctored=this.checked"> Proctored (full screen, screen snip every 10 s)</label><label><input type=checkbox ${e.calc?'checked':''} onchange="EX.calc=this.checked"> Calculator allowed</label></div>
<div class=row><label>Warnings before cancel <input type=number min=0 value="${e.strikes}" oninput="EX.strikes=this.value" style="width:70px"></label><label>Marks removed for flagged answers % <input type=number min=0 max=100 value="${e.penalty}" oninput="EX.penalty=this.value" style="width:80px"></label></div>
<div class=row><label class=mu>Upload a paper (photo or PDF) to extract the questions <input type=file accept="image/*,.pdf" onchange="examExtract(this)"></label></div></div>
${e.questions.map((q,i)=>`<div class=card><div class=row><b>Q${i+1}</b><select onchange="EX.questions[${i}].type=this.value;examEditor()">${[['mcq','Multiple choice'],['short','Short answer'],['essay','Essay / structured']].map(([v,l])=>`<option value=${v} ${q.type==v?'selected':''}>${l}</option>`).join('')}</select><input type=number min=1 value="${q.marks}" oninput="EX.questions[${i}].marks=this.value" style="width:70px" title=Marks><button onclick="EX.questions.splice(${i},1);examEditor()">Remove</button></div>
<textarea rows=2 style="width:100%" oninput="EX.questions[${i}].body=this.value" placeholder="Question">${esc(q.body)}</textarea>
${q.type=='mcq'?q.options.map((o,k)=>`<div class=row><input value="${esc(o)}" oninput="EX.questions[${i}].options[${k}]=this.value" placeholder="Option ${'ABCD'[k]||k+1}" style="flex:1"><label><input type=radio name=c${i} ${q.ci==k?'checked':''} onchange="EX.questions[${i}].ci=${k}"> correct</label></div>`).join(''):`<textarea rows=2 style="width:100%" oninput="EX.questions[${i}].answer=this.value" placeholder="${q.type=='short'?'Accepted answers, separated by |':'Model answer or marking scheme (AI marks against this)'}">${esc(q.answer)}</textarea>`}</div>`).join('')}
<div class=row><button onclick="EX.questions.push({type:'mcq',body:'',options:['','','',''],ci:0,answer:'',marks:1});examEditor()">+ Add question</button><button class=p onclick=examSave()>Save paper</button><button onclick="EX=null;examLoad()">Back</button></div>`}
window.examSave=async()=>{try{const b={...EX,questions:EX.questions.map(q=>({...q,answer:q.type=='mcq'?(q.options[q.ci]||''):q.answer}))};delete b.slot;await api('POST','/exam/save',b);EX=null;alert('Paper saved. Publish it so it opens automatically at the timetabled time.');examLoad()}catch(e){alert(e.message)}};
window.examExtract=async i=>{const f=i.files[0];i.value='';if(!f)return;try{const p=await prep(f),r=await api('POST','/exam/extract',{data:p.data});(r.questions||[]).forEach(q=>{const o=q.options&&q.options.length?q.options:['','','',''];EX.questions.push({type:q.type||'short',body:q.body||'',options:o,ci:Math.max(0,o.indexOf(q.answer)),answer:q.answer||'',marks:q.marks||1})});examEditor();alert('Questions extracted. Check every question and answer before you publish.')}catch(e){alert(e.message)}};
window.examAtts=async id=>{try{const l=await api('GET','/exam/'+id+'/attempts');$('#ex').innerHTML=`<div class=card><div class=row><b style="flex:1">Attempts</b><button class=p onclick="examRelease('${id}')">Finalize and release results</button><button onclick=examLoad()>Back</button></div>${sheet(['Learner','Status','Score','Flagged answers','Needs marking','Strikes','Reason',''],l.map(a=>[esc(a.name),a.status,a.total?a.score+'/'+a.total:'-',a.flags?'⚠ '+a.flags:'',a.pending||'',a.strikes,esc(a.reason||''),`<button onclick="examReview('${a.id}','${id}')">Open</button>`]))}</div>`}catch(e){alert(e.message)}};
window.examRelease=async id=>{if(!confirm('Write exam marks to the report cards and show the marked papers to learners?'))return;try{const r=await api('POST','/exam/'+id+'/release');alert(r.count+' results published');examLoad()}catch(e){alert(e.message)}};
window.examReview=async(aid,eid)=>{try{const r=await api('GET','/exam/attempt/'+aid+'/review'),a=r.attempt,m=a.marking||{};
 $('#ex').innerHTML=`<div class=card><div class=row><b style="flex:1">${esc(a.name)} · ${esc(a.status)}${a.reason?' ('+esc(a.reason)+')':''} · ${a.score??'-'}/${a.total??'-'}</b><button onclick="examAtts('${eid}')">Back</button></div><p class=mu>Strikes: ${a.strikes}. Started ${ts(a.started_at)}${a.finished_at?' · ended '+ts(a.finished_at):''}</p></div>
 ${r.questions.map((q,i)=>{const x=m[q.id]||{};return `<div class=card><b>Q${i+1} (${q.marks}) · ${esc(q.type)}</b><div>${esc(q.body)}</div><div class=mu>Learner answer:</div><div style="white-space:pre-wrap">${esc((a.answers||{})[q.id]||'(blank)')}</div><div class=mu>Expected: ${esc(q.answer||'')}</div>${x.flag?`<div class=bad>⚠ Pasted or machine-typed text detected${x.raw!=null?` (raw ${x.raw}, reduced to ${x.awarded})`:''}</div>`:''}${x.feedback?`<div class=mu>${esc(x.feedback)}</div>`:''}<div class=row><label>Marks <input type=number min=0 max=${q.marks} step=0.5 value="${x.awarded??0}" style="width:80px" onchange="examOv('${aid}','${q.id}',this.value)"> / ${q.marks}</label>${x.pending?'<span class=bad>needs manual marking</span>':''}${x.note?`<span class=mu>${esc(x.note)}</span>`:''}</div></div>`}).join('')}
 <div class=card><h3>Screen snips (latest ${r.snips.length})</h3>${r.snips.map(s=>s.url?`<a href="${s.url}" target=_blank rel=noopener><img src="${s.url}" width=140 style="margin:2px;border-radius:4px" loading=lazy></a><div class=mu>${ts(s.at)}</div>`:'').join('')||'<p class=mu>None kept (clean exams lose their snips when results are released).</p>'}</div>`}catch(e){alert(e.message)}};
window.examOv=(aid,qid,v)=>api('POST','/exam/attempt/'+aid+'/override',{qid,awarded:+v}).catch(e=>alert(e.message));
window.examResult=async aid=>{try{const r=await api('GET','/exam/attempt/'+aid+'/result');scanModal(`<h3>${esc(r.title)} · ${r.score}/${r.total}</h3>${r.status=='cancelled'?`<p class=bad>Exam cancelled (${esc(r.reason||'')}). Marked on what you had answered.</p>`:''}${r.questions.map((q,i)=>{const x=(r.marking||{})[q.id]||{};return `<div class=card><b>Q${i+1}</b> ${esc(q.body)}<div class=mu>Your answer: ${esc((r.answers||{})[q.id]||'(blank)')}</div><div>Marks: <b>${x.awarded??0}/${q.marks}</b> ${x.feedback?'· '+esc(x.feedback):''} ${x.note?`<span class=bad>${esc(x.note)}</span>`:''}</div></div>`}).join('')}`)}catch(e){alert(e.message)}};
/* taking an exam */
window.examStart=id=>{const e=EXL.find(x=>x.id==id)||{};let stream=null;
 $('#md').innerHTML=`<div class="card big"><h3>Before you start: ${esc(e.title||'exam')}</h3><ul><li>Stay on the exam screen. Leaving it, switching windows or tabs, or exiting full screen is an irregularity.</li><li>Pasting is blocked. Text that appears without typing is flagged and marked down.</li>${e.proctored?'<li>Your whole screen is captured every 10 seconds for review.</li>':''}<li>An irregularity can cancel your exam. You are then marked on what you had answered so far.</li><li>Camera scan is switched off during exams.</li></ul>
 <div class=row>${e.proctored?'<button class=p id=xs>1. Share my entire screen</button>':''}<button id=xg class=p ${e.proctored?'disabled':''}>${e.proctored?'2. Go full screen and start':'Start exam'}</button><button id=xn>Cancel</button></div><p id=xe class=bad></p></div>`;$('#md').style.display='flex';
 const fail=m=>{$('#xe').textContent=m};$('#xn').onclick=()=>{stream&&stream.getTracks().forEach(t=>t.stop());$('#md').style.display='none'};
 if(e.proctored)$('#xs').onclick=async()=>{try{if(!navigator.mediaDevices||!navigator.mediaDevices.getDisplayMedia||!document.documentElement.requestFullscreen)return fail('Proctored exams need a laptop or desktop with Chrome or Edge.');
  stream=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'monitor'},audio:false});const st=stream.getVideoTracks()[0].getSettings();if(st.displaySurface&&st.displaySurface!='monitor'){stream.getTracks().forEach(t=>t.stop());stream=null;return fail('Please choose "Entire screen", not a window or a tab.')}
  $('#xg').disabled=false;$('#xs').textContent='✓ Screen shared';fail('')}catch(x){fail('Screen sharing was not allowed.')}};
 $('#xg').onclick=async()=>{try{if(e.proctored)await document.documentElement.requestFullscreen();const d=await api('POST','/exam/'+id+'/start');$('#md').style.display='none';runExam(d,stream)}catch(x){if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});fail(x.message)}}};
function runExam(d,stream){EXM=1;const ov=document.createElement('div');ov.id='exm';ov.style.cssText='position:fixed;inset:0;z-index:100;background:var(--bg);color:var(--tx);overflow:auto;padding:16px';document.body.appendChild(ov);
 const A={...d.answers},G={},aid=d.attempt,pr=d.exam.proctored,off=Date.now()-new Date(d.now).getTime(),endMs=new Date(d.ends_at).getTime(),LS=[],T=[];let done=false,dirty=false,lastV=0,cbz=$('#cb').style.zIndex;
 $('#cb').style.zIndex=120;if(!d.exam.calc)$('#cb').style.display='none';
 const on=(t,ty,f)=>{t.addEventListener(ty,f,true);LS.push([t,ty,f])},sig=q=>G[q]||(G[q]={paste:0,burst:0});
 ov.innerHTML=`<div class=row style="position:sticky;top:0;background:var(--bg);padding:6px 0;z-index:1"><b style="flex:1">${esc(d.exam.title)}</b><b id=xt>--:--</b><span id=xs2 class=mu></span><button class=p id=xsub>Submit</button></div><div id=xw class=bad></div>
 ${d.questions.map((q,i)=>`<div class=card><b>Q${i+1}</b> <span class=mu>(${q.marks} mark${q.marks>1?'s':''})</span><div style="white-space:pre-wrap;margin:6px 0">${esc(q.body)}</div>${q.type=='mcq'?(q.options||[]).map(o=>`<label style="display:block;margin:4px 0"><input type=radio name="q${q.id}" value="${esc(o)}" ${A[q.id]==o?'checked':''} data-q="${q.id}"> ${esc(o)}</label>`).join(''):`<textarea rows=${q.type=='essay'?8:2} style="width:100%" data-q="${q.id}" data-l="${(A[q.id]||'').length}">${esc(A[q.id]||'')}</textarea>`}</div>`).join('')}`;
 const fin=(st,why)=>{if(done)return;done=true;T.forEach(clearInterval);LS.forEach(([t,ty,f])=>t.removeEventListener(ty,f,true));stream&&stream.getTracks().forEach(t=>t.stop());if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});ov.remove();EXM=null;$('#cb').style.zIndex=cbz;$('#cb').style.display='block';
  scanModal(st=='cancelled'?`<h3 class=bad>Exam cancelled</h3><p>Reason: ${esc(why||'irregularity')}. You are marked on what you had answered so far.</p>`:`<h3>Exam submitted</h3><p>${why?esc(why)+'. ':''}Your marked paper appears after your teacher releases the results.</p>`);examLoad()};
 const save=async()=>{if(done||!dirty)return;dirty=false;try{const r=await api('POST','/exam/attempt/'+aid+'/answer',{answers:A,signals:G});$('#xs2').textContent='saved '+new Date().toLocaleTimeString();if(r.status!='active')fin(r.status,'Time is up')}catch(e){dirty=true}};
 const viol=async k=>{if(done||Date.now()-lastV<3000)return;lastV=Date.now();try{const r=await api('POST','/exam/attempt/'+aid+'/violation',{kind:k});if(r.status!='active')fin('cancelled',k);else $('#xw').textContent=`⚠ Irregularity recorded: ${k}. ${r.left>0?r.left+' more allowed.':'The next one cancels your exam.'}`}catch(e){}};
 const submit=async()=>{if(done)return;dirty=true;await save();try{await api('POST','/exam/attempt/'+aid+'/submit');fin('submitted','')}catch(e){alert(e.message)}};
 $('#xsub').onclick=()=>{if(confirm('Submit your exam now? You cannot change answers afterwards.'))submit()};
 on(ov,'input',e=>{const q=e.target.dataset&&e.target.dataset.q;if(!q)return;const v=e.target.value,l=+(e.target.dataset.l||0);A[q]=v;dirty=true;if(e.target.tagName=='TEXTAREA'){if(e.inputType=='insertFromPaste'||e.inputType=='insertFromDrop')sig(q).paste++;else if(v.length-l>25)sig(q).burst++;e.target.dataset.l=v.length}});
 on(ov,'change',e=>{const q=e.target.dataset&&e.target.dataset.q;if(q&&e.target.type=='radio'){A[q]=e.target.value;dirty=true}});
 const blk=e=>{e.preventDefault();e.stopPropagation();const q=e.target.dataset&&e.target.dataset.q;if(q&&(e.type=='paste'||e.type=='drop'))sig(q).paste++;dirty=true};
 ['paste','drop','copy','cut','contextmenu','dragstart'].forEach(ty=>on(document,ty,blk));
 on(document,'keydown',e=>{if(e.key=='F12'||((e.ctrlKey||e.metaKey)&&/^[cvxpsuaf]$/i.test(e.key))||(e.ctrlKey&&e.shiftKey&&/^[ij]$/i.test(e.key)))e.preventDefault()});
 if(pr){setTimeout(()=>{on(document,'visibilitychange',()=>{if(document.hidden)viol('left the exam window')});on(window,'blur',()=>viol('switched to another window'));
  on(document,'fullscreenchange',()=>{if(!document.fullscreenElement){viol('exited full screen');$('#xw').innerHTML='Go back to full screen: <button class=p onclick="document.documentElement.requestFullscreen()">Return to full screen</button>'}});
  stream.getVideoTracks()[0].addEventListener('ended',()=>viol('stopped screen sharing'))},3000);
  const v=document.createElement('video');v.srcObject=stream;v.muted=true;v.play().catch(()=>{});
  const snip=()=>{if(done||!v.videoWidth)return;const c=document.createElement('canvas');c.width=640;c.height=Math.round(v.videoHeight*640/v.videoWidth);c.getContext('2d').drawImage(v,0,0,c.width,c.height);api('POST','/exam/attempt/'+aid+'/snip',{image:c.toDataURL('image/jpeg',.5)}).then(r=>{if(r.status!='active')fin(r.status,'')}).catch(()=>{})};
  setTimeout(snip,2000);T.push(setInterval(snip,10000))}
 T.push(setInterval(()=>{const l=endMs-(Date.now()-off);if(l<=0){submit();return}$('#xt').textContent=Math.floor(l/6e4)+':'+String(Math.floor(l/1e3)%60).padStart(2,'0')},500));T.push(setInterval(save,3000))}

/* admin: send a test email and see the exact provider errors */
const _Set=V.Settings;V.Settings=()=>_Set()+(me.role=='admin'&&!VA?`<div class=card><h3>Test email sending</h3><div class=row><input id=mt2 type=email placeholder="Send a test to this email" style="flex:1"><button class=p onclick=mailTest()>Send test</button></div><p class=mu>Shows whether Resend and Gmail each worked, and the exact error if not.</p></div>`:'');
window.mailTest=async()=>{try{const r=await api('POST','/mail-test',{to:$('#mt2').value.trim()});alert('Resend: '+(r.resend?'sent':'FAILED')+'\nGmail: '+(r.gmail?'sent':'FAILED')+Object.entries(r.err||{}).map(([k,v])=>'\n'+k+': '+v).join(''))}catch(e){alert(e.message)}};

/* Paystack return: confirm the payment with the server, and keep the login across the redirect (same tab) */
async function payBack(){const ref=new URLSearchParams(location.search).get('reference');if(!ref)return;
 try{const r=await api('POST','/pay/verify',{reference:ref});alert('Payment received: KES '+r.amount)}catch(e){alert(e.message)}
 try{history.replaceState(null,'',location.pathname)}catch(e){}await load()}
const navTabs=()=>[...tabs(),...(/Class Teacher|^(Deputy )?Headteacher$/.test(me.title||'')||['admin','principal','parent','student'].includes(me.role)?['Attendance']:[]),...extraTabs(),'Calendar','Timetable','Settings'];
// After a refresh: stay signed in (same tab) and come back to the same page
try{const t=sessionStorage.getItem('tok');if(t){TOK=t;$('#app').innerHTML='<main><p class=mu style="text-align:center;margin-top:40px">Restoring your session…</p></main>';const back=/reference=/.test(location.search),saved=sessionStorage.getItem('tabv');
 load().then(async()=>{await payBack();tab=back&&tabs().includes('Fees')?'Fees':(saved&&navTabs().includes(saved)?saved:tabs()[0]);render()},()=>{TOK='';try{sessionStorage.removeItem('tok');sessionStorage.removeItem('tabv')}catch(e){}auth()})}}catch(e){}

/* Barkalmo Shared AI · refreshed school portal experience */
let schoolAIHistory=[];
function mountSchoolAI(){
 if(!me||!TOK||document.getElementById('school-ai-launch'))return;
 const style=document.createElement('style');style.textContent=`#school-ai-launch{position:fixed;right:20px;bottom:20px;z-index:9998;border:0;border-radius:999px;padding:14px 20px;background:linear-gradient(135deg,#174c43,#237e70);color:#fff;font-weight:750;box-shadow:0 12px 30px #123c3440;letter-spacing:.01em}#school-ai-box{position:fixed;right:18px;bottom:82px;width:min(440px,calc(100vw - 28px));height:min(640px,78dvh);z-index:9999;background:var(--card,#fff);border:1px solid var(--bd,#dfe4ee);border-radius:22px;box-shadow:0 22px 70px #10182840;display:none;flex-direction:column;overflow:hidden;color:var(--tx,#1b2433)}#school-ai-box header{padding:16px 18px;background:radial-gradient(circle at 90% 0%,#ffffff22,transparent 38%),linear-gradient(135deg,#123d35,#247b6c);color:#fff;display:flex;align-items:center;gap:12px}#school-ai-box header .brandmark{width:38px;height:38px;border-radius:12px;background:#ffffff22;display:grid;place-items:center;font-size:20px}#school-ai-box header b{flex:1}#school-ai-close{background:#ffffff20;border:1px solid #ffffff35;color:#fff;border-radius:9px;font-size:20px;padding:2px 10px}#school-ai-sub{font-size:12px;color:#d4ebe4;margin-top:2px}#school-ai-log{padding:16px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:12px;background:var(--bg,#f5f7fb)}#school-ai-log .msg{max-width:94%;padding:12px 14px;border-radius:15px;line-height:1.65;overflow-wrap:anywhere;box-shadow:0 3px 12px #1018280a}#school-ai-log .msg.user{align-self:flex-end;background:#e4f1ed;color:#173e35;border:1px solid #cce4db;border-bottom-right-radius:5px}#school-ai-log .msg.assistant{align-self:flex-start;background:var(--card,#fff);border:1px solid var(--bd,#dfe4ee);border-bottom-left-radius:5px}#school-ai-log .who{font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:#31806f;margin-bottom:5px}#school-ai-log .rich p{margin:0 0 9px}#school-ai-log .rich p:last-child{margin:0}#school-ai-log .rich h3,#school-ai-log .rich h4{margin:10px 0 6px}#school-ai-log .rich ul,#school-ai-log .rich ol{padding-left:21px;margin:7px 0}#school-ai-log .rich code{font:12px ui-monospace,monospace;background:var(--bg,#f5f7fb);padding:2px 5px;border-radius:5px}#school-ai-log .school-ai-code{white-space:pre;overflow:auto;background:#132c29;color:#e5f6ef;padding:12px;border-radius:10px;font:12px/1.6 ui-monospace,monospace}#school-ai-form{padding:13px;border-top:1px solid var(--bd,#dfe4ee);display:grid;gap:9px;background:var(--card,#fff)}#school-ai-input{width:100%;min-height:76px;resize:vertical;padding:12px;border-radius:12px;border:1px solid var(--bd,#dfe4ee);background:var(--bg,#f5f7fb)}#school-ai-form .sendrow{display:flex;align-items:center;justify-content:space-between;gap:10px}#school-ai-form small{font-size:11px;color:var(--mu,#667085)}#school-ai-form button[type=submit]{border:0;border-radius:10px;background:#1d7668;color:white;padding:10px 17px;font-weight:700}#school-ai-form button:disabled{opacity:.55}@media(max-width:520px){#school-ai-box{right:10px;bottom:76px;width:calc(100vw - 20px);height:min(70dvh,620px)}#school-ai-launch{right:14px;bottom:14px}}`;document.head.appendChild(style);
 const launch=document.createElement('button');launch.id='school-ai-launch';launch.textContent='✦ Ask Barkalmo AI';launch.onclick=()=>{const box=document.getElementById('school-ai-box');box.style.display=box.style.display==='flex'?'none':'flex'};document.body.appendChild(launch);
 const box=document.createElement('section');box.id='school-ai-box';box.innerHTML=`<header><div class='brandmark'>✦</div><div style='flex:1'><b>Barkalmo AI</b><div id='school-ai-sub'>Your learning and school companion</div></div><button type='button' id='school-ai-close' aria-label='Close'>×</button></header><div id='school-ai-log' aria-live='polite'></div><form id='school-ai-form'><textarea id='school-ai-input' maxlength='8000' required placeholder='Ask about lessons, homework or school…'></textarea><div class='sendrow'><small>AI can make mistakes. Avoid sharing private information.</small><button type='submit'>Send ↗</button></div></form>`;document.body.appendChild(box);
 const log=document.getElementById('school-ai-log');
 const add=(who,txt,kind)=>{const d=document.createElement('article');d.className='msg '+kind;const label=document.createElement('div');label.className='who';label.textContent=who;const body=document.createElement('div');body.className='rich';if(kind==='assistant')body.innerHTML=aiMarkup(txt);else body.textContent=txt;d.append(label,body);log.appendChild(d);log.scrollTop=log.scrollHeight;};
 add('Barkalmo AI','Hello '+(me.name||'there')+'! I can help explain topics, plan revision, practise questions and support school activities. What are you working on today?','assistant');
 document.getElementById('school-ai-close').onclick=()=>box.style.display='none';
 document.getElementById('school-ai-form').onsubmit=async e=>{e.preventDefault();const input=document.getElementById('school-ai-input'),message=input.value.trim();if(!message)return;add('You',message,'user');input.value='';const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;btn.textContent='Thinking…';const wait=document.createElement('article');wait.className='msg assistant';wait.textContent='Barkalmo AI is preparing a response…';log.appendChild(wait);log.scrollTop=log.scrollHeight;
  try{const r=await api('POST','/ai/chat',{message,history:schoolAIHistory});const answer=String(r.text||'No response received.');schoolAIHistory=[...schoolAIHistory,{role:'user',content:message},{role:'assistant',content:answer}].slice(-12);wait.remove();add('Barkalmo AI',answer,'assistant');}
  catch(err){wait.remove();add('Connection notice',err.message||'Assistant unavailable. Please try again.','assistant');}
  finally{btn.disabled=false;btn.textContent='Send ↗';input.focus();}
 };
}

/* Barkalmo tenant-scoped school management workspace */
const SCHOOL_RESOURCES={
 classes:{label:'Classes',fields:{name:'Class name',level:'Level',stream:'Stream',capacity:'Capacity',active:'Active'}},
 subjects:{label:'Subjects',fields:{code:'Code',name:'Subject name',level:'Level',category:'Category',active:'Active'}},
 feeStructures:{label:'Fee structures',fields:{name:'Fee item',class_id:'Class ID',academic_year_id:'Academic year ID',term_id:'Term ID',currency:'Currency',amount:'Amount (KES)',due_on:'Due date',active:'Active'}},
 academicYears:{label:'Academic years',fields:{name:'Year name',starts_on:'Start date',ends_on:'End date',is_current:'Current year'}},
 terms:{label:'Terms',fields:{academic_year_id:'Academic year ID',name:'Term name',starts_on:'Start date',ends_on:'End date'}},
 students:{label:'Students',fields:{admission_number:'Admission number',first_name:'First name',last_name:'Last name',other_names:'Other names',date_of_birth:'Date of birth',gender:'Gender',class_id:'Class ID',guardian_name:'Guardian name',guardian_email:'Guardian email',guardian_phone:'Guardian phone',status:'Status'}},
 staff:{label:'Staff',fields:{staff_number:'Staff number',first_name:'First name',last_name:'Last name',email:'Email',phone:'Phone',job_title:'Job title',department:'Department',status:'Status'}},
 attendance:{label:'Attendance',fields:{student_id:'Student ID',class_id:'Class ID',attendance_date:'Date',status:'present / absent / late / excused',notes:'Notes'}},
 assessments:{label:'Assessments',fields:{title:'Title',subject_id:'Subject ID',class_id:'Class ID',assessment_type:'Type',max_score:'Maximum score',due_on:'Due date'}},
 results:{label:'Results',fields:{assessment_id:'Assessment ID',student_id:'Student ID',score:'Score',feedback:'Feedback'}},
 invoices:{label:'Fee invoices',fields:{student_id:'Student ID',fee_structure_id:'Fee structure ID',invoice_number:'Invoice number',amount:'Amount',balance:'Balance',currency:'Currency',due_on:'Due date',status:'Status'}}
};
let schoolWorkspaceCache=null,schoolResource='classes';
const schoolEsc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const schoolId=()=>String(sessionStorage.getItem('barkalmo.school.id')||'').trim();
async function schoolLoad(){schoolWorkspaceCache=await api('GET','/schools/'+encodeURIComponent(schoolId())+'/workspace');}
async function schoolLoadItems(){const r=await api('GET','/schools/'+encodeURIComponent(schoolId())+'/'+schoolResource);schoolWorkspaceCache.items=r.items||[];}
function schoolView(){
 if(!schoolWorkspaceCache)return '<section class=card><h2>Connect your institution</h2><p class=mu>Enter the School ID supplied after Barkalmo approves your school registration and your school administrator account.</p><div class=row><input id=school-id placeholder="School UUID" style="flex:1"><button class=p id=school-claim>Claim workspace</button></div></section>';
 const d=schoolWorkspaceCache,items=d.items||[],cfg=SCHOOL_RESOURCES[schoolResource];let html='<section class=card><div class=row><div style="flex:1"><h2>'+schoolEsc(d.school.name)+'</h2><span class=mu>'+schoolEsc(d.membership.role)+' · '+schoolEsc(d.entitlement.plan_code)+' plan</span></div><button id=school-refresh>Refresh</button></div><div class=k><div><b>'+d.classes.length+'</b>Classes</div><div><b>'+d.subjects.length+'</b>Subjects</div><div><b>'+d.students.length+'</b>Students</div><div><b>'+d.staff.length+'</b>Staff</div></div><p class=mu>School ID: '+schoolEsc(d.school.id)+'</p></section>';
 html+='<section class=card><div class=row><select id=school-resource style="flex:1">'+Object.keys(SCHOOL_RESOURCES).map(k=>'<option value="'+k+'" '+(k===schoolResource?'selected':'')+'>'+schoolEsc(SCHOOL_RESOURCES[k].label)+'</option>').join('')+'</select><button id=school-add class=p>Add record</button></div><div class=w><table><tr><th>Record</th><th>Details</th><th>Actions</th></tr>';
 html+=items.map(x=>'<tr><td>'+schoolEsc(x.name||x.title||x.admission_number||x.invoice_number||x.id)+'</td><td>'+schoolEsc(x.level||x.stream||x.status||x.amount||'')+'</td><td><button data-school-edit="'+schoolEsc(x.id)+'">Edit</button> <button data-school-delete="'+schoolEsc(x.id)+'">Delete</button></td></tr>').join('');
 html+='</table></div></section><section class=card><h3>Institution profile</h3><p>'+schoolEsc(d.school.name)+' · '+schoolEsc(d.school.curriculum||'')+' · '+schoolEsc(d.school.address||'')+'</p></section>';return html;
}
V['Institution setup']=schoolView;
async function schoolEdit(id){
 const cfg=SCHOOL_RESOURCES[schoolResource],old=id?(schoolWorkspaceCache.items||[]).find(x=>x.id===id):null,body={};
 for(const k of Object.keys(cfg.fields)){let value=old?old[k]:'';if(['active','is_current'].includes(k))value=old?String(old[k]!==false):'true';const v=prompt(cfg.fields[k],value==null?'':String(value));if(v===null)return;if(old&&v==='')continue;body[k]=['active','is_current'].includes(k)?v==='true':v;}
 await api(old?'PATCH':'POST','/schools/'+encodeURIComponent(schoolId())+'/'+schoolResource+(old?'/'+encodeURIComponent(old.id):''),body);
 await schoolLoadItems();render();
}
document.addEventListener('click',async e=>{
 try{
  if(e.target.id==='school-claim'){const id=document.getElementById('school-id').value.trim();if(!id)throw new Error('Enter the School ID.');await api('POST','/schools/'+encodeURIComponent(id)+'/claim',{});sessionStorage.setItem('barkalmo.school.id',id);await schoolLoad();await schoolLoadItems();render();}
  if(e.target.id==='school-refresh'){schoolWorkspaceCache=null;await schoolLoad();await schoolLoadItems();render();}
  if(e.target.id==='school-add')await schoolEdit(null);
  if(e.target.dataset.schoolEdit)await schoolEdit(e.target.dataset.schoolEdit);
  if(e.target.dataset.schoolDelete){if(!confirm('Delete this record?'))return;await api('DELETE','/schools/'+encodeURIComponent(schoolId())+'/'+schoolResource+'/'+encodeURIComponent(e.target.dataset.schoolDelete));await schoolLoadItems();render();}
 }catch(err){alert(err.message||'School workspace request failed.');}
});
document.addEventListener('change',async e=>{if(e.target.id==='school-resource'){schoolResource=e.target.value;try{await schoolLoadItems();render()}catch(err){alert(err.message)}}});
const renderSchoolBase=window.render;
window.render=function(){renderSchoolBase();if(me&&me.role==='schooladmin'&&tab==='Institution setup'&&schoolId()&&!schoolWorkspaceCache){schoolLoad().then(schoolLoadItems).then(renderSchoolBase).catch(e=>{const v=document.querySelector('#v');if(v)v.insertAdjacentHTML('beforeend','<p class=bad>'+schoolEsc(e.message)+'</p>')});}else if(me&&me.role==='schooladmin'&&tab==='Institution setup'&&schoolWorkspaceCache){schoolLoadItems().then(()=>{const v=document.querySelector('#v');if(v)v.innerHTML=schoolView()}).catch(()=>{});}};

/* LMS school directory and complimentary access controls for the product superadmin */
V['Institution administration']=function(){return '<section class=card><h2>Institution administration</h2><p class=mu>Review school registrations, activate approved institutions and grant complimentary access only against a recorded management agreement.</p><button class=p id=school-admin-load>Load school directory</button><div id=school-admin-list></div></section>'};
async function loadSchoolAdminDirectory(){
 const box=document.getElementById('school-admin-list');if(!box)return;
 const r=await api('GET','/platform/schools');
 box.innerHTML='<div class=w><table><tr><th>Institution</th><th>Management email</th><th>Status</th><th>Actions</th></tr>'+
 (r.schools||[]).map(s=>'<tr><td>'+schoolEsc(s.name)+'<div class=mu>'+schoolEsc(s.county||'')+' · '+schoolEsc(s.town||'')+'</div><small>'+schoolEsc(s.id)+'</small></td><td>'+schoolEsc(s.owner_email)+'</td><td>'+schoolEsc(s.status)+'</td><td>'+(s.status==='pending'?'<button data-school-activate="'+schoolEsc(s.id)+'">Activate</button>':'')+' <button data-school-gift="'+schoolEsc(s.id)+'">Grant gift</button></td></tr>').join('')+'</table></div>';
}
document.addEventListener('click',async e=>{
 try{
  if(e.target.id==='school-admin-load')await loadSchoolAdminDirectory();
  if(e.target.dataset.schoolActivate){if(!confirm('Activate this institution after confirming its management agreement?'))return;await api('POST','/platform/schools/'+encodeURIComponent(e.target.dataset.schoolActivate)+'/activate',{});await loadSchoolAdminDirectory();}
  if(e.target.dataset.schoolGift){const plan=prompt('Plan code (e.g. school-standard):','school-standard');if(!plan)return;const days=Number(prompt('Duration in days:','365'));if(!Number.isInteger(days)||days<1)return alert('Enter a valid duration.');const agreement=prompt('Management agreement reference (required):','');if(!agreement)return;const notes=prompt('Administrator note (optional):','')||'';await api('POST','/platform/schools/'+encodeURIComponent(e.target.dataset.schoolGift)+'/entitlements/gift',{plan_code:plan,duration_days:days,agreement_reference:agreement,notes});await loadSchoolAdminDirectory();alert('Complimentary entitlement recorded.');}
 }catch(err){alert(err.message||'School administration failed.');}
});
const renderSchoolAdminBase=window.render;
window.render=function(){renderSchoolAdminBase();if(me?.sa&&tab==='Institution administration')loadSchoolAdminDirectory().catch(e=>{const box=document.getElementById('school-admin-list');if(box)box.textContent=e.message;});};

import {days,types,tones,uid,get,name,slots,clone,fixture,conflicts,audit,freeSlots,periodError,checkLesson,saveLesson,dateOn,ordered,scheduleCsv} from './planner.mjs';
import {codes,countMarks,roster,diff,markKey,registerKey,protectedChange,publish,setMark,pending,receive,resetMarks,attendanceCsv} from './namosa.mjs';
import {icon as I} from './icons.mjs';

const $=q=>document.querySelector(q),main=$('#main'),modal=$('#modal'),header=$('#header');
const H=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(a,label,icon='',css='',extra='')=>`<button type="button" data-do="${a}" class="btn ${css}" ${extra}>${icon?I(icon):''}${H(label)}</button>`;
const ib=(a,label,icon,extra='')=>button(a,'',icon,'ib',`title="${H(label)}" aria-label="${H(label)}" ${extra}`);
const opt=(v,label,selected)=>`<option value="${H(v)}" ${String(v)===String(selected)?'selected':''}>${H(label)}</option>`;
const opts=(arr,val)=>arr.map(x=>opt(x.id,x.name,val)).join('');
const select=(field,options,title,extra='')=>`<select name="${field}" aria-label="${title}" ${extra}>${options}</select>`;
const field=(label,content,wide=false)=>`<label class="field ${wide?'wide':''}"><span>${label}</span>${content}</label>`;
const input=(k,val,max=45,type='text')=>`<input type="${type}" name="${k}" maxlength="${max}" value="${H(val)}" required>`;
const plural=(n,str)=>n+' '+str+(n===1?'':'s');
const STORE='namosa.v29.sandbox.v2';
let s,stored=true;
try{s=JSON.parse(localStorage.getItem(STORE))}catch{stored=false}
if(!s)s=fixture();
let page='plan',view='classes',selected={},activeDay=s.days[0],setupTab='classes',syncClass='',syncId='',dragID='',timer;
let undo=[],redo=[],submitFn,changeFn,shortcut;
const currentLessons=()=>s.lessons.filter(l=>l[view]===selected[view]);
const chosen=()=>name(s,view,selected[view]);
const rowName=(type,id)=>H(name(s,type,id));
const title=(title,lead,actions='')=>`<div class="pagehead"><div><h1>${H(title)}</h1>${lead}</div><div class="actions">${actions}</div></div>`;
const schoolInfo=()=>`<button class="schoolinfo" data-do="settings" title="Edit school and term">${I('school',16)}<span>${H(s.school)}</span><b>·</b><span>${H(s.term)}</span>${I('edit',14)}</button>`;
function notify(msg,bad=false){
 const box=$('#notification');
 box.className='show'+(bad?' bad':'');
 box.innerHTML=I(bad?'alert':'ok')+'<span>'+H(msg)+'</span>';
 clearTimeout(timer);
 timer=setTimeout(()=>box.className='',3800);
}
function persist(){
 try{localStorage.setItem(STORE,JSON.stringify(s));stored=true}catch{stored=false}
}
function commit(action,message,options={}){
 const prev=clone(s);
 try{
  action();
  if(protectedChange(s))throw Error('This session has attendance. Clear its sample marks in Moodle sync before changing the class, subject, time or date.');
  if(s.auto&&diff(s).length)publish(s);
  if(s.autoImport){
   const changed=new Set(diff(s).map(x=>x.id));
   const ready=Object.keys(s.moodle).filter(id=>!changed.has(id)&&pending(s,id)>0);
   if(ready.length)receive(s,ready);
  }
 }catch(e){
  s=prev;
  if(modal.open)error(e.message);else notify(e.message,true);
  return false;
 }
 undo.push(prev);if(undo.length>40)undo.shift();redo=[];
 persist();
 if(modal.open)modal.close();
 if(options.after)options.after();
 render();
 if(message)notify(message);
 return true;
}
function travel(back){
 const a=back?undo:redo,b=back?redo:undo;
 if(!a.length)return;
 b.push(s);s=a.pop();persist();render();
 notify(back?'Change undone':'Change restored');
}
function dialog(heading,content,footer='',fn=null,change=null,kind=''){
 submitFn=fn;changeFn=change;shortcut=null;
 modal.className=kind;
 modal.innerHTML=`<form id="dialogForm"><div class="dialogHead"><h2 id="dialogTitle">${H(heading)}</h2>${ib('close','Close','close')}</div><div class="dialogBody">${content}<div id="error" role="alert" hidden></div></div>${footer?'<div class="dialogFoot">'+footer+'</div>':''}</form>`;
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
 const first=modal.querySelector('input:not([type=radio]):not([type=checkbox]),select');
 if(first)first.focus({preventScroll:true});
}
function error(str){
 const el=$('#error');el.textContent=str;el.hidden=!str;if(str)el.scrollIntoView({block:'nearest'});
}
function formValues(){return Object.fromEntries(new FormData($('#dialogForm')))}
const foot=(text,leading='',destructive=false)=>leading+'<span class="push"></span>'+button('close','Cancel')+`<button type="submit" class="btn ${destructive?'danger':'primary'}">${text}</button>`;
function confirmAction(head,detail,go,run){dialog(head,'<p>'+H(detail)+'</p>',foot(go,'',true),run)}
modal.addEventListener('submit',e=>{e.preventDefault();submitFn?.(formValues())});
modal.addEventListener('change',e=>{error('');changeFn?.(e.target,formValues())});
modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
function render(){
 for(const k of ['classes','teachers','rooms'])if(!get(s,k,selected[k]))selected[k]=s[k][0]?.id||'';
 if(!s.days.includes(activeDay))activeDay=s.days[0];
 header.innerHTML=`<div class="top wrap"><button class="brand" data-do="plan"><img src="mark.svg" width="37" height="37" alt="">Gibbon</button>
 <nav aria-label="Main">${[['plan','Timetable','calendar'],['setup','School setup','setup'],['sync','Moodle sync','sync']].map(([k,label,ic])=>button(k,label,ic,'navitem '+(page===k?'active':''),page===k?'aria-current="page"':'')).join('')}</nav>
 <div class="topright"><button class="sandbox" data-do="guide">${I('flask',16)}Sandbox</button><span class="vline"></span>${ib('guide','Gibbon v29 guide and help','help')}</div></div>`;
 main.className='wrap';
 main.innerHTML=(page==='plan'?planner():page==='setup'?resources():syncPage())+
 `<div class="footnote">${button('guide','Gibbon v29 guide','book','plain')}<span>${I(stored?'check':'alert',16)}${stored?'Saved in this browser':'Browser storage unavailable · Changes are temporary'}</span></div>`;
}
function planner(){
 const list=currentLessons(),available=slots(s).length*s.days.length-list.length;
 const issues=audit(s);
 const missing=Object.keys(types).find(k=>!(k==='periods'?slots(s):s[k]).length);
 const daysNav=s.days.map(d=>button('pickday',days[d].slice(0,3),'',d===activeDay?'active':'',`data-day="${d}" aria-pressed="${d===activeDay}"`)).join('');
 return title('Timetable planner',schoolInfo(),button('export','Export','download')+button('new','Add lesson','plus','primary'))+
 `<section class="panel timetable">
 <div class="toolbar">
 <div class="lefttools">
 <div class="segment" role="group" aria-label="View timetable by">${['classes','teachers','rooms'].map(k=>button('view',types[k],k,view===k?'active':'',`data-k="${k}" aria-pressed="${view===k}"`)).join('')}</div>
 ${select('filter',opts(s[view],selected[view]),'Choose '+types[view].toLowerCase(),s[view].length?'':'disabled')}
 </div>
 <div class="stats"><span class="slotcount"><strong>${list.length}</strong> lessons<span class="dot"></span><strong>${available}</strong> free slots</span>${button('audit',issues.length?plural(issues.length,'conflict'):'No conflicts',issues.length?'alert':'ok','status '+(issues.length?'issue':''))}</div>
 </div>
 <div class="mobileDays" style="--days:${s.days.length}">${daysNav}</div>
 ${missing?`<div class="empty"><p>Add ${missing} to plan the week.</p>${button('setup','School setup','setup')}</div>`:
 `<div class="scroll"><table class="grid" style="--days:${s.days.length}"><caption>${H(chosen())} · ${H(s.term)}</caption>
 <thead><tr><th><span>${I('clock',16)}Period</span></th>${s.days.map(d=>`<th class="${d===activeDay?'isd':''}" scope="col">${days[d]}</th>`).join('')}</tr></thead>
 <tbody>${s.periods.map(p=>`<tr class="${p.break?'rest':''}"><th scope="row"><strong>${p.break?'Break':H(p.name)}</strong><small>${p.start} – ${p.end}</small></th>${p.break?`<td colspan="${s.days.length}"><span>${I('cup',16)}${H(p.name)}</span></td>`:s.days.map(d=>cell(d,p,list.find(l=>l.day===d&&l.periods===p.id))).join('')}</tr>`).join('')}</tbody></table></div>`}
 <div class="tablefoot"><span>${I('move',16)}<span class="desktopHint">Drag lessons to move them, or click a slot to edit.</span><span class="mobileHint">Tap a slot to add or edit a lesson.</span></span><div>${ib('undo','Undo','undo',undo.length?'':'disabled')}${ib('redo','Redo','redo',redo.length?'':'disabled')}</div></div>
 </section>`;
}
function cell(day,p,l){
 const attrs=`data-day="${day}" data-p="${p.id}"`;
 const when=days[day]+' '+p.name;
 let body='';
 if(!l)body=`<button class="openSlot" data-do="slot" ${attrs} aria-label="Add lesson · ${H(when)}">${I('plus',20)}</button>`;
 else{
 const sub=get(s,'subjects',l.subjects);
 const first=view==='teachers'?'classes':'teachers',second=view==='rooms'?'classes':'rooms';
 const label=[sub.name,name(s,first,l[first]),name(s,second,l[second]),when].join(' · ');
 body=`<button draggable="true" data-do="edit" data-id="${l.id}" class="lesson ${sub.tone}" title="${H(label)}" aria-label="Edit ${H(label)}">
 <strong>${I(sub.icon,17)}<span>${H(sub.name)}</span></strong>
 <span class="teacher">${rowName(first,l[first])}</span>
 <span class="room">${I(second==='rooms'?'pin':'classes',13)}${rowName(second,l[second])}</span>
 ${I('grip',15)}</button>`;
 }
 return `<td class="slot ${day===activeDay?'isd':''}" ${attrs}>${body}</td>`;
}

function editLesson(id='',day,period,override){
 const missing=Object.keys(types).find(k=>!(k==='periods'?slots(s):s[k]).length);
 if(missing){setupTab=missing;page='setup';render();notify('Add '+missing+' before scheduling a lesson.',true);return}
 const existing=get(s,'lessons',id);
 const draft=existing?clone(existing):{id:uid(),classes:selected.classes,subjects:s.subjects[0].id,teachers:selected.teachers,rooms:selected.rooms,day:day??activeDay,periods:period||slots(s)[0].id};
 if(override)Object.assign(draft,override);
 if(!existing){
  if(day===undefined){
   const free=freeSlots(s,{...draft,teachers:view==='teachers'?draft.teachers:'',rooms:view==='rooms'?draft.rooms:'',classes:view==='classes'?draft.classes:''})[0];
   if(free)Object.assign(draft,free);
  }
  const suggest=s.subjects.find(sub=>(view!=='teachers'||sub.teacher===draft.teachers)&&(view!=='rooms'||sub.room===draft.rooms)&&!conflicts(s,{...draft,teachers:sub.teacher,rooms:sub.room}).length);
  const preferred=suggest||s.subjects.find(sub=>view==='teachers'?sub.teacher===draft.teachers:view==='rooms'?sub.room===draft.rooms:false)||s.subjects[0];
  draft.subjects=preferred.id;
  for(const [k,preferredID] of [['teachers',preferred.teacher],['rooms',preferred.room]])if(view!==k&&get(s,k,preferredID))draft[k]=preferredID;
  if(view!=='classes')draft.classes=s.classes.find(c=>!conflicts(s,{...draft,classes:c.id}).some(x=>x.type==='classes'))?.id||draft.classes;
 }
 const read=()=>{const v=formValues();return {...draft,...v,day:Number(v.day)}};
 const refresh=target=>{
  if(target?.name==='subjects'){
   const subj=get(s,'subjects',target.value);
   if(subj.teacher&&view!=='teachers')modal.querySelector('[name=teachers]').value=subj.teacher;
   if(subj.room&&view!=='rooms')modal.querySelector('[name=rooms]').value=subj.room;
  }
  const l=read(),matches=conflicts(s,l);
  const save=modal.querySelector('[type=submit]');save.disabled=!!checkLesson(s,l);
  const msg=$('#availability');
  msg.className=matches.length?'warnbox':'goodbox';
  msg.innerHTML=matches.length?`<strong>${I('alert',17)}${plural(matches.length,'conflict')}</strong>${matches.map(({type,other})=>`<div>${types[type]} · ${rowName(type,l[type])} already has ${rowName('subjects',other.subjects)} (${rowName('classes',other.classes)}, ${rowName('rooms',other.rooms)}).</div>`).join('')}`:I('ok',17)+'Class, teacher and room are available.';
  const alternatives=matches.length?freeSlots(s,l).slice(0,3):[];
  $('#alternatives').innerHTML=matches.length?alternatives.length?'<p>Available times for this lesson</p><div class="chips">'+alternatives.map(a=>button('alternative',days[a.day].slice(0,3)+' · '+name(s,'periods',a.periods),'','mini',`data-day="${a.day}" data-p="${a.periods}"`)).join('')+'</div>':'<p>No open time fits this combination. Choose another teacher or room.</p>':'';
 };
 const assigned=existing&&Object.keys(s.moodle[id]?.marks||{}).length;
 const dataFields=['classes','subjects','teachers','rooms'].map(k=>field(types[k],select(k,opts(s[k],draft[k]),types[k]))).join('');
 const timeFields=field('Teaching day',select('day',s.days.map(d=>opt(d,days[d],draft.day)).join(''),'Teaching day'))+field('Period',select('periods',slots(s).map(p=>opt(p.id,p.name+' · '+p.start+'–'+p.end,draft.periods)).join(''),'Period'));
 dialog(existing?'Edit lesson':'Add lesson',`<div class="formgrid">${dataFields}${timeFields}</div><div id="availability" aria-live="polite"></div><div id="alternatives"></div>${assigned?'<p class="hint">Attendance recorded. Only the teacher and room can change while sample marks exist.</p>':''}`,foot(existing?'Save changes':'Add lesson',existing?button('deleteLesson','Delete','trash','textdanger',`data-id="${id}"`):''),()=>{
  const l=read();
  commit(()=>saveLesson(s,l),existing?'Lesson updated':'Lesson added',{after:()=>{selected[view]=l[view];activeDay=l.day}});
 },refresh,'lessonform');
 shortcut=(day,period)=>{modal.querySelector('[name=day]').value=day;modal.querySelector('[name=periods]').value=period;refresh()};
 refresh();
}
function removeLesson(id){
 const l=get(s,'lessons',id);
 confirmAction('Delete lesson?',name(s,'subjects',l.subjects)+' · '+name(s,'classes',l.classes)+' · '+days[l.day]+' · '+name(s,'periods',l.periods),'Delete lesson',()=>commit(()=>s.lessons=s.lessons.filter(x=>x.id!==id),'Lesson deleted'));
}
function move(id,day,periods){
 const l=get(s,'lessons',id);
 if(!l||(day===l.day&&periods===l.periods))return;
 const next={...l,day,periods};
 if(checkLesson(s,next)){editLesson(id,day,periods,{day,periods});return}
 commit(()=>saveLesson(s,next),'Lesson moved to '+days[day]+' · '+name(s,'periods',periods),{after:()=>activeDay=day});
}
main.addEventListener('dragstart',e=>{
 const lesson=e.target.closest('.lesson');if(!lesson)return;
 dragID=lesson.dataset.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragID);
 lesson.classList.add('dragging');
});
function clearDrop(){main.querySelectorAll('.over,.invalid').forEach(x=>x.classList.remove('over','invalid'))}
main.addEventListener('dragover',e=>{
 const cell=e.target.closest('.slot');if(!dragID||!cell)return;
 e.preventDefault();e.dataTransfer.dropEffect='move';
 if(cell.classList.contains('over')||cell.classList.contains('invalid'))return;
 clearDrop();
 const test={...get(s,'lessons',dragID),day:Number(cell.dataset.day),periods:cell.dataset.p};
 cell.classList.add(conflicts(s,test).length?'invalid':'over');
});
main.addEventListener('dragleave',e=>{if(!main.contains(e.relatedTarget))clearDrop()});
main.addEventListener('dragend',()=>{clearDrop();dragID='';main.querySelector('.dragging')?.classList.remove('dragging')});
main.addEventListener('drop',e=>{
 const cell=e.target.closest('.slot');if(!dragID||!cell)return;
 e.preventDefault();clearDrop();const id=dragID;dragID='';
 main.querySelector('.dragging')?.classList.remove('dragging');
 move(id,Number(cell.dataset.day),cell.dataset.p);
});
function checkAll(){
 const issues=audit(s);
 dialog('Conflict check',`<div class="${issues.length?'warnbox':'goodbox'}">${I(issues.length?'alert':'ok')}${issues.length?plural(issues.length,'conflict'):'All '+s.lessons.length+' lessons are conflict-free.'}</div>
 <p>Every lesson is checked against all classes, teachers and rooms across the school, including those outside this view. A conflicting change must be resolved before saving.</p>${issues.map(x=>'<p>'+H(types[x.type]+' · '+name(s,x.type,x.lesson[x.type])+' · '+days[x.lesson.day]+' · '+name(s,'periods',x.lesson.periods))+'</p>').join('')}`,button('close','Done','','primary'));
}

function resources(){
 const k=setupTab;
 return title('School setup',schoolInfo(),button('settings','Week settings','calendar')+button('addResource','Add '+types[k].toLowerCase(),'plus','primary'))+
 `<section class="panel setup">
 <div class="tabs">${Object.entries(types).map(([key,label])=>button('tab',key[0].toUpperCase()+key.slice(1),{subjects:'book',periods:'clock'}[key]||key,'navitem '+(key===k?'active':''),`data-k="${key}"`)).join('')}</div>
 <div class="setupIntro"><h2>${k[0].toUpperCase()+k.slice(1)} <small>${s[k].length}</small></h2>
 ${k==='periods'?'<p>'+s.days.map(d=>days[d].slice(0,3)).join(' · ')+' &nbsp; '+button('settings','Edit teaching days','edit','plain')+'</p>':''}
 </div>
 <div class="scroll"><table class="list"><thead><tr><th>${types[k]}</th>${k==='periods'?'<th>Time</th><th>Type</th>':k==='subjects'?'<th>Default teacher</th><th>Default room</th>':''}<th>Lessons</th><th><span class="sr">Actions</span></th></tr></thead>
 <tbody>${s[k].map(x=>{
 const count=s.lessons.filter(l=>l[k]===x.id).length;
 const attr=`data-id="${x.id}"`;
 return `<tr><td><div class="rname">${k==='subjects'?`<span class="swatch ${x.tone}">${I(x.icon,17)}</span>`:''}${H(x.name)}</div></td>
 ${k==='periods'?`<td>${x.start} – ${x.end}</td><td>${x.break?'Break':'Lesson'}</td>`:k==='subjects'?`<td>${rowName('teachers',x.teacher)||'—'}</td><td>${rowName('rooms',x.room)||'—'}</td>`:''}
 <td>${x.break?'—':count}</td>
 <td class="rowbuttons">${['rooms','teachers','classes'].includes(k)?ib('see','View '+x.name+' timetable','calendar',attr):''}${ib('editResource','Edit '+x.name,'edit',attr)}${ib('deleteResource','Delete '+x.name,'trash',attr)}</td></tr>`;
 }).join('')}</tbody></table></div>${s[k].length?'':'<div class="empty">No '+k+' added yet.</div>'}
 </section><div class="bottomactions">${button('clear','Clear timetable','trash','plain')}${button('reset','Reset sample data','undo','plain')}</div>`;
}
function settings(){
 dialog('Week settings',`<div class="formgrid">
 ${field('School name',input('school',s.school,60),true)}
 ${field('Term',input('term',s.term))}
 ${field('Week starting Sunday',input('week',s.week,10,'date'))}
 </div><fieldset><legend>Teaching days</legend><div class="daysChecks">${days.map((d,i)=>`<label><input type="checkbox" name="d${i}" ${s.days.includes(i)?'checked':''}><span>${d.slice(0,3)}</span></label>`).join('')}</div></fieldset>
 <p class="hint">This planner models one weekly pattern. The Sunday date anchors the sample sessions sent to Moodle. Move lessons off a day before disabling it.</p>`,foot('Save settings'),v=>{
  const active=days.map((_,i)=>i).filter(i=>v['d'+i]);
  const school=v.school.trim(),term=v.term.trim();
  if(!school||!term)return error('Enter a school and term.');
  if(!active.length)return error('Select at least one teaching day.');
  if(v.week.length!==10||new Date(v.week+'T00:00:00Z').getUTCDay()!==0)return error('Choose a Sunday for the start of the week.');
  const removed=s.lessons.filter(l=>!active.includes(l.day));
  if(removed.length)return error('Move or remove '+plural(removed.length,'lesson')+' on '+[...new Set(removed.map(x=>days[x.day]))].join(', ')+' first.');
  commit(()=>Object.assign(s,{school,term,days:active,week:v.week}),'Week settings saved');
 });
}
function resourceForm(id){
 const k=setupTab,old=get(s,k,id),last=s.periods.at(-1);
 const x=old||{id:uid(),name:'',start:last?.end||'07:30',end:'',teacher:'',room:'',tone:'blue',icon:'book'};
 let extra='';
 if(k==='periods')extra=field('Start time',input('start',x.start,5,'time'))+field('End time',input('end',x.end,5,'time'))+
 field('Type',select('kind',opt('lesson','Teaching period',x.break?'break':'lesson')+opt('break','Break',x.break?'break':'lesson'),'Period type'),true);
 if(k==='subjects')extra=field('Default teacher',select('teacher',opt('','No default',x.teacher)+opts(s.teachers,x.teacher),'Default teacher'))+
 field('Default room',select('room',opt('','No default',x.room)+opts(s.rooms,x.room),'Default room'))+
 `<fieldset class="wide"><legend>Lesson color</legend><div class="colors">${tones.map(t=>`<label class="${t}" title="${t}"><input type="radio" name="tone" value="${t}" aria-label="${t}" ${t===x.tone?'checked':''}><span>${I('check',17)}</span></label>`).join('')}</div></fieldset><small class="wide">Defaults apply when selecting a subject. Existing lessons keep their teacher and room.</small>`;
 dialog((old?'Edit ':'Add ')+types[k].toLowerCase(),`<div class="formgrid">${field(types[k]+' name',input('name',x.name,35),true)}${extra}</div>`,foot(old?'Save changes':'Add '+types[k].toLowerCase()),v=>{
  const item={...x,name:v.name.trim()};
  if(!item.name)return error('Enter a name.');
  if(s[k].some(a=>a.id!==id&&a.name.toLowerCase()===item.name.toLowerCase()))return error('This name is already in use.');
  if(k==='periods'){
   Object.assign(item,{start:v.start,end:v.end,break:v.kind==='break'});
   const err=periodError(s,item);if(err)return error(err);
  }
  if(k==='subjects')Object.assign(item,{teacher:v.teacher,room:v.room,tone:v.tone});
  const clean={id:item.id,name:item.name};
  if(k==='periods')Object.assign(clean,{start:item.start,end:item.end,break:item.break});
  if(k==='subjects')Object.assign(clean,{teacher:item.teacher,room:item.room,icon:item.icon,tone:item.tone});
  commit(()=>{
   if(old)s[k][s[k].indexOf(old)]=clean;else s[k].push(clean);
   if(k==='periods')s.periods.sort((a,b)=>a.start.localeCompare(b.start));
  },types[k]+(old?' updated':' added'));
 });
}
function removeResource(id){
 const k=setupTab,used=s.lessons.filter(l=>l[k]===id).length;
 if(used){dialog('In use',`<p>${rowName(k,id)} is scheduled for ${plural(used,'lesson')}. Move or delete those lessons first.</p>`,button('close','Done','','primary'));return}
 confirmAction('Delete '+types[k].toLowerCase()+'?',name(s,k,id)+' will be removed. Any subject defaults that use it will be cleared.','Delete',()=>commit(()=>{
 s[k]=s[k].filter(x=>x.id!==id);
 for(const sub of s.subjects){if(sub.teacher===id)sub.teacher='';if(sub.room===id)sub.room=''}
 },types[k]+' deleted'));
}

function syncPage(){
 const changes=diff(s),total=Object.keys(s.moodle).length,totalPending=Object.keys(s.moodle).reduce((n,id)=>n+pending(s,id),0);
 const list=ordered(s,s.lessons);
 if(!s.classes.find(c=>c.id===syncClass))syncClass=selected.classes;
 const lessons=list.filter(l=>l.classes===syncClass);
 if(!lessons.some(l=>l.id===syncId))syncId=lessons[0]?.id||'';
 const m=s.moodle[syncId],stale=changes.some(x=>x.id===syncId);
 const sessionCaption=l=>days[l.day].slice(0,3)+' · '+name(s,'periods',l.periods)+' · '+name(s,'subjects',l.subjects);
 const marked=Object.keys(m?.marks||{}).length;
 const sampleRows=m&&!stale?roster(m.source.classID).map(p=>{
 const mark=m.marks[p.moodleUserID],applied=s.attendance[markKey(m.source,p.gibbonPersonID)]?.code;
 const markOpt=(mark?'':'<option value="" selected disabled>Unmarked</option>')+Object.keys(codes).map(c=>opt(c,codes[c],mark)).join('');
 return `<tr><td>${p.alias}</td><td>${select('mark',markOpt,'Moodle attendance for '+p.alias,`data-user="${p.moodleUserID}"`)}</td>
 <td><span class="applied ${applied||''}">${H(codes[applied]||'—')}</span></td><td>${mark&&mark!==applied?'<span class="waiting">Pending</span>':mark?'<span class="completed">Imported</span>':'—'}</td></tr>`
 }).join(''):'';
 const flowControls=button('syncChanges','Review changes','file','',changes.length?'':'disabled')+button('publish',changes.length?'Sync to Moodle ('+changes.length+')':'Up to date',changes.length?'sync':'check','primary',changes.length?'':'disabled');
 return title('Moodle sync',`<p class="subtitle">NamosaAPI sandbox · Week of ${H(s.week)} · Fictional records only</p>`,button('export','Export','download')+ib('guide','How this works','help'))+
 `<div class="banner">${I('shield',20)}<span>Both systems are simulated in your browser. No data is sent to a school or Moodle server.</span></div>
 <section class="panel stage">
 <div class="split"><div><h2>Gibbon timetable</h2><p>${plural(list.length,'planned lesson')} · ${plural(total,'Moodle session')} · ${plural(changes.length,'pending change')}</p></div>
 <div class="actions">${flowControls}</div></div>
 <label class="checkline"><input type="checkbox" name="auto" ${s.auto?'checked':''}>Automatically reflect timetable changes in Moodle</label>
 </section>
 <section class="panel stage">
 <div class="split"><div><h2>Class attendance</h2><p>Mark a Moodle session, then import its records into Gibbon.</p></div>
 ${button('importAll','Import all pending ('+totalPending+')','sync','',totalPending&&!changes.length?'':'disabled')}</div>
 <label class="checkline"><input type="checkbox" name="autoImport" ${s.autoImport?'checked':''}>Automatically import Moodle marks into Gibbon</label>
 <div class="filters">${field('Class',select('syncClass',opts(s.classes,syncClass),'Attendance class'))}
 ${field('Lesson',select('syncLesson',lessons.map(l=>opt(l.id,sessionCaption(l),syncId)).join(''),'Moodle lesson',lessons.length?'':'disabled'))}</div>
 ${sampleRows?`<div class="split summary"><p>${H(m.source.date)} · ${m.source.start}–${m.source.end} · ${H(m.source.teacher)} · ${H(m.source.room)}</p>${button('present','Mark all present','ok','plain')}</div>
 <div class="scroll"><table class="list marks"><thead><tr><th>Sample learner</th><th>Moodle</th><th>Gibbon attendance</th><th>Sync status</th></tr></thead><tbody>${sampleRows}</tbody></table></div>
 <div class="split summary"><div>${button('clearMarks','Clear session marks','trash','plain',marked?'':'disabled')}</div>${button('import','Import to Gibbon ('+pending(s,syncId)+')','download','primary',pending(s,syncId)?'':'disabled')}</div>
 <details><summary>Session mapping</summary><p>Sample identifiers for the class attendance record</p><pre>${H(JSON.stringify({moodleSessionID:m.moodleSessionID,...m.source,gibbonAttendanceLogCourseClass:s.classLogs[registerKey(m.source)]||null},null,2))}</pre></details>`:
 `<div class="empty">${I('calendar',26)}<p>${lessons.length?'Sync the timetable to Moodle to mark this lesson.':'This class has no planned lessons.'}</p>${lessons.length?button('publish','Sync to Moodle','sync'):button('plan','Timetable','calendar')}</div>`}
 </section>
 <section class="panel stage"><h2>Sync activity</h2><p>${plural(countMarks(s),'Gibbon attendance record')} across all sessions</p>
 ${s.history.length?s.history.slice(0,8).map(row=>`<div class="log">${I('ok',16)}<span>${H(row.message)}</span><small>${new Date(row.when).toLocaleString()}</small></div>`).join(''):'<p>Run the first sync to see results here.</p>'}</section>`;
}
function reviewChanges(){
 const list=diff(s);
 dialog('Pending sessions',`<p>${plural(list.length,'change')} will be applied to the simulated Moodle timetable.</p>${list.map(x=>{
 const r=x.after||x.before;
 return `<div class="review"><strong>${x.op}</strong><span>${H(r.className)} · ${H(r.subject)}<small>${r.date} · ${r.start}–${r.end} · ${H(r.room)}</small></span></div>`;
 }).join('')}`,foot('Sync to Moodle'),sendSessions);
}
function sendSessions(){
 const amount=diff(s).length;
 commit(()=>publish(s),plural(amount,'session change')+' applied in Moodle');
}
function importMarks(all){
 const ids=all?Object.keys(s.moodle):[syncId];
 const n=ids.reduce((a,id)=>a+pending(s,id),0);
 commit(()=>receive(s,ids),plural(n,'mark')+' imported into Gibbon');
}
function guide(){
 dialog('Planning with Gibbon v29',`<div class="guide">
 <h3>Try the timetable</h3>
 <p>Choose a class, teacher or room. Select a free slot to add a lesson, or open a lesson to change its details. On desktop, drag a lesson to a new time. Undo and redo cover all edits during this visit.</p>
 <h3>What Gibbon already provides</h3>
 <p>Timetable Admin manages courses, course classes and enrolments, period structures, timetable days and facility assignments. Days are tied to actual dates. Version 29 includes a layered timetable view and class attendance can reference the specific timetable row.</p>
 <p>Here a class such as Grade 7A represents a cohort. Each subject and cohort pair maps to a sample Gibbon course class. A single repeating week and one teacher per lesson simplify the core model.</p>
 <h3>What this prototype adds</h3>
 <p>The drag-and-drop editor, immediate school-wide checks, suggested times and two-way Moodle workflow are custom additions in this NamosaAPI sandbox. A live connection would require a server-side integration and verified identity and attendance-code mappings.</p>
 <h3>Try the round trip</h3>
 <p>Open Moodle sync and sync the week. Select a session, mark a learner and import to Gibbon. Edit a mark and import again. Corrections update that learner’s class record for this date and timetable row. Unmarked learners stay unmarked.</p>
 <p>All data is fictional and stored in this browser. Use School setup to reset it. Keep real student details out of this sandbox.</p>
 <h3>Sources</h3>
 <div class="sources"><a href="https://docs.gibbonedu.org/tutorials/school-setup/timetabling" rel="noopener noreferrer" target="_blank">Gibbon timetabling guide</a>
 <a href="https://github.com/GibbonEdu/core/releases/tag/v29.0.00" rel="noopener noreferrer" target="_blank">v29.0.00 release</a>
 <a href="https://github.com/GibbonEdu/core/blob/v29.0.00/modules/Timetable%20Admin/tt_edit_byClass.php" rel="noopener noreferrer" target="_blank">v29 timetable editor</a>
 <a href="https://github.com/GibbonEdu/core/blob/v29.0.00/modules/Attendance/attendance_take_byCourseClassProcess.php" rel="noopener noreferrer" target="_blank">v29 class attendance source</a></div></div>`,button('close','Done','','primary'));
}
function showExport(){
 const options=[['view','Current timetable',chosen()+' · '+plural(currentLessons().length,'lesson')+' · CSV','file'],['all','All classes',plural(s.lessons.length,'lesson')+' · CSV','calendar'],['marks','Gibbon class attendance',plural(countMarks(s),'imported record')+' · CSV','check'],['json','Full sandbox data','Timetable, settings, sessions and records · JSON','database']];
 if(page==='plan')options.push(['print','Print timetable',chosen()+' · Print or save as PDF','print']);
 dialog('Export',`<div class="options">${options.map(([key,note,desc,ic])=>`<button type="button" data-do="download" data-k="${key}" ${key==='marks'&&!countMarks(s)?'disabled':''}>${I(ic,21)}<span><strong>${H(note)}</strong><small>${H(desc)}</small></span></button>`).join('')}</div>`);
}
function download(k){
 modal.close();
 if(k==='print'){window.print();return}
 const json=k==='json';
 const data=json?JSON.stringify({schema:'NamosaAPI/timetable-sandbox/1',...s},null,2):k==='marks'?attendanceCsv(s):scheduleCsv(s,k==='all'?s.lessons:currentLessons());
 const url=URL.createObjectURL(new Blob([data],{type:json?'application/json':'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='Gibbon-'+(k==='view'?chosen().replace(/[^a-z0-9_-]+/gi,'-'):k)+'-'+s.week+(json?'.json':'.csv');
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function navigate(key){
 page=key;
 if(page==='sync'&&view==='classes')syncClass=selected.classes;
 render();window.scrollTo(0,0);
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-do]');if(!el||el.disabled)return;
 const {do:a,id,day,p,k}=el.dataset;
 const actions={
 plan:()=>navigate('plan'),setup:()=>navigate('setup'),sync:()=>navigate('sync'),
 settings,guide,audit:checkAll,undo:()=>travel(true),redo:()=>travel(false),
 view:()=>{view=k;render()},pickday:()=>{activeDay=Number(day);render()},
 slot:()=>editLesson('',Number(day),p),edit:()=>editLesson(id),new:()=>editLesson(),
 alternative:()=>shortcut?.(Number(day),p),deleteLesson:()=>removeLesson(id),
 tab:()=>{setupTab=k;render()},see:()=>{view=setupTab;selected[view]=id;navigate('plan')},
 addResource:()=>resourceForm(),editResource:()=>resourceForm(id),deleteResource:()=>removeResource(id),
 clear:()=>confirmAction('Clear the timetable?','Remove all lessons, simulated Moodle sessions and sample attendance. Keep the classes, teachers, rooms, subjects and settings.','Clear timetable',()=>commit(()=>Object.assign(s,{lessons:[],moodle:{},attendance:{},classLogs:{},history:[]}),'Timetable cleared')),
 reset:()=>confirmAction('Restore the sample school?','Replace your plan, resources and sample attendance with the original fictional data.','Reset sample data',()=>commit(()=>s=fixture(),'Sample data restored',{after:()=>{view='classes';selected={};syncClass='';syncId='';activeDay=0;page='plan'}})),
 syncChanges:reviewChanges,publish:sendSessions,
 present:()=>commit(()=>{for(const p of roster(s.moodle[syncId].source.classID))setMark(s,syncId,p.moodleUserID,'P')},'All six sample learners marked present'),
 import:()=>importMarks(false),importAll:()=>importMarks(true),
 clearMarks:()=>confirmAction('Clear this session’s attendance?','Both simulated Moodle marks and imported Gibbon records for this session will be removed.','Clear marks',()=>commit(()=>resetMarks(s,syncId),'Session marks cleared')),
 export:showExport,download:()=>download(k),close:()=>modal.close()
 };
 actions[a]?.();
});
main.addEventListener('change',e=>{
 const t=e.target,v=t.value;
 switch(t.name){
 case 'filter':selected[view]=v;render();break;
 case 'syncClass':syncClass=v;syncId='';render();break;
 case 'syncLesson':syncId=v;render();break;
 case 'auto':commit(()=>s.auto=t.checked,t.checked?'Automatic session sync enabled':'Automatic session sync paused');break;
 case 'autoImport':commit(()=>s.autoImport=t.checked,t.checked?'Automatic attendance import enabled':'Automatic attendance import paused');break;
 case 'mark':commit(()=>setMark(s,syncId,t.dataset.user,v));break;
 }
});
document.addEventListener('keydown',e=>{
 if(modal.open||!(e.ctrlKey||e.metaKey)||e.altKey)return;
 if(e.key.toLowerCase()==='z'||e.key.toLowerCase()==='y'){
  e.preventDefault();travel(e.key.toLowerCase()==='z'&&!e.shiftKey);
 }
});
persist();render();

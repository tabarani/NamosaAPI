export const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const types={classes:'Class',teachers:'Teacher',subjects:'Subject',rooms:'Room',periods:'Period'};
export const tones=['blue','purple','mint','orange','gold','cyan','pink','red','green'];
export const uid=()=>crypto.randomUUID();
export const get=(s,type,id)=>s[type].find(x=>x.id===id);
export const name=(s,type,id)=>get(s,type,id)?.name||'';
export const slots=s=>s.periods.filter(p=>!p.break);
export const clone=o=>structuredClone(o);
export function fixture(){
 const list=(prefix,names)=>names.map((name,i)=>({id:prefix+(i+1),name}));
 const classes=list('C',['Grade 7A','Grade 7B','Grade 8A','Grade 8B']);
 const teachers=list('T',['Omar Khalid','Sara Hassan','Layla Amin','Yusuf Ali','Nadia Faris','Samir Nasser','Hana Malik','Rami Zaid','Aisha Adel']);
 const rooms=list('R',['Room 201','Room 202','Science Lab','Room 204','Room 203','ICT Lab','Art Studio','Sports Hall','Room 205']);
 const subjects=list('S',['Mathematics','English','Science','Arabic','Social Studies','Computing','Art','Physical Ed.','Islamic Studies']).map((x,i)=>({...x,tone:tones[i],icon:['math','book','flask','language','globe','monitor','palette','ball','moon'][i],teacher:teachers[i].id,room:rooms[i].id}));
 const periods=[['Period 1','07:30','08:15'],['Period 2','08:15','09:00'],['Period 3','09:00','09:45'],['Morning break','09:45','10:05',true],['Period 4','10:05','10:50'],['Period 5','10:50','11:35'],['Period 6','11:35','12:20']].map(([name,start,end,rest=false],i)=>({id:'P'+(i+1),name,start,end,break:rest}));
 const state={school:'Cedar Grove School',term:'Term 1, 2026–27',week:'2026-12-13',days:[0,1,2,3,4],classes,teachers,subjects,rooms,periods,lessons:[],moodle:{},attendance:{},classLogs:{},history:[]};
 const plan=['12341','43102','25063','60714','38150','09428'];
 const periodsOnly=slots(state);
 for(const [i,c] of classes.entries()){
  plan.forEach((row,r)=>[...row].forEach((ch,d)=>{
   let subj=Number(ch);
   if(!subj && (r+d+i)%4!==0 && i)subj=1+(r*3+d+i)%9;
   if(!subj || (i && (r*5+d+i*3)%7===0))return;
   for(let j=0;j<9;j++){
    const sub=subjects[(subj-1+i*2+j)%9];
    const lesson={id:'L'+(1+state.lessons.length),classes:c.id,teachers:sub.teacher,subjects:sub.id,rooms:sub.room,day:d,periods:periodsOnly[r].id};
    if(!conflicts(state,lesson).length){state.lessons.push(lesson);break}
   }
  }));
 }
 return state;
}
export function conflicts(s,lesson){
 const p=get(s,'periods',lesson.periods);
 if(!p)return [];
 const result=[];
 for(const other of s.lessons){
  if(other.id===lesson.id||lesson.day!==other.day)continue;
  const q=get(s,'periods',other.periods);
  if(!q||p.start>=q.end||q.start>=p.end)continue;
  for(const type of ['classes','teachers','rooms']){
   if(lesson[type]&&other[type]===lesson[type])result.push({type,other});
  }
 }
 return result;
}
export function audit(s){
 return s.lessons.flatMap(l=>conflicts(s,l).filter(c=>c.other.id>l.id).map(c=>({...c,lesson:l})));
}
export function freeSlots(s,lesson){
 const result=[];
 for(const day of [lesson.day,...s.days.filter(d=>d!==lesson.day)]){
  if(!s.days.includes(day))continue;
  for(const period of slots(s)){
   if(!conflicts(s,{...lesson,day,periods:period.id}).length)result.push({day,periods:period.id});
  }
 }
 return result;
}
export function periodError(s,p){
 if(!p.start||!p.end||p.end<=p.start)return 'End time must be later than start time.';
 const q=s.periods.find(x=>x.id!==p.id&&p.start<x.end&&p.end>x.start);
 if(q)return 'Time overlaps '+q.name+' ('+q.start+' – '+q.end+').';
 if(p.break&&s.lessons.some(l=>l.periods===p.id))return 'Move this period’s lessons before making it a break.';
 return '';
}
export function checkLesson(s,l){
 if(!s.days.includes(l.day)||!slots(s).some(p=>p.id===l.periods))return 'Choose a teaching day and lesson period.';
 if(!['classes','teachers','subjects','rooms'].every(k=>get(s,k,l[k])))return 'Select all lesson details.';
 if(conflicts(s,l).length)return 'Resolve all scheduling conflicts before saving.';
 return '';
}
export function saveLesson(s,l){
 const error=checkLesson(s,l);
 if(error)throw Error(error);
 const i=s.lessons.findIndex(x=>x.id===l.id);
 if(i===-1)s.lessons.push(l);else s.lessons[i]=l;
}
export function dateOn(s,day){
 const d=new Date(s.week+'T00:00:00Z');
 d.setUTCDate(d.getUTCDate()+day);
 return d.toISOString().slice(0,10);
}
export function ordered(s,lessons){
 return [...lessons].sort((a,b)=>a.day-b.day||s.periods.findIndex(x=>x.id===a.periods)-s.periods.findIndex(x=>x.id===b.periods)||name(s,'classes',a.classes).localeCompare(name(s,'classes',b.classes)));
}
const csvValue=value=>{
 let str=String(value??'');
 if(/^[\s]*[=+@\-]/.test(str))str="'"+str;
 return '"'+str.replaceAll('"','""')+'"';
};
export const asCsv=rows=>'\ufeff'+rows.map(row=>row.map(csvValue).join(',')).join('\r\n')+'\r\n';
export function scheduleCsv(s,lessons){
 return asCsv([['School','Term','Date','Day','Period','Start','End','Class','Subject','Teacher','Room','Lesson ID'],...ordered(s,lessons).map(l=>{
 const p=get(s,'periods',l.periods);
 return [s.school,s.term,dateOn(s,l.day),days[l.day],p.name,p.start,p.end,...['classes','subjects','teachers','rooms'].map(k=>name(s,k,l[k])),l.id];
 })]);
}

// NamosaAPI sandbox adapters. All identities and both ledgers are local fixtures.
// No credentials, network calls or imports of Gibbon's production bootstrap.
import {get,name,ordered,dateOn,audit,asCsv} from './planner.mjs';
export const codes={P:'Present',L:'Late',A:'Absent',E:'Excused'};
export const countMarks=s=>Object.keys(s.attendance).length;
export function roster(classID){
 return Array.from({length:6},(_,i)=>({gibbonPersonID:classID+'-person-'+(i+1),moodleUserID:classID+'-user-'+(i+1),alias:'Learner '+String(i+1).padStart(2,'0')}));
}
export function session(s,l){
 const p=get(s,'periods',l.periods);
 return {gibbonTTDayRowClassID:l.id,gibbonCourseClassID:l.classes+'_'+l.subjects,moodleCourseID:'course-'+l.classes+'_'+l.subjects,
 classID:l.classes,subjectID:l.subjects,teacherID:l.teachers,spaceID:l.rooms,
 date:dateOn(s,l.day),start:p.start,end:p.end,period:p.name,subject:name(s,'subjects',l.subjects),className:name(s,'classes',l.classes),teacher:name(s,'teachers',l.teachers),room:name(s,'rooms',l.rooms)};
}
export function diff(s){
 const next=ordered(s,s.lessons).map(l=>session(s,l));
 const expected=new Map(next.map(x=>[x.gibbonTTDayRowClassID,x]));
 const changes=[];
 for(const [id,after] of expected){
  const before=s.moodle[id]?.source;
  if(JSON.stringify(after)!==JSON.stringify(before))changes.push({id,op:before?'Update':'Create',before,after});
 }
 for(const [id,v] of Object.entries(s.moodle)){
  if(!expected.has(id))changes.push({id,op:'Cancel',before:v.source});
 }
 return changes;
}
export function registerKey(src){
 return JSON.stringify([src.date,src.gibbonCourseClassID,src.gibbonTTDayRowClassID]);
}
export function markKey(src,person){
 return JSON.stringify([src.date,src.gibbonCourseClassID,src.gibbonTTDayRowClassID,person]);
}
export function protectedChange(s){
 return diff(s).find(({id,before,after})=>before&&(!after||['date','start','end','gibbonCourseClassID'].some(k=>before[k]!==after[k]))&&Object.keys(s.moodle[id].marks).length);
}
export function log(s,message){
 s.history.unshift({when:new Date().toISOString(),message});
 s.history=s.history.slice(0,40);
}
export function publish(s){
 if(audit(s).length)throw Error('Resolve timetable conflicts first.');
 if(protectedChange(s))throw Error('Clear this session’s sample marks before changing it.');
 const changes=diff(s);
 for(const {id,op,after} of changes){
  if(op==='Cancel')delete s.moodle[id];
  else s.moodle[id]={moodleSessionID:'M-'+id,source:after,marks:s.moodle[id]?.marks||{}};
 }
 if(changes.length)log(s,'Moodle sessions · '+['Create','Update','Cancel'].map((op,i)=>changes.filter(x=>x.op===op).length+' '+['created','updated','cancelled'][i]).join(', '));
 return changes.length;
}
function current(s,id){
 const m=s.moodle[id];
 if(!m||diff(s).some(x=>x.id===id))throw Error('Sync this lesson to Moodle first.');
 return m;
}
export function setMark(s,id,user,code){
 const m=current(s,id);
 if(!roster(m.source.classID).some(p=>p.moodleUserID===user)||!Object.hasOwn(codes,code))throw Error('Unknown student or attendance code.');
 m.marks[user]=code;
}
export function pending(s,id){
 const m=s.moodle[id];
 if(!m)return 0;
 return roster(m.source.classID).filter(p=>m.marks[p.moodleUserID]&&m.marks[p.moodleUserID]!==s.attendance[markKey(m.source,p.gibbonPersonID)]?.code).length;
}
export function receive(s,ids){
 const staged=[],registers=new Map(),timestampTaken=new Date().toISOString();
 for(const id of new Set(ids)){
  const {source,marks,moodleSessionID}=current(s,id);
  const people=roster(source.classID);
  for(const [moodleUserID,code] of Object.entries(marks)){
   const person=people.find(p=>p.moodleUserID===moodleUserID);
   if(!person||!Object.hasOwn(codes,code))throw Error('Unmapped learner or status. No records imported.');
   const key=markKey(source,person.gibbonPersonID);
   if(s.attendance[key]?.code===code)continue;
   // Model both v29 log types, leaving actual school-specific status IDs to a future adapter.
   const register={date:source.date,gibbonCourseClassID:source.gibbonCourseClassID,gibbonTTDayRowClassID:id,gibbonPersonIDTaker:'sandbox-taker',timestampTaken};
   registers.set(registerKey(source),register);
   staged.push([key,{...register,context:'Class',gibbonPersonID:person.gibbonPersonID,moodleSessionID,moodleUserID,code,type:codes[code]}]);
  }
 }
 for(const [key,row] of registers)s.classLogs[key]=row;
 for(const [key,row] of staged)s.attendance[key]=row;
 if(staged.length)log(s,'Gibbon class attendance · '+staged.length+' mark'+(staged.length===1?'':'s')+' applied');
 return staged.length;
}
export function resetMarks(s,id){
 const m=s.moodle[id];
 if(!m)return;
 m.marks={};
 delete s.classLogs[registerKey(m.source)];
 for(const key of Object.keys(s.attendance))if(s.attendance[key].gibbonTTDayRowClassID===id)delete s.attendance[key];
 log(s,'Cleared sample attendance for '+m.source.className+' · '+m.source.subject+' · '+m.source.period);
}
export function attendanceCsv(s){
 return asCsv([['Date','Class','Subject','Period','Start','End','Moodle session','Course class','Timetable row','Person','Attendance'],...Object.values(s.attendance).map(r=>{
 const x=s.moodle[r.gibbonTTDayRowClassID].source;
 return [r.date,x.className,x.subject,x.period,x.start,x.end,r.moodleSessionID,r.gibbonCourseClassID,r.gibbonTTDayRowClassID,r.gibbonPersonID,r.type];
 })]);
}

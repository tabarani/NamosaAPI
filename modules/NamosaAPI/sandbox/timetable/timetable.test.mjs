import { test } from 'node:test';
import assert from 'node:assert/strict';
import {fixture, slots, audit, conflicts, freeSlots, checkLesson, saveLesson, dateOn, periodError, scheduleCsv, asCsv, clone} from './planner.mjs';
import {roster, session, markKey, registerKey, diff, publish, setMark, pending, receive, resetMarks, countMarks, protectedChange, attendanceCsv} from './namosa.mjs';

test('the fictional week uses valid resources, five open 7A slots and no conflicts',()=>{
 const s=fixture();
 assert.equal(s.lessons.length,101);
 assert.deepEqual(audit(s),[]);
 assert.ok(s.lessons.every(l=>!checkLesson(s,l)));
 assert.equal(s.days.length*slots(s).length-s.lessons.filter(l=>l.classes==='C1').length,5);
 assert.equal(dateOn(s,4),'2026-12-17');
 s.week='2026-12-27';
 assert.equal(dateOn(s,6),'2027-01-02');
});
test('each type of collision is detected independently including a hidden class',()=>{
 const s=fixture(),lesson=s.lessons[0];
 s.lessons=[lesson];
 for(const type of ['classes','teachers','rooms']){
  const other={...lesson,id:'test',classes:'C2',teachers:'T2',rooms:'R2',[type]:lesson[type]};
  assert.deepEqual(conflicts(s,other).map(v=>v.type),[type]);
  assert.throws(()=>saveLesson(s,other),/conflicts/);
 }
 assert.deepEqual(conflicts(s,lesson),[]);
 assert.equal(s.lessons.length,1);
});
test('an alternative slot can be saved then edited without cloning the lesson',()=>{
 const s=fixture(),copy={...s.lessons[0],id:'new',day:3,periods:'P2'};
 assert.deepEqual(conflicts(s,copy).map(v=>v.type),['teachers','rooms']);
 const available=freeSlots(s,copy);
 assert.ok(available.length>1);
 saveLesson(s,{...copy,...available[0]});
 saveLesson(s,{...copy,...available[1]});
 assert.equal(s.lessons.length,102);
 assert.deepEqual(audit(s),[]);
});
test('breaks, inactive days, missing resources and invalid ranges cannot be scheduled',()=>{
 const s=fixture(),first=s.lessons[0];
 for(const values of [{periods:'P4'},{day:6},{teachers:'not-found'},{subjects:''},{rooms:''}]){
  assert.throws(()=>saveLesson(s,{...first,...values}));
 }
 const p=s.periods[0];
 assert.match(periodError(s,{...p,end:'08:16'}),/overlaps/);
 assert.match(periodError(s,{...p,start:'09:00'}),/later/);
 assert.match(periodError(s,{...p,break:true}),/Move/);
 assert.equal(periodError(s,p),'');
});
test('time intervals catch overlaps even when period IDs differ',()=>{
 const s=fixture(),l=s.lessons[0];s.lessons=[l];
 const other={...l,id:'other',periods:'P2'};
 assert.equal(conflicts(s,other).length,0);
 s.periods[1].start='08:14';
 assert.equal(conflicts(s,other).length,3);
});
test('Moodle replica creates, updates in place, retries and cancels',()=>{
 const s=fixture();
 assert.equal(publish(s),101);
 assert.equal(publish(s),0);
 const lesson=s.lessons[0],id=lesson.id,external=s.moodle[id].moodleSessionID;
 saveLesson(s,{...lesson,...freeSlots(s,lesson).find(x=>x.day!==lesson.day)});
 assert.equal(diff(s)[0].op,'Update');
 assert.equal(publish(s),1);
 assert.equal(s.moodle[id].moodleSessionID,external);
 assert.equal(s.moodle[id].source.date,dateOn(s,s.lessons[0].day));
 s.lessons.shift();
 assert.equal(diff(s)[0].op,'Cancel');publish(s);
 assert.equal(s.moodle[id],undefined);
 assert.equal(Object.keys(s.moodle).length,100);
});
test('same learner, date and course in two periods has two distinct class logs and person marks',()=>{
 const s=fixture(),a=s.lessons[0],b={...a,id:'another',periods:'P2'};
 s.lessons=[a,b];publish(s);
 const person=roster(a.classes)[0];
 setMark(s,a.id,person.moodleUserID,'P');
 setMark(s,b.id,person.moodleUserID,'A');
 assert.equal(receive(s,[a.id,b.id,a.id]),2);
 assert.equal(countMarks(s),2);
 assert.equal(Object.keys(s.classLogs).length,2);
 assert.equal(receive(s,[a.id,b.id]),0);
 setMark(s,b.id,person.moodleUserID,'L');
 assert.equal(pending(s,b.id),1);
 assert.equal(receive(s,[b.id]),1);
 assert.equal(countMarks(s),2);
 assert.equal(pending(s,b.id),0);
 const key=l=>markKey(session(s,l),person.gibbonPersonID);
 assert.equal(s.attendance[key(a)].type,'Present');
 assert.equal(s.attendance[key(b)].type,'Late');
 assert.equal(s.attendance[key(b)].context,'Class');
 assert.equal(s.classLogs[registerKey(session(s,b))].gibbonTTDayRowClassID,b.id);
 assert.equal(attendanceCsv(s).trim().split('\r\n').length,3);
 resetMarks(s,a.id);
 assert.equal(countMarks(s),1);
 assert.equal(Object.keys(s.classLogs).length,1);
});
test('unknown mappings or a stale session cannot partially import a batch',()=>{
 const s=fixture();publish(s);
 const [a,b]=s.lessons,user=roster(a.classes)[0].moodleUserID;
 assert.throws(()=>setMark(s,a.id,'unknown','P'));
 assert.throws(()=>setMark(s,a.id,user,'?'));
 setMark(s,a.id,user,'E');
 s.moodle[b.id].marks.fake='A';
 assert.throws(()=>receive(s,[a.id,b.id]),/Unmapped/);
 assert.equal(countMarks(s),0);
 assert.deepEqual(s.classLogs,{});
 s.moodle[b.id].marks={};
 s.rooms[1].name='Renamed';
 assert.throws(()=>receive(s,[a.id,b.id]),/Sync/);
 assert.equal(countMarks(s),0);
});
test('attendance protects the session from destructive changes',()=>{
 const s=fixture(),l=s.lessons[0];publish(s);
 setMark(s,l.id,roster(l.classes)[1].moodleUserID,'A');
 const saved=clone(s);
 for(const patch of [{day:3},{classes:'C2'},{periods:'P3'},{subjects:'S3'}]){
  s.lessons[0]={...l,...patch};
  assert.equal(protectedChange(s).id,l.id);
 }
 s.lessons.shift();assert.throws(()=>publish(s),/Clear/);
 assert.deepEqual(s.moodle,saved.moodle);
 resetMarks(s,l.id);assert.equal(publish(s),1);
});
test('CSV includes all lessons and escapes delimiters, formula prefixes, quotes and Unicode',()=>{
 const s=fixture(); const csv=scheduleCsv(s,s.lessons);
 assert.equal(csv.trim().split('\r\n').length,102);
 assert.ok(csv.includes('Room 201'));
 assert.equal(asCsv([['=1+1','"A",B','اللغة العربية']]),'\ufeff"\'=1+1","""A"",B","اللغة العربية"\r\n');
});

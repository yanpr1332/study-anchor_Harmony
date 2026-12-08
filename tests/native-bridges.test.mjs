import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const base = new URL('../entry/src/main/ets/', import.meta.url);
async function harness(path, mocks) {
  const defaults = {
    '@kit.ArkTS': { util:{TextEncoder:class{encodeInto(s){return s ? new TextEncoder().encode(s) : undefined;}}} },
    '@kit.CryptoArchitectureKit': { cryptoFramework:{createMd(algorithm){
      assert.equal(algorithm,'SHA256');
      const h=createHash('sha256');
      return {updateSync(blob){h.update(blob.data);},digestSync(){return {data:new Uint8Array(h.digest())};}};
    }} },
    './ics-timezone': {
      deviceTimeZone:()=> 'Asia/Shanghai',
      ianaParts(){throw Error('Timezone adapter unavailable in floating-date fixture');},
      resolveIanaTime(year,month,day,hour,minute,second,zone){
        assert.equal(zone,'Asia/Shanghai');
        return new Date(Date.UTC(year,month-1,day,hour-8,minute,second));
      }
    }
  };
  mocks={...defaults,...mocks};
  const context = vm.createContext({Uint8Array, ArrayBuffer});
  const modules = new Map();
  async function load(path) {
    if (!modules.has(path)) {
      modules.set(path,readFile(new URL(path,base),'utf8').then(source =>
        new vm.SourceTextModule(stripTypeScriptTypes(source),{identifier:path,context})));
    }
    return modules.get(path);
  }
  const module = await load(path);
  await module.link((name,parent) => {
      if (name in mocks) return new vm.SyntheticModule(Object.keys(mocks[name]),function () {
        for (const [key,value] of Object.entries(mocks[name])) this.setExport(key,value);
      },{context});
      if (name === '../vendor/desktop/canvas-model') return load('vendor/desktop/canvas-model.ts');
      if (name === '../vendor/desktop/knowledge-search-text') return load('vendor/desktop/knowledge-search-text.ts');
      if (name === '../vendor/desktop/timed-transcript') return load('vendor/desktop/timed-transcript.ts');
      if (name === '../vendor/desktop/task-reminder-model') return load('vendor/desktop/task-reminder-model.ts');
      if (name === './TaskPrerequisites') return load('data/TaskPrerequisites.ts');
      if (name === './TaskBridge') return load('data/TaskBridge.ts');
      if (name === './WorkspaceModel') return load('data/WorkspaceModel.ts');
      if (name === '../vendor/desktop/task-csv') return load('vendor/desktop/task-csv.ts');
      if (name === './CanvasCalendar') return load('data/CanvasCalendar.ts');
      if (name === './FixedCourse') return load('data/FixedCourse.ts');
      if (name === './CalendarFocus') return load('data/CalendarFocus.ts');
      if (name === './FocusBridge') return load('data/FocusBridge.ts');
      if (name === './CalendarBridge') return load('data/CalendarBridge.ts');
      if (name === './CalendarImportPlan') return load('data/CalendarImportPlan.ts');
      if (name === '../vendor/desktop/ics-calendar') return load('vendor/desktop/ics-calendar.ts');
      if (name === './fixed-calendar-model') return load('vendor/desktop/fixed-calendar-model.ts');
      if (name === './EmailKnowledge') return load('data/EmailKnowledge.ts');
      if (name === './LatexKnowledge') return load('data/LatexKnowledge.ts');
      if (name === './HtmlKnowledge') return load('data/HtmlKnowledge.ts');
      if (name === './TranscriptBridge') return load('data/TranscriptBridge.ts');
      if (name === './planning-model') return load('vendor/desktop/planning-model.ts');
      if (name === '../vendor/desktop/local-model') return load('vendor/desktop/local-model.ts');
      if (name === '../vendor/desktop/planning-model') return load('vendor/desktop/planning-model.ts');
      if (name === './local-model') return load('vendor/desktop/local-model.ts');
      if (name === './task-reminder-model') return load('vendor/desktop/task-reminder-model.ts');
      if (name === '../vendor/desktop/fixed-calendar-model') return load('vendor/desktop/fixed-calendar-model.ts');
      throw Error('Unexpected module: '+name+' from '+parent.identifier);
  });
  await module.evaluate();
  return module.namespace;
}

async function canvas(responses) {
  let config;
  const calls=[];
  let closed=0;
  const api=await harness('data/CanvasBridge.ts', {
    '@kit.RemoteCommunicationKit':{rcp:{createSession(settings){
      config=settings;
      return {close(){closed++;},async get(url){
        calls.push(url);
        const [status,data,headers]=responses.shift();
        const text=JSON.stringify(data);
        return {statusCode:status,headers,body:new TextEncoder().encode(text).buffer,toString:()=>text};
      }};
    }}}
  });
  return {api,calls,getConfig:()=>config,getClosed:()=>closed};
}

test('reads a selected course only, suppresses redirects and returns minimally scoped assignment records', async () => {
  const c=await canvas([[200,{id:8,primary_email:'private-not-needed@example.test'}],
    [200,[{id:32,name:'合成课程'}]],
    [200,[{id:1,name:'示例',course_id:32,published:true,due_at:'2026-12-09T12:00:00Z',description:'unneeded'},
          {id:2,name:'unpublished',course_id:32,published:false},
          {id:3,name:'wrong course',course_id:33,published:true}]]]);
  const s=new c.api.CanvasReadSession('synthetic-only');
  assert.equal(c.getConfig().requestConfiguration.transfer.autoRedirect,false);
  assert.equal(c.getConfig().headers.Authorization,'Bearer synthetic-only');
  assert.equal((await s.courses()).length,1);
  await assert.rejects(s.assignments(33),/选择一门课/);
  const records=await s.assignments(32);
  assert.equal(records.length,1);
  assert.equal(records[0].sourceKey,'8:32:1');
  assert.equal(records[0].dueAt,'2026-12-09T12:00:00Z');
  assert.equal('description' in records[0],false);
  assert.equal(c.calls.length,3);
  assert.ok(c.calls.every(url=>url.startsWith('https://oc.sjtu.edu.cn/api/v1/') && !url.includes('synthetic')));
  s.close();
  assert.equal(c.getClosed(),1);
});

test('does not follow a redirect or echo credentials on an invalid response',async()=>{
  const c=await canvas([[302,{location:'https://unrelated.example/synthetic-only'}]]);
  const s=new c.api.CanvasReadSession('synthetic-only');
  await assert.rejects(s.courses(),e=>/未跟随跳转/.test(e.message) && !e.message.includes('synthetic'));
  assert.equal(c.calls.length,1);
  assert.throws(()=>new c.api.CanvasReadSession('bad\r\ninjected'));
});

async function fileHarness({fileName='sample.md',bytes=new TextEncoder().encode('# 合成笔记\n这是正文'),picked=['mock://one'],size=bytes.length}={}){
  let opens=0, closes=0, position=0;
  const api=await harness('data/SelectedText.ets', {
    '@kit.AbilityKit':{common:{}},
    '@kit.CoreFileKit':{
      picker:{DocumentSelectOptions:class{},DocumentViewPicker:class{async select(options){
        assert.equal(options.maxSelectNumber,1); return picked;
      }}},
      fileUri:{FileUri:class{get name(){return fileName;}}},
      fileIo:{OpenMode:{READ_ONLY:0},async open(uri,mode){
        assert.equal(uri,picked[0]); assert.equal(mode,0); opens++; return {fd:7};
      },async stat(){return {size,isFile:()=>true};},async read(fd,buffer){
        assert.equal(fd,7);
        const slice=bytes.subarray(position,position+buffer.byteLength);
        new Uint8Array(buffer).set(slice); position+=slice.length; return slice.length;
      },async close(){closes++;}}
    },
    '@kit.ArkTS':{util:{TextDecoder:{create:(language,options)=>({decodeToString: input=>new TextDecoder(language,options).decode(input)})}}}
  });
  return {api,opens:()=>opens,closes:()=>closes};
}

test('reads only the selected UTF-8 file and closes the descriptor',async()=>{
  const bridge=await fileHarness();
  const picked=await bridge.api.selectText({},['.md','.txt']);
  assert.equal(picked.text,'# 合成笔记\n这是正文');
  assert.equal(picked.name,'sample.md');
  assert.equal(bridge.opens(),1);
  assert.equal(bridge.closes(),1);
});

test('cancel, wrong type, oversized file and invalid UTF-8 fail without returning partial text',async()=>{
  const cancelled=await fileHarness({picked:[]});
  assert.equal(await cancelled.api.selectText({},['.md']),null);
  assert.equal(cancelled.opens(),0);
  const wrong=await fileHarness({fileName:'sample.exe'});
  await assert.rejects(wrong.api.selectText({},['.md']),/不支持/);
  assert.equal(wrong.opens(),0);
  const big=await fileHarness({size:524289});
  await assert.rejects(big.api.selectText({},['.md']),/512 KiB/);
  assert.equal(big.closes(),1);
  const invalid=await fileHarness({bytes:Uint8Array.from([0xff,0xfe])});
  await assert.rejects(invalid.api.selectText({},['.md']));
  assert.equal(invalid.closes(),1);
});

async function transcripts(){
  return harness('data/TranscriptBridge.ts',{'@kit.ArkTS':{util:{}}});
}

test('retains SRT and WebVTT timing and searchable text without interpreting tags',async()=>{
  const {knowledgeTranscript}=await transcripts();
  assert.equal(knowledgeTranscript('1\r\n00:00:01,250 --> 00:00:03,000\r\n<i>课程笔记</i>\r\n','.srt'),
    '[00:00:01.250 --> 00:00:03.000]\n课程笔记');
  assert.equal(knowledgeTranscript('WEBVTT\n\nNOTE ignored\n\ncue\n00:02.000 --> 00:09.000 align:start\nA &amp; B\n','.vtt'),
    '[00:00:02.000 --> 00:00:09.000]\nA & B');
});

test('rejects unsupported, malformed, empty or oversized subtitles without returning partial text',async()=>{
  const {knowledgeTranscript}=await transcripts();
  assert.throws(()=>knowledgeTranscript('data','.pdf'),/仅支持/);
  assert.throws(()=>knowledgeTranscript('00:03.000 --> 00:04.000\nText','.vtt'),/WEBVTT/);
  assert.throws(()=>knowledgeTranscript('1\n00:00:02,000 --> 00:00:01,000\nBackwards','.srt'),/时间码无效/);
  assert.throws(()=>knowledgeTranscript('WEBVTT\n\nNOTE no cues','.vtt'),/没有带有效时间码/);
  const large=[1,2,3].map(i=>i+'\n00:00:00,000 --> 00:00:01,000\n'+'A'.repeat(14000)).join('\n\n');
  assert.throws(()=>knowledgeTranscript(large,'.srt'),/未截断/);
});

test('follows opaque Canvas course and assignment pages, deduplicating repeated IDs',async()=>{
  const host='https://oc.sjtu.edu.cn';
  const course=host+'/api/v1/courses?page=opaque%2Bkey&per_page=100&enrollment_state=active';
  const assignment=host+'/api/v1/courses/34/assignments.json?page=cursor%2Ftail&per_page=100';
  const c=await canvas([[200,{id:8}],
    [200,[{id:32,name:'一'}],{lInK:['<'+course+'>; rel="next"']}],
    [200,[{id:32,name:'重复'},{id:34,name:'二'}]],
    [200,[{id:4,name:'A',course_id:34}],{link:'<'+assignment+'>; rel="next", <'+host+'/api/v1/courses/34/assignments?page=1>; rel="current"'}],
    [200,[{id:4,name:'重复'},{id:5,name:'B',course_id:34}]]]);
  const s=new c.api.CanvasReadSession('synthetic-only');
  assert.equal((await s.courses()).map(x=>x.id).join(','),'32,34');
  assert.equal((await s.assignments(34)).map(x=>x.sourceKey).join(','),'8:34:4,8:34:5');
  assert.equal(c.calls[2],course);
  assert.equal(c.calls[4],assignment);
});

test('blocks off-origin, wrong-endpoint, malformed and duplicate next links without requesting them',async()=>{
  const valid='https://oc.sjtu.edu.cn/api/v1/courses?page=2';
  for (const link of [
    '<https://example.test/api/v1/courses?page=2>; rel="next"',
    '<https://oc.sjtu.edu.cn/api/v1/users/self/profile?page=2>; rel="next"',
    '<'+valid+'&%61ccess_token=redacted>; rel="next"',
    '<'+valid+'>; rel="next", <'+valid+'>; rel="next"',
    '<'+valid+'>; rel="next", malformed'
  ]) {
    const c=await canvas([[200,{id:8}],[200,[],{Link:link}]]);
    const s=new c.api.CanvasReadSession('synthetic-only');
    await assert.rejects(s.courses(),/读取不完整/);
    assert.equal(c.calls.length,2);
    await assert.rejects(s.assignments(32),/请先/);
  }
});
test('stops a cycle or 8-page overflow without returning the partial collection',async()=>{
  const endpoint='https://oc.sjtu.edu.cn/api/v1/courses';
  const link=url=>({link:'<'+url+'>; rel="next"'});
  const cycle=await canvas([[200,{id:8}],[200,[],link(endpoint+'?enrollment_state=active&per_page=100')]]);
  await assert.rejects(new cycle.api.CanvasReadSession('synthetic-only').courses(),/循环/);
  assert.equal(cycle.calls.length,2);
  const limited=await canvas([[200,{id:8}],...Array.from({length:8},(_,i)=>[200,[],link(endpoint+'?page='+(i+2))])]);
  await assert.rejects(new limited.api.CanvasReadSession('synthetic-only').courses(),/8 页.*不完整/);
  assert.equal(limited.calls.length,9);
});

class FakeBackupItem {
  id=0;title='';detail='';date='';done=false;checks=0;dueMinute=-1;eventStart=-1;eventDuration=0;
  eventLocation='';eventUid='';sourceFile='';canvasKey='';priority='normal';status='todo';
}
class FakeBackupWorkspace {nextId=1;tasks=[];events=[];notes=[];cards=[];points=0;}
async function backupHarness(){
  return harness('data/StudyBackup.ts',{'./WorkspaceModel':{
    CardEvidence:class {noteId=0;noteRevision=0;excerpt='';source='';cue='';},
    Item:FakeBackupItem,Workspace:FakeBackupWorkspace,validDay:s=>/^\d{4}-\d{2}-\d{2}$/.test(s),
    cloneWorkspace:x=>JSON.parse(JSON.stringify(x))
  }});
}
const studyFixture={
  "format": "study-anchor-harmony-study-data",
  "version": 1,
  "tasks": [
    {
      "title": "SA Harmony Backup Synthetic",
      "detail": "Only a synthetic restore fixture",
      "date": "2026-12-08",
      "done": false,
      "checks": 0
    }
  ],
  "events": [],
  "notes": [
    {
      "title": "Backup text recovery test",
      "detail": "Portable note imported from a real local JSON file.",
      "date": "2026-12-08",
      "sourceFile": "fixture.txt"
    }
  ],
  "cards": []
};
test('round trips real record fields and merges with fresh IDs without changing the original',async()=>{
 const api=await backupHarness();
 const workspace=new FakeBackupWorkspace();workspace.points=12;workspace.nextId=9;
 workspace.tasks.push(Object.assign(new FakeBackupItem(),{id:8,title:'Existing',detail:'Keep me',canvasKey:'1:2:3',token:'must-not-export'}));
 const exported=JSON.stringify(api.makeStudyBackup(workspace));
 assert.ok(!exported.includes('must-not-export')&&!exported.includes('points'));
 assert.equal(api.readStudyBackup(exported).tasks[0].canvasKey,'1:2:3');
 const draft=api.readStudyBackup(JSON.stringify(studyFixture));
 const merged=api.mergeStudyBackup(workspace,draft);
 assert.equal(workspace.tasks.length,1);
 assert.equal(merged.added,2);
 assert.equal(merged.data.tasks[1].id,9);
 assert.equal(merged.data.points,12);
 assert.equal(merged.data.tasks[0].detail,'Keep me');
 assert.equal(api.mergeStudyBackup(merged.data,draft).added,0);
});
test('rejects incompatible version and malformed rows; a capacity failure leaves source unchanged',async()=>{
 const api=await backupHarness();
 assert.throws(()=>api.readStudyBackup(JSON.stringify({...studyFixture,version:99})),/未导入/);
 assert.throws(()=>api.readStudyBackup(JSON.stringify({...studyFixture,version:2})),/待办依赖/);
 assert.throws(()=>api.readStudyBackup(JSON.stringify({...studyFixture,notes:[{title:'bad',date:'2026-12-08',detail:'x',sourceFile:'../a'}]})),/未导入/);
 const data=new FakeBackupWorkspace();
 data.tasks=Array.from({length:300},(_,i)=>Object.assign(new FakeBackupItem(),{id:i+1,title:'Existing '+i}));
 const draft=api.readStudyBackup(JSON.stringify(studyFixture));
 assert.throws(()=>api.mergeStudyBackup(data,draft),/容量不足/);
 assert.equal(data.tasks.length,300);
 assert.equal(data.notes.length,0);
});

async function reminderHarness(){
  return harness('data/DeadlineBridge.ts',{'../vendor/desktop/planning-model':{
    validCivilDay: day=>/^2026-12-(?:07|08|09|10)$/.test(day)
  }});
}
test('uses precise local deadlines, excludes completed tasks and never guesses an invalid minute',async()=>{
 const api=await reminderHarness();
 assert.equal(api.toDueMinute('2026-12-08','00:05'),5);
 assert.equal(api.dueTimeLabel(5),'00:05');
 assert.equal(api.toDueMinute('2026-12-08',''),-1);
 assert.throws(()=>api.toDueMinute('2026-12-08','24:00'),/HH:mm/);
 assert.throws(()=>api.toDueMinute('','13:05'),/日期/);
 const now=new Date('2026-12-08T12:00:00').getTime();
 const different=[
   {id:1,title:'soon',date:'2026-12-08',dueMinute:730},
   {id:2,title:'past',date:'2026-12-08',dueMinute:500},
   {id:3,title:'completed',date:'2026-12-08',dueMinute:500,done:true},
   {id:4,title:'untimed',date:'2026-12-08',dueMinute:-1},
   {id:5,title:'later',date:'2026-12-10',dueMinute:120},
   {id:6,title:'now',date:'2026-12-08',dueMinute:720}
 ];
 const due=api.pendingDeadlines(different,now,'2026-12-08');
 assert.equal(due.map(x=>x.id).join(','),'2,6,1,4');
 assert.match(due[2].label,/15 分钟/);
 assert.match(due[3].label,/未设时间/);
});

async function icsPlanHarness(){
  return harness('data/CalendarImportPlan.ts',{'./WorkspaceModel':{
    Item:FakeBackupItem,Workspace:FakeBackupWorkspace,cloneWorkspace:x=>JSON.parse(JSON.stringify(x)),
    newItem:(data,title,detail,date)=>Object.assign(new FakeBackupItem(),{id:data.nextId++,title,detail,date})
  }});
}
test('isolates calendar duplicates, new records and conflicts; only copies when explicitly selected',async()=>{
  const api=await icsPlanHarness();
  const data=Object.assign(new FakeBackupWorkspace(),{events:[Object.assign(new FakeBackupItem(),
    {id:8,title:'Original',date:'2026-12-08',eventStart:540,eventDuration:60,eventUid:'source1'})],nextId:9});
  const changed={uid:'source1',replaces:'',series:'',day:'2026-12-08',start:660,duration:60,title:'Changed',location:'',notes:''};
  const extra={...changed,uid:'source2',title:'New'};
  const review=api.compareCalendar(data.events,[changed,extra]);
  assert.equal(review.map(r=>r.kind).join(','),'conflict,new');
  const safe=api.applyCalendar(data,review,[]);
  assert.equal(safe.added,1);
  assert.equal(safe.data.events[0].title,'Original');
  const copied=api.applyCalendar(data,review,['source1']);
  assert.equal(copied.copies,1);
  assert.equal(copied.data.events[1].eventUid,'');
  assert.equal(api.compareCalendar(copied.data.events,[changed])[0].kind,'duplicate');
  const series={...changed,uid:'source1#20261208',series:'source1'};
  assert.equal(api.compareCalendar(data.events,[series])[0].canCopy,false);
  data.events[0].title='Edited after preview';
  assert.throws(()=>api.applyCalendar(data,review,[]),/重新预览/);
});
test('rejects cancellation invitations and folded cancellation properties',async()=>{
  const api=await icsPlanHarness();
  assert.throws(()=>api.ensureNoCalendarCancellation('BEGIN:VCALENDAR\r\nMETHOD:CANCEL\r\nEND:VCALENDAR'),/取消指令/);
  assert.throws(()=>api.ensureNoCalendarCancellation('STATUS:CAN\r\n CELLED'),/取消指令/);
  api.ensureNoCalendarCancellation('DESCRIPTION:STATUS:CANCELLED');
});

test('knowledge citation returns a matching original excerpt, source name, and the correct cue',async()=>{
 const api=await harness('data/KnowledgeEvidence.ts',{'@kit.ArkTS':{util:{}}});
 const note={id:2,title:'Lecture',sourceFile:'lecture.VTT',detail:'[00:00:01.000 --> 00:00:02.000]\nEarly text\n\n'+
   '[00:00:25.000 --> 00:00:30.000]\n'+'前'.repeat(380)+' Late-target clue'};
 const [hit]=api.findKnowledgeEvidence([note],'late target');
 assert.match(hit.excerpt,/Late-target clue/);
 assert.doesNotMatch(hit.excerpt,/Early text/);
 assert.equal(hit.cue,'[00:00:25.000 --> 00:00:30.000]');
 assert.match(api.evidenceAnswer(hit),/来源：lecture.VTT/);
 const untimed=api.findKnowledgeEvidence([{...note,sourceFile:'lecture.txt'}],'late target')[0];
 assert.equal(untimed.cue,'');
 assert.equal(api.findKnowledgeEvidence([note],'lecture.vtt')[0].label,'文件名匹配');
 assert.equal(api.findKnowledgeEvidence([note],'???').length,0);
});

test('batch planning preserves names and timestamps and skips exact duplicates atomically',async()=>{
 const api=await harness('data/KnowledgeBatch.ts',{'@kit.ArkTS':{util:{}},'./WorkspaceModel':{
   Item:FakeBackupItem,Workspace:FakeBackupWorkspace,cloneWorkspace:x=>JSON.parse(JSON.stringify(x)),
   newItem:(data,title,detail,date)=>Object.assign(new FakeBackupItem(),{id:data.nextId++,title,detail,date})
 }});
 const data=new FakeBackupWorkspace();
 data.notes=[Object.assign(new FakeBackupItem(),{id:1,detail:'already known',sourceFile:'old.txt'})];data.nextId=2;
 const files=[api.prepareKnowledge('dup.md','.md','already known'),api.prepareKnowledge('new.md','.md','# Exact text'),
   api.prepareKnowledge('clip.srt','.srt','1\n00:00:15,250 --> 00:00:19,000\nExact caption')];
 const plan=api.planKnowledgeBatch(data,files,'2026-12-08');
 assert.equal(data.notes.length,1);
 assert.equal(plan.accepted,2);
 assert.equal(plan.duplicates,1);
 assert.deepEqual(Array.from(plan.data.notes,x=>x.sourceFile),['new.md','clip.srt','old.txt']);
 assert.match(plan.data.notes[1].detail,/00:00:15.250 --> 00:00:19.000/);
 assert.equal(api.planKnowledgeBatch(plan.data,files,'2026-12-08').accepted,0);
 assert.throws(()=>api.prepareKnowledge('bad.srt','.srt','not a subtitle'));
 assert.throws(()=>api.planKnowledgeBatch(data,Array.from({length:9},()=>files[1]),'2026-12-08'),/1 到 8/);
});

test('document picker multi-select closes every read and never returns a partially read batch',async()=>{
 const completed=[];
 const files={'one.md':'# One','two.txt':'Two'};
 const util={TextDecoder:{create:(lang,opts)=>({decodeToString: bytes=>new TextDecoder(lang,opts).decode(bytes)})}};
 let order=['one.md','two.txt'];
 const permission={'@kit.AbilityKit':{common:{}},'@kit.ArkTS':{util},'@kit.CoreFileKit':{
   picker:{DocumentSelectOptions:class{},DocumentViewPicker:class{async select(options){
     assert.equal(options.maxSelectNumber,8);return order;
   }}},
   fileUri:{FileUri:class{constructor(uri){this.name=uri;}}},
   fileIo:{OpenMode:{READ_ONLY:0},
     async open(name){if(!(name in files))throw Error('missing');return {fd:{name,off:0}};},
     async stat(fd){return {size:files[fd.name].length,isFile:()=>true};},
     async read(fd,buf){
       const s=files[fd.name];const b=new TextEncoder().encode(s.slice(fd.off,fd.off+buf.byteLength));
       new Uint8Array(buf).set(b);fd.off+=b.length;return b.length;
     },
     async close(file){completed.push(file.fd.name);}
   }
 }};
 const api=await harness('data/SelectedText.ets',permission);
 assert.equal((await api.selectTexts({},['.md','.txt'],8)).map(f=>f.text).join(','),'# One,Two');
 assert.deepEqual(completed,['one.md','two.txt']);
 order=['one.md','bad.txt'];
 await assert.rejects(api.selectTexts({},['.md','.txt'],8),/bad.txt.*整批未导入/);
 assert.deepEqual(completed,['one.md','two.txt','one.md']);
});

test('only fetches listed, published Canvas course pages by numeric id; strips markup to inert text',async()=>{
  const c=await canvas([[200,{id:8}],[200,[{id:32,name:'English'},{id:33,name:'Art'}]],
    [200,[{page_id:7,title:'Agenda',published:true,html_url:'https://outside.example/ignore'},
      {page_id:8,title:'Draft',published:false},{page_id:9,title:'Locked',published:true,locked_for_user:true}]],
    [200,{page_id:7,title:'Agenda',published:true,body:'<h2>Exam &amp; Study</h2><script>evil</script><img src="https://outside.example/pixel"><p>Chapter 2</p>'}]]);
  const s=new c.api.CanvasReadSession('synthetic-only');await s.courses();
  assert.equal((await s.pages(32)).map(x=>x.id).join(','),'7');
  await assert.rejects(s.readPage(33,7),/请先/);
  await assert.rejects(s.readPage(32,8),/请先/);
  const note=await s.readPage(32,7);
  assert.equal(note.text,'Exam & Study Chapter 2');
  assert.equal(note.source,'https://oc.sjtu.edu.cn/api/v1/courses/32/pages/page_id:7');
  assert.equal(c.calls.length,4);
  assert.ok(c.calls.every(x=>x.startsWith('https://oc.sjtu.edu.cn/api/v1/')));
});
test('rejects changed Canvas identity, unpublished detail and a redirected content request',async()=>{
  for (const response of [
    [200,{page_id:8,title:'Wrong',published:true,body:'<p>Not selected</p>'}],
    [200,{page_id:7,title:'Draft',published:false,body:'<p>Not published</p>'}],
    [302,{location:'https://outside.example/not-allowed'}]
  ]) {
    const c=await canvas([[200,{id:8}],[200,[{id:32,name:'English'}]],[200,[{page_id:7,title:'Page',published:true}]],response]);
    const s=new c.api.CanvasReadSession('synthetic-only');await s.courses();await s.pages(32);
    await assert.rejects(s.readPage(32,7),/未导入|未跟随跳转/);
    assert.equal(c.calls.length,4);
  }
});

test('preserves Canvas provenance in local study backup without accepting arbitrary external links',async()=>{
 const api=await backupHarness();
 const src='https://oc.sjtu.edu.cn/api/v1/courses/32/pages/page_id:7';
 const backup={...studyFixture,notes:[{title:'Canvas passage',detail:'Read and learn',date:'2026-12-08',sourceWeb:src}]};
 const restored=api.readStudyBackup(JSON.stringify(backup));
 assert.equal(restored.notes[0].sourceWeb,src);
 assert.throws(()=>api.readStudyBackup(JSON.stringify({...backup,notes:[{...backup.notes[0],sourceWeb:'https://unknown.example/x'}]})),/未导入/);
});

async function plannerHarness(){
 return harness('data/LocalPlanner.ts',{'./WorkspaceModel':{
   Item:FakeBackupItem,Workspace:FakeBackupWorkspace,cloneWorkspace:x=>JSON.parse(JSON.stringify(x)),
   validDay:s=>/^2026-12-(?:08|09|10|11)$/.test(s),
   dayKey:d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),
   shiftDay:(d,n)=>'2026-12-'+String(Number(d.slice(-2))+n).padStart(2,'0'),
   newItem:(data,title,detail,date)=>Object.assign(new FakeBackupItem(),{id:data.nextId++,title,detail,date})
 }});
}
test('uses real calendar busy windows and commits only complete plans without changing tasks',async()=>{
 const api=await plannerHarness();
 const ws=Object.assign(new FakeBackupWorkspace(),{nextId:3,
   tasks:[{id:1,title:'Plan QA',date:'2026-12-08',dueMinute:1260,status:'todo',done:false}],
   events:[{id:2,title:'Class',date:'2026-12-08',eventStart:1140,eventDuration:60}]});
 const now=new Date('2026-12-08T17:59:00').getTime();
 const draft=api.previewLocalPlan(ws,[1],1080,1260,120,now);
 assert.equal(draft.blocks.map(x=>x.startMinute+':'+x.durationMinutes).join(','),'1080:60,1200:60');
 assert.equal(ws.events.length,1);
 const confirmed=api.commitLocalPlan(ws,draft,[1],1080,1260,120,now);
 assert.equal(confirmed.events.length,3);
 assert.equal(confirmed.tasks[0].dueMinute,1260);
 assert.equal(api.eligibleLocalPlan(confirmed).length,0);
 ws.events[0].eventDuration=75;
 assert.throws(()=>api.commitLocalPlan(ws,draft,[1],1080,1260,120,now),/重新预览/);
 assert.equal(api.previewLocalPlan(ws,[1],1080,1260,120,now).skipped.length,1);
});

test('exports the original desktop CSV schema with details, formula protection and no Canvas data',async()=>{
  const mocks={ '@kit.ArkTS': { util: { TextEncoder: class { encodeInto(s){return new TextEncoder().encode(s);} } } } };
  const api=await harness('data/TaskBridge.ts',mocks);
  const rows=[{title:'=SUM(1,2)',detail:'首行,含"引号"\n第二行',date:'2026-12-08',dueMinute:5,
    priority:'high',status:'deferred',done:false},
    {title:"'独立任务",detail:'+示例',date:'',dueMinute:-1,status:'todo',done:true},
    {title:'Synthetic Canvas only',detail:'private course',canvasKey:'account:course:assignment'}];
  const result=api.makeTaskFile(rows);
  assert.equal(result.count,2);
  assert.equal(result.excluded,1);
  assert.ok(result.csv.startsWith('\ufefftitle,description,due_date,due_time,priority,status\r\n'));
  assert.ok(result.csv.includes('"\'=SUM(1,2)"'));
  assert.ok(!result.csv.includes('Synthetic Canvas') && !result.csv.includes('account:course'));
  const parsed=api.readPortableTasks(result.csv);
  assert.equal(parsed[0].title,rows[0].title);
  assert.equal(parsed[0].description,rows[0].detail);
  assert.equal(parsed[0].dueMinute,5);
  assert.equal(parsed[0].status,'deferred');
  assert.equal(parsed[0].priority,'high');
  assert.equal(parsed[1].title,rows[1].title);
  assert.equal(parsed[1].status,'completed');
  assert.ok(api.samePortableTask({...rows[1],detail:rows[1].detail},parsed[1]));
  assert.ok(!api.samePortableTask({...rows[1],canvasKey:'account:course:assignment'},parsed[1]));
  assert.throws(()=>api.makeTaskFile(rows.slice(2)),/没有可导出/);
  assert.throws(()=>api.makeTaskFile(Array(201).fill(rows[0])),/200/);
  assert.throws(()=>api.makeTaskFile([{...rows[0],date:'2026-02-30'}]),/无效/);
});

test('calendar snapshot round trips desktop ICS fields with private UID removed and exact duplicates skipped',async()=>{
  const api=await harness('data/CalendarBridge.ts',{});
  const plan=await harness('data/CalendarImportPlan.ts',{});
  const timed={id:42,title:'收尾,复习;复盘',date:'2026-12-31',eventStart:1410,eventDuration:30,
    eventLocation:'室内 A',detail:'合成课程资料'.repeat(21)+'\n下一行 \\ literal',eventUid:'student-private-source@example.test'};
  const whole={id:43,title:'全天',date:'2027-01-01',eventStart:0,eventDuration:1440,
    detail:'',eventLocation:'',eventUid:'another-secret'};
  const file=api.makeCalendarFile([timed,whole]);
  assert.equal(file.count,2);
  assert.ok(!file.text.includes(timed.eventUid) && !file.text.includes(whole.eventUid));
  assert.match(file.text,/DTEND:20270101T000000/);
  assert.match(file.text,/DTEND;VALUE=DATE:20270102/);
  assert.ok(file.text.split('\r\n').every(x=>new TextEncoder().encode(x).length<=75));
  const decoded=api.readCalendar(file.text);
  assert.equal(decoded[0].notes,timed.detail);
  assert.equal(decoded[0].location,'室内 A');
  assert.equal(decoded[1].duration,1440);
  assert.match(decoded[0].uid,/^sa-harmony-snapshot-[0-9a-f]{64}@ate\.local$/);
  assert.equal(api.readCalendar(api.makeCalendarFile([timed,whole]).text)[0].uid,decoded[0].uid);
  const old=new FakeBackupWorkspace();
  old.events=[timed,whole];
  const reviewed=plan.compareCalendar(old.events,decoded);
  assert.equal(reviewed.map(x=>x.kind).join(','),'duplicate,duplicate');
  assert.equal(plan.applyCalendar(old,reviewed,[]).added,0);
  assert.throws(()=>api.makeCalendarFile([]),/没有可导出/);
  assert.throws(()=>api.makeCalendarFile(Array(251).fill(timed)),/250/);
  assert.throws(()=>api.makeCalendarFile([{...timed,title:'A\rDESCRIPTION:injected'}]),/不兼容/);
});

const moduleFixture={id:17,name:'合成周模块',state:'started',workflow_state:'active'};
const modulePage={id:90,module_id:17,type:'Page',title:'第一章',page_url:'first-page',
  url:'https://should-not-be-used.example/file',content_details:{locked_for_user:false}};
const pageDirectory={page_id:51,url:'first-page',title:'第一章',published:true};
const mockCourse=[200,[{id:32,name:'合成课程'}]];
const mockProfile=[200,{id:8}];

test('module pages use only selected module, intersect published pages, and keep numeric provenance',async()=>{
  const link='<https://oc.sjtu.edu.cn/api/v1/courses/32/modules?page=2>; rel="next"';
  const c=await canvas([mockProfile,mockCourse,[200,[{id:18,name:'未发布',published:false}],{Link:link}],
    [200,[moduleFixture,{id:19,name:'未来',published:true,unlock_at:'2099-01-01T10:00:00Z'},
      {id:20,name:'锁定',published:true,state:'locked'}]],[200,moduleFixture],
    [200,[modulePage,{...modulePage,id:91,module_id:99},{...modulePage,id:92,course_id:99},
      {...modulePage,id:93,published:false},{...modulePage,id:94,type:'File'},{...modulePage,id:95,content_details:{locked_for_user:true}},
      {...modulePage,id:96,content_details:{unlock_at:'invalid'}}]],
    [200,[pageDirectory,{...pageDirectory,page_id:99,course_id:22}]],
    [200,moduleFixture],[200,[modulePage]],
    [200,{...pageDirectory,body:'<p>合成正文</p><img src="https://unrelated.example/p.png"><script>bad()</script>'}]]);
  const session=new c.api.CanvasReadSession('synthetic-only');
  await session.courses();
  await assert.rejects(session.modules(99),/本人课程/);
  const modules=await session.modules(32);
  assert.equal(modules.map(x=>x.id).join(','),'17');
  await assert.rejects(session.modulePages(32,18),/可读模块/);
  const pages=await session.modulePages(32,17);
  assert.equal(pages.map(x=>x.itemId).join(','),'90');
  assert.equal(pages[0].pageId,51);
  await assert.rejects(session.readModulePage(32,17,91),/当前模块/);
  pages[0].pageId=987;
  const note=await session.readModulePage(32,17,90);
  assert.equal(note.text,'合成正文');
  assert.equal(note.source,'https://oc.sjtu.edu.cn/api/v1/courses/32/pages/page_id:51');
  assert.ok(c.calls.every(url=>url.startsWith('https://oc.sjtu.edu.cn/') && !url.includes('should-not-be-used')));
  assert.equal(c.calls.filter(url=>url.endsWith('/page_id:51')).length,1);
});

test('module read rejects a relocked or changed item and cannot be redirected to another module',async()=>{
  const c=await canvas([mockProfile,mockCourse,[200,[moduleFixture]],[200,moduleFixture],
    [200,[modulePage]],[200,[pageDirectory]], [200,moduleFixture],
    [200,[{...modulePage,content_details:{lock_at:'2000-01-01T00:00:00Z'}}]],
    [200,moduleFixture],[200,[],{link:'<https://oc.sjtu.edu.cn/api/v1/courses/32/modules/18/items?page=2>; rel=next'}]]);
  const s=new c.api.CanvasReadSession('synthetic-only');
  await s.courses(); await s.modules(32); await s.modulePages(32,17);
  await assert.rejects(s.readModulePage(32,17,90),/已锁定/);
  await assert.rejects(s.readModulePage(32,17,90),/分页/);
  assert.ok(c.calls.every(url=>!url.includes('/modules/18/') && !url.includes('/page_id:')));
});

test('sequential modules require positive unlock evidence and re-check a module before loading items',async()=>{
  const ordered={...moduleFixture,require_sequential_progress:true};
  const c=await canvas([mockProfile,mockCourse,[200,[ordered]],[200,ordered],
    [200,[{...modulePage,content_details:{}}]], [200,{...ordered,state:'locked'}]]);
  const s=new c.api.CanvasReadSession('synthetic-only');
  await s.courses(); await s.modules(32);
  assert.equal((await s.modulePages(32,17)).length,0);
  await assert.rejects(s.modulePages(32,17),/模块已锁定/);
  assert.equal(c.calls.filter(url=>url.includes('/items')).length,1);
});

test('uses desktop task labels and validation, while status and priority survive a CSV round trip',async()=>{
  const api=await harness('data/TaskBridge.ts',{});
  const draft=api.taskInput('合成待办','多行备注','2026-12-08',1439,'high');
  assert.equal(draft.priority,'high');
  assert.equal(draft.dueMinute,1439);
  assert.throws(()=>api.taskInput('合成','','',45,'high'));
  assert.throws(()=>api.taskInput('合成','','',-1,'invalid'));
  assert.equal(api.taskStatusLabel('in_progress'),'进行中');
  assert.equal(api.taskPriorityLabel('high'),'高');
  const task={id:1,title:draft.title,detail:draft.description,date:draft.date,dueMinute:draft.dueMinute,
    priority:draft.priority,status:'todo',done:false,checks:0};
  const ws={points:2};
  api.setTaskStatus(ws,task,'deferred');
  assert.equal(api.taskIsActive(task),false);
  api.setTaskStatus(ws,task,'cancelled');
  assert.equal(api.taskIsActive(task),false);
  api.setTaskStatus(ws,task,'in_progress');
  assert.equal(api.taskIsActive(task),true);
  const round=api.readPortableTasks(api.makeTaskFile([task]).csv)[0];
  assert.equal(round.priority,'high'); assert.equal(round.status,'in_progress');
  assert.equal(round.dueMinute,1439);
  api.setTaskStatus(ws,task,'completed');
  assert.equal(ws.points,3);
  api.setTaskStatus(ws,task,'todo'); api.setTaskStatus(ws,task,'completed');
  assert.equal(ws.points,3);
  const legacy={...task,done:true,status:'todo',checks:0,canvasKey:'synthetic-account:course:assignment'};
  assert.equal(api.effectiveTaskStatus(legacy),'completed');
  api.setTaskStatus(ws,legacy,'todo'); api.setTaskStatus(ws,legacy,'completed');
  assert.equal(ws.points,3);
  assert.equal(legacy.canvasKey,'synthetic-account:course:assignment');
});

test('paused and cancelled tasks are excluded from deadline notices and rule plans until reactivated',async()=>{
  const deadline=await harness('data/DeadlineBridge.ts',{});
  const planner=await harness('data/LocalPlanner.ts',{});
  const rows=[
    {id:1,title:'取消',date:'2026-12-08',dueMinute:900,status:'cancelled',done:false},
    {id:2,title:'延期',date:'2026-12-08',dueMinute:900,status:'deferred',done:false},
    {id:3,title:'进行中',date:'2026-12-08',dueMinute:900,status:'in_progress',done:false},
    {id:4,title:'已完成',date:'2026-12-08',dueMinute:900,status:'completed',done:false}
  ];
  const data={tasks:rows,events:[]};
  const now=new Date('2026-12-08T13:00:00').getTime();
  assert.equal(deadline.pendingDeadlines(rows,now,'2026-12-08').map(r=>r.id).join(','),'3');
  assert.equal(planner.eligibleLocalPlan(data).map(r=>r.id).join(','),'3');
  rows[1].status='todo';
  assert.equal(deadline.pendingDeadlines(rows,now,'2026-12-08').map(r=>r.id).join(','),'2,3');
  assert.equal(planner.eligibleLocalPlan(data).map(r=>r.id).join(','),'2,3');
});

test('focus resumes after JSON reload and posts a linked completion only once',async()=>{
  const f=await harness('data/FocusBridge.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();
  const task=m.newItem(w,'Synthetic pending task','','');
  w.tasks.push(task);
  const now=Date.UTC(2026,11,8,10);
  f.armFocus(w,1,task.id,now);
  const next=JSON.parse(JSON.stringify(w));
  assert.equal(f.settleFocus(next,now+59999,false),null);
  const entry=f.settleFocus(next,now+78000,false);
  assert.equal(entry.focusTaskId,task.id);
  assert.equal(entry.focusOutcome,'completed');
  assert.equal(entry.focusStartedAt,now);
  assert.equal(entry.focusEndedAt,now+60000);
  assert.equal(entry.focusElapsedSeconds,60);
  assert.equal(next.points,1);
  assert.equal(next.tasks[0].done,false);
  assert.equal(f.settleFocus(next,now+90000,false),null);
  assert.equal(next.sessions.length,1);
  assert.equal(next.points,1);
});

test('focus early exit has bounded elapsed time and no reward; legacy sessions remain readable',async()=>{
  const f=await harness('data/FocusBridge.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();
  w.points=3;
  const task=m.newItem(w,'Not eligible','','');
  task.status='deferred';
  w.tasks.push(task);
  const now=Date.UTC(2026,11,8,10);
  assert.throws(()=>f.armFocus(w,1,task.id,now),/待办/);
  f.armFocus(w,1,0,now);
  assert.throws(()=>f.armFocus(w,1,0,now));
  assert.equal(f.settleFocus(w,now+12345,true).focusElapsedSeconds,12);
  assert.equal(w.sessions[0].focusOutcome,'manual');
  assert.equal(w.points,3);
  assert.equal(f.focusTaskTitle(w.tasks,326),'待办已移除');
  const old=m.newItem(w,'专注 1 分钟','','2026-12-07');
  w.sessions.push(old);
  assert.match(f.focusHistoryLine(old),/旧记录/);
  w.focusEnd=now+60000;w.focusMinutes=1;
  const recovered=f.settleFocus(w,now+60500,false);
  assert.equal(recovered.focusStartedAt,undefined);
  assert.equal(recovered.done,true);
  assert.equal(w.points,4);
  assert.ok(w.sessions.some(s=>s.id===old.id));
  f.armFocus(w,1,0,now+120000);
  assert.equal(f.settleFocus(w,now+119999,true).focusElapsedSeconds,0);
  assert.equal(w.points,4);
});

test('local prerequisites reject self, duplicate, indirect cycle and oversized graph edits',async()=>{
  const f=await harness('data/TaskPrerequisites.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();
  for(let i=0;i<15;i++) w.tasks.push(m.newItem(w,'Synthetic '+i,'',''));
  const [a,b,c]=w.tasks;
  assert.throws(()=>f.appendPrerequisite(w.tasks,a.id,[],a.id),/循环/);
  a.prerequisiteIds=f.appendPrerequisite(w.tasks,a.id,[],b.id);
  b.prerequisiteIds=f.appendPrerequisite(w.tasks,b.id,[],c.id);
  assert.throws(()=>f.appendPrerequisite(w.tasks,c.id,[],a.id),/循环/);
  assert.throws(()=>f.appendPrerequisite(w.tasks,a.id,a.prerequisiteIds,b.id),/已添加/);
  assert.throws(()=>f.appendPrerequisite(w.tasks,a.id,w.tasks.slice(1,13).map(r=>r.id),14),/12/);
  assert.equal(f.prerequisitesReady(w.tasks,a),false);
  assert.equal(f.prerequisitesReady(w.tasks,c),true);
});

test('local planner unlocks only after the direct prerequisite is complete, then fails closed on stale or missing data',async()=>{
  const f=await harness('data/TaskPrerequisites.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const p=await harness('data/LocalPlanner.ts',{});
  const w=new m.Workspace(), now=new Date(2026,11,8,8).getTime();
  const old=m.newItem(w,'Existing untouched event','','2026-12-08');
  old.eventStart=600;old.eventDuration=30;w.events.push(old);
  const a=m.newItem(w,'Dependent','','2026-12-08'),b=m.newItem(w,'Prerequisite','','');
  w.tasks.push(a,b);
  a.prerequisiteIds=f.appendPrerequisite(w.tasks,a.id,[],b.id);
  assert.ok(!p.eligibleLocalPlan(w).some(r=>r.id===a.id));
  assert.throws(()=>p.previewLocalPlan(w,[a.id],540,660,30,now),/前置/);
  b.status='completed';
  const draft=p.previewLocalPlan(w,[a.id],540,660,30,now);
  assert.ok(draft.blocks.length>0);
  const saved=p.commitLocalPlan(w,draft,[a.id],540,660,30,now);
  assert.equal(saved.events[0].id,old.id);
  assert.equal(saved.tasks[0].done,false);
  b.status='todo';
  assert.throws(()=>p.commitLocalPlan(w,draft,[a.id],540,660,30,now),/前置/);
  w.tasks.pop();
  assert.match(f.prerequisiteLabel(w.tasks,b.id),/不可用/);
  assert.equal(f.prerequisitesReady(w.tasks,a),false);
  assert.equal(w.events.length,1);
});

test('review rescheduling preserves streak and legacy fields, and rejects stale version and past dates',async()=>{
  const r=await harness('data/ReviewSchedule.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(),c=m.newItem(w,'Review fixture','Real local text','2026-12-30');
  c.checks=4;
  r.moveReview(c,0,'2027-01-01','2026-12-31');
  assert.equal(c.checks,4);assert.equal(c.detail,'Real local text');assert.equal(c.lastReviewDay,undefined);
  assert.equal(r.isCardDue(c,'2026-12-31'),false);
  assert.throws(()=>r.moveReview(c,0,'2026-12-31','2026-12-31'),/变化/);
  assert.throws(()=>r.moveReview(c,1,'2026-12-30','2026-12-31'),/今天/);
  assert.throws(()=>r.moveReview(c,1,'2027-02-30','2026-12-31'),/今天/);
  r.moveReview(c,1,'2026-12-31','2026-12-31');
  assert.equal(r.isCardDue(c,'2026-12-31'),true);
});

test('graded cards cannot return to the same day and preserve the marker through learning backup',async()=>{
  const r=await harness('data/ReviewSchedule.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const b=await harness('data/StudyBackup.ts',{});
  const w=new m.Workspace(),c=m.newItem(w,'Review fixture','Synthetic answer','2026-12-31');
  c.checks=1;w.cards.push(c);
  r.gradeReview(c,0,true,'2026-12-31');
  assert.equal(c.date,'2027-01-02');assert.equal(c.checks,2);
  assert.throws(()=>r.moveReview(c,1,'2026-12-31','2026-12-31'),/已评分/);
  assert.throws(()=>r.gradeReview(c,1,false,'2026-12-31'),/已评分|未到期/);
  r.moveReview(c,1,'2027-01-01','2026-12-31');
  const restored=b.mergeStudyBackup(new m.Workspace(),b.readStudyBackup(JSON.stringify(b.makeStudyBackup(w)))).data.cards[0];
  assert.equal(restored.lastReviewDay,'2026-12-31');assert.equal(restored.checks,2);
  assert.equal(r.reviewRevision(restored),0);
  assert.equal(r.isCardDue(restored,'2027-01-01'),true);
  r.gradeReview(restored,0,false,'2027-01-01');
  assert.equal(restored.checks,0);assert.equal(restored.date,'2027-01-02');
});

test('virtual reward confirmation atomically checks points and stores an immutable receipt',async()=>{
  const api=await harness('data/VirtualRewards.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();w.points=3;
  assert.throws(()=>api.quoteReward(w,0),/积分不足/);
  api.saveRewardOffer(w,0,0,'Hydration break','Synthetic fixture','2');
  const offer=w.rewardCatalog[0],quote=api.quoteReward(w,offer.id),now=Date.UTC(2026,11,8,10);
  const copy=JSON.parse(JSON.stringify(w));
  const got=api.commitReward(copy,quote,now);
  assert.equal(copy.points,1);assert.equal(got.rewardCost,2);assert.equal(got.rewardRedeemedAt,now);
  assert.equal(api.commitReward(copy,quote,now+1000).id,got.id);assert.equal(copy.points,1);
  assert.throws(()=>api.commitReward(copy,{...quote,rewardId:0},now),/旧兑换/);
  api.saveRewardOffer(copy,offer.id,1,'New title','', '1');
  assert.equal(copy.rewards[0].title,'Hydration break');assert.equal(copy.rewards[0].rewardCost,2);
  const another=api.quoteReward(copy,offer.id);
  api.toggleRewardOffer(copy,offer.id,2);
  assert.throws(()=>api.commitReward(copy,another,now),/不再可用/);
  assert.equal(copy.points,1);
});

test('virtual reward rejects invalid amounts, stale quotes, and two spends from one confirmation',async()=>{
  const api=await harness('data/VirtualRewards.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();w.points=5;
  assert.throws(()=>api.saveRewardOffer(w,0,0,'x','', '01'),/有效/);
  assert.throws(()=>api.saveRewardOffer(w,0,0,'x','', '1000001'),/有效/);
  api.saveRewardOffer(w,0,0,'Fixture','', '2');
  const offer=w.rewardCatalog[0],quote=api.quoteReward(w,offer.id),fixed=api.quoteReward(w,0),now=Date.UTC(2026,11,8,10);
  api.saveRewardOffer(w,offer.id,1,'Fixture','', '3');
  assert.throws(()=>api.commitReward(w,quote,now),/价格已变化/);
  api.commitReward(w,fixed,now);
  assert.equal(w.points,0);assert.equal(w.rewards.length,1);
  assert.throws(()=>api.commitReward(w,quote,now),/旧兑换/);
  assert.throws(()=>api.quoteReward(w,offer.id),/积分不足/);
  assert.throws(()=>api.toggleRewardOffer(w,offer.id,1),/奖励已变化/);
});

test('local HTML export extracts only inert text, preserves paragraphs and file provenance',async()=>{
  const api=await harness('data/KnowledgeBatch.ts',{});
  const model=await harness('data/WorkspaceModel.ts',{});
  const raw='<!doctype html><html><head><title>skip title</title></head><body>\n'+
    '<h1>İ 化学 &amp; 实验</h1><p>用 <a href="https://example.invalid/private" title="1 > 0">校内资料</a>。'+
    '<img src="https://example.invalid/track"></p><script>notStudy("https://example.invalid/a")</script>'+
    '<form action="https://example.invalid/send"><textarea>not visible</textarea></form>'+
    '<!-- ignore this comment --><p>2 &lt; 3</p></body></html>';
  const prepared=api.prepareKnowledge('Course export.HTML','.html',raw);
  assert.equal(prepared.body,'İ 化学 & 实验\n用 校内资料。\n2 < 3');
  const w=new model.Workspace();
  const batch=api.planKnowledgeBatch(w,[prepared,api.prepareKnowledge('repeat.htm','.htm',raw)],'2026-12-08');
  assert.equal(batch.accepted,1);assert.equal(batch.duplicates,1);
  assert.equal(batch.data.notes[0].sourceFile,'Course export.HTML');
  assert.equal(w.notes.length,0);
});

test('local HTML rejects incomplete suppressed sections, control characters and over-limit inputs',async()=>{
  const api=await harness('data/KnowledgeBatch.ts',{});
  assert.throws(()=>api.prepareKnowledge('broken.html','.html','<h1>Ok</h1><script/>Do not show'),/不完整/);
  assert.throws(()=>api.prepareKnowledge('broken.html','.html','<body><!-- ignored <p>x</p>'),/不完整/);
  assert.throws(()=>api.prepareKnowledge('control.htm','.htm','<p>Ok &#x1;</p>'),/不支持/);
  assert.throws(()=>api.prepareKnowledge('big.html','.html','<p>'+'x'.repeat(131072)+'</p>'),/超过/);
  assert.throws(()=>api.prepareKnowledge('no.html','.html','<script>hidden only</script>'),/正文/);
});

test('reads only the explicitly selected Canvas syllabus and sanitizes rich HTML',async()=>{
  const c=await canvas([[200,{id:7}],[200,[{id:32,name:'Synthetic course'},{id:33,name:'Unused course'}]],
    [200,{id:32,name:'Synthetic course',syllabus_body:'<h1>Week 1</h1><p>Read <a href="https://example.invalid/x">the assigned chapter</a>.</p><script>ignore()</script>'}]]);
  const session=new c.api.CanvasReadSession('synthetic-only');
  await assert.rejects(session.readSyllabus(32),/本人课程/);
  await session.courses();
  await assert.rejects(session.readSyllabus(82),/本人课程/);
  const note=await session.readSyllabus(32);
  const source='https://oc.sjtu.edu.cn/api/v1/courses/32?include%5B%5D=syllabus_body';
  assert.equal(note.source,source);
  assert.equal(note.title,'课程大纲：Synthetic course');
  assert.equal(note.text,'Week 1\nRead the assigned chapter.');
  assert.equal(c.calls.length,3);assert.equal(c.calls[2],source);
  assert.ok(c.calls.every(url=>!url.includes('33')&&!url.includes('example.invalid')));
  const m=await harness('data/WorkspaceModel.ts',{});
  const b=await harness('data/StudyBackup.ts',{});
  const w=new m.Workspace(),row=m.newItem(w,note.title,note.text,'2026-12-08');
  row.sourceWeb=note.source;w.notes.push(row);
  assert.equal(b.readStudyBackup(JSON.stringify(b.makeStudyBackup(w))).notes[0].sourceWeb,source);
  row.sourceWeb=source+'&token=untrusted';
  assert.throws(()=>b.makeStudyBackup(w),/不是有效/);
});

test('rejects redirected, unauthorized, wrong course and empty syllabus responses',async()=>{
  const profile=[200,{id:7}],courses=[200,[{id:32,name:'Synthetic course'}]];
  for(const final of [[302,{location:'https://other.invalid/x'}],[403,{}],[200,{id:99,name:'Wrong',syllabus_body:'<p>No</p>'}],
    [200,{id:32,name:'Synthetic course',syllabus_body:'<script>inert</script>'}],
    [200,{id:32,name:'Synthetic course',syllabus_body:'x'.repeat(131073)}]]){
    const c=await canvas([profile,courses,final]);
    const session=new c.api.CanvasReadSession('synthetic-only');
    await session.courses();
    await assert.rejects(session.readSyllabus(32),/未跟随跳转|未授权|课程大纲|正文/);
    assert.equal(c.calls.length,3);
    assert.ok(c.calls.every(url=>url.startsWith('https://oc.sjtu.edu.cn/')));
  }
});

const calQ='type=event&context_codes%5B%5D=course_32&start_date=2026-12-08&end_date=2027-01-06&per_page=100';
const calURL='https://oc.sjtu.edu.cn/api/v1/calendar_events?';
const courseEvent={id:8,title:'Synthetic class',context_code:'course_32',workflow_state:'active',all_day:false,
  start_at:new Date(2026,11,9,14,15).toISOString(),end_at:new Date(2026,11,9,15,0).toISOString(),location_name:'Room X'};

test('course calendar binds pagination and imports only exact local instants and a civil all-day fixture',async()=>{
  const c=await canvas([[200,{id:7}],[200,[{id:32,name:'Course'}]],[200,
    [courseEvent,{...courseEvent,id:9,context_code:'course_99'},{...courseEvent,id:10,rrule:'FREQ=DAILY'}],
    {link:'<'+calURL+calQ+'&page=2>; rel="next"'}],
    [200,[courseEvent,{...courseEvent,id:11,all_day:true,all_day_date:'2026-12-10'},{...courseEvent,id:12,workflow_state:'deleted'}]]]);
  const s=new c.api.CanvasReadSession('synthetic-only');
  await s.courses();await assert.rejects(s.readCourseCalendar(33,'2026-12-08'),/本人课程/);
  const data=await s.readCourseCalendar(32,'2026-12-08');
  assert.equal(c.calls[2],calURL+calQ);assert.equal(c.calls[3],calURL+calQ+'&page=2');
  assert.equal(data.entries.length,2);assert.equal(data.skipped,3);
  assert.equal(data.entries[0].start,855);assert.equal(data.entries[0].duration,45);
  assert.equal(data.entries[0].uid,'sa-canvas-calendar:7:32:8');
  assert.equal(data.entries[1].duration,1440);
  const calendar=await harness('data/CalendarImportPlan.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();
  const saved=calendar.applyCalendar(w,calendar.compareCalendar(w.events,data.entries),[]).data;
  assert.equal(w.events.length,0);assert.equal(saved.events.length,2);
  assert.ok(calendar.compareCalendar(saved.events,data.entries).every(r=>r.kind==='duplicate'));
  const changed={...data.entries[0],title:'Changed remote'};
  const diff=calendar.compareCalendar(saved.events,[changed]);
  assert.equal(diff[0].kind,'conflict');
  assert.equal(calendar.applyCalendar(saved,diff,[]).data.events[0].title,'Synthetic class');
});

test('course calendar rejects expanded-bound or changed-course next links without another request',async()=>{
  for(const next of [calQ.replace('course_32','course_99'),calQ.replace('2027-01-06','2027-12-31'),calQ+'&context_codes%5B%5D=course_99',calQ+'&include%5B%5D=private']){
    const c=await canvas([[200,{id:7}],[200,[{id:32,name:'Course'}]],[200,[courseEvent],{link:'<'+calURL+next+'&page=2>; rel=next'}]]);
    const s=new c.api.CanvasReadSession('synthetic-only');await s.courses();
    await assert.rejects(s.readCourseCalendar(32,'2026-12-08'),/分页/);
    assert.equal(c.calls.length,3);
  }
});

test('keeps a timed card evidence snapshot and blocks grading after any local source revision',async()=>{
  const e=await harness('data/CardEvidence.ts',{});
  const k=await harness('data/KnowledgeEvidence.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();
  const note=m.newItem(w,'Timed','[00:00:01.000 --> 00:00:04.000]\nOriginal caption wording','2026-12-08');
  note.sourceFile='Synthetic.vtt';w.notes.push(note);
  const hit=k.firstKnowledgeEvidence(note);
  assert.equal(hit.excerpt,'Original caption wording');
  const card=m.newItem(w,'Question','Answer','2026-12-08');
  card.cardEvidence=e.captureCardEvidence(hit);
  assert.match(card.cardEvidence.cue,/00:00:01/);
  assert.equal(e.cardEvidenceCurrent(card.cardEvidence,w.notes),true);
  e.assertEvidenceForGrade(card,w.notes);
  const draft=JSON.parse(JSON.stringify(w));
  draft.notes[0].knowledgeRevision=1;
  assert.throws(()=>e.assertEvidenceForGrade(card,draft.notes),/不能评分/);
  assert.throws(()=>e.assertEvidenceForGrade(card,[]),/不能评分/);
  assert.equal(card.cardEvidence.excerpt,'Original caption wording');
  e.assertEvidenceForGrade(m.newItem(w,'Manual','Answer','2026-12-08'),[]);
});

test('study backup preserves citation text but never remaps a foreign local note ID',async()=>{
  const e=await harness('data/CardEvidence.ts',{});
  const k=await harness('data/KnowledgeEvidence.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{});
  const b=await harness('data/StudyBackup.ts',{});
  const w=new m.Workspace(),note=m.newItem(w,'Local source','Exact excerpt','2026-12-08'),card=m.newItem(w,'Question','Answer','2026-12-08');
  w.notes.push(note);w.cards.push(card);card.cardEvidence=e.captureCardEvidence(k.firstKnowledgeEvidence(note));
  const raw=JSON.stringify(b.makeStudyBackup(w));
  const backup=b.readStudyBackup(raw);
  assert.equal(backup.cards[0].cardEvidence.noteId,0);
  const restored=b.mergeStudyBackup(new m.Workspace(),backup).data;
  assert.equal(restored.cards[0].cardEvidence.excerpt,'Exact excerpt');
  assert.throws(()=>e.assertEvidenceForGrade(restored.cards[0],restored.notes),/不能评分/);
});

test('explicit card evidence repair keeps the old snapshot, answer, date and existing streak',async()=>{
  const e=await harness('data/CardEvidence.ts',{}),k=await harness('data/KnowledgeEvidence.ts',{}),
    m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(),card=m.newItem(w,'Prompt','Recorded answer','2026-12-09');
  card.checks=3;card.lastReviewDay='2026-12-08';card.cardEvidence=new m.CardEvidence();
  card.cardEvidence.source='Detached source';card.cardEvidence.excerpt='Old text';
  const source=m.newItem(w,'Local note','Recorded answer','2026-12-08');w.notes.push(source);
  const preview=e.captureCardEvidence(k.firstKnowledgeEvidence(source));
  const now=Date.UTC(2026,11,8,10);
  assert.throws(()=>e.replaceCardEvidence(card,w.notes,preview,0,false,now),/确认/);
  assert.throws(()=>e.replaceCardEvidence(card,w.notes,preview,1,true,now),/卡片已经变化/);
  source.knowledgeRevision=1;
  assert.throws(()=>e.replaceCardEvidence(card,w.notes,preview,0,true,now),/新原文已变化/);
  assert.equal(card.evidenceArchives,undefined);
  const fresh=e.captureCardEvidence(k.firstKnowledgeEvidence(source));
  e.replaceCardEvidence(card,w.notes,fresh,0,true,now);
  assert.equal(card.title,'Prompt');assert.equal(card.detail,'Recorded answer');assert.equal(card.date,'2026-12-09');
  assert.equal(card.checks,3);assert.equal(card.lastReviewDay,'2026-12-08');
  assert.equal(card.evidenceArchives[0].source,'Detached source');assert.equal(card.evidenceArchives[0].excerpt,'Old text');
  assert.equal(card.evidenceArchives[0].archivedAt,now);assert.equal(card.reviewRevision,1);
  e.assertEvidenceForGrade(card,w.notes);
  assert.throws(()=>e.replaceCardEvidence(card,w.notes,fresh,1,true,now),/没有变化/);
});

test('card evidence history is bounded and not mixed into exported note IDs',async()=>{
  const e=await harness('data/CardEvidence.ts',{}),k=await harness('data/KnowledgeEvidence.ts',{}),
    m=await harness('data/WorkspaceModel.ts',{}),b=await harness('data/StudyBackup.ts',{});
  const w=new m.Workspace(),card=m.newItem(w,'Prompt','Answer','2026-12-08');
  const a=m.newItem(w,'A','Original A','2026-12-08'),alt=m.newItem(w,'B','Different B','2026-12-08');
  w.cards.push(card);w.notes.push(a,alt);
  card.cardEvidence=e.captureCardEvidence(k.firstKnowledgeEvidence(a));
  for(let i=0;i<20;i++){
    const draft=e.captureCardEvidence(k.firstKnowledgeEvidence(i%2===0?alt:a));
    e.replaceCardEvidence(card,w.notes,draft,i,true,Date.UTC(2026,11,8,10)+i);
  }
  assert.equal(card.evidenceArchives.length,10);
  assert.equal(card.evidenceArchives[0].excerpt,'Different B');
  const backup=b.makeStudyBackup(w);
  assert.equal(backup.cards[0].cardEvidence.noteId,0);
  assert.equal(backup.cards[0].evidenceArchives,undefined);
});

test('v2 backup restores prerequisites to fresh local IDs, preserves other rows and is idempotent',async()=>{
  const b=await harness('data/StudyBackup.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();w.nextId=40;
  const a=m.newItem(w,'Dependent','Fixture',''),p=m.newItem(w,'Prerequisite','Fixture','');
  a.prerequisiteIds=[p.id];w.tasks.push(a,p);
  const wire=b.makeStudyBackup(w);
  assert.equal(wire.version,2);assert.equal(wire.taskLinks[0].task,0);assert.equal(wire.taskLinks[0].prerequisite,1);
  assert.equal(wire.tasks[0].id,0);assert.equal(wire.tasks[0].prerequisiteIds,undefined);
  const restored=b.readStudyBackup(JSON.stringify(wire)),target=new m.Workspace();
  target.nextId=400;target.tasks.push(m.newItem(target,'Existing','Keep me',''));
  const plan=b.mergeStudyBackup(target,restored);
  assert.equal(plan.linksAdded,1);assert.equal(plan.data.tasks[0].id,400);
  assert.equal(plan.data.tasks[1].prerequisiteIds[0],plan.data.tasks[2].id);
  assert.equal(target.tasks.length,1);assert.equal(plan.data.tasks.length,3);
  const again=b.mergeStudyBackup(plan.data,restored);
  assert.equal(again.added,0);assert.equal(again.linksAdded,0);assert.equal(again.linksKept,1);
});

test('linked backup refuses missing, circular, duplicate and ambiguous references with no overwrite',async()=>{
  const b=await harness('data/StudyBackup.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();const a=m.newItem(w,'X','One',''),p=m.newItem(w,'X','Two','');
  w.tasks.push(a,p);a.prerequisiteIds=[p.id];
  const json=JSON.parse(JSON.stringify(b.makeStudyBackup(w)));
  for(const edges of [[{task:0,prerequisite:2}],[{task:0,prerequisite:0}],
        [{task:0,prerequisite:1},{task:1,prerequisite:0}],
        [{task:0,prerequisite:1},{task:0,prerequisite:1}]]){
    assert.throws(()=>b.readStudyBackup(JSON.stringify({...json,taskLinks:edges})),/备份|待办依赖/);
  }
  assert.throws(()=>b.readStudyBackup(JSON.stringify({...json,tasks:[json.tasks[0],json.tasks[0]]})),/待办依赖/);
  const target=new m.Workspace();target.tasks.push(m.newItem(target,'X','One',''));
  assert.throws(()=>b.mergeStudyBackup(target,b.readStudyBackup(JSON.stringify(json))),/前置关系与备份不同/);
  assert.equal(target.tasks.length,1);assert.equal(target.tasks[0].prerequisiteIds,undefined);
  a.prerequisiteIds=[9999];assert.throws(()=>b.makeStudyBackup(w),/已不存在/);
  a.prerequisiteIds=[];assert.equal(b.makeStudyBackup(w).version,1);
});


test('EML imports folded UTF-8 text or the plain alternative, without metadata or links', async()=>{
  const {prepareKnowledge}=await harness('data/KnowledgeBatch.ts',{});
  const header='From: synthetic@example.invalid\r\nTo: private@example.invalid\r\nSubject: Not the note title\r\n';
  const plain='Content-Type: text/plain;\r\n\tcharset="UTF-8"\r\n';
  const a=prepareKnowledge('Notes.eml','.eml',header+plain+
    'Content-Transfer-Encoding: quoted-printable\r\n\r\n=E8=AF=BE=E5=A0=82=\r\n Review https://example.invalid/x');
  assert.deepEqual([a.name,a.body],['Notes.eml','课堂 Review [链接已省略]']);
  const b=prepareKnowledge('Notes.eml','.eml',header+
    'Content-Type: multipart/alternative; boundary="learn+safe"\r\n\r\n'+
    'Ignored preamble\r\n--learn+safe\r\n'+plain+
    'Content-Transfer-Encoding: base64\r\n\r\n6K++5aCC\r\n--learn+safe\r\n'+
    'Content-Type: text/html\r\n\r\n<p>Ignored alternative</p>\r\n--learn+safe--\r\n');
  assert.equal(b.body,'课堂');
});

test('EML fails closed for malformed encodings, missing boundaries, attachments or ambiguous bodies', async()=>{
  const {localEmailKnowledge}=await harness('data/EmailKnowledge.ts',{});
  const plain='Content-Type: text/plain; charset=UTF-8\n';
  for (const raw of [
    plain+'Content-Transfer-Encoding: base64\n\n/w==',
    plain+'Content-Transfer-Encoding: quoted-printable\n\nMalformed=QQ',
    plain+'Content-Disposition: attachment\n\nNot a body',
    plain+'Content-Type: text/html\n\nAmbiguous',
    plain+'\nNot seven-bit 日',
    'Content-Type: text/plain; charset=gb18030\n\nUnsupported',
    'Content-Type: text/html\n\nHTML only',
    'Content-Type: multipart/alternative; boundary=a\n\n--a\n'+plain+'\nFirst',
    'Content-Type: multipart/alternative; boundary=a\n\n--a\n'+plain+'\nFirst\n--a\n'+plain+'\nSecond\n--a--',
    plain+'\n'+ 'a'.repeat(40001)
  ]) assert.throws(()=>localEmailKnowledge(raw),/不支持/);
});


const annURL='https://oc.sjtu.edu.cn/api/v1/announcements';
const annNow=Date.UTC(2026,11,8,8);
const annQuery='?context_codes%5B%5D=course_32&start_date=2026-11-08T08%3A00%3A00Z&end_date=2026-12-08T08%3A00%3A00Z&active_only=true&per_page=100';
const annRow={id:123,context_code:'course_32',posted_at:'2026-12-08T02:03:04Z',delayed_post_at:null,
  title:'Study update', message:'<p>First &amp; second</p><script>hidden()</script><p><a href="https://external.invalid">Read</a></p>',
  author:{display_name:'Unneeded personal data'},attachments:[{url:'https://attachment.invalid'}],html_url:'https://spoof.invalid'};

test('course announcements list only the selected active scope; keep bounded inert text and ignore private metadata',async()=>{
  const c=await canvas([[200,{id:7}],[200,[{id:32,name:'Course'}]],[200,
    [annRow,{...annRow,id:124,context_code:'group_32'},{...annRow,id:125,delayed_post_at:'2026-12-09T00:00:00Z'},
      {...annRow,id:126,posted_at:'2026-10-01T00:00:00Z'}, {...annRow,id:127,locked_for_user:true}],
    {Link:'<'+annURL+annQuery+'&page=2>; rel="next"'}],
    [200,[annRow,{...annRow,id:128,posted_at:'2026-12-08T01:00:00Z',message:'Plain &amp; readable'}]]]);
  const read=new c.api.CanvasReadSession('synthetic-only');
  await assert.rejects(read.announcements(32,annNow),/本人课程/);
  await read.courses();
  await assert.rejects(read.announcements(33,annNow),/本人课程/);
  const found=await read.announcements(32,annNow);
  assert.equal(c.calls[2],annURL+annQuery);assert.equal(c.calls[3],annURL+annQuery+'&page=2');
  assert.equal(c.calls.length,4);
  assert.equal(found.skipped,4);assert.equal(found.entries.length,2);
  assert.equal(found.entries[0].id,123);
  assert.match(found.entries[0].text,/First & second[\s\n]+Read/);
  const display=JSON.stringify(found);
  assert.doesNotMatch(display,/hidden|spoof|Unneeded|external|attachment/);
  assert.equal(found.entries[0].source,'https://oc.sjtu.edu.cn/api/v1/courses/32/discussion_topics/123');
});

test('course announcements reject changed pagination bounds, cross-origin scope and duplicate divergence before save',async()=>{
  const changed=[
    annURL+annQuery.replace('course_32','course_99'),
    annURL+annQuery.replace('active_only=true','active_only=false'),
    annURL+annQuery.replace('11-08','01-01'),
    annURL+annQuery+'&include%5B%5D=sections',
    'https://offsite.invalid/api/v1/announcements'+annQuery,
  ];
  for (const url of changed) {
    const c=await canvas([[200,{id:7}],[200,[{id:32,name:'Course'}]],
      [200,[annRow],{Link:'<'+url+'&page=2>; rel=next'}]]);
    const read=new c.api.CanvasReadSession('synthetic-only');await read.courses();
    await assert.rejects(read.announcements(32,annNow),/分页/);
    assert.equal(c.calls.length,3);
  }
  const c=await canvas([[200,{id:7}],[200,[{id:32,name:'Course'}]],
    [200,[annRow,{...annRow,message:'Conflicting text'}]]]);
  const read=new c.api.CanvasReadSession('synthetic-only');await read.courses();
  await assert.rejects(read.announcements(32,annNow),/同 ID 冲突/);
});

test('study backup admits only canonical announcement provenance, never credentials or arbitrary paths',async()=>{
  const b=await harness('data/StudyBackup.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(),note=m.newItem(w,'Study update','First and second','2026-12-08');
  const source='https://oc.sjtu.edu.cn/api/v1/courses/32/discussion_topics/123';
  note.sourceWeb=source;w.notes.push(note);
  const snapshot=b.makeStudyBackup(w);
  assert.equal(b.readStudyBackup(JSON.stringify(snapshot)).notes[0].sourceWeb,source);
  for (const untrusted of [source+'?access_token=never',source+'/entries',source.replace('oc.sjtu.edu.cn','example.invalid')]) {
    assert.throws(()=>b.readStudyBackup(JSON.stringify({...snapshot,notes:[{...snapshot.notes[0],sourceWeb:untrusted}]})),/未导入/);
  }
});


test('paused focus survives reloading; restarts and repeated pauses preserve one reward and true elapsed time',async()=>{
  const f=await harness('data/FocusBridge.ts',{}), m=await harness('data/WorkspaceModel.ts',{});
  const start=Date.UTC(2026,11,8,10);
  const w=new m.Workspace(),task=m.newItem(w,'Linked QA task','','');
  w.tasks.push(task);
  f.armFocus(w,2,task.id,start);
  f.pauseFocus(w,start+15000);
  const reopened=JSON.parse(JSON.stringify(w));
  assert.equal(f.focusRemainingSeconds(reopened,start+3600000),105);
  assert.equal(f.settleFocus(reopened,start+3600000,false),null);
  assert.throws(()=>f.resumeFocus(reopened,start+14999),/无法继续/);
  f.resumeFocus(reopened,start+3600000);
  assert.equal(f.focusRemainingSeconds(reopened,start+3600000),105);
  f.pauseFocus(reopened,start+3612000);
  assert.equal(f.focusRemainingSeconds(reopened,start+4500000),93);
  f.resumeFocus(reopened,start+4500000);
  assert.equal(f.settleFocus(reopened,start+4592999,false),null);
  const entry=f.settleFocus(reopened,start+4599999,false);
  assert.equal(entry.focusStartedAt,start);
  assert.equal(entry.focusEndedAt,start+4593000);
  assert.equal(entry.focusElapsedSeconds,120);
  assert.equal(entry.focusTaskId,task.id);
  assert.equal(reopened.points,2);
  assert.equal(f.settleFocus(reopened,start+4600000,true),null);
  assert.equal(reopened.sessions.length,1);
  assert.equal(reopened.tasks[0].done,false);
});

test('manual stop while paused never awards points; validates legacy and invalid clocks and duration boundaries',async()=>{
  const f=await harness('data/FocusBridge.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const start=Date.UTC(2026,11,8,10);
  const w=new m.Workspace();
  w.focusEnd=start+60000;w.focusMinutes=1;
  f.pauseFocus(w,start+9500);
  assert.throws(()=>f.pauseFocus(w,start+10000),/无法暂停/);
  assert.equal(f.settleFocus(w,start+1000,true),null);
  const entry=f.settleFocus(w,start+900000,true);
  assert.equal(entry.focusStartedAt,undefined);
  assert.equal(entry.focusEndedAt,start+900000);
  assert.equal(entry.focusElapsedSeconds,9);
  assert.equal(entry.focusOutcome,'manual');
  assert.equal(w.points,0);
  assert.throws(()=>f.resumeFocus(w,start+1000000),/无法继续/);
  for(const invalid of [0,181,2.5,NaN]) assert.throws(()=>f.armFocus(w,invalid,0,start),/无法开始/);
  assert.throws(()=>f.armFocus(w,1,0,Number.MAX_SAFE_INTEGER),/无法开始/);
  f.armFocus(w,180,0,start);
  assert.throws(()=>f.pauseFocus(w,start-1),/无法暂停/);
  assert.equal(f.focusRemainingSeconds(w,start-1),10800);
  assert.deepEqual([f.focusMinutesStep(1,-10),f.focusMinutesStep(1,1),f.focusMinutesStep(179,10)],[1,2,180]);
});


test('selected planning tasks keep all previewed splits without rescheduling others or mutating input',async()=>{
 const api=await plannerHarness();
 const ws=Object.assign(new FakeBackupWorkspace(),{nextId:4,
   tasks:[{id:1,title:'With splits',date:'2026-12-08',dueMinute:1260,status:'todo',done:false},
          {id:2,title:'Tomorrow',date:'2026-12-09',dueMinute:1260,status:'todo',done:false}],
   events:[{id:3,title:'Class',date:'2026-12-08',eventStart:1140,eventDuration:60,eventUid:'ics:outside'}]});
 const before=JSON.stringify(ws),now=new Date('2026-12-08T17:59:00').getTime();
 const draft=api.previewLocalPlan(ws,[1,2],1080,1260,120,now);
 const first=api.commitLocalPlan(ws,draft,[1,2],1080,1260,120,now,[1]);
 assert.deepEqual(Array.from(first.events.slice(1),b=>[b.planTaskId,b.eventStart,b.eventDuration]),[[1,1080,60],[1,1200,60]]);
 const second=api.commitLocalPlan(ws,draft,[1,2],1080,1260,120,now,[2]);
 assert.equal(second.events[1].date,'2026-12-09');
 assert.equal(second.events[1].eventStart,draft.blocks.find(b=>b.taskId===2).startMinute);
 for(const ids of [[],[3],[1,1]]) assert.throws(()=>api.commitLocalPlan(ws,draft,[1,2],1080,1260,120,now,ids),/完整待办/);
 assert.equal(JSON.stringify(ws),before);
 const undo=api.previewLocalPlanUndo(first,now);
 assert.throws(()=>api.undoLocalPlan(first,undo,now,false),/确认/);
 const reverted=api.undoLocalPlan(first,undo,now,true);
 assert.equal(JSON.stringify(reverted.events),JSON.stringify(ws.events));
 assert.equal(JSON.stringify(reverted.tasks),JSON.stringify(ws.tasks));
 assert.equal(api.eligibleLocalPlan(reverted).length,2);
 assert.equal(first.events.length,3);
});

test('plan undo is tied to the latest unchanged future local batch and refuses stale confirmations',async()=>{
 const api=await plannerHarness();
 const ws=Object.assign(new FakeBackupWorkspace(),{nextId:3,
   tasks:[{id:1,title:'First',date:'2026-12-08',status:'todo',done:false},{id:2,title:'Next',date:'2026-12-09',status:'todo',done:false}]});
 const now=new Date('2026-12-08T17:59:00').getTime();
 const first=api.commitLocalPlan(ws,api.previewLocalPlan(ws,[1],1080,1260,60,now),[1],1080,1260,60,now);
 const old=api.previewLocalPlanUndo(first,now);
 const second=api.commitLocalPlan(first,api.previewLocalPlan(first,[2],1080,1260,60,now),[2],1080,1260,60,now);
 assert.throws(()=>api.undoLocalPlan(second,old,now,true),/预览已变化/);
 const edited=JSON.parse(JSON.stringify(second));
 edited.events[1].detail='Manually updated';
 assert.throws(()=>api.previewLocalPlanUndo(edited,now),/已变更/);
 assert.throws(()=>api.previewLocalPlanUndo(first,new Date('2026-12-08T18:00:00').getTime()),/已开始/);
 const result=api.undoLocalPlan(second,api.previewLocalPlanUndo(second,now),now,true);
 assert.equal(result.events.length,1);
 assert.equal(result.events[0].planTaskId,1);
 assert.throws(()=>api.previewLocalPlanUndo(result,now),/没有可撤回/);
});


test('LaTeX file preserves source, renders only reading text, and cites original snippets across macros',async()=>{
  const k=await harness('data/KnowledgeBatch.ts',{}), l=await harness('data/LatexKnowledge.ts',{});
  const m=await harness('data/WorkspaceModel.ts',{}), e=await harness('data/KnowledgeEvidence.ts',{});
  const b=await harness('data/StudyBackup.ts',{});
  const raw=['\\documentclass{article}','% secret-comment','\\section{Vector spaces}',
    'A \\textbf{vector} space has a basis. % ignore this',
    '\\input{local-file.tex}','\\href{https://external.invalid}{Visible label}',
    '100\\% observed.','\\end{document}'].join('\r\n');
  const prepared=k.prepareKnowledge('Linear Algebra.tex','.tex',raw);
  assert.equal(prepared.body,raw);
  const view=l.localLatexReading(raw);
  assert.match(view,/Vector spaces A vector space has a basis/);
  assert.match(view,/Visible label/);
  assert.doesNotMatch(view,/secret-comment|ignore this|local-file|external\.invalid/);
  const plan=k.planKnowledgeBatch(new m.Workspace(),[prepared],'2026-12-08');
  const hit=e.findKnowledgeEvidence(plan.data.notes,'vector space has')[0];
  assert.equal(hit.label,'正文匹配'); assert.equal(hit.note.sourceFile,'Linear Algebra.tex');
  const withoutEllipses=hit.excerpt.replace(/^…|…$/g,'');
  assert.ok(raw.includes(withoutEllipses));
  assert.match(hit.excerpt,/\\textbf\{vector\}/);
  assert.equal(e.findKnowledgeEvidence(plan.data.notes,'secret-comment').length,0);
  assert.equal(b.readStudyBackup(JSON.stringify(b.makeStudyBackup(plan.data))).notes[0].detail,raw);
});

test('LaTeX selection rejects unreadable, command-only or oversized inputs without changing other sources',async()=>{
  const k=await harness('data/KnowledgeBatch.ts',{});
  for(const raw of ['','% Only a comment','\\documentclass{article}\n\\input{secret.tex}','Contains \u0000 control','A'.repeat(40001)]){
    assert.throws(()=>k.prepareKnowledge('Course.latex','.latex',raw),/LaTeX/);
  }
  assert.throws(()=>k.prepareKnowledge('file.tex.exe','.tex','Plain'),/类型/);
  assert.equal(k.prepareKnowledge('Plain.txt','.txt','Exact  text.').body,'Exact  text.');
});


test('fixed course uses desktop weekly dates and only writes the confirmed local occurrences',async()=>{
 const a=await harness('data/FixedCourse.ts',{}), m=await harness('data/WorkspaceModel.ts',{});
 const w=new m.Workspace(), input=new a.FixedCourseInput();
 input.title='Synthetic weekly'; input.day='2026-12-11';input.clock='08:30';input.duration=45;input.weeks=4;
 const plan=a.previewFixedCourse(w,input,'2026-12-08');
 assert.deepEqual(Array.from(plan,x=>x.slot.day),['2026-12-11','2026-12-18','2026-12-25','2027-01-01']);
 assert.throws(()=>a.applyFixedCourse(w,input,'2026-12-08',plan,false),/确认/);
 const saved=a.applyFixedCourse(w,input,'2026-12-08',plan,true);
 assert.equal(saved.events.length,4);assert.equal(w.events.length,0);
 assert.ok(saved.events.every(r=>r.eventStart===510&&r.eventDuration===45&&r.fixedSeriesId===1&&!r.eventUid));
 const repeat=a.previewFixedCourse(saved,input,'2026-12-08');
 assert.ok(repeat.every(e=>e.kind==='duplicate'));
 assert.throws(()=>a.applyFixedCourse(saved,input,'2026-12-08',repeat,true),/已存在/);
});

test('fixed course refuses stale or conflicting previews, invalid spans and past dates without overwriting other sources',async()=>{
 const a=await harness('data/FixedCourse.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
 const w=new m.Workspace(),input=new a.FixedCourseInput();
 input.title='Test local';input.day='2026-12-11';
 const initial=a.previewFixedCourse(w,input,'2026-12-08');
 const past=m.newItem(w,'Imported calendar','','2026-12-18');
 past.eventStart=480;past.eventDuration=30;past.eventUid='ics:keep';w.events.push(past);
 assert.throws(()=>a.applyFixedCourse(w,input,'2026-12-08',initial,true),/重新预览/);
 const conflicts=a.previewFixedCourse(w,input,'2026-12-08');
 assert.equal(conflicts[1].kind,'conflict');
 assert.throws(()=>a.applyFixedCourse(w,input,'2026-12-08',conflicts,true),/冲突/);
 assert.equal(w.events.length,1);assert.equal(w.events[0].eventUid,'ics:keep');
 for(const changes of [{clock:'25:00'},{clock:'23:45'},{weeks:17},{day:'2026-12-07'}]){
   assert.throws(()=>a.previewFixedCourse(w,Object.assign(new a.FixedCourseInput(),input,changes),'2026-12-08'));
 }
});


test('single-note exchange excludes metadata, other records and identifiers, and rejects changed previews',async()=>{
 const a=await harness('data/NoteShare.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
 const w=new m.Workspace(),first=m.newItem(w,'Selected note','  Exact body with a literal link https://example.invalid.\n中文  ','2026-12-08');
 first.detail='  Exact body with a literal link https://example.invalid.\n中文  ';
 first.sourceFile='private-original.md';first.sourceWeb='https://oc.sjtu.edu.cn/api/v1/courses/45/discussion_topics/67';
 w.notes.push(first,m.newItem(w,'Private second','Unselected','2026-12-08'));
 w.tasks.push(m.newItem(w,'Private task','Unselected','2026-12-08'));
 w.cards.push(m.newItem(w,'Private card','Unselected','2026-12-08'));
 const preview=a.previewNoteShare(w,first.id);
 assert.throws(()=>a.makeNoteShare(w,preview,false),/确认/);
 const file=a.makeNoteShare(w,preview,true),payload=JSON.parse(file);
 assert.deepEqual(Object.keys(payload).sort(),['body','format','title','version']);
 assert.equal(payload.body,first.detail);
 assert.doesNotMatch(file,/private-original|oc\.sjtu|Private|revision|2026-12-08/);
 const changed=m.cloneWorkspace(w);changed.notes[0].knowledgeRevision=1;
 assert.throws(()=>a.makeNoteShare(changed,preview,true),/重新预览/);
 assert.throws(()=>a.makeNoteShare(w,new a.NoteShareSnapshot(),true),/选择/);
});

test('single-note import is idempotent on original or imported content and ignores unrelated records',async()=>{
 const a=await harness('data/NoteShare.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
 const orig=new m.Workspace(), note=m.newItem(orig,'Shared','Original text','2026-12-08');orig.notes.push(note);
 const raw=a.makeNoteShare(orig,a.previewNoteShare(orig,note.id),true);
 const draft=a.readNoteShare(raw);
 assert.throws(()=>a.mergeSharedNote(orig,draft,'2026-12-09',true),/未重复/);
 const w=new m.Workspace();w.notes.push(m.newItem(w,'Shared','Different text','2026-12-07'));
 assert.throws(()=>a.mergeSharedNote(w,draft,'2026-12-09',false),/确认/);
 const saved=a.mergeSharedNote(w,draft,'2026-12-09',true);
 assert.equal(w.notes.length,1);assert.equal(saved.notes.length,2);
 assert.equal(saved.notes[0].detail,'Original text');assert.equal(saved.notes[0].date,'2026-12-09');
 assert.equal(saved.notes[1].detail,'Different text');assert.equal(saved.notes[0].sourceFile,'');
 assert.throws(()=>a.mergeSharedNote(saved,draft,'2026-12-10',true),/未重复/);
 const object=JSON.parse(raw);
 for(const mutation of [{sourceFile:'hidden'},{version:2},{title:'  '},{body:'a'.repeat(40001)}]){
   assert.throws(()=>a.readNoteShare(JSON.stringify({...object,...mutation})));
 }
});


test('fixed course move scopes use current order and preserve offsets, identities and unrelated calendar data',async()=>{
  const f=await harness('data/FixedCourse.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(),i=new f.FixedCourseInput();
  i.title='Test fixed series';i.day='2026-12-11';
  const base=f.applyFixedCourse(w,i,'2026-12-08',f.previewFixedCourse(w,i,'2026-12-08'),true);
  const now=new Date('2026-12-08T12:00:00').getTime();
  const unrelated=m.newItem(base,'Other','Keep','2026-12-19');
  unrelated.eventStart=0;unrelated.eventDuration=45;unrelated.eventUid='canvas:synthetic';base.events.push(unrelated);
  const one=f.previewFixedCourseMove(base,2,'one',0,15,now);
  assert.deepEqual(Array.from(one,r=>r.id),[2]);
  const following=f.previewFixedCourseMove(base,2,'following',1,15,now);
  assert.deepEqual(Array.from(following,r=>r.day),['2026-12-19','2026-12-26','2027-01-02']);
  const after=f.applyFixedCourseMove(base,2,'following',1,15,now,following,true);
  assert.deepEqual(Array.from(after.events.slice(0,4),r=>[r.id,r.date,r.eventStart,r.fixedSeriesId]),
    [[1,'2026-12-11',480,1],[2,'2026-12-19',495,1],[3,'2026-12-26',495,1],[4,'2027-01-02',495,1]]);
  assert.equal(JSON.stringify(after.events[4]),JSON.stringify(unrelated));
  assert.equal(base.events[1].date,'2026-12-18');
  const all=f.previewFixedCourseMove(after,2,'all',0,-15,now);
  assert.equal(all.length,4);assert.deepEqual(Array.from(all,r=>r.start),[465,480,480,480]);
});

test('fixed course series updates reject unsupported sources, front-running conflicts, and past or stale targets',async()=>{
  const f=await harness('data/FixedCourse.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(),i=new f.FixedCourseInput();
  i.title='Future synthetic';i.day='2026-12-11';
  const base=f.applyFixedCourse(w,i,'2026-12-08',f.previewFixedCourse(w,i,'2026-12-08'),true);
  const now=new Date('2026-12-08T12:00:00').getTime();
  const preview=f.previewFixedCourseMove(base,1,'all',0,30,now);
  assert.throws(()=>f.applyFixedCourseMove(base,1,'all',0,30,now,preview,false),/确认/);
  assert.throws(()=>f.previewFixedCourseMove(base,2,'all',0,30,new Date('2026-12-12T12:00:00').getTime()),/已开始/);
  assert.throws(()=>f.previewFixedCourseMove(base,1,'all',-10,0,now),/过去/);
  const edit=m.cloneWorkspace(base);edit.events[2].detail='Different now';
  assert.throws(()=>f.applyFixedCourseMove(edit,1,'all',0,30,now,preview,true),/重新预览/);
  const outside=m.newItem(edit,'ICS','Keep','2026-12-25');outside.eventStart=540;outside.eventDuration=30;
  outside.eventUid='ics:synthetic';edit.events.push(outside);
  assert.throws(()=>f.applyFixedCourseMove(edit,1,'all',0,30,now,preview,true),/冲突/);
  assert.throws(()=>f.previewFixedCourseMove(edit,outside.id,'one',0,15,now),/本机重复课程/);
  assert.equal(edit.events[0].eventStart,480);assert.equal(edit.events.at(-1).eventUid,'ics:synthetic');
});


test('optional one-typo search keeps exact matches first and never upgrades an approximation into citation evidence',async()=>{
 const a=await harness('data/KnowledgeEvidence.ts',{}),c=await harness('data/CardEvidence.ts',{}),
   m=await harness('data/WorkspaceModel.ts',{});
 const w=new m.Workspace(),approx=m.newItem(w,'Near','Mitochondrial respiration is measured.','2026-12-08'),
   exact=m.newItem(w,'Exact','Mitochondrial respiraton appears in this synthetic text.','2026-12-08');
 approx.sourceFile='near.md';w.notes.push(approx,exact);
 const hits=a.findKnowledgeEvidence(w.notes,'respiraton',true);
 assert.deepEqual(Array.from(hits,h=>h.label),['正文匹配','容错建议']);
 assert.equal(hits[1].note.sourceFile,'near.md');assert.ok(approx.detail.includes(hits[1].excerpt));
 assert.throws(()=>c.captureCardEvidence(hits[1]),/原文/);
 assert.equal(a.findKnowledgeEvidence(w.notes,'respiraton').length,1);
 assert.equal(a.findKnowledgeEvidence([approx],'reaton',true).length,0);
});

test('bounded typo suggestions keep the correct subtitle cue and support normalized Unicode searches',async()=>{
 const a=await harness('data/KnowledgeEvidence.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
 const w=new m.Workspace(),caption=m.newItem(w,'Captions',
   '[00:00:01.000 --> 00:00:02.000]\nFirst caption.\n\n[00:00:07.000 --> 00:00:08.000]\n核糖核酸研究资料。','2026-12-08');
 caption.sourceFile='Captions.vtt';
 const hits=a.findKnowledgeEvidence([caption],'核糖核酸研旧',true);
 assert.equal(hits[0].label,'容错建议');assert.match(hits[0].cue,/00:00:07/);
 assert.equal(a.findKnowledgeEvidence([caption],'核糖核酸研旧',false).length,0);
 assert.equal(a.findKnowledgeEvidence([caption],'核棠酸',true).length,0);
 const notes=Array.from({length:75},(_,i)=>m.newItem(w,'Note '+i,'Mitochondrial respiration.','2026-12-08'));
 assert.equal(a.findKnowledgeEvidence(notes,'respiraton',true).length,12);
 assert.equal(a.findKnowledgeEvidence(notes,'x'.repeat(61),true).length,0);
});

test('week follows Monday through Sunday across the year and DST without time arithmetic',async()=>{
  const a=await harness('data/WeekAgenda.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();
  const dates=day=>Array.from(a.weekAgenda(w,day),r=>r.day);
  assert.deepEqual(dates('2027-01-01'),
    ['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
  assert.deepEqual(dates('2026-03-08'),
    ['2026-03-02','2026-03-03','2026-03-04','2026-03-05','2026-03-06','2026-03-07','2026-03-08']);
  assert.deepEqual(dates('2026-11-01'),
    ['2026-10-26','2026-10-27','2026-10-28','2026-10-29','2026-10-30','2026-10-31','2026-11-01']);
  assert.equal(dates('2026-02-30').length,0);
});
test('week displays only matching dates with time-ordered entries; never changes original records',async()=>{
  const a=await harness('data/WeekAgenda.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(), day='2026-12-08';
  const add=(list,title,date,minute,kind)=>{
    const r=m.newItem(w,title,'kept',date);r[kind]=minute;list.push(r);return r;
  };
  add(w.events,'Afternoon',day,780,'eventStart');
  add(w.events,'Unknown',day,-1,'eventStart');
  add(w.events,'All-day',day,0,'eventStart').eventDuration=1440;
  add(w.events,'Morning',day,480,'eventStart');
  add(w.events,'Other week','2026-12-15',480,'eventStart');
  add(w.tasks,'No exact time',day,-1,'dueMinute');
  add(w.tasks,'Evening',day,1080,'dueMinute');
  add(w.tasks,'Morning task',day,480,'dueMinute');
  add(w.tasks,'Undated','',0,'dueMinute');
  add(w.tasks,'Upcoming','2026-12-13',360,'dueMinute');
  const before=JSON.stringify(w);
  const week=a.weekAgenda(w,day);
  assert.deepEqual(Array.from(week[1].events,r=>r.title),['Unknown','All-day','Morning','Afternoon']);
  assert.deepEqual(Array.from(week[1].tasks,r=>r.title),['Morning task','Evening','No exact time']);
  assert.equal(week[6].tasks[0].title,'Upcoming');
  assert.equal(week[0].events.length,0);
  assert.equal(a.weekAgenda(w,'2026-12-15')[1].events[0].title,'Other week');
  assert.equal(JSON.stringify(w),before);
});

test('month paging anchors at the first and never skips February or a new year',async()=>{
  const a=await harness('data/WeekAgenda.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  assert.equal(a.offsetCalendarMonth('2028-01-31',1),'2028-02-01');
  assert.equal(a.offsetCalendarMonth('2028-03-31',-1),'2028-02-01');
  assert.equal(a.offsetCalendarMonth('2026-12-31',1),'2027-01-01');
  assert.equal(a.offsetCalendarMonth('2026-02-29',1),'');
  assert.equal(a.offsetCalendarMonth('9999-12-31',1),'');
  const w=new m.Workspace();
  const feb=a.monthAgenda(w,'2028-02-29'),flat=Array.from(feb).flatMap(row=>Array.from(row.cells));
  assert.equal(flat[0].day,'');assert.equal(flat[1].day,'2028-02-01');
  assert.equal(flat.filter(c=>c.day).length,29);
  assert.equal(flat.find(c=>c.label==='29').day,'2028-02-29');
  assert.equal(a.monthAgenda(w,'2026-02-01').flatMap(row=>row.cells).filter(c=>c.day).length,28);
});
test('month marks records only on the exact day, keeps counted statuses and leaves input unchanged',async()=>{
  const a=await harness('data/WeekAgenda.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace();
  w.events.push(m.newItem(w,'Dec course','Placed','2026-12-18'),m.newItem(w,'Jan course','Placed','2027-01-01'));
  w.tasks.push(m.newItem(w,'Dec task','Due','2026-12-08'),m.newItem(w,'No date','',''));
  const before=JSON.stringify(w);
  const rows=Array.from(a.monthAgenda(w,'2026-12-18')).flatMap(row=>Array.from(row.cells));
  assert.equal(rows[0].day,'');assert.equal(rows[1].day,'2026-12-01');
  assert.equal(rows.find(r=>r.day==='2026-12-08').tasks,1);
  assert.equal(rows.find(r=>r.day==='2026-12-18').events,1);
  assert.equal(rows.reduce((n,r)=>n+r.events+r.tasks,0),2);
  assert.equal(JSON.stringify(w),before);
});

test('calendar shows real focus only, not legacy, zero-length or impossible durations',async()=>{
  const a=await harness('data/CalendarFocus.ts',{}),f=await harness('data/FocusBridge.ts',{}),
    m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(), t=m.newItem(w,'Synthetic linked task','-','2026-12-08');
  w.tasks.push(t);const now=new Date(2026,11,8,10).getTime();
  f.armFocus(w,1,t.id,now);f.settleFocus(w,now+60000,false);
  f.armFocus(w,2,0,now+180000);f.pauseFocus(w,now+185000);f.resumeFocus(w,now+215000);
  f.settleFocus(w,now+218000,true);
  for(const type of ['legacy','zero','impossible','broken']){
    const r=m.newItem(w,type,'','2026-12-08');
    if(type!=='legacy')r.focusStartedAt=now;
    r.focusEndedAt=type==='broken'?now-1000:now+36000;
    r.focusOutcome='manual';r.focusElapsedSeconds=type==='zero'?0:type==='impossible'?37:5;
    w.sessions.push(r);
  }
  const before=JSON.stringify(w), rows=a.calendarFocusForDay(w,'2026-12-08');
  assert.deepEqual(Array.from(rows,r=>r.range),['10:00:00–10:01:00','10:03:00–10:03:38']);
  assert.equal(rows[0].title,'Synthetic linked task');
  assert.match(rows[0].summary,/已完成.*1 分 0 秒/);
  assert.match(rows[1].summary,/提前结束.*0 分 8 秒/);
  assert.equal(a.calendarFocusForDay(w,'2026-12-09').length,0);
  assert.equal(a.calendarFocusForDay(w,'2026-02-30').length,0);
  assert.equal(w.points,1);assert.equal(JSON.stringify(w),before);
});
test('cross-midnight recorded focus appears once per calendar day but effective duration is shown once',async()=>{
  const a=await harness('data/CalendarFocus.ts',{}), f=await harness('data/FocusBridge.ts',{}),
    wmod=await harness('data/WeekAgenda.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(), start=new Date(2026,11,31,23,59,40).getTime();
  f.armFocus(w,1,0,start);f.settleFocus(w,start+60000,false);
  const before=a.calendarFocusForDay(w,'2026-12-31')[0],after=a.calendarFocusForDay(w,'2027-01-01')[0];
  assert.equal(before.id,after.id);
  assert.equal(before.range,'23:59:40–24:00:00');assert.equal(after.range,'00:00:00–00:00:40');
  assert.match(before.summary,/跨日整段有效 1 分 0 秒/);
  assert.doesNotMatch(after.summary,/1 分 0 秒/);
  const week=wmod.weekAgenda(w,'2026-12-31');
  assert.equal(week[3].focus.length,1);assert.equal(week[4].focus.length,1);
  const jan=wmod.monthAgenda(w,'2027-01-01').flatMap(row=>row.cells);
  assert.equal(jan.find(c=>c.day==='2027-01-01').focus,1);
  assert.equal(w.events.length,0);assert.equal(w.points,1);
});

test('manual study schedules several fresh blocks without changing deadline, rewards or planner receipt',async()=>{
  const a=await harness('data/ManualStudy.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(), t=m.newItem(w,'Review','', '2026-12-09');
  t.dueMinute=540;w.tasks.push(t);w.points=2;w.planUndo=[];
  const now=new Date(2026,11,8,8).getTime(),day='2026-12-08';
  const p=a.manualStudyPreview(w,t.id,day,'18:00',45,now);
  assert.equal(w.events.length,0);assert.throws(()=>a.commitManualStudy(w,p,'18:00',now,false),/确认/);
  const next=a.commitManualStudy(w,p,'18:00',now,true);
  const second=a.manualStudyPreview(next,t.id,day,'18:45',15,now);
  const done=a.commitManualStudy(next,second,'18:45',now,true);
  assert.equal(done.events.length,2);assert.equal(done.events[1].planTaskId,t.id);
  assert.equal(JSON.stringify(done.tasks),JSON.stringify(w.tasks));
  assert.equal(JSON.stringify(done.planUndo),'[]');assert.equal(done.points,2);
  assert.equal(next.events.length,1);assert.equal(w.events.length,0);
});
test('manual study rejects stale preview, invalid minute, overlaps, past and ineligible task with no write',async()=>{
  const a=await harness('data/ManualStudy.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(), day='2026-12-08',t=m.newItem(w,'Review','',day);
  w.tasks.push(t);const now=new Date(2026,11,8,8).getTime();
  const p=a.manualStudyPreview(w,t.id,day,'18:00',30,now);
  for(const [time,duration] of [['18:01',30],['18:00',14],['18:00',481],['23:50',15],['08:00',15]])
    assert.throws(()=>a.manualStudyPreview(w,t.id,day,time,duration,now),/刻度|已经开始/);
  t.title='Changed after preview';
  assert.throws(()=>a.commitManualStudy(w,p,'18:00',now,true),/重新预览/);
  const old=m.newItem(w,'Course','',day);
  old.eventStart=1085;old.eventDuration=30;w.events.push(old);
  assert.throws(()=>a.manualStudyPreview(w,t.id,day,'18:00',15,now),/冲突/);
  old.eventStart=-1;
  assert.throws(()=>a.manualStudyPreview(w,t.id,day,'16:00',15,now),/冲突/);
  t.done=true;
  assert.throws(()=>a.manualStudyPreview(w,t.id,day,'10:00',15,now),/不可选/);
  assert.equal(w.events.length,1);
});

test('single execution reschedule keeps local identity, task and sibling; expires only affected undo',async()=>{
  const a=await harness('data/ManualStudy.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(), day='2026-12-08',now=new Date(2026,11,8,8).getTime();
  const t=m.newItem(w,'Synthetic task','', '2026-12-10');w.tasks.push(t);t.dueMinute=540;
  const row=m.newItem(w,'Study block A','Plan text',day);row.eventStart=1200;row.eventDuration=30;row.planTaskId=t.id;
  const sibling=m.newItem(w,'Study block B','Keep',day);sibling.eventStart=1230;sibling.eventDuration=30;sibling.planTaskId=t.id;
  w.events.push(row,sibling);w.points=7;w.planUndo=[JSON.parse(JSON.stringify(sibling))];
  const p=a.previewStudyMove(w,row,'2026-12-09','18:15',45,now);
  assert.equal(p.fromStart,1200);assert.equal(p.fromDuration,30);
  const moved=a.commitStudyMove(w,row,p,now,true);
  assert.equal(moved.events[0].id,row.id);assert.equal(moved.events[0].planTaskId,t.id);
  assert.equal(moved.events[0].date,'2026-12-09');
  assert.deepEqual([moved.events[0].eventStart,moved.events[0].eventDuration],[1095,45]);
  assert.equal(JSON.stringify(moved.events[1]),JSON.stringify(sibling));
  assert.equal(JSON.stringify(moved.tasks),JSON.stringify(w.tasks));assert.equal(moved.points,7);
  assert.equal(moved.planUndo.length,1);assert.equal(w.events[0].eventStart,1200);
  w.planUndo.push(JSON.parse(JSON.stringify(row)));
  assert.equal(a.commitStudyMove(w,row,p,now,true).planUndo.length,0);
});
test('single execution reschedule refuses foreign, immaterial, stale, started or conflicting changes',async()=>{
  const a=await harness('data/ManualStudy.ts',{}),m=await harness('data/WorkspaceModel.ts',{});
  const w=new m.Workspace(),day='2026-12-08',now=new Date(2026,11,8,8).getTime();
  const row=m.newItem(w,'One','',day);row.eventStart=1200;row.eventDuration=30;row.planTaskId=55;w.events.push(row);
  const expected=JSON.parse(JSON.stringify(row));
  const p=a.previewStudyMove(w,expected,day,'18:00',30,now);
  assert.throws(()=>a.commitStudyMove(w,expected,p,now,false),/确认/);
  assert.throws(()=>a.previewStudyMove(w,expected,day,'20:00',30,now),/没有变化/);
  const privateCourse=m.newItem(w,'Synthetic course','',day);privateCourse.eventStart=1080;
  privateCourse.eventDuration=30;w.events.push(privateCourse);
  assert.throws(()=>a.commitStudyMove(w,expected,p,now,true),/冲突/);
  row.detail='changed';
  assert.throws(()=>a.commitStudyMove(w,expected,p,now,true),/已变化/);
  assert.throws(()=>a.previewStudyMove(w,row,'2026-12-09','18:00',30,new Date(2026,11,8,20).getTime()),/已经开始/);
  row.eventUid='foreign';assert.equal(a.isLocalStudyBlock(row),false);
  assert.throws(()=>a.previewStudyMove(w,row,day,'18:00',30,now),/不可调整/);
  row.eventUid='';row.fixedSeriesId=7;assert.equal(a.isLocalStudyBlock(row),false);
  assert.equal(w.events[0].eventStart,1200);
});

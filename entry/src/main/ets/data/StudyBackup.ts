import { CardEvidence, Item, Workspace, cloneWorkspace, validDay } from './WorkspaceModel';

import { appendPrerequisite, MAX_TASK_DEPENDENCIES } from './TaskPrerequisites';

const FORMAT = 'study-anchor-harmony-study-data';
const VERSION = 1;
const LINKED_VERSION = 2;
const ROW_LIMIT = 300;
export const BACKUP_BYTES = 4 * 1024 * 1024;

export class BackupTaskLink {
  task: number = 0;
  prerequisite: number = 0;
}

export class StudyBackup {
  format: string = FORMAT;
  version: number = VERSION;
  tasks: Item[] = [];
  taskLinks?: BackupTaskLink[];
  events: Item[] = [];
  notes: Item[] = [];
  cards: Item[] = [];
}

export class BackupMerge {
  data: Workspace = new Workspace();
  added: number = 0;
  skipped: number = 0;
  linksAdded: number = 0;
  linksKept: number = 0;
}

function invalid(): Error { return Error('不是有效的 Study Anchor 鸿蒙学习数据备份，未导入。'); }

function object(value: unknown): Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string,unknown>;
}

function str(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)) throw invalid();
  return value;
}

function num(value: unknown, lo: number, hi: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < lo || value > hi) throw invalid();
  return value;
}

function row(value: unknown, kind: string): Item {
  const r = object(value);
  const result = new Item();
  result.title = str(r.title,200);
  result.detail = str(r.detail,40000);
  result.date = str(r.date,10);
  if (!result.title.trim() || ((kind !== 'tasks' || result.date) && !validDay(result.date))) throw invalid();
  if (kind === 'tasks') {
    if (typeof r.done !== 'boolean') throw invalid();
    result.done = r.done;
    result.checks = num(r.checks,0,1);
    result.dueMinute = num(r.dueMinute ?? -1,-1,1439);
    result.canvasKey = str(r.canvasKey ?? '',80);
    if (result.canvasKey && !/^[1-9][0-9]*:[1-9][0-9]*:[1-9][0-9]*$/.test(result.canvasKey)) throw invalid();
    result.priority = str(r.priority ?? 'normal',24);
    result.status = str(r.status ?? 'todo',24);
  } else if (kind === 'events') {
    result.eventStart = num(r.eventStart ?? -1,-1,1439);
    result.eventDuration = num(r.eventDuration ?? 0,0,1440);
    if ((result.eventStart === -1 && result.eventDuration !== 0) ||
        (result.eventStart >= 0 && result.eventStart + result.eventDuration > 1440)) throw invalid();
    result.eventLocation = str(r.eventLocation ?? '',4096);
    result.eventUid = str(r.eventUid ?? '',4096);
  } else if (kind === 'cards') {
    result.checks = num(r.checks,0,1000000);
    if (r.cardEvidence!==undefined) {
      const raw=object(r.cardEvidence);
      const snapshot=new CardEvidence();
      snapshot.excerpt=str(raw.excerpt,252);
      snapshot.source=str(raw.source,240);
      snapshot.cue=str(raw.cue ?? '',80);
      if (!snapshot.excerpt.trim() || !snapshot.source.trim()) throw invalid();
      result.cardEvidence=snapshot;
    }
    if (r.lastReviewDay !== undefined) {
      const last = str(r.lastReviewDay,10);
      if (!validDay(last) || last >= result.date) throw invalid();
      result.lastReviewDay = last;
    }
  } else {
    result.sourceFile = str(r.sourceFile ?? '',200);
    result.sourceWeb = str(r.sourceWeb ?? '',160);
    if (result.sourceWeb && !/^https:\/\/oc\.sjtu\.edu\.cn\/api\/v1\/courses\/[1-9][0-9]*(?:\/pages\/page_id:[1-9][0-9]*|\/discussion_topics\/[1-9][0-9]*|\?include%5B%5D=syllabus_body)$/.test(result.sourceWeb)) throw invalid();
    if (/[\\/]/.test(result.sourceFile)) throw invalid();
  }
  return result;
}

function rows(values: unknown, kind: string): Item[] {
  if (!Array.isArray(values) || values.length > ROW_LIMIT) throw invalid();
  return values.map((value:unknown): Item => row(value,kind));
}

function graphError(): Error { return Error('待办依赖缺失、重复或形成循环，未写入任何记录。'); }

function validateLinks(input: unknown, tasks: Item[]): BackupTaskLink[] {
  if(!Array.isArray(input)||input.length>tasks.length*MAX_TASK_DEPENDENCIES) throw graphError();
  const seen=new Set<string>();
  const graph: number[][]=tasks.map((_task:Item):number[]=>[]);
  const indegree: number[]=tasks.map(()=>0);
  const keys=tasks.map(t=>key(t,'tasks'));
  const counts=new Map<string,number>();
  for(const k of keys) counts.set(k,(counts.get(k)??0)+1);
  const links: BackupTaskLink[]=[];
  for(const value of input) {
    const r=object(value);
    if(Object.keys(r).sort().join(',')!=='prerequisite,task') throw graphError();
    const task=num(r.task,0,tasks.length-1), parent=num(r.prerequisite,0,tasks.length-1);
    const id=task.toString()+':'+parent.toString();
    if(task===parent || seen.has(id) || counts.get(keys[task])!==1 || counts.get(keys[parent])!==1 ||
       indegree[task]>=MAX_TASK_DEPENDENCIES) throw graphError();
    seen.add(id);
    graph[parent].push(task);
    indegree[task]++;
    const link=new BackupTaskLink();link.task=task;link.prerequisite=parent;
    links.push(link);
  }
  const ready: number[]=[];
  for(let i=0;i<indegree.length;i++) if(indegree[i]===0) ready.push(i);
  for(let i=0;i<ready.length;i++) {
    for(const child of graph[ready[i]]) if(--indegree[child]===0) ready.push(child);
  }
  if(ready.length!==tasks.length) throw graphError();
  return links;
}

function exportLinks(tasks: Item[], portable: Item[]): BackupTaskLink[] {
  const ids=new Map<number,number>();
  const links: BackupTaskLink[]=[];
  tasks.forEach((t:Item,i:number)=>{ids.set(t.id,i);});
  if(ids.size!==tasks.length) throw graphError();
  tasks.forEach((t:Item,i:number)=>{
    for(const id of t.prerequisiteIds??[]) {
      const j=ids.get(id);
      if(j===undefined) throw Error('有待办的前置项已不存在。请先移除失效依赖，再备份。');
      const link=new BackupTaskLink();link.task=i;link.prerequisite=j;links.push(link);
    }
  });
  return validateLinks(links,portable);
}

export function makeStudyBackup(data: Workspace): StudyBackup {
  const out = new StudyBackup();
  out.tasks = rows(data.tasks,'tasks');
  const links=exportLinks(data.tasks,out.tasks);
  if(links.length){out.version=LINKED_VERSION;out.taskLinks=links;}
  out.events = rows(data.events,'events');
  out.notes = rows(data.notes,'notes');
  out.cards = rows(data.cards,'cards');
  return out;
}

export function readStudyBackup(raw: string): StudyBackup {
  let parsed: unknown;
  try { parsed = JSON.parse(raw) as unknown; } catch (_error) { throw invalid(); }
  const obj = object(parsed);
  if (obj.format !== FORMAT || (obj.version !== VERSION && obj.version !== LINKED_VERSION) ||
      (obj.version === VERSION && obj.taskLinks !== undefined)) throw invalid();
  const out = new StudyBackup();
  out.tasks = rows(obj.tasks,'tasks');
  if(obj.version===LINKED_VERSION){out.version=LINKED_VERSION;out.taskLinks=validateLinks(obj.taskLinks,out.tasks);}
  out.events = rows(obj.events,'events');
  out.notes = rows(obj.notes,'notes');
  out.cards = rows(obj.cards,'cards');
  return out;
}

function key(item: Item, kind: string): string {
  if (kind === 'tasks' && item.canvasKey) return 'canvas:' + item.canvasKey;
  if (kind === 'events' && item.eventUid) return JSON.stringify([item.eventUid,item.date,item.eventStart]);
  return JSON.stringify(row(item,kind));
}

function append(result: BackupMerge, existing: Item[], draft: Item[], kind: string): void {
  if (draft.length === 0) return;
  const ids = new Set<string>();
  for (const item of existing) ids.add(key(item,kind));
  for (const item of draft) {
    const identity = key(item,kind);
    if (ids.has(identity)) { result.skipped++; continue; }
    if (existing.length >= ROW_LIMIT || !Number.isSafeInteger(result.data.nextId+1)) {
      throw Error('本机容量不足，未导入任何记录。');
    }
    const added = row(item,kind);
    added.id = result.data.nextId++;
    existing.push(added);
    ids.add(identity);
    result.added++;
  }
}

function restoreLinks(result: BackupMerge, original: Workspace, draft: StudyBackup): void {
  if(draft.version===VERSION && draft.taskLinks===undefined) return;
  if(draft.version!==LINKED_VERSION) throw invalid();
  const links=validateLinks(draft.taskLinks,draft.tasks);
  if(!links.length) return;
  const assets=new Map<string,Item[]>();
  for(const item of result.data.tasks) {
    const id=key(item,'tasks');
    const list=assets.get(id)??[];
    list.push(item);assets.set(id,list);
  }
  const saved=new Set<number>(original.tasks.map(t=>t.id));
  const resolvedByIndex=new Map<number,Item>();
  for(const edge of links) {
    for(const i of [edge.task,edge.prerequisite]) {
      if(resolvedByIndex.has(i)) continue;
      const source=draft.tasks[i];
      const candidates=assets.get(key(source,'tasks'))??[];
      if(candidates.length!==1 || JSON.stringify(row(candidates[0],'tasks'))!==JSON.stringify(row(source,'tasks')))
        throw Error('本机待办与备份不一致或无法唯一匹配，未恢复任何内容。');
      resolvedByIndex.set(i,candidates[0]);
    }
  }
  const proposed=new Map<number,number[]>();
  for(const edge of links) {
    const task=resolvedByIndex.get(edge.task), prerequisite=resolvedByIndex.get(edge.prerequisite);
    if(!task||!prerequisite) throw graphError();
    const values=proposed.get(task.id)??[];
    values.push(prerequisite.id);proposed.set(task.id,values);
  }
  for(const task of result.data.tasks) {
    const linksForTask=proposed.get(task.id);
    if(!linksForTask) continue;
    if(saved.has(task.id)) {
      const local=task.prerequisiteIds??[];
      if(local.length!==linksForTask.length||linksForTask.some(id=>!local.includes(id))) {
        throw Error('已有待办的前置关系与备份不同；未覆盖或写入任何内容。');
      }
      result.linksKept+=linksForTask.length;
      continue;
    }
    for(const id of linksForTask) task.prerequisiteIds=appendPrerequisite(result.data.tasks,task.id,task.prerequisiteIds??[],id);
    result.linksAdded+=linksForTask.length;
  }
}

export function mergeStudyBackup(data: Workspace, draft: StudyBackup): BackupMerge {
  const result = new BackupMerge();
  result.data = cloneWorkspace(data);
  append(result,result.data.tasks,draft.tasks,'tasks');
  restoreLinks(result,data,draft);
  append(result,result.data.events,draft.events,'events');
  append(result,result.data.notes,draft.notes,'notes');
  append(result,result.data.cards,draft.cards,'cards');
  if (result.data.notes.reduce((sum:number,n:Item):number => sum+n.detail.length,0) > 750000 &&
      result.data.notes.length !== data.notes.length) throw Error('本机知识库空间不足，未导入任何记录。');
  return result;
}

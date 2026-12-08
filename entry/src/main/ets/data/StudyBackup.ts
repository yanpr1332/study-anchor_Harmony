import { CardEvidence, Item, Workspace, cloneWorkspace, validDay } from './WorkspaceModel';

const FORMAT = 'study-anchor-harmony-study-data';
const VERSION = 1;
const ROW_LIMIT = 300;
export const BACKUP_BYTES = 4 * 1024 * 1024;

export class StudyBackup {
  format: string = FORMAT;
  version: number = VERSION;
  tasks: Item[] = [];
  events: Item[] = [];
  notes: Item[] = [];
  cards: Item[] = [];
}

export class BackupMerge {
  data: Workspace = new Workspace();
  added: number = 0;
  skipped: number = 0;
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
    if (result.sourceWeb && !/^https:\/\/oc\.sjtu\.edu\.cn\/api\/v1\/courses\/[1-9][0-9]*(?:\/pages\/page_id:[1-9][0-9]*|\?include%5B%5D=syllabus_body)$/.test(result.sourceWeb)) throw invalid();
    if (/[\\/]/.test(result.sourceFile)) throw invalid();
  }
  return result;
}

function rows(values: unknown, kind: string): Item[] {
  if (!Array.isArray(values) || values.length > ROW_LIMIT) throw invalid();
  return values.map((value:unknown): Item => row(value,kind));
}

export function makeStudyBackup(data: Workspace): StudyBackup {
  const out = new StudyBackup();
  out.tasks = rows(data.tasks,'tasks');
  out.events = rows(data.events,'events');
  out.notes = rows(data.notes,'notes');
  out.cards = rows(data.cards,'cards');
  return out;
}

export function readStudyBackup(raw: string): StudyBackup {
  let parsed: unknown;
  try { parsed = JSON.parse(raw) as unknown; } catch (_error) { throw invalid(); }
  const obj = object(parsed);
  if (obj.format !== FORMAT || obj.version !== VERSION) throw invalid();
  const out = new StudyBackup();
  out.tasks = rows(obj.tasks,'tasks');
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

export function mergeStudyBackup(data: Workspace, draft: StudyBackup): BackupMerge {
  const result = new BackupMerge();
  result.data = cloneWorkspace(data);
  append(result,result.data.tasks,draft.tasks,'tasks');
  append(result,result.data.events,draft.events,'events');
  append(result,result.data.notes,draft.notes,'notes');
  append(result,result.data.cards,draft.cards,'cards');
  if (result.data.notes.reduce((sum:number,n:Item):number => sum+n.detail.length,0) > 750000 &&
      result.data.notes.length !== data.notes.length) throw Error('本机知识库空间不足，未导入任何记录。');
  return result;
}

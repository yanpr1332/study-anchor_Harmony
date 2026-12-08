import { cloneWorkspace, newItem, validDay } from './WorkspaceModel';
import type { Item, Workspace } from './WorkspaceModel';

export const NOTE_SHARE_MAX_BYTES = 262144;
const FORMAT = 'study-anchor-note-share';
const VERSION = 1;

export class NoteShare {
  title: string = '';
  body: string = '';
}

export class NoteShareSnapshot extends NoteShare {
  id: number = 0;
  revision: number = 0;
}

function checkedTitle(value: unknown): string {
  if (typeof value!=='string'||!value.trim()||value.length>200||/[\x00-\x1F\x7F\uFFFD]/.test(value)) {
    throw Error('笔记标题无法导入或导出。');
  }
  return value;
}

function checkedBody(value: unknown): string {
  if (typeof value!=='string'||!value.trim()||value.length>40000||/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFD]/.test(value)) {
    throw Error('笔记正文为空、含不可读内容或超过 40000 字符。');
  }
  return value;
}

export function previewNoteShare(data: Workspace, id: number): NoteShareSnapshot {
  if (!Number.isSafeInteger(id)||id<1) throw Error('请先选择一份本机笔记。');
  const matches=data.notes.filter((note:Item)=>note.id===id);
  if (matches.length!==1) throw Error('找不到这份笔记，请重新选择。');
  const note=matches[0];
  const checked=new NoteShareSnapshot();
  checked.id=id;checked.title=checkedTitle(note.title);checked.body=checkedBody(note.detail);
  checked.revision=note.knowledgeRevision??0;
  return checked;
}

export function makeNoteShare(data: Workspace, preview: NoteShareSnapshot, confirmed: boolean): string {
  if (!confirmed) throw Error('请先预览并确认只保存这份笔记。');
  const live=previewNoteShare(data,preview.id);
  if (live.revision!==preview.revision || live.title!==preview.title || live.body!==preview.body) {
    throw Error('笔记已经修改，请重新预览。');
  }
  // Never serialize Item, paths, source URLs, account data or whole Workspace.
  return JSON.stringify({format:FORMAT,version:VERSION,title:live.title,body:live.body},null,2)+'\n';
}

export function readNoteShare(raw: string): NoteShare {
  if (!raw.length||raw.length>NOTE_SHARE_MAX_BYTES) throw Error('单篇知识包超过上限，未导入。');
  let decoded: unknown;
  try { decoded=JSON.parse(raw) as unknown; } catch { throw Error('不是有效的单篇知识包，未导入。'); }
  if (!decoded||typeof decoded!=='object'||Array.isArray(decoded)) throw Error('不是有效的单篇知识包，未导入。');
  const r=decoded as Record<string,unknown>;
  if (Object.keys(r).sort().join(',')!=='body,format,title,version'||r.format!==FORMAT||r.version!==VERSION) {
    throw Error('不是受支持的单篇知识包，未导入。');
  }
  const out=new NoteShare();
  out.title=checkedTitle(r.title);out.body=checkedBody(r.body);
  return out;
}

export function sameSharedNote(data: Workspace, note: NoteShare): boolean {
  return data.notes.some((row:Item)=>row.title===note.title&&row.detail===note.body);
}

export function mergeSharedNote(data: Workspace, draft: NoteShare, day: string, confirmed: boolean): Workspace {
  if (!confirmed || !validDay(day)) throw Error('请先预览并确认导入。');
  const title=checkedTitle(draft.title), body=checkedBody(draft.body);
  if (sameSharedNote(data,draft)) throw Error('标题和正文均相同，未重复导入。');
  if (data.notes.length>=300||!Number.isSafeInteger(data.nextId+1)||
      data.notes.reduce((sum:number,n:Item)=>sum+n.detail.length,0)+body.length>750000) {
    throw Error('本机知识库空间不足，未导入。');
  }
  const next=cloneWorkspace(data);
  // The receiving device owns its local date and ID; preserve authored whitespace.
  const row=newItem(next,title,'',day);
  row.title=title;row.detail=body;
  next.notes.unshift(row);
  return next;
}

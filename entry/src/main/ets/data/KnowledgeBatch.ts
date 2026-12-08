import { isLatexFile, validateLatexKnowledge } from './LatexKnowledge';
import { localEmailKnowledge } from './EmailKnowledge';
import { localHtmlKnowledge } from './HtmlKnowledge';
import { knowledgeTranscript } from './TranscriptBridge';
import { Item, Workspace, cloneWorkspace, newItem } from './WorkspaceModel';

export const KNOWLEDGE_BATCH_LIMIT = 8;
const MAX_TOTAL = 240000;
const MAX_PER_NOTE = 40000;

export class KnowledgeFile {
  name: string;
  body: string;
  duplicate: boolean = false;
  constructor(name: string, body: string) { this.name = name; this.body = body; }
}

export class KnowledgeBatch {
  data: Workspace = new Workspace();
  files: KnowledgeFile[] = [];
  accepted: number = 0;
  duplicates: number = 0;
  firstId: number = 0;
}

export function prepareKnowledge(name: string, suffix: string, raw: string): KnowledgeFile {
  if (name.length > 200 || /[\\/\x00-\x1F\x7F]/.test(name) ||
      !name.toLowerCase().endsWith(suffix) || !['.md','.txt','.srt','.vtt','.html','.htm','.eml','.tex','.latex'].includes(suffix)) {
    throw Error('文件名或类型不受支持。');
  }
  if (isLatexFile(name)) validateLatexKnowledge(raw);
  const body = suffix === '.html' || suffix === '.htm' ? localHtmlKnowledge(raw) :
    suffix === '.eml' ? localEmailKnowledge(raw) :
    suffix === '.srt' || suffix === '.vtt' ? knowledgeTranscript(raw,suffix) : raw;
  if (!body.trim() || body.length > MAX_PER_NOTE) throw Error('正文为空或超过 40000 字符。');
  return new KnowledgeFile(name,body);
}

export function planKnowledgeBatch(workspace: Workspace, files: KnowledgeFile[], day: string): KnowledgeBatch {
  if (!files.length || files.length > KNOWLEDGE_BATCH_LIMIT) throw Error('每批请选择 1 到 8 个本机文件。');
  const total = files.reduce((sum,f)=>sum+f.body.length,0);
  if (total > MAX_TOTAL) throw Error('整批正文超过 240000 字符，未导入任何文件。');
  const result = new KnowledgeBatch();
  result.data = cloneWorkspace(workspace);
  const seen = new Set<string>(workspace.notes.map(n=>n.detail));
  let chars = workspace.notes.reduce((sum,n)=>sum+n.detail.length,0);
  const newNotes: Item[] = [];
  for (const file of files) {
    const entry = new KnowledgeFile(file.name,file.body);
    result.files.push(entry);
    if (seen.has(entry.body)) {
      entry.duplicate = true;
      result.duplicates++;
      continue;
    }
    if (result.data.notes.length + newNotes.length >= 300 || chars + entry.body.length > 750000 ||
        !Number.isSafeInteger(result.data.nextId+1)) throw Error('本机知识库容量不足，未导入任何文件。');
    const dot = entry.name.lastIndexOf('.');
    const title = entry.name.slice(0,dot).trim().slice(0,80) || '导入文档';
    const note = newItem(result.data,title,'',day);
    note.detail = entry.body;
    note.sourceFile = entry.name;
    newNotes.push(note);
    seen.add(entry.body);
    chars += entry.body.length;
    if (!result.firstId) result.firstId = note.id;
    result.accepted++;
  }
  result.data.notes = newNotes.concat(result.data.notes);
  return result;
}

import { CardEvidence } from './WorkspaceModel';
import type { Item } from './WorkspaceModel';
import type { EvidenceHit } from './KnowledgeEvidence';

export function captureCardEvidence(hit: EvidenceHit): CardEvidence {
  const note=hit.note;
  const displayed=hit.excerpt;
  const raw=displayed.replace(/^…/,'').replace(/…$/,'');
  if(hit.label!=='正文匹配'||!raw.trim()||displayed.length>252 ||
    (!note.detail.includes(displayed)&&!note.detail.includes(raw))) throw Error('必须从现有笔记选择可核对的原文。');
  const out=new CardEvidence();
  out.noteId=note.id;out.noteRevision=note.knowledgeRevision??0;
  out.excerpt=displayed;
  out.source=note.sourceFile||note.sourceWeb||'本机笔记：'+note.title;
  out.cue=hit.cue;
  return out;
}
export function cardEvidenceCurrent(evidence: CardEvidence, notes: Item[]): boolean {
  if(!evidence.noteId) return false;
  const note=notes.find(r=>r.id===evidence.noteId);
  if(!note || (note.knowledgeRevision??0)!==evidence.noteRevision) return false;
  const label=note.sourceFile||note.sourceWeb||'本机笔记：'+note.title;
  const raw=evidence.excerpt.replace(/^…/,'').replace(/…$/,'');
  return label===evidence.source && raw.trim().length>0 &&
    (note.detail.includes(evidence.excerpt)||note.detail.includes(raw)) &&
    (!evidence.cue||note.detail.includes(evidence.cue));
}
export function assertEvidenceForGrade(card: Item,notes: Item[]): void {
  if(card.cardEvidence && !cardEvidenceCurrent(card.cardEvidence,notes)) throw Error('原文引用已变更或不可用，不能评分。');
}

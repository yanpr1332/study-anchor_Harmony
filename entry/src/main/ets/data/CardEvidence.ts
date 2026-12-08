import { CardEvidence, EvidenceArchive } from './WorkspaceModel';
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

export function replaceCardEvidence(card: Item,notes: Item[],draft: CardEvidence,expected: number,confirmed: boolean,now: number): void {
  const previous=card.cardEvidence;
  if(!confirmed) throw Error('请先确认新原文支持原有答案。');
  if(!previous || (card.reviewRevision??0)!==expected) throw Error('卡片已经变化，请重新打开。');
  if(!cardEvidenceCurrent(draft,notes)) throw Error('新原文已变化或不可用，请重新选择。');
  if(!Number.isSafeInteger(now)||now<=0) throw Error('无法确定归档时间。');
  if(previous.noteId===draft.noteId && previous.noteRevision===draft.noteRevision &&
      previous.source===draft.source && previous.excerpt===draft.excerpt && previous.cue===draft.cue) {
    throw Error('此引用没有变化。');
  }
  const old=new EvidenceArchive();
  old.excerpt=previous.excerpt;old.source=previous.source;old.cue=previous.cue;old.archivedAt=now;
  card.evidenceArchives=[old,...(card.evidenceArchives??[])].slice(0,10);
  card.cardEvidence=JSON.parse(JSON.stringify(draft)) as CardEvidence;
  card.reviewRevision=expected+1;
}

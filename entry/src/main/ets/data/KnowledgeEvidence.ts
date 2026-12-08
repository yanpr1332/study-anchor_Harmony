import { isLatexFile, latexLineWithoutComment, localLatexReading } from './LatexKnowledge';
import { fuzzySubstringMatch, normalizeFuzzy } from '../vendor/desktop/knowledge-search-text';
import { transcriptEvidenceRange, transcriptCueHeader } from '../vendor/desktop/timed-transcript';
import type { Item } from './WorkspaceModel';

const MAX_QUERY = 100;
const EXCERPT = 250;
export const MAX_VISIBLE_HITS = 50;
const APPROX_NOTES = 60;
const APPROX_DOC_CHARS = 1800;
const APPROX_RESULTS = 12;
const APPROX_CHAR_BUDGET = 36000;

export class EvidenceHit {
  note: Item;
  excerpt: string = '';
  label: string = '';
  cue: string = '';
  constructor(note: Item) { this.note = note; }
}

function latexSourceMatch(body:string, query:string): string {
  if (!normalizeFuzzy(localLatexReading(body)).includes(query)) return '';
  // Keep exact source. Start each window at a line boundary where possible,
  // so an inline comment cannot become searchable by dropping its % marker.
  for (let offset=0;offset<body.length;) {
    let start = offset;
    if (start > 0 && body.charAt(start-1)!=='\n') {
      const lineStart = body.lastIndexOf('\n',start-1)+1;
      if (start-lineStart<=60) start=lineStart;
      else if (latexLineWithoutComment(body.slice(lineStart,start)).length<start-lineStart) {
        const next=body.indexOf('\n',start);
        if (next<0) break;
        offset=next+1;
        continue;
      }
    }
    const end=Math.min(body.length,start+EXCERPT);
    const crop=body.slice(start,end);
    if (normalizeFuzzy(localLatexReading(crop)).includes(query)) {
      return (start ? '…' : '')+crop+(end<body.length ? '…' : '');
    }
    if (end===body.length) break;
    offset+=60;
  }
  return '';
}

function windowMatch(body: string, phrase: string, query: string): string {
  const at = body.toLowerCase().indexOf(phrase.toLowerCase());
  // A case mapping may expand code points; always recheck the original slice.
  if (at >= 0) {
    const start = Math.max(0,at-40);
    const end = Math.min(body.length,start+EXCERPT);
    const crop = body.slice(start,end);
    if (normalizeFuzzy(crop).includes(query)) return (start ? '…' : '')+crop+(end < body.length ? '…' : '');
  }
  // Normalized offsets need not equal source offsets. Match bounded original
  // windows with overlap and return the source characters, never a guess.
  for (let start = 0; start < body.length; start += 60) {
    const end = Math.min(body.length,start+EXCERPT);
    const crop = body.slice(start,end);
    if (normalizeFuzzy(crop).includes(query)) return (start ? '…' : '')+crop+(end < body.length ? '…' : '');
    if (end === body.length) break;
  }
  return '';
}

class ApproxBudget {
  remaining: number = APPROX_CHAR_BUDGET;
}

function approxSegment(text: string, query: string, budget: ApproxBudget): string {
  for (let offset=0;offset<text.length&&budget.remaining>0;offset+=160) {
    const start=offset>0 && /[\udc00-\udfff]/.test(text.charAt(offset)) ? offset+1 : offset;
    let end=Math.min(text.length,start+EXCERPT,start+budget.remaining);
    if (end<text.length&&/[\ud800-\udbff]/.test(text.charAt(end-1))) end--;
    if (end<=start) break;
    const raw=text.slice(start,end);
    budget.remaining-=raw.length;
    if (fuzzySubstringMatch(query,raw,1)?.distance===1) return (start?'…':'')+raw+(end<text.length?'…':'');
    if (end===text.length) break;
  }
  return '';
}

function approximateKnowledge(note: Item, query: string, budget: ApproxBudget): EvidenceHit | null {
  const hit=new EvidenceHit(note);
  hit.label='容错建议';
  if (/\.(?:srt|vtt)$/i.test(note.sourceFile??'')) {
    // Never match against a cue's header, nor join different caption bodies.
    const input=note.detail.slice(0,APPROX_DOC_CHARS);
    for (const segment of input.split(/\n\n+/)) {
      const timing=transcriptEvidenceRange(segment);
      const first=segment.indexOf('\n');
      if (!timing||first<0) continue;
      hit.excerpt=approxSegment(segment.slice(first+1),query,budget);
      if (hit.excerpt) {hit.cue=transcriptCueHeader(timing);return hit;}
    }
  } else if (!isLatexFile(note.sourceFile??'')) {
    // TeX remains exact-only for body search; approximations must expose
    // an original slice rather than a transformed, guessed offset.
    hit.excerpt=approxSegment(note.detail.slice(0,APPROX_DOC_CHARS),query,budget);
    if (hit.excerpt) return hit;
  }
  hit.excerpt=approxSegment(note.title,query,budget) || approxSegment(note.sourceFile??'',query,budget);
  return hit.excerpt ? hit : null;
}

export function findKnowledgeEvidence(notes: Item[], input: string, allowTypo: boolean = false): EvidenceHit[] {
  const phrase = input.trim().slice(0,MAX_QUERY);
  const query = normalizeFuzzy(phrase);
  if (!query) return [];
  const results: EvidenceHit[] = [];
  for (const note of notes) {
    const hit = new EvidenceHit(note);
    const timed = /\.(?:srt|vtt)$/i.test(note.sourceFile ?? '');
    if (timed) {
      // Caption notes store cue boundaries as blank lines and canonical
      // headers. Never borrow a timecode from another cue or from a TXT/MD.
      for (const segment of note.detail.split(/\n\n+/)) {
        const timing = transcriptEvidenceRange(segment);
        const boundary = segment.indexOf('\n');
        const body = timing && boundary >= 0 ? segment.slice(boundary+1) : segment;
        const found = windowMatch(body,phrase,query);
        if (!found) continue;
        hit.excerpt = found;
        if (timing) hit.cue = transcriptCueHeader(timing);
        break;
      }
    } else {
      hit.excerpt = isLatexFile(note.sourceFile ?? '') ? latexSourceMatch(note.detail,query) :
        windowMatch(note.detail,phrase,query);
    }
    if (hit.excerpt) hit.label = '正文匹配';
    else if (normalizeFuzzy(note.title).includes(query)) { hit.excerpt = note.title; hit.label = '标题匹配'; }
    else if (normalizeFuzzy(note.sourceFile ?? '').includes(query)) { hit.excerpt = note.sourceFile; hit.label = '文件名匹配'; }
    else if (normalizeFuzzy(note.sourceWeb ?? '').includes(query)) { hit.excerpt = note.sourceWeb; hit.label = '来源匹配'; }
    else continue;
    results.push(hit);
  }
  const querySize=Array.from(query).length;
  if (!allowTypo || querySize<4 || querySize>60 || results.length>=MAX_VISIBLE_HITS) return results;
  const exactIds=new Set<number>(results.map(hit=>hit.note.id));
  const budget=new ApproxBudget();
  let added=0;
  // Exact results always come first; approximations have a hard work budget.
  for (const note of notes.slice(0,APPROX_NOTES)) {
    if (budget.remaining<=0 || added===APPROX_RESULTS || results.length>=MAX_VISIBLE_HITS) break;
    if (exactIds.has(note.id)) continue;
    const found=approximateKnowledge(note,query,budget);
    if (!found) continue;
    results.push(found);
    exactIds.add(note.id);
    added++;
  }
  return results;
}

export function evidenceAnswer(hit: EvidenceHit): string {
  const source = hit.note.sourceFile || hit.note.sourceWeb || '本机笔记：' + hit.note.title;
  return hit.excerpt + '\n\n来源：' + source + (hit.cue ? '\n' + hit.cue : '');
}

export function firstKnowledgeEvidence(note: Item): EvidenceHit {
  const hit=new EvidenceHit(note);
  let body=note.detail.trim();
  if (isLatexFile(note.sourceFile ?? '')) {
    const line=body.split(/\r?\n/).find(v=>localLatexReading(v).trim().length>0);
    if (line) body=line.trim();
  }
  if (/\.(?:srt|vtt)$/i.test(note.sourceFile ?? '')) {
    for (const segment of body.split(/\n\n+/)) {
      const timing=transcriptEvidenceRange(segment);
      const boundary=segment.indexOf('\n');
      const line=boundary>=0 ? segment.slice(boundary+1).trim() : '';
      if(timing && line) {hit.cue=transcriptCueHeader(timing);body=line;break;}
    }
  }
  let stop=Math.min(EXCERPT,body.length);
  if (stop<body.length && /[\ud800-\udbff]/.test(body[stop-1])) stop--;
  hit.excerpt=body.slice(0,stop)+(stop<body.length?'…':'');
  hit.label='正文匹配';
  return hit;
}

// Deliberately bounded subset of RFC 5322 and MIME (RFC 2045/2046).
const MAX_MESSAGE = 512 * 1024;
const MAX_HEADER = 16384;
const MAX_BODY = 40000;
const INVALID = '不支持该邮件格式。请选择包含 UTF-8 纯文本正文的 EML，不支持附件。';
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

class Entity {
  headers: Map<string,string> = new Map<string,string>();
  body: string = '';
}

function media(entity: Entity): string {
  return (entity.headers.get('content-type') ?? 'text/plain').split(';')[0].trim().toLowerCase();
}

function splitEntity(source: string): Entity {
  const separator = source.indexOf('\n\n');
  if (separator < 1 || separator > MAX_HEADER) throw Error(INVALID);
  const result = new Entity();
  let name = '';
  for (const line of source.slice(0, separator).split('\n')) {
    if (line.length > 998) throw Error(INVALID);
    if (/^[ \t]/.test(line)) {
      if (!name) throw Error(INVALID);
      if (result.headers.has(name)) result.headers.set(name, (result.headers.get(name) ?? '') + ' ' + line.trim());
      continue;
    }
    const colon = line.indexOf(':');
    if (colon < 1 || !/^[!-9;-~]+$/.test(line.slice(0,colon))) throw Error(INVALID);
    name = line.slice(0,colon).toLowerCase();
    if (name === 'content-type' || name === 'content-transfer-encoding' || name === 'content-disposition') {
      if (result.headers.has(name)) throw Error(INVALID);
      result.headers.set(name,line.slice(colon+1).trim());
    }
  }
  result.body = source.slice(separator+2);
  return result;
}

function encodedText(source: string, encoding: string): string {
  let escaped = '';
  if (encoding === 'base64') {
    const data = source.replace(/[ \t\n]/g,'');
    if (!data || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw Error(INVALID);
    for (let i=0;i<data.length;i+=4) {
      const a = BASE64.indexOf(data.charAt(i));
      const b = BASE64.indexOf(data.charAt(i+1));
      const c = BASE64.indexOf(data.charAt(i+2));
      const d = BASE64.indexOf(data.charAt(i+3));
      if ((c < 0 && (b & 15) !== 0) || (d < 0 && c >= 0 && (c & 3) !== 0)) throw Error(INVALID);
      escaped += percent((a<<2)|(b>>4));
      if (c >= 0) escaped += percent(((b&15)<<4)|(c>>2));
      if (d >= 0) escaped += percent(((c&3)<<6)|d);
      if (escaped.length > MAX_BODY * 12) throw Error(INVALID);
    }
  } else {
    for (let i=0;i<source.length;i++) {
      const code = source.charCodeAt(i);
      if (code === 61) {
        if (source.charAt(i+1) === '\n') { i++; continue; }
        const byte = source.slice(i+1,i+3);
        if (!/^[0-9a-f]{2}$/i.test(byte)) throw Error(INVALID);
        escaped += '%' + byte;
        i+=2;
      } else {
        if (code > 126 || (code < 32 && code !== 9 && code !== 10)) throw Error(INVALID);
        escaped += percent(code);
      }
    }
  }
  try { return decodeURIComponent(escaped); } catch (_) { throw Error(INVALID); }
}

function percent(byte: number): string {
  return '%' + byte.toString(16).padStart(2,'0');
}

function disposition(entity: Entity): void {
  const value = entity.headers.get('content-disposition');
  if (value !== undefined && value.toLowerCase() !== 'inline') throw Error(INVALID);
}

function plain(entity: Entity): string {
  disposition(entity);
  const type = entity.headers.get('content-type') ?? 'text/plain';
  const match = /^text\/plain(?:[ \t]*;[ \t]*charset[ \t]*=[ \t]*(?:"(utf-8|us-ascii)"|(utf-8|us-ascii)))?[ \t]*$/i.exec(type);
  if (!match) throw Error(INVALID);
  const ascii = (match[1] ?? match[2] ?? 'us-ascii').toLowerCase() === 'us-ascii';
  const encoding = (entity.headers.get('content-transfer-encoding') ?? '7bit').toLowerCase();
  const raw = entity.body;
  if (encoding === '7bit' && /[^\x00-\x7F]/.test(raw)) throw Error(INVALID);
  const body = encoding === '7bit' || encoding === '8bit' ? raw :
    encoding === 'base64' || encoding === 'quoted-printable' ? encodedText(raw,encoding) : '';
  const clean = body.replace(/\r\n/g,'\n');
  if (!clean.trim() || clean.length > MAX_BODY || /[\x00-\x08\x0B-\x1F\x7F\uFFFD]/.test(clean) ||
      (ascii && /[^\x00-\x7F]/.test(clean))) throw Error(INVALID);
  return clean.replace(/\b(?:https?:\/\/|mailto:)[^\s<>"']+/gi,'[链接已省略]').trim();
}

function alternative(entity: Entity): string {
  disposition(entity);
  const type = entity.headers.get('content-type') ?? '';
  const match = /^multipart\/alternative[ \t]*;[ \t]*boundary[ \t]*=[ \t]*(?:"([0-9a-z'()+_,.\/:=? -]{1,70})"|([0-9a-z'+_.-]{1,70}))[ \t]*$/i.exec(type);
  if (!match || !['7bit','8bit'].includes((entity.headers.get('content-transfer-encoding') ?? '7bit').toLowerCase())) throw Error(INVALID);
  const boundary = '--' + (match[1] ?? match[2]);
  const lines = entity.body.split('\n');
  let start = -1;
  let count = 0;
  let foundPlain = false;
  let result = '';
  for (let i=0;i<lines.length;i++) {
    const line = lines[i].replace(/[ \t]+$/,'');
    if (line !== boundary && line !== boundary + '--') continue;
    if (start >= 0) {
      if (++count > 8) throw Error(INVALID);
      const part = splitEntity(lines.slice(start,i).join('\n'));
      disposition(part);
      const kind = media(part);
      if (kind === 'text/plain' && !foundPlain) {
        result = plain(part);
        foundPlain = true;
      } else if (kind !== 'text/html') {
        throw Error(INVALID);
      }
    }
    if (line === boundary + '--') {
      if (!foundPlain) throw Error(INVALID);
      return result;
    }
    start = i+1;
  }
  throw Error(INVALID);
}

export function localEmailKnowledge(raw: string): string {
  if (raw.length > MAX_MESSAGE || /[\x00\uFFFD]/.test(raw)) throw Error(INVALID);
  const source = raw.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
  if (source.indexOf('\r') >= 0) throw Error(INVALID);
  const root = splitEntity(source);
  const kind = media(root);
  if (kind === 'text/plain') return plain(root);
  if (kind === 'multipart/alternative') return alternative(root);
  throw Error(INVALID);
}

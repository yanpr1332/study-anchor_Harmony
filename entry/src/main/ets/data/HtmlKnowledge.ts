import { extractKnowledgeText } from '../vendor/desktop/knowledge-search-text';

const BLOCKS = new Set<string>(['p','div','li','section','article','blockquote','table','tr','h1','h2','h3','h4','h5','h6','br','hr']);
const SUPPRESS = new Set<string>(['head','script','style','iframe','object','svg','template','noscript','textarea','title']);
const INVALID = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;
function malformed(): Error { return Error('HTML 标记不完整，未导入。'); }

function tagEnd(raw: string,start: number): number {
  let quote='';
  for(let i=start;i<raw.length;i++){
    const c=raw[i];
    if(quote){if(c===quote) quote=''; continue;}
    if(c==='"'||c==="'") {quote=c;continue;}
    if(c==='>') return i;
    if(c==='<') throw malformed();
  }
  throw malformed();
}

/** Never instantiate a browser or follow URLs. Bound every scan and feed inert chunks to the original desktop entity decoder. */
export function localHtmlKnowledge(raw: string): string {
  if (raw.length>131072 || INVALID.test(raw)) throw Error('HTML 内容超过 131072 字符或包含不支持的字符。');
  // Lowercase only ASCII for stable offsets even when visible text contains Unicode case expansions.
  const source=raw.replace(/[A-Z]/g,(c:string):string=>c.toLowerCase());
  const parts: string[]=[];
  const current: string[]=[];
  let recognized=false;
  for(let i=0;i<raw.length;){
    if(raw[i]!=='<'){
      const end=raw.indexOf('<',i);
      const stop=end<0?raw.length:end;
      current.push(raw.slice(i,stop));i=stop;continue;
    }
    if(raw.startsWith('<!--',i)) {
      const end=raw.indexOf('-->',i+4);
      if(end<0) throw malformed();
      i=end+3;continue;
    }
    const start=i+1;
    const marker=source[start];
    let j=start+(marker==='/'?1:0);
    while(j<source.length && /[a-z0-9:_-]/.test(source[j])) j++;
    const name=source.slice(start+(marker==='/'?1:0),j);
    if(!name || !/^[a-z]/.test(name)){
      if(marker==='!' || marker==='?'){i=tagEnd(raw,start+1)+1;continue;}
      current.push('&lt;');i++;continue;
    }
    const end=tagEnd(raw,j);
    recognized=true;
    i=end+1;
    if(marker!=='/' && SUPPRESS.has(name)){
      // HTML raw-text elements do not respect an XML-looking self-close.
      let close=source.indexOf('</'+name,i);
      while(close>=0 && !/[\s>]/.test(source[close+name.length+2] ?? '')) close=source.indexOf('</'+name,close+name.length+2);
      if(close<0) throw malformed();
      if(name==='template'||name==='svg'||name==='object'){
        const nested=source.indexOf('<'+name,i);
        if(nested>=0 && nested<close && /[\s/>]/.test(source[nested+name.length+1] ?? '')) throw malformed();
      }
      i=tagEnd(raw,close+name.length+2)+1;
      current.push(' ');continue;
    }
    if(BLOCKS.has(name)){
      if(current.length){parts.push(extractKnowledgeText('html',current.join('')));current.length=0;}
    } else if (name==='td'||name==='th') current.push(' ');
  }
  if(current.length) parts.push(extractKnowledgeText('html',current.join('')));
  const output=parts.filter(text=>text.trim().length>0).join('\n');
  if(!recognized || !output.trim() || INVALID.test(output)) throw Error('HTML 没有可导入的正文或含有不支持的字符。');
  return output;
}

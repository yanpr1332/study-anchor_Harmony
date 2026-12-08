import { extractKnowledgeText } from '../vendor/desktop/knowledge-search-text';

export function isLatexFile(name: string): boolean {
  return /\.(?:tex|latex)$/i.test(name);
}

export function latexLineWithoutComment(line: string): string {
  let backslashes = 0;
  for (let i=0;i<line.length;i++) {
    const c=line.charAt(i);
    if (c==='%' && backslashes%2===0) return line.slice(0,i);
    backslashes=c==='\\' ? backslashes+1 : 0;
  }
  return line;
}

/** Reading text only. It never interprets TeX, resolves paths, or executes anything. */
export function localLatexReading(source: string): string {
  return source.replace(/\r\n?/g,'\n').split('\n').map(latexLineWithoutComment).join('\n')
    .replace(/\\(?:input|include|includegraphics|bibliography|addbibresource|url|href|label|pageref|ref|cite[a-zA-Z]*|write[0-9]+)\*?(?![a-zA-Z])\s*(?:\[[^\]\n]*\]\s*)?\{[^{}\n]*\}/g,' ')
    .split(/\n[ \t]*\n+/).map(paragraph=>extractKnowledgeText('latex',paragraph))
    .filter(paragraph=>paragraph.length>0).join('\n\n');
}

export function validateLatexKnowledge(source: string): void {
  if (!source || source.length>40000 || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFD]/.test(source) ||
      !localLatexReading(source).trim()) {
    throw Error('LaTeX 源码无法读取、无可预览正文或超过 40000 字符。');
  }
}

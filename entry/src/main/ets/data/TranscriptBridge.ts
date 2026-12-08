import { parseTimedTranscript, transcriptCueHeader } from '../vendor/desktop/timed-transcript';
import type { TranscriptFormat } from '../vendor/desktop/timed-transcript';

export function knowledgeTranscript(raw: string, suffix: string): string {
  if (suffix !== '.vtt' && suffix !== '.srt') throw Error('仅支持 SRT 或 VTT 字幕。');
  const format: TranscriptFormat = suffix === '.srt' ? 'srt' : 'vtt';
  const cues = parseTimedTranscript(raw, format);
  let body = '';
  for (const cue of cues) {
    const entry = transcriptCueHeader(cue) + '\n' + cue.text;
    const separator = body ? '\n\n' : '';
    if (body.length + separator.length + entry.length > 40000) {
      throw Error('字幕正文超过 40000 字符，未截断或导入。');
    }
    body += separator + entry;
  }
  return body;
}

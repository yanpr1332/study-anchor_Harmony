import { dayOffset, validCivilDay } from '../vendor/desktop/planning-model';
import { Item, Workspace } from './WorkspaceModel';
import { focusTaskTitle } from './FocusBridge';

export class CalendarFocus {
  id: number = 0;
  title: string = '';
  from: number = 0;
  through: number = 0;
  range: string = '';
  summary: string = '';
}

function clock(value: number): string {
  const date=new Date(value);
  return date.getHours().toString().padStart(2,'0')+':'+date.getMinutes().toString().padStart(2,'0')+
    ':'+date.getSeconds().toString().padStart(2,'0');
}

export function calendarFocusForDay(data: Workspace, day: string): CalendarFocus[] {
  const rows: CalendarFocus[]=[];
  if (!validCivilDay(day)) return rows;
  const after=dayOffset(day,1);
  if (!validCivilDay(after)) return rows;
  // Use successive local midnights; a day is not always 24 hours.
  const low=new Date(day+'T00:00:00').getTime();
  const high=new Date(after+'T00:00:00').getTime();
  if (!Number.isFinite(low)||!Number.isFinite(high)||high<=low) return rows;
  for (const s of data.sessions) {
    const a=s.focusStartedAt??0,b=s.focusEndedAt??0,elapsed=s.focusElapsedSeconds??0;
    if (!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<=0||b<=a||b>8640000000000000||
        !Number.isSafeInteger(elapsed)||elapsed<=0||elapsed>10800||elapsed*1000>b-a||
        (s.focusOutcome!=='completed'&&s.focusOutcome!=='manual')||b<=low||a>=high) continue;
    const row=new CalendarFocus();
    row.id=s.id;row.from=Math.max(a,low);row.through=Math.min(b,high);
    row.title=s.focusTaskId?focusTaskTitle(data.tasks,s.focusTaskId):s.title;
    row.range=(a<low?'00:00:00':clock(row.from))+'–'+(b>=high?'24:00:00':clock(row.through));
    const outcome=s.focusOutcome==='completed'?'已完成':'提前结束';
    const total=Math.floor(elapsed/60).toString()+' 分 '+(elapsed%60).toString()+' 秒';
    if (a<low) row.summary=outcome+' · 同次专注延续，有效时长不重复计入';
    else if (b>high) row.summary=outcome+' · 跨日整段有效 '+total;
    else row.summary=outcome+' · 有效 '+total;
    rows.push(row);
  }
  return rows.sort((a: CalendarFocus,b: CalendarFocus):number=>a.from-b.from||a.id-b.id);
}

import { parseCreateFixedEvent, timesOverlap, weeklyOccurrences } from '../vendor/desktop/fixed-calendar-model';
import type { BusySlot, FixedEventDraft } from '../vendor/desktop/fixed-calendar-model';
import { cloneWorkspace, newItem, validDay } from './WorkspaceModel';
import type { Item, Workspace } from './WorkspaceModel';

export class FixedCourseInput {
  title: string = '';
  day: string = '';
  clock: string = '08:00';
  duration: number = 60;
  weeks: number = 4;
}

export class FixedCourseCandidate {
  slot: FixedEventDraft;
  kind: string = '';
  constructor(slot: FixedEventDraft) { this.slot=slot; }
}

function busy(row: Item): BusySlot {
  const known=Number.isSafeInteger(row.eventStart) && Number.isSafeInteger(row.eventDuration) &&
    row.eventStart>=0 && row.eventDuration>=1 && row.eventStart+row.eventDuration<=1440;
  return {day:row.date,startMinute:known?row.eventStart:0,durationMinutes:known?row.eventDuration:1440};
}

export function previewFixedCourse(data: Workspace, raw: FixedCourseInput, today: string): FixedCourseCandidate[] {
  if (!validDay(today) || !validDay(raw.day) || raw.day<today || raw.title.trim().length>80 ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw.clock)) throw Error('请输入有效标题、起始日期和 HH:mm 时间，不补建过去日期。');
  const start=Number(raw.clock.slice(0,2))*60+Number(raw.clock.slice(3));
  const original={title:raw.title.trim(),day:raw.day,startMinute:start,durationMinutes:raw.duration,weeks:raw.weeks};
  let slots: FixedEventDraft[] = [];
  try { slots=weeklyOccurrences(parseCreateFixedEvent(original)); }
  catch { throw Error('课程时长、重复周数或日期无效，且不能跨午夜。'); }
  if (slots.length!==raw.weeks || slots.some(entry=>!validDay(entry.day))) throw Error('日期超出支持范围。');
  return slots.map(slot=>{
    const r=new FixedCourseCandidate(slot);
    const matching=data.events.filter(other=>other.date===slot.day&&timesOverlap(slot,busy(other)));
    const isExact=(other:Item):boolean=>!other.eventUid&&!other.planTaskId&&other.title===slot.title&&
      other.eventStart===slot.startMinute&&other.eventDuration===slot.durationMinutes&&!other.detail&&!other.eventLocation;
    r.kind=matching.length===0 ? 'new' : matching.length===1&&matching.every(isExact) ? 'duplicate' : 'conflict';
    return r;
  });
}

export function applyFixedCourse(data: Workspace, raw: FixedCourseInput, today: string,
  reviewed: FixedCourseCandidate[], confirmed: boolean): Workspace {
  if (!confirmed) throw Error('请先检查课程预览并确认。');
  const fresh=previewFixedCourse(data,raw,today);
  if (JSON.stringify(fresh)!==JSON.stringify(reviewed)) throw Error('课程输入或日历占用已变化，请重新预览。');
  if (fresh.some(entry=>entry.kind==='conflict')) throw Error('有时段发生冲突，未写入任何课程。');
  const add=fresh.filter(entry=>entry.kind==='new');
  if (!add.length) throw Error('这些固定课程已存在，未重复写入。');
  if (data.events.length+add.length>300 || !Number.isSafeInteger(data.nextId+add.length)) throw Error('日历空间不足，未写入。');
  const next=cloneWorkspace(data);
  const series=next.nextId;
  for (const row of add) {
    const item=newItem(next,row.slot.title,'',row.slot.day);
    item.eventStart=row.slot.startMinute; item.eventDuration=row.slot.durationMinutes;
    if (raw.weeks>1) item.fixedSeriesId=series;
    next.events.push(item);
  }
  return next;
}

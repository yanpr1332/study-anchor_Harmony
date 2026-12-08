import { parseCreateFixedEvent, timesOverlap, validateFixedSlot, weeklyOccurrences } from '../vendor/desktop/fixed-calendar-model';
import type { BusySlot, FixedEventDraft } from '../vendor/desktop/fixed-calendar-model';
import { personalDeadlineInstant } from '../vendor/desktop/task-reminder-model';
import { cloneWorkspace, newItem, shiftDay, validDay } from './WorkspaceModel';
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


export function canMoveFixedSeries(row: Item): boolean {
  const id=row.fixedSeriesId??0;
  return Number.isSafeInteger(id)&&id>0&&!row.eventUid&&!row.planTaskId;
}

export class FixedCourseMove {
  id: number = 0;
  fromDay: string = '';
  fromStart: number = 0;
  day: string = '';
  start: number = 0;
  duration: number = 0;
  fingerprint: string = '';
}

export function previewFixedCourseMove(data: Workspace, selectedId: number, scope: string,
  dayDelta: number, minuteDelta: number, now: number): FixedCourseMove[] {
  const selected = data.events.filter(r=>r.id===selectedId);
  if (!Number.isSafeInteger(selectedId)||selectedId<1||selected.length!==1||!canMoveFixedSeries(selected[0])||
      !['one','following','all'].includes(scope) || !Number.isSafeInteger(now) || now<=0 ||
      !Number.isSafeInteger(dayDelta) || Math.abs(dayDelta)>31 ||
      !Number.isSafeInteger(minuteDelta) || Math.abs(minuteDelta)>180 || (!dayDelta&&!minuteDelta)) {
    throw Error('请选择本机重复课程、有效范围和调整量。');
  }
  const anchor=selected[0];
  const series=data.events.filter(r=>r.fixedSeriesId===anchor.fixedSeriesId).sort((a,b)=>
    a.date.localeCompare(b.date)||a.eventStart-b.eventStart||a.id-b.id);
  if (!series.length || series.length>16 || series.some(r=>!canMoveFixedSeries(r))) {
    throw Error('课程系列状态不完整，未调整。');
  }
  const index=series.findIndex(r=>r.id===selectedId);
  const targets=scope==='one'?[anchor]:scope==='following'?series.slice(index):series;
  const ids=new Set<number>();
  const moves: FixedCourseMove[]=[];
  const available: BusySlot[]=[];
  for (const row of targets) {
    if (!Number.isSafeInteger(row.id)||row.id<1||ids.has(row.id)||
        data.events.filter(e=>e.id===row.id).length!==1) throw Error('课程记录无法唯一识别，未调整。');
    let from: BusySlot;
    let to: BusySlot;
    try {
      from=validateFixedSlot(row.date,row.eventStart,row.eventDuration);
      to=validateFixedSlot(shiftDay(row.date,dayDelta),row.eventStart+minuteDelta,row.eventDuration);
    } catch { throw Error('调整会跨午夜或日期无效，未调整。'); }
    const was=personalDeadlineInstant(from.day,from.startMinute);
    const will=personalDeadlineInstant(to.day,to.startMinute);
    if (was===null||will===null||was<=now||will<=now) throw Error('不调整已开始的课程，也不能移入过去。');
    ids.add(row.id);
    const entry=new FixedCourseMove();
    entry.id=row.id;entry.fromDay=row.date;entry.fromStart=row.eventStart;
    entry.day=to.day;entry.start=to.startMinute;entry.duration=to.durationMinutes;
    entry.fingerprint=JSON.stringify(row);
    moves.push(entry);
    available.push(to);
  }
  const outside=data.events.filter(row=>!ids.has(row.id)).map(busy);
  if (available.some((a,i)=>outside.some(b=>timesOverlap(a,b))||
      available.some((b,j)=>i!==j&&timesOverlap(a,b)))) {
    throw Error('目标时间与现有日程冲突，未移动任何课程。');
  }
  return moves;
}

export function applyFixedCourseMove(data: Workspace, id: number, scope: string, dayDelta: number, minuteDelta: number,
  now: number, reviewed: FixedCourseMove[], confirmed: boolean): Workspace {
  if (!confirmed) throw Error('请先预览后确认调整。');
  const fresh=previewFixedCourseMove(data,id,scope,dayDelta,minuteDelta,now);
  if (JSON.stringify(fresh)!==JSON.stringify(reviewed)) throw Error('课程或调整范围已变化，请重新预览。');
  const next=cloneWorkspace(data);
  for (const row of next.events) {
    const move=fresh.find(entry=>entry.id===row.id);
    if (move) { row.date=move.day;row.eventStart=move.start; }
  }
  return next;
}

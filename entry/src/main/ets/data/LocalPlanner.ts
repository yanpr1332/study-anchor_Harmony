import { prerequisitesReady } from './TaskPrerequisites';
import { taskIsActive } from './TaskBridge';
import { Item, Workspace, dayKey, shiftDay, validDay, cloneWorkspace, newItem } from './WorkspaceModel';
import { timesOverlap } from '../vendor/desktop/fixed-calendar-model';
import type { BusySlot } from '../vendor/desktop/fixed-calendar-model';
import { personalDeadlineInstant } from '../vendor/desktop/task-reminder-model';

export class PlannedSlot {
  taskId: number = 0;
  title: string = '';
  day: string = '';
  startMinute: number = 0;
  durationMinutes: number = 0;
}
export class PlanRejection {
  id: number = 0;
  title: string = '';
  reason: string = '';
}
export class LocalPlanDraft {
  blocks: PlannedSlot[] = [];
  skipped: PlanRejection[] = [];
}

function priority(task: Item): number {
  return task.priority === 'urgent' ? 0 : task.priority === 'high' ? 1 : task.priority === 'low' ? 3 : 2;
}

export function eligibleLocalPlan(data: Workspace): Item[] {
  const already = new Set<number>(data.events.map(event=>event.planTaskId ?? 0));
  return data.tasks.filter(task=>taskIsActive(task) && prerequisitesReady(data.tasks,task) && !already.has(task.id)).sort((a,b)=>
    (a.date || '9999-12-31').localeCompare(b.date || '9999-12-31') ||
    ((a.dueMinute ?? -1) < 0 ? 1440 : a.dueMinute)-((b.dueMinute ?? -1) < 0 ? 1440 : b.dueMinute) ||
    priority(a)-priority(b) || a.id-b.id);
}

function gridList(data: Workspace, now: number, low: number, high: number): BusySlot[] {
  const date = new Date(now), day = dayKey(date);
  // Date-only events provide no known free time on their date.
  const fixed: BusySlot[] = data.events.filter(event=>validDay(event.date)).map(event=>{
    const valid = Number.isSafeInteger(event.eventStart) && Number.isSafeInteger(event.eventDuration) &&
      event.eventStart >= 0 && event.eventDuration > 0 && event.eventStart+event.eventDuration <= 1440;
    return {day:event.date,startMinute:valid?event.eventStart:0,durationMinutes:valid?event.eventDuration:1440};
  });
  const out: BusySlot[] = [];
  for (let i=0;i<3;i++) {
    const ymd = shiftDay(day,i);
    for (let at=low;at+15<=high;at+=15) {
      const begin = personalDeadlineInstant(ymd,at);
      // End of day (24:00) is the next civil day, not necessarily now+24h.
      const finish = at+15===1440 ? personalDeadlineInstant(shiftDay(ymd,1),0) : personalDeadlineInstant(ymd,at+15);
      const slot: BusySlot = {day:ymd,startMinute:at,durationMinutes:15};
      if (begin === null || finish === null || finish-begin !== 900000 || begin < now ||
          fixed.some(event=>timesOverlap(event,slot))) continue;
      out.push(slot);
    }
  }
  return out;
}

export function previewLocalPlan(data: Workspace, selected: number[], low: number, high: number, minutes: number, now: number): LocalPlanDraft {
  if (![low,high,minutes].every(n=>Number.isSafeInteger(n) && n%15===0) ||
      low < 0 || high > 1440 || low+15 > high || minutes < 15 || minutes > 120 ||
      !selected.length || selected.length > 12 || new Set(selected).size !== selected.length) {
    throw Error('请选择 1 到 12 项待办，并填写有效时段和预计耗时。');
  }
  const out = new LocalPlanDraft();
  const open = eligibleLocalPlan(data).filter(task=>selected.includes(task.id));
  if (open.length !== selected.length) throw Error('部分待办已完成、已安排、前置待办未完成或不再可用，请重新选择。');
  let free = gridList(data,now,low,high);
  const today=dayKey(new Date(now));
  for (const task of open) {
    const date = task.date;
    const due = task.dueMinute ?? -1;
    const deadline = validDay(date) && due >= 0 ? personalDeadlineInstant(date,due) : null;
    const cells = free.filter(slot=>!date || (slot.day <= date &&
      (slot.day !== date || due < 0 || slot.startMinute+15 <= due)));
    const rejected = new PlanRejection();
    rejected.id = task.id;
    rejected.title = task.title;
    if ((date && !validDay(date)) || (due>=0 && deadline===null)) {
      rejected.reason = '截止时间无效';out.skipped.push(rejected);continue;
    }
    if (date && (date<today || (deadline!==null && deadline<=now))) {
      rejected.reason = '已逾期，本次不自动补排';out.skipped.push(rejected);continue;
    }
    if (cells.length*15 < minutes) {
      rejected.reason = '截止前空档不足，未部分安排';out.skipped.push(rejected);continue;
    }
    const links: BusySlot[][] = [];
    for (const cell of cells) {
      const last = links[links.length-1];
      const before = last?.[last.length-1];
      if (before && before.day===cell.day && before.startMinute+15===cell.startMinute) last.push(cell);
      else links.push([cell]);
    }
    const contiguous=links.find(run=>run.length*15>=minutes);
    const picked=(contiguous ?? cells).slice(0,minutes/15);
    const used=new Set(picked.map(c=>c.day+':'+c.startMinute));
    const blocks: PlannedSlot[] = [];
    for (const tick of picked) {
      const last=blocks[blocks.length-1];
      if(last && last.day===tick.day && last.startMinute+last.durationMinutes===tick.startMinute) {
        last.durationMinutes+=15;
      } else {
        const b=new PlannedSlot();
        b.taskId=task.id; b.title=task.title; b.day=tick.day; b.startMinute=tick.startMinute; b.durationMinutes=15;
        blocks.push(b);
      }
    }
    if (out.blocks.length + blocks.length > 64) {
      rejected.reason = '此草稿已达 64 个学习时段上限';out.skipped.push(rejected);continue;
    }
    free=free.filter(c=>!used.has(c.day+':'+c.startMinute));
    out.blocks.push(...blocks);
  }
  return out;
}

export function commitLocalPlan(data: Workspace, draft: LocalPlanDraft, selected: number[], low: number, high: number,
  minutes: number, now: number, chosen?: number[]): Workspace {
  const latest = previewLocalPlan(data,selected,low,high,minutes,now);
  if (!draft.blocks.length || JSON.stringify(latest) !== JSON.stringify(draft)) {
    throw Error('时间或本机日程已变化，请重新预览。');
  }
  const ids = chosen ?? Array.from(new Set<number>(draft.blocks.map(b=>b.taskId)));
  if (!ids.length || new Set<number>(ids).size !== ids.length ||
      ids.some(id=>!Number.isSafeInteger(id)||!draft.blocks.some(b=>b.taskId===id))) {
    throw Error('请选择预览中的完整待办，未写入。');
  }
  const blocks = draft.blocks.filter(b=>ids.includes(b.taskId));
  if (data.events.length+blocks.length > 300 || !Number.isSafeInteger(data.nextId+blocks.length)) {
    throw Error('本机日历容量不足，未写入。');
  }
  const next=cloneWorkspace(data);
  next.planUndo=[];
  for (const b of blocks) {
    const row=newItem(next,('学习：'+b.title).slice(0,120),'根据本机待办确认的学习时间',b.day);
    row.eventStart=b.startMinute;row.eventDuration=b.durationMinutes;row.planTaskId=b.taskId;
    next.events.push(row);
    next.planUndo.push(JSON.parse(JSON.stringify(row)) as Item);
  }
  return next;
}

/** Only a receipt from a local confirmation can identify the newly written rows.
 *  Backups and imported calendar data never restore this receipt. */
export function previewLocalPlanUndo(data: Workspace, now: number): Item[] {
  const receipt = data.planUndo;
  if (!Array.isArray(receipt) || !receipt.length || receipt.length > 64) {
    throw Error('没有可撤回的最近一批本机学习日程。');
  }
  if (!Number.isSafeInteger(now) || now <= 0) throw Error('本机时间无效，未撤回。');
  const seen = new Set<number>();
  for (const saved of receipt) {
    if (!saved || !Number.isSafeInteger(saved.id) || saved.id < 1 || seen.has(saved.id) ||
        !Number.isSafeInteger(saved.planTaskId) || saved.planTaskId < 1 || saved.eventUid ||
        !Number.isSafeInteger(saved.eventStart) || !Number.isSafeInteger(saved.eventDuration) ||
        saved.eventStart < 0 || saved.eventDuration < 15 || saved.eventStart + saved.eventDuration > 1440) {
      throw Error('本机学习日程记录不完整，未撤回。');
    }
    seen.add(saved.id);
    const live = data.events.filter(e=>e.id===saved.id);
    const start = personalDeadlineInstant(saved.date,saved.eventStart);
    if (live.length !== 1 || JSON.stringify(live[0]) !== JSON.stringify(saved) ||
        start === null || start <= now) {
      throw Error('最近学习日程已变更或已开始，未撤回任何时段。');
    }
  }
  return JSON.parse(JSON.stringify(receipt)) as Item[];
}

export function undoLocalPlan(data: Workspace, preview: Item[], now: number, confirmed: boolean): Workspace {
  if (!confirmed) throw Error('请先预览并确认撤回。');
  const live = previewLocalPlanUndo(data,now);
  if (JSON.stringify(live) !== JSON.stringify(preview)) throw Error('撤回预览已变化，请重新检查。');
  const targets = new Set<number>(live.map(r=>r.id));
  const next=cloneWorkspace(data);
  next.events=next.events.filter(r=>!targets.has(r.id));
  next.planUndo=[];
  return next;
}

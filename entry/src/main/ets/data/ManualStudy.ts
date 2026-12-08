import { Item, Workspace, cloneWorkspace, newItem, shiftDay, validDay } from './WorkspaceModel';
import { taskIsActive } from './TaskBridge';
import { prerequisitesReady } from './TaskPrerequisites';
import { parseMinute } from '../vendor/desktop/planning-model';
import { timesOverlap } from '../vendor/desktop/fixed-calendar-model';
import { personalDeadlineInstant } from '../vendor/desktop/task-reminder-model';

export class ManualStudyDraft {
  taskId: number = 0;
  title: string = '';
  day: string = '';
  start: number = 0;
  duration: number = 0;
}

export function manualStudyOptions(data: Workspace): Item[] {
  return data.tasks.filter((task: Item): boolean=>taskIsActive(task)&&prerequisitesReady(data.tasks,task));
}

export function manualStudyPreview(data: Workspace, id: number, day: string, clock: string,
  duration: number, now: number): ManualStudyDraft {
  const task=manualStudyOptions(data).find((r: Item): boolean=>r.id===id);
  if (!task) throw Error('待办已不可选，可能已完成、暂停或仍在等前置待办。');
  let start=0;
  try {
    start=parseMinute(clock);
    // Desktop task identifiers are UUIDs; native task IDs are numeric.
    // Keep the same slot limits without creating a fake UUID.
    if (!validDay(day)||start%5!==0||!Number.isSafeInteger(duration)||duration<15||duration>480||
      duration%5!==0||start+duration>1440) throw Error('Invalid native slot');
  } catch (_) { throw Error('请输入有效日期及 HH:mm；时段为 15–480 分钟，使用 5 分钟刻度且不能跨午夜。'); }
  const finishMinute=start+duration;
  const untilDay=finishMinute===1440?shiftDay(day,1):day;
  const at=personalDeadlineInstant(day,start);
  const until=validDay(untilDay)?personalDeadlineInstant(untilDay,finishMinute%1440):null;
  if (!Number.isSafeInteger(now)||now<=0||at===null||until===null||until-at!==duration*60000||at<=now) {
    throw Error('时段已经开始或遇到本机时间跳变，请改用将来其他时间。');
  }
  const slot={day,startMinute:start,durationMinutes:duration};
  const conflict=data.events.find((r: Item): boolean=>{
    if (r.date!==day) return false;
    const timed=Number.isSafeInteger(r.eventStart)&&Number.isSafeInteger(r.eventDuration)&&
      r.eventStart>=0&&r.eventDuration>0&&r.eventStart+r.eventDuration<=1440;
    return timesOverlap({day,startMinute:timed?r.eventStart:0,durationMinutes:timed?r.eventDuration:1440},slot);
  });
  if (conflict) throw Error('与「'+conflict.title+'」冲突，未更改日历。');
  if (data.events.length>=300||!Number.isSafeInteger(data.nextId+1)) throw Error('本机日历容量不足。');
  const draft=new ManualStudyDraft();
  draft.taskId=id; draft.title=task.title; draft.day=day; draft.start=start; draft.duration=duration;
  return draft;
}

export function commitManualStudy(data: Workspace, preview: ManualStudyDraft, clock: string,
  now: number, confirmed: boolean): Workspace {
  if (!confirmed) throw Error('请先预览，再确认添加。');
  const draft=manualStudyPreview(data,preview.taskId,preview.day,clock,preview.duration,now);
  if (JSON.stringify(draft)!==JSON.stringify(preview)) throw Error('任务或时间已变化，请重新预览。');
  const next=cloneWorkspace(data);
  const item=newItem(next,('学习：'+draft.title).slice(0,120),'手动安排的任务执行时间',draft.day);
  item.eventStart=draft.start; item.eventDuration=draft.duration; item.planTaskId=draft.taskId;
  next.events.push(item);
  return next;
}

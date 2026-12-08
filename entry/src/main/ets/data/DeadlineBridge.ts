import { personalDeadlineInstant, TASK_REMINDER_MINUTES } from '../vendor/desktop/task-reminder-model';
import { validCivilDay } from '../vendor/desktop/planning-model';
import { taskIsActive } from './TaskBridge';
import type { Item } from './WorkspaceModel';

export class DueItem {
  id: number = 0;
  title: string = '';
  label: string = '';
  deadline: number = 0;
  priority: number = 0;
}

export function toDueMinute(date: string, time: string): number {
  if (!time) return -1;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('截止时间请填 24 小时制 HH:mm。');
  const minute = Number(time.slice(0,2))*60 + Number(time.slice(3,5));
  if (!validCivilDay(date) || personalDeadlineInstant(date,minute) === null) {
    throw Error('请先填写有效截止日期；此本地时间可能不存在。');
  }
  return minute;
}

export function dueTimeLabel(minute: number): string {
  if (!Number.isInteger(minute) || minute < 0 || minute >= 1440) return '';
  return Math.floor(minute/60).toString().padStart(2,'0') + ':' + (minute%60).toString().padStart(2,'0');
}

export function pendingDeadlines(tasks: Item[], now: number, today: string): DueItem[] {
  const items: DueItem[] = [];
  for (const task of tasks) {
    if (!taskIsActive(task) || !validCivilDay(task.date)) continue;
    const time = dueTimeLabel(task.dueMinute);
    const instant = time ? personalDeadlineInstant(task.date,task.dueMinute) : null;
    if (time && instant === null) continue; // Don't silently guess on a DST gap.
    const r = new DueItem();
    r.id = task.id;
    r.title = task.title;
    if (instant !== null) {
      r.deadline = instant;
      const remaining = instant - now;
      if (remaining < 0) { r.label = '已逾期 · ' + task.date + ' ' + time; r.priority = 0; }
      else if (remaining === 0) { r.label = '现在到期 · ' + time; r.priority = 1; }
      else {
        const window = TASK_REMINDER_MINUTES.find(value => remaining <= value*60000);
        if (window === undefined) continue;
        r.label = (window === 1440 ? '24 小时内到期' : window.toString() + ' 分钟内到期') + ' · ' + task.date + ' ' + time;
        r.priority = 2;
      }
    } else if (task.date <= today) {
      r.deadline = new Date(task.date+'T00:00:00').getTime();
      r.priority = task.date < today ? 0 : 3;
      r.label = (task.date < today ? '已逾期 · ' : '今天到期 · ') + task.date + '（未设时间）';
    } else continue;
    items.push(r);
  }
  return items.sort((a,b)=>a.priority-b.priority || a.deadline-b.deadline || a.id-b.id);
}

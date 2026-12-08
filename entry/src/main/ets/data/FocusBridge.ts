import { dayKey, newItem } from './WorkspaceModel';
import type { Item, Workspace } from './WorkspaceModel';
import { taskIsActive } from './TaskBridge';

/** Native workspaces persist timer, history, and score together in one transaction. */
export function armFocus(data: Workspace, minutes: number, taskId: number, now: number): void {
  if (data.focusEnd !== 0 || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 180 ||
      !Number.isSafeInteger(now) || now <= 0) throw new Error('无法开始此次专注。');
  if (taskId !== 0 && (!Number.isSafeInteger(taskId) || taskId < 1 ||
      !data.tasks.some((task: Item): boolean => task.id === taskId && taskIsActive(task)))) {
    throw new Error('关联待办已不在进行范围内，请重新选择。');
  }
  data.focusStartedAt = now;
  data.focusEnd = now + minutes * 60000;
  data.focusMinutes = minutes;
  data.focusTaskId = taskId;
}

export function focusTaskTitle(tasks: Item[], id: number | undefined): string {
  if (!id) return '未关联待办';
  const task = tasks.find((value: Item): boolean => value.id === id);
  return task ? task.title : '待办已移除';
}

/** Old timers store only the deadline and duration. Preserve those without inventing a task. */
export function settleFocus(data: Workspace, now: number, requestedStop: boolean): Item | null {
  const deadline = data.focusEnd;
  const minutes = data.focusMinutes;
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(deadline) || deadline <= 0 ||
      !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 180) return null;
  const begin = deadline - minutes * 60000;
  const completed = now >= deadline;
  if (!completed && !requestedStop) return null;
  const end = Math.max(begin, Math.min(now, deadline));
  const elapsed = Math.floor((end - begin) / 1000);
  const entry = newItem(data,'专注 ' + minutes + ' 分钟','',dayKey(new Date(end)));
  if (data.focusStartedAt === begin) entry.focusStartedAt = begin;
  entry.focusEndedAt = end;
  entry.focusElapsedSeconds = elapsed;
  entry.focusOutcome = completed ? 'completed' : 'manual';
  entry.focusTaskId = data.focusTaskId ?? 0;
  entry.done = completed;
  data.sessions.unshift(entry);
  if (data.sessions.length > 200) data.sessions.length = 200;
  if (completed) data.points += minutes;
  data.focusEnd = 0;
  data.focusMinutes = 0;
  data.focusStartedAt = 0;
  data.focusTaskId = 0;
  return entry;
}

export function focusHistoryLine(entry: Item): string {
  if (entry.focusElapsedSeconds === undefined) return entry.date + ' · ' + entry.title + ' · 旧记录';
  const elapsed = entry.focusElapsedSeconds;
  return entry.date + ' · ' + (entry.focusOutcome === 'completed' ? '已完成' : '提前结束') +
    ' · ' + Math.floor(elapsed / 60).toString() + ' 分 ' + (elapsed % 60).toString() + ' 秒';
}

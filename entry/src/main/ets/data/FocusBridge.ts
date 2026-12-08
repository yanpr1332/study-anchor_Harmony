import { dayKey, newItem } from './WorkspaceModel';
import type { Item, Workspace } from './WorkspaceModel';
import { taskIsActive } from './TaskBridge';

const MAX_CLOCK = 8640000000000000;
const DURATION_UNIT = 60000;

function validFocusClock(now: number): boolean {
  return Number.isSafeInteger(now) && now > 0 && now <= MAX_CLOCK;
}

function validFocusMinutes(minutes: number): boolean {
  return Number.isSafeInteger(minutes) && minutes >= 1 && minutes <= 180;
}

class FocusTiming {
  begin: number = 0;
  deadline: number = 0;
  duration: number = 0;
  pausedAt: number = 0;
  pausedTotal: number = 0;
  changedAt: number = 0;
}

function timing(data: Workspace): FocusTiming | null {
  if (!validFocusClock(data.focusEnd) || !validFocusMinutes(data.focusMinutes)) return null;
  const t = new FocusTiming();
  t.deadline = data.focusEnd;
  t.duration = data.focusMinutes * DURATION_UNIT;
  t.pausedAt = data.focusPausedAt ?? 0;
  t.pausedTotal = data.focusPausedTotalMs ?? 0;
  t.begin = t.deadline - t.duration - t.pausedTotal;
  t.changedAt = data.focusChangedAt || t.begin;
  if (!Number.isSafeInteger(t.pausedTotal) || t.pausedTotal < 0 || !validFocusClock(t.begin) ||
      !validFocusClock(t.changedAt) || t.changedAt < t.begin + t.pausedTotal || t.changedAt >= t.deadline ||
      (t.pausedAt !== 0 && t.pausedAt !== t.changedAt) ||
      (data.focusStartedAt && data.focusStartedAt !== t.begin)) return null;
  return t;
}

/** User-adjusted time is bounded and snapped to one-minute ticks. */
export function focusMinutesStep(minutes: number, adjustment: number): number {
  if (!validFocusMinutes(minutes) || !Number.isSafeInteger(adjustment)) return 1;
  return Math.min(180,Math.max(1,minutes + adjustment));
}

export function focusRemainingSeconds(data: Workspace, now: number): number {
  const t = timing(data);
  if (!t || !validFocusClock(now)) return 0;
  const current = t.pausedAt || Math.max(now,t.changedAt);
  return Math.max(0,Math.ceil((t.deadline-current)/1000));
}

export function pauseFocus(data: Workspace, now: number): void {
  const t = timing(data);
  if (!t || t.pausedAt || !validFocusClock(now) || now < t.changedAt || now >= t.deadline) {
    throw Error('当前无法暂停，请检查计时状态或本机时间。');
  }
  // A legacy deadline-only timer has no historical start timestamp to preserve.
  data.focusPausedAt = now;
  data.focusChangedAt = now;
  data.focusPausedTotalMs = t.pausedTotal;
}

export function resumeFocus(data: Workspace, now: number): void {
  const t = timing(data);
  if (!t || !t.pausedAt || !validFocusClock(now) || now < t.pausedAt ||
      !validFocusClock(now + (t.deadline - t.pausedAt))) {
    throw Error('当前无法继续，请检查计时状态或本机时间。');
  }
  const paused = now - t.pausedAt;
  data.focusEnd = t.deadline + paused;
  data.focusPausedTotalMs = t.pausedTotal + paused;
  data.focusPausedAt = 0;
  data.focusChangedAt = now;
}

/** Native workspaces persist timer, history, and score together in one transaction. */
export function armFocus(data: Workspace, minutes: number, taskId: number, now: number): void {
  if (data.focusEnd !== 0 || !validFocusMinutes(minutes) || !validFocusClock(now) ||
      !validFocusClock(now + minutes * DURATION_UNIT)) throw new Error('无法开始此次专注，时长须为 1–180 分钟。');
  if (taskId !== 0 && (!Number.isSafeInteger(taskId) || taskId < 1 ||
      !data.tasks.some((task: Item): boolean => task.id === taskId && taskIsActive(task)))) {
    throw new Error('关联待办已不在进行范围内，请重新选择。');
  }
  data.focusStartedAt = now;
  data.focusEnd = now + minutes * DURATION_UNIT;
  data.focusPausedAt = 0;
  data.focusPausedTotalMs = 0;
  data.focusChangedAt = now;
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
  const t = timing(data);
  if (!t || !validFocusClock(now) || (now < t.changedAt && (!requestedStop || t.pausedAt !== 0))) return null;
  const minutes = data.focusMinutes;
  const completed = t.pausedAt === 0 && now >= t.deadline;
  if (!completed && !requestedStop) return null;
  const end = t.pausedAt ? now : Math.max(t.changedAt,Math.min(now,t.deadline));
  const activeUntil = t.pausedAt || end;
  const elapsed = Math.floor((t.duration - (t.deadline - activeUntil)) / 1000);
  const entry = newItem(data,'专注 ' + minutes + ' 分钟','',dayKey(new Date(end)));
  if (data.focusStartedAt === t.begin) entry.focusStartedAt = t.begin;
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
  data.focusPausedAt = 0;
  data.focusPausedTotalMs = 0;
  data.focusChangedAt = 0;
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

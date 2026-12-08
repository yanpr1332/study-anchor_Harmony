import { effectiveTaskStatus } from './TaskBridge';
import type { Item } from './WorkspaceModel';

// Cap and user-facing labels from desktop task-dependency-model.ts (blob 239c79c04e615afbeaa6f5b386b323d94c7a2f1b).
export const MAX_TASK_DEPENDENCIES=12;
const ERR_UNAVAILABLE='任务已隐藏或不存在。';
const ERR_CYCLE='这会形成循环依赖。请选择其他任务。';
const ERR_DUPLICATE='已添加此依赖。';
const ERR_FULL='一个任务最多有 12 个前置任务。';

export function prerequisitesReady(tasks: Item[], task: Item): boolean {
  return (task.prerequisiteIds ?? []).every(id=>tasks.some(row=>row.id===id && effectiveTaskStatus(row)==='completed'));
}

export function prerequisiteLabel(tasks: Item[], id: number): string {
  const task=tasks.find(row=>row.id===id);
  if (!task) return '待办不可用（须手动移除）';
  return (effectiveTaskStatus(task)==='completed' ? '已完成 · ' : '待完成 · ') + task.title;
}

export function appendPrerequisite(tasks: Item[], id: number, current: number[], nextId: number): number[] {
  if (current.includes(nextId)) throw Error(ERR_DUPLICATE);
  if (current.length>=MAX_TASK_DEPENDENCIES) throw Error(ERR_FULL);
  if (!tasks.some(task=>task.id===id) || !tasks.some(task=>task.id===nextId)) throw Error(ERR_UNAVAILABLE);
  const queue: number[] = [nextId];
  const seen=new Set<number>();
  while (queue.length>0) {
    const step=queue.pop();
    if (step===undefined || seen.has(step)) continue;
    if (step===id) throw Error(ERR_CYCLE);
    seen.add(step);
    const row=tasks.find(task=>task.id===step);
    if (row && row.prerequisiteIds) queue.push(...row.prerequisiteIds);
  }
  return [...current,nextId];
}

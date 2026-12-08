import { parseTaskCSV, exportTaskCSV, MAX_TASK_CSV_ROWS, TASK_CSV_HEADER } from '../vendor/desktop/task-csv';
import type { Item } from './WorkspaceModel';
import { parseCreateTask, type LocalTask, type LocalTaskProgress, type TaskPriority, type CreateTaskInput } from '../vendor/desktop/local-model';

export class PortableTask {
  title: string = '';
  description: string = '';
  date: string = '';
  dueMinute: number = -1;
  priority: string = 'normal';
  status: string = 'todo';
}

export function taskInput(title: string, description: string, date: string): PortableTask {
  const parsed = parseCreateTask({ title, description, dueDate: date || null });
  const task = new PortableTask();
  task.title = parsed.title;
  task.description = parsed.description;
  task.date = parsed.dueDate || '';
  task.priority = parsed.priority;
  return task;
}

export function readPortableTasks(csv: string): PortableTask[] {
  return parseTaskCSV(csv).map((row): PortableTask => {
    const task = new PortableTask();
    task.title = row.title;
    task.description = row.description;
    task.date = row.dueDate || '';
    task.dueMinute = row.dueMinute ?? -1;
    task.priority = row.priority;
    task.status = row.status;
    return task;
  });
}

export function exampleTaskCSV(): string {
  return TASK_CSV_HEADER + '\n整理课程资料,示例来源：桌面 CSV,, ,normal,todo'.replace(',, ,',',,,');
}

export interface TaskFile {
  csv: string;
  count: number;
  excluded: number;
}

function exportProgress(status: string): LocalTaskProgress | undefined {
  if (!status || status === 'todo' || status === 'completed') return undefined;
  if (status === 'in_progress' || status === 'deferred' || status === 'cancelled') return status;
  throw Error('存在不兼容的待办状态，未生成部分文件。');
}

export function makeTaskFile(tasks: readonly Item[]): TaskFile {
  const rows: LocalTask[] = [];
  for (const task of tasks) {
    if (task.canvasKey) continue;
    if (rows.length >= MAX_TASK_CSV_ROWS) throw Error('导出上限为 200 条个人任务，未生成部分文件。');
    if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(task.title + task.detail)) {
      throw Error('待办包含不支持的控制字符，未生成部分文件。');
    }
    const input = {
      title: task.title, description: task.detail, dueDate: task.date || null,
      dueMinute: (task.dueMinute ?? -1) === -1 ? null : task.dueMinute,
      priority: (task.priority ?? 'normal') as TaskPriority
    };
    const draft = validExportTask(input);
    const progress = exportProgress(task.status);
    const row: LocalTask = {
      id: '', title: draft.title, description: draft.description, dueDate: draft.dueDate,
      dueMinute: draft.dueMinute ?? undefined, priority: draft.priority,
      completed: task.done || task.status === 'completed', localProgress: progress,
      createdAt: '', updatedAt: '', source: null, visible: true, hiddenAt: null, retentionExpiresAt: null
    };
    rows.push(row);
  }
  if (rows.length === 0) throw Error('没有可导出的个人待办；Canvas 作业不在此文件中。');
  const file = exportTaskCSV(rows);
  // Apply the importer too: no export that a desktop template reader would reject.
  parseTaskCSV(file.csv);
  return { csv: file.csv, count: file.count, excluded: tasks.length - file.count };
}

function validExportTask(input: CreateTaskInput): ReturnType<typeof parseCreateTask> {
  try { return parseCreateTask(input); }
  catch { throw Error('存在无效的待办字段，未生成部分文件。'); }
}

export function samePortableTask(row: Item, task: PortableTask): boolean {
  return row.title === task.title && row.date === task.date && row.detail === task.description &&
    (row.dueMinute ?? -1) === task.dueMinute && (row.priority ?? 'normal') === task.priority &&
    (row.done ? 'completed' : (row.status || 'todo')) === task.status && !row.canvasKey;
}

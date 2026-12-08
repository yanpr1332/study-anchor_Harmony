import { parseTaskCSV, TASK_CSV_HEADER } from '../vendor/desktop/task-csv';
import { parseCreateTask } from '../vendor/desktop/local-model';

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

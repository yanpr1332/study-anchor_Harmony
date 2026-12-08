import { dayOffset, validCivilDay } from '../vendor/desktop/planning-model';
import { Item, Workspace } from './WorkspaceModel';

const weekdays: string[] = ['周一','周二','周三','周四','周五','周六','周日'];
export class AgendaDay {
  day: string = '';
  weekday: string = '';
  events: Item[] = [];
  tasks: Item[] = [];
}

/** Week math uses the original desktop civil-date helpers, not instant arithmetic. */
export function weekAgenda(data: Workspace, selected: string): AgendaDay[] {
  if (!validCivilDay(selected)) return [];
  const dow = (new Date(selected+'T00:00:00.000Z').getUTCDay()+6)%7;
  const rows: AgendaDay[] = [];
  for (let i=0;i<7;i++) {
    const day=dayOffset(selected,i-dow);
    if (!validCivilDay(day)) continue;
    const row=new AgendaDay();
    row.day=day;
    row.weekday=weekdays[i];
    row.events=data.events.filter((event: Item): boolean=>event.date===day)
      .sort((a: Item,b: Item): number=>(a.eventStart??-1)-(b.eventStart??-1)||a.id-b.id);
    row.tasks=data.tasks.filter((task: Item): boolean=>task.date===day)
      .sort((a: Item,b: Item): number=>sortDue(a)-sortDue(b)||a.id-b.id);
    rows.push(row);
  }
  return rows;
}

function sortDue(task: Item): number {
  return Number.isInteger(task.dueMinute)&&task.dueMinute>=0&&task.dueMinute<1440 ? task.dueMinute : 1440;
}

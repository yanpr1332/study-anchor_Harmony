import { dayOffset, validCivilDay } from '../vendor/desktop/planning-model';
import { Item, Workspace } from './WorkspaceModel';
import { CalendarFocus, calendarFocusForDay } from './CalendarFocus';

const weekdays: string[] = ['周一','周二','周三','周四','周五','周六','周日'];
export class AgendaDay {
  day: string = '';
  weekday: string = '';
  events: Item[] = [];
  tasks: Item[] = [];
  focus: CalendarFocus[] = [];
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
    row.focus=calendarFocusForDay(data,day);
    rows.push(row);
  }
  return rows;
}

function sortDue(task: Item): number {
  return Number.isInteger(task.dueMinute)&&task.dueMinute>=0&&task.dueMinute<1440 ? task.dueMinute : 1440;
}

export const MONTH_WEEKDAYS: string[] = ['一','二','三','四','五','六','日'];

export class MonthCell {
  label: string = '';
  day: string = '';
  events: number = 0;
  tasks: number = 0;
  focus: number = 0;
}

export class MonthWeek {
  index: number = 0;
  cells: MonthCell[] = [];
}

export function offsetCalendarMonth(day: string, delta: number): string {
  if (!validCivilDay(day)||!Number.isInteger(delta)||Math.abs(delta)>12) return '';
  const start=new Date(day.slice(0,7)+'-01T00:00:00.000Z');
  start.setUTCMonth(start.getUTCMonth()+delta);
  const target=start.toISOString().slice(0,10);
  return validCivilDay(target)?target:'';
}

/** Empty cells are not interactive. The anchors are always the first day,
 * avoiding accidental overflow when leaving a month selected on day 31. */
export function monthAgenda(data: Workspace, anchor: string): MonthWeek[] {
  const first=offsetCalendarMonth(anchor,0);
  if (!first) return [];
  const month=first.slice(0,7);
  const upcoming=offsetCalendarMonth(first,1);
  const days=upcoming?Number(dayOffset(upcoming,-1).slice(8,10)):31;
  const leading=(new Date(first+'T00:00:00.000Z').getUTCDay()+6)%7;
  const eventCounts=new Map<string,number>();
  const taskCounts=new Map<string,number>();
  for (const r of data.events) {
    if (r.date.slice(0,7)===month) eventCounts.set(r.date,(eventCounts.get(r.date)??0)+1);
  }
  for (const r of data.tasks) {
    if (r.date.slice(0,7)===month) taskCounts.set(r.date,(taskCounts.get(r.date)??0)+1);
  }
  const rows: MonthWeek[]=[];
  for (let i=0;i<Math.ceil((days+leading)/7);i++) {
    const row=new MonthWeek(); row.index=i;
    for (let j=0;j<7;j++) {
      const cell=new MonthCell();
      const date=i*7+j-leading+1;
      if (date>=1&&date<=days) {
        cell.label=date.toString();
        cell.day=month+'-'+cell.label.padStart(2,'0');
        cell.events=eventCounts.get(cell.day)??0;
        cell.tasks=taskCounts.get(cell.day)??0;
        cell.focus=calendarFocusForDay(data,cell.day).length;
      }
      row.cells.push(cell);
    }
    rows.push(row);
  }
  return rows;
}

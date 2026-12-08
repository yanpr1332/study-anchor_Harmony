import { PortableEvent } from './CalendarBridge';
import { dayKey,shiftDay,validDay } from './WorkspaceModel';

export class CanvasCalendarRead {
  from: string='';
  through: string='';
  entries: PortableEvent[]=[];
  skipped: number=0;
}

export function canvasCalendarBounds(today: string): CanvasCalendarRead {
  if(!validDay(today)) throw Error('本机日期无效，未读取课程日历。');
  const out=new CanvasCalendarRead();
  out.from=today;out.through=shiftDay(today,29);
  if(!validDay(out.through)) throw Error('本机日期超出课程日历范围。');
  return out;
}

function instant(value: unknown): number {
  if(typeof value!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:00(?:\.0{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
    !validDay(value.slice(0,10))) return NaN;
  const hour=Number(value.slice(11,13));
  const minute=Number(value.slice(14,16));
  return hour<24 && minute<60 ? Date.parse(value) : NaN;
}

export function canvasCalendarRow(value: unknown,account: number,course: number,from: string,through: string): PortableEvent | null {
  if(!value || typeof value!=='object'||Array.isArray(value)) return null;
  const row=value as Record<string,unknown>;
  if(row.context_code!=='course_'+course.toString() || row.workflow_state!=='active' && row.workflow_state!=='published' ||
    (row.effective_context_code!==undefined && row.effective_context_code!==null && row.effective_context_code!==row.context_code) ||
    typeof row.id!=='number' || !Number.isSafeInteger(row.id) || row.id<1 ||
    row.rrule || row.series_uuid || row.parent_event_id || row.child_events_count || row.series_head===true ||
    typeof row.title!=='string' || !row.title.trim() || row.title.trim().length>120 || /[\x00-\x1f\x7f]/.test(row.title)) return null;
  const event=new PortableEvent();
  event.title=row.title.trim();
  if(row.location_name!==undefined && row.location_name!==null) {
    if(typeof row.location_name!=='string' || row.location_name.trim().length>160 || /[\x00-\x1f\x7f]/.test(row.location_name)) return null;
    event.location=row.location_name.trim();
  }
  if(row.all_day===true) {
    if(typeof row.all_day_date!=='string'||!validDay(row.all_day_date)) return null;
    event.day=row.all_day_date;
    event.start=0;event.duration=1440;
  } else if(row.all_day===false) {
    const start=instant(row.start_at),end=instant(row.end_at);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start) return null;
    const a=new Date(start),b=new Date(end);
    event.day=dayKey(a);
    if(dayKey(b)!==event.day) return null;
    event.start=a.getHours()*60+a.getMinutes();
    event.duration=b.getHours()*60+b.getMinutes()-event.start;
    // Refuse DST gaps/folds or second-level truncation rather than shift them.
    if(event.duration<1 || event.duration!==(end-start)/60000) return null;
  } else return null;
  if(event.day<from||event.day>through) return null;
  event.uid='sa-canvas-calendar:'+account.toString()+':'+course.toString()+':'+row.id.toString();
  return event;
}

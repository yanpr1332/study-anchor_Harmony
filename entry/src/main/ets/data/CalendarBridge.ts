import { parseICS, exportICS } from '../vendor/desktop/ics-calendar';
import type { Item } from './WorkspaceModel';
import { parseFixedDetails, validateFixedTitle, validateFixedSlot, type FixedEvent, type FixedEventDetails } from '../vendor/desktop/fixed-calendar-model';
import { calendarSnapshotId, ensureNoCalendarCancellation } from './CalendarImportPlan';
import { minuteString } from '../vendor/desktop/planning-model';

export class PortableEvent {
  title: string = '';
  day: string = '';
  start: number = 0;
  duration: number = 0;
  location: string = '';
  notes: string = '';
  uid: string = '';
  replaces: string = '';
  series: string = '';
}

export function readCalendar(text: string): PortableEvent[] {
  ensureNoCalendarCancellation(text);
  return parseICS(text.replace(/^\uFEFF/, '')).map((event): PortableEvent => {
    const draft = new PortableEvent();
    draft.title = event.title;
    draft.day = event.day;
    draft.start = event.startMinute;
    draft.duration = event.durationMinutes;
    draft.location = event.details?.location ?? '';
    draft.notes = event.details?.notes ?? '';
    draft.uid = event.sourceUid ?? '';
    draft.replaces = event.icsReplacementOf ?? '';
    draft.series = event.seriesKey ?? '';
    return draft;
  });
}

export function eventTime(start: number, duration: number): string {
  return minuteString(start) + '–' + minuteString(start + duration);
}

export function sampleCalendar(day: string): string {
  const stamp = day.replace(/-/g,'');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Study Anchor//Harmony sample//ZH',
    'BEGIN:VEVENT', 'UID:sa-harmony-test-local-' + stamp, 'SUMMARY:复习安排（测试）',
    'DTSTART:' + stamp + 'T090000', 'DTEND:' + stamp + 'T100000', 'LOCATION:自习室',
    'DESCRIPTION:鸿蒙导入的合成日程', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:sa-harmony-test-utc-' + stamp, 'SUMMARY:固定时区例会（测试）',
    'DTSTART;TZID=Asia/Shanghai:' + stamp + 'T160000', 'DTEND;TZID=Asia/Shanghai:' + stamp + 'T163000',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n');
}

export const CALENDAR_FILE_MAX_BYTES = 512 * 1024;
const CALENDAR_FILE_MAX_ROWS = 250;

export interface CalendarFile {
  text: string;
  count: number;
}

export function makeCalendarFile(items: readonly Item[]): CalendarFile {
  if (items.length === 0) throw Error('没有可导出的本机日程。');
  if (items.length > CALENDAR_FILE_MAX_ROWS) throw Error('一次最多导出 250 条日程，未生成部分文件。');
  const records: FixedEvent[] = [];
  for (const item of items) {
    try {
      validateFixedSlot(item.date,item.eventStart,item.eventDuration);
      const title = validateFixedTitle(item.title);
      if (title.includes('\r')) throw Error('Invalid calendar title');
      const details: FixedEventDetails = parseFixedDetails({ location: item.eventLocation ?? '', notes: item.detail });
      if (title !== item.title || details.location !== (item.eventLocation ?? '') || details.notes !== item.detail) {
        throw Error('Non-canonical legacy calendar details');
      }
      const row: FixedEvent = { id: calendarSnapshotId(item), title, day: item.date, startMinute: item.eventStart,
        durationMinutes: item.eventDuration, details, source: 'manual', sourceUid: null, seriesId: null, createdAt: '' };
      records.push(row);
    } catch (_error) {
      throw Error('有日程的标题、时段或备注不兼容，未生成部分文件。请先在日历中检查。');
    }
  }
  const text = exportICS(records,true);
  try {
    const decoded = readCalendar(text);
    if (decoded.length !== records.length || decoded.some((value: PortableEvent,index: number): boolean => {
      const row = records[index];
      return value.title !== row.title || value.day !== row.day || value.start !== row.startMinute ||
        value.duration !== row.durationMinutes || value.location !== row.details?.location ||
        value.notes !== row.details?.notes || value.uid !== row.id + '@ate.local';
    })) throw Error('Round-trip mismatch');
  } catch (_error) {
    throw Error('日历超过 512 KiB 或无法完整读回，未生成部分文件。');
  }
  return { text, count: records.length };
}

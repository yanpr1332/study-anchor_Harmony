import { parseICS } from '../vendor/desktop/ics-calendar';
import { ensureNoCalendarCancellation } from './CalendarImportPlan';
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

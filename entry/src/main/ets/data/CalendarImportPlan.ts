import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { util } from '@kit.ArkTS';
import type { PortableEvent } from './CalendarBridge';
import { Item, Workspace, cloneWorkspace, newItem } from './WorkspaceModel';

export function ensureNoCalendarCancellation(raw: string): void {
  // Match unfolded content lines only, not embedded text values. Treat
  // cancellations as a separate workflow rather than importing as new events.
  const unfolded = raw.replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'');
  if (/^[ \t]*(?:(?:METHOD(?:;[^:\n]*)?):[ \t]*CANCEL|(?:STATUS(?:;[^:\n]*)?):[ \t]*CANCELLED)[ \t]*$/im.test(unfolded)) {
    throw Error('此 ICS 含取消指令。未写入或删除任何日程，请先单独核对取消项。');
  }
}


export class CalendarComparison {
  entry: PortableEvent;
  kind: string = 'new';
  existing: Item | null = null;
  canCopy: boolean = false;
  constructor(entry: PortableEvent) { this.entry = entry; }
}

export const CALENDAR_SNAPSHOT_PREFIX = 'sa-harmony-snapshot-';

// Snapshot identity uses local record content, never an imported UID, account, or series.
export function calendarSnapshotId(item: Item): string {
  const input = JSON.stringify([item.id,item.date,item.eventStart,item.eventDuration,
    item.title,(item.eventLocation ?? ''),item.detail]);
  const digest = cryptoFramework.createMd('SHA256');
  digest.updateSync({ data: new util.TextEncoder().encodeInto(input) });
  let hex = '';
  for (const byte of digest.digestSync().data) hex += byte.toString(16).padStart(2,'0');
  return CALENDAR_SNAPSHOT_PREFIX + hex;
}

function sameCalendarSnapshot(draftUid: string, item: Item): boolean {
  return /^sa-harmony-snapshot-[0-9a-f]{64}@ate\.local$/.test(draftUid) &&
    draftUid === calendarSnapshotId(item) + '@ate.local';
}

export function compareCalendar(existing: Item[], entries: PortableEvent[]): CalendarComparison[] {
  return entries.map((draft):CalendarComparison => {
    const diff = new CalendarComparison(draft);
    const same = existing.find(item =>
      item.date === draft.day && item.eventStart === draft.start && item.eventDuration === draft.duration &&
      item.title === draft.title && (item.eventLocation ?? '') === draft.location && item.detail === draft.notes &&
      (!item.eventUid || !draft.uid || item.eventUid === draft.uid || sameCalendarSnapshot(draft.uid,item)));
    if (same) {
      diff.kind = 'duplicate';
      diff.existing = JSON.parse(JSON.stringify(same)) as Item;
      return diff;
    }
    const matches = existing.filter(item => {
      const uid = item.eventUid;
      if (!uid) return false;
      return uid === draft.uid || uid === draft.replaces ||
        (!!draft.series && uid === draft.series) ||
        (!!draft.uid && uid.startsWith(draft.uid+'#') && /^\d{8}$/.test(uid.slice(draft.uid.length+1)));
    });
    if (matches.length) {
      diff.kind = 'conflict';
      diff.existing = JSON.parse(JSON.stringify(matches[0])) as Item;
      // No claim of revision ordering. A clearly matched non-series row may
      // only be added as an independent copy, and only by explicit opt-in.
      diff.canCopy = matches.length === 1 && matches[0].eventUid === draft.uid &&
        !draft.series && !draft.replaces && !!draft.uid && !/^ |#\d{8}$/.test(draft.uid);
    }
    return diff;
  });
}

export class AppliedCalendar {
  data: Workspace = new Workspace();
  added: number = 0;
  copies: number = 0;
  first: string = '';
}

export function applyCalendar(data: Workspace, review: CalendarComparison[], copies: string[]): AppliedCalendar {
  const current = compareCalendar(data.events,review.map(value=>value.entry));
  if (JSON.stringify(current) !== JSON.stringify(review)) throw Error('本机日程已变化，请重新预览。');
  const out = new AppliedCalendar();
  out.data = cloneWorkspace(data);
  for (const diff of current) {
    const d = diff.entry;
    const copy = diff.kind === 'conflict' && diff.canCopy && copies.includes(d.uid);
    if (!copy && diff.kind !== 'new') continue;
    if (out.data.events.length >= 300) throw Error('日历空间不足，未导入任何记录。');
    const added = newItem(out.data,d.title,d.notes,d.day);
    added.eventStart = d.start;
    added.eventDuration = d.duration;
    added.eventLocation = d.location;
    added.eventUid = copy ? '' : d.uid;
    out.data.events.push(added);
    if (!out.first || d.day < out.first) out.first = d.day;
    if (copy) out.copies++;
    out.added++;
  }
  return out;
}

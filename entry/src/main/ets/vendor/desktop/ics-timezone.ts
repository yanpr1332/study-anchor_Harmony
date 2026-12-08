/** HarmonyOS adapter for the desktop parser's IANA wall-time contract.
 * Wall-time inverse remains fail-closed on DST folds/gaps. */
import { i18n } from '@kit.LocalizationKit';

function checkedZone(zone: string): i18n.TimeZone {
  if (!/^[A-Za-z][A-Za-z0-9_+./-]{0,79}$/.test(zone)) throw Error('Invalid ICS TZID');
  const native = i18n.getTimeZone(zone);
  // Some IANA backends substitute a default for an unknown ID.
  if (native.getID() !== zone) throw Error('Unsupported IANA ICS TZID: ' + zone);
  return native;
}

export function deviceTimeZone(): string {
  return i18n.getTimeZone().getID();
}

function partsAt(native: i18n.TimeZone, ms: number): number[] {
  const wall = new Date(ms + native.getOffset(ms));
  return [wall.getUTCFullYear(),wall.getUTCMonth()+1,wall.getUTCDate(),
    wall.getUTCHours(),wall.getUTCMinutes(),wall.getUTCSeconds()];
}

export function ianaParts(instant: Date, zone: string): number[] {
  return partsAt(checkedZone(zone),instant.getTime());
}

export function resolveIanaTime(year:number,month:number,day:number,hour:number,minute:number,second:number,zone:string):Date {
  const native=checkedZone(zone);
  const wall=[year,month,day,hour,minute,second];
  const base=Date.UTC(year,month-1,day,hour,minute,second);
  const offsets=new Set<number>();
  for (const shift of [-36,-24,-12,0,12,24,36]) offsets.add(native.getOffset(base+shift*3600000));
  const hits=[...offsets].map(offset=>base-offset).filter(ms=>partsAt(native,ms).every((value,i)=>value===wall[i]));
  if(hits.length!==1) throw Error('ICS TZID local time is missing or ambiguous at daylight saving transition');
  return new Date(hits[0]);
}

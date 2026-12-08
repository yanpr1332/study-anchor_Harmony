import { dayOffset, validCivilDay } from '../vendor/desktop/planning-model';

export class CardEvidence {
  noteId: number = 0;
  noteRevision: number = 0;
  excerpt: string = '';
  source: string = '';
  cue: string = '';
}

export class EvidenceArchive {
  excerpt: string = '';
  source: string = '';
  cue: string = '';
  archivedAt: number = 0;
}

export class Item {
  id: number = 0;
  title: string = '';
  detail: string = '';
  date: string = '';
  done: boolean = false;
  checks: number = 0;
  lastReviewDay?: string;
  knowledgeRevision?: number;
  cardEvidence?: CardEvidence;
  evidenceArchives?: EvidenceArchive[];
  reviewRevision?: number;
  redemptionRewardId?: number;
  rewardCost?: number;
  rewardRedeemedAt?: number;
  dueMinute: number = -1;
  eventStart: number = -1;
  eventDuration: number = 0;
  eventLocation: string = '';
  eventUid: string = '';
  fixedSeriesId?: number;
  sourceFile: string = '';
  sourceWeb: string = '';
  prerequisiteIds?: number[];
  planTaskId: number = 0;
  canvasKey: string = '';
  focusElapsedSeconds?: number;
  focusStartedAt?: number;
  focusEndedAt?: number;
  focusOutcome?: string;
  focusTaskId?: number;
  priority: string = 'normal';
  status: string = 'todo';
}

export class RewardOffer {
  id: number = 0;
  title: string = '';
  detail: string = '';
  cost: number = 0;
  active: boolean = true;
  revision: number = 0;
}

export class Workspace {
  version: number = 1;
  nextId: number = 1;
  tasks: Item[] = [];
  events: Item[] = [];
  notes: Item[] = [];
  cards: Item[] = [];
  sessions: Item[] = [];
  rewards: Item[] = [];
  rewardCatalog?: RewardOffer[];
  planUndo?: Item[];
  focusEnd: number = 0;
  focusMinutes: number = 0;
  focusPausedAt?: number;
  focusPausedTotalMs?: number;
  focusChangedAt?: number;
  focusStartedAt?: number;
  focusTaskId?: number;
  points: number = 0;
}

export function dayKey(value: Date): string {
  return value.getFullYear().toString() + '-' + (value.getMonth() + 1).toString().padStart(2,'0') +
    '-' + value.getDate().toString().padStart(2,'0');
}

export function shiftDay(day: string, delta: number): string {
  return dayOffset(day,delta);
}

export function validDay(day: string): boolean {
  return validCivilDay(day);
}

export function cloneWorkspace(data: Workspace): Workspace {
  return JSON.parse(JSON.stringify(data)) as Workspace;
}

export function newItem(data: Workspace, title: string, detail: string, date: string): Item {
  const item = new Item();
  item.id = data.nextId++;
  item.title = title.trim();
  item.detail = detail.trim();
  item.date = date;
  return item;
}

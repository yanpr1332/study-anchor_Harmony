import { relationalStore } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { dayOffset, validCivilDay } from '../vendor/desktop/planning-model';

export class Item {
  id: number = 0;
  title: string = '';
  detail: string = '';
  date: string = '';
  done: boolean = false;
  checks: number = 0;
  dueMinute: number = -1;
  eventStart: number = -1;
  eventDuration: number = 0;
  eventLocation: string = '';
  eventUid: string = '';
  sourceFile: string = '';
  canvasKey: string = '';
  priority: string = 'normal';
  status: string = 'todo';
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
  focusEnd: number = 0;
  focusMinutes: number = 0;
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

export class LocalStore {
  private db?: relationalStore.RdbStore;

  async open(context: common.UIAbilityContext): Promise<Workspace> {
    this.db = await relationalStore.getRdbStore(context, {
      name: 'study_anchor_workspace.db', securityLevel: relationalStore.SecurityLevel.S2
    });
    await this.db.executeSql('CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)');
    const rows = await this.db.querySql('SELECT payload FROM workspace WHERE id=1');
    try {
      if (!rows.goToFirstRow()) return new Workspace();
      const data = JSON.parse(rows.getString(0)) as Workspace;
      if (!data || data.version !== 1 || !Number.isSafeInteger(data.nextId) || data.nextId < 1 ||
          !Array.isArray(data.tasks) || !Array.isArray(data.events) || !Array.isArray(data.notes) ||
          !Array.isArray(data.cards) || !Array.isArray(data.sessions) || !Array.isArray(data.rewards) ||
          !Number.isSafeInteger(data.points) || data.points < 0 ||
          !Number.isFinite(data.focusEnd) || !Number.isFinite(data.focusMinutes)) {
        throw new Error('Workspace version or structure not supported');
      }
      return data;
    } finally {
      rows.close();
    }
  }

  async save(data: Workspace): Promise<void> {
    if (!this.db) throw new Error('Workspace has not loaded');
    // One atomic statement; never publish to the page before this completes.
    await this.db.executeSql('INSERT OR REPLACE INTO workspace (id,payload) VALUES (1,?)', [JSON.stringify(data)]);
  }
}

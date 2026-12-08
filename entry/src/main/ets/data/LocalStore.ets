import { relationalStore } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { Workspace } from './WorkspaceModel';
export { Item, Workspace, cloneWorkspace, dayKey, newItem, shiftDay, validDay } from './WorkspaceModel';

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

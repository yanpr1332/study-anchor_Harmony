import { common } from '@kit.AbilityKit';
import { picker, fileIo, fileUri } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { MAX_TASK_CSV_BYTES } from '../vendor/desktop/task-csv';
import { CALENDAR_FILE_MAX_BYTES } from './CalendarBridge';
import { NOTE_SHARE_MAX_BYTES } from './NoteShare';
import { BACKUP_BYTES } from './StudyBackup';

export async function saveNoteShareFile(context: common.UIAbilityContext, text: string): Promise<string> {
  return saveLocalText(context,text,'StudyAnchor-Note-' + Date.now().toString() + '.json','JSON|.json','.json',NOTE_SHARE_MAX_BYTES);
}

export async function saveBackupFile(context: common.UIAbilityContext, text: string): Promise<string> {
  return saveLocalText(context,text,'StudyAnchor-Harmony-' + Date.now().toString() + '.json','JSON|.json','.json',BACKUP_BYTES);
}

export async function saveTaskFile(context: common.UIAbilityContext, text: string): Promise<string> {
  return saveLocalText(context,text,'StudyAnchor-Tasks.csv','CSV|.csv','.csv',MAX_TASK_CSV_BYTES);
}

export async function saveCalendarFile(context: common.UIAbilityContext, text: string): Promise<string> {
  return saveLocalText(context,text,'StudyAnchor-Calendar.ics','ICS|.ics','.ics',CALENDAR_FILE_MAX_BYTES);
}

async function saveLocalText(context: common.UIAbilityContext, text: string, filename: string,
  suffixChoice: string, suffix: string, maxBytes: number): Promise<string> {
  const body = new util.TextEncoder().encodeInto(text);
  if (body.byteLength > maxBytes) throw Error('文件超过大小上限，未截断或导出。');
  const options = new picker.DocumentSaveOptions();
  options.newFileNames = [filename];
  options.fileSuffixChoices = [suffixChoice];
  const selected = await new picker.DocumentViewPicker(context).save(options);
  if (selected.length === 0) return '';
  if (selected.length !== 1) throw Error('请选择一个输出文件。');
  const name = new fileUri.FileUri(selected[0]).name;
  if (!name.toLowerCase().endsWith(suffix)) throw Error('请使用 ' + suffix + ' 扩展名。');
  const fh = await fileIo.open(selected[0],fileIo.OpenMode.READ_WRITE);
  try {
    const before = await fileIo.stat(fh.fd);
    if (!before.isFile() || before.size !== 0) throw Error('只写入新建的空文件，不覆盖旧文件。');
    let offset = 0;
    while (offset < body.byteLength) {
      const chunk = new Uint8Array(body.subarray(offset,Math.min(body.byteLength,offset+32768)));
      const written = await fileIo.write(fh.fd,chunk.buffer);
      if (written <= 0 || written > chunk.byteLength) throw Error('文件未完整写入，请重新导出。');
      offset += written;
    }
    await fileIo.fsync(fh.fd);
    const after = await fileIo.stat(fh.fd);
    if (after.size !== body.byteLength) throw Error('文件大小不符，请重新导出。');
  } finally { await fileIo.close(fh); }
  return name;
}

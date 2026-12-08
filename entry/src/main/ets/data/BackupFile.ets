import { common } from '@kit.AbilityKit';
import { picker, fileIo, fileUri } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { BACKUP_BYTES } from './StudyBackup';

export async function saveBackupFile(context: common.UIAbilityContext, text: string): Promise<string> {
  const body = new util.TextEncoder().encodeInto(text);
  if (body.byteLength > BACKUP_BYTES) throw Error('备份超过 4 MiB，未截断或导出。');
  const options = new picker.DocumentSaveOptions();
  options.newFileNames = ['StudyAnchor-Harmony-' + Date.now().toString() + '.json'];
  options.fileSuffixChoices = ['JSON|.json'];
  const selected = await new picker.DocumentViewPicker(context).save(options);
  if (selected.length === 0) return '';
  if (selected.length !== 1) throw Error('请选择一个备份文件。');
  const name = new fileUri.FileUri(selected[0]).name;
  if (!name.toLowerCase().endsWith('.json')) throw Error('备份必须使用 .json 扩展名。');
  const fh = await fileIo.open(selected[0],fileIo.OpenMode.READ_WRITE);
  try {
    const before = await fileIo.stat(fh.fd);
    if (!before.isFile() || before.size !== 0) throw Error('只写入新建的空文件，不覆盖旧备份。');
    let offset = 0;
    while (offset < body.byteLength) {
      const chunk = new Uint8Array(body.subarray(offset,Math.min(body.byteLength,offset+32768)));
      const written = await fileIo.write(fh.fd,chunk.buffer);
      if (written <= 0 || written > chunk.byteLength) throw Error('备份未完整写入，请重新导出。');
      offset += written;
    }
    await fileIo.fsync(fh.fd);
    const after = await fileIo.stat(fh.fd);
    if (after.size !== body.byteLength) throw Error('备份大小不符，请重新导出。');
  } finally { await fileIo.close(fh); }
  return name;
}

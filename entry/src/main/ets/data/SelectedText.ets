import { common } from '@kit.AbilityKit';
import { picker, fileIo, fileUri } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';

export class SelectedText {
  name: string = '';
  suffix: string = '';
  text: string = '';
}

export async function selectText(context: common.UIAbilityContext, suffixes: string[], maxBytes: number = 524288): Promise<SelectedText | null> {
  const options = new picker.DocumentSelectOptions();
  options.maxSelectNumber = 1;
  options.fileSuffixFilters = suffixes;
  const uris = await new picker.DocumentViewPicker(context).select(options);
  if (uris.length === 0) return null;
  if (uris.length !== 1) throw Error('每次只能导入一个文件。');
  return readSelectedText(uris[0],suffixes,maxBytes);
}

export async function selectTexts(context: common.UIAbilityContext, suffixes: string[], maximum: number): Promise<SelectedText[]> {
  const options = new picker.DocumentSelectOptions();
  options.maxSelectNumber = maximum;
  options.fileSuffixFilters = suffixes;
  const uris = await new picker.DocumentViewPicker(context).select(options);
  if (uris.length > maximum || new Set(uris).size !== uris.length) throw Error('文件选择无效，未导入。');
  const files: SelectedText[] = [];
  for (let index = 0; index < uris.length; index++) {
    try { files.push(await readSelectedText(uris[index],suffixes,524288)); }
    catch (_error) {
      let name: string = '第 ' + (index+1) + ' 个文件';
      try { name = new fileUri.FileUri(uris[index]).name.slice(0,200); } catch (_ignored) {}
      throw Error(name + ' 无法读取，请检查格式、UTF-8 编码及 512 KiB 上限。整批未导入。');
    }
  }
  return files;
}

async function readSelectedText(uri: string, suffixes: string[], maxBytes: number): Promise<SelectedText> {
  const name = new fileUri.FileUri(uri).name;
  const lower = name.toLowerCase();
  const suffix = suffixes.find((ending: string): boolean => lower.endsWith(ending));
  if (!suffix || name.length > 200) throw Error('不支持此文件类型或文件名。');
  const file = await fileIo.open(uri,fileIo.OpenMode.READ_ONLY);
  try {
    const info = await fileIo.stat(file.fd);
    if (!info.isFile() || !Number.isSafeInteger(info.size) || info.size < 1 || info.size > maxBytes) {
      throw Error(maxBytes === 524288 ? '请选择不超过 512 KiB 的非空文本文件。' : '请选择不超过 4 MiB 的非空备份文件。');
    }
    const body = new Uint8Array(info.size);
    let offset: number = 0;
    while (offset < info.size) {
      const chunk = new ArrayBuffer(Math.min(16384,info.size-offset));
      const n = await fileIo.read(file.fd,chunk);
      if (n <= 0 || n > chunk.byteLength) throw Error('文件已变化，请重新选择。');
      body.set(new Uint8Array(chunk,0,n),offset);
      offset += n;
    }
    if (await fileIo.read(file.fd,new ArrayBuffer(1)) !== 0) throw Error('文件已变化，请重新选择。');
    const text = util.TextDecoder.create('utf-8',{fatal:true}).decodeToString(body).replace(/^\uFEFF/,'');
    if (!text.trim() || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(text)) throw Error('文件不是有效的 UTF-8 文本。');
    const picked = new SelectedText();
    picked.name = name;
    picked.suffix = suffix;
    picked.text = text;
    return picked;
  } finally {
    await fileIo.close(file);
  }
}

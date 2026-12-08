import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const base = new URL('../entry/src/main/ets/', import.meta.url);
async function harness(path, mocks) {
  const context = vm.createContext({Uint8Array, ArrayBuffer});
  const modules = new Map();
  async function load(path) {
    if (modules.has(path)) return modules.get(path);
    const source = await readFile(new URL(path,base),'utf8');
    const mod = new vm.SourceTextModule(stripTypeScriptTypes(source),{identifier:path,context});
    modules.set(path,mod);
    await mod.link((name,parent) => {
      if (name in mocks) return new vm.SyntheticModule(Object.keys(mocks[name]),function () {
        for (const [key,value] of Object.entries(mocks[name])) this.setExport(key,value);
      },{context});
      if (name === '../vendor/desktop/canvas-model') return load('vendor/desktop/canvas-model.ts');
      throw Error('Unexpected module: '+name+' from '+parent.identifier);
    });
    return mod;
  }
  const module = await load(path);
  await module.evaluate();
  return module.namespace;
}

async function canvas(responses) {
  let config;
  const calls=[];
  let closed=0;
  const api=await harness('data/CanvasBridge.ts', {
    '@kit.RemoteCommunicationKit':{rcp:{createSession(settings){
      config=settings;
      return {close(){closed++;},async get(url){
        calls.push(url);
        const [status,data]=responses.shift();
        const text=JSON.stringify(data);
        return {statusCode:status,body:new TextEncoder().encode(text).buffer,toString:()=>text};
      }};
    }}}
  });
  return {api,calls,getConfig:()=>config,getClosed:()=>closed};
}

test('reads a selected course only, suppresses redirects and returns minimally scoped assignment records', async () => {
  const c=await canvas([[200,{id:8,primary_email:'private-not-needed@example.test'}],
    [200,[{id:32,name:'合成课程'}]],
    [200,[{id:1,name:'示例',course_id:32,published:true,due_at:'2026-12-09T12:00:00Z',description:'unneeded'},
          {id:2,name:'unpublished',course_id:32,published:false},
          {id:3,name:'wrong course',course_id:33,published:true}]]]);
  const s=new c.api.CanvasReadSession('synthetic-only');
  assert.equal(c.getConfig().requestConfiguration.transfer.autoRedirect,false);
  assert.equal(c.getConfig().headers.Authorization,'Bearer synthetic-only');
  assert.equal((await s.courses()).length,1);
  await assert.rejects(s.assignments(33),/选择一门课/);
  const records=await s.assignments(32);
  assert.equal(records.length,1);
  assert.equal(records[0].sourceKey,'8:32:1');
  assert.equal(records[0].dueAt,'2026-12-09T12:00:00Z');
  assert.equal('description' in records[0],false);
  assert.equal(c.calls.length,3);
  assert.ok(c.calls.every(url=>url.startsWith('https://oc.sjtu.edu.cn/api/v1/') && !url.includes('synthetic')));
  s.close();
  assert.equal(c.getClosed(),1);
});

test('does not follow a redirect or echo credentials on an invalid response',async()=>{
  const c=await canvas([[302,{location:'https://unrelated.example/synthetic-only'}]]);
  const s=new c.api.CanvasReadSession('synthetic-only');
  await assert.rejects(s.courses(),e=>/未跟随跳转/.test(e.message) && !e.message.includes('synthetic'));
  assert.equal(c.calls.length,1);
  assert.throws(()=>new c.api.CanvasReadSession('bad\r\ninjected'));
});

async function fileHarness({fileName='sample.md',bytes=new TextEncoder().encode('# 合成笔记\n这是正文'),picked=['mock://one'],size=bytes.length}={}){
  let opens=0, closes=0, position=0;
  const api=await harness('data/SelectedText.ets', {
    '@kit.AbilityKit':{common:{}},
    '@kit.CoreFileKit':{
      picker:{DocumentSelectOptions:class{},DocumentViewPicker:class{async select(options){
        assert.equal(options.maxSelectNumber,1); return picked;
      }}},
      fileUri:{FileUri:class{get name(){return fileName;}}},
      fileIo:{OpenMode:{READ_ONLY:0},async open(uri,mode){
        assert.equal(uri,picked[0]); assert.equal(mode,0); opens++; return {fd:7};
      },async stat(){return {size,isFile:()=>true};},async read(fd,buffer){
        assert.equal(fd,7);
        const slice=bytes.subarray(position,position+buffer.byteLength);
        new Uint8Array(buffer).set(slice); position+=slice.length; return slice.length;
      },async close(){closes++;}}
    },
    '@kit.ArkTS':{util:{TextDecoder:{create:(language,options)=>({decodeToString: input=>new TextDecoder(language,options).decode(input)})}}}
  });
  return {api,opens:()=>opens,closes:()=>closes};
}

test('reads only the selected UTF-8 file and closes the descriptor',async()=>{
  const bridge=await fileHarness();
  const picked=await bridge.api.selectText({},['.md','.txt']);
  assert.equal(picked.text,'# 合成笔记\n这是正文');
  assert.equal(picked.name,'sample.md');
  assert.equal(bridge.opens(),1);
  assert.equal(bridge.closes(),1);
});

test('cancel, wrong type, oversized file and invalid UTF-8 fail without returning partial text',async()=>{
  const cancelled=await fileHarness({picked:[]});
  assert.equal(await cancelled.api.selectText({},['.md']),null);
  assert.equal(cancelled.opens(),0);
  const wrong=await fileHarness({fileName:'sample.exe'});
  await assert.rejects(wrong.api.selectText({},['.md']),/不支持/);
  assert.equal(wrong.opens(),0);
  const big=await fileHarness({size:524289});
  await assert.rejects(big.api.selectText({},['.md']),/512 KiB/);
  assert.equal(big.closes(),1);
  const invalid=await fileHarness({bytes:Uint8Array.from([0xff,0xfe])});
  await assert.rejects(invalid.api.selectText({},['.md']));
  assert.equal(invalid.closes(),1);
});

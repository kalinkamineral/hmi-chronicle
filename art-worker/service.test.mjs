import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGallery } from './service.mjs';

const origin = 'https://art.example.org';
const cg = { mod:'7', path:'gfx/CG.dds', title:'瓜州' };
const normal = 'gfx/Changchun.dds';
const rec = { id:'wsg_Changchun', name:'长春', pool:'wsg', defaultMod:'7', defaultPath:normal,
  skins:[{mod:'7', normal, damaged:'gfx/break.dds'}], oathCgs:[cg], letterCgs:[cg] };
const service = createGallery({
  bootstrap:{ lookupByName:{张长春:{id:rec.id}}, lookupById:{}, eventCgs:{lord:cg}, regionCgs:{}, siteCgs:{} },
  characters:{wsg_changchun:rec}, gallery:{event_scenes:[cg]}, packs:['pack-0000.zip'],
  paths:{'7/gfx/changchun.dds':{full1024:[0,80,12], full224:[0,40,12]},'7/gfx/cg.dds':{cg640:[0,140,12]}},
});
const get = (url, opts) => service.fetch(new Request(origin + '/mod-art/' + url, opts));

test('只公开查询接口，不允许读取桶对象、目录、未知图像或修改图库', async () => {
  for (const url of ['rescan','../project/test','../gallery/867/pack-0000.zip','../gallery/867/catalog.json.gz',
    'img?mod=7&path=../project/test','img?mod=7&path=gfx/CG.dds&mode=full','character?name=constructor']) {
    assert.equal((await get(url)).status,404,url);
  }
  for (const method of ['POST','PATCH','PUT','DELETE']) assert.equal((await get('bootstrap',{method})).status,405);
  const res = await get('bootstrap');
  assert.equal(res.headers.get('access-control-allow-origin'),'*');
  const data = await res.json();
  assert.equal(data.packs,undefined);
  assert.equal(data.paths,undefined);
  assert.equal(new URL(data.eventCgs.lord.url).origin,origin);
});

test('角色别名、换装、大破、CG 和检索结果均使用在线地址', async () => {
  const detail = await (await get('character?name=张长春')).json();
  assert.equal(detail.id,rec.id);
  assert.equal(new URL(detail.skins[0].damagedUrl).searchParams.get('path'),'gfx/break.dds');
  for (const url of [detail.skins[0].normalPortraitUrl,detail.oathCgs[0].thumbUrl,detail.letterCgs[0].fullUrl]) assert.equal(new URL(url).origin,origin);
  const page = await (await get('gallery?category=portraits_wsg&q=长春&limit=1')).json();
  assert.equal(page.items[0].id,rec.id);
  assert.equal(new URL(page.items[0].thumbUrl).origin,origin);
  assert.equal((await (await get('gallery?category=event_scenes&q=瓜州&offset=1')).json()).items.length,0);
  assert.equal((await (await get('gallery?category=constructor')).json()).total,0);
});

test('图片只读取索引指定的切片，忽略外部 Range，按规格复用缓存', async t => {
  const cache = new Map(), reads = [];
  t.after(() => { delete globalThis.caches; });
  globalThis.caches = {default:{match:key=>cache.get(key.url)?.clone(),put:(key,res)=>cache.set(key.url,res)}};
  const env = { ART:{ async get(key,{range}) {
    reads.push({key,...range});
    return {range, arrayBuffer: async () => new TextEncoder().encode('RIFF0000WEBP').buffer};
  } } };
  for (const w of [640,1024,224]) {
    const res = await service.fetch(new Request(`${origin}/mod-art/img?mod=7&path=${normal}&mode=full&w=${w}`, {headers:{Range:'bytes=0-'}}),env,{waitUntil(){}});
    assert.equal(res.headers.get('content-type'),'image/webp');
    assert.equal((await res.arrayBuffer()).byteLength,12);
  }
  assert.deepEqual(reads,[80,40].map(offset=>({key:'gallery/867/pack-0000.zip',offset,length:12})));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserEngine } from '../docs/js/browser-engine.mjs';
import { loadHistory } from '../docs/js/api.mjs';

test('网页备份、分支及读档保留长卷附页，损坏的附页不写入存档簿', async t => {
  const endpoint='https://model.invalid/v1/chat/completions';
  const getModels=()=>({default:{endpoint,model:'fixture'}});
  const {dispatch}=await createBrowserEngine({storageMode:'memory',getModels});
  const get=path=>dispatch('GET',path);
  const post=(path,data)=>dispatch('POST',path,data);
  const start=await post('/saves',{role:'lord',siteCode:'s_jinchang'});
  const path='/saves/'+start.id;
  const preset={kind:'write',name:'试读',contentOnly:true,
    items:[{id:'wave-extra-summary',name:'记事',content:'另附记事',role:'system',enabled:true}]};
  const page='<wave_summary>城中小记</wave_summary>';
  const results=[`<content>开门。</content>${page}`,'{"summary":"开门"}'];
  t.mock.method(globalThis,'fetch',async (url,params)=>{
    assert.equal(url,endpoint);
    if(results.length===1)assert.doesNotMatch(params.body,/城中小记/);
    return Response.json({choices:[{message:{content:results.shift()},finish_reason:'stop'}]});
  });
  const draft=await post(path+'/drafts',{base:0,kind:'turn',input:'看门。'});
  const suffix='/drafts/'+draft.id;
  const written=await post(path+suffix+'/stage',{stage:'write',version:0,preset});
  const copy=await post('/saves/import',await get(path+'/export'));
  const pages={before:[],after:[page]};
  assert.deepEqual((await get('/saves/'+copy.id+suffix)).wavePages,pages);
  const done=await post(path+suffix+'/run',{version:written.version});
  await post(path+suffix+'/accept',{version:done.version,approve:[]});
  assert.equal(results.length,0);
  const backup=JSON.parse(JSON.stringify(await get(path+'/export')));
  const restored=await post('/saves/import',backup);
  const fork=await post('/saves/'+restored.id+'/fork',{revision:1});
  for (const save of [restored,fork]) {
    const turn=(await loadHistory({get},save,[])).at(-1);
    assert.equal(turn.body,'开门。');
    assert.deepEqual(turn.wavePages,pages);
  }
  const saves=await get('/saves');
  for(const [table,index,key] of [['history',1,'receipt'],['drafts',0,'data']]) {
    const broken=structuredClone(backup), row=broken[table][index];
    row[key]=JSON.stringify({...JSON.parse(row[key]),wavePages:{before:[],after:[42]}});
    await assert.rejects(post('/saves/import',broken),/存档附页损坏/);
    assert.deepEqual(await get('/saves'),saves);
  }
});

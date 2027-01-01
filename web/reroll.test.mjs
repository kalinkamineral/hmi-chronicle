import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserEngine } from '../docs/js/browser-engine.mjs';
import { narrativeSteps } from '../standalone-frontend/public/js/chronicle.mjs';

test('网页版重 Roll 草稿支持中途备份恢复、另写附页并独立提交，原档不变',async t=>{
  const {dispatch}=await createBrowserEngine({storageMode:'memory',getModels:()=>({default:{endpoint:'https://mock.invalid',model:'test'}})});
  const get=path=>dispatch('GET',path), post=(path,value)=>dispatch('POST',path,value);
  const original='/saves/'+(await post('/saves',{role:'lord',siteCode:'s_jinchang'})).id;
  const preset={kind:'write',name:'正文',contentOnly:true,items:[{id:'wave-extra-summary',name:'记事',content:'另附记事',role:'system',enabled:true}]};
  const replies=['<content>信封完好。</content><wave_summary>原记事</wave_summary>','{"summary":"未拆"}',
    '<content>剪开信封。</content><wave_summary>新记事</wave_summary>','{"summary":"拆信"}'];
  t.mock.method(globalThis,'fetch',async(url,params)=>{
    assert.doesNotMatch(params.body,/原记事|新记事/);
    if(replies.length<=2)assert.doesNotMatch(params.body,/信封完好/);
    return Response.json({choices:[{message:{content:replies.shift()},finish_reason:'stop'}]});
  });
  async function write(path,id){
    const at=path+'/drafts/'+id;
    await post(at+'/stage',{stage:'write',version:0,preset});
    await post(at+'/run',{version:1});
    await post(at+'/accept',{version:2,approve:[]});
  }
  await write(original,(await post(original+'/drafts',{base:0,input:'检查信封。'})).id);
  await assert.rejects(post(original+'/reroll',{base:0,revision:1}),{status:409});
  const branch='/saves/'+(await post(original+'/reroll',{base:1,revision:1})).id;
  const restored='/saves/'+(await post('/saves/import',await get(branch+'/export'))).id;
  const [meta]=await get(restored+'/drafts');
  const draft=await get(restored+'/drafts/'+meta.id);
  assert.equal(draft.input,'检查信封。');assert.equal(draft.body,undefined);assert.equal(draft.wavePages,undefined);
  assert.deepEqual(narrativeSteps({draft,lore:true,plan:true}),['prepare','write','extract','accept']);
  await write(restored,meta.id);
  const last=async path=>(await get(path+'/history')).at(-1);
  assert.equal((await last(restored)).wavePages.after[0],'<wave_summary>新记事</wave_summary>');
  assert.equal((await last(original)).wavePages.after[0],'<wave_summary>原记事</wave_summary>');
  assert.equal((await last(branch)).revision,0);assert.equal(replies.length,0);
});

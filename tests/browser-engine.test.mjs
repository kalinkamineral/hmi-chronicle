import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserEngine, artPeople } from '../docs/js/browser-engine.mjs';
import { artFolders, indexArt } from '../docs/js/art-index.mjs';
import { sitePaintings } from '../docs/js/landmarks.mjs';
import { parsePresets } from '../docs/js/preset-import.mjs';
import { resolveModelsForEngine, profileKey, deriveModelsUrl, normalizeChatEndpoint, loadHistory } from '../docs/js/api.mjs';

async function game(config = {role:'lord',siteCode:'s_jinchang'}, getModels) {
  const { dispatch } = await createBrowserEngine({storageMode:'memory',getModels});
  const create = data => dispatch('POST','/saves',data);
  const start = await create(config);
  const path = '/saves/' + start.id;
  const get = (suffix='') => dispatch('GET', path+suffix);
  const post = (suffix,data,opts) => dispatch('POST', path+suffix,data,opts);
  const action = async (type,fields) => (await post('/actions', {key:crypto.randomUUID(),base:(await get()).revision,type,...fields})).result;
  return {dispatch,create,start,path,get,post,action};
}

test('损坏备份不得写入存档簿，也不得阻断新开局或原档读取', async()=>{
  const {create,dispatch,get,start,post}=await game();
  await get('/mail');
  await post('/drafts',{kind:'turn',input:'向守军问候',base:0});
  const backup=await get('/export');
  const before=await dispatch('GET','/saves');
  for (const [damage,message] of [
    [copy=>copy.history[0].created=77,/日志时间/],
    [copy=>copy.history[0].delta='{"global":{}}',/分支记录/],
    [copy=>copy.tables.strongholds.push(copy.tables.strongholds[0]),/行编号/],
    [copy=>copy.drafts[0].data='{"kind":"turn","input":"test","base":1}',/草稿/],
    [copy=>copy.mails[0].save_revision=999,/书信/],
  ]) {
    const copy=structuredClone(backup);damage(copy);
    await assert.rejects(dispatch('POST','/saves/import',copy),message);
    assert.deepEqual(await dispatch('GET','/saves'),before);
  }
  await create({role:'lord',siteCode:'s_bari'});
  assert.equal((await dispatch('GET','/saves')).length,2);
  assert.deepEqual(await get(),start);
});

test('本机图片索引：三池、别名、初始装扮、大破与模组事件',()=>{
  const files=new Map();
  for(const [folder,names] of Object.entries({
    WSG:['wsg_Changchun_101_diffuse','wsg_Changchun_100_diffuse'],
    GF:['tactics_M200_1_break_diffuse','tactics_M200_0_diffuse','tactics_M200_1_diffuse'],
    ARK:['ark_Exusiai_1_diffuse'],decisions:['change_lexingtond'],
  })){
    const dir=artFolders.find(s=>s.endsWith('/'+folder));assert.ok(dir);
    for(const n of names)files.set(`${dir}/${n}.dds`,true);
  }
  const idx=indexArt(files,artPeople(),(mod,path)=>{assert.ok(files.has(mod+'/'+path));return path;});
  assert.equal(idx.queryGallery({category:'portraits_all'}).total,3);
  assert.equal(idx.queryGallery({category:'portraits_ark',q:'能天使'}).items[0].id,'ark_Exusiai');
  assert.equal(idx.getCharacterDetail({name:'张长春'}).skins[0].code,'100');
  const gf=idx.getCharacterDetail({name:'M200'});
  assert.equal(gf.id,'tactics_M200');assert.equal(gf.skins.length,2);
  assert.match(gf.defaultPath,/_0_diffuse/);assert.match(gf.skins[1].damagedUrl,/_1_break_diffuse/);
  assert.equal(idx.getCharacterDetail({name:'声望'}),null);
  assert.match(idx.eventCgs.lord_lexington.url,/change_lexingtond/);
});

test('原版目录、三种身份、三池与世界书',async()=>{
  const {dispatch,create,start,get} = await game();
  const catalog = await dispatch('GET','/catalog');
  assert.deepEqual([catalog.sites.length,catalog.waypoints.length,Object.keys(catalog.lords).length],[115,161,12]);
  assert.deepEqual(Object.keys(sitePaintings).sort(),[...catalog.sites,...catalog.waypoints].map(s=>s.code).sort());
  assert.equal(new Set(Object.values(sitePaintings).map(p=>p.art)).size,40);
  const lore = await dispatch('GET','/worldbook');
  assert.equal(lore.length,99);
  assert.equal(lore.filter(e=>e.constant).length,2);
  assert.ok(!lore.some(e=>/玩法|委托与同行/.test(e.comment)));
  assert.equal(start.tables.protagonist[0].姓名,'张长春');
  assert.equal((await create({role:'admiral',gender:'女',heroName:'沈砚'})).tables.protagonist[0].姓名,'沈砚');
  assert.equal((await create({role:'adventurer',siteCode:'s_changan'})).siteCode,'s_changan');
  for(const name of ['ship','griffin','arknights']) assert.ok((await get('/pools/'+name)).length > 100);
});

test('跨月收支、封臣、改制商路、幂等请求、分支及备份',async()=>{
  const {dispatch,get,post,action,start} = await game();
  const before = await get('/options');
  assert.equal(before.finance.vassalTax,16);
  assert.ok(before.domains[0].settlement.links.includes('常乐'));
  const month = await action('advance',{days:31});
  assert.equal(month.income,55);
  assert.equal(month.settlements.length,1);
  const change={type:'reform',rowId:1,system:'共和制',key:'change',base:1};
  const receipt = await post('/actions',change);
  assert.deepEqual(await post('/actions',change),receipt);
  assert.ok(!(await get('/options')).domains[1].settlement.links.includes('瓜州'));
  await assert.rejects(post('/actions',{...change,key:'again',base:2}),/已实行/);
  assert.equal((await get()).revision,2);
  const branch=await post('/fork',{revision:0});
  assert.equal(branch.revision,0);
  assert.deepEqual(branch.tables,start.tables);
  const backup=JSON.parse(JSON.stringify(await get('/export')));
  const restore = data=>dispatch('POST','/saves/import',data);
  await assert.rejects(restore({...backup,history:backup.history.slice(1)}),/连续/);
  await assert.rejects(restore({...backup,version:99}),/版本/);
  const restored = await restore(backup);
  assert.notEqual(restored.id,start.id);
  assert.deepEqual(restored.tables,(await get()).tables);
  const history=await loadHistory({get:p=>dispatch('GET',p)},restored,[]);
  assert.deepEqual(history.map(e=>e.type),['create','advance','reform']);
  await post('/delete',{});
  await assert.rejects(get(),/存档不存在/);
  assert.equal((await dispatch('GET','/saves')).length,2);
});

test('庄园与行营分别开工、行旅与验收',async()=>{
  for(const manor of [true,false]) {
    const {get,action}=await game(manor?undefined:{role:'adventurer',siteCode:'s_changan'});
    const home=(await get('/options')).residence;
    assert.equal(home.manor,manor);assert.equal(home.facilities.length,manor?16:9);
    const job={confirmed:true,days:1,targetSlot:2,foreman:'张三',materials:'木石'};
    await assert.rejects(action('facility',{...job,facilityId:manor?'supply':'hm_school'}),/仅限/);
    await action('facility',{...job,facilityId:manor?'port_bathhouse':'supply'});
    assert.equal((await get()).tables.facilities[0].设施状态,'在建');
    const siteCode=manor?'s_changle':'s_jinchang';
    await get('/journey?to='+siteCode);
    await action('travel',{siteCode});
    await action('facility',{confirmed:true,accept:true,slotNo:2});
    assert.equal((await get()).tables.facilities[0].设施状态,'可用');
    if(manor) await action('relocate');
    assert.equal((await get()).tables.camp[0].营地位置,manor?'常乐':'瓜州');
  }
});

test('跨月集结与行军、校场演武实算',async()=>{
  const {get,action}=await game({role:'admiral'});
  await action('strategy',{order:'muster'});
  const march=await action('strategy',{order:'march',siteCode:'s_changan'});
  assert.equal((await get()).campaign.remaining,67-march.days);
  await action('strategy',{order:'march'});await action('strategy',{order:'march'});
  assert.equal((await get()).siteCode,'s_changan');
  const lord=await game();
  await lord.action('battle',{practice:true,terrain:'林地',enemyName:'演练军'});
  assert.ok((await lord.get()).battle);
  for(let i=0;i<30 && (await lord.get()).battle;i++) await lord.action('round',{stance:'hold'});
  assert.ok(!(await lord.get()).battle);
  assert.deepEqual((await lord.get()).tables,lord.start.tables);
});

const endpoint='https://model.invalid/v1/chat/completions';
const profiles=()=>({default:{endpoint,model:'fixture'}});
const completion = content=>Response.json({choices:[{message:{content},finish_reason:'stop'}]});
const stream = (text,done)=>new Response('data: '+JSON.stringify({choices:[{delta:{content:text}}]})+'\n\n'+(done?'data: [DONE]\n\n':''),{headers:{'content-type':'text/event-stream'}});

test('书信欢迎、模拟模型回信、已读、草稿上下文、预设编译、流式中断与落档', async t=>{
  const {get,post,dispatch}=await game(undefined,profiles);
  const queue=[];
  t.mock.method(globalThis,'fetch',async(url,params)=>{
    assert.equal(url,endpoint);
    const body=JSON.parse(params.body);
    assert.equal(body.model,'fixture');
    return queue.shift()(body);
  });
  const box=await get('/mail');
  assert.equal(box.unreadTotal,1);assert.equal(box.contacts.length,3);
  queue.push(()=>completion(JSON.stringify({subject:'灵武回笺',body:'河西来信已收到。'})));
  const sent=await post('/mail/send',{contactId:box.contacts[0].id,body:'近日可好？'});
  assert.equal(sent.reply.direction,'in');assert.equal(sent.sent.direction,'out');
  assert.equal((await post('/mail/read',{})).unreadTotal,0);
  let draft=await post('/drafts',{kind:'turn',input:'向守军问候',base:0});
  const path='/drafts/'+draft.id;
  assert.ok((await get(path+'/context')).letters.length);
  const [preset]=parsePresets({name:'正文',temperature:0.91,prompts:[{identifier:'style',content:'驿路风声'}],prompt_order:[{order:[{identifier:'style',enabled:true}]}]});
  const write=()=>post(path+'/stage',{version:draft.version,stage:'write',stream:true,preset},{onDelta:c=>chunks.push(c)});
  const chunks=[];
  queue.push(()=>stream('片段',false));
  await assert.rejects(write(),/完整结束标记/);
  assert.equal((await get(path)).version,0);
  queue.push(body=>{
    assert.ok(body.stream);assert.equal(body.temperature,0.91);
    assert.match(JSON.stringify(body.messages),/驿路风声/);
    return stream('城门开了。',true);
  });
  draft=await write(); assert.equal(draft.body,'城门开了。');assert.deepEqual(chunks,['片段','城门开了。']);
  draft=await post(path+'/edit',{version:draft.version,body:'城门缓缓开启。'});
  queue.push(()=>completion('{"summary":"开门","proposals":[]}'));
  draft=await post(path+'/run',{version:draft.version});
  assert.equal(draft.body,'城门缓缓开启。');
  const copy=await dispatch('POST','/saves/import',await get('/export'));
  assert.equal((await dispatch('GET','/saves/'+copy.id+path)).body,draft.body);
  assert.equal((await dispatch('GET','/saves/'+copy.id+'/mail')).messages.length,3);
  await post(path+'/accept',{version:draft.version,approve:[]});
  assert.equal((await get()).revision,1);
  assert.equal(queue.length,0);
});

test('跨服务不沿用密钥；模型基址与完整路径一致',()=>{
  const def={endpoint,model:'fixture',key:'test-only'};
  const stages={mail:{endpoint:'https://mail.invalid/v1'},write:{model:'writer'}};
  const m=resolveModelsForEngine({default:def,stages});
  assert.equal(m.mail.key,'');assert.equal(m.write.key,def.key);
  assert.equal(profileKey(def,stages.mail.endpoint),'');
  assert.equal(deriveModelsUrl(endpoint),'https://model.invalid/v1/models');
  assert.equal(normalizeChatEndpoint('https://model.invalid/v1/'),endpoint);
});

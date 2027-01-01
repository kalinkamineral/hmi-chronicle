const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { Game } = require('../game.cjs');
const { Narrator } = require('../narrative.cjs');
function fixture(t, config) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-story-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const game = new Game(dir),
    n = new Narrator(game),
    { id } = game.create(config);
  const read = () => game.read(id);
  const begin = (input = '当面交谈', kind = 'turn') => n.begin(id, { base: read().revision, input, kind });
  const generate = (d, stage, result) => n.stage(id, d.id, { version: d.version, stage }, async () => result);
  async function extract(body, proposals) {
    const d = n.edit(id, begin().id, { version: 0, body });
    return generate(d, 'extract', JSON.stringify({ summary: '当面交谈', proposals }));
  }
  const accept = (d, approve = [0]) => n.accept(id, d.id, { version: d.version, approve });
  return { game, id, n, read, begin, extract, accept, generate };
}
test('中途推进日期、主动取消或修改草稿后，迟到的模型输出不得落盘', async (t) => {
  const { game, id, n, begin } = fixture(t);
  const d = begin();
  let finish;
  const write = (signal) =>
    n.stage(id, d.id, { version: 0, stage: 'write' }, () => new Promise((r) => (finish = r)), signal);
  const controller = new AbortController(),
    cancelled = write(controller.signal);
  controller.abort();
  finish('残稿');
  await assert.rejects(cancelled, { name: 'AbortError' });
  const late = write();
  await game.action(id, { type: 'advance', key: 'date', days: 1, base: 0 });
  finish('过期');
  await assert.rejects(late, { status: 409 });
  assert.equal(n.get(id, d.id).version, 0);
  const other = begin();
  const waiting = n.stage(
    id,
    other.id,
    { version: 0, stage: 'write' },
    () => new Promise((r) => (finish = r))
  );
  n.edit(id, other.id, { version: 0, body: '手改' });
  finish('迟到');
  await assert.rejects(waiting, { status: 409 });
  assert.equal(n.get(id, other.id).body, '手改');
});
test('正文逐字取证，初遇建齐六维；审核按原序且每人每轮只能调一次好感', async (t) => {
  const { game, id, extract, accept, read } = fixture(t);
  const meet = { type: 'meet', name: '赵七', gender: '男', intro: '驿卒', evidence: '驿卒赵七进门' };
  const favor = { type: 'favor', name: '赵七', delta: 4, evidence: '赵七点头致谢' };
  const body = '驿卒赵七进门。赵七点头致谢。';
  await assert.rejects(extract('院中无人。', [meet]), /原文/);
  const first = await extract(body, [meet, favor]);
  assert.throws(() => accept(first, [1]), /未在场|未建档/);
  assert.equal(read().revision, 0);
  accept(first, [1, 0]);
  assert.equal(+read().tables.stats.find((x) => x.角色姓名 === '赵七').好感度, 4);
  assert.equal(read().tables.skills.filter((s) => s.角色姓名 === '赵七').length, 6);
  await assert.rejects(extract(body, [favor, favor]), /重复/);
  const r = await game.action(id, { base: 1, key: 'roll', type: 'check', command: '检定 赵七 勇武' });
  assert.match(r.result.message, /行动(成功|失败)/);
});
test('场外仅准变更非直辖地，拒绝的推演不作为下一次的史实', async (t) => {
  const { n, id, read, accept, begin, generate } = fixture(t);
  const change = (s) => ({
    type: 'transfer',
    code: s.据点编号,
    from: s.直属领主,
    to: '新主〔北海〕',
    evidence: '旧王交印',
  });
  const run = (p) =>
    generate(
      begin('推演政局', 'world'),
      'world',
      JSON.stringify({ summary: '旧王已经退位', proposals: [p] })
    );
  const sites = read().tables.strongholds;
  await assert.rejects(run(change(sites.find((s) => s.据点名称 === '瓜州'))), /直辖/);
  await assert.rejects(run({ ...change(sites[0]), from: '错误' }), /不符/);
  const p = change(sites[0]);
  accept(await run(p), []);
  assert.doesNotMatch(JSON.stringify(n.context(id, begin('推演政局', 'world').id)), /旧王已经退位/);
  assert.equal(read().tables.strongholds[0].直属领主, p.from);
  accept(await run(p));
  assert.equal(read().tables.strongholds[0].直属领主, p.to);
});
test('任务从已知到完成，分支与会师前置在提取时核验，嵌套世界书不提前出现', async (t) => {
  const { n, id, read, begin, extract, accept } = fixture(t);
  const arc = () => n.context(id, begin('hm-arc').id).lore.find((e) => e.title.includes('联动任务'));
  const quest = (id, stage, branch = '未定') => ({
    type: 'quest',
    id,
    stage,
    phase: ['已知', '进行中', '进行中', '进行中', '完成'][stage],
    branch,
    next: '等候回信',
    evidence: '使者回来复命',
  });
  const submit = (...events) => extract('使者回来复命。', events);
  assert.equal(arc(), undefined);
  await assert.rejects(submit(quest('hm-arc', 0)), /前置/);
  await assert.rejects(submit(quest('hm-gaza', 1)), /跳阶段/);
  await assert.rejects(submit(quest('hm-gaza', 0, '封井')), /分支/);
  await assert.rejects(submit(quest('hm-gaza', 0), quest('hm-gaza', 1)), /重复/);
  for (const [code, branch] of [
    ['hm-gaza', '封井'],
    ['hm-persia', '折粮'],
  ]) {
    assert.equal(arc(), undefined);
    for (let i = 0; i <= 4; i++) accept(await submit(quest(code, i, i >= 3 ? branch : '未定')));
  }
  assert.match(arc().body, /【接触】/);
  assert.doesNotMatch(arc().body, /【余波】|<if|<\/if>/);
  accept(await submit(quest('hm-arc', 0)));
  assert.equal(read().tables.quests.length, 3);
  assert.equal(arc().body, '【新月之弧的会师｜hm-arc】\n\n【接触】使者尚在等答复，不替旅人领国书。');
});
test('取消凭据门控：自有港区可直接宫廷改造，当地可直接特募，不再接受 permit 提案', async (t) => {
  const lord = fixture(t, {});
  await assert.rejects(
    lord.extract('有司核准并交付文书。', [{ type: 'permit', name: '准募·御林军', evidence: '有司核准并交付文书' }]),
    /不允许的事件类型/
  );
  await lord.game.action(lord.id, { type: 'court', confirmed: true, foreman: '张三', materials: '木石', days: 1, key: 'c0', base: 0 });
  const money = lord.read().tables.stats[0].金钱;
  const courtDone = await lord.game.action(lord.id, { type: 'advance', days: 1, key: 'c1', base: 1 });
  assert.equal(courtDone.result.completedProjects?.[0]?.kind, 'court');
  assert.equal(lord.read().tables.camp[0].主工程, '无');
  assert.match(lord.read().tables.camp[0].主位内装, /花洒淋浴/);
  assert.equal(lord.read().tables.stats[0].金钱, money);
  await lord.game.action(lord.id, { type: 'strategy', order:'wait', key: 't1', base: 2 });
  await lord.game.action(lord.id, { type: 'strategy', order:'wait', key:'t2', base:3 });
  await lord.game.action(lord.id, { type: 'recruit', name: '铁鹞子', key: 'r0', base: 4 });
  assert.equal(lord.read().tables.regiments.find((r) => r.兵团名 === '铁鹞子').队数, 3);

  const adv = fixture(t, { role: 'adventurer', siteCode: 's_changan', wealthId: 'wealthy' });
  await adv.game.action(adv.id, { type: 'recruit', name: '御林军', key: 'r1', base: 0 });
  assert.equal(adv.read().tables.regiments.at(-1).兵团名, '御林军');
  await assert.rejects(adv.game.action(adv.id, { type: 'recruit', name: '鸦儿军', key: 'r2', base: 1 }), /仅限在灵武招募/);
});

test('选书先于导演和正文，跨词召回，提取断线只补提，不自动批准', async (t) => {
  const { n, id, begin, read } = fixture(t), d = begin('问问那位曾经做过侍女的东罗马皇亲');
  const calls = [];
  const model = async (stage, messages) => {
    calls.push(stage);
    const ctx = JSON.parse(messages[1].content).context;
    if (stage === 'lore') {
      assert.equal(ctx.candidates.find(e => e.id === 71).hit, false);
      assert(!ctx.lore && !messages[1].content.includes('【客观履历】'));
      return '{"ids":[71,66]}';
    }
    assert.deepEqual(ctx.lore.map(e=>e.title),['幻萌入侵｜867年1月1日','旧大陆｜舰娘、战术人形与泰拉人','人物｜安条克·声望','人物｜瓜州·张长春']);
    assert.match(ctx.lore[2].body, /【外貌】.*【服装】/s);
    assert.doesNotMatch(JSON.stringify(ctx.lore), /症候声部|<if cond/);
    if (stage === 'extract' && calls.length === 4) throw Error('暂时断线');
    return { plan: '只演绎相逢', write: '故人叩门。', extract: '{"summary":"叩门"}' }[stage];
  };
  await assert.rejects(n.run(id, d.id, { version: 0, lore:true, plan:true }, model), /断线/);
  const first = n.get(id,d.id);
  assert.deepEqual(first.loreTitles, ['人物｜安条克·声望','人物｜瓜州·张长春']);
  const done = await n.run(id,d.id,{version:first.version,lore:true,plan:true},model);
  assert.equal(done.facts.summary,'叩门');
  assert.equal(done.body,'故人叩门。');
  assert.deepEqual(calls,['lore','plan','write','extract','extract']);
  assert.equal(read().revision,0);
});
test('选书拒绝非目录、未触发任务、重复编号和格式错误；空选保留常驻',async t=>{
  const {n,id,begin}=fixture(t),d=begin();
  const select=raw=>n.stage(id,d.id,{version:0,stage:'lore'},async()=>raw);
  for(const raw of ['无','{"ids":[37]}','{"ids":[999]}','{"ids":[66,66]}','{"ids":[43]}','{"ids":[1]}'])
    await assert.rejects(select(raw),/选书/);
  assert.equal(n.get(id,d.id).version,0);
  await select('{"ids":[]}');
  assert.deepEqual(n.context(id,d.id).lore.map(e=>e.title),['幻萌入侵｜867年1月1日','旧大陆｜舰娘、战术人形与泰拉人']);
});
test('三池指名使用原型编号，按池扣款、建档和去重，重发同单不重扣', async t=>{
  const {candidates,options}=require('../actions.cjs');
  for(const pool of ['ship','griffin','arknights']) {
    const {game,id,read}=fixture(t);
    const before=read();
    let pick=candidates(before,pool)[0];
    let base=0;
    if (pool==='arknights') {
      await assert.rejects(game.action(id,{key:'locked-ark',type:'draw',pool,id:pick.id,base:0}),/明日方舟起源/);
      await game.action(id,{key:'origin-ark',type:'decision',id:'ark_origin',base:0});
      assert(read().tables.characters.some((c) => c.姓名 === '阿米娅'));
      await game.action(id,{key:'office-ark',type:'rhodes',roomId:'office',base:1});
      pick = candidates(read(), pool)[0];
      assert(pick && pick.id !== 'ark_Amiya');
      base=2;
    }
    const cmd={key:'pick-'+pool,type:'draw',pool,id:pick.id,base};
    const receipt=await game.action(id,cmd);
    assert.equal(receipt.result.picked.id,pick.id);
    assert.equal(receipt.result.cost,pool==='ship'?options(before).effects.holyBuildCost:100);
    assert.deepEqual(await game.action(id,cmd),receipt);
    assert.equal(read().revision,base+1);
    assert(!candidates(read(),pool).some(c=>c.id===pick.id));
    assert(read().tables.characters.some(c=>c.姓名===pick.name));
  }
});


test('双预设：推进标签只在批准后跨轮，正文宏与角色顺序不污染事实提取', async t => {
  const {parsePresets} = await import('../../standalone-frontend/public/js/preset-import.mjs');
  const {id,n,begin,accept}=fixture(t);
  const [plan]=parsePresets([{name:'推进',plotTasks:[{enabled:true,extractTags:'act,scene,recall',extractInjectTags:'file',
    promptGroup:[{role:'SYSTEM',content:'前次={{file}}；本次=$8；身份=<%- userName %>；$1'}]}],finalSystemDirective:'{{act}} / {{scene}} / {{recall}}'}]);
  const [write]=parsePresets({name:'正文',temperature:0.91,extensions:{tavern_helper:{scripts:[{content:'throw Error()'}]}},
    prompts:[{identifier:'style',content:'{{setvar::x::海}}{{setvar::x::{{getvar::x}}风}}{{getvar::x}}'},
      {identifier:'off',content:'不应出现'}, {identifier:'chatHistory',marker:true},{identifier:'agentResults',marker:true}],
    prompt_order:[{character_id:100001,order:['style','off','chatHistory','agentResults'].map(identifier=>({identifier,enabled:identifier!=='off'}))}]});
  write.contentOnly=true;
  const step=(d,preset,fn)=>n.stage(id,d.id,{version:d.version,stage:preset.kind,preset},fn);
  let d=begin('问候{{getvar::x}}');
  await assert.rejects(step(d,plan,async()=>'<act>不完整</act>'),/scene/);
  assert.equal(n.get(id,d.id).version,0);
  const answer='<act>出营</act><scene>营地</scene><recall>123</recall><file>已记住</file>';
  d=await step(d,plan,async()=>answer);
  assert.equal(d.plan,'出营 / 营地 / 123');
  const another=begin('并行');
  await step(another,plan,async(_,m)=>{assert(!JSON.stringify(m).includes('已记住'));return answer;});
  d=await step(d,write,async(_,m,signal,options)=>{
    assert.equal(options.temperature,0.91);
    assert(!JSON.stringify(m).includes('不应出现'));
    assert.deepEqual(m.slice(-4,-1).map(x=>x.content),['海风',d.input,d.plan]);
    assert.equal(m.at(-3).role,'user');
    return '<wave_plan>略</wave_plan><content>帐门开了。</content><summary>附文</summary>';
  });
  assert.equal(d.body,'帐门开了。');
  d=await n.run(id,d.id,{version:d.version},async(stage,m)=>{
    assert.equal(stage,'extract');assert(!JSON.stringify(m).includes('已记住'));return '{"summary":"开门"}';
  });
  accept(d,[]);
  await step(begin('下一轮'),plan,async(_,m)=>{assert(m[1].content.includes('前次=已记住'));return answer;});
});

test('审核易主才重接商路、纳入税账；普通领主恢复当地政体', async t => {
  const {read,begin,generate,accept,game,id}=fixture(t);
  const site = code => read().tables.strongholds.find(s=>s.据点编号===code);
  const offer = (code,to) => generate(begin('易主','world'),'world',JSON.stringify({summary:'交割',proposals:[{type:'transfer',code,from:site(code).直属领主,to,evidence:'交印'}]}));
  const before = read().tables;
  const draft = await offer('s_changan','张长春');
  assert(draft.facts.transfers[0].taxed && draft.facts.transfers[0].links.length);
  accept(draft,[]);
  assert.deepEqual(read().tables.strongholds,before.strongholds);
  assert.deepEqual(read().tables.domains,before.domains);
  accept(await offer('s_changan','张长春'));
  assert.equal(site('s_changan').地产改建,'港区');
  assert.equal(read().tables.domains.at(-1).据点编号,'s_changan');
  await game.action(id,{key:'go',base:read().revision,type:'travel',siteCode:'s_changan'});
  assert.equal(read().tables.camp[0].营地位置,'瓜州');
  await game.action(id,{key:'move',base:read().revision,type:'relocate'});
  assert.equal(read().tables.camp[0].营地位置,'长安');
  accept(await offer('s_luoyang','鞍山'));
  assert.equal(site('s_luoyang').地产改建,'港区');
  accept(await offer('s_luoyang','普通领主'));
  assert.equal(site('s_luoyang').地产改建,'无');
});

test('武藏开局为无地庄园贵族不占平安京；取得首城后保留庄园设施，旧分支仍可读取', async t => {
  const {read,begin,generate,accept,game,id}=fixture(t,{siteCode:'s_kyo'});
  const city = read().tables.strongholds.find(s=>s.据点编号==='s_kyo');
  assert.equal(city.实行政体,'律令制');
  const startRes = require('../actions.cjs').options(read()).residence;
  assert.equal(startRes.manor, true);
  assert.equal(startRes.landlessManor, true);
  await assert.rejects(
    game.action(id,{key:'bad-camp',type:'facility',base:0,facilityId:'supply',targetSlot:2,days:2,confirmed:true,materials:'布',foreman:'张三'}),
    /仅限行营/
  );
  await game.action(id,{key:'job',type:'facility',base:0,facilityId:'port_bathhouse',targetSlot:2,days:2,confirmed:true,materials:'木石',foreman:'张三'});
  const gear=read().tables.facilities;
  const draft=await generate(begin('易主','world'),'world',JSON.stringify({summary:'交割',proposals:[{type:'transfer',code:'s_kyo',from:city.直属领主,to:'武藏',evidence:'交印'}]}));
  accept(draft);
  assert.deepEqual(read().stowedCamp || [], []);
  assert.deepEqual(read().tables.facilities, gear);
  const afterRes = require('../actions.cjs').options(read()).residence;
  assert(afterRes.isPortSettlement);
  assert.equal(afterRes.landlessManor, false);
  assert.deepEqual(game.fork(id,1).tables.facilities,gear);
});

test('长卷回执只按所选输入递交，写成即可恢复，后续选书与正文不从日志补回', async t => {
  const { game, id, n, begin, generate, accept } = fixture(t);
  const { buildTurnInput, getPendingActionReceipts, markDraftReceipts } = await import('../../standalone-frontend/public/js/chronicle.mjs');
  const advance = base => game.action(id, { type: 'advance', key: 'date' + base, days: 1, base });
  await advance(0);
  const history = game.history(id), input = buildTurnInput([history[1]]);
  assert(n.context(id, begin().id).actions.includes(history[1].message));
  for (const receiptRevisions of [[0],[1,1],[2],null]) {
    assert.throws(() => n.begin(id, { base: 1, input, receiptRevisions }), /行动回执/);
  }
  let d = n.begin(id, { base: 1, input, receiptRevisions: [1] });
  assert.equal(n.list(id)[0].hasBody, false);
  assert(!n.context(id,d.id).actions.includes(history[1].message));
  d = await generate(d, 'write', '次日出发。');
  await assert.rejects(generate(d, 'extract', '无效结果'));
  const meta = n.list(id)[0];
  assert.equal(meta.hasBody, true);
  assert.equal(meta.kind, 'turn');
  assert.deepEqual(meta.receiptRevisions, [1]);
  assert(!('body' in meta));
  const submitted = new Set();
  markDraftReceipts(submitted, history, meta);
  await advance(1);
  const updated = game.history(id);
  assert.deepEqual(getPendingActionReceipts(updated, submitted), [updated[2]]);
  const none = n.begin(id, { base: 2, input: '不附入', receiptRevisions: [] });
  assert.deepEqual(n.context(id, none.id).actions, [history[0].message]);
  d = n.begin(id, { base: 2, input: buildTurnInput([updated[2]]), receiptRevisions: [2] });
  for (const [stage, result] of [['lore','{"ids":[]}'],['plan','启程'],['write','出发。'],['extract','{"summary":"启程"}']]) {
    d = await n.stage(id, d.id, { version: d.version, stage }, async (_, messages) => {
      const { context } = JSON.parse(messages[1].content);
      assert.deepEqual(context.actions, [history[0].message]);
      assert.equal(context.input, d.input);
      assert(!('receiptRevisions' in context));
      return result;
    });
  }
  accept(d, []);
  assert.equal(game.history(id).at(-1).input, d.input);
  assert.equal(getPendingActionReceipts(game.history(id)).length, 0);
});
test('旧草稿只略过独立版已删除的玩法编号，保留其余顺序，未知编号仍报错', t=>{
  const {recall}=require('../context.cjs');
  const {read}=fixture(t), tables=read().tables;
  const entries=recall(tables,'瓜州',[37,71,65,66,125]);
  assert.deepEqual(entries.map(e=>e.title),['幻萌入侵｜867年1月1日','旧大陆｜舰娘、战术人形与泰拉人','人物｜安条克·声望','人物｜瓜州·张长春']);
  assert.throws(()=>recall(tables,'瓜州',[999]),/不可用/);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Game, catalog } = require('../game.cjs');
function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-save-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
test('离线启动：独立资料包、保存和重新读取张长春/受召提督/无地冒险者', async (t) => {
  const dir = folder(t),
    game = new Game(dir);
  assert.equal(catalog.sites.length, 115);
  const {world}=require('../rules.cjs');
  assert.equal(catalog.bookCount, 100); // 99 篇独立世界书与一份表模板
  assert.equal(world.lore.length,99);
  assert.equal(world.lore.filter(e=>/^(人物任务|联动任务)｜/.test(e.comment)).length,6);
  assert.equal(world.lore.filter(e=>e.comment.startsWith('地理分卷｜')).length,25);
  assert.equal(world.lore.filter(e=>e.comment.startsWith('人物｜')).length,9);
  for(const entry of world.lore){
    assert.doesNotMatch(entry.comment,/^(玩法|行军|内政|营地|宫廷|庄园|商贸)｜/);
    assert.doesNotMatch(entry.content,/住所设施图鉴|寻访到场仅建配角档案|card_type:|world_name:/);
  }
  assert.deepEqual(catalog.pools, { ship: 679, griffin: 418, arknights: 437 });
  assert.equal(Object.keys(catalog.lords).length, 12);
  const lord = game.create({});
  const b = new Game(dir).read(lord.id).tables;
  assert.equal(Object.keys(b).length, 20);
  assert.equal(b.strongholds.length, 115);
  assert.equal(b.protagonist[0].姓名, '张长春');
  assert.deepEqual(b.characters.map((c) => c.姓名), ['张赤城', '曹海圻']);
  assert.equal(b.domains.length, 3);
  assert.equal(+b.stats[0].金钱, 150);
  assert.equal(
    b.regiments.reduce((n, r) => n + r.队数, 0),
    3
  );
  const a = game.create({ role: 'admiral', gender: '女', heroName: '沈砚' });
  assert.equal(a.tables.characters[0].姓名, '张长春');
  assert.equal(a.tables.protagonist[0].姓名, '沈砚');
  assert.deepEqual(a.tables.characters.map((c) => c.姓名), ['张长春', '张赤城', '曹海圻']);
  assert.equal(a.tables.skills.length, 30);
  assert.match(a.opening, /女提督/);
  const v = game.create({ role: 'adventurer', siteCode: 's_changan' });
  assert.match(v.tables.global[0].当前位置, /长安/);
  assert.equal(v.tables.domains.length, 0);
  assert.equal(game.list().length, 3);
});
test('单抽回执在重启、重复提交、分支后不重复扣款；跨月只入账一次', async (t) => {
  const dir = folder(t),
    g = new Game(dir),
    { id } = g.create();
  const draw = { key: 'draw1', base: 0, type: 'draw', pool: 'ship' };
  const first = await g.action(id, draw);
  assert.equal(first.revision, 1);
  assert.equal(first.result.cost, 98);
  assert.deepEqual(await new Game(dir).action(id, draw), first);
  assert.equal(+g.read(id).tables.stats[0].金钱, 52);
  assert.equal(g.read(id).tables.characters.length, 3);
  await assert.rejects(g.action(id, { ...draw, pool: 'griffin' }), /重复/);
  const feb = {key:'feb',base:1,type:'advance',days:31,autoTax:false};
  const month = await g.action(id,feb);
  assert.deepEqual(month.result.settlements,[{month:'0867-02',date:'0867-02-01',tax:55,directTax:39,vassalTax:16,overLimitLoss:0,maintenance:15,expedition:0,supplies:0,march:0,siege:0,expenses:15,net:40,balance:92}]);
  assert.deepEqual(await new Game(dir).action(id,feb),month);
  await assert.rejects(g.action(id, { key: 'tax2', base: 2, type: 'tax' }), /不支持的行动/);
  const settled = g.fork(id,2);
  assert.deepEqual(settled.lastSettlement,month.result.settlements[0]);
  assert.deepEqual(await g.action(settled.id,feb),month);
  const branch = g.fork(id, 1);
  assert.equal(+branch.tables.stats[0].金钱, 52);
  assert.deepEqual(await g.action(branch.id, draw), first);
  const moved = await g.action(id, { key: 'next', base: 2, type: 'advance', days: 1, autoTax: true });
  assert.match(g.read(id).tables.global[0].当前时间, /0867-02-02/);
  assert.deepEqual(moved.result.settlements,[]);
  assert.equal(+g.read(id).tables.stats[0].金钱,92);
  assert.equal(moved.revision, 3);
  assert.equal(g.read(branch.id).revision, 1);
});
test('导演、正文、手改、填表分步保存；只收录选中的正文；越权写入失败后可重试，不重抽', async (t) => {
  const dir = folder(t),
    g = new Game(dir),
    { id } = g.create();
  await g.action(id, { key: 'draw1', base: 0, type: 'draw', pool: 'ship', id: '萨拉托加' });
  const { Narrator } = require('../narrative.cjs');
  const n = new Narrator(g),
    d = n.begin(id, { base: 1, input: '帮长春查看两只木匣' });
  const ctx = n.context(id, d.id);
  assert.match(JSON.stringify(ctx), /萨拉托加/);
  assert.match(JSON.stringify(ctx), /瓜州驿卒/);
  assert.doesNotMatch(JSON.stringify(ctx), /【完成条件】|【余波】|<if cond|未知秘密/);
  const run = (draft, stage, output) =>
    n.stage(id, draft.id, { version: draft.version, stage }, async () => output);
  const plan = await run(d, 'plan', '只交代来意。');
  const raw = await run(plan, 'write', '驿卒递上木匣。');
  await assert.rejects(run(raw, 'polish', '不应调用'), /阶段无效/);
  const edited = n.edit(id, d.id, { version: raw.version, body: '驿卒将木匣捧到案前。' });
  assert.equal(edited.original, raw.body);
  await assert.rejects(run(edited, 'extract', '{"金钱":99999,"summary":"错误"}'), /字段/);
  assert.equal(new Narrator(new Game(dir)).get(id, d.id).body, edited.body);
  const changes = {
    summary: '驿卒带来木匣',
    memo: '查清木匣去向',
    characters: ['萨拉托加'],
    chronicle: '驿卒将木匣捧到案前。'.repeat(32),
  };
  const ready = await run(edited, 'extract', JSON.stringify(changes));
  assert.equal(g.read(id).tables.memo.length, 0);
  const post = { version: ready.version, approve: [] };
  const result = n.accept(id, d.id, post);
  assert.deepEqual(n.accept(id, d.id, post), result);
  assert.equal(g.history(id).at(-1).body, edited.body);
  const b = g.read(id).tables;
  assert.equal(b.memo.length, 1);
  assert.equal(b.summary[0].编码索引, 'AM0001');
  assert.equal(+b.stats[0].金钱, 52);
  assert.equal(b.characters.length, 3);
  assert.equal(g.read(id).revision, 2);
});
test('参战军团能中途读档、战斗委托胜利自动结清、剧情填表自动结清纯金币委托', async (t) => {
  const dir = folder(t),
    g = new Game(dir),
    lordSave = g.create(),
    { id } = g.create({ role: 'adventurer', siteCode: 's_jinchang', wealthId: 'wealthy' });
  await assert.rejects(
    g.action(lordSave.id, { key: 'lord-merc', base: 0, type: 'accept', jobId: 'merc_escort' }),
    /冒险者/
  );
  let base = 0;
  async function act(type, args = {}) {
    const response = await new Game(dir).action(id, { key: 'order' + base, base, type, ...args });
    base = response.revision;
    return response.result;
  }
  await act('recruit', { name: '轻步兵' });
  await act('recruit', { name: '披甲步兵' });
  await act('accept', { jobId: 'merc_escort' });
  await act('deploy', { rowId: 1 });
  await act('deploy', { rowId: 1 });
  await act('deploy', { rowId: 2 });
  await act('deploy', { rowId: 2 });
  await act('battle', { contract: 'WT0001' });
  await assert.rejects(act('advance',{days:1}), /战斗/);
  let round;
  do {
    round = await act('round', { stance: 'assault' });
  } while (round.status === 'fighting');
  assert.equal(round.status, 'win');
  assert.equal(g.read(id).tables.contracts[0].进度, '已结清');
  assert.equal(+g.read(id).tables.stats[0].金钱, 95);
  assert.match(round.finalBattle.settleNote, /已自动结清/);
  await assert.rejects(act('collect', { rowId: 1 }), /终态/);

  await act('accept', { jobId: 'merc_scout' });
  assert.equal(g.read(id).tables.contracts[1].委托号, 'WT0002');
  const { Narrator } = require('../narrative.cjs');
  const n = new Narrator(g);
  const d = n.begin(id, { base, input: '交回驿路勘察急信' });
  const draft = n.edit(id, d.id, { version: 0, body: '驿丞查验急信后当场签收结清。' });
  const reviewed = await n.stage(id, d.id, { version: draft.version, stage: 'extract' }, async () =>
    JSON.stringify({
      summary: '急信交割',
      proposals: [{ type: 'contract', code: 'WT0002', phase: '待结算', evidence: '驿丞查验急信后当场签收结清' }],
    })
  );
  assert.equal(reviewed.facts.proposals[0].phase, '待结算');
  const committed = n.accept(id, d.id, { version: reviewed.version, approve: [0] });
  base = committed.revision;
  assert.equal(g.read(id).tables.contracts[1].进度, '已结清');
  assert.equal(+g.read(id).tables.stats[0].金钱, 140);
  assert.equal(committed.result.events[0].settled, true);
  assert.equal(committed.result.events[0].gold, 45);
  await assert.rejects(act('collect', { rowId: 2 }), /终态/);
});
test('原版开局矩阵：12 位领主、各自男女提督、四种出身三档财富', (t) => {
  const g = new Game(folder(t));
  for (const [siteCode, lord] of Object.entries(catalog.lords)) {
    const lordSave = g.create({ siteCode });
    assert.equal(lordSave.tables.protagonist[0].姓名, lord.name);
    assert.equal(+lordSave.tables.stats[0].金钱, lord.gold);
    for (const gender of ['男', '女']) {
      const a = g.create({ siteCode, role: 'admiral', gender, heroName: '沈砚' });
      assert.equal(a.tables.characters[0].姓名, lord.name);
      assert.equal(a.tables.protagonist[0].性别, gender);
      assert.equal(a.tables.scene[0].次要地区, catalog.sites.find((s) => s.code === siteCode).name);
    }
  }
  for (const o of catalog.origins)
    for (const w of catalog.wealth) {
      const a = g.create({ siteCode: 's_changan', role: 'adventurer', originId: o.id, wealthId: w.id });
      assert.equal(a.tables.domains.length, 0);
      assert.equal(a.tables.scene[0].次要地区, '长安');
    }
});
test('并发同键复用、异键竞争、错误检定拒绝且不占用版本', async (t) => {
  const g = new Game(folder(t)),
    { id } = g.create();
  const act = { key: 'random', base: 0, type: 'draw', pool: 'griffin' };
  const [a, b] = await Promise.all([g.action(id, act), g.action(id, act)]);
  assert.deepEqual(a, b);
  assert.equal(+g.read(id).tables.stats[0].金钱, 50);
  const results = await Promise.allSettled(
    ['first', 'second'].map((key) =>
      g.action(id, { key, base: 1, type: 'govern', mode: 'appease', rowId: 1 })
    )
  );
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(results.find((x) => x.status === 'rejected').reason.status, 409);
  assert.equal(g.read(id).tables.domains[0].民众好感, 30);
  await assert.rejects(g.action(id, { base: 2, key: 'bad', type: 'check', command: '检定 军事' }), {
    status: 422,
  });
  assert.equal(g.read(id).revision, 2);
});
function orders(g, id) {
  let base = 0;
  return async (type, args = {}) => {
    const r = await g.action(id, { key: `cmd-${base}`, base, type, ...args });
    base = r.revision;
    return r.result;
  };
}
test('建设自动完工、治理、扩建、征募、寻访与地域驻地限制', async (t) => {
  const g = new Game(folder(t)),
    { id } = g.create(),
    act = orders(g, id);
  const job = { days: 1, materials: '木石', foreman: '张三', confirmed: true };
  const adv = g.create({ role: 'adventurer' });
  await assert.rejects(orders(g, adv.id)('court', job), /自有港区/);
  await act('facility', { ...job, facilityId: 'port_bathhouse' });
  const receipt = { accept: true, confirmed: true, slotNo: 1 };
  await assert.rejects(act('facility', receipt), /验收日/);
  const gold = g.read(id).tables.stats[0].金钱;
  const advRes = await act('advance', { days: 24 });
  assert.equal(g.read(id).tables.stats[0].金钱, gold);
  assert.equal(g.read(id).tables.facilities[0].设施状态, '可用');
  assert.equal(g.read(id).tables.domains[0].建筑日税加成, 3);
  assert.equal(advRes.completedProjects?.length, 1);
  assert.equal(advRes.completedProjects[0].id, 'port_bathhouse');
  const feb = await act('advance',{days:7});
  assert.equal(feb.income,require('../actions.cjs').options(g.read(id)).finance.tax);
  assert.equal(feb.settlements[0].directTax,42); // 自动完工的庄园建筑使二月直辖月税从 39 增到 42
  for(let i=0;i<24;i++) await act('strategy',{order:'wait'});
  await act('upgrade', { rowId: 1 });
  assert.equal(g.read(id).tables.domains[0].领地规模, 4);
  await act('recruit', { name: '轻步兵' });
  assert.equal(g.read(id).tables.regiments.at(-1).兵团名, '轻步兵');
  await assert.rejects(act('recruit', { name: '御林军' }), /仅限在长安招募/);
  await assert.rejects(act('draw', { pool: 'arknights', id: 'ark_Amiya' }), /明日方舟起源/);
  await act('decision', { id: 'ark_origin' });
  assert(g.read(id).tables.characters.some((c) => c.姓名 === '阿米娅'));
  const nextArk = require('../actions.cjs').candidates(g.read(id), 'arknights')[0];
  assert(nextArk && nextArk.id !== 'ark_Amiya');
  await assert.rejects(act('draw', { pool: 'arknights', id: nextArk.id }), /准时下班/);
  await act('rhodes', { roomId: 'office' });
  await assert.rejects(act('draw', { pool: 'arknights', id: 'ark_Amiya' }), /已/);
  await act('draw', { pool: 'arknights', id: nextArk.id });
  assert.equal(g.read(id).tables.characters.at(-1).姓名, nextArk.name);
  assert.match(
    (await act('check', { command: '对抗 <user> 管理 vs 阿米娅 管理' })).message,
    /交锋(成功|失败)/
  );
});
test('演武不改军籍，林地与城防使用真实地形，委托撤退不完成', async (t) => {
  const g = new Game(folder(t)),
    { id, tables } = g.create(),
    act = orders(g, id);
  await act('battle', { tier: 'boss', terrain: '林地', enemyName: '演练军', practice: true });
  while (g.read(id).battle) await act('round', { stance: 'hold' });
  assert.deepEqual(g.read(id).tables, tables);
  const adv = g.create({ role: 'adventurer', siteCode: 's_jinchang', wealthId: 'wealthy' });
  const advAct = orders(g, adv.id);
  await advAct('recruit', { name: '轻步兵' });
  await advAct('accept', { jobId: 'merc_garrison' });
  await advAct('deploy', { rowId: 1 });
  await advAct('deploy', { rowId: 1 });
  await advAct('battle', { contract: 'WT0001' });
  assert.equal(g.read(adv.id).battle.terrain, '城防');
  await advAct('round', { stance: 'retreat' });
  assert.equal(g.read(adv.id).tables.contracts[0].进度, '进行中');
});
test('从瓜州赴长安：时间、地图、场景和同行同步，驻营原址保留；原地分支不变', async (t) => {
  const g = new Game(folder(t)),
    { id } = g.create({ role: 'admiral' }),
    act = orders(g, id);
  const quote = require('../actions.cjs').travelQuote(g.read(id),'s_changan');
  assert.equal(quote.days,45);
  await act('travel', { siteCode: 's_changan', companions: ['张长春'] });
  const state = g.read(id),
    b = state.tables;
  assert.equal(state.siteCode, 's_changan');
  assert.equal(b.global[0].当前时间, '0867-02-15 08:00');
  assert.equal(b.global[0].当前时间,quote.modes[0].arrival);
  assert.equal(b.protagonist[0].所在地点, b.global[0].当前位置);
  assert.equal(b.characters[0].所在地点, b.global[0].当前位置);
  assert.equal(b.camp[0].营地位置, '瓜州');
  assert.equal(g.fork(id, 0).siteCode, 's_jinchang');
  const { Narrator } = require('../narrative.cjs'),
    n = new Narrator(g);
  const ctx = n.context(id, n.begin(id, { base: 1, input: '进城' }).id);
  assert.equal(ctx.scene.次要地区, '长安');
  assert.equal(ctx.site.据点名称, '长安');
  await act('battle', { practice: true, enemyName: '演练军' });
  assert.equal(g.read(id).battle.location, '长安');
  await act('round', { stance: 'retreat' });
  await act('travel', { siteCode: 's_jinchang' });
  assert.equal(g.read(id).tables.characters[0].在场状态, '离场');
});
test('离线备份保留草稿和回执，恢复为新编号且不覆盖旧文件', async (t) => {
  const dir = folder(t),
    g = new Game(dir),
    { id } = g.create();
  const { Narrator } = require('../narrative.cjs');
  const n = new Narrator(g);
  const order = { type: 'advance', days:31, base: 0, key: 'cash' };
  const receipt = await g.action(id, order),
    d = n.begin(id, { base: 1, input: '查账' });
  const file = path.join(dir, '备份.hmi');
  g.backup(id, file);
  assert.throws(() => g.backup(id, file), /已存在/);
  await g.action(id, { key: 'time', type: 'advance', days: 1, base: 1 });
  const copy = g.restore(file);
  assert.notEqual(copy.id, id);
  assert.equal(copy.revision, 1);
  assert.equal(g.read(id).revision, 2);
  assert.deepEqual(n.get(copy.id, d.id), d);
  assert.deepEqual(await g.action(copy.id, order), receipt);
  assert.equal(g.list().length, 2);
});
test('数据库最终写入失败时账目、回执和草稿提交标志同时回滚', async (t) => {
  const dir = folder(t),
    g = new Game(dir),
    { id, tables } = g.create();
  const { Narrator } = require('../narrative.cjs');
  const n = new Narrator(g);
  const d = n.edit(id, n.begin(id, { base: 0 }).id, { version: 0, body: '约定明日相见。' });
  const ready = await n.stage(
    id,
    d.id,
    { version: d.version, stage: 'extract' },
    async () => '{"summary":"相约","memo":"明日相见"}'
  );
  g.withSave(id, (db) =>
    db.exec(
      `CREATE TRIGGER reject_log BEFORE INSERT ON log BEGIN SELECT RAISE(ABORT,'journal blocked'); END;`
    )
  );
  assert.throws(() => n.accept(id, d.id, { version: ready.version }), /journal blocked/);
  assert.equal(n.get(id, d.id).committed, null);
  assert.deepEqual(g.read(id).tables, tables);
  assert.equal(g.history(id).length, 1);
  g.withSave(id, (db) => db.exec('DROP TRIGGER reject_log'));
  n.accept(id, d.id, { version: ready.version });
  assert.equal(g.read(id).tables.memo.length, 1);
});
test('实战全灭删除零队，未出战军团保持行号，分支能恢复阵前', async (t) => {
  const g = new Game(folder(t)),
    { id } = g.create(),
    act = orders(g, id);
  await act('deploy', { rowId: 1 });
  await act('deploy', { rowId: 1 });
  await act('battle', { tier: 'boss', terrain: '平原', enemyName: '敌主力' });
  while (g.read(id).battle) await act('round', { stance: 'assault' });
  const b = g.read(id).tables;
  assert.deepEqual(
    b.regiments.map((r) => r.row_id),
    [2]
  );
  const before = g.fork(id,3);
  assert.equal(before.battle.playerUnits[0].squads,2);
  const {options} = require('../actions.cjs');
  assert.equal(options(before).finance.maintenance,15);
  assert.equal(options(g.read(id)).finance.maintenance,5);
  assert.equal((await act('advance',{days:31})).expenses,5);
  await act('deploy', { rowId: 2 });
  assert.equal(g.read(id).tables.regiments[0].状态, '在途');
});
test('拒绝伪确认、数组冒充招募池和占用草稿回执编号', async (t) => {
  const g = new Game(folder(t)),
    { id } = g.create();
  for (const a of [
    { type: 'facility', confirmed: 'false' },
    { type: 'draw', pool: ['ship'] },
    { type: 'advance', days:1, key: 'draft:1' },
  ]) {
    await assert.rejects(g.action(id, { key: 'bad', base: 0, ...a }), { status: 422 });
  }
  assert.equal(g.read(id).revision, 0);
});

test('同制商路、幂等改制、月结与分支相互独立', async t => {
  const g = new Game(folder(t)), {id} = g.create();
  const view = () => require('../actions.cjs').options(g.read(id));
  const before = view();
  assert(before.domains[0].settlement.links.includes('常乐'));
  assert.deepEqual(before.domains[2].settlement.links, []);
  assert.equal(before.finance.directTax,38); assert.equal(before.finance.vassalTax,16); assert.equal(before.finance.tax,54);
  const month = await g.action(id,{key:'feb',type:'advance',days:31,base:0});
  assert.equal(month.result.income,55);
  const reform = {type:'reform',rowId:1,system:'共和制',key:'change',base:1};
  const receipt = await g.action(id,reform);
  assert.deepEqual(await g.action(id,reform),receipt);
  const after = view();
  assert.equal(after.domains[0].settlement.system,'共和制');
  assert(after.domains[0].settlement.links.length);
  assert(!after.domains[1].settlement.links.includes('瓜州'));
  assert.deepEqual(g.read(id).lastSettlement,month.result.settlements[0]);
  assert.equal(+g.read(id).tables.stats[0].金钱,190);
  await assert.rejects(g.action(id,{...reform,key:'repeat',base:2}),/已实行/);
  await assert.rejects(g.action(id,{...reform,key:'other',base:2,rowId:3}),/城市和城镇/);
  await assert.rejects(g.action(id,{type:'tax',base:2,key:'again'}),/不支持的行动/);
  assert.deepEqual(require('../actions.cjs').options(g.fork(id,1)).trade,before.trade);
  await g.action(id,{...reform,system:'港区制',base:2,key:'restore'});
  assert.deepEqual(view().trade,before.trade);
  const a = g.create({role:'admiral'});
  const home = require('../actions.cjs').options(a).residence;
  assert(home.isPortSettlement && !home.port);
  await assert.rejects(g.action(a.id,{...reform,base:0}),/协理者/);
});
test('庄园与行营的目录、外位和迁移', async t => {
  const g = new Game(folder(t));
  const {options} = require('../actions.cjs');
  const manor = g.create(), camp = g.create({role:'adventurer',siteCode:'s_changan'});
  const kyoResidence = options(g.create({siteCode:'s_kyo'})).residence;
  assert.equal(kyoResidence.manor, true);
  assert.equal(kyoResidence.landlessManor, true);
  const job = {days:5,materials:'木石',foreman:'张三',confirmed:true,targetSlot:2};
  for(const s of [manor,camp]) {
    const lord = s === manor, act = orders(g,s.id);
    const ids = options(s).residence.facilities.map(f=>f.id);
    assert.deepEqual(ids,catalog.facilities.filter(f=>f.camp!==lord).map(f=>f.id));
    assert.equal(ids.length,lord?16:9);
    await assert.rejects(act('facility',{...job,facilityId:lord?'supply':'hm_school'}),/仅限/);
    await act('facility',{...job,facilityId:lord?'port_bathhouse':'supply'});
    assert.equal(g.read(s.id).tables.facilities[0].外位,2);
    await act('travel',{siteCode:lord?'s_changle':'s_jinchang'});
    assert.equal(g.read(s.id).tables.camp[0].营地位置,'瓜州');
    if (lord) {
      assert.equal(g.read(s.id).tables.facilities[0].设施状态,'在建');
      await assert.rejects(act('relocate'),/工程/);
      await act('advance',{days:3});
      assert.equal(g.read(s.id).tables.facilities[0].设施状态,'可用');
      await act('relocate');
    } else {
      assert.equal(g.read(s.id).tables.facilities[0].设施状态,'可用');
      await assert.rejects(act('relocate'),/已驻/);
    }
    const b = g.read(s.id).tables;
    assert.equal(b.camp[0].营地位置,lord?'常乐':'瓜州');
    if(lord) {
      assert.equal(b.domains[0].建筑日税加成,0);
      assert.equal(b.domains[1].建筑日税加成,options(g.read(s.id)).residence.facilityTax);
    }
  }
});

test('跨月自动完工先于月税结算、分支内装自动写入、非纯金币委托不误发钱且旧档逾期自动补验', async (t) => {
  const dir = folder(t);
  const g = new Game(dir);
  const { id } = g.create();
  const act = orders(g, id);
  const job = { days: 1, materials: '木石', foreman: '张三', confirmed: true };

  // 1) 跨月推进时外设在 2 月 1 日到期，须先自动完工再计入当月月税
  await act('advance', { days: 30 }); // -> 0867-01-31
  await act('facility', { ...job, facilityId: 'port_bathhouse' }); // 验收日 0867-02-01
  const cross = await act('advance', { days: 1 }); // -> 0867-02-01
  assert.equal(cross.completedProjects?.length, 1);
  assert.equal(g.read(id).tables.facilities[0].设施状态, '可用');
  assert.equal(cross.settlements[0].directTax, 42);

  // 2) 分支外设（仓库 Lv.1 -> Lv.2 -> Lv.3 选大仓库）到期自动完工并写入分支内装
  for (let i = 0; i < 6; i++) await act('advance', { days: 31 });
  await act('facility', { ...job, facilityId: 'hm_storage', targetSlot: 2 });
  await act('advance', { days: 1 });
  await act('facility', { ...job, slotNo: 2 });
  await act('advance', { days: 1 });
  await act('facility', { ...job, slotNo: 2, branch: '大仓库' });
  await act('advance', { days: 1 });
  const storage = g.read(id).tables.facilities.find((f) => f.外位 === 2);
  assert.equal(storage.等级, 3);
  assert.equal(storage.设施状态, '可用');
  assert.match(storage.内装, /大仓库/);

  // 3) 混合/非纯金币委托经填表推至待结算时不误发钱，保留待结算状态
  const { Narrator } = require('../narrative.cjs');
  const n = new Narrator(g);
  const curRev = g.read(id).revision;
  g.withSave(id, (db) => {
    db.prepare(
      'INSERT INTO wei_tuo_biao (row_id, deal_code, deal_name, patron, origin, terms, deadline, payment, phase, progress_note, paid_note) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
    ).run(1, 'WT0009', '混合赏赐差事', '河西都护', '瓜州', '护送商队', '近期', '50 金及战马一匹', '进行中', '已接单', '未收款');
  });
  const beforeMixedMoney = +g.read(id).tables.stats[0].金钱;
  const d = n.begin(id, { base: curRev, input: '交付商队回执' });
  const draft = n.edit(id, d.id, { version: 0, body: '都护府验讫商队文书，待按条款核结报酬。' });
  const reviewed = await n.stage(id, d.id, { version: draft.version, stage: 'extract' }, async () =>
    JSON.stringify({
      summary: '核验混合委托',
      proposals: [{ type: 'contract', code: 'WT0009', phase: '待结算', evidence: '都护府验讫商队文书' }],
    })
  );
  const accepted = n.accept(id, d.id, { version: reviewed.version, approve: [0] });
  assert.equal(g.read(id).tables.contracts.find((c) => c.委托号 === 'WT0009').进度, '待结算');
  assert.equal(+g.read(id).tables.stats[0].金钱, beforeMixedMoney);
  assert.equal(accepted.result.events[0].settled, undefined);

  // 4) 旧档遗留的逾期在建设施与逾期宫廷改造在下次推进日期时自动补验
  const curDate = g.read(id).tables.global[0].当前时间.slice(0, 10);
  g.withSave(id, (db) => {
    db.prepare(
      'INSERT INTO ying_di_she_shi_biao (row_id, outer_no, building, grade, status, location, manager, upgrades, progress) VALUES (?,?,?,?,?,?,?,?,?)'
    ).run(3, 3, '假日俱乐部食堂', 1, '在建', '随营', '', '无', '目标Lv.1｜验收日0867-01-02｜新建｜旧档遗留');
    db.prepare('UPDATE ying_di_biao SET main_work=? WHERE row_id=1').run(
      '宫廷改造·s_jinchang｜阶段1｜验收日0867-01-03｜旧档遗留'
    );
  });
  const catchup = await g.action(id, { type: 'advance', days: 1, key: 'legacy-catchup', base: accepted.revision });
  assert.equal(catchup.result.completedProjects?.length, 2);
  assert.equal(g.read(id).tables.facilities.find((f) => f.外位 === 3).设施状态, '可用');
  assert.equal(g.read(id).tables.camp[0].主工程, '无');
  assert.match(g.read(id).tables.camp[0].主位内装, /花洒淋浴/);
  assert.ok(curDate);
});

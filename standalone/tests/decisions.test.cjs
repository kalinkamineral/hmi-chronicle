const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Game } = require('../game.cjs');
const { options } = require('../actions.cjs');
const { persist } = require('../storage.cjs');
const decisions = require('../decisions.cjs');
const { Narrator } = require('../narrative.cjs');
const { MailService } = require('../mail.cjs');

const CK3_RESIDUAL_RE = /\[[^\]]+\|[^\]]+\]|\$[A-Za-z0-9_]+\$|#(?:high|low|weak|F|R|V|P|N|bold|italic|!)/;

function fixture(t, config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-decisions-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const g = new Game(dir);
  const created = g.create(config);
  const id = created.id;
  const read = () => g.read(id);
  const act = async (type, fields = {}) => {
    const base = read().revision;
    return (await g.action(id, { key: `dec-${base}-${type}`, base, type, ...fields })).result;
  };
  return { g, id, read, act };
}

test('明日方舟起源 2 连事件、零占位符、罗德岛独立栏位不占庄园外位、准时下班解锁并支持减费与月收', async (t) => {
  const { g, id, read, act } = fixture(t);
  const initOpt = options(read());
  assert.equal(initOpt.rhodes.active, false);
  assert.equal(initOpt.drawPools.arknights.unlocked, false);
  assert.equal(initOpt.finance.specialTax, undefined);
  assert.equal(read().tables.facilities.length, 0);

  // 未开启起源时禁止方舟抽卡
  await assert.rejects(act('draw', { pool: 'arknights', id: 'ark_Amiya' }), /明日方舟起源/);

  // 开启明日方舟起源
  const orig = await act('decision', { id: 'ark_origin' });
  assert.equal(orig.cost, 0);
  assert.equal(orig.amiyaJoined, true);
  assert.equal(orig.storyEvents.length, 2);
  assert.equal(orig.storyEvents[0].title, '黑暗时代');
  assert.equal(orig.storyEvents[1].title, '生于黑夜');
  for (const ev of orig.storyEvents) {
    assert.ok(ev.paragraphs.length >= 5);
    assert.doesNotMatch(ev.title + '\n' + ev.paragraphs.join('\n'), CK3_RESIDUAL_RE);
  }
  const amiya = read().tables.characters.find((c) => c.姓名 === '阿米娅');
  assert.ok(amiya, '明日方舟起源完成后阿米娅应加入主角团');
  assert.equal(amiya.在场状态, '在场');
  assert.match(amiya.过往经历, /【原型：ark_Amiya】/);
  // 不可重复开启
  await assert.rejects(act('decision', { id: 'ark_origin' }), /不可重复开启/);

  // 庄园外位保持 0，不占据原庄园/行营空间；尚未点出准时下班仍不能抽方舟
  assert.equal(read().tables.facilities.length, 0);
  const afterOrigOpt = options(read());
  assert.equal(afterOrigOpt.rhodes.active, true);
  assert.equal(afterOrigOpt.rhodes.baseLevel, 1);
  assert.equal(afterOrigOpt.rhodes.maxRoomLevel, 2);
  assert.equal(afterOrigOpt.drawPools.arknights.unlocked, false);
  await assert.rejects(act('draw', { pool: 'arknights', id: 'ark_Amiya' }), /准时下班/);

  // 点出人事办公室 Lv.1「准时下班」解锁方舟抽卡，且仍不占庄园外位
  const office1 = await act('rhodes', { roomId: 'office' });
  assert.equal(office1.level, 1);
  assert.equal(office1.levelName, '准时下班');
  assert.equal(office1.unlockedArknights, true);
  assert.equal(read().tables.facilities.length, 0);
  assert.equal(options(read()).drawPools.arknights.unlocked, true);
  assert.equal(options(read()).drawPools.arknights.cost, 100);

  // 给主角加足金币测试升级上限约束、折扣与月收
  const state = read();
  state.tables.stats[0].金钱 = 2000;
  g.withSave(id, (db) => {
    persist(db, state.tables);
  });
  // office 升 Lv.2（减费 5 金）
  const office2 = await act('rhodes', { roomId: 'office' });
  assert.equal(office2.level, 2);
  assert.equal(options(read()).drawPools.arknights.cost, 95);
  // base Lv.1 时舱室上限为 Lv.2，尝试升 Lv.3 被拒绝
  await assert.rejects(act('rhodes', { roomId: 'office' }), /罗德岛陆行舰升至 Lv\.2/);
  // 升级主舰到 Lv.2 后，可继续升 office 到 Lv.3，且罗德岛收益计入 specialTax
  await act('rhodes', { roomId: 'base' });
  await act('rhodes', { roomId: 'office' });
  assert.equal(options(read()).drawPools.arknights.cost, 90);
  // 阿米娅已在起源事件加入主角团，不能再次重复抽出
  await assert.rejects(act('draw', { pool: 'arknights', id: 'ark_Amiya' }), /已建档/);
  const drawRes = await act('draw', { pool: 'arknights', id: 'ark_Kaltsit' });
  assert.equal(drawRes.picked.name, '凯尔希');
  assert.equal(drawRes.cost, 90);

  // 建贸易站增加罗德岛月收，并校验 finance.specialTax
  await act('rhodes', { roomId: 'trading_post' });
  const finOpt = options(read());
  assert.ok(finOpt.rhodes.totalIncome > 0);
  assert.equal(finOpt.finance.specialTax, finOpt.rhodes.totalIncome);
  assert.equal(read().tables.facilities.length, 0);
});

test('建立强大的海军与潜在圣地/四叶草圣地决议：条件校验、扣费、月收与事件弹窗', async (t) => {
  const { g, id, read, act } = fixture(t);
  // 张长春开局实控港区制领地，并默认有归义军自治领含敦煌（s_dunhuang_2）
  const opt0 = options(read());
  const navyDec = opt0.decisions.find((d) => d.id === 'hm_activate_holysite_decision');
  const shazhouDec = opt0.decisions.find((d) => d.id === 'restore_shazhou_decision');
  const changanDec = opt0.decisions.find((d) => d.id === 'restore_jingzhao_decision');
  assert.equal(navyDec.canExecute, true);
  assert.equal(shazhouDec.owned, true);
  assert.equal(changanDec.owned, false);

  // 未控长安时不得建立长安圣地
  await assert.rejects(act('decision', { id: 'restore_jingzhao_decision' }), /长安/);

  // 执行「建立强大的海军」
  const beforeControl = read().tables.domains[0].控制力;
  const navyRes = await act('decision', { id: 'hm_activate_holysite_decision' });
  assert.equal(navyRes.cost, 120);
  assert.equal(navyRes.storyEvents.length, 1);
  assert.equal(navyRes.storyEvents[0].title, '建立强大的海军');
  assert.equal(read().tables.domains[0].控制力, Math.min(100, beforeControl + 5));
  assert.equal(options(read()).finance.specialTax, 6);

  // 补足金币后执行封臣实控的敦煌圣地决议
  const state = read();
  state.tables.stats[0].金钱 = 500;
  g.withSave(id, (db) => {
    persist(db, state.tables);
  });
  const shazhouRes = await act('decision', { id: 'restore_shazhou_decision' });
  assert.equal(shazhouRes.cost, 100);
  assert.equal(shazhouRes.siteCode, 's_dunhuang_2');
  assert.equal(shazhouRes.storyEvents.length, 1);
  assert.equal(options(read()).finance.specialTax, 10); // 6 + 4

  // 冒险者未立国时不能建立强大的海军
  const adv = fixture(t, { role: 'adventurer', siteCode: 's_changan', wealthId: 'wealthy' });
  await assert.rejects(adv.act('decision', { id: 'hm_activate_holysite_decision' }), /立国/);
});

test('好感 100 舰娘教堂誓约：门控、写表落档、专属台词与 CG、禁止重复誓约', async (t) => {
  const { g, id, read, act } = fixture(t);
  // 开局张赤城好感未满 100，应被拒绝
  const initCands = options(read()).oathCandidates;
  const akagi0 = initCands.find((c) => c.name === '张赤城');
  assert.ok(akagi0 && !akagi0.canOath && !akagi0.oathed);
  await assert.rejects(act('oath', { name: '张赤城' }), /好感度需达到 100/);

  // 提升好感至 100 后执行誓约
  const state = read();
  const akagiStat = state.tables.stats.find((s) => s.角色姓名 === '张赤城');
  akagiStat.好感度 = 100;
  g.withSave(id, (db) => {
    persist(db, state.tables);
  });
  assert.equal(options(read()).oathCandidates.find((c) => c.name === '张赤城').canOath, true);

  const oathRes = await act('oath', { name: '张赤城' });
  assert.equal(oathRes.name, '张赤城');
  assert.equal(oathRes.wsgId, 'wsg_Akagi');
  assert.equal(oathRes.storyEvents.length, 1);
  assert.match(oathRes.storyEvents[0].title, /张赤城/);
  assert.ok(oathRes.storyEvents[0].quote.length > 5);
  assert.match(oathRes.storyEvents[0].cg.path, /wsg_akagi/i);
  assert.doesNotMatch(oathRes.storyEvents[0].quote, CK3_RESIDUAL_RE);

  const saved = read();
  const akagiChar = saved.tables.characters.find((c) => c.姓名 === '张赤城');
  assert.match(akagiChar.人际关系, /婚舰/);
  assert.match(akagiChar.过往经历, /缔结誓约/);
  assert.ok(saved.tables.network.some((n) => n.名称 === '誓约·张赤城' && n.存在状态 === '已缔结'));
  assert.ok(saved.oaths['张赤城']);

  // 禁止重复誓约
  await assert.rejects(act('oath', { name: '张赤城' }), /已与张赤城缔结过誓约/);
});

test('攻占长安等已映射城池触发攻城事件弹窗，含去重与零 CK3 占位符残留', async (t) => {
  // 1) 直接验证 triggerConquestEvent 对 53 座城池模板清洗与去重
  const { read } = fixture(t);
  const s = read();
  const meta = { triggeredConquests: {} };
  const ev = decisions.triggerConquestEvent(s.tables, meta, 's_changan', '0867-05-01');
  assert.ok(ev);
  assert.equal(ev.siteCode, 's_changan');
  assert.match(ev.title, /张长春.*京兆/);
  assert.doesNotMatch(ev.title + '\n' + ev.paragraphs.join('\n') + '\n' + ev.confirmLabel, CK3_RESIDUAL_RE);
  assert.equal(decisions.triggerConquestEvent(s.tables, meta, 's_changan', '0867-06-01'), null);

  // 2) 真实战役围城攻克长安，验证 automate/siege 回执透传 conquestEvent
  const adv = fixture(t, { role: 'adventurer', siteCode: 's_changan', wealthId: 'wealthy' });
  const st = adv.read();
  st.tables.stats[0].金钱 = 10000;
  adv.g.withSave(adv.id, (db) => {
    persist(db, st.tables);
  });
  for (let i = 0; i < 10; i++) await adv.act('recruit', { name: '御林军' });
  for (let i = 0; i < 4; i++) await adv.act('recruit', { name: '火枪兵' });
  for (let i = 0; i < 2; i++) await adv.act('recruit', { name: '野驴炮' });
  await adv.act('diplomacy', { mode: 'declare', siteCode: 's_changan' });
  await adv.act('strategy', { order: 'muster', musterAll: true });
  // 先打赢野战（若有）再自动围城至攻克
  const afterMuster = adv.read();
  const plan = options(afterMuster).strategy;
  if (plan.fronts?.activeWars?.some((w) => w.code === 's_changan' && w.field > 0)) {
    await adv.act('strategy', { order: 'field' });
    while (adv.read().battle) {
      await adv.act('round', { stance: 'assault' });
    }
  }
  let conquestEvent = null;
  if (adv.read().campaign) {
    const siegeRes = await adv.act('strategy', { order: 'siege_all' });
    conquestEvent = siegeRes.conquestEvent || null;
  }
  assert.ok(conquestEvent, '攻克长安后应自动返回 conquestEvent');
  assert.equal(conquestEvent.siteCode, 's_changan');
  assert.equal(conquestEvent.kind, 'conquest');
  assert.match(conquestEvent.title, /占领京兆/);
  assert.ok(adv.read().triggeredConquests?.s_changan);
});

test('旧存档缺省新字段（decisions/rhodes/oaths/holySites/triggeredConquests）向后兼容', (t) => {
  const { read } = fixture(t);
  const legacy = read();
  delete legacy.decisions;
  delete legacy.rhodes;
  delete legacy.oaths;
  delete legacy.holySites;
  delete legacy.triggeredConquests;
  const opt = options(legacy);
  assert.equal(opt.rhodes.active, false);
  assert.equal(opt.drawPools.arknights.unlocked, false);
  assert.ok(opt.decisions.length >= 24);
  assert.ok(Array.isArray(opt.oathCandidates));
});

test('防出戏上下文隔离与事件全文注入：无弹窗系统开关静默，弹窗事件与任务树全文进入 context.actions', async (t) => {
  const { g, id, read, act } = fixture(t);
  const state = read();
  state.tables.stats[0].金钱 = 600;
  g.withSave(id, (db) => persist(db, state.tables));

  await act('decision', { id: 'ark_origin' });
  await act('rhodes', { roomId: 'office' });
  await act('deepsea', { mode: 'toggle' });
  await act('decision', { id: 'hm_activate_holysite_decision' });
  await act('decision', { id: 'restore_shazhou_decision' });
  const treeRes = await act('story_event', {
    treeId: 'changchun',
    treeTitle: '河西孤军任务树',
    nodeId: 's_jinchang',
    nodeTitle: '瓜州誓师',
    event: {
      title: '瓜州誓师',
      kicker: '河西孤军',
      quote: '孤悬塞外，犹存汉旌。',
      paragraphs: ['城头风沙未歇，诸营将校已齐聚瓜州节堂。'],
    },
  });
  assert.equal(treeRes.storyEvents.length, 1);
  await assert.rejects(
    act('story_event', {
      treeId: 'changchun',
      nodeId: 's_jinchang',
      event: { title: '瓜州誓师', paragraphs: ['重复确认'] },
    }),
    /已确认完成/
  );
  await act('draw', { pool: 'ship', id: 'wsg_Hood' });

  const narrator = new Narrator(g);
  const draft = narrator.begin(id, { base: read().revision, input: '查看近来政事' });
  const ctx = narrator.context(id, draft.id);
  const joinedActions = ctx.actions.join('\n');
  assert.doesNotMatch(joinedActions, /准时下班|关闭深海入侵|指名抽卡|支付\s*\d+\s*金|月收/);
  assert.match(joinedActions, /阿米娅已加入同行.*事件全文：.*《黑暗时代》.*《生于黑夜》/);
  assert.match(joinedActions, /整饬船政、筹建水师基干/);
  assert.match(joinedActions, /《建立强大的海军》/);
  assert.match(joinedActions, /已在敦煌拨款修缮礼仪据点与地方设施/);
  assert.match(joinedActions, /《开凿新的索米尼亚石窟》/);
  assert.match(joinedActions, /瓜州誓师.*事件全文：.*孤悬塞外，犹存汉旌.*城头风沙未歇/);
  assert.match(joinedActions, /新近延揽胡德抵达瓜州.*入幕效力/);

  // 书信上下文 recentEvents 同样脱敏
  const mail = new MailService(g);
  const box = mail.list(id);
  const hood = box.contacts.find((c) => c.name === '胡德');
  assert.ok(hood);
  const mailCtx = mail._buildPromptContext(id, read(), hood, []);
  const joinedEvents = mailCtx.recentEvents.join('\n');
  assert.doesNotMatch(joinedEvents, /指名抽卡|支付\s*\d+\s*金/);
  assert.match(joinedEvents, /新近延揽胡德抵达瓜州.*入幕效力/);
});

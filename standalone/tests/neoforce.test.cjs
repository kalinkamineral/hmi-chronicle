const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Game } = require('../game.cjs');
const { options, travelQuote } = require('../actions.cjs');
const { persist } = require('../storage.cjs');
const { put } = require('../rules.cjs');
const neoforce = require('../neoforce.cjs');
const { context } = require('../context.cjs');

const CK3_RESIDUAL_RE = /\[[^\]]+\|[^\]]+\]|\$[A-Za-z0-9_]+\$|#(?:high|low|weak|F|R|V|P|N|bold|italic|!)/;

function fixture(t, config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-nf-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const g = new Game(dir);
  const { id } = g.create(config);
  const read = () => g.read(id);
  const act = async (type, fields = {}) => {
    const base = read().revision;
    return (await g.action(id, { key: `nf-${base}-${type}-${Math.random().toString(36).slice(2, 6)}`, base, type, ...fields })).result;
  };
  const mutate = (fn) => {
    const st = read();
    fn(st);
    g.withSave(id, (db) => {
      persist(db, st.tables);
      const row = db.prepare('SELECT revision, meta FROM log ORDER BY revision DESC LIMIT 1').get();
      const meta = JSON.parse(row.meta);
      if (st.neoforce !== undefined) meta.neoforce = st.neoforce;
      if (st.defensiveSieges !== undefined) meta.defensiveSieges = st.defensiveSieges;
      db.prepare('UPDATE log SET meta = ? WHERE revision = ?').run(JSON.stringify(meta), row.revision);
    });
  };
  const setGold = (gold) => {
    const st = read();
    st.tables.stats[0].金钱 = gold;
    g.withSave(id, (db) => persist(db, st.tables));
  };
  return { g, id, read, act, mutate, setGold };
}

test('NEOFORCE 默认开局与旧档零漂移，且上下文默认不注入', (t) => {
  const { g, id, read } = fixture(t);
  const st = read();
  assert.equal(st.neoforce, undefined);
  const mods = neoforce.neoforceModifiers(st, st.tables);
  assert.equal(mods.armyMult, 1);
  assert.equal(mods.siegeMult, 1);
  assert.equal(mods.upkeepMult, 1);
  assert.equal(mods.buildDiscountPct, 0);
  assert.equal(mods.defenseBonus, 0);
  assert.equal(mods.domainLimitDelta, 0);
  assert.equal(mods.directTaxPct, 0);
  assert.equal(mods.monthlyDividend, 0);
  assert.equal(mods.railDividend, 0);
  assert.equal(mods.railwayUnlocked, false);
  assert.deepEqual(mods.railwayEdges, []);
  assert.equal(mods.spandexUnlocked, false);
  assert.equal(neoforce.summaryForContext(st.tables, st), null);
  const opt = options(st);
  assert.equal(opt.neoforce.crystals, 0);
  assert.equal(opt.neoforce.stance.id, 'passive');
  assert.equal(opt.neoforce.policy.id, 'calm');
  assert.equal(opt.neoforce.railways.unlocked, false);
  assert.equal(opt.neoforce.railways.edges.length, 0);
  assert.equal(opt.domainLimit.nfBonus, 0);
  // 旧无用援助已移除
  const boonIds = opt.neoforce.boons.map((b) => b.id);
  assert.ok(!boonIds.includes('boon_angel_health'), '应已移除 boon_angel_health');
  assert.ok(!boonIds.includes('boon_sunguan'), '应已移除 boon_sunguan');
  assert.ok(boonIds.includes('boon_doctrine'), '应包含 boon_doctrine');
  assert.ok(boonIds.includes('boon_base_infra'), '应包含 boon_base_infra');
  // 旧档兼容：读取 context 时无 neoforce 字段
  const ctx = g.withSave(id, (db) => context(db, st, { kind: 'turn', input: '巡视城防' }));
  assert.equal(ctx.neoforce, undefined);
});

test('NEOFORCE 4 项业务往来：扣金、销物、军官加成、深海战报加成与冷却校验', async (t) => {
  const { g, id, read, act, mutate, setGold } = fixture(t);
  setGold(500);

  // 1. 金钱支持：-120 金 -> +25 结晶，冷却 180 日
  const g1 = await act('neoforce', { mode: 'gift', id: 'gift_cash' });
  assert.equal(g1.goldCost, 120);
  assert.equal(g1.crystalDelta, 25);
  assert.equal(g1.crystals, 25);
  assert.equal(Number(read().tables.stats[0].金钱), 380);
  await assert.rejects(act('neoforce', { mode: 'gift', id: 'gift_cash' }), /冷却中/);

  // 2. 贡献宝物：行囊添加一件普通宝物与一件任务关键物品，仅普通宝物可交割
  const stItem = read();
  put(stItem.tables, '物品表', 0, { 物品名称: '唐三彩骆驼', 数量: 1, 描述: '西域商队珍品', 状态: '完好' });
  put(stItem.tables, '物品表', 0, { 物品名称: '节度使虎符', 数量: 1, 描述: '归义军信物', 状态: '任务关键' });
  g.withSave(id, (db) => persist(db, stItem.tables));

  const optItem = options(read());
  const camel = optItem.neoforce.tradableItems.find((x) => x.name === '唐三彩骆驼');
  assert.ok(camel, '唐三彩骆驼应在可收购物品列表中');
  assert.ok(!optItem.neoforce.tradableItems.some((x) => x.name === '节度使虎符'), '任务关键物品不可收购');

  const g2 = await act('neoforce', { mode: 'gift', id: 'gift_artifact', itemRowId: camel.rowId });
  assert.equal(g2.crystalDelta, 35);
  assert.equal(g2.crystals, 60);
  assert.ok(!read().tables.items.some((x) => x.物品名称 === '唐三彩骆驼'));

  // 3. 派驻军官：军事 >= 14 且观测姿态为 active 时获得 20 + 5(stance) + 5(martial) = 30 结晶
  mutate((stOff) => {
    const heroName = stOff.tables.protagonist[0].姓名;
    const mSkill = stOff.tables.skills.find((s) => s.角色姓名 === heroName && s.技能 === '军事');
    mSkill.数值 = 15;
    stOff.neoforce.stance = 'active';
  });
  const g3 = await act('neoforce', { mode: 'gift', id: 'gift_officer' });
  assert.equal(g3.goldCost, 40);
  assert.equal(g3.crystalDelta, 30);
  assert.equal(g3.crystals, 90);

  // 4. 呈报深海战报：无情报时拒绝；触发一次深海袭扰且处于 counter_deepsea 时获得 30 + 5(active) + 10(counter) = 45 结晶
  await assert.rejects(act('neoforce', { mode: 'gift', id: 'gift_deepsea_intel' }), /深海/);
  await act('deepsea', { mode: 'trigger_raid', target: 'npc' });
  mutate((stPol) => {
    stPol.neoforce.policy = 'counter_deepsea';
  });
  const g4 = await act('neoforce', { mode: 'gift', id: 'gift_deepsea_intel' });
  assert.equal(g4.crystalDelta, 45);
  assert.equal(g4.crystals, 135);
});

test('NEOFORCE 7 项援助与萌铁逐段铺轨全链路：局势限制、陆军学说、基建许可、沿商路铺轨、跨月推进、分段提速与零占位符', async (t) => {
  const { g, id, read, act, mutate, setGold } = fixture(t);
  setGold(1500);

  // 注入充足阿尔法结晶并先验证马库斯内乱期间的限制
  await act('neoforce', { mode: 'gift', id: 'gift_cash' });
  mutate((st0) => {
    st0.neoforce.crystals = 400;
    st0.neoforce.policy = 'marcus_unrest';
  });

  // 旧项应直接拒绝
  await assert.rejects(act('neoforce', { mode: 'boon', id: 'boon_angel_health' }), /未知/);
  await assert.rejects(act('neoforce', { mode: 'boon', id: 'boon_sunguan' }), /未知/);

  // 马库斯内乱期间：非日常事务（军事支持/官僚/萌铁）被拒；日常事务（陆军学说/基建许可）可办理
  await assert.rejects(act('neoforce', { mode: 'boon', id: 'boon_military' }), /马库斯内乱/);
  await assert.rejects(act('neoforce', { mode: 'boon', id: 'boon_railway' }), /马库斯内乱/);

  const allEvents = [];

  // 1. 陆军学说与条令（日常事务，内乱期允许；常备军维护 -20%、全军战力 +5%）
  const maintBefore = options(read()).finance.maintenance;
  const bDoc = await act('neoforce', { mode: 'boon', id: 'boon_doctrine' });
  allEvents.push(...bDoc.storyEvents);
  const modsDoc = neoforce.neoforceModifiers(read(), read().tables);
  assert.equal(modsDoc.upkeepMult, 0.8);
  assert.equal(modsDoc.armyMult, 1.05);
  assert.ok(options(read()).finance.maintenance < maintBefore, '陆军学说应降低常备军维护费');

  // 2. 要塞驻扎与基建许可（日常事务，内乱期允许；营造/扩建/扩轨 -15%、守城抗损 +10%）
  const rawUpgradeBefore = options(read()).domains[0].upgradeCost;
  const bInfra = await act('neoforce', { mode: 'boon', id: 'boon_base_infra' });
  allEvents.push(...bInfra.storyEvents);
  const modsInfra = neoforce.neoforceModifiers(read(), read().tables);
  assert.equal(modsInfra.buildDiscountPct, 15);
  assert.equal(modsInfra.defenseBonus, 0.1);
  const optAfterInfra = options(read());
  if (rawUpgradeBefore != null) {
    assert.ok(optAfterInfra.domains[0].upgradeCost < rawUpgradeBefore, '基建许可应降低领地扩建费用');
  }

  // 恢复风平浪静局势
  mutate((stCalm) => {
    stCalm.neoforce.policy = 'calm';
  });

  // 3. 寻求军事支持（与陆军学说叠乘：1.1 * 1.05 = 1.155，攻城 +10%）
  const bMil = await act('neoforce', { mode: 'boon', id: 'boon_military' });
  allEvents.push(...bMil.storyEvents);
  const modsMil = neoforce.neoforceModifiers(read(), read().tables);
  assert.equal(modsMil.armyMult, 1.155);
  assert.equal(modsMil.siegeMult, 1.1);

  // 4. 请赐舰娘官僚（直辖上限 +1、直辖月税 +8%）
  const beforeAdmin = options(read());
  const bAdmin = await act('neoforce', { mode: 'boon', id: 'boon_administrator' });
  allEvents.push(...bAdmin.storyEvents);
  const afterAdmin = options(read());
  assert.equal(afterAdmin.domainLimit.nfBonus, 1);
  assert.equal(afterAdmin.domainLimit.limit, beforeAdmin.domainLimit.limit + 1);
  assert.ok(afterAdmin.finance.directTax >= beforeAdmin.finance.directTax);

  // 5. 萌铁奠基与运行权（沿陆路商道首批铺通 2 段；月红利 = 3 + 2*2 = 7；支持分段提速与主动/跨月扩轨）
  const specialBefore = options(read()).finance.specialTax || 0;
  const bRail = await act('neoforce', { mode: 'boon', id: 'boon_railway' });
  allEvents.push(...bRail.storyEvents);
  await assert.rejects(act('neoforce', { mode: 'boon', id: 'boon_railway' }), /已永久解锁/);
  const rw1 = options(read()).neoforce.railways;
  assert.equal(rw1.unlocked, true);
  assert.equal(rw1.edges.length, 2);
  assert.ok(rw1.stationCount >= 3);
  assert.ok(rw1.nextEdge, '首批铺通后应有下一待铺设陆路段');
  assert.equal(rw1.monthlyDividend, 7);
  assert.equal(options(read()).finance.specialTax, specialBefore + 7);

  // 验证主动投资扩轨（享 15% 基建许可折扣：原 60+20=80 -> 68 金）
  const goldBeforeExpand = Number(read().tables.stats[0].金钱);
  assert.equal(rw1.expandCost, 68);
  const rExp = await act('neoforce', { mode: 'rail_expand', id: 'rail_expand' });
  assert.equal(rExp.railCount, 3);
  assert.equal(rExp.goldCost, 68);
  assert.equal(Number(read().tables.stats[0].金钱), goldBeforeExpand - 68);
  const rw2 = options(read()).neoforce.railways;
  assert.equal(rw2.edges.length, 3);
  assert.equal(rw2.monthlyDividend, 9);

  // 验证分段萌铁旅行报价（至长安沿途命中已通车段才提供 railway 模式）
  const quote = travelQuote(read(), 's_changan');
  const railMode = quote.modes.find((m) => m.id === 'railway');
  assert.ok(railMode, '沿途命中萌铁路段时应提供 railway 模式');
  assert.equal(railMode.cost, 0);
  assert.ok(railMode.railSegments >= 1 && railMode.railSegments <= railMode.totalSegments);
  assert.ok(railMode.days < quote.modes.find((m) => m.id === 'normal').days);

  // 跨月推进应自动推进铺轨进度，满 100 自动贯通下一段
  mutate((stProg) => {
    stProg.neoforce.railways.progress = 80;
  });
  await act('advance', { days: 31 });
  const rw3 = options(read()).neoforce.railways;
  assert.equal(rw3.edges.length, 4, '月初铺轨进度满 100 应自动贯通下一陆路段');
  assert.equal(rw3.monthlyDividend, 11);

  // 6. 请赐氨纶制造经验（永久一次性，+5 月红利，直辖民心 +8）
  const specialBeforeSpandex = options(read()).finance.specialTax || 0;
  const opinionBefore = Number(read().tables.domains[0].民众好感) || 0;
  const bSpandex = await act('neoforce', { mode: 'boon', id: 'boon_spandex' });
  allEvents.push(...bSpandex.storyEvents);
  assert.equal(options(read()).finance.specialTax, specialBeforeSpandex + 5);
  assert.equal(Number(read().tables.domains[0].民众好感), Math.min(100, opinionBefore + 8));

  // 7. 反深海战术补给（仅遭深海围攻时可用；削弱敌军 35% HP，城防 +15%，士气 +12%，存粮 +30 日）
  await assert.rejects(act('neoforce', { mode: 'boon', id: 'boon_deepsea_support' }), /深海围攻/);
  await act('deepsea', { mode: 'trigger_raid', target: 'player' });
  const siegeBefore = read().defensiveSieges.find((s) => !s.resolved && s.source === 'deepsea');
  assert.ok(siegeBefore);
  // 先调低城防/士气方便验证恢复上限
  mutate((stSiege) => {
    stSiege.defensiveSieges[0].wallIntegrity = 60;
    stSiege.defensiveSieges[0].garrisonMorale = 65;
  });
  const enemyHpBefore = siegeBefore.enemyUnits.reduce((sum, u) => sum + u.hp, 0);
  const supplyBefore = siegeBefore.supplyDays;
  const bDs = await act('neoforce', { mode: 'boon', id: 'boon_deepsea_support' });
  allEvents.push(...bDs.storyEvents);
  const siegeAfter = read().defensiveSieges[0];
  const enemyHpAfter = siegeAfter.enemyUnits.reduce((sum, u) => sum + u.hp, 0);
  assert.ok(enemyHpAfter < enemyHpBefore, '反深海补给应显著削弱深海围军兵力');
  assert.equal(siegeAfter.wallIntegrity, 75);
  assert.equal(siegeAfter.garrisonMorale, 77);
  assert.equal(siegeAfter.supplyDays, supplyBefore + 30);

  // 验证上下文注入（含萌铁摘要）与事件文本无 CK3 占位符残留、CG 路径以 gfx/ 开头
  const ctx = g.withSave(id, (db) => context(db, read(), { kind: 'turn', input: '检查要塞复函' }));
  assert.ok(ctx.neoforce, '有往来记录后叙事上下文应注入 neoforce 摘要');
  assert.ok(ctx.neoforce.railways && ctx.neoforce.railways.segments === 4, '上下文应注入萌铁通车段数');
  assert.ok(ctx.neoforce.activeBuffs.length >= 4);
  assert.equal(allEvents.length, 7);
  for (const ev of allEvents) {
    assert.ok(ev.cg && ev.cg.mod === '2224124758' && ev.cg.path.startsWith('gfx/'), `事件 ${ev.id} CG 路径非法`);
    const blob = [ev.kicker, ev.title, ev.badge, ev.quote, ...(ev.paragraphs || [])].join('\n');
    assert.ok(!CK3_RESIDUAL_RE.test(blob), `事件 ${ev.id} 存在 CK3 占位符残留: ${blob}`);
  }
});

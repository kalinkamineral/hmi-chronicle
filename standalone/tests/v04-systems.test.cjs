const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Game } = require('../game.cjs');
const { options } = require('../actions.cjs');
const { persist } = require('../storage.cjs');
const laws = require('../laws.cjs');
const deepsea = require('../deepsea.cjs');
const strategy = require('../content/strategy-module.js');

const CK3_RESIDUAL_RE = /\[[^\]]+\|[^\]]+\]|\$[A-Za-z0-9_]+\$|#(?:high|low|weak|F|R|V|P|N|bold|italic|!)/;

function fixture(t, config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-v04-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const g = new Game(dir);
  const { id } = g.create(config);
  const read = () => g.read(id);
  const act = async (type, fields = {}) => {
    const base = read().revision;
    return (await g.action(id, { key: `v04-${base}-${type}-${Math.random().toString(36).slice(2, 6)}`, base, type, ...fields })).result;
  };
  const setGold = (gold) => {
    const st = read();
    st.tables.stats[0].金钱 = gold;
    g.withSave(id, (db) => persist(db, st.tables));
  };
  return { g, id, read, act, setGold, turn: (order, fields = {}) => act('strategy', { order, ...fields }) };
}

test('内政法案：4 组法案默认中档、修正生效、扣费与 60 日改法冷却', async (t) => {
  const { read, act, setGold } = fixture(t);
  setGold(1000);

  const baseOpt = options(read());
  assert.deepEqual(baseOpt.laws.active, laws.DEFAULT_LAWS);
  const baseLimit = baseOpt.domainLimit.limit;
  const basePortGain = baseOpt.strategy.portGain;
  assert.equal(basePortGain, 5);

  // 1. 颁行统辖法：集中资源（直辖上限 +2，直辖月税 +8%，封臣纳贡 -15%）
  const c1 = await act('law', { group: 'centralization', option: 'centralized' });
  assert.equal(c1.cost, laws.LAW_COST);
  const opt1 = options(read());
  assert.equal(opt1.laws.active.centralization, 'centralized');
  assert.equal(opt1.domainLimit.limit, baseLimit + 2);
  assert.equal(opt1.domainLimit.lawBonus, 2);

  // 冷却期内不可再次修改统辖法
  await assert.rejects(act('law', { group: 'centralization', option: 'loose' }), /冷却中/);

  // 2. 颁行港区法：戒严军港（portGain 5 -> 9，攻守城效率 +15%）
  await act('law', { group: 'portPolicy', option: 'martial' });
  const opt2 = options(read());
  assert.equal(opt2.strategy.portGain, 9);
  assert.equal(laws.lawModifiers(read()).siegeMult, 1.15);

  // 3. 颁行军制法：屯田守备（维护费 *0.82，守城耐久 +25%）
  const maintenanceBefore = opt2.finance.maintenance;
  await act('law', { group: 'military', option: 'garrison' });
  const opt3 = options(read());
  assert.ok(opt3.finance.maintenance < maintenanceBefore, `屯田守备后维护费 ${opt3.finance.maintenance} 应低于 ${maintenanceBefore}`);
  assert.equal(laws.lawModifiers(read()).defenseBonus, 0.25);

  // 4. 颁行税役法：严核商税（直辖月税 +16%，月初民心 -3）
  await act('law', { group: 'taxation', option: 'heavy' });
  assert.equal(laws.lawModifiers(read()).opinionMonthlyDelta, -3);

  // 推进 61 日后统辖法冷却解除，可改为松散分封
  await act('advance', { days: 31 });
  await act('advance', { days: 30 });
  await act('law', { group: 'centralization', option: 'loose' });
  const opt4 = options(read());
  assert.equal(opt4.laws.active.centralization, 'loose');
  assert.equal(opt4.domainLimit.limit, baseLimit - 1);
});

test('军事兵种扩充：37 支目录完整、港区制招募锁、誓约卫队门控与大区招募锁', async (t) => {
  assert.equal(strategy.REGIMENT_CATALOG.length, 37);
  const portUnits = strategy.REGIMENT_CATALOG.filter((u) => u.tier === 'port');
  const regionalNew = strategy.REGIMENT_CATALOG.filter((u) => Array.isArray(u.majorRegions) && u.majorRegions.length > 0);
  assert.equal(portUnits.length, 6);
  assert.equal(regionalNew.length, 10);

  // 领主在瓜州（港区制）：可募港区兵种，未誓约不可募花舞誓约卫队，誓约后解锁
  const { g, id, read, act, setGold } = fixture(t);
  setGold(1200);
  const opt0 = options(read());
  const trainGun = opt0.regiments.find((r) => r.name === '列车炮');
  const oathGuard = opt0.regiments.find((r) => r.name === '花舞的旋律-誓约卫队');
  const xuanjia = opt0.regiments.find((r) => r.name === '玄甲军');
  const varangian = opt0.regiments.find((r) => r.name === '瓦兰吉卫队');
  assert.equal(trainGun.ok, true);
  assert.equal(oathGuard.ok, false);
  assert.match(oathGuard.reason, /誓约/);
  assert.equal(xuanjia.ok, true);
  assert.equal(varangian.ok, false);
  assert.match(varangian.reason, /东罗马与地中海/);

  await act('recruit', { name: '列车炮' });
  assert.ok(read().tables.regiments.some((r) => r.兵团名 === '列车炮'));
  await assert.rejects(act('recruit', { name: '花舞的旋律-誓约卫队' }), /誓约/);

  // 给张赤城满好感并誓约，解锁誓约卫队
  const st = read();
  const akagiStat = st.tables.stats.find((r) => r.角色姓名 === '张赤城');
  assert.ok(akagiStat);
  akagiStat.好感度 = 100;
  g.withSave(id, (db) => persist(db, st.tables));
  await act('oath', { name: '张赤城' });
  assert.equal(options(read()).regiments.find((r) => r.name === '花舞的旋律-誓约卫队').ok, true);
  await act('recruit', { name: '花舞的旋律-誓约卫队' });
  assert.ok(read().tables.regiments.some((r) => r.兵团名 === '花舞的旋律-誓约卫队'));

  // 无地冒险者在长安（天朝制）：不可募港区兵种，可募华夏大区兵种，不可募北欧索米
  const advFx = fixture(t, { role: 'adventurer', siteCode: 's_changan', wealthId: 'wealthy' });
  advFx.setGold(800);
  const advOpt = options(advFx.read());
  assert.equal(advOpt.regiments.find((r) => r.name === '列车炮').ok, false);
  assert.match(advOpt.regiments.find((r) => r.name === '列车炮').reason, /港区制/);
  assert.equal(advOpt.regiments.find((r) => r.name === '玄甲军').ok, true);
  assert.equal(advOpt.regiments.find((r) => r.name === '索米突击骑兵').ok, false);
});

test('持久攻城：四阶段围城状态、4 项围城战术（断粮/炮击/掘道/劝降）与破壁降墙', async (t) => {
  const { read, act, setGold, turn } = fixture(t);
  setGold(1200);
  await act('recruit', { name: '幼明工兵团' });
  await turn('muster');
  // 行军至金城（无宣战前置）测试围城战术
  await turn('march', { siteCode: 's_jincheng_1' });
  while (read().campaign?.phase === 'march') await turn('march');
  assert.equal(read().siteCode, 's_jincheng_1');

  // 1. 筑垒断粮
  const r1 = await turn('siege_tactic', { tactic: 'blockade' });
  assert.equal(r1.tactic, 'blockade');
  assert.equal(r1.tacticCost, 0);
  assert.ok(r1.siegeState && r1.siegeState.supplyDays < r1.siegeState.maxSupplyDays);
  assert.ok(r1.siegeState.log.length >= 1);

  if (read().campaign?.phase === 'siege') {
    // 2. 炮火轰城（扣 20 金工程费，制造破壁）
    const r2 = await turn('siege_tactic', { tactic: 'bombard' });
    assert.equal(r2.tacticCost, 20);
    assert.ok(r2.siegeState.breachLevel >= 1);
    assert.ok(r2.siegeState.wallIntegrity < 100);
  }
  if (read().campaign?.phase === 'siege') {
    // 3. 掘道爆破
    const r3 = await turn('siege_tactic', { tactic: 'sap' });
    assert.equal(r3.tacticCost, 15);
    assert.ok(r3.siegeState.breachLevel >= 2);
  }
  if (read().campaign?.phase === 'siege') {
    // 4. 劝降瓦解
    const r4 = await turn('siege_tactic', { tactic: 'parley' });
    assert.equal(r4.tacticCost, 10);
    assert.ok(r4.siegeState.defenderMorale < 100);
  }

  // 再在堡垒据点核验破壁可进一步降低 wallDefense
  const fx2 = fixture(t);
  fx2.setGold(1200);
  await fx2.turn('muster');
  await fx2.turn('march', { siteCode: 's_xining' });
  while (fx2.read().campaign?.phase === 'march') await fx2.turn('march');
  const issue = options(fx2.read()).strategy.issue;
  if (!issue) {
    await fx2.turn('siege_tactic', { tactic: 'bombard' });
    const st = fx2.read();
    if (st.campaign?.phase === 'siege') {
      const opt = options(st);
      const baseNoBreach = (150 - st.campaign.progress) / 50;
      assert.ok(opt.strategy.wall < baseNoBreach, `破壁后城防倍率 ${opt.strategy.wall} 应小于无破壁 ${baseNoBreach}`);
    }
  }
});

test('深海入侵与持久守城：干旱削弱、防务动作、出城反击实打、NPC 驰援、沦陷废墟与重建决议', async (t) => {
  // 干旱削弱校验（深海掠夺者 aridWeak=true，戈壁战力 0.7 倍）
  const aridForce = deepsea.buildDeepseaForce('戈壁', 'mid');
  const plainForce = deepsea.buildDeepseaForce('平原', 'mid');
  assert.equal(aridForce[0].aridWeak, true);
  assert.ok(aridForce[0].atk < plainForce[0].atk);

  // 场景 A：开关切换 + 玩家守城（加固/炮击/拒绝议和/出城反击获胜）+ NPC 驰援
  const fx = fixture(t);
  fx.setGold(1500);
  const togOff = await fx.act('deepsea', { mode: 'toggle' });
  assert.equal(togOff.enabled, false);
  const togOn = await fx.act('deepsea', { mode: 'toggle' });
  assert.equal(togOn.enabled, true);

  // 触发瓜州深海突袭
  const raid = await fx.act('deepsea', { mode: 'trigger_raid', target: 'player', siteCode: 's_jinchang', severity: 'low' });
  assert.equal(raid.siege.siteCode, 's_jinchang');
  assert.equal(options(fx.read()).defensiveSieges.length, 1);

  // 深海拒绝议和
  await assert.rejects(fx.act('defense', { siegeId: raid.siege.id, mode: 'negotiate' }), /拒绝.*议和/);

  // 加固城防与补粮
  const fort = await fx.act('defense', { siegeId: raid.siege.id, mode: 'fortify' });
  assert.equal(fort.cost, 25);
  assert.ok(fort.siege.supplyDays > raid.siege.supplyDays);

  // 城头炮击削弱敌军
  const art = await fx.act('defense', { siegeId: raid.siege.id, mode: 'artillery' });
  assert.equal(art.cost, 35);

  // 若尚未炮击击溃，则出城反击进入回合制战阵并打赢解围
  if (options(fx.read()).defensiveSieges.length > 0) {
    await fx.act('recruit', { name: '列车炮' });
    const sally = await fx.act('defense', { siegeId: raid.siege.id, mode: 'sally' });
    assert.equal(sally.status, 'fighting');
    assert.equal(fx.read().battle.source, 'defense_sally');
    let lastRes = null;
    for (let i = 0; i < 12 && fx.read().battle; i++) {
      lastRes = await fx.act('round', { stance: 'assault' });
    }
    assert.equal(fx.read().battle, undefined);
    assert.equal(lastRes.status, 'win');
    assert.equal(options(fx.read()).defensiveSieges.length, 0);
    assert.ok(Array.isArray(lastRes.storyEvents) && lastRes.storyEvents.length >= 1);
  }

  // 触发 NPC 舰娘深海袭扰并驰援
  const npcRaid = await fx.act('deepsea', { mode: 'trigger_raid', target: 'npc' });
  assert.ok(npcRaid.raid && npcRaid.raid.id);
  const assist = await fx.act('deepsea', { mode: 'assist_npc', raidId: npcRaid.raid.id });
  assert.equal(assist.cost, deepsea.ASSIST_NPC_COST);
  await fx.act('advance', { days: 31 });
  assert.equal(options(fx.read()).deepsea.npcRaids.length, 0);

  // 场景 B：放任守城至沦陷废墟，再通过决议「重建废墟地产」恢复
  const fxFall = fixture(t);
  fxFall.setGold(800);
  const prosBefore = fxFall.read().tables.strongholds.find((s) => s.据点编号 === 's_jinchang').繁荣度;
  await fxFall.act('deepsea', { mode: 'trigger_raid', target: 'player', siteCode: 's_jinchang', severity: 'high' });
  for (let m = 0; m < 8 && !fxFall.read().deepsea?.ruins?.s_jinchang; m++) {
    await fxFall.act('advance', { days: 31 });
  }
  assert.ok(fxFall.read().deepsea?.ruins?.s_jinchang, '持续围城放任不救后应沦为废墟');
  const prosRuined = fxFall.read().tables.strongholds.find((s) => s.据点编号 === 's_jinchang').繁荣度;
  assert.ok(prosRuined < prosBefore);

  const restoreDec = options(fxFall.read()).decisions.find((d) => d.id === 'restore_ruin:s_jinchang');
  assert.ok(restoreDec && restoreDec.canExecute);
  const restored = await fxFall.act('decision', { id: 'restore_ruin:s_jinchang' });
  assert.equal(restored.cost, 60);
  assert.equal(fxFall.read().deepsea.ruins.s_jinchang, undefined);
  assert.equal(fxFall.read().tables.strongholds.find((s) => s.据点编号 === 's_jinchang').繁荣度, prosBefore);
});

test('张长春专属支线「长鞍之缘」：河西五城前置校验、灵武归附封臣与双事件弹窗', async (t) => {
  const { g, id, read, act } = fixture(t);

  // 模拟缺失武威时不可触发
  const stMiss = read();
  const guzang = stMiss.tables.strongholds.find((s) => s.据点编号 === 's_guzang');
  guzang.直属领主 = '吐蕃残部';
  g.withSave(id, (db) => {
    persist(db, stMiss.tables);
    const row = db.prepare('SELECT revision, meta FROM log ORDER BY revision DESC LIMIT 1').get();
    const meta = JSON.parse(row.meta);
    meta.vassals = (meta.vassals || []).filter((v) => v.code !== 's_guzang');
    db.prepare('UPDATE log SET meta = ? WHERE revision = ?').run(JSON.stringify(meta), row.revision);
  });
  const blocked = options(read()).storyActions.chang_an_zhi_yuan;
  assert.equal(blocked.canExecute, false);
  assert.match(blocked.reason, /武威/);
  await assert.rejects(act('story_action', { id: 'chang_an_zhi_yuan' }), /武威/);

  // 新局完整实控河西五城，执行长鞍之缘
  const fx = fixture(t);
  const ready = options(fx.read()).storyActions.chang_an_zhi_yuan;
  assert.equal(ready.canExecute, true);
  const res = await fx.act('story_action', { id: 'chang_an_zhi_yuan' });
  assert.equal(res.storyEvents.length, 2);
  assert.equal(res.storyEvents[0].id, 'hm_bookmark.0021');
  assert.equal(res.storyEvents[1].id, 'hm_bookmark.0022');
  for (const ev of res.storyEvents) {
    assert.doesNotMatch(ev.title + '\n' + ev.paragraphs.join('\n'), CK3_RESIDUAL_RE);
  }
  const after = fx.read();
  const lingwu = after.tables.strongholds.find((s) => s.据点编号 === 's_lingwu');
  assert.match(lingwu.直属领主, /朱邪鞍山.*封臣.*张长春/);
  assert.equal(lingwu.实行政体, '港区制');
  assert.ok(after.vassals.some((v) => v.code === 's_lingwu' && v.holder === '朱邪鞍山'));
  assert.ok(after.tables.characters.some((c) => c.姓名 === '朱邪鞍山'));
  assert.ok(after.tables.network.some((n) => n.名称.includes('长鞍之缘')));
  await assert.rejects(fx.act('story_action', { id: 'chang_an_zhi_yuan' }), /已触发过/);
});

test('活动系统：短周期宴会（含远方舰娘真实路程候客）与港区研学（结业六维 +1）', async (t) => {
  const { g, id, read, act, setGold } = fixture(t);
  setGold(1000);
  // 先提高压力便于验证减压
  const st0 = read();
  st0.tables.stats[0].压力 = 50;
  g.withSave(id, (db) => persist(db, st0.tables));

  const actOpt0 = options(read()).activity;
  const anshanInv = actOpt0.invitees.find((i) => i.name === '朱邪鞍山');
  assert.ok(anshanInv && anshanInv.travelDays > 0, '朱邪鞍山应有真实赴约路程天数');

  // 1. 发起雅集清宴（邀请在场张赤城 + 远方朱邪鞍山）-> 进入候客期
  const feastStart = await act('activity', {
    mode: 'start_feast',
    tierId: 'elegant',
    guests: ['张赤城', '朱邪鞍山'],
  });
  assert.equal(feastStart.cost, 45);
  assert.equal(read().activity.phase, 'waiting');
  assert.equal(read().activity.maxTravelDays, anshanInv.travelDays);

  // 等候远客抵达
  const waited = await act('activity', { mode: 'wait_guests' });
  assert.equal(waited.days, anshanInv.travelDays);
  assert.equal(read().activity.phase, 'active');
  assert.ok(read().activity.guests.every((gItem) => gItem.arrived));

  // 宴会 4 日互动至自动结宴
  const akagiFavorBefore = Number(read().tables.stats.find((r) => r.角色姓名 === '张赤城').好感度);
  await act('activity', { mode: 'interact', action: 'toast' });
  await act('activity', { mode: 'interact', action: 'chat', guestName: '张赤城' });
  await act('activity', { mode: 'interact', action: 'council' });
  const feastEnd = await act('activity', { mode: 'interact', action: 'toast' });
  assert.equal(feastEnd.finished, true);
  assert.equal(read().activity, undefined);
  assert.ok(Number(read().tables.stats[0].压力) < 50);
  assert.ok(Number(read().tables.stats.find((r) => r.角色姓名 === '张赤城').好感度) > akagiFavorBefore);
  assert.ok(read().activityHistory.some((h) => h.kind === 'feast'));

  // 2. 港区研学：瓜州海军学校主修「军事」，同行张赤城
  const milBefore = Number(read().tables.skills.find((s) => s.角色姓名 === '张长春' && s.技能 === '军事').数值);
  const studyStart = await act('activity', {
    mode: 'start_study',
    academyId: 'guazhou_naval',
    focusStat: '军事',
    companion: '张赤城',
  });
  assert.equal(studyStart.cost, 30);
  assert.equal(read().activity.kind, 'study');
  assert.equal(read().activity.phase, 'active');

  await act('activity', { mode: 'interact', action: 'lecture' });
  await act('activity', { mode: 'interact', action: 'explore' });
  const studyEnd = await act('activity', { mode: 'interact', action: 'seminar' });
  assert.equal(studyEnd.finished, true);
  assert.equal(read().activity, undefined);
  const milAfter = Number(read().tables.skills.find((s) => s.角色姓名 === '张长春' && s.技能 === '军事').数值);
  assert.equal(milAfter, Math.min(30, milBefore + 1));
  assert.ok(read().activityHistory.some((h) => h.kind === 'study'));
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Game } = require('../game.cjs');
const { options } = require('../actions.cjs');

function makeFixture(t, config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-vassals-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const g = new Game(dir);
  const created = g.create(config);
  const id = created.id;
  let seq = 0;
  const read = () => g.read(id);
  const act = async (type, body = {}) => {
    const s = read();
    const res = await g.action(id, { type, ...body, base: s.revision, key: `v_${++seq}` });
    return res.result;
  };
  return { g, id, read, act, dir };
}

test('归义军开局：瓜州三处直辖，其余九处归义军据点自动设为当地自治并缴纳月封臣税', async (t) => {
  const { read } = makeFixture(t, {});
  const s = read();
  const q = options(s);

  assert.equal(s.tables.domains.length, 3);
  assert.equal(q.domainLimit.current, 3);
  assert.equal(q.domainLimit.limit, 4);
  assert.equal(q.domainLimit.overLimit, 0);
  assert.equal(q.domainLimit.penaltyPct, 0);

  assert.equal(q.vassalSummary.count, 9);
  assert.equal(q.vassalSummary.autonomousCount, 9);
  assert.equal(q.vassalSummary.characterCount, 0);
  assert.equal(q.vassalSummary.tributeTax, 16);
  assert.equal(q.vassalSummary.totalLevySquads, 13);

  assert.equal(q.finance.directTax, 38);
  assert.equal(q.finance.vassalTax, 16);
  assert.equal(q.finance.tax, 54);
  assert.equal(q.finance.overLimitLoss, 0);
  assert.equal(q.finance.net, 39);

  // 归义军 9 处外城据点均标记为当地自治〔归义军〕，河湟檄文只缺金城
  const dunhuang = s.tables.strongholds.find((x) => x.据点编号 === 's_dunhuang_2');
  assert.equal(dunhuang.直属领主, '当地自治〔归义军〕');
  assert.deepEqual(q.strategy.fronts.missing, ['金城']);

  // 非归义军领主或无地冒险者不错误生成归义军自治领
  const adv = makeFixture(t, { role: 'adventurer', siteCode: 's_changan' });
  assert.equal(options(adv.read()).vassals.length, 0);
  const adm = makeFixture(t, { role: 'admiral', siteCode: 's_jinchang' });
  const admOpt = options(adm.read());
  assert.equal(admOpt.vassalSummary.count, 9);
  assert.equal(admOpt.domains[1].canGrant, false);
  await assert.rejects(adm.act('revoke', { code: 's_dunhuang_2' }), /协理提督/);
});

test('综合能力与聚落发展度：改封给张赤城/曹海圻提高治税与动员兵力，且舰娘受封推行港区制', async (t) => {
  const { read, act } = makeFixture(t, {});
  const before = options(read());
  const dhAuto = before.vassals.find((v) => v.code === 's_dunhuang_2');
  const hamiAuto = before.vassals.find((v) => v.code === 's_hami');
  assert.ok(dhAuto.devScore > hamiAuto.devScore);
  assert.ok(dhAuto.grossTax > hamiAuto.grossTax);
  assert.ok(dhAuto.levySquads >= hamiAuto.levySquads);

  // 改封前预演（含舰娘港区制通商与受封好感提升）应与落盘结果完全一致
  const preEstAkagi = dhAuto.estimates['张赤城'];
  assert.ok(preEstAkagi, '应包含张赤城改封预演');
  assert.equal(preEstAkagi.levyUnit, '披甲步兵');

  // 敦煌改封给张赤城
  const r1 = await act('grant', { code: 's_dunhuang_2', holder: '张赤城' });
  assert.equal(r1.reassigned, true);
  assert.equal(r1.holder, '张赤城');
  const afterAkagi = options(read());
  const dhAkagi = afterAkagi.vassals.find((v) => v.code === 's_dunhuang_2');
  assert.equal(dhAkagi.kind, 'character');
  assert.equal(dhAkagi.holder, '张赤城');
  assert.ok(dhAkagi.grossTax > dhAuto.grossTax, '张赤城治政能力高于当地自治，月产税应提升');
  assert.ok(dhAkagi.tributeTax > dhAuto.tributeTax, '封臣纳贡率与产税双升，封臣税应高于自治');
  assert.ok(dhAkagi.levySquads > dhAuto.levySquads, '张赤城军事/勇武高于自治，可动员队数应提升');
  assert.equal(dhAkagi.estate, '港区', '舰娘受封城市自动推行港区制');
  assert.equal(dhAkagi.tributeTax, preEstAkagi.tributeTax, '改封前预演纳贡应与落盘一致');
  assert.equal(dhAkagi.levySquads, preEstAkagi.levySquads, '改封前预演动员队数应与落盘一致');
  assert.equal(dhAkagi.levyUnit, '披甲步兵');
  // 改封不丢失河西实控
  assert.deepEqual(afterAkagi.strategy.fronts.missing, ['金城']);

  // 对比武威改封给曹海圻（高管理、较低军事）vs 敦煌（高军事张赤城）
  await act('grant', { code: 's_guzang', holder: '曹海圻' });
  const afterHaichi = options(read());
  const wwHaichi = afterHaichi.vassals.find((v) => v.code === 's_guzang');
  assert.ok(wwHaichi.tributeTax > dhAuto.tributeTax);
  assert.ok(dhAkagi.levySquads >= wwHaichi.levySquads, '同规模繁荣城，张赤城军事高于曹海圻，动员兵力不低于海圻');

  // 改回当地自治
  await act('grant', { code: 's_guzang', targetType: 'autonomous' });
  const backAuto = options(read()).vassals.find((v) => v.code === 's_guzang');
  assert.equal(backAuto.kind, 'autonomous');
  assert.equal(backAuto.ownerLabel, '当地自治〔归义军〕');
});

test('直辖上限与超限税损、收回直辖、分封直辖与保护规则', async (t) => {
  const { read, act } = makeFixture(t, {});
  // 庄园本宅（瓜州）不可直接分封
  const q0 = options(read());
  assert.equal(q0.domains[0].canGrant, false);
  assert.match(q0.domains[0].grantIssue, /庄园本宅/);
  assert.equal(q0.domains[1].canGrant, true);

  // 连续收回 3 处封地 -> 直辖变为 6 处（上限 4，超限 2 -> -40% 直辖月税）
  await act('revoke', { code: 's_dunhuang_2' });
  await act('revoke', { code: 's_jiuquan' });
  await act('revoke', { code: 's_zhangye' });

  const over = options(read());
  assert.equal(over.domainLimit.current, 6);
  assert.equal(over.domainLimit.limit, 4);
  assert.equal(over.domainLimit.overLimit, 2);
  assert.equal(over.domainLimit.penaltyPct, 40);
  assert.ok(over.finance.overLimitLoss > 0, '超限后直辖月税应出现折损');
  assert.ok(over.domains.every((d) => d.tax.overLimitPenaltyPct === 40 && d.tax.total < d.tax.rawTotal));

  // 跨月结算记录超限税损并正确入账
  const beforeCash = Number(read().tables.stats[0].金钱);
  const feb = await act('advance', { days: 31 });
  assert.equal(feb.settlements.length, 1);
  assert.equal(feb.settlements[0].overLimitLoss, over.finance.overLimitLoss);
  assert.equal(Number(read().tables.stats[0].金钱), beforeCash + feb.settlements[0].net);
  assert.match(read().tables.domains[0].收支凭据, /超直辖上限 -40%/);

  // 将超限的两座城分封给曹海圻与张赤城 -> 直辖恢复 4/4，惩罚清零
  const dunRow = read().tables.domains.find((d) => d.据点编号 === 's_dunhuang_2');
  const jqRow = read().tables.domains.find((d) => d.据点编号 === 's_jiuquan');
  await act('grant', { rowId: dunRow.row_id, holder: '曹海圻' });
  await act('grant', { rowId: jqRow.row_id, holder: '张赤城' });

  const balanced = options(read());
  assert.equal(balanced.domainLimit.current, 4);
  assert.equal(balanced.domainLimit.overLimit, 0);
  assert.equal(balanced.domainLimit.penaltyPct, 0);
  assert.equal(balanced.finance.overLimitLoss, 0);
});

test('封臣征召军：征召、0常备维护、禁扩编、可参战出征、解散归建与分支回退', async (t) => {
  const { g, id, read, act } = makeFixture(t, {});
  const baseMaint = options(read()).finance.maintenance;

  // 先改封敦煌给张赤城，再征召敦煌封臣军
  await act('grant', { code: 's_dunhuang_2', holder: '张赤城' });
  const raised = await act('vassal_levy', { code: 's_dunhuang_2', mode: 'raise' });
  assert.equal(raised.mode, 'raise');
  assert.ok(raised.squads >= 3);

  const afterRaise = options(read());
  assert.equal(afterRaise.finance.maintenance, baseMaint, '封臣军平时军饷由封臣自理，不增加常备维护费');
  assert.equal(afterRaise.vassalSummary.raisedCount, 1);
  assert.equal(afterRaise.vassalSummary.raisedSquads, raised.squads);
  assert.equal(raised.unit, '披甲步兵', '高军事人物治下大城征召兵种应为披甲步兵而非回退轻步兵');
  const reg = read().tables.regiments.find((r) => r.row_id === raised.regimentId);
  assert.ok(reg);
  assert.equal(reg.兵种类别, '重步兵');
  assert.match(reg.攻防特性, /攻32 韧22/);
  assert.match(reg.备注, /【封臣征召:s_dunhuang_2\|披甲步兵】/);
  assert.equal(reg.领队, '张赤城');
  assert.equal(reg.驻防位置, '瓜州');

  // 禁止扩编封臣征召军
  await assert.rejects(act('recruit', { name: reg.兵团名 }), /不可由宗主扩编/);

  // 封臣军可集结出征并产生半额出征加饷，且不抛 422
  const preForkRev = read().revision;
  const musterCost = afterRaise.strategy.costs.muster;
  assert.ok(musterCost.expedition > 20, '封臣军参与集结应计入半额出征补贴');
  await act('strategy', { order: 'muster' });
  assert.ok(read().campaign.ids.includes(raised.regimentId));
  await assert.rejects(act('vassal_levy', { code: 's_dunhuang_2', mode: 'dismiss' }), /出征期间/);
  await act('strategy', { order: 'disband' });

  // 解散封臣军
  const dismissed = await act('vassal_levy', { code: 's_dunhuang_2', mode: 'dismiss' });
  assert.equal(dismissed.mode, 'dismiss');
  assert.equal(read().tables.regiments.some((r) => r.row_id === raised.regimentId), false);
  assert.equal(options(read()).vassalSummary.raisedCount, 0);

  // 分支回退到征召后、解散前，封臣军完整恢复
  const forked = g.fork(id, preForkRev);
  assert.equal(options(forked).vassalSummary.raisedCount, 1);
  assert.ok(forked.tables.regiments.some((r) => r.row_id === raised.regimentId));
});
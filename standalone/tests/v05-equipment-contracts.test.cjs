'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Game } = require('../game.cjs');
const { Narrator } = require('../narrative.cjs');
const { options } = require('../actions.cjs');
const { persist } = require('../storage.cjs');
const { put } = require('../rules.cjs');
const equipment = require('../equipment.cjs');

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-v05-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function orders(g, id, start = 0) {
  let base = start;
  return async (type, args = {}) => {
    const res = await g.action(id, { key: `ord-${base}-${type}`, base, type, ...args });
    base = res.revision;
    return res.result;
  };
}

test('装备栏与饰品栏：开局落位、穿戴替换卸下、六维加成联动与 NEOFORCE 防误交割', async (t) => {
  const g = new Game(folder(t));
  const save = g.create();
  const act = orders(g, save.id);

  // 张长春开局自带百辟刀，自动穿戴在武器槽
  const initOpt = options(g.read(save.id));
  assert.equal(initOpt.equipment.slots.length, 8);
  assert.equal(initOpt.equipment.equippedMap.weapon, '百辟刀');
  assert.equal(initOpt.effects.equipmentBonus.勇武, 2);
  assert.equal(initOpt.effects.equipmentBonus.军事, 1);
  assert.equal(initOpt.effects.baseStats.勇武, 13);

  // 已装备的百辟刀受 NEOFORCE 贡献宝物保护，不出现在可交割列表
  const giftArtifactBefore = initOpt.neoforce?.gifts?.find((gItem) => gItem.id === 'gift_artifact');
  assert(giftArtifactBefore);
  assert.equal(giftArtifactBefore.canExecute, false);
  assert(!JSON.stringify(initOpt.neoforce?.tradableItems || []).includes('百辟刀'));

  // 卸下百辟刀后加成归零，且物品状态回到「在手」
  const unequipRes = await act('equip', { mode: 'unequip', slotId: 'weapon' });
  assert.equal(unequipRes.mode, 'unequip');
  assert.equal(unequipRes.itemName, '百辟刀');
  const afterUnequip = options(g.read(save.id));
  assert.equal(afterUnequip.equipment.equippedMap.weapon, null);
  assert.equal(afterUnequip.effects.equipmentBonus.勇武, 0);
  assert.equal(afterUnequip.effects.equipmentBonus.军事, 0);
  const daoRow = g.read(save.id).tables.items.find((r) => r.物品名称 === '百辟刀');
  assert.equal(daoRow.状态, '在手');
  const giftArtifactAfter = afterUnequip.neoforce?.gifts?.find((gItem) => gItem.id === 'gift_artifact');
  assert.equal(giftArtifactAfter.canExecute, true);
  assert(JSON.stringify(afterUnequip.neoforce?.tradableItems || []).includes('百辟刀'));

  // 写入新武器、印信、甲胄、饰品与消耗品，验证穿戴、替换与消耗品拒绝
  const snap = g.read(save.id);
  put(snap.tables, '物品表', 0, { 物品名称: '横刀', 数量: 1, 状态: '在手', 描述: '军府制式横刀' });
  put(snap.tables, '物品表', 0, { 物品名称: '商号验契铜印', 数量: 1, 状态: '在手', 描述: '丝路通商铜印' });
  put(snap.tables, '物品表', 0, { 物品名称: '旧大陆行旅路图', 数量: 1, 状态: '在手', 描述: '羊皮驿道图册' });
  put(snap.tables, '物品表', 0, { 物品名称: '旧黄铜指南针', 数量: 1, 状态: '在手', 描述: '便携黄铜罗盘' });
  put(snap.tables, '物品表', 0, { 物品名称: '行军干粮包', 数量: 2, 状态: '在手', 描述: '口粮补给' });
  g.withSave(save.id, (db) => persist(db, snap.tables));

  // 不可穿戴消耗品被拒绝
  await assert.rejects(act('equip', { mode: 'equip', itemName: '行军干粮包' }), /不可/);

  // 穿戴横刀、铜印与两件饰品
  await act('equip', { mode: 'equip', itemName: '横刀' });
  await act('equip', { mode: 'equip', itemName: '商号验契铜印' });
  await act('equip', { mode: 'equip', itemName: '旧大陆行旅路图' });
  await act('equip', { mode: 'equip', itemName: '旧黄铜指南针' });

  let opt = options(g.read(save.id));
  assert.equal(opt.equipment.equippedMap.weapon, '横刀');
  assert.equal(opt.equipment.equippedMap.regalia, '商号验契铜印');
  assert.equal(opt.equipment.equippedMap.trinket1, '旧大陆行旅路图');
  assert.equal(opt.equipment.equippedMap.trinket2, '旧黄铜指南针');
  assert.equal(opt.equipment.equippedCount, 4);
  assert.equal(opt.effects.equipmentBonus.管理, 1);
  assert.equal(opt.effects.equipmentBonus.外交, 1);
  assert.equal(opt.effects.equipmentBonus.学识, 1);
  assert.equal(opt.effects.equipmentBonus.谋略, 1);
  assert.equal(opt.effects.equipmentBonus.军事, 2);

  // 用百辟刀替换武器槽中的横刀，原武器回到「在手」
  const rep = await act('equip', { mode: 'equip', itemName: '百辟刀', slotId: 'weapon' });
  assert.equal(rep.replaced, '横刀');
  opt = options(g.read(save.id));
  assert.equal(opt.equipment.equippedMap.weapon, '百辟刀');
  assert.equal(g.read(save.id).tables.items.find((r) => r.物品名称 === '横刀').状态, '在手');
  assert.equal(g.read(save.id).tables.items.find((r) => r.物品名称 === '百辟刀').状态, '已装备·武器');

  // 旧档缺省 meta.equipment 时按「随身装备」兼容回退
  const legacyTables = {
    items: [
      { row_id: 1, 物品名称: '圣火令', 数量: 1, 状态: '随身装备', 描述: '抵抗之弧信物' },
      { row_id: 2, 物品名称: '干粮与盐袋', 数量: 1, 状态: '随身装备', 描述: '口粮' },
    ],
  };
  const legacyRes = equipment.resolveEquipment(legacyTables, {});
  assert.equal(legacyRes.equippedMap.regalia, '圣火令');
  assert.equal(legacyRes.bonuses.勇武, 2);
  assert.equal(legacyRes.bonuses.谋略, 1);
  assert.equal(legacyRes.equippedCount, 1);
});

test('武藏无地庄园贵族：开局庄园创收月结、夺城保留设施与贵族专属委托榜', async (t) => {
  const g = new Game(folder(t));
  const save = g.create({ siteCode: 's_kyo' });
  const act = orders(g, save.id);

  const opt0 = options(g.read(save.id));
  assert.equal(save.role, 'lord');
  assert.equal(save.tables.domains.length, 0);
  assert.equal(opt0.residence.manor, true);
  assert.equal(opt0.residence.landlessManor, true);
  assert.equal(opt0.contractBoard.kind, 'landless_lord');
  assert.equal(opt0.contractBoard.lordBoardEnabled, true);
  assert.equal(opt0.contractBoard.mercenaryAllowed, false);
  assert(opt0.contractBoard.offers.length >= 3);

  // 无地庄园贵族不能承接雇佣兵差事
  await assert.rejects(act('accept', { jobId: 'merc_escort' }), /冒险者/);

  // 建造庄园创收设施（港区澡堂浴场，每级月税 +3 金），推进跨月后庄园收益入账
  await act('facility', {
    facilityId: 'port_bathhouse',
    targetSlot: 2,
    days: 2,
    confirmed: true,
    materials: '木石',
    foreman: '工匠',
  });
  await act('advance', { days: 3 });
  const afterBuilt = options(g.read(save.id));
  assert(afterBuilt.finance.manorTax >= 3, `预期庄园月收至少 3 金，实际 ${afterBuilt.finance.manorTax}`);
  assert.equal(afterBuilt.finance.tax, afterBuilt.finance.manorTax);

  const moneyBeforeMonth = Number(g.read(save.id).tables.stats[0].金钱);
  await act('advance', { days: 30 });
  const afterMonth = g.read(save.id);
  assert(afterMonth.lastSettlement, '跨月后应产生月结记录');
  assert(afterMonth.lastSettlement.manorTax >= 3);
  assert.equal(Number(afterMonth.tables.stats[0].金钱), moneyBeforeMonth + afterMonth.lastSettlement.net);

  // 刷新贵族委托：当月首次免费，第二次耗费 10 金，承接后写入委托表并防重复
  const boardBefore = options(g.read(save.id)).contractBoard;
  assert.equal(boardBefore.freeRefreshAvailable, true);
  const r1 = await act('contract_board', { mode: 'refresh' });
  assert.equal(r1.cost, 0);
  const goldBeforePaidRefresh = Number(g.read(save.id).tables.stats[0].金钱);
  const r2 = await act('contract_board', { mode: 'refresh' });
  assert.equal(r2.cost, 10);
  assert.equal(Number(g.read(save.id).tables.stats[0].金钱), goldBeforePaidRefresh - 10);

  const offer = options(g.read(save.id)).contractBoard.offers[0];
  const acc = await act('contract_board', { mode: 'accept', offerId: offer.id });
  assert.equal(acc.mode, 'accept');
  assert(g.read(save.id).tables.contracts.some((c) => c.委托号 === acc.dealCode && c.委托名 === offer.name));
  await assert.rejects(act('contract_board', { mode: 'accept', offerId: offer.id }), /已承接/);
});

test('有地领主地区治理委托、冒险者赏金分流与填表 AI 新增委托 contract_new', async (t) => {
  const g = new Game(folder(t));
  const lord = g.create();
  const adv = g.create({ role: 'adventurer', siteCode: 's_jinchang', wealthId: 'standard' });

  const lordOpt = options(lord);
  assert.equal(lordOpt.contractBoard.kind, 'landed_lord');
  assert.equal(lordOpt.contractBoard.lordBoardEnabled, true);
  assert.equal(lordOpt.contractBoard.mercenaryAllowed, false);

  const advOpt = options(adv);
  assert.equal(advOpt.contractBoard.kind, 'adventurer');
  assert.equal(advOpt.contractBoard.lordBoardEnabled, false);
  assert.equal(advOpt.contractBoard.mercenaryAllowed, true);
  await assert.rejects(
    g.action(adv.id, { key: 'adv-board', base: 0, type: 'contract_board', mode: 'refresh' }),
    /无地冒险者/
  );

  // 填表 AI 提议 contract_new 写入委托表并防同名重复
  const n = new Narrator(g);
  const d1 = n.begin(lord.id, { base: 0, input: '与城中老匠人定下修缮水闸之约' });
  const edited1 = n.edit(lord.id, d1.id, { version: 0, body: '老匠人恳请瓜州节度府出面修缮西渠水闸，事成奉上谢仪八十金。' });
  const extracted1 = await n.stage(lord.id, d1.id, { version: edited1.version, stage: 'extract' }, async () =>
    JSON.stringify({
      summary: '承接西渠水闸修缮',
      proposals: [
        {
          type: 'contract_new',
          name: '修缮西渠水闸',
          patron: '瓜州老匠人',
          terms: '调派工匠与木石修缮西渠水闸以保春灌',
          reward: '80 金',
          deadline: '半月内',
          evidence: '老匠人恳请瓜州节度府出面修缮西渠水闸，事成奉上谢仪八十金',
        },
      ],
    })
  );
  const committed1 = n.accept(lord.id, d1.id, { version: extracted1.version, approve: [0] });
  const row = g.read(lord.id).tables.contracts.find((c) => c.委托名 === '修缮西渠水闸');
  assert(row, 'contract_new 应写入委托表');
  assert.equal(row.委托人, '瓜州老匠人');
  assert.equal(row.报酬, '80 金');
  assert.equal(row.进度, '进行中');
  assert.equal(committed1.result.events[0].code, row.委托号);
});

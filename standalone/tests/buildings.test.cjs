const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Game } = require('../game.cjs');
const { options } = require('../actions.cjs');
const { persist } = require('../storage.cjs');
const { catalog, put } = require('../rules.cjs');
const buildings = require('../buildings.cjs');
const { context } = require('../context.cjs');

function fixture(t, config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-bldg-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const g = new Game(dir);
  const { id } = g.create(config);
  const read = () => g.read(id);
  const act = async (type, fields = {}) => {
    const base = read().revision;
    return (await g.action(id, { key: `bl-${base}-${type}-${Math.random().toString(36).slice(2, 6)}`, base, type, ...fields })).result;
  };
  const setGold = (gold) => {
    const st = read();
    st.tables.stats[0].金钱 = gold;
    g.withSave(id, (db) => persist(db, st.tables));
  };
  const mutate = (fn) => {
    const st = read();
    fn(st);
    g.withSave(id, (db) => {
      persist(db, st.tables);
      const row = db.prepare('SELECT revision, meta FROM log ORDER BY revision DESC LIMIT 1').get();
      const meta = JSON.parse(row.meta);
      if (st.neoforce !== undefined) meta.neoforce = st.neoforce;
      if (st.cityBuildings !== undefined) meta.cityBuildings = st.cityBuildings;
      db.prepare('UPDATE log SET meta = ? WHERE revision = ?').run(JSON.stringify(meta), row.revision);
    });
  };
  return { g, id, read, act, setGold, mutate };
}

test('115 城预置奇观与通用建筑底数完整性及旧档零漂移', (t) => {
  assert.ok(catalog.buildings, 'catalog 应挂载 buildings 预置摘要');
  assert.equal(catalog.buildings.generic.length, 6);
  assert.equal(catalog.buildings.specialCount, 67);
  assert.equal(catalog.buildings.siteSpecialCount, 53);
  assert.equal(Object.keys(catalog.buildings.siteMap).length, catalog.sites.length);

  // 典型原版 + 幻萌奇观核验
  assert.ok(catalog.buildings.siteMap.s_changan.specials.some((s) => s.name.includes('大雁塔') || s.name.includes('皇城')));
  assert.ok(catalog.buildings.siteMap.s_constantinople.specials.some((s) => s.name.includes('狄奥多西')));
  assert.ok(catalog.buildings.siteMap.s_mogao.specials.some((s) => s.name.includes('莫高窟')));

  // 新档零漂移：未增建前 domainTaxDelta / controlDelta / playerArmyMult 为基准值
  const { read } = fixture(t);
  const st = read();
  assert.equal(st.cityBuildings, undefined);
  assert.deepEqual(buildings.domainTaxDelta(st.tables, st, st.tables.domains[0]), { taxFlat: 0, taxPct: 0 });
  assert.equal(buildings.domainMonthlyControlDelta(st.tables, st, st.tables.domains[0].据点编号), 0);
  assert.equal(buildings.playerArmyMult(st.tables, st), 1);
  // 既有奇观（如长安/君士坦丁堡）在 siteDefenseBonus/siteSiegeResistMult 中直接生效
  assert.ok(buildings.siteDefenseBonus(st.tables, st, 's_constantinople') > 0);
  assert.ok(buildings.siteSiegeResistMult(st.tables, st, 's_constantinople') > 1);
});

test('直辖通用建筑建造/升级、沿海港口锁、奇观兴建、NEOFORCE 基建折扣与经济军事全联动', async (t) => {
  const { g, id, read, act, setGold, mutate } = fixture(t);
  setGold(2000);

  const opt0 = options(read());
  const dom0 = opt0.domains[0];
  const siteCode = read().tables.domains[0].据点编号;
  assert.ok(dom0.buildings && dom0.buildings.generic.length === 6);

  // 内陆直辖城（瓜州/晋昌）禁止建造港口卸货场
  const portItem = dom0.buildings.generic.find((x) => x.id === 'port');
  assert.equal(portItem.available, false);
  await assert.rejects(
    act('city_building', { rowId: dom0.rowId, siteCode, kind: 'generic', buildingId: 'port' }),
    /沿海/
  );

  // 1. 升级市场广场 -> 扣金、民心 +2、月税上升
  const marketBefore = dom0.buildings.generic.find((x) => x.id === 'market');
  const taxBefore = dom0.tax.total;
  const opBefore = Number(read().tables.domains[0].民众好感) || 0;
  const r1 = await act('city_building', { rowId: dom0.rowId, siteCode, kind: 'generic', buildingId: 'market' });
  assert.equal(r1.level, marketBefore.level + 1);
  assert.equal(r1.cost, marketBefore.nextCost);
  assert.equal(Number(read().tables.domains[0].民众好感), Math.min(100, opBefore + 2));
  const opt1 = options(read());
  assert.ok(opt1.domains[0].tax.total > taxBefore, '增建市场广场应提高本城月税');

  // 2. 升级宿营场地 -> 提高全军战力倍率与本城守城抗损
  const defBefore = buildings.siteDefenseBonus(read().tables, read(), siteCode);
  await act('city_building', { rowId: dom0.rowId, siteCode, kind: 'generic', buildingId: 'military' });
  assert.equal(buildings.playerArmyMult(read().tables, read()), 1.02);
  assert.ok(buildings.siteDefenseBonus(read().tables, read(), siteCode) > defBefore);

  // 3. 升级城墙/港区幕墙 -> 提高围城阻力与月初控制增量
  const siegeBefore = buildings.siteSiegeResistMult(read().tables, read(), siteCode);
  await act('city_building', { rowId: dom0.rowId, siteCode, kind: 'generic', buildingId: 'walls' });
  assert.ok(buildings.siteSiegeResistMult(read().tables, read(), siteCode) > siegeBefore);
  assert.ok(buildings.domainMonthlyControlDelta(read().tables, read(), siteCode) >= 1);

  // 4. 激活 NEOFORCE 基建许可 -> 建筑费用享 15% 折扣
  const guildRawCost = options(read()).domains[0].buildings.generic.find((x) => x.id === 'guild').rawCost;
  await act('neoforce', { mode: 'gift', id: 'gift_cash' });
  mutate((stNf) => {
    stNf.neoforce.crystals = 100;
  });
  await act('neoforce', { mode: 'boon', id: 'boon_base_infra' });
  const guildDisc = options(read()).domains[0].buildings.generic.find((x) => x.id === 'guild');
  assert.equal(guildDisc.discountPct, 15);
  assert.equal(guildDisc.nextCost, Math.round((guildRawCost * 85) / 100));
  const rGuild = await act('city_building', { rowId: dom0.rowId, siteCode, kind: 'generic', buildingId: 'guild' });
  assert.equal(rGuild.cost, guildDisc.nextCost);
  assert.equal(rGuild.discountPct, 15);

  // 5. 验证上下文注入 playerBuiltDomains
  const ctx = g.withSave(id, (db) => context(db, read(), { kind: 'turn', input: '巡视城邑营造' }));
  assert.ok(ctx.buildings && ctx.buildings.playerBuiltDomains?.length >= 1);
});

test('沿海直辖城可建港口并增加守城存粮；可兴建特殊奇观槽位落成后写入据点总表', async (t) => {
  // 1. 选大凤（仰光 s_dagon，沿海且 867 既有大金塔奇观）验证沿海港口建造与既有奇观防重复
  const { g, id, read, act, setGold } = fixture(t, { role: 'lord', siteCode: 's_dagon' });
  setGold(2500);

  const domDagon = options(read()).domains.find((d) => d.buildings.siteCode === 's_dagon');
  assert.ok(domDagon, '应以仰光为直辖领地');

  // 沿海城可建港口并增加存粮 +15 日
  const supplyBefore = buildings.siteSupplyBonus(read().tables, read(), 's_dagon');
  const rPort = await act('city_building', { rowId: domDagon.rowId, siteCode: 's_dagon', kind: 'generic', buildingId: 'port' });
  assert.ok(rPort.level >= 1);
  assert.equal(buildings.siteSupplyBonus(read().tables, read(), 's_dagon'), supplyBefore + 15);

  // 867 既有奇观不可重复兴建
  await assert.rejects(
    act('city_building', { rowId: domDagon.rowId, siteCode: 's_dagon', kind: 'special', buildingId: 'hm_shwedagon_pagoda_01' }),
    /既有/
  );

  // 2. 选一处带可兴建特殊奇观槽位（status=slot）的据点并纳入直辖，验证兴建奇观、写入据点总表与防重复
  const slotSite = Object.entries(buildings.SITE_SPECIALS).find(([code, arr]) =>
    arr.some((x) => x.status === 'slot')
  );
  assert.ok(slotSite, '应存在含可建奇观槽位的据点');
  const [targetCode, entries] = slotSite;
  const slotEntry = entries.find((x) => x.status === 'slot');
  const siteMeta = catalog.sites.find((s) => s.code === targetCode);
  const stMut = read();
  put(stMut.tables, '领地税账表', 0, {
    领地名: siteMeta.name,
    据点编号: targetCode,
    领地规模: 2,
    繁荣度: siteMeta.pros || 3,
    建筑日税加成: 0,
    控制力: 80,
    民众好感: 10,
    日税折算: 0,
    已结日期: '0867-01-01',
    收支凭据: '测试直辖封册',
  });
  g.withSave(id, (db) => persist(db, stMut.tables));
  const domSlot = options(read()).domains.find((d) => d.buildings.siteCode === targetCode);
  assert.ok(domSlot, `应将 ${targetCode} 纳入直辖领地`);

  // 兴建可建奇观槽位 -> 落成、写入据点总表特殊建筑、不可重复兴建
  const rSp = await act('city_building', { rowId: domSlot.rowId, siteCode: targetCode, kind: 'special', buildingId: slotEntry.id });
  assert.equal(rSp.kind, 'special');
  const sh = read().tables.strongholds.find((s) => s.据点编号 === targetCode);
  assert.ok(String(sh.特殊建筑 || '').includes(rSp.name), '奇观落成后应写入据点总表.特殊建筑');
  await assert.rejects(
    act('city_building', { rowId: domSlot.rowId, siteCode: targetCode, kind: 'special', buildingId: slotEntry.id }),
    /已由你主持建成/
  );
});

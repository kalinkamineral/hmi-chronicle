'use strict';
const { catalog, locations, locationRow, need, strategy } = require('./rules.cjs');
const commerce = require('./commerce.cjs');
const laws = require('./laws.cjs');
const vassals = require('./vassals.cjs');
const battle = require('./battle.cjs');
const roadsData = require('./content/roads.json');
const neoforce = require('./neoforce.cjs');
const buildings = require('./buildings.cjs');

// 保护期截止至 0868-03-01：避免 0867 开局首年与 12 个月远征单测受到随机袭扰干扰。
const DEFAULT_GRACE_UNTIL = '0868-03-01';
const ASSIST_NPC_COST = 50;

const DEEPSEA_FLAGSHIPS = [
  '深海栖姬 · 苍潮旗舰',
  '深海战列栖姬 · 黑潮',
  '深海空母栖姬 · 幽雾',
  '港湾栖姬 · 蚀礁',
  '北方栖姬 · 霜涛',
  '深海双子栖姬 · 涡流',
];

const DEEPSEA_UNITS = [
  {
    key: 'deepsea_skirmisher',
    name: '深海掠夺者',
    category: '散兵',
    atk: 46,
    def: 34,
    counters: ['重步兵'],
    aridWeak: true,
    siege: 0,
    modArt: { mod: '2224124758', path: 'gfx/interface/illustrations/men_at_arms_big/deepsea_skirmisher.dds' },
    note: '这些来自深海的邪物会像狂犬一样向陆地生物发起攻势，但是在干旱地形非常脆弱。',
  },
  {
    key: 'deepsea_light_cavalry',
    name: '深海掠夺者骑手',
    category: '轻骑兵',
    atk: 58,
    def: 36,
    counters: ['弓箭手', '散兵'],
    aridWeak: true,
    siege: 0,
    modArt: { mod: '2224124758', path: 'gfx/interface/illustrations/men_at_arms_big/deepsea_light_cavalry.dds' },
    note: '这些深海造物骑乘着奇怪的生物撕裂凡人的阵线，但是在干旱地形非常脆弱。',
  },
  {
    key: 'deepsea_dragoner',
    name: '近卫海龙骑士',
    category: '重骑兵',
    atk: 94,
    def: 54,
    counters: ['重步兵', '弓箭手'],
    aridWeak: false,
    siege: 0.25,
    modArt: { mod: '2224124758', path: 'gfx/interface/illustrations/men_at_arms_big/deepsea_dragoner.dds' },
    note: '这些骑士具备高等智慧，并且她们的坐骑更加致命，还可以对人类的城墙发起攻击。',
  },
  {
    key: 'deepsea_air_squad',
    name: '深海航空队',
    category: '攻城器械',
    atk: 72,
    def: 32,
    counters: ['重步兵', '长枪兵'],
    aridWeak: true,
    siege: 0.35,
    modArt: { mod: '2224124758', path: 'gfx/interface/illustrations/men_at_arms_big/deepsea_air_squad.dds' },
    note: '这些深海邪祟可以召唤小型机械造物骚扰陆地和城墙上的敌人，但是在干旱地形非常脆弱。',
  },
  {
    key: 'deepsea_kamikaze',
    name: 'Kamikaze',
    category: '攻城器械',
    atk: 64,
    def: 76,
    counters: ['城防'],
    aridWeak: false,
    siege: 0.45,
    modArt: { mod: '2224124758', path: 'gfx/interface/illustrations/men_at_arms_big/deepsea_kamikaze.dds' },
    note: '这些诡异的巨大移动装置可以向阵地和城墙发射小型自杀式袭击生物，并且本体异常坚韧。',
  },
];

const SEA_CODES = new Set();
for (let i = 0; i < (roadsData.roads || []).length; i += 1) {
  const [a, b, type] = roadsData.roads[i];
  const bio = roadsData.details?.biomes?.[i] || type || '';
  if (type === 'sea' || bio === 'sea') {
    SEA_CODES.add(a);
    SEA_CODES.add(b);
  }
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function isCoastal(code) {
  return SEA_CODES.has(code);
}

function inferSiteTerrain(code, site) {
  const loc = locations.get(code);
  if (['河西走廊', '草原与西域'].includes(loc?.majorRegion)) return '戈壁';
  if (['两河黎凡特与北非', '波斯与河中'].includes(loc?.majorRegion) && !isCoastal(code)) return '沙漠';
  if (site?.据点类型 === '堡垒') return '山地';
  return '城防';
}

function ensureDeepsea(meta) {
  if (!meta.deepsea || typeof meta.deepsea !== 'object') {
    meta.deepsea = {
      enabled: true,
      graceUntil: DEFAULT_GRACE_UNTIL,
      nextCheckMonth: '',
      npcRaids: [],
      ruins: {},
      history: [],
    };
  }
  if (meta.deepsea.enabled === undefined) meta.deepsea.enabled = true;
  if (!meta.deepsea.graceUntil) meta.deepsea.graceUntil = DEFAULT_GRACE_UNTIL;
  if (!Array.isArray(meta.deepsea.npcRaids)) meta.deepsea.npcRaids = [];
  if (!meta.deepsea.ruins || typeof meta.deepsea.ruins !== 'object') meta.deepsea.ruins = {};
  if (!Array.isArray(meta.deepsea.history)) meta.deepsea.history = [];
  if (!Array.isArray(meta.defensiveSieges)) meta.defensiveSieges = [];
  return meta.deepsea;
}

function buildDeepseaForce(terrain = '城防', severity = 'mid', fleetName = '深海袭扰舰队') {
  const arid = terrain === '沙漠' || terrain === '戈壁';
  const mult = arid ? 0.7 : 1;
  const comp =
    severity === 'high'
      ? [
          [0, 2],
          [2, 2],
          [3, 1],
          [4, 1],
        ]
      : severity === 'low'
        ? [
            [0, 2],
            [1, 1],
          ]
        : [
            [0, 2],
            [1, 1],
            [2, 1],
            [3, 1],
          ];
  return comp.map(([idx, squads], i) => {
    const tpl = DEEPSEA_UNITS[idx];
    const factor = tpl.aridWeak ? mult : 1;
    const atk = Math.max(12, Math.round(tpl.atk * factor));
    const def = Math.max(12, Math.round(tpl.def * factor));
    const hpPerSquad = Math.max(48, def * 2 + 28);
    return {
      id: 'ds_' + i,
      key: tpl.key,
      name: `${tpl.name}`,
      fleetName,
      category: tpl.category,
      squads,
      origSquads: squads,
      atk,
      def,
      counters: tpl.counters.slice(),
      hpPerSquad,
      hp: hpPerSquad * squads,
      maxHp: hpPerSquad * squads,
      terrain,
      aridWeak: tpl.aridWeak,
    };
  });
}

function startDefensiveSiege(tables, meta, siteCode, opts = {}) {
  ensureDeepsea(meta);
  const site = locationRow(tables, siteCode);
  need(site, '未知防守据点');
  const active = meta.defensiveSieges.find((s) => !s.resolved && s.siteCode === siteCode);
  if (active) return active;
  const date = String(opts.date || tables.global?.[0]?.当前时间 || '0867-01-01').slice(0, 10);
  const source = opts.source || 'deepsea';
  const terrain = opts.terrain || inferSiteTerrain(siteCode, site);
  const severity = opts.severity || (isCoastal(siteCode) ? 'mid' : 'low');
  const flagship =
    opts.attackerName ||
    (source === 'deepsea'
      ? DEEPSEA_FLAGSHIPS[(meta.deepsea.history.length + meta.defensiveSieges.length) % DEEPSEA_FLAGSHIPS.length]
      : `${site.据点名称}围城敌军`);
  const enemyUnits = opts.enemyUnits || buildDeepseaForce(terrain, severity, flagship);
  const isFort = site.据点类型 === '堡垒' || site.据点类型 === '关隘';
  const isPort = commerce.system(site) === '港区制';
  const baseSupply = (isFort ? 160 : site.据点类型 === '城市' ? 140 : 110) + buildings.siteSupplyBonus(tables, meta, siteCode);
  const id = `def_${siteCode}_${date.replaceAll('-', '')}_${meta.defensiveSieges.length + 1}`;
  const siege = {
    id,
    source,
    siteCode,
    siteName: site.据点名称,
    attackerName: flagship,
    terrain,
    severity,
    coastal: isCoastal(siteCode),
    isPort,
    startedAt: date,
    wallIntegrity: 100,
    garrisonMorale: 100,
    supplyDays: baseSupply,
    maxSupplyDays: baseSupply,
    monthsUnderSiege: 0,
    pressurePerMonth: severity === 'high' ? 20 : severity === 'mid' ? 15 : 11,
    enemyUnits,
    resolved: false,
    outcome: '',
    log: [
      `${date}：${flagship}兵临${site.据点名称}城下（${terrain}），${
        terrain === '戈壁' || terrain === '沙漠' ? '干旱地形令深海掠夺部队战力受抑，' : ''
      }守军闭门固守，存粮约可支 ${baseSupply} 日。`,
    ],
  };
  meta.defensiveSieges.push(siege);
  return siege;
}

function leviathanEvent(siteName, attackerName) {
  return {
    id: 'deepsea_invasion.1001',
    kind: 'deepsea',
    kicker: '深海入侵 · 利维坦之怒',
    title: `利维坦之怒 · ${siteName}陷落`,
    paragraphs: [
      `当地已经陷入一片火海，来自深海的恶魔造物开始大举进入${siteName}城塞内，${attackerName}正威严地审视着自己的战利品，附近游弋的深海也开始向其聚集。这对于凡人来说意味着什么呢？`,
      '当地地产遭到重创，已被标为「深海废墟」。待局势稳住后，可在「任务与委托 → 决议」中颁行《重建废墟地产》恢复地方机构。',
    ],
    confirmLabel: '继续……杀灭……',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/super_union_fleet.dds' },
    badge: `${siteName} · 深海废墟`,
  };
}

function successfulResistanceEvent(siteName, attackerName, reward) {
  return {
    id: 'deepsea_invasion.1002',
    kind: 'deepsea',
    kicker: '深海入侵 · 成功的抵抗',
    title: `成功的抵抗 · ${siteName}解围`,
    paragraphs: [
      `这些深海来的恶魔无法战胜我们强大的战士，${attackerName}在${siteName}城下受挫，现在已经开始仓皇逃窜。虽然战争令人头疼，但是这些怪物还是留下了些好东西的。`,
      `战后清点缴获，入账战利品 +${reward} 金，当地军民士气大振。`,
    ],
    confirmLabel: '把值钱的东西都清点下。',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/super_union_fleet.dds' },
    badge: `${siteName}解围 · +${reward} 金`,
  };
}

function markSiteRuined(tables, meta, siege, date) {
  const siteRow = (tables.strongholds || []).find((s) => s.据点编号 === siege.siteCode);
  const prevPros = Math.max(0, Number(siteRow?.繁荣度) || 0);
  if (siteRow) siteRow.繁荣度 = Math.max(0, prevPros - 2);
  const dom = (tables.domains || []).find((d) => d.据点编号 === siege.siteCode);
  if (dom) {
    dom.繁荣度 = siteRow ? siteRow.繁荣度 : Math.max(0, (Number(dom.繁荣度) || 0) - 2);
    dom.民众好感 = clamp((Number(dom.民众好感) || 0) - 18, -100, 100);
    dom.控制力 = clamp((Number(dom.控制力) || 0) - 25, 0, 100);
  }
  meta.deepsea.ruins[siege.siteCode] = {
    siteCode: siege.siteCode,
    siteName: siege.siteName,
    date,
    attackerName: siege.attackerName,
    prevProsperity: prevPros,
  };
  siege.resolved = true;
  siege.outcome = 'fallen';
  siege.log.push(`${date}：城垣失守，${siege.attackerName}洗劫${siege.siteName}后退往外海，当地沦为废墟。`);
  meta.deepsea.history.unshift({
    date,
    kind: 'player_fall',
    siteCode: siege.siteCode,
    siteName: siege.siteName,
    attackerName: siege.attackerName,
    summary: `${siege.siteName}在${siege.attackerName}围攻下沦为废墟，需颁行「重建废墟地产」。`,
  });
  meta.deepsea.history = meta.deepsea.history.slice(0, 16);
  return leviathanEvent(siege.siteName, siege.attackerName);
}

function resolveSiegeVictory(tables, meta, siege, date, modeLabel = '击退') {
  siege.resolved = true;
  siege.outcome = 'repelled';
  const reward = siege.severity === 'high' ? 85 : siege.severity === 'mid' ? 60 : 40;
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const statRow = (tables.stats || []).find((r) => r.角色姓名 === heroName);
  if (statRow) statRow.金钱 = (Number(statRow.金钱) || 0) + reward;
  const dom = (tables.domains || []).find((d) => d.据点编号 === siege.siteCode);
  if (dom) {
    dom.民众好感 = clamp((Number(dom.民众好感) || 0) + 6, -100, 100);
    dom.控制力 = clamp((Number(dom.控制力) || 0) + 6, 0, 100);
  }
  siege.log.push(`${date}：${modeLabel}${siege.attackerName}，${siege.siteName}解围，清点战利品 +${reward} 金。`);
  meta.deepsea.history.unshift({
    date,
    kind: 'player_win',
    siteCode: siege.siteCode,
    siteName: siege.siteName,
    attackerName: siege.attackerName,
    summary: `${siege.siteName}守军${modeLabel}${siege.attackerName}，缴获 ${reward} 金。`,
  });
  meta.deepsea.history = meta.deepsea.history.slice(0, 16);
  return { reward, event: siege.source === 'deepsea' ? successfulResistanceEvent(siege.siteName, siege.attackerName, reward) : null };
}

function playerDefenseHoldings(tables, meta) {
  const list = [];
  for (const d of tables.domains || []) {
    list.push({ code: d.据点编号, name: d.领地名, direct: true, coastal: isCoastal(d.据点编号) });
  }
  for (const v of meta.vassals || []) {
    const site = locationRow(tables, v.code);
    if (site) list.push({ code: v.code, name: site.据点名称, direct: false, coastal: isCoastal(v.code) });
  }
  return list;
}

function npcShipgirlTargets(tables, meta) {
  const owned = new Set((tables.domains || []).map((d) => d.据点编号));
  for (const v of meta.vassals || []) owned.add(v.code);
  const me = commerce.playerOwner(tables, meta);
  return catalog.sites
    .filter((s) => {
      if (owned.has(s.code)) return false;
      const row = locationRow(tables, s.code);
      if (!row || row.直属领主 === me) return false;
      return Boolean(s.shipgirl || /〔hm_/.test(row.直属领主 || ''));
    })
    .map((s) => {
      const row = locationRow(tables, s.code);
      const lord = (row?.直属领主 || s.shipgirl || '').split('〔')[0];
      return { code: s.code, name: s.name, lord, coastal: isCoastal(s.code), region: s.majorRegion };
    });
}

function spawnNpcRaid(tables, meta, date, preferredCode = '') {
  ensureDeepsea(meta);
  const activeCodes = new Set(meta.deepsea.npcRaids.map((r) => r.siteCode));
  const candidates = npcShipgirlTargets(tables, meta).filter((t) => !activeCodes.has(t.code));
  if (!candidates.length) return null;
  let pick = preferredCode ? candidates.find((c) => c.code === preferredCode) : null;
  if (!pick) {
    const coastal = candidates.filter((c) => c.coastal);
    const pool = coastal.length && Math.random() < 0.72 ? coastal : candidates;
    pick = pool[Math.floor(Math.random() * pool.length)];
  }
  const flagship = DEEPSEA_FLAGSHIPS[(meta.deepsea.history.length + meta.deepsea.npcRaids.length) % DEEPSEA_FLAGSHIPS.length];
  const raid = {
    id: `npc_ds_${pick.code}_${date.replaceAll('-', '')}`,
    siteCode: pick.code,
    siteName: pick.name,
    lordName: pick.lord,
    region: pick.region,
    coastal: pick.coastal,
    attackerName: flagship,
    startedAt: date,
    monthsLeft: 3,
    pressure: pick.coastal ? 62 : 48,
    assisted: false,
  };
  meta.deepsea.npcRaids.push(raid);
  meta.deepsea.history.unshift({
    date,
    kind: 'npc_alert',
    siteCode: pick.code,
    siteName: pick.name,
    attackerName: flagship,
    summary: `${pick.lord}治下的${pick.name}遭到${flagship}袭扰，沿岸戒严。`,
  });
  meta.deepsea.history = meta.deepsea.history.slice(0, 16);
  return raid;
}

function tickMonthly(tables, meta, dateStr) {
  const ds = ensureDeepsea(meta);
  const date = String(dateStr || '').slice(0, 10);
  const notes = [];
  const storyEvents = [];
  const lawMods = laws.lawModifiers(meta);
  const nfMods = neoforce.neoforceModifiers(meta, tables);
  const hasFortressArtillery = (tables.facilities || []).some((f) => f.设施名 === '要塞炮台' && f.设施状态 === '在用');

  // 1. 推进现有玩家持久守城战
  for (const siege of meta.defensiveSieges) {
    if (siege.resolved) continue;
    siege.monthsUnderSiege = (siege.monthsUnderSiege || 0) + 1;
    const enemySquads = (siege.enemyUnits || []).reduce((n, u) => n + (Number(u.squads) || 0), 0);
    if (enemySquads <= 0) {
      const win = resolveSiegeVictory(tables, meta, siege, date, '耗退');
      if (win.event) storyEvents.push(win.event);
      notes.push(`${siege.siteName}围城敌军耗尽退去（+${win.reward} 金）`);
      continue;
    }
    const bldgDef = buildings.siteDefenseBonus(tables, meta, siege.siteCode);
    const defenseMitigation = 1 + (lawMods.defenseBonus || 0) + (nfMods.defenseBonus || 0) + bldgDef + (hasFortressArtillery ? 0.15 : 0) + (siege.isPort ? 0.1 : 0);
    const rawWallDrop = Math.max(4, Math.round(((siege.pressurePerMonth || 14) + enemySquads * 2) / defenseMitigation));
    const supplyDrop = Math.max(18, Math.round(30 / (1 + (lawMods.defenseBonus || 0) * 0.5)));
    const moraleDrop = Math.max(4, Math.round((siege.supplyDays <= 30 ? 18 : 9) / defenseMitigation));
    siege.wallIntegrity = clamp(siege.wallIntegrity - rawWallDrop, 0, 100);
    siege.supplyDays = Math.max(0, siege.supplyDays - supplyDrop);
    siege.garrisonMorale = clamp(siege.garrisonMorale - moraleDrop, 0, 100);
    siege.log.push(
      `${date}（第 ${siege.monthsUnderSiege} 月）：城防 -${rawWallDrop}（余 ${siege.wallIntegrity}%），士气 -${moraleDrop}（余 ${siege.garrisonMorale}%），存粮余 ${siege.supplyDays} 日。`
    );
    siege.log = siege.log.slice(-10);
    if (siege.wallIntegrity <= 0 || (siege.supplyDays <= 0 && siege.garrisonMorale <= 10)) {
      const ev = markSiteRuined(tables, meta, siege, date);
      storyEvents.push(ev);
      notes.push(`${siege.siteName}城防告破，遭${siege.attackerName}洗劫`);
    } else {
      notes.push(`${siege.siteName}守城第 ${siege.monthsUnderSiege} 月（城防 ${siege.wallIntegrity}% / 存粮 ${siege.supplyDays} 日）`);
    }
  }

  // 2. 推进 NPC 舰娘势力深海战况
  const keptNpc = [];
  for (const raid of ds.npcRaids) {
    raid.monthsLeft = (raid.monthsLeft || 1) - 1;
    if (raid.monthsLeft <= 0) {
      const repelled = raid.assisted || Math.random() < 0.75;
      const summary = repelled
        ? `${raid.lordName}击退了进犯${raid.siteName}的${raid.attackerName}${raid.assisted ? '（得你驰援）' : ''}。`
        : `${raid.siteName}外港在${raid.attackerName}袭扰下受损，${raid.lordName}正组织重整。`;
      ds.history.unshift({ date, kind: repelled ? 'npc_win' : 'npc_damage', siteCode: raid.siteCode, siteName: raid.siteName, attackerName: raid.attackerName, summary });
      ds.history = ds.history.slice(0, 16);
      notes.push(summary);
    } else {
      keptNpc.push(raid);
    }
  }
  ds.npcRaids = keptNpc;

  // 3. 保护期之后按月随机判定新的深海袭扰
  const monthKey = date.slice(0, 7);
  if (ds.enabled && date >= ds.graceUntil && ds.nextCheckMonth !== monthKey) {
    ds.nextCheckMonth = monthKey;
    const activePlayerSieges = meta.defensiveSieges.filter((s) => !s.resolved);
    const holdings = playerDefenseHoldings(tables, meta);
    const roll = Math.random();
    if (holdings.length && !activePlayerSieges.length && roll < 0.14) {
      const coastal = holdings.filter((h) => h.coastal);
      const pool = coastal.length ? coastal : holdings;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      const siege = startDefensiveSiege(tables, meta, pick.code, { date, source: 'deepsea' });
      notes.push(`深海警报：${siege.attackerName}突袭${siege.siteName}，已进入持久守城状态`);
    } else if (ds.npcRaids.length < 3 && roll < 0.34) {
      const raid = spawnNpcRaid(tables, meta, date);
      if (raid) notes.push(`世界急报：${raid.lordName}治下${raid.siteName}遭遇${raid.attackerName}袭扰`);
    }
  }

  return { notes, storyEvents };
}

function handleDefenseAction(tables, meta, a, { read }) {
  ensureDeepsea(meta);
  need(!meta.battle, '当前尚有未结束的战斗');
  const siege = meta.defensiveSieges.find((s) => !s.resolved && s.id === a.siegeId) || meta.defensiveSieges.find((s) => !s.resolved);
  need(siege, '当前没有进行中的守城战');
  const mode = String(a.mode || '').trim();
  const date = String(tables.global?.[0]?.当前时间 || '0867-01-01').slice(0, 10);
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const statRow = (tables.stats || []).find((r) => r.角色姓名 === heroName);
  need(statRow, '主角账目缺失');
  const money = Number(statRow.金钱) || 0;
  const lawMods = laws.lawModifiers(meta);

  if (mode === 'fortify') {
    const cost = 25;
    need(money >= cost, `金币不足，加固城防与补粮需 ${cost} 金`);
    statRow.金钱 = money - cost;
    const wallGain = Math.round(18 * (1 + (lawMods.defenseBonus || 0)));
    const supplyGain = 45;
    siege.wallIntegrity = clamp(siege.wallIntegrity + wallGain, 0, 100);
    siege.supplyDays = Math.min(siege.maxSupplyDays + 60, siege.supplyDays + supplyGain);
    siege.garrisonMorale = clamp(siege.garrisonMorale + 10, 0, 100);
    siege.log.push(`${date}：抢修城垛并补充粮草（-${cost} 金），城防 +${wallGain}%、存粮 +${supplyGain} 日、士气 +10%。`);
    return {
      siegeId: siege.id,
      mode,
      cost,
      nextMoney: statRow.金钱,
      siege,
      message: `${siege.siteName}抢修城防与补粮（-${cost} 金）：城防 ${siege.wallIntegrity}% · 士气 ${siege.garrisonMorale}% · 存粮 ${siege.supplyDays} 日。`,
    };
  }

  if (mode === 'artillery') {
    const cost = 35;
    need(money >= cost, `金币不足，城头炮击消耗弹药 ${cost} 金`);
    statRow.金钱 = money - cost;
    const targetUnit = (siege.enemyUnits || []).find((u) => u.squads > 0);
    let lossMsg = '压制敌方攻城阵地';
    if (targetUnit) {
      const dmg = Math.round(targetUnit.hpPerSquad * (0.75 * (lawMods.siegeMult || 1)));
      targetUnit.hp = Math.max(0, targetUnit.hp - dmg);
      const nextSq = targetUnit.hp <= 0 ? 0 : Math.ceil(targetUnit.hp / targetUnit.hpPerSquad);
      const lost = targetUnit.squads - nextSq;
      targetUnit.squads = nextSq;
      lossMsg = lost > 0 ? `轰毁${targetUnit.name} ${lost} 队` : `重创${targetUnit.name}（余血 ${targetUnit.hp}）`;
    }
    siege.garrisonMorale = clamp(siege.garrisonMorale + 6, 0, 100);
    const leftSquads = (siege.enemyUnits || []).reduce((n, u) => n + (Number(u.squads) || 0), 0);
    if (leftSquads <= 0) {
      const win = resolveSiegeVictory(tables, meta, siege, date, '炮击轰退');
      return {
        siegeId: siege.id,
        mode,
        cost,
        reward: win.reward,
        storyEvents: win.event ? [win.event] : [],
        message: `${siege.siteName}城防炮火齐射（-${cost} 金），${lossMsg}，彻底击溃${siege.attackerName}，缴获 +${win.reward} 金！`,
      };
    }
    siege.log.push(`${date}：城头火炮反击（-${cost} 金），${lossMsg}，城外敌军尚余 ${leftSquads} 队。`);
    return {
      siegeId: siege.id,
      mode,
      cost,
      nextMoney: statRow.金钱,
      siege,
      message: `${siege.siteName}炮击反制（-${cost} 金）：${lossMsg}，城外敌军尚余 ${leftSquads} 队。`,
    };
  }

  if (mode === 'sally' || mode === 'relieve') {
    const snapshot = read();
    // 允许以驻守或参战的常备军（无常备军则以城防卫队）迎击围城敌军
    const regs = snapshot.byKey.regiments || [];
    const availableRegs = regs.filter((r) => ['参战', '驻守'].includes(r.状态) && Number(r.队数) > 0);
    need(availableRegs.length > 0, '当前无可用守城或参战兵团，请先募兵、征召封臣军，或改用城头炮击/加固守城');
    const hasDeployed = regs.some((r) => r.状态 === '参战' && Number(r.队数) > 0);
    if (!hasDeployed) {
      regs.forEach((r) => {
        if (r.状态 === '驻守' && Number(r.队数) > 0) r.状态 = '参战';
      });
      (tables.regiments || []).forEach((r) => {
        if (r.状态 === '驻守' && Number(r.队数) > 0) r.状态 = '参战';
      });
    }
    const opposition = (siege.enemyUnits || []).filter((u) => u.squads > 0);
    need(opposition.length > 0, '城外敌军已溃散');
    battle.begin(
      snapshot,
      meta,
      {
        terrain: siege.terrain === '城防' ? '城防' : siege.terrain,
        tier: siege.severity,
        enemyName: siege.attackerName,
        practice: false,
      },
      opposition
    );
    meta.battle.source = 'defense_sally';
    meta.battle.defenseSiegeId = siege.id;
    meta.battle.location = siege.siteName;
    // 守城出击或外围驰援依托城墙掩护，提高我方承伤防护。
    meta.battle.wall = 1;
    if (siege.wallIntegrity >= 50) {
      meta.battle.army = Number((meta.battle.army * (1 + 0.1 + (lawMods.defenseBonus || 0) * 0.5)).toFixed(4));
    }
    tables.global[0].全局状态 = `${siege.siteName} · ${mode === 'sally' ? '出城反击' : '驰援解围'}`;
    return {
      status: 'fighting',
      siegeId: siege.id,
      mode,
      message: `${siege.siteName}展开${mode === 'sally' ? '出城反击战' : '外围解围战'}，迎击${siege.attackerName}，请指挥战阵！`,
    };
  }

  if (mode === 'negotiate') {
    need(siege.source !== 'deepsea', '深海蜂群拒绝与陆地生灵议和，唯有以战击退');
    const cost = 75;
    need(money >= cost, `议和退兵需犒军银 ${cost} 金`);
    statRow.金钱 = money - cost;
    siege.resolved = true;
    siege.outcome = 'negotiated';
    siege.log.push(`${date}：议和退兵（-${cost} 金），${siege.attackerName}撤围离去。`);
    return {
      siegeId: siege.id,
      mode,
      cost,
      nextMoney: statRow.金钱,
      message: `支付 ${cost} 金议和退兵，${siege.siteName}之围暂解。`,
    };
  }

  need(false, '未知的守城指令');
}

function settleDefenseBattle(tables, meta, result) {
  ensureDeepsea(meta);
  const siegeId = result.finalBattle?.defenseSiegeId || meta._lastDefenseSiegeId;
  const siege = meta.defensiveSieges.find((s) => s.id === siegeId && !s.resolved) || meta.defensiveSieges.find((s) => !s.resolved);
  if (!siege) return result;
  const date = String(tables.global?.[0]?.当前时间 || '0867-01-01').slice(0, 10);
  const survivors = (result.finalBattle?.enemyUnits || [])
    .filter((u) => u.squads > 0)
    .map((u) => ({ ...u, origSquads: u.squads, maxHp: u.hpPerSquad * u.squads }));
  siege.enemyUnits = survivors;
  if (result.status === 'win' || !survivors.length) {
    const win = resolveSiegeVictory(tables, meta, siege, date, '正面击溃');
    result.reward = win.reward;
    if (win.event) result.storyEvents = [...(result.storyEvents || []), win.event];
    tables.global[0].全局状态 = `${siege.siteName} · 解围`;
    result.message += `；${siege.siteName}成功击退${siege.attackerName}，清点战利品 +${win.reward} 金`;
  } else {
    siege.garrisonMorale = clamp(siege.garrisonMorale - 14, 0, 100);
    siege.log.push(`${date}：出城反击受挫，守军退回城内固守（城外敌军尚余 ${survivors.reduce((n, u) => n + u.squads, 0)} 队）。`);
    tables.global[0].全局状态 = `${siege.siteName} · 守城拉锯`;
    result.message += `；出击未能彻底解围，守军退回${siege.siteName}继续固守`;
  }
  return result;
}

function handleDeepseaAction(tables, meta, a) {
  const ds = ensureDeepsea(meta);
  const mode = String(a.mode || '').trim();
  const date = String(tables.global?.[0]?.当前时间 || '0867-01-01').slice(0, 10);

  if (mode === 'toggle') {
    ds.enabled = !ds.enabled;
    return {
      enabled: ds.enabled,
      message: ds.enabled
        ? '已开启深海入侵威胁：世界各地港口与领地将随机遭遇深海袭扰。'
        : '已关闭深海入侵：深海舰队只存在于母亲吓唬孩子的童话里。',
    };
  }

  if (mode === 'trigger_raid') {
    if (a.target === 'npc') {
      const raid = spawnNpcRaid(tables, meta, date, a.siteCode || '');
      need(raid, '当前没有可供触发的友方舰娘领地');
      return {
        raid,
        message: `深海急报：${raid.lordName}治下的${raid.siteName}遭到${raid.attackerName}突袭！`,
      };
    }
    const holdings = playerDefenseHoldings(tables, meta);
    need(holdings.length > 0, '当前没有可控领地，无法触发守城深海袭扰');
    const target = a.siteCode ? holdings.find((h) => h.code === a.siteCode) : holdings.find((h) => h.coastal) || holdings[0];
    need(target, '指定据点不在你可控领地之内');
    const siege = startDefensiveSiege(tables, meta, target.code, {
      date,
      source: 'deepsea',
      severity: a.severity || 'mid',
    });
    ds.history.unshift({
      date,
      kind: 'player_alert',
      siteCode: siege.siteCode,
      siteName: siege.siteName,
      attackerName: siege.attackerName,
      summary: `${siege.attackerName}兵临${siege.siteName}城下，持久守城战开启。`,
    });
    ds.history = ds.history.slice(0, 16);
    return {
      siege,
      message: `深海警报：${siege.attackerName}突袭${siege.siteName}（${siege.terrain}），已进入持久守城状态！`,
    };
  }

  if (mode === 'assist_npc') {
    const raid = ds.npcRaids.find((r) => r.id === a.raidId && !r.assisted);
    need(raid, '未找到可驰援的深海战区');
    const heroName = tables.protagonist?.[0]?.姓名 || '';
    const statRow = (tables.stats || []).find((r) => r.角色姓名 === heroName);
    need(statRow && Number(statRow.金钱) >= ASSIST_NPC_COST, `驰援军资不足，需 ${ASSIST_NPC_COST} 金`);
    statRow.金钱 = Number(statRow.金钱) - ASSIST_NPC_COST;
    raid.assisted = true;
    raid.monthsLeft = 1;
    const lordStat = (tables.stats || []).find((r) => r.角色姓名 === raid.lordName);
    if (lordStat) {
      lordStat.好感度 = clamp((Number(lordStat.好感度) || 0) + 12, 0, 100);
      lordStat.信任度 = clamp((Number(lordStat.信任度) || 0) + 10, 0, 100);
    }
    ds.history.unshift({
      date,
      kind: 'assist',
      siteCode: raid.siteCode,
      siteName: raid.siteName,
      attackerName: raid.attackerName,
      summary: `拨付 ${ASSIST_NPC_COST} 金军资驰援${raid.lordName}（${raid.siteName}），下月可望击退深海。`,
    });
    ds.history = ds.history.slice(0, 16);
    return {
      raidId: raid.id,
      cost: ASSIST_NPC_COST,
      nextMoney: statRow.金钱,
      message: `已向${raid.lordName}（${raid.siteName}）驰援军资 ${ASSIST_NPC_COST} 金，助其抵御${raid.attackerName}。`,
    };
  }

  need(false, '未知的深海指令');
}

function deepseaState(tables, meta) {
  const ds = meta?.deepsea || {
    enabled: true,
    graceUntil: DEFAULT_GRACE_UNTIL,
    npcRaids: [],
    ruins: {},
    history: [],
  };
  const activeSieges = (meta?.defensiveSieges || []).filter((s) => !s.resolved);
  return {
    enabled: ds.enabled !== false,
    graceUntil: ds.graceUntil || DEFAULT_GRACE_UNTIL,
    activeSieges,
    npcRaids: ds.npcRaids || [],
    ruins: Object.values(ds.ruins || {}),
    history: (ds.history || []).slice(0, 10),
    assistCost: ASSIST_NPC_COST,
    unitsCatalog: DEEPSEA_UNITS.map(({ key, name, category, aridWeak, modArt, note }) => ({ key, name, category, aridWeak, modArt, note })),
  };
}

module.exports = {
  DEEPSEA_UNITS,
  DEFAULT_GRACE_UNTIL,
  ASSIST_NPC_COST,
  isCoastal,
  ensureDeepsea,
  buildDeepseaForce,
  startDefensiveSiege,
  tickMonthly,
  handleDefenseAction,
  settleDefenseBattle,
  handleDeepseaAction,
  deepseaState,
};

'use strict';
const rules = require('./rules.cjs');
const commerce = require('./commerce.cjs');
const buildingsData = require('./content/buildings.json');
const roadsData = require('./content/roads.json');

const GENERIC_DEFS = buildingsData.generic || [];
const GENERIC_BY_ID = new Map(GENERIC_DEFS.map((g) => [g.id, g]));
const SPECIAL_DEFS = buildingsData.specials || {};
const SITE_SPECIALS = buildingsData.siteSpecials || {};

const SEA_CODES = new Set();
for (let i = 0; i < (roadsData.roads || []).length; i += 1) {
  const [a, b, type] = roadsData.roads[i];
  const bio = roadsData.details?.biomes?.[i] || type || '';
  if (type === 'sea' || bio === 'sea') {
    SEA_CODES.add(a);
    SEA_CODES.add(b);
  }
}

function isCoastalSite(siteCode) {
  return SEA_CODES.has(siteCode);
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function baseGenericLevels(site) {
  const code = site?.code || site?.据点编号 || '';
  const kind = site?.kind || site?.据点类型 || '城镇';
  const pros = Number(site?.pros ?? site?.繁荣度 ?? 1) || 0;
  const coastal = isCoastalSite(code);
  if (kind === '游牧营地') {
    return { walls: 0, market: 0, guild: 0, port: 0, military: 1, bureaucratic: 0 };
  }
  if (kind === '堡垒' || kind === '关隘') {
    return {
      walls: pros >= 4 ? 2 : 1,
      market: pros >= 4 ? 1 : 0,
      guild: 0,
      port: coastal && pros >= 3 ? 1 : 0,
      military: pros >= 3 ? 2 : 1,
      bureaucratic: pros >= 5 ? 1 : 0,
    };
  }
  if (kind === '城市') {
    return {
      walls: pros >= 5 ? 2 : 1,
      market: pros >= 5 ? 2 : 1,
      guild: pros >= 4 ? 2 : pros >= 2 ? 1 : 0,
      port: coastal ? (pros >= 5 ? 2 : 1) : 0,
      military: pros >= 4 ? 1 : 0,
      bureaucratic: pros >= 4 ? 2 : 1,
    };
  }
  return {
    walls: pros >= 4 ? 1 : 0,
    market: pros >= 3 ? 1 : 0,
    guild: pros >= 4 ? 1 : 0,
    port: coastal && pros >= 2 ? 1 : 0,
    military: pros >= 3 ? 1 : 0,
    bureaucratic: pros >= 4 ? 1 : 0,
  };
}

function catalogSite(siteCode) {
  return (rules.catalog?.sites || []).find((s) => s.code === siteCode) || null;
}

function getBuildDiscountPct(meta, tables) {
  const neoforce = require('./neoforce.cjs');
  return Number(neoforce.neoforceModifiers(meta, tables).buildDiscountPct) || 0;
}

function applyDiscount(rawCost, discountPct) {
  const base = Math.max(0, Number(rawCost) || 0);
  if (!discountPct || discountPct <= 0) return base;
  return Math.max(10, Math.round((base * (100 - discountPct)) / 100));
}

function resolveSiteState(tables, meta, siteCode) {
  const cat = catalogSite(siteCode);
  const row = tables ? rules.locationRow(tables, siteCode) : null;
  const site = cat || row;
  const coastal = isCoastalSite(siteCode);
  const isPortSystem = row
    ? commerce.system(row) === '港区制'
    : Boolean(cat && (cat.gov === '港区制' || cat.shipOrigin));
  const base = baseGenericLevels(cat || row || { code: siteCode });
  const saved = meta?.cityBuildings?.[siteCode] || null;
  const savedGeneric = saved?.generic || {};
  const savedSpecials = saved?.specials || {};
  return { cat, row, site, coastal, isPortSystem, base, savedGeneric, savedSpecials };
}

function siteBuildingsView(tables, meta, siteCode, opts = {}) {
  const { coastal, isPortSystem, base, savedGeneric, savedSpecials } = resolveSiteState(tables, meta, siteCode);
  const discountPct = opts.discountPct !== undefined ? opts.discountPct : getBuildDiscountPct(meta, tables);
  const money = opts.money !== undefined ? opts.money : null;
  const blocked = Boolean(meta?.battle || meta?.campaign);
  const canManage = Boolean(opts.canManage);

  const generic = GENERIC_DEFS.map((def) => {
    const baseLevel = base[def.id] || 0;
    const level = Math.max(baseLevel, clamp(Number(savedGeneric[def.id]) || 0, 0, def.maxLevel));
    const addedLevels = Math.max(0, level - baseLevel);
    const displayName = def.id === 'walls' && isPortSystem && def.portAlias ? def.portAlias : def.name;
    const available = !def.coastalOnly || coastal;
    const maxed = level >= def.maxLevel;
    const rawCost = !maxed ? def.costs[level] : null;
    const nextCost = rawCost != null ? applyDiscount(rawCost, discountPct) : null;
    let reason = '';
    if (!available) reason = '仅沿海或港埠城邑可建造';
    else if (maxed) reason = '已建至最高等级';
    else if (blocked) reason = '出征或交战期间不可营造';
    else if (canManage && money !== null && money < nextCost) reason = `金币不足（需 ${nextCost} 金）`;
    return {
      id: def.id,
      name: displayName,
      category: def.category,
      iconKey: def.iconKey,
      desc: def.desc,
      effectSummary: def.effectSummary,
      effects: def.effects,
      coastalOnly: Boolean(def.coastalOnly),
      available,
      baseLevel,
      level,
      addedLevels,
      maxLevel: def.maxLevel,
      rawCost,
      nextCost,
      discountPct: rawCost != null && discountPct > 0 ? discountPct : 0,
      canBuild: canManage && available && !maxed && !reason,
      reason,
    };
  });

  const rawSpecials = SITE_SPECIALS[siteCode] || [];
  const specials = rawSpecials
    .map((entry) => {
      const def = SPECIAL_DEFS[entry.id];
      if (!def) return null;
      const presetBuilt = entry.status === 'built';
      const playerBuilt = Boolean(savedSpecials[entry.id]);
      const built = presetBuilt || playerBuilt;
      const rawCost = def.cost || 240;
      const cost = applyDiscount(rawCost, discountPct);
      let reason = '';
      if (built) reason = playerBuilt ? '已由你主持建成' : '867 年既有奇观';
      else if (blocked) reason = '出征或交战期间不可兴建奇观';
      else if (canManage && money !== null && money < cost) reason = `金币不足（需 ${cost} 金）`;
      return {
        id: entry.id,
        name: def.name,
        source: def.source,
        category: def.category,
        desc: def.desc,
        effectSummary: def.effectSummary,
        effects: def.effects || {},
        presetBuilt,
        playerBuilt,
        built,
        rawCost,
        cost,
        discountPct: !built && discountPct > 0 ? discountPct : 0,
        canBuild: canManage && !built && !reason,
        reason,
      };
    })
    .filter(Boolean);

  return { siteCode, coastal, isPortSystem, discountPct, generic, specials };
}

function compactSiteSummary(tables, meta, siteCode) {
  const view = siteBuildingsView(tables, meta, siteCode, { discountPct: 0, canManage: false });
  return {
    coastal: view.coastal,
    specials: view.specials.map((s) => ({
      id: s.id,
      name: s.name,
      source: s.source,
      category: s.category,
      built: s.built,
      playerBuilt: s.playerBuilt,
      effectSummary: s.effectSummary,
      desc: s.desc,
    })),
    generic: view.generic
      .filter((g) => g.level > 0)
      .map((g) => ({
        id: g.id,
        name: g.name,
        category: g.category,
        level: g.level,
        baseLevel: g.baseLevel,
        maxLevel: g.maxLevel,
      })),
  };
}

function allSiteBuildingsMap(tables, meta) {
  const map = {};
  for (const s of rules.catalog?.sites || []) {
    map[s.code] = compactSiteSummary(tables, meta, s.code);
  }
  return map;
}

function presetSummary() {
  return {
    generic: GENERIC_DEFS.map(({ id, name, portAlias, category, maxLevel, effectSummary }) => ({
      id,
      name,
      portAlias,
      category,
      maxLevel,
      effectSummary,
    })),
    specialCount: Object.keys(SPECIAL_DEFS).length,
    siteSpecialCount: Object.keys(SITE_SPECIALS).length,
    siteMap: allSiteBuildingsMap(null, null),
  };
}

function domainTaxDelta(tables, meta, domain) {
  const siteCode = domain?.据点编号;
  if (!siteCode || !meta?.cityBuildings?.[siteCode]) return { taxFlat: 0, taxPct: 0 };
  const view = siteBuildingsView(tables, meta, siteCode, { discountPct: 0, canManage: false });
  let taxFlat = 0;
  let taxPct = 0;
  for (const g of view.generic) {
    if (g.addedLevels <= 0) continue;
    if (g.effects?.taxFlat) taxFlat += g.effects.taxFlat * g.addedLevels;
    if (g.effects?.taxPct) taxPct += g.effects.taxPct * g.addedLevels;
  }
  for (const s of view.specials) {
    if (!s.playerBuilt) continue;
    if (s.effects?.taxFlat) taxFlat += s.effects.taxFlat;
    if (s.effects?.taxPct) taxPct += s.effects.taxPct;
  }
  return { taxFlat, taxPct };
}

function domainMonthlyControlDelta(tables, meta, siteCode) {
  if (!siteCode || !meta?.cityBuildings?.[siteCode]) return 0;
  const view = siteBuildingsView(tables, meta, siteCode, { discountPct: 0, canManage: false });
  let gain = 0;
  for (const g of view.generic) {
    if (g.addedLevels > 0 && g.effects?.controlMonthly) gain += g.effects.controlMonthly * g.addedLevels;
  }
  for (const s of view.specials) {
    if (s.playerBuilt && s.effects?.controlMonthly) gain += s.effects.controlMonthly;
  }
  return gain;
}

function playerArmyMult(tables, meta) {
  if (!meta?.cityBuildings) return 1;
  let pct = 0;
  for (const d of tables?.domains || []) {
    if (!meta.cityBuildings[d.据点编号]) continue;
    const view = siteBuildingsView(tables, meta, d.据点编号, { discountPct: 0, canManage: false });
    for (const g of view.generic) {
      if (g.addedLevels > 0 && g.effects?.armyPct) pct += g.effects.armyPct * g.addedLevels;
    }
    for (const s of view.specials) {
      if (s.playerBuilt && s.effects?.armyPct) pct += s.effects.armyPct;
    }
  }
  return Number((1 + Math.min(0.6, pct / 100)).toFixed(4));
}

function siteDefenseBonus(tables, meta, siteCode) {
  if (!siteCode) return 0;
  const view = siteBuildingsView(tables, meta, siteCode, { discountPct: 0, canManage: false });
  let bonus = 0;
  for (const g of view.generic) {
    if (g.addedLevels > 0 && g.effects?.defenseBonus) bonus += g.effects.defenseBonus * g.addedLevels;
  }
  for (const s of view.specials) {
    if (s.built && s.effects?.defenseBonus) bonus += s.effects.defenseBonus;
  }
  return Number(Math.min(0.85, bonus).toFixed(4));
}

function siteSiegeResistMult(tables, meta, siteCode) {
  if (!siteCode) return 1;
  const view = siteBuildingsView(tables, meta, siteCode, { discountPct: 0, canManage: false });
  let resist = 0;
  for (const g of view.generic) {
    if (g.addedLevels > 0 && g.effects?.siegeResist) resist += g.effects.siegeResist * g.addedLevels;
  }
  for (const s of view.specials) {
    if (s.built && s.effects?.siegeResist) resist += s.effects.siegeResist;
  }
  return Number((1 + Math.min(0.75, resist)).toFixed(4));
}

function siteSupplyBonus(tables, meta, siteCode) {
  if (!siteCode) return 0;
  const view = siteBuildingsView(tables, meta, siteCode, { discountPct: 0, canManage: false });
  let days = 0;
  for (const g of view.generic) {
    if (g.addedLevels > 0 && g.effects?.supplyBonus) days += g.effects.supplyBonus * g.addedLevels;
  }
  for (const s of view.specials) {
    if (s.built && s.effects?.supplyBonus) days += s.effects.supplyBonus;
  }
  return days;
}

function executeCityBuilding(tables, meta, a) {
  const { need } = rules;
  need(!meta.battle && !meta.campaign, '出征或战阵交锋中暂不可兴建城邑建筑');
  const domain =
    (a.siteCode ? (tables.domains || []).find((d) => d.据点编号 === a.siteCode) : null) ||
    (a.rowId != null ? (tables.domains || []).find((d) => Number(d.row_id) === Number(a.rowId)) : null);
  need(domain, '仅可在你直辖的城邑内主持营造');
  const siteCode = domain.据点编号;
  const kind = String(a.kind || '').trim();
  const buildingId = String(a.buildingId || '').trim();
  need(kind === 'generic' || kind === 'special', '未知的城邑建筑类别');
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const statRow = (tables.stats || []).find((r) => r.角色姓名 === heroName);
  need(statRow, '主角账目缺失');
  const money = Number(statRow.金钱) || 0;
  const discountPct = getBuildDiscountPct(meta, tables);
  const view = siteBuildingsView(tables, meta, siteCode, { discountPct, money, canManage: true });
  const date = String(tables.global?.[0]?.当前时间 || '0867-01-01').slice(0, 10);

  meta.cityBuildings = meta.cityBuildings || {};
  meta.cityBuildings[siteCode] = meta.cityBuildings[siteCode] || { generic: {}, specials: {} };
  meta.cityBuildings[siteCode].generic = meta.cityBuildings[siteCode].generic || {};
  meta.cityBuildings[siteCode].specials = meta.cityBuildings[siteCode].specials || {};

  if (kind === 'generic') {
    const item = view.generic.find((g) => g.id === buildingId);
    need(item, '未知的通用城邑建筑');
    need(item.canBuild, item.reason || '当前无法建造或升级该建筑');
    statRow.金钱 = money - item.nextCost;
    const nextLevel = item.level + 1;
    meta.cityBuildings[siteCode].generic[item.id] = nextLevel;
    let opinionMsg = '';
    if (item.effects?.opinionBonus) {
      domain.民众好感 = clamp((Number(domain.民众好感) || 0) + item.effects.opinionBonus, -100, 100);
      opinionMsg = `，当地民心 +${item.effects.opinionBonus}`;
    }
    const discNote = item.discountPct ? `（NEOFORCE 基建许可 -${item.discountPct}%）` : '';
    const actionLabel = item.level === 0 ? '兴建' : '扩建';
    return {
      siteCode,
      siteName: domain.领地名,
      kind,
      buildingId: item.id,
      name: item.name,
      level: nextLevel,
      cost: item.nextCost,
      discountPct: item.discountPct,
      nextMoney: statRow.金钱,
      message: `${domain.领地名}${actionLabel}「${item.name}」至 Lv.${nextLevel}（-${item.nextCost} 金${discNote}${opinionMsg}）：${item.effectSummary}`,
    };
  }

  const sp = view.specials.find((s) => s.id === buildingId);
  need(sp, '该城邑并无此项可兴建特殊建筑');
  need(sp.canBuild, sp.reason || '当前无法兴建该特殊建筑');
  statRow.金钱 = money - sp.cost;
  meta.cityBuildings[siteCode].specials[sp.id] = { builtAt: date };
  let opinionMsg = '';
  if (sp.effects?.opinionBonus) {
    domain.民众好感 = clamp((Number(domain.民众好感) || 0) + sp.effects.opinionBonus, -100, 100);
    opinionMsg = `，当地民心 +${sp.effects.opinionBonus}`;
  }
  const sh = (tables.strongholds || []).find((s) => s.据点编号 === siteCode);
  if (sh) {
    const cur = String(sh.特殊建筑 || '').trim();
    if (!cur || cur === '无' || cur === '未核') sh.特殊建筑 = sp.name;
    else if (!cur.includes(sp.name)) sh.特殊建筑 = `${cur}、${sp.name}`;
  }
  const discNote = sp.discountPct ? `（NEOFORCE 基建许可 -${sp.discountPct}%）` : '';
  return {
    siteCode,
    siteName: domain.领地名,
    kind,
    buildingId: sp.id,
    name: sp.name,
    cost: sp.cost,
    discountPct: sp.discountPct,
    nextMoney: statRow.金钱,
    message: `${domain.领地名}奇观落成「${sp.name}」（-${sp.cost} 金${discNote}${opinionMsg}）：${sp.effectSummary}`,
  };
}

function summaryForContext(tables, meta) {
  const currentCode = meta?.siteCode;
  const currentView = currentCode ? siteBuildingsView(tables, meta, currentCode, { discountPct: 0 }) : null;
  const currentSpecials = (currentView?.specials || []).map((s) => `${s.name}（${s.built ? '已建成' : '可兴建'}）`);
  const customDomains = [];
  for (const d of tables?.domains || []) {
    if (!meta?.cityBuildings?.[d.据点编号]) continue;
    const v = siteBuildingsView(tables, meta, d.据点编号, { discountPct: 0 });
    const builtGeneric = v.generic.filter((g) => g.addedLevels > 0).map((g) => `${g.name}Lv.${g.level}`);
    const builtSpecial = v.specials.filter((s) => s.playerBuilt).map((s) => s.name);
    if (builtGeneric.length || builtSpecial.length) {
      customDomains.push(`${d.领地名}：${[...builtSpecial, ...builtGeneric].join('、')}`);
    }
  }
  if (!currentSpecials.length && !customDomains.length) return null;
  return {
    ...(currentSpecials.length ? { currentSiteSpecials: currentSpecials } : {}),
    ...(customDomains.length ? { playerBuiltDomains: customDomains } : {}),
  };
}

module.exports = {
  GENERIC_DEFS,
  GENERIC_BY_ID,
  SPECIAL_DEFS,
  SITE_SPECIALS,
  isCoastalSite,
  baseGenericLevels,
  siteBuildingsView,
  allSiteBuildingsMap,
  presetSummary,
  domainTaxDelta,
  domainMonthlyControlDelta,
  playerArmyMult,
  siteDefenseBonus,
  siteSiegeResistMult,
  siteSupplyBonus,
  executeCityBuilding,
  summaryForContext,
};

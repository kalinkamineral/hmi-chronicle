'use strict';
const { catalog, locationRow, need, put, strategy } = require('./rules.cjs');
const commerce = require('./commerce.cjs');
const laws = require('./laws.cjs');
const neoforce = require('./neoforce.cjs');

const atlas = new Map(catalog.sites.map((s) => [s.code, s]));
const SIX_STATS = strategy.SIX_STATS || ['外交', '军事', '管理', '谋略', '学识', '勇武'];
const AUTONOMOUS_STATS = { 外交: 9, 军事: 9, 管理: 9, 谋略: 8, 学识: 9, 勇武: 8 };
const AUTONOMOUS_FAVOR = 35;
const AUTONOMOUS_TRUST = 35;
const AUTONOMOUS_TAX_RATE = 20;
const OVER_LIMIT_STEP_PCT = 20;
const OVER_LIMIT_MAX_PCT = 80;

const KIND_TAX_WEIGHT = {
  城市: 1.25,
  城镇: 1.0,
  堡垒: 0.9,
  关隘: 0.8,
  特殊地点: 0.75,
};
const KIND_MIL_WEIGHT = {
  堡垒: 1.35,
  关隘: 1.25,
  城市: 1.15,
  城镇: 0.95,
  特殊地点: 0.85,
};

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function defaultScaleForKind(kind) {
  return kind === '城市' ? 2 : 1;
}

function heroRealm(tables, meta) {
  const domains = tables?.domains || [];
  if (domains.length && !meta?.founding) {
    const firstSite = atlas.get(domains[0].据点编号);
    if (firstSite?.realm) return firstSite.realm;
  }
  if (meta?.founding) return tables?.protagonist?.[0]?.姓名 || '自立';
  const site = atlas.get(meta?.siteCode);
  return site?.realm || tables?.protagonist?.[0]?.姓名 || '领地';
}

function autonomousOwnerLabel(realm) {
  return `当地自治〔${realm || '归义军'}〕`;
}

function isShipCharacter(tables, name) {
  const row = (tables?.characters || []).find((c) => c.姓名 === name);
  if (!row) return false;
  return (
    /【原型：wsg_/.test(String(row.过往经历 || '')) ||
    /舰娘$/.test(String(row.角色类型 || '')) ||
    /，召唤提督的舰娘。$/.test(String(row.一句话介绍 || '')) ||
    ['张赤城', '曹海圻'].includes(name)
  );
}

function initVassals(tables, meta) {
  if (!meta) return;
  if (meta.siteCode !== 's_jinchang' || !['lord', 'admiral'].includes(meta.role)) return;
  const directCodes = new Set((tables.domains || []).map((d) => d.据点编号));
  const date = strategy.extractGameDate(tables.global?.[0]?.当前时间) || '0867-01-01';
  const vassals = [];
  for (const s of tables.strongholds || []) {
    const ref = atlas.get(s.据点编号);
    if (!ref || ref.realm !== '归义军') continue;
    if (directCodes.has(s.据点编号)) continue;
    const localOfficer = s.直属领主;
    s.直属领主 = autonomousOwnerLabel('归义军');
    vassals.push({
      code: s.据点编号,
      holder: '当地自治',
      kind: 'autonomous',
      localOfficer,
      scale: defaultScaleForKind(s.据点类型),
      grantedAt: date,
      levyRaised: false,
      levyRegimentId: null,
    });
  }
  if (vassals.length) meta.vassals = vassals;
}

function computeDomainLimit(tables, meta, snapshot) {
  const domains = tables?.domains || snapshot?.byKey?.domains || [];
  const heroSix = strategy.getHeroSixStats(snapshot);
  const stewardship = clamp(Number(heroSix.管理 ?? 10) || 10, 0, 30);
  const home = strategy.residence(snapshot);
  const camp = tables?.camp?.[0] || snapshot?.byKey?.camp?.[0];
  const mainLv = Math.max(1, Number(camp?.主建筑等级) || 1);
  const base = 3;
  const stewardshipBonus = Math.floor(Math.max(0, stewardship - 8) / 4);
  const manorBonus = (home.manor && mainLv >= 2 ? 1 : 0) + (home.court && home.stage >= 2 ? 1 : 0);
  const lawBonus = laws.lawModifiers(meta).domainLimitDelta || 0;
  const nfBonus = neoforce.neoforceModifiers(meta, tables).domainLimitDelta || 0;
  const limit = Math.max(2, base + stewardshipBonus + manorBonus + lawBonus + nfBonus);
  const current = domains.length;
  const overLimit = Math.max(0, current - limit);
  const penaltyPct = Math.min(OVER_LIMIT_MAX_PCT, overLimit * OVER_LIMIT_STEP_PCT);
  return {
    current,
    limit,
    overLimit,
    penaltyPct,
    mult: Number(((100 - penaltyPct) / 100).toFixed(2)),
    base,
    stewardship,
    stewardshipBonus,
    manorBonus,
    lawBonus,
    nfBonus,
  };
}

function applyOverLimitTax(tax, limitInfo) {
  const rawTotal = Number(tax.total) || 0;
  const penaltyPct = limitInfo?.penaltyPct || 0;
  if (penaltyPct <= 0 || rawTotal <= 0) {
    return {
      ...tax,
      rawTotal,
      overLimitPenaltyPct: 0,
      overLimitLoss: 0,
      total: rawTotal,
    };
  }
  const adjusted = Math.max(1, Math.round((rawTotal * (100 - penaltyPct)) / 100));
  return {
    ...tax,
    rawTotal,
    overLimitPenaltyPct: penaltyPct,
    overLimitLoss: rawTotal - adjusted,
    total: adjusted,
  };
}

function getCharacterProfile(tables, holder, kind) {
  if (kind === 'autonomous') {
    return {
      stats: { ...AUTONOMOUS_STATS },
      favor: AUTONOMOUS_FAVOR,
      trust: AUTONOMOUS_TRUST,
      present: false,
      intro: '地方乡绅与归义军旧吏自治理政，按例向宗主纳赋应征。',
    };
  }
  const stats = Object.fromEntries(SIX_STATS.map((k) => [k, 10]));
  for (const row of tables?.skills || []) {
    if (row.角色姓名 === holder && SIX_STATS.includes(row.技能)) {
      const v = Number(row.数值);
      if (Number.isFinite(v)) stats[row.技能] = clamp(Math.round(v), 0, 30);
    }
  }
  const statRow = (tables?.stats || []).find((r) => r.角色姓名 === holder);
  const charRow = (tables?.characters || []).find((c) => c.姓名 === holder);
  return {
    stats,
    favor: clamp(Number(statRow?.好感度 ?? 40) || 0, 0, 100),
    trust: clamp(Number(statRow?.信任度 ?? 40) || 0, 0, 100),
    present: charRow?.在场状态 === '在场',
    intro: charRow?.一句话介绍 || '',
  };
}

function pickLevyUnit(site, kind, milScore) {
  const siteKind = site.据点类型;
  if (['堡垒', '关隘'].includes(siteKind)) {
    return milScore >= 13 ? '长枪兵' : '弓箭手';
  }
  if (siteKind === '城市') {
    if (kind === 'character' && milScore >= 13) return '披甲步兵';
    return '轻骑兵';
  }
  if (siteKind === '城镇') {
    return milScore >= 12 ? '轻骑兵' : '轻步兵';
  }
  return '轻步兵';
}

function calculateYield(site, scale, kind, profile, trade, lawMods = null) {
  const prosperity = Math.max(0, Number(site.繁荣度) || 0);
  const effScale = clamp(Number(scale) || defaultScaleForKind(site.据点类型), 1, 5);
  const kindTaxW = KIND_TAX_WEIGHT[site.据点类型] ?? 0.7;
  const kindMilW = KIND_MIL_WEIGHT[site.据点类型] ?? 0.8;
  const hasPort = site.地产改建 === '港区';
  const hasSpecial = Boolean(site.特殊建筑 && !['无', '未核'].includes(site.特殊建筑));
  const specialBonus = (hasPort ? 1 : 0) + (hasSpecial ? 1 : 0);

  const devScore = Number(((effScale * 2 + prosperity * 1.8 + specialBonus * 1.2) * kindTaxW).toFixed(1));
  const devLabel =
    devScore >= 16
      ? '繁盛枢纽'
      : devScore >= 11
        ? '兴旺州城'
        : devScore >= 7
          ? '稳健聚落'
          : devScore >= 3.5
            ? '边陲军镇'
            : '荒僻初垦';

  const st = profile.stats;
  const govScore = Math.round(st.管理 * 0.55 + st.学识 * 0.25 + st.外交 * 0.2);
  const milScore = Math.round(st.军事 * 0.55 + st.勇武 * 0.3 + st.谋略 * 0.15);
  const overallScore = Math.round(SIX_STATS.reduce((a, k) => a + st[k], 0) / SIX_STATS.length);

  const tradeIncome = trade?.get(site.据点编号)?.links?.length ? 1 : 0;
  const govModPct = clamp((govScore - 10) * 3, -15, 45);
  const base = effScale * prosperity * 2;
  const grossTax =
    base <= 0
      ? 0
      : Math.max(1, Math.round((base * kindTaxW * (100 + govModPct)) / 100)) + tradeIncome;

  const taxRatePct =
    kind === 'autonomous'
      ? AUTONOMOUS_TAX_RATE
      : clamp(30 + Math.floor((profile.favor + profile.trust - 80) / 15), 25, 40);
  const vassalTaxMult = lawMods?.vassalTaxMult ?? 1;
  const tributeTax =
    grossTax <= 0
      ? 0
      : Math.max(1, Math.round((grossTax * taxRatePct * vassalTaxMult) / 100));

  const devPower = (effScale * 1.4 + prosperity * 0.9 + (specialBonus ? 0.5 : 0)) * kindMilW;
  const milMult = clamp(0.65 + (milScore - 6) * 0.075, 0.55, 1.85);
  const orgMult = kind === 'autonomous' ? 0.72 : 1.0;
  const vassalLevyMult = lawMods?.vassalLevyMult ?? 1;
  const rawSquads = (devPower * milMult * orgMult * vassalLevyMult) / 2.5;
  const canMusterAtZeroPros = ['堡垒', '关隘'].includes(site.据点类型);
  const levySquads =
    prosperity === 0 && !canMusterAtZeroPros ? 0 : clamp(Math.round(rawSquads), 1, 8);
  const levyMen = levySquads * 120;
  const levyUnit = pickLevyUnit(site, kind, milScore);

  return {
    scale: effScale,
    prosperity,
    devScore,
    devLabel,
    hasPort,
    hasSpecial,
    stats: st,
    govScore,
    milScore,
    overallScore,
    favor: profile.favor,
    trust: profile.trust,
    govModPct,
    tradeIncome,
    grossTax,
    taxRatePct,
    tributeTax,
    levySquads,
    levyMen,
    levyUnit,
  };
}

function isVassalRegiment(reg) {
  if (!reg) return false;
  return String(reg.兵团名 || '').startsWith('封臣军·') || /【封臣征召:[^】]+】/.test(String(reg.备注 || ''));
}

function vassalRegimentBaseDef(reg) {
  const m = /【封臣征召:[^|】]+\|([^】]+)】/.exec(String(reg?.备注 || ''));
  if (m) {
    const found = strategy.findRegimentDef(m[1]);
    if (found) return found;
  }
  const byCat = (strategy.REGIMENT_CATALOG || []).find((d) => (d.unitClass || d.category) === reg?.兵种类别);
  return byCat || strategy.REGIMENT_CATALOG?.[0] || { name: '轻步兵', cost: 45, unitClass: '轻步兵', siege: 0 };
}

function syncVassalLevies(tables, meta) {
  const list = meta?.vassals || [];
  if (!list.length) return;
  const regIds = new Set((tables?.regiments || []).map((r) => r.row_id));
  for (const v of list) {
    if (v.levyRaised && !regIds.has(v.levyRegimentId)) {
      v.levyRaised = false;
      v.levyRegimentId = null;
    }
  }
}

function isVassalSite(meta, code) {
  return Boolean((meta?.vassals || []).some((v) => v.code === code));
}

function evaluateVassal(tables, meta, vassal, trade) {
  const site = locationRow(tables, vassal.code);
  const profile = getCharacterProfile(tables, vassal.holder, vassal.kind);
  const calc = calculateYield(site, vassal.scale, vassal.kind, profile, trade, laws.lawModifiers(meta));
  const raisedReg = vassal.levyRaised
    ? (tables.regiments || []).find((r) => r.row_id === vassal.levyRegimentId)
    : null;
  return {
    code: vassal.code,
    name: site.据点名称,
    siteKind: site.据点类型,
    government: site.实行政体,
    estate: site.地产改建 || '未核',
    specialBuilding: site.特殊建筑 || '无',
    ownerLabel: site.直属领主,
    holder: vassal.holder,
    kind: vassal.kind,
    localOfficer: vassal.localOfficer || '',
    grantedAt: vassal.grantedAt || '',
    levyRaised: Boolean(raisedReg),
    levyRegimentId: raisedReg ? raisedReg.row_id : null,
    levyRegimentName: raisedReg ? raisedReg.兵团名 : '',
    levyRegimentStatus: raisedReg ? raisedReg.状态 : '',
    canRevoke: meta.role === 'lord' && !meta.campaign && !meta.battle,
    canReassign: meta.role === 'lord' && !meta.campaign && !meta.battle,
    canRaiseLevy: !meta.campaign && !meta.battle && calc.levySquads > 0,
    ...calc,
  };
}

function buildGrantCandidates(tables, meta) {
  const heroName = tables?.protagonist?.[0]?.姓名 || '';
  const holdingsByHolder = new Map();
  for (const v of meta?.vassals || []) {
    if (v.kind === 'character') {
      holdingsByHolder.set(v.holder, (holdingsByHolder.get(v.holder) || 0) + 1);
    }
  }
  const list = [];
  for (const c of tables?.characters || []) {
    if (!c.姓名 || c.姓名 === heroName) continue;
    const profile = getCharacterProfile(tables, c.姓名, 'character');
    const st = profile.stats;
    const govScore = Math.round(st.管理 * 0.55 + st.学识 * 0.25 + st.外交 * 0.2);
    const milScore = Math.round(st.军事 * 0.55 + st.勇武 * 0.3 + st.谋略 * 0.15);
    const overallScore = Math.round(SIX_STATS.reduce((a, k) => a + st[k], 0) / SIX_STATS.length);
    const taxRatePct = clamp(30 + Math.floor((profile.favor + profile.trust - 80) / 15), 25, 40);
    list.push({
      id: c.姓名,
      name: c.姓名,
      kind: 'character',
      roleType: c.角色类型 || '',
      isShip: isShipCharacter(tables, c.姓名),
      present: profile.present,
      location: c.所在地点 || '',
      intro: profile.intro,
      stats: st,
      govScore,
      milScore,
      overallScore,
      favor: profile.favor,
      trust: profile.trust,
      taxRatePct,
      holdingCount: holdingsByHolder.get(c.姓名) || 0,
    });
  }
  list.sort((a, b) => Number(b.present) - Number(a.present) || b.overallScore - a.overallScore);
  const autoProf = getCharacterProfile(tables, '当地自治', 'autonomous');
  list.push({
    id: '__autonomous__',
    name: '当地自治',
    kind: 'autonomous',
    roleType: '地方自治官署',
    isShip: false,
    present: false,
    location: '',
    intro: autoProf.intro,
    stats: autoProf.stats,
    govScore: Math.round(autoProf.stats.管理 * 0.55 + autoProf.stats.学识 * 0.25 + autoProf.stats.外交 * 0.2),
    milScore: Math.round(autoProf.stats.军事 * 0.55 + autoProf.stats.勇武 * 0.3 + autoProf.stats.谋略 * 0.15),
    overallScore: Math.round(SIX_STATS.reduce((a, k) => a + autoProf.stats[k], 0) / SIX_STATS.length),
    favor: AUTONOMOUS_FAVOR,
    trust: AUTONOMOUS_TRUST,
    taxRatePct: AUTONOMOUS_TAX_RATE,
    holdingCount: (meta?.vassals || []).filter((v) => v.kind === 'autonomous').length,
  });
  return list;
}

function previewEstimatesForSite(tables, site, scale, candidates, trade, opts = {}) {
  const { isReassign = false, currentKey = '', lawMods = null } = opts;
  const strongholds = tables?.strongholds || [];
  const isUrban = ['城市', '城镇'].includes(site.据点类型);
  const otherCounts = { 港区制: 0, 共和制: 0 };
  for (const s of strongholds) {
    if (s.据点编号 === site.据点编号) continue;
    const sys = commerce.system(s);
    if (sys && Object.prototype.hasOwnProperty.call(otherCounts, sys)) otherCounts[sys] += 1;
  }
  const out = {};
  for (const cand of candidates) {
    const rawProfile = getCharacterProfile(tables, cand.name, cand.kind);
    const isCurrent = Boolean(currentKey && cand.id === currentKey);
    const profile =
      cand.kind === 'character' && !isCurrent
        ? {
            ...rawProfile,
            favor: clamp(rawProfile.favor + (isReassign ? 8 : 10), 0, 100),
            trust: clamp(rawProfile.trust + (isReassign ? 5 : 6), 0, 100),
          }
        : rawProfile;
    const simSite = { ...site };
    if (isUrban && !isCurrent) {
      if (cand.kind === 'character' && cand.isShip) {
        simSite.地产改建 = '港区';
        simSite.实行政体 = '港区制';
      } else if (cand.kind === 'autonomous' && simSite.地产改建 === '港区') {
        const ref = atlas.get(site.据点编号);
        simSite.实行政体 = ref?.gov && !['港区制', '港区共和制', '港区勤务制'].includes(ref.gov) ? ref.gov : '共和制';
        simSite.地产改建 = '无';
      }
    }
    let simTrade = trade;
    if (simSite.地产改建 !== site.地产改建 || simSite.实行政体 !== site.实行政体) {
      const sys = commerce.system(simSite);
      const hasLink = Boolean(sys && otherCounts[sys] > 0);
      simTrade = new Map([[site.据点编号, { links: hasLink ? ['sim'] : [] }]]);
    }
    const calc = calculateYield(simSite, scale, cand.kind, profile, simTrade, lawMods);
    out[cand.id] = {
      grossTax: calc.grossTax,
      taxRatePct: calc.taxRatePct,
      tributeTax: calc.tributeTax,
      levySquads: calc.levySquads,
      levyMen: calc.levyMen,
      levyUnit: calc.levyUnit,
      devScore: calc.devScore,
      devLabel: calc.devLabel,
    };
  }
  return out;
}

function buildVassalOverview(tables, meta, trade) {
  syncVassalLevies(tables, meta);
  const lawMods = laws.lawModifiers(meta);
  const candidates = buildGrantCandidates(tables, meta);
  const items = (meta?.vassals || []).map((v) => {
    const item = evaluateVassal(tables, meta, v, trade);
    const site = locationRow(tables, v.code);
    const currentKey = v.kind === 'autonomous' ? '__autonomous__' : v.holder;
    return {
      ...item,
      estimates: previewEstimatesForSite(tables, site, item.scale, candidates, trade, {
        isReassign: true,
        currentKey,
        lawMods,
      }),
    };
  });
  const summary = {
    count: items.length,
    autonomousCount: items.filter((v) => v.kind === 'autonomous').length,
    characterCount: items.filter((v) => v.kind === 'character').length,
    grossTax: items.reduce((s, v) => s + v.grossTax, 0),
    tributeTax: items.reduce((s, v) => s + v.tributeTax, 0),
    totalLevySquads: items.reduce((s, v) => s + v.levySquads, 0),
    totalLevyMen: items.reduce((s, v) => s + v.levyMen, 0),
    raisedSquads: items.filter((v) => v.levyRaised).reduce((s, v) => s + v.levySquads, 0),
    raisedCount: items.filter((v) => v.levyRaised).length,
  };
  return { vassals: items, vassalSummary: summary, grantCandidates: candidates };
}

function domainGrantEligibility(tables, meta, domain, home) {
  if (meta.role !== 'lord') return { canGrant: false, grantIssue: '协理提督不可代领主分封地产' };
  if (meta.campaign || meta.battle) return { canGrant: false, grantIssue: '出征或战中不可分封地产' };
  if ((tables.domains || []).length <= 1) return { canGrant: false, grantIssue: '须保留至少 1 处直辖本领' };
  if (home?.home && home.home.据点编号 === domain.据点编号) {
    return { canGrant: false, grantIssue: '庄园本宅所在领地不可分封，请先迁庄园' };
  }
  return { canGrant: true, grantIssue: '' };
}

function applyVassalSitePolitics(site, holder, targetType, realm) {
  if (targetType === 'autonomous') {
    site.直属领主 = autonomousOwnerLabel(realm);
    if (['城市', '城镇'].includes(site.据点类型) && site.地产改建 === '港区') {
      const ref = atlas.get(site.据点编号);
      site.实行政体 = ref?.gov && !['港区制', '港区共和制', '港区勤务制'].includes(ref.gov) ? ref.gov : '共和制';
      site.地产改建 = '无';
    }
    return;
  }
  site.直属领主 = holder;
}

function adjustRelation(tables, name, dFavor, dTrust) {
  const row = (tables.stats || []).find((r) => r.角色姓名 === name);
  if (!row) return;
  if (dFavor) row.好感度 = String(clamp((Number(row.好感度) || 0) + dFavor, 0, 100));
  if (dTrust) row.信任度 = String(clamp((Number(row.信任度) || 0) + dTrust, 0, 100));
}

function dismissRegimentIfRaised(tables, vassal) {
  if (!vassal?.levyRaised) return;
  const idx = (tables.regiments || []).findIndex((r) => r.row_id === vassal.levyRegimentId);
  if (idx >= 0) tables.regiments.splice(idx, 1);
  vassal.levyRaised = false;
  vassal.levyRegimentId = null;
}

function grantHolding(tables, meta, a, work) {
  need(meta.role === 'lord', '协理提督不可代领主分封地产');
  need(!meta.campaign && !meta.battle, '出征或战中不可分封地产');
  const snapshot = work.read();
  const home = strategy.residence(snapshot);
  const curDate = strategy.extractGameDate(tables.global?.[0]?.当前时间) || '0867-01-01';
  const realm = heroRealm(tables, meta);
  const heroName = tables.protagonist?.[0]?.姓名 || '';

  const targetType = a.targetType === 'autonomous' || a.holder === '__autonomous__' || a.holder === '当地自治'
    ? 'autonomous'
    : 'character';
  let holder = '当地自治';
  if (targetType === 'character') {
    holder = String(a.holder || '').trim();
    need(holder && holder !== heroName, '请选择要受封的在册人物');
    const charRow = (tables.characters || []).find((c) => c.姓名 === holder);
    need(charRow, `未在人物档案中找到「${holder}」`);
  }

  meta.vassals ??= [];

  // 路径 1：将已有封臣领地改封
  if (a.code && !a.rowId) {
    const vassal = meta.vassals.find((v) => v.code === a.code);
    need(vassal, '未找到该封臣领地');
    need(!(vassal.kind === targetType && vassal.holder === holder), '该领地已由目标治理，无需改封');
    const site = tables.strongholds.find((s) => s.据点编号 === vassal.code);
    need(site, '据点不存在');
    const prevHolder = vassal.holder;
    const prevKind = vassal.kind;
    dismissRegimentIfRaised(tables, vassal);
    if (prevKind === 'character') adjustRelation(tables, prevHolder, -8, -4);
    vassal.kind = targetType;
    vassal.holder = holder;
    vassal.grantedAt = curDate;
    if (targetType === 'character') {
      adjustRelation(tables, holder, 8, 5);
      if (['城市', '城镇'].includes(site.据点类型) && isShipCharacter(tables, holder)) {
        commerce.convert(site, '港区制');
      }
    }
    applyVassalSitePolitics(site, holder, targetType, realm);
    const tradeAfter = commerce.network(tables.strongholds);
    const info = evaluateVassal(tables, meta, vassal, tradeAfter);
    return {
      code: vassal.code,
      name: site.据点名称,
      holder,
      kind: targetType,
      reassigned: true,
      tributeTax: info.tributeTax,
      levySquads: info.levySquads,
      message:
        targetType === 'autonomous'
          ? `已将【${site.据点名称}】改为当地自治，预计封臣税 +${info.tributeTax} 金/月、可动员 ${info.levySquads} 队。`
          : `已将【${site.据点名称}】改封予 ${holder}，预计封臣税 +${info.tributeTax} 金/月、可动员 ${info.levySquads} 队。`,
    };
  }

  // 路径 2：分封直辖领地
  const idx = (tables.domains || []).findIndex((d) => d.row_id === a.rowId);
  need(idx >= 0, `未找到直辖领地 ${a.rowId}`);
  const domain = tables.domains[idx];
  const elig = domainGrantEligibility(tables, meta, domain, home);
  need(elig.canGrant, elig.grantIssue);
  const site = tables.strongholds.find((s) => s.据点编号 === domain.据点编号);
  need(site, '据点不存在');

  const scale = clamp(Number(domain.领地规模) || 1, 1, 5);
  tables.domains.splice(idx, 1);
  const entry = {
    code: domain.据点编号,
    holder,
    kind: targetType,
    localOfficer: targetType === 'autonomous' ? `${site.据点名称}自治官署` : '',
    scale,
    grantedAt: curDate,
    levyRaised: false,
    levyRegimentId: null,
  };
  meta.vassals.push(entry);
  if (targetType === 'character' && ['城市', '城镇'].includes(site.据点类型) && isShipCharacter(tables, holder)) {
    commerce.convert(site, '港区制');
  }
  applyVassalSitePolitics(site, holder, targetType, realm);
  if (targetType === 'character') adjustRelation(tables, holder, 10, 6);
  const tradeAfter = commerce.network(tables.strongholds);
  const info = evaluateVassal(tables, meta, entry, tradeAfter);
  return {
    code: entry.code,
    name: site.据点名称,
    holder,
    kind: targetType,
    reassigned: false,
    tributeTax: info.tributeTax,
    levySquads: info.levySquads,
    message:
      targetType === 'autonomous'
        ? `已将直辖领地【${site.据点名称}】交由当地自治，预计封臣税 +${info.tributeTax} 金/月、可动员 ${info.levySquads} 队。`
        : `已将直辖领地【${site.据点名称}】分封予 ${holder}（好感 +10、信任 +6），预计封臣税 +${info.tributeTax} 金/月、可动员 ${info.levySquads} 队。`,
  };
}

function revokeHolding(tables, meta, a) {
  need(meta.role === 'lord', '协理提督不可代领主收回封地');
  need(!meta.campaign && !meta.battle, '出征或战中不可收回封地');
  const list = meta.vassals || [];
  const idx = list.findIndex((v) => v.code === a.code);
  need(idx >= 0, '未找到该封臣领地');
  const vassal = list[idx];
  const site = tables.strongholds.find((s) => s.据点编号 === vassal.code);
  need(site, '据点不存在');
  dismissRegimentIfRaised(tables, vassal);
  list.splice(idx, 1);

  const owner = commerce.playerOwner(tables, meta);
  const curDate = strategy.extractGameDate(tables.global?.[0]?.当前时间) || '0867-01-01';
  site.直属领主 = owner;
  if (['城市', '城镇'].includes(site.据点类型) && String(owner).includes('〔hm_')) {
    commerce.convert(site, '港区制');
  }
  const settledDate = meta.lastSettlement?.date && meta.lastSettlement.date <= curDate ? meta.lastSettlement.date : '未结';
  put(tables, '领地税账表', 0, {
    领地名: site.据点名称,
    据点编号: site.据点编号,
    领地规模: clamp(Number(vassal.scale) || defaultScaleForKind(site.据点类型), 1, 5),
    繁荣度: site.繁荣度,
    建筑日税加成: 0,
    民众好感: vassal.kind === 'autonomous' ? 10 : 0,
    控制力: vassal.kind === 'autonomous' ? 70 : 60,
    日税折算: 0,
    已结日期: settledDate,
    收支凭据: `${curDate} 收回${vassal.holder === '当地自治' ? '自治领地' : vassal.holder + '封地'}归入直辖`,
  });
  if (vassal.kind === 'character') adjustRelation(tables, vassal.holder, -10, -5);
  return {
    code: site.据点编号,
    name: site.据点名称,
    prevHolder: vassal.holder,
    message:
      vassal.kind === 'character'
        ? `已收回 ${vassal.holder} 的封地【${site.据点名称}】归入直辖（好感 -10、信任 -5）。`
        : `已收回自治领地【${site.据点名称}】归入直辖税账。`,
  };
}

function toggleVassalLevy(tables, meta, a, work) {
  need(!meta.campaign && !meta.battle, '出征或战中不可调整封臣征召军');
  const list = meta.vassals || [];
  const vassal = list.find((v) => v.code === a.code);
  need(vassal, '未找到该封臣领地');
  syncVassalLevies(tables, meta);
  const mode = a.mode || (vassal.levyRaised ? 'dismiss' : 'raise');
  need(['raise', 'dismiss'].includes(mode), '征召指令无效');
  const info = evaluateVassal(tables, meta, vassal, work.trade);

  if (mode === 'dismiss') {
    need(vassal.levyRaised, `${info.name} 尚未征召封臣军`);
    dismissRegimentIfRaised(tables, vassal);
    return {
      code: vassal.code,
      name: info.name,
      mode: 'dismiss',
      message: `已解散【${info.name}】封臣征召军，兵丁归建原领地。`,
    };
  }

  need(!vassal.levyRaised, `${info.name} 封臣军已在军籍中`);
  need(info.levySquads > 0, `${info.name} 当前发展度不足，无可动员兵力`);
  const def = strategy.findRegimentDef(info.levyUnit);
  need(def, `未知的封臣征召兵种：${info.levyUnit}`);
  const here = locationRow(tables, meta.siteCode).据点名称;
  const regName = `封臣军·${info.name}`;
  need(!(tables.regiments || []).some((r) => r.兵团名 === regName), `${regName} 已存在`);
  const profile = `攻${def.atk} 韧${def.def}${def.siege ? ' 城' + def.siege : ''}${def.counters?.length ? ' · 克' + def.counters.join('/') : ''}`;
  put(tables, '常备军籍表', 0, {
    兵团名: regName,
    兵种类别: def.unitClass || def.category || '轻步兵',
    队数: info.levySquads,
    攻防特性: profile,
    领队: info.kind === 'autonomous' ? `${info.name}自治军校` : info.holder,
    驻防位置: here,
    状态: '驻守',
    备注: `【封臣征召:${vassal.code}|${def.name}】来自${info.name}（${info.holder}），征调赴${here}听命，平时军饷由封臣自理，不可扩编。`,
  });
  const row = tables.regiments.at(-1);
  vassal.levyRaised = true;
  vassal.levyRegimentId = row.row_id;
  return {
    code: vassal.code,
    name: info.name,
    mode: 'raise',
    regimentId: row.row_id,
    squads: info.levySquads,
    unit: def.name,
    message: `已征召【${info.name}】封臣军 ${info.levySquads} 队（${def.name}，领队：${row.领队}），集结于${here}。`,
  };
}

function syncVassalsAfterEvents(tables, meta, events) {
  syncVassalLevies(tables, meta);
  if (!meta?.vassals?.length || !events?.length) return;
  for (const e of events) {
    if (e.type !== 'transfer') continue;
    const idx = meta.vassals.findIndex((v) => v.code === e.code);
    if (idx < 0) continue;
    dismissRegimentIfRaised(tables, meta.vassals[idx]);
    meta.vassals.splice(idx, 1);
  }
}

function isControlledByLord(tables, meta, code, owner) {
  const site = locationRow(tables, code);
  if (site.直属领主 === owner) return true;
  if ((tables.domains || []).some((d) => d.据点编号 === code)) return true;
  return Boolean((meta?.vassals || []).some((v) => v.code === code));
}

module.exports = {
  initVassals,
  computeDomainLimit,
  applyOverLimitTax,
  evaluateVassal,
  buildGrantCandidates,
  previewEstimatesForSite,
  buildVassalOverview,
  domainGrantEligibility,
  grantHolding,
  revokeHolding,
  toggleVassalLevy,
  dismissRegimentIfRaised,
  syncVassalLevies,
  syncVassalsAfterEvents,
  isVassalRegiment,
  vassalRegimentBaseDef,
  isVassalSite,
  isControlledByLord,
  autonomousOwnerLabel,
};

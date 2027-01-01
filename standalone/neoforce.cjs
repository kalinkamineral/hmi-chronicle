'use strict';
const { catalog, locationRow, need } = require('./rules.cjs');
const commerce = require('./commerce.cjs');
const equipment = require('./equipment.cjs');
const roadsData = require('./content/roads.json');
const { roadGraph } = require('./content/route.mjs');

const DAY = 86400000;
function isVassalRegiment(reg) {
  if (!reg) return false;
  return String(reg.兵团名 || '').startsWith('封臣军·') || /【封臣征召:[^】]+】/.test(String(reg.备注 || ''));
}
const GRACE_UNTIL = '0868-03-01';

function edgeKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function buildLandRailGraph() {
  const clonedCities = (roadsData.cities || []).map((c) => ({ ...c, xy: [...c.xy] }));
  const clonedRoads = (roadsData.roads || []).map((r) => [...r]);
  const clonedDetails = {
    ...(roadsData.details || {}),
    lengths: [...(roadsData.details?.lengths || [])],
    biomes: [...(roadsData.details?.biomes || [])],
  };
  const { cityById } = roadGraph(clonedCities, clonedRoads, clonedDetails);
  const byKey = new Map();
  const adj = new Map();
  const mainNodes = new Set();
  for (let i = 0; i < clonedRoads.length; i += 1) {
    const [a, b, type] = clonedRoads[i];
    const biome = clonedDetails.biomes[i] || (type === 'sea' ? 'sea' : 'normal');
    if (type === 'sea' || biome === 'wild') continue;
    const ca = cityById.get(a);
    const cb = cityById.get(b);
    if (!ca || !cb) continue;
    const key = edgeKey(a, b);
    if (byKey.has(key)) continue;
    const lenPx = clonedDetails.lengths[i] || Math.hypot(ca.xy[0] - cb.xy[0], ca.xy[1] - cb.xy[1]);
    const midY = (ca.xy[1] + cb.xy[1]) / 2;
    const lat = Math.max(3, Math.min(62, (1087.28 - midY) / 17.1698));
    const km = Math.max(10, Math.round((lenPx * (111.32 * Math.cos((lat * Math.PI) / 180))) / 13.2159 / 10) * 10);
    const rec = {
      key,
      a: a < b ? a : b,
      b: a < b ? b : a,
      aName: (a < b ? ca : cb).city || (a < b ? a : b),
      bName: (a < b ? cb : ca).city || (a < b ? b : a),
      type,
      biome,
      lenPx,
      km,
    };
    byKey.set(key, rec);
    if (type === 'main') {
      mainNodes.add(a);
      mainNodes.add(b);
    }
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push({ key, other: b, rec });
    adj.get(b).push({ key, other: a, rec });
  }
  return { byKey, adj, mainNodes, cityById, totalCount: byKey.size };
}

const RAIL_GRAPH = buildLandRailGraph();
const CATALOG_SITE_MAP = new Map((catalog.sites || []).map((s) => [s.code, s]));

const STANCES = {
  passive: {
    id: 'passive',
    label: '被动观测',
    desc: 'NEOFORCE 只会回应已有联络，不主动干涉地表诸国，常伴随学术团体考察。',
  },
  active: {
    id: 'active',
    label: '主动观测',
    desc: '卑尔根要塞尝试主动与地表各国联络并开展贸易，业务往来回报略增（+5 结晶）。',
  },
  unrestricted: {
    id: 'unrestricted',
    label: '无限制观测',
    desc: '评议会风向强硬，要塞防卫科放宽对索米尼亚诸侯的往来尺度，业务回报增加（+5 结晶）。',
  },
};

const POLICIES = {
  calm: {
    id: 'calm',
    label: '风平浪静',
    desc: '卑尔根要塞与帕琪娜要塞维持大体对峙和平，各项联络与援助受理正常。',
  },
  counter_deepsea: {
    id: 'counter_deepsea',
    label: '反击深海',
    desc: '第十三机动舰队正与深海大举交锋，呈报深海战报额外奖励 +10 阿尔法结晶。',
  },
  marcus_unrest: {
    id: 'marcus_unrest',
    label: '马库斯内乱',
    desc: '首都马库斯星爆发内乱，第十三舰队前往平叛，留守司令部仅受理日常事务申请。',
  },
};

const GIFTS = [
  {
    id: 'gift_cash',
    label: '金钱支持',
    iconKey: 'coin',
    goldCost: 120,
    crystalGain: 25,
    cooldownDays: 180,
    desc: '在不能登陆中央帝国的关键时刻，向卑尔根要塞资助军费经费以换取阿尔法结晶。',
  },
  {
    id: 'gift_artifact',
    label: '贡献宝物',
    iconKey: 'nfCrystal',
    goldCost: 0,
    crystalGain: 35,
    cooldownDays: 90,
    desc: 'NEOFORCE 高价收购地表工艺品与珍奇物件，量大管饱（消耗随身行囊中 1 件物品）。',
  },
  {
    id: 'gift_officer',
    label: '派驻军官',
    iconKey: 'sword',
    goldCost: 40,
    crystalGain: 20,
    cooldownDays: 120,
    desc: 'NEOFORCE 永远凑不满足够的军官，选派精锐随军军官赴要塞轮训交流（军事 >= 14 额外 +5 结晶）。',
  },
  {
    id: 'gift_deepsea_intel',
    label: '呈报深海战报',
    iconKey: 'nfSignal',
    goldCost: 0,
    crystalGain: 30,
    cooldownDays: 60,
    desc: '向行星防卫科呈交深海袭扰情报与残骸样本，助要塞研判帕琪娜动向（反击深海期额外 +10 结晶）。',
  },
];

const BOONS = [
  {
    id: 'boon_military',
    label: '寻求军事支持',
    iconKey: 'nfFleet',
    crystalCost: 35,
    cooldownDays: 180,
    durationDays: 180,
    routine: false,
    once: false,
    effectText: '180 日内全军实战战力 +10%、攻城效率 +10%',
    desc: '聘请 NEOFORCE 武装力量顾问提供军事资料与整编指导，突破当下军事组织上限。',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/neoforce_13th.dds' },
  },
  {
    id: 'boon_administrator',
    label: '请赐舰娘官僚',
    iconKey: 'lawCentral',
    crystalCost: 40,
    cooldownDays: 180,
    durationDays: 180,
    routine: false,
    once: false,
    effectText: '180 日内直辖上限 +1、直辖月税 +8%',
    desc: '由 NEOFORCE 委派通晓典籍与账务的舰娘官僚暂驻幕府，辅佐领地治政理税。',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/character_view/throneroom_hm_neoforce_empire.dds' },
  },
  {
    id: 'boon_doctrine',
    label: '陆军学说与条令',
    iconKey: 'nfDoctrine',
    crystalCost: 30,
    cooldownDays: 180,
    durationDays: 180,
    routine: true,
    once: false,
    effectText: '180 日内常备军维护 -20%、全军实战战力 +5%',
    desc: '引入 NEOFORCE 陆军操典与常备后勤条令，显著压缩养兵开支并提高全军协同效率。',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/neoforce_13th.dds' },
  },
  {
    id: 'boon_base_infra',
    label: '要塞驻扎与基建许可',
    iconKey: 'nfBase',
    crystalCost: 35,
    cooldownDays: 180,
    durationDays: 180,
    routine: true,
    once: false,
    effectText: '180 日内城邑营造/扩建费用 -15%、守城城防抗损 +10%',
    desc: '在领地设立 NEOFORCE 工程驻站，调派技术神甫协助城邑营造、扩建并强化防务工事。',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_scenes/neoforce_high.dds' },
  },
  {
    id: 'boon_railway',
    label: '萌铁奠基与运行权',
    iconKey: 'nfRail',
    crystalCost: 60,
    cooldownDays: 0,
    durationDays: 0,
    routine: false,
    once: true,
    effectText: '立即沿陆路商道铺通首批 2 段轻载铁路，后续可按月自动延展或投资扩轨（已通车段 ×2.2 速，月红利随里程增长）',
    desc: '由技术神甫纳米机器维护的轻载铁路网，沿旧大陆陆路商道逐段向周边通商重镇铺展；车组靠电池低功率运转，赶时间还可烧柴加速。',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/super_hm_train.dds' },
  },
  {
    id: 'boon_spandex',
    label: '请赐氨纶制造经验',
    iconKey: 'spark',
    crystalCost: 45,
    cooldownDays: 0,
    durationDays: 0,
    routine: true,
    once: true,
    effectText: '永久解锁每月 +5 金氨纶商路收益，并令直辖领地民心 +8',
    desc: '引入 NEOFORCE 氨纶种植与丝袜加工装置许可，满足港区与商路的旺盛需求。',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_scenes/hm_train.dds' },
  },
  {
    id: 'boon_deepsea_support',
    label: '申请反深海战术补给',
    iconKey: 'deepsea',
    crystalCost: 30,
    cooldownDays: 60,
    durationDays: 0,
    routine: true,
    once: false,
    effectText: '削弱当前守城深海敌军 35% 兵力，恢复城防 +15%、士气 +12%、存粮 +30 日',
    desc: '仅在我方领地正遭深海围攻时可向行星防卫科求援，获得有限轨道侦察与特种弹药补给。',
    cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/neoforce_13th.dds' },
  },
];

function parseDateMs(raw) {
  const s = String(raw || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return 0;
  return Date.parse(s + 'T00:00:00Z') || 0;
}

function addDaysIso(dateStr, days) {
  const ms = parseDateMs(dateStr);
  if (!ms) return '';
  return new Date(ms + days * DAY).toISOString().slice(0, 10);
}

function currentDate(tables) {
  const raw = String(tables?.global?.[0]?.当前时间 || '0867-01-01').trim();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  return m ? m[1] : '0867-01-01';
}

function ensureNeoforce(meta) {
  if (!meta.neoforce || typeof meta.neoforce !== 'object') {
    meta.neoforce = {
      crystals: 0,
      stance: 'passive',
      policy: 'calm',
      nextSituationMonth: '',
      cooldowns: {},
      buffs: {
        retinueUntil: '',
        administratorUntil: '',
        doctrineUntil: '',
        baseInfraUntil: '',
        railwayUnlocked: false,
        spandexUnlocked: false,
      },
      railways: {
        unlocked: false,
        hub: '',
        edges: [],
        progress: 0,
      },
      history: [],
    };
  }
  const nf = meta.neoforce;
  nf.crystals = Math.max(0, Number(nf.crystals) || 0);
  if (!STANCES[nf.stance]) nf.stance = 'passive';
  if (!POLICIES[nf.policy]) nf.policy = 'calm';
  if (!nf.cooldowns || typeof nf.cooldowns !== 'object') nf.cooldowns = {};
  if (!nf.buffs || typeof nf.buffs !== 'object') nf.buffs = {};
  if (!nf.railways || typeof nf.railways !== 'object') {
    nf.railways = {
      unlocked: Boolean(nf.buffs.railwayUnlocked),
      hub: '',
      edges: [],
      progress: 0,
    };
  }
  if (!Array.isArray(nf.railways.edges)) nf.railways.edges = [];
  nf.railways.edges = nf.railways.edges.filter((k) => RAIL_GRAPH.byKey.has(k));
  nf.railways.progress = Math.max(0, Number(nf.railways.progress) || 0);
  if (nf.buffs.railwayUnlocked) nf.railways.unlocked = true;
  if (!Array.isArray(nf.history)) nf.history = [];
  return nf;
}

function resolveRailHub(tables, meta, nf) {
  if (nf?.railways?.hub && RAIL_GRAPH.adj.has(nf.railways.hub)) return nf.railways.hub;
  const candidates = [
    ...(tables?.domains || []).map((d) => d.据点编号),
    meta?.siteCode,
    's_jinchang',
    's_changan',
  ].filter(Boolean);
  for (const code of candidates) {
    if (RAIL_GRAPH.adj.has(code)) return code;
  }
  return 's_changan';
}

function siteProsperity(tables, code) {
  if (tables) {
    const row = locationRow(tables, code);
    if (row && row.繁荣度 != null) return Number(row.繁荣度) || 0;
  }
  return Number(CATALOG_SITE_MAP.get(code)?.pros) || 2;
}

function railStations(hub, edges) {
  const stations = new Set();
  for (const k of edges || []) {
    const rec = RAIL_GRAPH.byKey.get(k);
    if (!rec) continue;
    stations.add(rec.a);
    stations.add(rec.b);
  }
  if (!stations.size && hub && RAIL_GRAPH.adj.has(hub)) stations.add(hub);
  return stations;
}

function findCorridorFirstEdge(stations, targetSet, builtSet) {
  if (!targetSet.size || !stations.size) return '';
  const dist = new Map();
  const firstEdge = new Map();
  const queue = [];
  for (const st of stations) {
    dist.set(st, 0);
    queue.push([0, st, '']);
  }
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, cur, startKey] = queue.shift();
    if (d > (dist.get(cur) ?? Infinity)) continue;
    if (startKey && targetSet.has(cur) && !stations.has(cur)) return startKey;
    for (const step of RAIL_GRAPH.adj.get(cur) || []) {
      const stepWeight = step.rec.type === 'main' ? step.rec.km : step.rec.km * 1.45;
      const nd = d + stepWeight;
      if (nd < (dist.get(step.other) ?? Infinity)) {
        dist.set(step.other, nd);
        const nextFirst = startKey || (!builtSet.has(step.key) ? step.key : '');
        firstEdge.set(step.other, nextFirst);
        queue.push([nd, step.other, nextFirst]);
      }
    }
  }
  return '';
}

function pickNextRailEdge(tables, meta, existingEdges, hub) {
  const builtSet = new Set(existingEdges || []);
  const stations = railStations(hub, existingEdges);
  if (!stations.size) return null;

  const tradeNodes = new Set();
  const mainTradeNodes = new Set();
  if (tables?.strongholds?.length) {
    const net = commerce.network(tables.strongholds);
    for (const node of net.values()) {
      if (node.system) {
        tradeNodes.add(node.code);
        if (RAIL_GRAPH.mainNodes.has(node.code)) mainTradeNodes.add(node.code);
      }
    }
  }
  const playerNodes = new Set((tables?.domains || []).map((d) => d.据点编号));
  for (const v of meta?.vassals || []) playerNodes.add(v.code);

  const corridorTargets = new Set([...mainTradeNodes].filter((c) => !stations.has(c)));
  const fallbackTargets = new Set([...tradeNodes].filter((c) => !stations.has(c)));
  const corridorEdgeKey =
    findCorridorFirstEdge(stations, corridorTargets, builtSet) ||
    findCorridorFirstEdge(stations, fallbackTargets, builtSet);

  const frontier = new Map();
  for (const st of stations) {
    for (const step of RAIL_GRAPH.adj.get(st) || []) {
      if (builtSet.has(step.key) || frontier.has(step.key)) continue;
      frontier.set(step.key, step.rec);
    }
  }
  if (!frontier.size) return null;

  let best = null;
  let bestScore = -Infinity;
  for (const rec of frontier.values()) {
    const aIn = stations.has(rec.a);
    const bIn = stations.has(rec.b);
    const newEnd = aIn && !bIn ? rec.b : bIn && !aIn ? rec.a : null;
    let score = 0;
    if (rec.key === corridorEdgeKey) score += 900;
    if (rec.type === 'main') score += 500;
    if (rec.lenPx >= 18) score += 180;
    if (newEnd && mainTradeNodes.has(newEnd)) score += 360;
    else if (newEnd && tradeNodes.has(newEnd)) score += 220;
    if (newEnd && playerNodes.has(newEnd)) score += 140;
    score += siteProsperity(tables, newEnd || rec.b) * 12;
    if (!newEnd) score -= 500;
    if (score > bestScore || (score === bestScore && (!best || rec.key.localeCompare(best.key) < 0))) {
      bestScore = score;
      best = rec;
    }
  }
  return best;
}

function railMonthlyGain(tables, nextEdge) {
  if (!nextEdge) return 0;
  const avgPros = (siteProsperity(tables, nextEdge.a) + siteProsperity(tables, nextEdge.b)) / 2;
  return Math.max(25, Math.min(65, Math.round(25 + avgPros * 8)));
}

function railExpandCost(edgeCount, discountPct = 0) {
  const raw = 60 + edgeCount * 10;
  if (!discountPct || discountPct <= 0) return raw;
  return Math.max(20, Math.round((raw * (100 - discountPct)) / 100));
}

function isBuffActive(until, nowDate) {
  if (!until) return false;
  return parseDateMs(until) >= parseDateMs(nowDate);
}

function cooldownRemaining(nf, id, nowDate) {
  const until = nf?.cooldowns?.[id];
  if (!until) return 0;
  const diff = Math.ceil((parseDateMs(until) - parseDateMs(nowDate)) / DAY);
  return Math.max(0, diff);
}

function neoforceModifiers(meta, tables = null) {
  const nf = meta?.neoforce;
  if (!nf || typeof nf !== 'object') {
    return {
      armyMult: 1,
      siegeMult: 1,
      upkeepMult: 1,
      buildDiscountPct: 0,
      defenseBonus: 0,
      domainLimitDelta: 0,
      directTaxPct: 0,
      monthlyDividend: 0,
      railDividend: 0,
      railwayUnlocked: false,
      railwayEdges: [],
      spandexUnlocked: false,
    };
  }
  const nowDate =
    typeof tables === 'string'
      ? tables.slice(0, 10)
      : tables
        ? currentDate(tables)
        : (meta.lastSettlement?.date || '0867-01-01');
  const b = nf.buffs || {};
  const retinueOn = isBuffActive(b.retinueUntil, nowDate);
  const adminOn = isBuffActive(b.administratorUntil, nowDate);
  const doctrineOn = isBuffActive(b.doctrineUntil, nowDate);
  const baseInfraOn = isBuffActive(b.baseInfraUntil, nowDate);
  const railwayEdges = Array.isArray(nf.railways?.edges)
    ? nf.railways.edges.filter((k) => RAIL_GRAPH.byKey.has(k))
    : [];
  const railwayUnlocked = Boolean(nf.railways?.unlocked || b.railwayUnlocked);
  const spandexUnlocked = Boolean(b.spandexUnlocked);
  const hasDomain = typeof tables === 'string' || !tables || (tables.domains || []).length > 0;
  const railDividend = railwayUnlocked && hasDomain ? Math.min(24, 3 + railwayEdges.length * 2) : 0;
  const monthlyDividend = railDividend + (spandexUnlocked ? 5 : 0);
  return {
    armyMult: Number(((retinueOn ? 1.1 : 1) * (doctrineOn ? 1.05 : 1)).toFixed(4)),
    siegeMult: retinueOn ? 1.1 : 1,
    upkeepMult: doctrineOn ? 0.8 : 1,
    buildDiscountPct: baseInfraOn ? 15 : 0,
    defenseBonus: baseInfraOn ? 0.1 : 0,
    domainLimitDelta: adminOn ? 1 : 0,
    directTaxPct: adminOn ? 8 : 0,
    monthlyDividend,
    railDividend,
    railwayUnlocked,
    railwayEdges,
    spandexUnlocked,
  };
}

function heroAccount(tables) {
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const row = (tables.stats || []).find((r) => r.角色姓名 === heroName);
  need(row, '主角账目缺失');
  return { heroName, row, money: Number(row.金钱) || 0 };
}

function heroMartial(tables, meta = null) {
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const sk = (tables.skills || []).find((s) => s.角色姓名 === heroName && s.技能 === '军事');
  const eqBonus = meta ? (Number(equipment.computeBonuses(tables, meta).军事) || 0) : 0;
  return Math.min(30, (Number(sk?.数值) || 10) + eqBonus);
}

function findTradableItems(tables, meta = null) {
  return (tables.items || []).filter(
    (it) =>
      (Number(it.数量) || 1) > 0 &&
      !/任务关键|不可出售|^已装备/.test(String(it.状态 || '')) &&
      !(meta && equipment.isEquipped(tables, meta, it.物品名称))
  );
}

function hasDeepseaIntel(meta) {
  const ds = meta?.deepsea;
  const hasActiveDeepsea = (meta?.defensiveSieges || []).some((s) => !s.resolved && s.source === 'deepsea');
  const hasNpc = (ds?.npcRaids || []).length > 0;
  const hasHist = (ds?.history || []).length > 0;
  return hasActiveDeepsea || hasNpc || hasHist;
}

function tickMonthly(tables, meta, dateStr) {
  const nf = meta?.neoforce;
  const notes = [];
  if (!nf || typeof nf !== 'object') return { notes };
  const date = String(dateStr || currentDate(tables)).slice(0, 10);
  ensureNeoforce(meta);
  if (nf.railways?.unlocked) {
    const hub = resolveRailHub(tables, meta, nf);
    nf.railways.hub = hub;
    const nextEdge = pickNextRailEdge(tables, meta, nf.railways.edges, hub);
    if (nextEdge) {
      const gain = railMonthlyGain(tables, nextEdge);
      nf.railways.progress = (Number(nf.railways.progress) || 0) + gain;
      if (nf.railways.progress >= 100) {
        nf.railways.progress = Math.max(0, nf.railways.progress - 100);
        nf.railways.edges.push(nextEdge.key);
        notes.push(`萌铁沿商路自动贯通新段：${nextEdge.aName}—${nextEdge.bName}（已通车 ${nf.railways.edges.length} 段）`);
      } else {
        notes.push(`萌铁铺轨推进：${nextEdge.aName}—${nextEdge.bName}（${nf.railways.progress}%）`);
      }
    }
  }
  const monthKey = date.slice(0, 7);
  if (date >= GRACE_UNTIL && nf.nextSituationMonth !== monthKey) {
    nf.nextSituationMonth = monthKey;
    const roll = Math.random();
    if (roll < 0.15) {
      const policyKeys = Object.keys(POLICIES).filter((k) => k !== nf.policy);
      const nextPolicy = policyKeys[Math.floor(Math.random() * policyKeys.length)];
      nf.policy = nextPolicy;
      notes.push(`卑尔根要塞通告：星海局势转为「${POLICIES[nextPolicy].label}」`);
    } else if (roll < 0.25) {
      const stanceKeys = Object.keys(STANCES).filter((k) => k !== nf.stance);
      const nextStance = stanceKeys[Math.floor(Math.random() * stanceKeys.length)];
      nf.stance = nextStance;
      notes.push(`卑尔根要塞通告：观测姿态调整为「${STANCES[nextStance].label}」`);
    }
  }
  return { notes };
}

function neoforceState(tables, meta) {
  const nf = meta?.neoforce
    ? ensureNeoforce(meta)
    : {
        crystals: 0,
        stance: 'passive',
        policy: 'calm',
        cooldowns: {},
        buffs: {},
        railways: { unlocked: false, hub: '', edges: [], progress: 0 },
        history: [],
      };
  const nowDate = currentDate(tables);
  const money = tables ? (heroAccount(tables).money || 0) : 0;
  const martial = tables ? heroMartial(tables, meta) : 10;
  const tradableItems = tables ? findTradableItems(tables, meta) : [];
  const ownRegiments = (tables?.regiments || []).filter((r) => !isVassalRegiment(r));
  const hasIntel = hasDeepseaIntel(meta);
  const activeDeepseaSiege = (meta?.defensiveSieges || []).find((s) => !s.resolved && s.source === 'deepsea');
  const stanceBonus = nf.stance === 'active' || nf.stance === 'unrestricted' ? 5 : 0;
  const mods = neoforceModifiers(meta, tables);

  const hub = resolveRailHub(tables, meta, nf);
  const railEdges = (nf.railways?.edges || []).map((k) => RAIL_GRAPH.byKey.get(k)).filter(Boolean);
  const railStationsSet = railStations(hub, nf.railways?.edges || []);
  const nextEdge = pickNextRailEdge(tables, meta, nf.railways?.edges || [], hub);
  const expandCost = railExpandCost(railEdges.length, mods.buildDiscountPct);
  let expandReason = '';
  if (!mods.railwayUnlocked) expandReason = '须先申领「萌铁奠基与运行权」';
  else if (meta?.battle || meta?.campaign) expandReason = '出征或战阵交锋中不可主持铺轨';
  else if (!nextEdge) expandReason = '旧大陆主要陆路商道已全部铺通萌铁';
  else if (money < expandCost) expandReason = `金币不足（需 ${expandCost} 金）`;
  const railways = {
    unlocked: mods.railwayUnlocked,
    hub,
    hubName: RAIL_GRAPH.cityById.get(hub)?.city || hub,
    edges: railEdges,
    edgeKeys: railEdges.map((e) => e.key),
    stationCount: mods.railwayUnlocked ? railStationsSet.size : 0,
    totalLandEdges: RAIL_GRAPH.totalCount,
    progress: mods.railwayUnlocked ? Number(nf.railways?.progress) || 0 : 0,
    nextEdge,
    monthlyProgressGain: nextEdge ? railMonthlyGain(tables, nextEdge) : 0,
    monthlyDividend: mods.railDividend,
    expandCost,
    canExpand: !expandReason,
    expandReason,
  };

  const gifts = GIFTS.map((g) => {
    const cd = cooldownRemaining(nf, g.id, nowDate);
    let gain = g.crystalGain + stanceBonus;
    if (g.id === 'gift_officer' && martial >= 14) gain += 5;
    if (g.id === 'gift_deepsea_intel' && nf.policy === 'counter_deepsea') gain += 10;
    let reason = '';
    if (meta?.battle || meta?.campaign) reason = '出征或交战中暂不可办理要塞往来';
    else if (cd > 0) reason = `冷却中，尚余 ${cd} 日`;
    else if (g.goldCost > 0 && money < g.goldCost) reason = `金币不足（需 ${g.goldCost} 金）`;
    else if (g.id === 'gift_artifact' && !tradableItems.length) reason = '随身行囊中暂无可收购的物品';
    else if (g.id === 'gift_officer' && !ownRegiments.length && martial < 12) reason = '须拥有直属兵团或主角军事 >= 12';
    else if (g.id === 'gift_deepsea_intel' && !hasIntel) reason = '近期尚无深海袭扰或守城战报可呈交';
    return {
      ...g,
      effectiveGain: gain,
      cooldownDaysLeft: cd,
      canExecute: !reason,
      reason,
    };
  });

  const boons = BOONS.map((b) => {
    const cd = cooldownRemaining(nf, b.id, nowDate);
    const unlocked =
      (b.id === 'boon_railway' && mods.railwayUnlocked) ||
      (b.id === 'boon_spandex' && Boolean(nf.buffs.spandexUnlocked));
    let activeUntil = '';
    if (b.id === 'boon_military' && isBuffActive(nf.buffs.retinueUntil, nowDate)) activeUntil = nf.buffs.retinueUntil;
    if (b.id === 'boon_administrator' && isBuffActive(nf.buffs.administratorUntil, nowDate)) activeUntil = nf.buffs.administratorUntil;
    if (b.id === 'boon_doctrine' && isBuffActive(nf.buffs.doctrineUntil, nowDate)) activeUntil = nf.buffs.doctrineUntil;
    if (b.id === 'boon_base_infra' && isBuffActive(nf.buffs.baseInfraUntil, nowDate)) activeUntil = nf.buffs.baseInfraUntil;

    let reason = '';
    if (unlocked) reason = '已永久解锁';
    else if (meta?.battle) reason = '战阵交锋中暂不可申请援助';
    else if (nf.policy === 'marcus_unrest' && !b.routine) reason = '马库斯内乱期间，留守司令部仅受理日常事务申请';
    else if (cd > 0) reason = `冷却中，尚余 ${cd} 日`;
    else if (nf.crystals < b.crystalCost) reason = `阿尔法结晶不足（需 ${b.crystalCost}，当前 ${nf.crystals}）`;
    else if (b.id === 'boon_deepsea_support' && !activeDeepseaSiege) reason = '仅在我方领地正遭深海围攻时可申请';

    return {
      ...b,
      unlocked,
      activeUntil,
      cooldownDaysLeft: cd,
      canExecute: !reason,
      reason,
    };
  });

  const activeBuffs = [];
  if (isBuffActive(nf.buffs.retinueUntil, nowDate)) {
    activeBuffs.push({ id: 'retinue', label: 'NEOFORCE 常备军顾问', until: nf.buffs.retinueUntil, detail: '全军战力 +10% · 攻城 +10%' });
  }
  if (isBuffActive(nf.buffs.administratorUntil, nowDate)) {
    activeBuffs.push({ id: 'administrator', label: '聘请舰娘官僚', until: nf.buffs.administratorUntil, detail: '直辖上限 +1 · 直辖月税 +8%' });
  }
  if (isBuffActive(nf.buffs.doctrineUntil, nowDate)) {
    activeBuffs.push({ id: 'doctrine', label: 'NEOFORCE 陆军学说', until: nf.buffs.doctrineUntil, detail: '常备军维护 -20% · 全军战力 +5%' });
  }
  if (isBuffActive(nf.buffs.baseInfraUntil, nowDate)) {
    activeBuffs.push({ id: 'base_infra', label: '要塞驻扎与基建许可', until: nf.buffs.baseInfraUntil, detail: '城邑营造/扩建 -15% · 守城抗损 +10%' });
  }
  if (mods.railwayUnlocked) {
    activeBuffs.push({
      id: 'railway',
      label: '萌铁轻载铁路网',
      until: '永久',
      detail: `已通车 ${railEdges.length} 段（${railways.stationCount} 站）· 沿线 ×2.2 速 · 月红利 +${mods.railDividend} 金`,
    });
  }
  if (nf.buffs.spandexUnlocked) {
    activeBuffs.push({ id: 'spandex', label: '氨纶与丝袜商路', until: '永久', detail: '月红利 +5 金' });
  }

  return {
    crystals: nf.crystals,
    stance: STANCES[nf.stance],
    policy: POLICIES[nf.policy],
    modifiers: mods,
    activeBuffs,
    gifts,
    boons,
    railways,
    tradableItems: tradableItems.map((it) => ({ rowId: it.row_id, name: it.物品名称, qty: Number(it.数量) || 1 })),
    history: (nf.history || []).slice(0, 10),
  };
}

function executeNeoforce(tables, meta, a) {
  const nf = ensureNeoforce(meta);
  const mode = String(a.mode || '').trim();
  const id = String(a.id || '').trim();
  const date = currentDate(tables);
  const acc = heroAccount(tables);
  const stateView = neoforceState(tables, meta);

  if (mode === 'gift') {
    const spec = stateView.gifts.find((g) => g.id === id);
    need(spec, '未知的 NEOFORCE 业务往来项');
    need(spec.canExecute, spec.reason || '当前不可执行该项业务往来');

    if (spec.goldCost > 0) {
      acc.row.金钱 = acc.money - spec.goldCost;
    }
    let detail = '';
    if (id === 'gift_artifact') {
      const items = findTradableItems(tables, meta);
      const picked = (a.itemRowId != null ? items.find((it) => Number(it.row_id) === Number(a.itemRowId)) : null) || items[0];
      need(picked, '随身行囊中暂无可收购的物品');
      const itemName = picked.物品名称;
      const qty = Number(picked.数量) || 1;
      if (qty > 1) picked.数量 = qty - 1;
      else {
        const idx = tables.items.indexOf(picked);
        if (idx >= 0) tables.items.splice(idx, 1);
      }
      detail = `（交割「${itemName}」×1）`;
    } else if (id === 'gift_officer') {
      detail = heroMartial(tables, meta) >= 14 ? '（高阶军官评定加成 +5 结晶）' : '';
    } else if (id === 'gift_deepsea_intel') {
      detail = nf.policy === 'counter_deepsea' ? '（反击深海战时急件 +10 结晶）' : '';
    }

    nf.crystals += spec.effectiveGain;
    if (spec.cooldownDays > 0) nf.cooldowns[id] = addDaysIso(date, spec.cooldownDays);
    const summary = `完成「${spec.label}」${detail}${spec.goldCost ? `（-${spec.goldCost} 金）` : ''}，获拨阿尔法结晶 +${spec.effectiveGain}（现存 ${nf.crystals}）。`;
    nf.history.unshift({ date, kind: 'gift', id, title: spec.label, deltaCrystals: spec.effectiveGain, summary });
    nf.history = nf.history.slice(0, 16);

    return {
      mode,
      id,
      goldCost: spec.goldCost,
      crystalDelta: spec.effectiveGain,
      crystals: nf.crystals,
      message: `NEOFORCE 业务往来 · ${summary}`,
    };
  }

  if (mode === 'boon') {
    const spec = stateView.boons.find((b) => b.id === id);
    need(spec, '未知的 NEOFORCE 援助申请');
    need(spec.canExecute, spec.reason || '当前不可申请该项援助');

    nf.crystals -= spec.crystalCost;
    if (spec.cooldownDays > 0) nf.cooldowns[id] = addDaysIso(date, spec.cooldownDays);
    let effectMsg = '';
    const storyEvents = [];

    if (id === 'boon_military') {
      const until = addDaysIso(date, spec.durationDays);
      nf.buffs.retinueUntil = until;
      effectMsg = `获派军事顾问至 ${until}（全军战力 +10%、攻城效率 +10%）`;
      storyEvents.push({
        id: 'hmnf_0004',
        kind: 'neoforce',
        kicker: '卑尔根要塞 · 行星防卫科复函',
        title: 'NEOFORCE 军事支持抵港',
        badge: '全军战力 +10% · 攻城 +10%',
        quote: '很高兴您能选择 NEOFORCE 作为武装力量顾问，我们已为您备妥军事整编资料。',
        paragraphs: [
          `卑尔根要塞防卫司令部致信${acc.heroName}：愿你长治久安，国祚永延。`,
          `随信送达的加密资料匣与教官简报将在未来 ${spec.durationDays} 日内协助你整顿军制、强化协同作战与攻城组织效率。`,
        ],
        confirmLabel: '整军受领',
        cg: spec.cg,
      });
    } else if (id === 'boon_administrator') {
      const until = addDaysIso(date, spec.durationDays);
      nf.buffs.administratorUntil = until;
      effectMsg = `舰娘官僚辅政至 ${until}（直辖上限 +1、直辖月税 +8%）`;
      storyEvents.push({
        id: 'hmnf_0006',
        kind: 'neoforce',
        kicker: '卑尔根要塞 · 评议会准函',
        title: '舰娘官僚抵幕辅政',
        badge: '直辖上限 +1 · 直辖月税 +8%',
        quote: 'NEOFORCE 评议会已准许你的请求，通晓中原典籍与港务账册的舰娘官僚将暂驻幕府。',
        paragraphs: [
          `卑尔根要塞防卫司令部致信${acc.heroName}：愿你民康物阜，繁荣昌盛。`,
          `未来 ${spec.durationDays} 日内，她将协助梳理郡县赋役账册，使你多承一处直辖领地并提升直辖税收。`,
        ],
        confirmLabel: '礼迎入幕',
        cg: spec.cg,
      });
    } else if (id === 'boon_doctrine') {
      const until = addDaysIso(date, spec.durationDays);
      nf.buffs.doctrineUntil = until;
      effectMsg = `引入 NEOFORCE 陆军学说至 ${until}（常备军维护 -20%、全军战力 +5%）`;
      storyEvents.push({
        id: 'hmnf_doctrine',
        kind: 'neoforce',
        kicker: '卑尔根要塞 · 陆军操典复函',
        title: 'NEOFORCE 陆军学说颁行',
        badge: '常备军维护 -20% · 全军战力 +5%',
        quote: '精简的补给链与标准化操典，比多养十队散兵更能决定旧大陆的胜负。',
        paragraphs: [
          `行星防卫科向${acc.heroName}移交了适用于地表陆战的编装与后勤条令简本。`,
          `未来 ${spec.durationDays} 日内，麾下常备兵团维护费降低 20%，全军临阵协同战力提升 5%。`,
        ],
        confirmLabel: '颁行各营',
        cg: spec.cg,
      });
    } else if (id === 'boon_base_infra') {
      const until = addDaysIso(date, spec.durationDays);
      nf.buffs.baseInfraUntil = until;
      effectMsg = `设立 NEOFORCE 工程驻站至 ${until}（城邑营造/扩建 -15%、守城城防抗损 +10%）`;
      storyEvents.push({
        id: 'hmnf_base_infra',
        kind: 'neoforce',
        kicker: '卑尔根要塞 · 驻站工程许可',
        title: 'NEOFORCE 工程驻站落成',
        badge: '城邑营造/扩建 -15% · 守城抗损 +10%',
        quote: '只要给技术神甫划出一块营盘与几车灰浆，城墙、码头与铁轨都能省下一大笔银钱。',
        paragraphs: [
          `卑尔根要塞工程队已获准在${acc.heroName}的领地设立临时驻站。`,
          `未来 ${spec.durationDays} 日内，城邑通用/特殊建筑营造、城邑扩建与萌铁扩轨费用一律减免 15%，守城城防抗损提升 10%。`,
        ],
        confirmLabel: '划地立站',
        cg: spec.cg,
      });
    } else if (id === 'boon_railway') {
      nf.buffs.railwayUnlocked = true;
      const hub = resolveRailHub(tables, meta, nf);
      nf.railways = { unlocked: true, hub, edges: [], progress: 0 };
      const initialSegments = [];
      for (let i = 0; i < 2; i += 1) {
        const seg = pickNextRailEdge(tables, meta, nf.railways.edges, hub);
        if (!seg) break;
        nf.railways.edges.push(seg.key);
        initialSegments.push(`${seg.aName}—${seg.bName}`);
      }
      const initialDiv = Math.min(24, 3 + nf.railways.edges.length * 2);
      effectMsg = `已奠基萌铁轻载铁路网，首批沿陆路商道贯通 ${initialSegments.join('、')}（共 ${nf.railways.edges.length} 段，月红利 +${initialDiv} 金）`;
      storyEvents.push({
        id: 'hmnf_0011',
        kind: 'neoforce',
        kicker: '卑尔根要塞 · 基建协定',
        title: '萌铁的奠基',
        badge: `首批通车 ${nf.railways.edges.length} 段 · 沿线 ×2.2 速`,
        quote: '没有火车头，车组靠电池低功率运转，赶时间还可以烧柴加速——更适合中世纪体质的铁路。',
        paragraphs: [
          `由 NEOFORCE 技术神甫纳米机器维护的轻载铁路网已自${RAIL_GRAPH.cityById.get(hub)?.city || hub}动工，首批贯通 ${initialSegments.join('、')}。`,
          '此后每月初将依沿线繁荣度自动向外延展，你也可直接投资加速铺轨；凡已通车的陆路商段均可乘坐萌铁 ×2.2 速疾行，商运月红利亦随通车里程阶梯增长。',
        ],
        confirmLabel: '伟大的时代',
        cg: spec.cg,
      });
    } else if (id === 'boon_spandex') {
      nf.buffs.spandexUnlocked = true;
      for (const d of tables.domains || []) {
        d.民众好感 = Math.min(100, (Number(d.民众好感) || 0) + 8);
      }
      effectMsg = '已永久引入「氨纶与丝袜工坊」（每月 +5 金商路收益，直辖领地民心 +8）';
      storyEvents.push({
        id: 'hmnf_spandex',
        kind: 'neoforce',
        kicker: '卑尔根要塞 · 轻工许可',
        title: '氨纶种植与丝袜工坊落成',
        badge: '月红利 +5 金 · 直辖民心 +8',
        quote: '氨纶是从地里长出来的——经由进口的简单装置加工，便成了港区最紧俏的织物。',
        paragraphs: [
          '技术神甫交付了便携式纤维加工机与育种图谱，港区织坊随即昼夜轰鸣起来。',
          '无论东方王朝还是西海商港，对这种新奇织物的追捧都为你的府库添上了一笔细水长流的财源。',
        ],
        confirmLabel: '开工投产',
        cg: spec.cg,
      });
    } else if (id === 'boon_deepsea_support') {
      const siege = (meta.defensiveSieges || []).find((s) => !s.resolved && s.source === 'deepsea');
      need(siege, '当前没有正遭深海围攻的我方据点');
      for (const u of siege.enemyUnits || []) {
        if (u.squads <= 0) continue;
        const cut = Math.max(1, Math.round(u.hp * 0.35));
        u.hp = Math.max(1, u.hp - cut);
        u.squads = Math.max(1, Math.ceil(u.hp / Math.max(1, u.hpPerSquad)));
      }
      siege.wallIntegrity = Math.min(100, (Number(siege.wallIntegrity) || 0) + 15);
      siege.garrisonMorale = Math.min(100, (Number(siege.garrisonMorale) || 0) + 12);
      siege.supplyDays = (Number(siege.supplyDays) || 0) + 30;
      siege.log.push(`${date}：获卑尔根要塞反深海战术补给，敌军受损 35%，城防 +15%、士气 +12%、存粮 +30 日。`);
      siege.log = siege.log.slice(-10);
      effectMsg = `已驰援${siege.siteName}守军（深海围军受创 35%，城防 +15%、士气 +12%、存粮 +30 日）`;
      storyEvents.push({
        id: 'hmnf_deepsea_aid',
        kind: 'neoforce',
        kicker: '卑尔根要塞 · 行星防卫科支援',
        title: `${siege.siteName}反深海补给空投`,
        badge: '深海受创 35% · 城防 +15% · 存粮 +30 日',
        quote: '帕琪娜的爪牙休想在我们的观测扇区肆意妄为——补给舱已按标定坐标投放。',
        paragraphs: [
          `行星防卫科基于对深海的共同戒备，向${siege.siteName}守军投放了一批特种破甲弹药、急救包与干粮。`,
          '要塞仍遵守有限干涉准则，不会替你包办地面决战，但城头守军的压力已然大减。',
        ],
        confirmLabel: '坚守待战',
        cg: spec.cg,
      });
    }

    const summary = `申领「${spec.label}」（-${spec.crystalCost} 结晶，余 ${nf.crystals}）：${effectMsg}。`;
    nf.history.unshift({ date, kind: 'boon', id, title: spec.label, deltaCrystals: -spec.crystalCost, summary });
    nf.history = nf.history.slice(0, 16);

    return {
      mode,
      id,
      crystalDelta: -spec.crystalCost,
      crystals: nf.crystals,
      storyEvents,
      message: `NEOFORCE 援助 · ${summary}`,
    };
  }

  if (mode === 'rail_expand') {
    const rw = stateView.railways;
    need(rw.unlocked, '须先申领「萌铁奠基与运行权」');
    need(rw.canExpand, rw.expandReason || '当前不可继续铺设萌铁');
    const seg = rw.nextEdge;
    need(seg, '已无可铺设的陆路商道');
    acc.row.金钱 = acc.money - rw.expandCost;
    nf.railways.hub = rw.hub;
    nf.railways.edges.push(seg.key);
    nf.railways.progress = 0;
    const nextDiv = Math.min(24, 3 + nf.railways.edges.length * 2);
    const summary = `投资扩建萌铁（-${rw.expandCost} 金），贯通「${seg.aName}—${seg.bName}」（累计 ${nf.railways.edges.length} 段，月红利 +${nextDiv} 金）。`;
    nf.history.unshift({ date, kind: 'rail_expand', id: seg.key, title: `铺轨：${seg.aName}—${seg.bName}`, deltaCrystals: 0, summary });
    nf.history = nf.history.slice(0, 16);
    return {
      mode,
      edge: seg,
      goldCost: rw.expandCost,
      nextMoney: acc.row.金钱,
      railCount: nf.railways.edges.length,
      message: `萌铁扩轨 · ${summary}`,
    };
  }

  need(false, '未知的 NEOFORCE 操作类型（仅支持 gift / boon / rail_expand）');
}

function summaryForContext(tables, meta) {
  const nf = meta?.neoforce;
  if (!nf || typeof nf !== 'object') return null;
  const st = neoforceState(tables, meta);
  const hasAny =
    st.crystals > 0 ||
    st.activeBuffs.length > 0 ||
    st.history.length > 0 ||
    nf.stance !== 'passive' ||
    nf.policy !== 'calm';
  if (!hasAny) return null;
  return {
    crystals: st.crystals,
    stance: st.stance.label,
    policy: st.policy.label,
    activeBuffs: st.activeBuffs.map((b) => `${b.label}（${b.detail}，至${b.until}）`),
    ...(st.railways.unlocked
      ? {
          railways: {
            segments: st.railways.edges.length,
            stations: st.railways.stationCount,
            lines: st.railways.edges.slice(0, 8).map((e) => `${e.aName}—${e.bName}`),
            nextSegment: st.railways.nextEdge ? `${st.railways.nextEdge.aName}—${st.railways.nextEdge.bName}（${st.railways.progress}%）` : '已贯通',
          },
        }
      : {}),
    recentHistory: st.history.slice(0, 4).map((h) => `${h.date} ${h.summary}`),
  };
}

module.exports = {
  STANCES,
  POLICIES,
  GIFTS,
  BOONS,
  edgeKey,
  ensureNeoforce,
  neoforceModifiers,
  neoforceState,
  executeNeoforce,
  tickMonthly,
  summaryForContext,
};

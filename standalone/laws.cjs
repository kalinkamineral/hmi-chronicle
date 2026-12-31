'use strict';
const { need, strategy } = require('./rules.cjs');

const LAW_COST = 35;
const LAW_COOLDOWN_DAYS = 60;

const DEFAULT_LAWS = Object.freeze({
  centralization: 'balanced',
  taxation: 'standard',
  military: 'standard',
  portPolicy: 'standard',
});

const LAW_GROUPS = [
  {
    id: 'centralization',
    name: '统辖法 · 中央特权',
    summary: '权衡直辖上限、封臣纳贡与封臣动员规模。',
    options: [
      {
        id: 'loose',
        label: '松散分封',
        pros: '封臣纳贡 +15%，封臣可动员兵力 +20%',
        cons: '直辖领地上限 -1',
        mods: { domainLimitDelta: -1, directTaxPct: 0, vassalTaxMult: 1.15, vassalLevyMult: 1.2 },
      },
      {
        id: 'balanced',
        label: '有限权威',
        pros: '直辖与封臣权责均衡（默认）',
        cons: '无额外偏向加成',
        mods: { domainLimitDelta: 0, directTaxPct: 0, vassalTaxMult: 1, vassalLevyMult: 1 },
      },
      {
        id: 'centralized',
        label: '集中资源',
        pros: '直辖领地上限 +2，直辖月税 +8%',
        cons: '封臣纳贡 -15%',
        mods: { domainLimitDelta: 2, directTaxPct: 8, vassalTaxMult: 0.85, vassalLevyMult: 1 },
      },
    ],
  },
  {
    id: 'taxation',
    name: '税役法 · 租庸调度',
    summary: '决定直辖月税税率与民心自然走向。',
    options: [
      {
        id: 'light',
        label: '轻徭薄赋',
        pros: '每月初所有直辖领地民心 +4',
        cons: '直辖月税 -12%',
        mods: { directTaxPct: -12, opinionMonthlyDelta: 4, appeaseCostMult: 1 },
      },
      {
        id: 'standard',
        label: '常例税制',
        pros: '赋役平稳，民心无额外损耗（默认）',
        cons: '无额外税收增幅',
        mods: { directTaxPct: 0, opinionMonthlyDelta: 0, appeaseCostMult: 1 },
      },
      {
        id: 'heavy',
        label: '严核商税',
        pros: '直辖月税 +16%',
        cons: '每月初直辖民心 -3，巡城安民费 +20%',
        mods: { directTaxPct: 16, opinionMonthlyDelta: -3, appeaseCostMult: 1.2 },
      },
    ],
  },
  {
    id: 'military',
    name: '军制法 · 兵役粮饷',
    summary: '调节常备军战力、军饷开支与城防耐久。',
    options: [
      {
        id: 'elite',
        label: '精兵募役',
        pros: '全军实战战力 +10%',
        cons: '常备军月维护费 +15%',
        mods: { armyMult: 1.1, upkeepMult: 1.15, defenseBonus: 0 },
      },
      {
        id: 'standard',
        label: '府兵常备',
        pros: '战力与军饷保持常例（默认）',
        cons: '无专项偏向',
        mods: { armyMult: 1, upkeepMult: 1, defenseBonus: 0 },
      },
      {
        id: 'garrison',
        label: '屯田守备',
        pros: '常备军月维护费 -18%，守城耐久与抗压 +25%',
        cons: '野战实战战力 -6%',
        mods: { armyMult: 0.94, upkeepMult: 0.82, defenseBonus: 0.25 },
      },
    ],
  },
  {
    id: 'portPolicy',
    name: '港区法 · 港务管治',
    summary: '界定港区地产偏向自由商港抑或战备军港。',
    options: [
      {
        id: 'trade',
        label: '宽松商港',
        pros: '每座直辖港区领地月税额外 +2 金',
        cons: '港区每月初控制力恢复 -2（5 → 3）',
        mods: { portFlatBonus: 2, portControlDelta: -2, siegeMult: 1, directTaxPct: 0 },
      },
      {
        id: 'standard',
        label: '港区常制',
        pros: '每月初港区控制力固定 +5（默认）',
        cons: '无额外战备或商港加成',
        mods: { portFlatBonus: 0, portControlDelta: 0, siegeMult: 1, directTaxPct: 0 },
      },
      {
        id: 'martial',
        label: '戒严军港',
        pros: '港区月初控制恢复 +4（5 → 9），攻守城效率 +15%',
        cons: '直辖月税 -8%',
        mods: { portFlatBonus: 0, portControlDelta: 4, siegeMult: 1.15, directTaxPct: -8 },
      },
    ],
  },
];

const GROUP_BY_ID = new Map(LAW_GROUPS.map((g) => [g.id, g]));

function parseDateMs(raw) {
  const s = String(raw || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return 0;
  return Date.parse(s + 'T00:00:00Z') || 0;
}

function addDaysIso(dateStr, days) {
  const ms = parseDateMs(dateStr);
  if (!ms) return '';
  return new Date(ms + days * 86400000).toISOString().slice(0, 10);
}

function currentLaws(meta) {
  const raw = meta?.laws || {};
  const out = {};
  for (const g of LAW_GROUPS) {
    const val = raw[g.id];
    out[g.id] = g.options.some((o) => o.id === val) ? val : DEFAULT_LAWS[g.id];
  }
  return out;
}

function lawModifiers(meta) {
  const active = currentLaws(meta);
  const mods = {
    domainLimitDelta: 0,
    directTaxPct: 0,
    vassalTaxMult: 1,
    vassalLevyMult: 1,
    opinionMonthlyDelta: 0,
    appeaseCostMult: 1,
    armyMult: 1,
    upkeepMult: 1,
    defenseBonus: 0,
    portFlatBonus: 0,
    portControlDelta: 0,
    siegeMult: 1,
  };
  for (const g of LAW_GROUPS) {
    const opt = g.options.find((o) => o.id === active[g.id]) || g.options[1];
    const m = opt.mods || {};
    if (m.domainLimitDelta) mods.domainLimitDelta += m.domainLimitDelta;
    if (m.directTaxPct) mods.directTaxPct += m.directTaxPct;
    if (m.vassalTaxMult && m.vassalTaxMult !== 1) mods.vassalTaxMult *= m.vassalTaxMult;
    if (m.vassalLevyMult && m.vassalLevyMult !== 1) mods.vassalLevyMult *= m.vassalLevyMult;
    if (m.opinionMonthlyDelta) mods.opinionMonthlyDelta += m.opinionMonthlyDelta;
    if (m.appeaseCostMult && m.appeaseCostMult !== 1) mods.appeaseCostMult *= m.appeaseCostMult;
    if (m.armyMult && m.armyMult !== 1) mods.armyMult *= m.armyMult;
    if (m.upkeepMult && m.upkeepMult !== 1) mods.upkeepMult *= m.upkeepMult;
    if (m.defenseBonus) mods.defenseBonus += m.defenseBonus;
    if (m.portFlatBonus) mods.portFlatBonus += m.portFlatBonus;
    if (m.portControlDelta) mods.portControlDelta += m.portControlDelta;
    if (m.siegeMult && m.siegeMult !== 1) mods.siegeMult *= m.siegeMult;
  }
  return mods;
}

function lawsState(tables, meta) {
  const active = currentLaws(meta);
  const mods = lawModifiers(meta);
  const curDate = strategy.extractGameDate(tables?.global?.[0]?.当前时间) || '0867-01-01';
  const curMs = parseDateMs(curDate);
  const heroName = tables?.protagonist?.[0]?.姓名 || '';
  const statRow = (tables?.stats || []).find((r) => r.角色姓名 === heroName);
  const money = Number(statRow?.金钱 ?? 0);
  const cooldowns = meta?.lawCooldowns || {};
  const roleBlocked = meta?.role !== 'lord';
  const groups = LAW_GROUPS.map((g) => {
    const until = cooldowns[g.id] || '';
    const cdLeft = until && curMs ? Math.max(0, Math.ceil((parseDateMs(until) - curMs) / 86400000)) : 0;
    const currentId = active[g.id];
    const currentOpt = g.options.find((o) => o.id === currentId) || g.options[1];
    return {
      id: g.id,
      name: g.name,
      summary: g.summary,
      current: currentId,
      currentLabel: currentOpt.label,
      cooldownUntil: cdLeft > 0 ? until : '',
      cooldownDays: cdLeft,
      cost: LAW_COST,
      options: g.options.map((o) => {
        const isCurrent = o.id === currentId;
        let reason = '';
        if (isCurrent) reason = '当前施行中';
        else if (roleBlocked) reason = '仅领主可颁行或更改内政法案';
        else if (meta?.battle) reason = '战中不可改法';
        else if (cdLeft > 0) reason = `改法冷却中（还剩 ${cdLeft} 日，${until} 后可再改）`;
        else if (money < LAW_COST) reason = `金币不足（需 ${LAW_COST} 金）`;
        return {
          id: o.id,
          label: o.label,
          pros: o.pros,
          cons: o.cons,
          isCurrent,
          canEnact: !reason,
          reason,
        };
      }),
    };
  });
  return { active, mods, cost: LAW_COST, cooldownDays: LAW_COOLDOWN_DAYS, groups };
}

function enactLaw(tables, meta, a) {
  need(meta.role === 'lord', '仅领主可颁行或更改内政法案');
  need(!meta.battle, '战斗尚未完成，暂不可改法');
  const groupId = String(a.group || '').trim();
  const optionId = String(a.option || '').trim();
  const group = GROUP_BY_ID.get(groupId);
  need(group, '未知的法案门类');
  const opt = group.options.find((o) => o.id === optionId);
  need(opt, '未知的法案条文');
  const cur = currentLaws(meta);
  need(cur[groupId] !== optionId, `${group.name}当前已施行「${opt.label}」`);

  const curDate = strategy.extractGameDate(tables?.global?.[0]?.当前时间) || '0867-01-01';
  const curMs = parseDateMs(curDate);
  const until = meta.lawCooldowns?.[groupId];
  if (until && curMs && parseDateMs(until) > curMs) {
    const left = Math.ceil((parseDateMs(until) - curMs) / 86400000);
    need(false, `${group.name}尚在改法冷却中（还剩 ${left} 日，${until} 后可调整）`);
  }

  const heroName = tables?.protagonist?.[0]?.姓名 || '';
  const statRow = (tables?.stats || []).find((r) => r.角色姓名 === heroName);
  need(statRow, '主角账目缺失');
  const money = Number(statRow.金钱) || 0;
  need(money >= LAW_COST, `金币不足，颁行法案需 ${LAW_COST} 金（当前 ${money} 金）`);

  statRow.金钱 = money - LAW_COST;
  meta.laws = { ...cur, [groupId]: optionId };
  meta.lawCooldowns = { ...(meta.lawCooldowns || {}), [groupId]: addDaysIso(curDate, LAW_COOLDOWN_DAYS) };
  if (tables.camp?.[0]) {
    tables.camp[0].收支凭据 = `${curDate} 颁行「${opt.label}」 -${LAW_COST} 金`;
  }

  return {
    group: groupId,
    groupName: group.name,
    option: optionId,
    label: opt.label,
    cost: LAW_COST,
    nextMoney: statRow.金钱,
    cooldownUntil: meta.lawCooldowns[groupId],
    laws: meta.laws,
    message: `颁行${group.name}「${opt.label}」（-${LAW_COST} 金）：利——${opt.pros}；弊——${opt.cons}。`,
  };
}

function summaryForContext(meta) {
  const active = currentLaws(meta);
  const items = LAW_GROUPS.map((g) => {
    const opt = g.options.find((o) => o.id === active[g.id]) || g.options[1];
    return { group: g.name, label: opt.label, pros: opt.pros, cons: opt.cons, isDefault: active[g.id] === DEFAULT_LAWS[g.id] };
  });
  return items;
}

module.exports = {
  LAW_GROUPS,
  LAW_COST,
  LAW_COOLDOWN_DAYS,
  DEFAULT_LAWS,
  currentLaws,
  lawModifiers,
  lawsState,
  enactLaw,
  summaryForContext,
};

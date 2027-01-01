'use strict';
const DATA = require('./content/decisions-data.json');
const WSG_POOL = require('./content/warshipgirls.json');
const ARKNIGHTS_POOL = require('./content/arknights.json');
const { need, put, locationRow } = require('./rules.cjs');
const commerce = require('./commerce.cjs');

const RHODES_BY_ID = new Map(DATA.rhodesCatalog.map((r) => [r.id, r]));
const HOLY_BY_ID = new Map(DATA.holySiteDecisions.map((d) => [d.id, d]));
const WSG_BY_NAME = new Map();
for (const w of WSG_POOL) {
  WSG_BY_NAME.set(w.name, w.id);
  if (w.alias) WSG_BY_NAME.set(w.alias, w.id);
}
WSG_BY_NAME.set('张赤城', 'wsg_Akagi');
WSG_BY_NAME.set('曹海圻', 'wsg_HaiChi');
WSG_BY_NAME.set('张长春', 'wsg_Changchun');
const BASE_CG_SET = new Set(DATA.oath.baseCgIds || []);

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function currentDate(tables) {
  const raw = String(tables.global?.[0]?.当前时间 || '0867-01-01').trim();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  return m ? m[1] : '0867-01-01';
}

function heroAccount(tables) {
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const row = (tables.stats || []).find((r) => r.角色姓名 === heroName);
  need(row, '主角账目缺失');
  return { heroName, row, money: Number(row.金钱) || 0 };
}

function spendGold(tables, amount) {
  const acc = heroAccount(tables);
  need(acc.money >= amount, `金币不足，需 ${amount} 金（当前 ${acc.money} 金）`);
  acc.row.金钱 = acc.money - amount;
  return acc.row.金钱;
}

function ensureAmiyaInParty(tables, date) {
  const heroName = String(tables.protagonist?.[0]?.姓名 || '').trim();
  if (heroName === '阿米娅') return false;
  const chars = tables.characters || [];
  const loc = String(tables.global?.[0]?.当前位置 || tables.protagonist?.[0]?.所在地点 || '').trim();
  const existing = chars.find(
    (c) => String(c.姓名 || '').trim() === '阿米娅' || String(c.过往经历 || '').includes('【原型：ark_Amiya】')
  );
  if (existing) {
    if (loc) existing.所在地点 = loc;
    existing.在场状态 = '在场';
    if (!String(existing.过往经历 || '').includes('【原型：ark_Amiya】')) {
      existing.过往经历 = `${String(existing.过往经历 || '').trim()} 【原型：ark_Amiya】`.trim();
    }
    return false;
  }
  const amiya = ARKNIGHTS_POOL.find((x) => x.id === 'ark_Amiya') || {
    id: 'ark_Amiya',
    name: '阿米娅',
  };
  put(tables, '重要角色表', 0, {
    姓名: amiya.name,
    角色类型: '配角',
    性别: '女',
    年龄: '不详',
    一句话介绍: '随罗德岛陆行舰来访并同行守望大地的泰拉少女领袖',
    外貌特征: '卡特斯兔耳少女，眼神沉静坚毅',
    穿着打扮: '深色外套与罗德岛袖章',
    所在地点: loc,
    在场状态: '在场',
    人际关系: heroName ? `${heroName}:同行伙伴` : '',
    当下想法: '',
    过往经历: `${date} 于${loc || '驻地'}，在《生于黑夜》之夜携罗德岛陆行舰与主角立约同行。【原型：ark_Amiya】`,
    已知秘密: '',
    未知秘密: '',
    交互选项: '商议罗德岛事务 / 寒暄致意 / 商议同行',
  });
  if (!(tables.stats || []).some((s) => String(s.角色姓名 || '').trim() === amiya.name)) {
    put(tables, '角色数值表', 0, {
      角色姓名: amiya.name,
      好感度: 30,
      信任度: 40,
      了解程度: 15,
      芥蒂程度: 0,
      体力: 100,
      金钱: 0,
      压力: 0,
    });
  }
  const amiyaSkills = [
    ['外交', 15],
    ['军事', 11],
    ['管理', 13],
    ['谋略', 12],
    ['学识', 15],
    ['勇武', 12],
  ];
  for (const [sk, val] of amiyaSkills) {
    const hasSkill = (tables.skills || []).some(
      (s) => String(s.角色姓名 || '').trim() === amiya.name && String(s.技能 || '').trim() === sk
    );
    if (!hasSkill) {
      put(tables, '才艺技能表', 0, { 角色姓名: amiya.name, 技能: sk, 数值: val });
    }
  }
  return true;
}

function isArknightsUnlocked(meta) {
  return Boolean(meta?.rhodes?.active && Number(meta?.rhodes?.levels?.office || 0) >= 1);
}

function arknightsLockReason(meta) {
  if (!meta?.rhodes?.active) return '请先在「任务与委托 → 决议」中开启「明日方舟起源」';
  if (Number(meta?.rhodes?.levels?.office || 0) < 1) return '请先在「行营与庄园 → 罗德岛」点出人事办公室 Lv.1「准时下班」';
  return '';
}

function arknightsDrawDiscount(meta) {
  const lv = Number(meta?.rhodes?.levels?.office || 0);
  return [0, 0, 5, 10, 15, 20, 25][lv] || 0;
}

function rhodesState(tables, meta) {
  const rh = meta?.rhodes;
  const active = Boolean(rh?.active);
  const levels = active ? { base: 1, ...(rh.levels || {}) } : {};
  const baseLevel = active ? Math.max(1, Number(levels.base) || 1) : 0;
  const maxRoomLevel = active ? Math.min(6, baseLevel + 1) : 0;
  const heroMoney = tables ? heroAccount(tables).money : 0;
  let totalIncome = 0;
  const rooms = DATA.rhodesCatalog.map((def) => {
    const lv = active ? Math.max(def.isMain ? 1 : 0, Number(levels[def.id]) || 0) : 0;
    const curSpec = lv > 0 ? def.levels[lv - 1] : null;
    const nextSpec = lv < def.maxLevel ? def.levels[lv] : null;
    if (curSpec && curSpec.income) totalIncome += curSpec.income;
    let reason = '';
    if (!active) reason = '需先开启「明日方舟起源」决议';
    else if (!nextSpec) reason = '已满级';
    else if (!def.isMain && nextSpec.level > maxRoomLevel) reason = `需先将罗德岛陆行舰升至 Lv.${nextSpec.level - 1}`;
    else if (heroMoney < nextSpec.cost) reason = `金币不足（需 ${nextSpec.cost} 金）`;
    return {
      id: def.id,
      label: def.label,
      role: def.role,
      isMain: def.isMain,
      unlocksArknights: def.unlocksArknights,
      desc: def.isMain && lv >= 2 && def.upgradedDesc ? def.upgradedDesc : def.desc,
      level: lv,
      maxLevel: def.maxLevel,
      currentName: curSpec ? curSpec.name : '未启用',
      currentEffect: curSpec ? curSpec.effect : '尚未建设',
      currentIncome: curSpec ? curSpec.income : 0,
      nextLevel: nextSpec ? nextSpec.level : null,
      nextName: nextSpec ? nextSpec.name : '',
      nextCost: nextSpec ? nextSpec.cost : null,
      nextEffect: nextSpec ? nextSpec.effect : '',
      canUpgrade: active && Boolean(nextSpec) && !reason,
      reason,
      levels: def.levels,
    };
  });
  return {
    active,
    activatedDate: rh?.activatedDate || '',
    baseLevel,
    maxRoomLevel,
    totalIncome,
    arknightsUnlocked: isArknightsUnlocked(meta),
    arknightsLockReason: arknightsLockReason(meta),
    arknightsDiscount: arknightsDrawDiscount(meta),
    arknightsCost: Math.max(50, 100 - arknightsDrawDiscount(meta)),
    rooms,
  };
}

function computeMonthlyBonus(meta) {
  let total = 0;
  if (meta?.decisions?.hm_activate_holysite_decision) {
    total += DATA.navyDecision.monthlyTaxBonus || 0;
  }
  if (meta?.holySites) {
    for (const entry of Object.values(meta.holySites)) {
      total += Number(entry?.monthlyTaxBonus) || 0;
    }
  }
  if (meta?.rhodes?.active) {
    const levels = { base: 1, ...(meta.rhodes.levels || {}) };
    for (const def of DATA.rhodesCatalog) {
      const lv = Number(levels[def.id]) || 0;
      if (lv > 0 && def.levels[lv - 1]?.income) total += def.levels[lv - 1].income;
    }
  }
  return total;
}

function playerControlledCodes(tables, meta) {
  const set = new Set();
  for (const d of tables.domains || []) if (d.据点编号) set.add(d.据点编号);
  const owner = commerce.playerOwner(tables, meta);
  if (owner) {
    for (const s of tables.strongholds || []) {
      if (s.直属领主 === owner) set.add(s.据点编号);
    }
  }
  for (const v of meta?.vassals || []) if (v.code) set.add(v.code);
  return set;
}

function hasPortOrHolyHolding(tables, meta, controlled) {
  for (const s of tables.strongholds || []) {
    if (!controlled.has(s.据点编号)) continue;
    if (commerce.system(s) === '港区制') return true;
  }
  for (const h of DATA.holySiteDecisions) {
    if (controlled.has(h.siteCode)) return true;
  }
  return false;
}

function resolveWsgId(row) {
  const proto = /【原型：([^】]+)】/.exec(String(row.过往经历 || ''))?.[1] || '';
  if (proto.startsWith('wsg_')) return proto;
  if (proto) return '';
  if (WSG_BY_NAME.has(row.姓名)) return WSG_BY_NAME.get(row.姓名);
  return '';
}

function isShipgirlRow(row) {
  const proto = /【原型：([^】]+)】/.exec(String(row.过往经历 || ''))?.[1] || '';
  if (proto) return proto.startsWith('wsg_');
  if (/泰拉干员|战术人形/.test(String(row.一句话介绍 || '') + String(row.角色类型 || ''))) return false;
  return (
    /舰娘/.test(String(row.角色类型 || '')) ||
    /舰娘/.test(String(row.一句话介绍 || '')) ||
    WSG_BY_NAME.has(row.姓名)
  );
}

function oathCgForWsgId(wsgId) {
  if (wsgId) {
    const low = wsgId.toLowerCase();
    if (BASE_CG_SET.has(low)) {
      return { mod: '3818986521', path: `gfx/interface/illustrations/oath_event_scenes/${low}.dds` };
    }
    return { mod: '3818986521', path: `gfx/interface/illustrations/oath_event_scenes/${low}_oath.dds` };
  }
  return clone(DATA.oath.fallbackCg);
}

function oathQuoteForWsgId(wsgId) {
  return (wsgId && DATA.oath.lines[wsgId]) || '无论前路风浪如何，从今往后，请让我一直陪伴在您的身旁。';
}

function buildOathEvent(name, wsgId) {
  const quote = oathQuoteForWsgId(wsgId);
  return {
    id: 'oath.' + (wsgId || name),
    kind: 'oath',
    kicker: '教堂誓约仪式 · 婚舰缔结',
    title: DATA.oath.titleTemplate.replaceAll('{name}', name),
    quote,
    paragraphs: [DATA.oath.descTemplate.replaceAll('{name}', name)],
    confirmLabel: DATA.oath.confirmLabel,
    cg: oathCgForWsgId(wsgId),
    badge: `${name} · 婚舰`,
  };
}

function listOathCandidates(tables, meta) {
  const hero = tables.protagonist?.[0]?.姓名 || '';
  const statsByName = new Map((tables.stats || []).map((s) => [s.角色姓名, s]));
  const oaths = meta?.oaths || {};
  const list = [];
  for (const row of tables.characters || []) {
    if (!row.姓名 || row.姓名 === hero) continue;
    if (!isShipgirlRow(row)) continue;
    const wsgId = resolveWsgId(row);
    const st = statsByName.get(row.姓名) || {};
    const favor = Number(st.好感度 ?? 0);
    const rel = String(row.人际关系 || '');
    const oathed = Boolean(oaths[row.姓名]) || rel.includes('婚舰');
    const canOath = !oathed && favor >= 100;
    const reason = oathed ? '已缔结誓约' : favor < 100 ? `好感度需达到 100（当前 ${favor}）` : '';
    list.push({
      name: row.姓名,
      wsgId,
      favor,
      oathed,
      oathDate: oaths[row.姓名]?.date || '',
      canOath,
      reason,
      event: oathed ? buildOathEvent(row.姓名, wsgId) : null,
    });
  }
  return list;
}

function listDecisions(tables, meta) {
  const money = heroAccount(tables).money;
  const controlled = playerControlledCodes(tables, meta);
  const enacted = meta?.decisions || {};
  const holySites = meta?.holySites || {};
  const rh = meta?.rhodes || {};
  const items = [];

  // 1. 明日方舟起源
  const arkDone = Boolean(rh.active || enacted.ark_origin);
  items.push({
    id: 'ark_origin',
    group: 'origin',
    groupLabel: '特殊起源',
    title: '开启明日方舟起源',
    summary: '触发《黑暗时代》与《生于黑夜》开局事件，并在庄园中单开「罗德岛」独立栏位。',
    desc: '开启后顺序播送《黑暗时代》与《生于黑夜》原模组剧情；罗德岛陆行舰以独立栏位接入，不占原有庄园/行营外位。点出人事办公室 Lv.1「准时下班」后解锁抽卡栏的「罗德岛寻访」。',
    cost: 0,
    done: arkDone,
    doneDate: rh.activatedDate || enacted.ark_origin?.date || '',
    canExecute: !arkDone,
    reason: arkDone ? '已开启明日方舟起源' : '',
    confirmLabel: '开启起源',
    replayEvents: arkDone ? clone(DATA.arkOriginEvents) : null,
  });

  // 2. 建立强大的海军（海军总纲）
  const navy = DATA.navyDecision;
  const navyDone = Boolean(enacted[navy.id]);
  const hasBase = meta.role !== 'adventurer' && controlled.size > 0 && hasPortOrHolyHolding(tables, meta, controlled);
  let navyReason = '';
  if (navyDone) navyReason = '已颁行';
  else if (!hasBase) navyReason = '须先立国并掌控至少 1 处实行港区制的领地或潜在圣地';
  else if (money < navy.cost) navyReason = `金币不足（需 ${navy.cost} 金）`;
  items.push({
    id: navy.id,
    group: 'navy',
    groupLabel: '强大海军与潜在圣地',
    subGroup: 'navy_master',
    title: navy.title,
    summary: `颁行海军总纲，全直辖领地控制力 +5，月收 +${navy.monthlyTaxBonus} 金。`,
    desc: navy.desc,
    cost: navy.cost,
    done: navyDone,
    doneDate: enacted[navy.id]?.date || '',
    canExecute: !navyDone && !navyReason,
    reason: navyReason,
    confirmLabel: navy.confirmLabel,
    cg: navy.cg,
    replayEvents: navyDone
      ? [
          {
            id: navy.id,
            kind: 'decision',
            kicker: '海军总纲 · 重大决议',
            title: navy.title,
            paragraphs: [navy.desc],
            confirmLabel: navy.confirmLabel,
            cg: navy.cg,
            badge: `海军基干已成 · 月收 +${navy.monthlyTaxBonus} 金`,
          },
        ]
      : null,
  });

  // 3. 潜在圣地与海军要港 / 四叶草剧场圣地
  for (const h of DATA.holySiteDecisions) {
    const done = Boolean(holySites[h.siteCode]);
    const owns = controlled.has(h.siteCode);
    let reason = '';
    if (done) reason = '已建立圣地';
    else if (!owns) reason = `须先实控或由封臣控制「${h.siteName}」`;
    else if (money < h.cost) reason = `金币不足（需 ${h.cost} 金）`;
    items.push({
      id: h.id,
      group: h.subGroup === 'clover' ? 'clover' : 'navy',
      groupLabel: h.subGroup === 'clover' ? '四叶草剧场圣地' : '强大海军与潜在圣地',
      subGroup: h.subGroup,
      siteCode: h.siteCode,
      siteName: h.siteName,
      owned: owns,
      title: h.title,
      summary: `${h.siteName} · 圣地落成后月收 +${h.monthlyTaxBonus} 金，直辖好感/控制 +10。`,
      desc: h.desc,
      cost: h.cost,
      done,
      doneDate: holySites[h.siteCode]?.date || '',
      canExecute: !done && !reason,
      reason,
      confirmLabel: h.confirmLabel,
      cg: h.cg,
      replayEvents: done
        ? [
            {
              id: h.id,
              kind: 'holy_site',
              kicker:
                h.subGroup === 'clover'
                  ? '四叶草剧场 · 圣地重建'
                  : h.subGroup === 'navy'
                    ? '海军要港 · 圣地重建'
                    : '潜在圣地 · 诏令落成',
              title: h.title,
              paragraphs: h.desc.split(/\n\n+/).filter(Boolean),
              confirmLabel: h.confirmLabel,
              cg: h.cg,
              badge: `${h.siteName} · 圣地已立（月收 +${h.monthlyTaxBonus} 金）`,
            },
          ]
        : null,
    });
  }

  // 4. 深海袭扰后：重建废墟地产（deepsea_after_war_restoration_decision）
  const ruins = meta?.deepsea?.ruins || {};
  for (const r of Object.values(ruins)) {
    if (!r || !r.siteCode) continue;
    const owns = controlled.has(r.siteCode);
    const restoreCost = 60;
    let reason = '';
    if (!owns) reason = `须先重新控制「${r.siteName}」`;
    else if (money < restoreCost) reason = `金币不足（需 ${restoreCost} 金）`;
    items.push({
      id: 'restore_ruin:' + r.siteCode,
      group: 'origin',
      groupLabel: '深海废墟重建',
      siteCode: r.siteCode,
      siteName: r.siteName,
      title: `重建废墟地产 · ${r.siteName}`,
      summary: `花费 ${restoreCost} 金招募流民重建被深海舰队毁灭的${r.siteName}，恢复繁荣度 +2、民心 +15、控制力 +20。`,
      desc: '深海来的恶魔摧毁了我们的城堡和城市，但是她们现在已经被赶走，现在是时候恢复我们在当地的机构了。',
      cost: restoreCost,
      done: false,
      doneDate: '',
      canExecute: !reason,
      reason,
      confirmLabel: '准备开工……',
      cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/super_union_fleet.dds' },
      replayEvents: null,
    });
  }

  return items;
}

function executeDecision(tables, meta, a) {
  const id = String(a.id || '').trim();
  need(id, '请指定要执行的决议');
  const date = currentDate(tables);
  meta.decisions = meta.decisions || {};
  meta.holySites = meta.holySites || {};

  if (id === 'ark_origin') {
    need(!meta.rhodes?.active && !meta.decisions.ark_origin, '已开启明日方舟起源，不可重复开启');
    meta.decisions.ark_origin = { date, title: '明日方舟起源' };
    meta.rhodes = { active: true, activatedDate: date, levels: { base: 1 } };
    const amiyaJoined = ensureAmiyaInParty(tables, date);
    const storyEvents = clone(DATA.arkOriginEvents);
    return {
      decisionId: id,
      date,
      cost: 0,
      amiyaJoined,
      storyEvents,
      message: '已开启「明日方舟起源」：播送《黑暗时代》《生于黑夜》，阿米娅已加入主角团并在场同行，庄园已单开「罗德岛」独立栏位。',
    };
  }

  if (id === DATA.navyDecision.id) {
    const navy = DATA.navyDecision;
    need(!meta.decisions[navy.id], '「建立强大的海军」已颁行');
    const controlled = playerControlledCodes(tables, meta);
    need(
      meta.role !== 'adventurer' && controlled.size > 0 && hasPortOrHolyHolding(tables, meta, controlled),
      '须先立国并掌控至少 1 处实行港区制的领地或潜在圣地'
    );
    const nextMoney = spendGold(tables, navy.cost);
    meta.decisions[navy.id] = { date, title: navy.title, monthlyTaxBonus: navy.monthlyTaxBonus };
    for (const d of tables.domains || []) {
      d.控制力 = Math.min(100, (Number(d.控制力) || 0) + 5);
    }
    const ev = {
      id: navy.id,
      kind: 'decision',
      kicker: '海军总纲 · 重大决议',
      title: navy.title,
      paragraphs: [navy.desc],
      confirmLabel: navy.confirmLabel,
      cg: clone(navy.cg),
      badge: `海军基干已成 · 月收 +${navy.monthlyTaxBonus} 金`,
    };
    return {
      decisionId: id,
      date,
      cost: navy.cost,
      nextMoney,
      storyEvents: [ev],
      message: `颁行决议「${navy.title}」，支付 ${navy.cost} 金；全直辖领地控制力 +5，月收 +${navy.monthlyTaxBonus} 金。`,
    };
  }

  const holy = HOLY_BY_ID.get(id);
  if (holy) {
    need(!meta.holySites[holy.siteCode], `${holy.siteName}圣地已建立`);
    const controlled = playerControlledCodes(tables, meta);
    need(controlled.has(holy.siteCode), `须先实控或由封臣控制「${holy.siteName}」`);
    const nextMoney = spendGold(tables, holy.cost);
    meta.holySites[holy.siteCode] = {
      id: holy.id,
      siteCode: holy.siteCode,
      siteName: holy.siteName,
      title: holy.title,
      subGroup: holy.subGroup,
      date,
      monthlyTaxBonus: holy.monthlyTaxBonus,
    };
    const dom = (tables.domains || []).find((d) => d.据点编号 === holy.siteCode);
    if (dom) {
      dom.民众好感 = Math.min(100, (Number(dom.民众好感) || 0) + 10);
      dom.控制力 = Math.min(100, (Number(dom.控制力) || 0) + 10);
    }
    const siteRow = (tables.strongholds || []).find((s) => s.据点编号 === holy.siteCode);
    if (siteRow && Number.isFinite(Number(siteRow.繁荣度))) {
      siteRow.繁荣度 = Math.min(20, Number(siteRow.繁荣度) + 1);
    }
    const ev = {
      id: holy.id,
      kind: 'holy_site',
      kicker:
        holy.subGroup === 'clover'
          ? '四叶草剧场 · 圣地重建'
          : holy.subGroup === 'navy'
            ? '海军要港 · 圣地重建'
            : '潜在圣地 · 诏令落成',
      title: holy.title,
      paragraphs: holy.desc.split(/\n\n+/).filter(Boolean),
      confirmLabel: holy.confirmLabel,
      cg: clone(holy.cg),
      badge: `${holy.siteName} · 圣地已立（月收 +${holy.monthlyTaxBonus} 金）`,
    };
    return {
      decisionId: id,
      siteCode: holy.siteCode,
      siteName: holy.siteName,
      date,
      cost: holy.cost,
      nextMoney,
      storyEvents: [ev],
      message: `颁行决议「${holy.title}」（${holy.siteName}），支付 ${holy.cost} 金；圣地落成，月收 +${holy.monthlyTaxBonus} 金。`,
    };
  }

  if (id.startsWith('oath:')) {
    return performOath(tables, meta, { name: id.slice(5) });
  }

  if (id.startsWith('restore_ruin:')) {
    const siteCode = id.slice('restore_ruin:'.length).trim();
    const ruin = meta?.deepsea?.ruins?.[siteCode];
    need(ruin, '该处并非待重建的深海废墟');
    const controlled = playerControlledCodes(tables, meta);
    need(controlled.has(siteCode), `须先控制「${ruin.siteName}」才可重建废墟`);
    const restoreCost = 60;
    const nextMoney = spendGold(tables, restoreCost);
    const siteRow = (tables.strongholds || []).find((s) => s.据点编号 === siteCode);
    if (siteRow) {
      const curPros = Math.max(0, Number(siteRow.繁荣度) || 0);
      siteRow.繁荣度 = Math.min(20, Math.max(curPros + 2, Number(ruin.prevProsperity) || curPros + 2));
    }
    const dom = (tables.domains || []).find((d) => d.据点编号 === siteCode);
    if (dom) {
      dom.繁荣度 = siteRow ? siteRow.繁荣度 : Math.min(20, (Number(dom.繁荣度) || 0) + 2);
      dom.民众好感 = Math.min(100, (Number(dom.民众好感) || 0) + 15);
      dom.控制力 = Math.min(100, (Number(dom.控制力) || 0) + 20);
    }
    delete meta.deepsea.ruins[siteCode];
    meta.deepsea.history = [
      { date, kind: 'restore', siteCode, siteName: ruin.siteName, summary: `${ruin.siteName}已从深海废墟中重建，恢复地方机构。` },
      ...(meta.deepsea.history || []),
    ].slice(0, 14);
    const ev = {
      id: 'deepsea_after_war_restoration_' + siteCode,
      kind: 'decision',
      kicker: '从废墟中站起 · 战后重建',
      title: `重建废墟地产 · ${ruin.siteName}`,
      paragraphs: [
        '深海来的恶魔摧毁了我们的城堡和城市，但是她们现在已经被赶走，现在是时候恢复我们在当地的机构了。',
        `流民与工匠重新汇入${ruin.siteName}，残垣渐次修葺，当地繁荣度、民众好感与控制力随之回升。`,
      ],
      confirmLabel: '准备开工……',
      cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/super_union_fleet.dds' },
      badge: `${ruin.siteName} · 从废墟中站起`,
    };
    return {
      decisionId: id,
      siteCode,
      siteName: ruin.siteName,
      date,
      cost: restoreCost,
      nextMoney,
      storyEvents: [ev],
      message: `已在${ruin.siteName}执行「重建废墟地产」（-${restoreCost} 金），恢复地方机构与民生。`,
    };
  }

  throw Object.assign(Error('未知的决议编号：' + id), { status: 422 });
}

function upgradeRhodes(tables, meta, a) {
  need(meta?.rhodes?.active, '请先在决议中开启「明日方舟起源」');
  const roomId = String(a.roomId || '').trim();
  const def = RHODES_BY_ID.get(roomId);
  need(def, '未知的罗德岛舱室');
  meta.rhodes.levels = { base: 1, ...(meta.rhodes.levels || {}) };
  const curLv = Math.max(def.isMain ? 1 : 0, Number(meta.rhodes.levels[roomId]) || 0);
  need(curLv < def.maxLevel, `${def.label}已达最高等级 Lv.${def.maxLevel}`);
  const nextLv = curLv + 1;
  const baseLv = Math.max(1, Number(meta.rhodes.levels.base) || 1);
  if (!def.isMain) {
    const cap = Math.min(6, baseLv + 1);
    need(nextLv <= cap, `需先将罗德岛陆行舰升至 Lv.${nextLv - 1}`);
  }
  const spec = def.levels[nextLv - 1];
  const nextMoney = spendGold(tables, spec.cost);
  meta.rhodes.levels[roomId] = nextLv;
  const unlockedArknights = roomId === 'office' && nextLv === 1;
  const date = currentDate(tables);
  const extra = unlockedArknights ? '，已解锁抽卡栏「罗德岛寻访」' : spec.income ? `，罗德岛月收 +${spec.income} 金` : '';
  return {
    roomId,
    label: def.label,
    level: nextLv,
    levelName: spec.name,
    cost: spec.cost,
    nextMoney,
    date,
    unlockedArknights,
    message: `罗德岛营造：${def.label}升至 Lv.${nextLv}「${spec.name}」，支付 ${spec.cost} 金${extra}。`,
  };
}

function performOath(tables, meta, a) {
  const name = String(a.name || '').trim();
  need(name, '请指定誓约对象');
  const candidates = listOathCandidates(tables, meta);
  const target = candidates.find((c) => c.name === name);
  need(target, `未在结识舰娘名册中找到「${name}」`);
  need(!target.oathed, `已与${name}缔结过誓约`);
  need(target.favor >= 100, `与${name}的好感度需达到 100 才可誓约（当前 ${target.favor}）`);

  const date = currentDate(tables);
  const hero = tables.protagonist?.[0]?.姓名 || '';
  const idx = (tables.characters || []).findIndex((c) => c.姓名 === name);
  need(idx >= 0, '角色记录缺失');
  const row = tables.characters[idx];

  const prefix = hero + ':';
  const rawTags = String(row.人际关系 || '')
    .split(/[;；]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const heroLabels = rawTags
    .filter((t) => t.startsWith(prefix))
    .flatMap((t) => t.slice(prefix.length).split(/[,，]/))
    .map((s) => s.trim())
    .filter((v) => v && v !== '婚舰');
  heroLabels.push('婚舰');
  const otherTags = rawTags.filter((t) => !t.startsWith(prefix));
  otherTags.push(prefix + heroLabels.join(','));
  const mark = `${date} 与${hero}缔结誓约（婚舰·誓约之戒）`;
  put(tables, '重要角色表', idx + 1, {
    人际关系: otherTags.join('; '),
    过往经历: (String(row.过往经历 || '').trim() ? String(row.过往经历).trim() + '；' : '') + mark,
  });

  const netName = '誓约·' + name;
  const netIdx = (tables.network || []).findIndex((n) => n.名称 === netName);
  const netFields = {
    名称: netName,
    立场: '舰娘',
    存在状态: '已缔结',
    关联角色: name,
    关系说明: `${mark}，双方在教堂举办誓约仪式。`,
  };
  if (netIdx >= 0) put(tables, '关系网络表', netIdx + 1, netFields);
  else put(tables, '关系网络表', 0, netFields);

  const ev = buildOathEvent(name, target.wsgId);
  meta.oaths = meta.oaths || {};
  meta.oaths[name] = {
    date,
    wsgId: target.wsgId,
    quote: ev.quote,
    cg: ev.cg,
  };
  return {
    name,
    wsgId: target.wsgId,
    date,
    storyEvents: [ev],
    message: `与${name}在教堂缔结誓约（婚舰·誓约之戒）。`,
  };
}

function triggerConquestEvent(tables, meta, siteCode, date) {
  const tpl = DATA.conquests[siteCode];
  if (!tpl) return null;
  meta.triggeredConquests = meta.triggeredConquests || {};
  if (meta.triggeredConquests[siteCode]) return null;

  const hero = tables.protagonist?.[0] || {};
  const conqueror = hero.姓名 || '征服者';
  const idStr = String(hero.身份 || '').trim();
  const realmMatch = /^([^·\s]{2,5})\s*·/.exec(idStr);
  const realm = realmMatch && !/领主|守将|提督|冒险者/.test(realmMatch[1]) ? realmMatch[1] : '';
  const fill = (s) => String(s || '').replaceAll('{conqueror}', conqueror).replaceAll('{realm}', realm);

  const title = fill(tpl.title);
  const desc = fill(tpl.desc);
  const confirmLabel = fill(tpl.confirmLabel);
  const siteName = locationRow(tables, siteCode)?.据点名称 || tpl.siteName;

  meta.triggeredConquests[siteCode] = {
    id: tpl.id,
    siteCode,
    siteName,
    date: date || currentDate(tables),
  };
  return {
    id: tpl.id,
    kind: 'conquest',
    siteCode,
    siteName,
    kicker: '攻克名城 · 战史留铭',
    title,
    paragraphs: desc.split(/\n\n+/).filter(Boolean),
    confirmLabel,
    cg: clone(tpl.cg),
    badge: `${siteName}易主`,
  };
}

function drawPoolsInfo(meta, holyBuildCost) {
  const arkUnlocked = isArknightsUnlocked(meta);
  const arkCost = Math.max(50, 100 - arknightsDrawDiscount(meta));
  return {
    ship: { unlocked: true, cost: holyBuildCost, reason: '' },
    griffin: { unlocked: true, cost: 100, reason: '' },
    arknights: { unlocked: arkUnlocked, cost: arkCost, reason: arknightsLockReason(meta) },
  };
}

module.exports = {
  DATA,
  isArknightsUnlocked,
  arknightsLockReason,
  arknightsDrawDiscount,
  rhodesState,
  computeMonthlyBonus,
  listOathCandidates,
  listDecisions,
  executeDecision,
  upgradeRhodes,
  performOath,
  triggerConquestEvent,
  drawPoolsInfo,
};

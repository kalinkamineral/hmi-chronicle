'use strict';
const { need, strategy, locationRow } = require('./rules.cjs');
const { transfer, playerOwner } = require('./commerce.cjs');
const { orderCosts } = require('./finance.cjs');
const journey = require('./journey.cjs');
const front = require('./fronts.cjs');
const battle = require('./battle.cjs');
const vassals = require('./vassals.cjs');
const decisions = require('./decisions.cjs');
const laws = require('./laws.cjs');
const deepsea = require('./deepsea.cjs');
const neoforce = require('./neoforce.cjs');
const buildings = require('./buildings.cjs');

const SIEGE_STAGES = [
  { min: 0, label: '外郭合围', note: '截断官道粮运，修筑木栅壕垒形成合围。' },
  { min: 25, label: '沟壕掘进', note: '推进土方战壕与炮台阵地，压制城头守军。' },
  { min: 55, label: '破壁缺口', note: '城垣多处崩裂，守军补给渐竭，强攻阻力大幅下降。' },
  { min: 85, label: '内城困兽', note: '城内粮尽援绝、军心浮动，克城只在旦夕之间。' },
];

const SIEGE_TACTICS = {
  blockade: {
    label: '筑垒断粮',
    desc: '严密封锁外围粮道，大幅削减守军存粮与士气，稳步消耗。',
    progressMult: 0.72,
    supplyDrop: 48,
    moraleDrop: 18,
    wallDrop: 8,
    breachGain: 0,
    extraCost: 0,
  },
  bombard: {
    label: '炮火轰城',
    desc: '集中火炮与攻城器械猛烈轰击，大损城垣耐久并制造破壁缺口。',
    progressMult: 0.95,
    supplyDrop: 24,
    moraleDrop: 14,
    wallDrop: 28,
    breachGain: 1,
    extraCost: 20,
  },
  sap: {
    label: '掘道爆破',
    desc: '令工兵掘进地道埋药震塌城墙，高概率扩大缺口并动摇守军。',
    progressMult: 0.88,
    supplyDrop: 20,
    moraleDrop: 16,
    wallDrop: 32,
    breachGain: 1,
    extraCost: 15,
  },
  parley: {
    label: '劝降瓦解',
    desc: '借外交与围城压力遣使劝降，大幅瓦解守军斗志；存粮告竭时可加速开城。',
    progressMult: 0.65,
    supplyDrop: 22,
    moraleDrop: 26,
    wallDrop: 4,
    breachGain: 0,
    extraCost: 10,
  },
};

function siegeStageFor(progress) {
  let st = SIEGE_STAGES[0];
  for (const s of SIEGE_STAGES) if (progress >= s.min) st = s;
  return st;
}

function ensureSiegeState(c, site) {
  if (!c.siegeState) {
    const fort = site.据点类型 === '堡垒' || site.据点类型 === '关隘';
    const baseSupply = fort ? 150 : site.据点类型 === '城市' ? 120 : 90;
    c.siegeState = {
      stage: '外郭合围',
      wallIntegrity: 100,
      defenderMorale: 100,
      supplyDays: baseSupply,
      maxSupplyDays: baseSupply,
      breachLevel: 0,
      monthsSpent: 0,
      lastTactic: '',
      log: [],
    };
  }
  return c.siegeState;
}

// A campaign is led in person. Regiment ids, not mutable positions in the roster, persist between months.
function local(tables, meta, snapshot, musterAll = false) {
  const site = locationRow(tables,meta.siteCode);
  const c = meta.campaign;
  const units = tables.regiments.filter(r => c ? c.ids.includes(r.row_id) :
    (musterAll || r.驻防位置 === site.据点名称) && ['驻守','参战'].includes(r.状态));
  const squads = units.reduce((n,r) => n + r.队数, 0);
  const engines = units.reduce((n,r) => n + ((vassals.isVassalRegiment(r) ? vassals.vassalRegimentBaseDef(r)?.siege : strategy.findRegimentDef(r.兵团名)?.siege) || 0) * r.队数, 0);
  const army = strategy.computeSixStatEffects(strategy.getHeroSixStats(snapshot)).armyMult;
  const siegeMult = (laws.lawModifiers(meta).siegeMult || 1) * (neoforce.neoforceModifiers(meta, tables).siegeMult || 1);
  const fort = site.据点类型 === '堡垒';
  const target = front.fronts.get(meta.siteCode);
  const war = front.activeWarOf(tables,meta,meta.siteCode);
  const minimum = fort ? 2 : site.据点类型 === '城市' ? 2 + Math.floor(site.繁荣度 / 5) : 1;
  const bldgResist = buildings.siteSiegeResistMult(tables, meta, meta.siteCode);
  const wall = (fort ? 1.6 : 1) * (war ? 1 + .1*front.count(war.guard) : 1) * bldgResist;
  const rate = Math.max(1, Math.floor((24 + 8*squads + 100*engines) * army * siegeMult / (1 + site.繁荣度/8) / wall));
  const issue = meta.role === 'admiral' ? '协理提督不能以个人名义夺地' :
    !front.isConquerable(meta.siteCode, site) ? '此处仅可驻足，不能征服' :
    tables.domains.some(d => d.据点编号 === meta.siteCode) || site.直属领主 === playerOwner(tables, meta) ? '此地已由你直辖' :
    vassals.isVassalSite(meta, meta.siteCode) ? '此地为你名下封臣或自治领，可在「领地与税账」收回直辖' :
    c?.phase === 'siege' && c.defender !== site.直属领主 ? '守方已易主，请先撤围' :
    target && site.直属领主 === target.owner && !war ? '须先向守方宣战' :
    war?.field.length ? `须先击退${war.terrain ?? target.terrain}野战军` :
    squads < minimum ? `兵力不足，此地至少需 ${minimum} 队` : '';
  const tier = minimum === 1 ? 'low' : minimum === 2 ? 'mid' : 'high';
  return {site, units, squads, rate, tier, issue, minimum};
}
// 未破的土石墙分担伤害；继续围城与炮击破壁使强攻更容易。
const wallDefense = (progress, breachLevel = 0) => {
  const base = (150 - progress) / 50;
  if (!breachLevel) return base;
  return Number(Math.max(1, base - breachLevel * 0.25).toFixed(2));
};
function plan(tables, meta, snapshot) {
  const {site,units,squads,rate,tier,issue} = local(tables,meta,snapshot);
  const costs = Object.fromEntries(['wait','muster','march','field','siege','siege_tactic','assault','disband','proclaim','declare'].map(order =>
    [order, orderCosts(tables,meta.campaign,units,order,meta)]));
  const allReadySquads = meta.campaign ? squads : local(tables,meta,snapshot,true).squads;
  return { allReadySquads, autoReturn:!!meta.campaign?.autoReturn, originSiteName:meta.campaign?.originSiteName,
    here:quoteTarget(tables,meta,snapshot,meta.siteCode), costs, fronts:front.briefing(tables,meta), month:journey.nextMonth(tables.global[0].当前时间, meta.monthAnchor), portGain:Math.max(1, journey.PORT_GAIN + (laws.lawModifiers(meta).portControlDelta || 0)),
    wall:site.据点类型 === '堡垒' && meta.campaign?.phase === 'siege' ? wallDefense(meta.campaign.progress, meta.campaign.siegeState?.breachLevel || 0) : 1,
    siegeState: meta.campaign?.phase === 'siege' ? meta.campaign.siegeState || null : null,
    siegeTactics: Object.entries(SIEGE_TACTICS).map(([id, t]) => ({ id, label: t.label, desc: t.desc, extraCost: t.extraCost })),
    name:site.据点名称, defender:site.直属领主, squads, units:units.map(r => r.兵团名), rate, tier, issue };
}
function armyAt(tables,meta,units,autoReturn) {
  return {phase:'ready', ids:units.map(r => r.row_id), autoReturn,
    originSiteCode:meta.siteCode, originSiteName:locationRow(tables,meta.siteCode).据点名称,
    origins:Object.fromEntries(units.map(r => [r.row_id,r.驻防位置]))};
}
function muster(tables,meta,units,autoReturn) {
  need(units.length, '请先招募或调回驻守兵团');
  const c = meta.campaign = armyAt(tables,meta,units,autoReturn);
  for (const r of units) Object.assign(r,{状态:'参战',驻防位置:c.originSiteName});
  tables.global[0].全局状态 = c.originSiteName+' · 兵团集结';
}
function quoteTarget(tables,meta,snapshot,siteCode,path) {
  const intel = front.inspectTarget(tables,meta,siteCode);
  const estimate = all => {
    const {units} = local(tables,meta,snapshot,all);
    const campaign = meta.campaign || armyAt(tables,meta,units,true);
    const {squads,rate,issue,minimum} = local(tables,{...meta,campaign,siteCode},snapshot);
    const march = orderCosts(tables,campaign,units,'march',meta).expenses;
    const siege = orderCosts(tables,campaign,units,'siege',meta).expenses;
    const field = orderCosts(tables,campaign,units,'field',meta).expenses;
    return {squads,rate,issue,minimum,march,siege,field};
  };
  const target = {defender:intel.owner, front:intel, ...estimate(false), marchMonths:0};
  if (!meta.campaign) target.all = estimate(true);
  if (path) {
    let left = path.marchDays, date = tables.global[0].当前时间, anchor = meta.monthAnchor;
    while (left > 0) {
      const m = journey.nextMonth(date,anchor);
      left -= m.days; date = m.date; anchor = m.anchor;
      target.marchMonths++;
    }
    target.route = path;
  }
  return target;
}
function standDown(tables, meta, receipt, returnHome = meta.campaign.autoReturn) {
  const c = meta.campaign;
  const home = returnHome && c.originSiteCode;
  for (const r of tables.regiments.filter(r => c.ids.includes(r.row_id))) {
    if (home && vassals.isVassalRegiment(r)) {
      vassals.dismissRegimentIfRaised(tables, meta.vassals.find(v => v.levyRegimentId === r.row_id));
    } else {
      if (home) r.驻防位置 = c.origins[r.row_id];
      r.状态 = '驻守';
    }
  }
  if (home) {
    if (home !== meta.siteCode) journey.arrive(tables,meta,home,c.companions ?? present(tables),'班师');
    receipt.site = home;
    receipt.returned = true;
    receipt.message += `；班师${c.originSiteName}，出征军已解散归位`;
  } else receipt.message += '；就地收兵驻守';
  tables.global[0].全局状态 = '收兵驻守';
  delete meta.campaign;
}
function present(tables) {
  return tables.characters.filter(x => x.在场状态 === '在场').map(x => x.姓名);
}
function capture(tables, meta, receipt) {
  const s = tables.strongholds.find(x => x.据点编号 === meta.siteCode);
  const from = s.直属领主;
  need(from === meta.campaign.defender, '守军已经易主');
  const first = meta.role === 'adventurer' && !tables.domains.length;
  transfer(tables, s, playerOwner(tables,meta), true);
  receipt.date = tables.global[0].当前时间;
  receipt.events = [{type:'transfer', code:meta.siteCode, from, to:s.直属领主, evidence:'攻克城池'}];
  receipt.message += `；攻克${s.据点名称}，已纳入直辖税账`;
  if (first) {
    meta.role = 'lord';
    meta.founding = { siteCode:meta.siteCode, date:receipt.date, owner:s.直属领主 };
    tables.protagonist[0].身份 = `${s.据点名称}领主 · 自立`;
    const g = tables.global[0];
    if (g.当前位置.endsWith('城外旅营')) {
      const scene = tables.scene.find(x => x.地点名称 === g.当前位置);
      for (const person of tables.characters) if (person.所在地点 === g.当前位置) person.所在地点 = s.据点名称;
      scene.地点名称 = g.当前位置 = tables.protagonist[0].所在地点 = s.据点名称;
    }
    tables.protagonist[0].近况 = `攻克${s.据点名称}，结束流浪，立下庄园。`;
    Object.assign(tables.camp[0], { 营地名:s.据点名称+'庄园', 营地位置:s.据点名称, 行程状态:'驻营', 营地宗旨:'经营领地',
      主建筑:'大帐', 主建筑等级:1, 主位内装:'无', 主工程:'无' });
    tables.facilities = [];
    delete meta.stowedCamp;
    receipt.founded = true;
  }
  standDown(tables,meta,receipt,!first && meta.campaign.autoReturn);
  tables.global[0].全局状态 = s.据点名称+' · 城池易主';
  const conquestEvent = decisions.triggerConquestEvent(tables, meta, s.据点编号, receipt.date);
  if (conquestEvent) receipt.conquestEvent = conquestEvent;
}
function engage(tables,meta,read,tier,source,receipt) {
  const snapshot = read(), war = front.activeWarOf(tables,meta,meta.siteCode);
  const field = source === 'intercept';
  const site = locationRow(tables,meta.siteCode);
  // 只临时标记非出征兵团，保留真实军籍行号供伤亡回写。
  snapshot.byKey.regiments.forEach((r,i) => { if (!meta.campaign.ids.includes(tables.regiments[i].row_id)) r.状态 = '驻守'; });
  const terrain = field ? (war.terrain ?? front.fronts.get(meta.siteCode).terrain) : '城防';
  const enemyName = site.据点名称 + (field ? '野战军' : '守军');
  battle.begin(snapshot,meta,{terrain,tier,enemyName},field ? war.field : war?.guard);
  meta.battle.source = source;
  if (!field && site.据点类型 === '堡垒') meta.battle.wall = wallDefense(meta.campaign.progress, meta.campaign.siegeState?.breachLevel || 0);
  if (field) meta.campaign.defender = site.直属领主;
  tables.global[0].全局状态 = `${terrain} · ${enemyName}接战`;
  receipt.message += `；${field ? terrain+'遭遇' : '强攻'}${enemyName} ${front.count(meta.battle.enemyUnits)} 队，请指挥战斗`;
}
function finishBattle(tables, meta, a) {
  const source = meta.battle?.source;
  const war = front.activeWarOf(tables,meta,meta.siteCode);
  const result = battle.round(tables,meta,a);
  if (result.status === 'fighting') return result;
  if (source === 'defense_sally') {
    return deepsea.settleDefenseBattle(tables, meta, result);
  }
  if (war && (source === 'intercept' || source === 'assault')) {
    front.settle(war,result.finalBattle);
    const losses = result.finalBattle.enemyUnits.reduce((n,u) => n + u.origSquads-u.squads,0);
    result.message += `敌军折损 ${losses} 队`;
  }
  if (source === 'intercept') {
    if (result.status === 'win') {
      tables.global[0].全局状态 = '野战获胜 · 可围城';
      result.message += `；野战获胜，城池尚未易主，守军 ${front.count(war.guard)} 队`;
    } else {
      result.message += `；撤回城外，敌方仍有 ${front.count(war.field)} 队野战军`;
      standDown(tables,meta,result);
    }
  } else if (source === 'assault') {
    if (result.status === 'win') capture(tables,meta,result);
    else {
      result.message += '；攻城失利，幸存兵团撤围';
      standDown(tables,meta,result);
    }
  }
  return result;
}
function monthOrder(tables, meta, a, {read}) {
  const c = meta.campaign;
  const {site, units, squads, rate, tier, issue} = local(tables,meta,read(),a.order === 'muster' && a.musterAll);
  const month = journey.nextMonth(tables.global[0].当前时间, meta.monthAnchor);
  const here = site.据点名称;
  const order = a.order;
  let path;
  const diplomatic = order === 'proclaim' || order === 'declare';
  if (diplomatic) front.check(tables,meta,order,a.siteCode);
  else if (order === 'wait') need(!c, '集结期间请下达军令');
  else if (order === 'muster') {
    need(!c, '已有出征军');
    need(squads, '请先在当地招募或调回驻守兵团');
  } else {
    need(c, '请先集结');
    if (c.phase === 'march') need(order === 'march' && (!a.siteCode || a.siteCode === c.siteCode), '行军途中只能续行原路线');
    if (order === 'march') {
      need(c.phase !== 'siege', '请先撤围');
      path = c.phase === 'march' ? c : journey.route(meta.siteCode, a.siteCode, Object.keys(meta.wars || {}));
    } else if (order === 'field') {
      need(c.phase === 'ready' && front.activeWarOf(tables,meta,meta.siteCode)?.field.length, '当地没有交战中的野战军');
    } else if (order === 'siege' || order === 'siege_tactic' || order === 'assault') {
      need(!a.siteCode || a.siteCode === meta.siteCode, '只能攻打当前据点');
      need(!issue, issue);
      if (order === 'assault') need(c.phase === 'siege', '须先围城至少一月');
      if (order === 'siege_tactic') need(Object.hasOwn(SIEGE_TACTICS, a.tactic), '未知围城战术');
    } else need(order === 'disband', '未知军令');
  }
  let tacticCost = 0;
  if (order === 'siege_tactic') {
    tacticCost = SIEGE_TACTICS[a.tactic].extraCost || 0;
    if (tacticCost > 0) {
      const heroName = tables.protagonist?.[0]?.姓名 || '';
      const st = (tables.stats || []).find((r) => r.角色姓名 === heroName);
      need(st && Number(st.金钱) >= tacticCost, `执行「${SIEGE_TACTICS[a.tactic].label}」另需工程耗资 ${tacticCost} 金`);
      st.金钱 = Number(st.金钱) - tacticCost;
    }
  }
  const receipt = journey.advance(tables,meta,month.days,read,orderCosts(tables,c,units,order,meta));
  const summary = receipt.message;
  meta.monthAnchor = month.anchor;
  receipt.order = order;
  if (diplomatic) {
    receipt.message += '；'+front.announce(tables,meta,order,a.siteCode,receipt.date,journey.nextMonth(receipt.date,month.anchor).date);
    receipt.target = a.siteCode;
  } else if (order === 'field') {
    engage(tables,meta,read,tier,'intercept',receipt);
  } else if (order === 'muster') {
    muster(tables,meta,units,a.autoReturn === true);
    receipt.message += `；${here}集结 ${squads} 队`;
  } else if (order === 'march') {
    const remaining = (c.remaining ?? path.marchDays) - month.days;
    const name = path.stops.at(-1);
    if (remaining > 0) {
      tables.global[0].全局状态 = `自${here}行军往${name}，尚余 ${remaining} 日`;
      const destinationOwner = c.destinationOwner ?? locationRow(tables,path.siteCode).直属领主;
      meta.campaign = {...c, ...path, phase:'march', remaining, destinationOwner};
      for (const r of units) r.状态 = '在途';
      receipt.message += `；向${name}进军，尚余 ${remaining} 日`;
    } else {
      c.companions ??= present(tables);
      journey.arrive(tables, meta, path.siteCode, present(tables), `行军 ${path.marchDays} 日`);
      for (const r of units) Object.assign(r, {驻防位置:name, 状态:'参战'});
      const {ids,origins,originSiteCode,originSiteName,autoReturn,companions} = c;
      meta.campaign = {phase:'ready', ids,origins,originSiteCode,originSiteName,autoReturn,companions};
      receipt.site = meta.siteCode;
      receipt.message += `；全军抵达${name}`;
      if (front.activeWarOf(tables,meta,meta.siteCode)?.field.length) engage(tables,meta,read,tier,'intercept',receipt);
      else receipt.message += '，余日扎营';
    }
  } else if (order === 'siege') {
    c.phase = 'siege';
    c.defender = site.直属领主;
    c.progress = Math.min(100,(c.progress || 0) + rate);
    const ss = ensureSiegeState(c, site);
    ss.monthsSpent += 1;
    ss.wallIntegrity = Math.max(0, ss.wallIntegrity - Math.max(8, Math.round(rate * 0.55)));
    ss.defenderMorale = Math.max(0, ss.defenderMorale - Math.max(8, Math.round(rate * 0.45)));
    ss.supplyDays = Math.max(0, ss.supplyDays - 30);
    ss.stage = siegeStageFor(c.progress).label;
    ss.lastTactic = '常规围困';
    ss.log = [...ss.log, `${receipt.date.slice(0,10)}（第 ${ss.monthsSpent} 月 · 常规围困）：进度 ${c.progress}%，城防 ${ss.wallIntegrity}%，士气 ${ss.defenderMorale}%，存粮 ${ss.supplyDays} 日。`].slice(-8);
    tables.global[0].全局状态 = `围攻${here} ${c.progress}%`;
    receipt.progress = c.progress;
    receipt.siegeState = ss;
    receipt.message += `；围攻${here} ${c.progress}%（${ss.stage}）`;
    if (c.progress === 100) capture(tables,meta,receipt);
  } else if (order === 'siege_tactic') {
    const spec = SIEGE_TACTICS[a.tactic];
    c.phase = 'siege';
    c.defender = site.直属领主;
    const ss = ensureSiegeState(c, site);
    ss.monthsSpent += 1;
    const hasSiegeEngines = units.some((r) => (strategy.findRegimentDef(r.兵团名)?.siege || 0) > 0);
    const breachBoost = (a.tactic === 'bombard' || a.tactic === 'sap') && hasSiegeEngines ? 1.25 : 1;
    const moraleBonus = a.tactic === 'parley' && ss.supplyDays <= 40 ? 12 : 0;
    const gain = Math.max(4, Math.round(rate * spec.progressMult * breachBoost) + moraleBonus);
    c.progress = Math.min(100, (c.progress || 0) + gain);
    ss.wallIntegrity = Math.max(0, ss.wallIntegrity - Math.round(spec.wallDrop * breachBoost));
    ss.defenderMorale = Math.max(0, ss.defenderMorale - spec.moraleDrop);
    ss.supplyDays = Math.max(0, ss.supplyDays - spec.supplyDrop);
    if (spec.breachGain && ss.breachLevel < 3) ss.breachLevel += spec.breachGain;
    if (ss.supplyDays === 0 && ss.defenderMorale <= 15) c.progress = Math.min(100, c.progress + 18);
    ss.stage = siegeStageFor(c.progress).label;
    ss.lastTactic = spec.label;
    ss.log = [...ss.log, `${receipt.date.slice(0,10)}（第 ${ss.monthsSpent} 月 · ${spec.label}）：进度 ${c.progress}%（+${gain}%），城防 ${ss.wallIntegrity}%，士气 ${ss.defenderMorale}%，存粮 ${ss.supplyDays} 日${ss.breachLevel ? `，破壁 ${ss.breachLevel} 阶` : ''}。`].slice(-8);
    tables.global[0].全局状态 = `围攻${here} ${c.progress}% · ${spec.label}`;
    receipt.progress = c.progress;
    receipt.tactic = a.tactic;
    receipt.tacticCost = tacticCost;
    receipt.siegeState = ss;
    receipt.message += `；以「${spec.label}」围攻${here}${tacticCost ? `（工程费 -${tacticCost} 金）` : ''}，进度 ${c.progress}%（${ss.stage} · 城防 ${ss.wallIntegrity}% · 守军士气 ${ss.defenderMorale}% · 存粮 ${ss.supplyDays} 日）`;
    if (c.progress === 100) capture(tables,meta,receipt);
  } else if (order === 'assault') {
    engage(tables,meta,read,tier,'assault',receipt);
  } else if (order === 'disband') {
    standDown(tables,meta,receipt,a.returnHome ?? false);
  }
  receipt.outcome = receipt.message.slice(summary.length).replace(/^；/,'');
  return receipt;
}
// 自动军令只调度既有单月结算；遇战、受阻或到达上限立即交还指挥权。
function automate(tables,meta,a,work) {
  const siegeOnly = a.order === 'siege_all';
  const continuing = meta.campaign?.phase === 'march';
  const code = a.siteCode ?? (continuing ? meta.campaign.siteCode : meta.siteCode);
  const messages = [], steps = [];
  const expectedOwner = continuing && meta.campaign.destinationOwner;
  if (siegeOnly) {
    need(meta.campaign && !continuing && code === meta.siteCode, '只能围攻出征军当前所在据点');
  } else {
    need(meta.campaign?.phase !== 'siege','请先撤围');
    if (continuing) need(code === meta.campaign.siteCode, '行军途中只能续行原路线');
    const t = front.inspectTarget(tables,meta,code);
    need(t, '未知出征目标');
    if (a.declareFirst && !t.active) {
      const date = tables.global[0].当前时间;
      messages.push(front.declareWar(tables,meta,code,date,journey.nextMonth(date,meta.monthAnchor).date));
    }
    if (!continuing && a.autoSiege && !t.active && !a.declareFirst) need(t.canDeclare && !t.special, t.declareIssue || '须先向守方宣战');
    if (!meta.campaign) {
      const {units,squads} = local(tables,meta,work.read(),a.musterAll);
      muster(tables,meta,units,a.autoReturn !== false);
      messages.push(`集结 ${squads} 队`);
    }
  }
  if (!siegeOnly && code === meta.siteCode && front.activeWarOf(tables,meta,code)?.field.length) {
    steps.push(monthOrder(tables,meta,{order:'field'},work));
  }
  while (meta.campaign && !meta.battle && steps.length < 12) {
    const moving = code !== meta.siteCode;
    if (!moving) {
      if (expectedOwner && locationRow(tables,code).直属领主 !== expectedOwner) {
        messages.push('守方已易主，抵达后待命');
        break;
      }
      if (!siegeOnly && !a.autoSiege) break;
      const {issue} = local(tables,meta,work.read());
      if (issue) {
        need(steps.length,issue);
        messages.push('暂停围城：'+issue);
        break;
      }
    }
    steps.push(monthOrder(tables,meta,{order:moving?'march':'siege',siteCode:code},work));
  }
  need(steps.length,'已在当地，请选择围攻或其他行军目标');
  const last = steps.at(-1);
  if (steps.length === 12 && meta.campaign && !meta.battle && (meta.campaign.phase !== 'ready' || a.autoSiege)) messages.push('已推进 12 个月，请确认后继续');
  const receipt = {...last,order:a.order,target:code,steps};
  for (const key of ['days','income','expenses','net']) receipt[key] = steps.reduce((n,r)=>n+r[key],0);
  for (const key of ['settlements','control','aid']) receipt[key] = steps.flatMap(r=>r[key]);
  const completedProjects = steps.flatMap(r => r.completedProjects || []);
  if (completedProjects.length) receipt.completedProjects = completedProjects;
  const conquestEvent = steps.map(r => r.conquestEvent).find(Boolean);
  if (conquestEvent) receipt.conquestEvent = conquestEvent;
  if (!receipt.returned && steps.some(r=>r.site)) receipt.site = code;
  const doneNote = completedProjects.length ? `自动完工：${completedProjects.map(p => p.label).join('、')}` : '';
  messages.push(`${steps.length} 个月 · 军费 ${receipt.expenses} 金 · 净额 ${receipt.net} 金`,...receipt.aid,...(doneNote ? [doneNote] : []),last.outcome);
  receipt.message = messages.join('；');
  return receipt;
}
function turn(tables,meta,a,work) {
  if (meta.campaign && a.autoReturn !== undefined) meta.campaign.autoReturn = a.autoReturn;
  if (a.order === 'return_home') {
    need(meta.campaign,'尚未出征');
    const receipt = {order:a.order,days:0,date:tables.global[0].当前时间,income:0,expenses:0,net:0,settlements:[],control:[],aid:[],message:'撤军'};
    standDown(tables,meta,receipt,true);
    return receipt;
  }
  if (['expedition','siege_all'].includes(a.order)) return automate(tables,meta,a,work);
  return monthOrder(tables,meta,a,work);
}
module.exports = { plan, quoteTarget, turn, finishBattle };

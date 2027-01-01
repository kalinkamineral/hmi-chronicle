'use strict';
const { catalog, locations, locationRow, need, put, strategy } = require('./rules.cjs');
const fiscal = require('./finance.cjs');
const { system } = require('./commerce.cjs');
const { cities, roads, details } = require('./content/roads.json');
const { cityById, computeRoute } = require('./content/route.mjs').roadGraph(cities, roads, details);
const { reinforce } = require('./fronts.cjs');
const laws = require('./laws.cjs');
const deepsea = require('./deepsea.cjs');
const activities = require('./activities.cjs');
const neoforce = require('./neoforce.cjs');
const buildings = require('./buildings.cjs');
const DAY = 86400000;
const timestamp = value => Date.parse(value.replace(' ', 'T') + ':00Z');
const formatted = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const PORT_GAIN = 5;

// Preserve the starting day through February and other short months in consecutive turns.
function nextMonth(now, anchor) {
  const start = timestamp(now), end = new Date(start);
  const day = anchor ?? end.getUTCDate();
  end.setUTCMonth(end.getUTCMonth() + 2, 0);
  end.setUTCDate(Math.min(day, end.getUTCDate()));
  return { anchor: day, days: (end - start) / DAY, date: formatted(end) };
}
function advance(tables, meta, days, read, fees = fiscal.orderCosts(tables, meta.campaign, [], 'wait', meta)) {
  const g = tables.global[0], start = timestamp(g.当前时间);
  const ports = new Set(tables.strongholds.filter(s => system(s) === '港区制').map(s => s.据点编号));
  const control = [];
  const settlements = [];
  const completedProjects = [];
  const deepseaNotes = [];
  const storyEvents = [];
  const lawMods = laws.lawModifiers(meta);
  const effPortGain = Math.max(1, PORT_GAIN + (lawMods.portControlDelta || 0));
  delete meta.monthAnchor;
  g.上轮场景时间 = g.当前时间;
  g.经过的时间 = days + '日';
  for (let day = 1; day <= days; day++) {
    g.当前时间 = formatted(start + day * DAY);
    const doneToday = strategy.autoAcceptDueProjects(tables, g.当前时间, meta);
    if (doneToday.length) completedProjects.push(...doneToday);
    if (g.当前时间.slice(8,10) === '01') {
      for (const d of tables.domains) {
        if (lawMods.opinionMonthlyDelta) {
          d.民众好感 = Math.max(-100, Math.min(100, (Number(d.民众好感) || 0) + lawMods.opinionMonthlyDelta));
        }
        const bldgCtrl = buildings.domainMonthlyControlDelta(tables, meta, d.据点编号);
        const totalCtrlGain = (ports.has(d.据点编号) ? effPortGain : 0) + bldgCtrl;
        if (totalCtrlGain <= 0 || d.控制力 >= 100) continue;
        const gain = Math.min(totalCtrlGain, 100 - d.控制力);
        d.控制力 = Number(d.控制力) + gain;
        control.push({ date: g.当前时间.slice(0,10), name: d.领地名, gain, value: d.控制力 });
      }
      settlements.push(fiscal.settle(tables, meta, read(), fees));
      const dsTick = deepsea.tickMonthly(tables, meta, g.当前时间);
      if (dsTick.notes.length) deepseaNotes.push(...dsTick.notes);
      if (dsTick.storyEvents.length) storyEvents.push(...dsTick.storyEvents);
      const nfTick = neoforce.tickMonthly(tables, meta, g.当前时间);
      if (nfTick.notes.length) deepseaNotes.push(...nfTick.notes);
    }
  }
  activities.syncAfterAdvance(tables, meta);
  const gain = control.reduce((n, c) => n + c.gain, 0);
  const aid = reinforce(meta,g.当前时间);
  const income = settlements.reduce((n,r) => n + r.tax, 0);
  const expenses = settlements.reduce((n,r) => n + r.expenses, 0);
  const net = income - expenses;
  const summary = settlements.length ? `，月结 ${settlements.length} 次：税入 ${income} 金，军费 ${expenses} 金，净额 ${net >= 0 ? '+' : ''}${net} 金` : '';
  const projectSummary = completedProjects.length ? `；自动完工：${completedProjects.map((p) => p.label).join('、')}` : '';
  return {
    days, date:g.当前时间, income, expenses, net, settlements, control, aid,
    ...(completedProjects.length ? { completedProjects } : {}),
    ...(deepseaNotes.length ? { deepseaNotes } : {}),
    ...(storyEvents.length ? { storyEvents } : {}),
    message: `${g.当前时间.slice(0,10)} · ${days} 日${summary}${gain ? `，港区控制合计 +${gain}` : ''}${projectSummary}${aid.length ? '；'+aid.join('；') : ''}${deepseaNotes.length ? '；'+deepseaNotes.join('；') : ''}`,
  };
}
function route(from, to, blocked = []) {
  const site = locations.get(to);
  need(site && from !== to, '请选择另一处据点');
  const path = computeRoute(from, to, blocked);
  need(path, blocked.length ? '敌军封锁通道，请先攻克沿途敌镇' : `路网未连通：${from} → ${to}`);
  return { siteCode: to, km: path.totalKm, days: path.totalDays, duration:path.duration, wildDays:path.wildDays, marchDays: Math.ceil(path.duration * 1.5),
    edges: path.edges, edgeKeys: path.edgeKeys, edgeDays: path.edgeDays,
    stops: path.stops.map(code => cityById.get(code).city), sea: path.hasSea, mountain: path.hasMountain, desert: path.hasDesert };
}
function quote(state, to, home) {
  const { tables, siteCode, role, revision } = state;
  const path = route(siteCode, to, state.campaign ? Object.keys(state.wars || {}) : []), start = timestamp(tables.global[0].当前时间);
  const carry = role === 'adventurer' && !tables.domains.length;
  const modes = [];
  function offer(id, label, speed, cost) {
    const days = Math.ceil(path.duration / speed);
    if (cost && days === path.days) return;
    modes.push({ id, label, days, cost, arrival: formatted(start + days * DAY) });
  }
  offer('normal','随队常行',1,0);
  if (path.days > 1) offer('relay',path.wildDays ? '雇向导与驮马' : '沿途换乘驿马与快船',1.5,Math.ceil(path.km / 100));
  const nfMods = neoforce.neoforceModifiers(state, tables);
  if (nfMods.railwayUnlocked && nfMods.railwayEdges?.length) {
    const railSet = new Set(nfMods.railwayEdges);
    const keys = path.edgeKeys || [];
    const eDays = path.edgeDays || [];
    let covered = 0;
    let railDuration = 0;
    for (let i = 0; i < keys.length; i += 1) {
      const d = eDays[i] || 0;
      if (railSet.has(keys[i])) {
        covered += 1;
        railDuration += d / 2.2;
      } else {
        railDuration += d;
      }
    }
    if (covered > 0) {
      const days = Math.max(1, Math.ceil(railDuration));
      modes.push({
        id: 'railway',
        label: `乘坐萌铁 · 含 ${covered}/${keys.length} 段通车`,
        days,
        cost: 0,
        railSegments: covered,
        totalSegments: keys.length,
        arrival: formatted(start + days * DAY),
      });
    }
  }
  if (carry && home.present) {
    const { baggage, hm_helicopte: aircraft } = home.power;
    if (baggage) offer('baggage',`辎重队调度 · ${baggage} 阶`,1 + baggage * 0.2,0);
    if (aircraft) offer('air','雨云号转运 · '+aircraft+' 阶',2 + aircraft,0);
  }
  return { revision, ...path, carry, modes };
}
function arrive(tables, meta, to, companions, note) {
  const site = locations.get(to);
  if (to === 's_derlenka' && !tables.strongholds.some(s => s.据点编号 === to)) put(tables,'据点表',0,locationRow(tables,to));
  let scene = tables.scene.find(s => s.次要地区 === site.name);
  if (!scene) {
    const [x,y] = site.xy.map((v,i) => (v / catalog.mapSize[i]).toFixed(2));
    put(tables,'场景地点表',0,{ 地点名称:site.name, 次要地区:site.name, 主要地区:site.majorRegion, 场景描述:site.note, x, y });
    scene = tables.scene.at(-1);
  }
  for (const c of tables.characters) {
    if (companions.includes(c.姓名)) c.所在地点 = scene.地点名称;
    c.在场状态 = c.所在地点 === scene.地点名称 ? '在场' : '离场';
  }
  if (meta.role === 'adventurer' && !tables.domains.length) {
    const camp = tables.camp[0];
    if (camp.营地名.startsWith(camp.营地位置)) camp.营地名 = site.name + camp.营地名.slice(camp.营地位置.length);
    camp.营地位置 = site.name;
  }
  meta.siteCode = to;
  Object.assign(tables.global[0], {当前位置:scene.地点名称, 全局状态:site.name+' · 抵达'});
  Object.assign(tables.protagonist[0], {所在地点:scene.地点名称, 近况:`${note}，抵达${site.name}。`});
}
function travel(tables, meta, a, {read}) {
  need(!('days' in a), '旅行天数由路程决定，请刷新行程报价');
  const companions = a.companions ?? [];
  need(Array.isArray(companions) && companions.every(name => tables.characters.some(c => c.姓名 === name && c.在场状态 === '在场')), '同行者须已在场');
  const snapshot = read();
  const trip = quote({tables,...meta}, a.siteCode, strategy.residence(snapshot));
  const mode = trip.modes.find(m => m.id === (a.mode ?? 'normal'));
  need(mode, '此行不可使用该旅行方式');
  const finance = strategy.getHeroFinance(snapshot);
  need(finance.row && (!mode.cost || finance.money >= mode.cost), `旅费不足，需 ${mode.cost} 金`);
  if (mode.cost) {
    tables.stats[finance.rowIndex-1].金钱 = finance.money - mode.cost;
    tables.camp[0].收支凭据 = `${tables.global[0].当前时间.slice(0,10)} ${trip.stops[0]}至${trip.stops.at(-1)} 旅费 -${mode.cost} 金`;
  }
  const receipt = advance(tables, meta, mode.days, read);
  arrive(tables, meta, a.siteCode, companions, `${mode.label} ${mode.days} 日`);
  return { ...receipt, site: a.siteCode, km:trip.km, wildDays:trip.wildDays, mode:mode.id, cost:mode.cost, carry:trip.carry,
    message:`${trip.wildDays ? '离路行旅 · ' : ''}${mode.label} ${trip.km} 公里，${trip.carry?'携营':''}抵达${trip.stops.at(-1)}，旅费 ${mode.cost} 金 · ${receipt.message}` };
}
module.exports = { advance, travel, arrive, route, quote, nextMonth, PORT_GAIN };

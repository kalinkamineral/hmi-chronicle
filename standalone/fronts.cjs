'use strict';
const { need, catalog, locations, locationRow } = require('./rules.cjs');
const { playerOwner } = require('./commerce.cjs');
const engine = require('./content/battle-module.js');
const { isControlledByLord, isVassalSite } = require('./vassals.cjs');
const roadsData = require('./content/roads.json');

// 867图册/伯爵领总表.csv：按持有人、推定上层组分，不按法理公爵领。
// 县名与归属是底册事实；下方的编队、出援比例和时限是独立版规则。
const fronts = new Map([
  ['s_derlenka', {name:'德令哈',realm:'吐谷浑',owner:'吉支〔305890〕',direct:['德令哈','乌兰','都兰'],
    support:'上级南曲',allies:['伏俟','赛乾','子科滩'],terrain:'戈壁'}],
  ['s_xining', {name:'西宁',realm:'西宁',owner:'松乃〔305950〕',direct:['西宁','大通','祁连'],
    support:'属臣诺布',allies:['捏工'],terrain:'河谷'}],
]);
const required = ['s_dunhuang_2','s_jinchang','s_jiuquan','s_zhangye','s_guzang','s_jincheng_1'];
const count = units => (units || []).reduce((sum,u) => sum + (Number(u.squads) || 0), 0);

// 按驿路相邻地貌映射真实战斗地形（仅使用 battle-module.js 的 TERRAIN_RULES 合法地形）。
const adjBiomes = new Map();
for (let i = 0; i < (roadsData.roads || []).length; i++) {
  const [a, b, type] = roadsData.roads[i];
  const bio = roadsData.details?.biomes?.[i] || type || 'normal';
  if (!adjBiomes.has(a)) adjBiomes.set(a, new Set());
  if (!adjBiomes.has(b)) adjBiomes.set(b, new Set());
  adjBiomes.get(a).add(bio);
  adjBiomes.get(b).add(bio);
}

const atlasByLord = new Map();
for (const s of catalog.sites) {
  if (s.shipOrigin) atlasByLord.set(s.shipOrigin.rawLord, s);
  if (s.rawLord && !atlasByLord.has(s.rawLord)) atlasByLord.set(s.rawLord, s);
}

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
const atlasCodes = new Set(catalog.sites.map(s => s.code));
function isConquerable(code, site) {
  return (atlasCodes.has(code) && ['城市','城镇','堡垒'].includes(site.据点类型)) || code === 's_derlenka';
}
function inferTerrain(code, site) {
  if (fronts.has(code)) return fronts.get(code).terrain;
  const loc = locations.get(code);
  const biomes = adjBiomes.get(code) || new Set();
  if (biomes.has('desert')) return '沙漠';
  if (['河西走廊','草原与西域','漠北草原'].includes(loc?.majorRegion)) return '戈壁';
  if (biomes.has('mountain') || site?.据点类型 === '堡垒') return '山地';
  if (['北欧与北海','北海与波罗的海'].includes(loc?.majorRegion)) return '林地';
  return '平原';
}
function resolveRealm(code, site) {
  const loc = locations.get(code);
  const owner = site?.直属领主 || loc?.rawLord || '未核';
  if (loc?.rawLord && owner === loc.rawLord) {
    return { realm: loc.realm || '独立领', color: loc.color || '#6c675d' };
  }
  const matched = atlasByLord.get(owner);
  if (matched) return { realm: matched.realm || '独立领', color: matched.color || '#6c675d' };
  const m = /〔([^〕]+)〕/.exec(owner);
  if (m) {
    const byRealm = catalog.sites.find(s => s.realm === m[1]);
    if (byRealm) return { realm: byRealm.realm, color: byRealm.color || '#6c675d' };
  }
  return { realm: owner.split('〔')[0] || loc?.realm || '独立领', color: '#6c675d' };
}

function unit(tier,index,squads,enemyName,terrain,id) {
  const u = engine.buildEnemyForce({tier,terrain,enemyName})[index];
  const hp = u.hpPerSquad * squads;
  return {...u,id,squads,origSquads:squads,hp,maxHp:hp};
}
function musterSpecial(code, date, arrival) {
  const f = fronts.get(code);
  const {owner,direct,allies,support,terrain} = f;
  const fort = code === 's_xining', leader = owner.split('〔')[0];
  const cavalry = unit('mid',0,direct.length-1,leader,terrain,'e_0');
  const reserve = unit('mid',fort ? 1 : 0,Math.ceil(allies.length/2),support,terrain,'e_1');
  const guard = [unit(fort ? 'mid' : 'low',1,1,leader,'城防','e_2')];
  if (fort) guard.push(unit('low',1,1,leader,'城防','e_3'));
  return {
    name: f.name, realm: f.realm, owner, terrain, support,
    special: true, estimated: false, date, arrival,
    field: [cavalry], reserve: [reserve], guard,
  };
}
function describeTarget(tables, meta, code) {
  const loc = locations.get(code);
  if (!loc) return null;
  const site = locationRow(tables, code);
  const specialDef = fronts.get(code);
  if (specialDef && site.直属领主 === specialDef.owner) {
    return {
      code, name: specialDef.name, kind: site.据点类型, pros: Number(site.繁荣度) || 0,
      realm: specialDef.realm, color: loc.color || '#6c675d',
      owner: specialDef.owner, direct: [...specialDef.direct],
      support: specialDef.support, allies: [...specialDef.allies],
      terrain: specialDef.terrain, special: true, estimated: false,
    };
  }
  const { realm, color } = resolveRealm(code, site);
  const owner = site.直属领主;
  const me = playerOwner(tables, meta);
  const ownedDirect = tables.strongholds
    .filter(s => s.直属领主 === owner && isConquerable(s.据点编号, s))
    .map(s => s.据点名称);
  const direct = ownedDirect.includes(site.据点名称) ? ownedDirect : [site.据点名称, ...ownedDirect];
  const originXY = loc.xy || [0, 0];
  const allies = tables.strongholds
    .filter(s => {
      if (s.据点编号 === code || s.直属领主 === owner) return false;
      if (s.直属领主 === me || isVassalSite(meta, s.据点编号)) return false;
      if (!isConquerable(s.据点编号, s)) return false;
      return resolveRealm(s.据点编号, s).realm === realm;
    })
    .map(s => {
      const xy = locations.get(s.据点编号)?.xy || [0, 0];
      return { name: s.据点名称, d2: (xy[0] - originXY[0]) ** 2 + (xy[1] - originXY[1]) ** 2 };
    })
    .sort((a, b) => a.d2 - b.d2)
    .slice(0, 3)
    .map(x => x.name);
  return {
    code, name: site.据点名称, kind: site.据点类型, pros: Number(site.繁荣度) || 0,
    realm, color, owner, direct,
    support: allies.length ? `${realm}诸镇` : '',
    allies,
    terrain: inferTerrain(code, site),
    special: false, estimated: true,
  };
}
function musterGeneral(spec, date, arrival) {
  const { name, realm, owner, direct, allies, support, terrain, kind, pros } = spec;
  const fort = kind === '堡垒', city = kind === '城市';
  const leader = owner.split('〔')[0] || name;
  const tier = pros >= 10 ? 'high' : (fort || city || pros >= 4) ? 'mid' : 'low';
  const fieldSquads = clamp((city ? 1 : 0) + (fort ? 1 : 0) + Math.floor(pros / 4) + (direct.length > 1 ? 1 : 0), 1, 4);
  const field = [unit(tier, 0, fieldSquads, leader, terrain, 'e_0')];
  const reserveSquads = allies.length ? Math.min(3, Math.ceil(allies.length / 2)) : 0;
  const reserve = reserveSquads ? [unit(tier === 'high' ? 'mid' : tier, fort ? 1 : 0, reserveSquads, support || realm, terrain, 'e_1')] : [];
  const guard = [unit(fort || pros >= 6 ? 'mid' : 'low', 1, 1, leader, '城防', 'e_2')];
  if (fort || pros >= 6) guard.push(unit('low', 1, 1, leader, '城防', 'e_3'));
  return {
    name, realm, owner, terrain, support,
    special: false, estimated: true, date, arrival,
    field, reserve, guard,
  };
}
function musterFor(tables, meta, code, date, arrival) {
  const spec = describeTarget(tables, meta, code);
  need(spec, '未知据点');
  return spec.special ? musterSpecial(code, date, arrival) : musterGeneral(spec, date, arrival);
}
function activeWarOf(tables, meta, code) {
  const w = meta.wars?.[code];
  if (!w) return null;
  const site = locationRow(tables, code);
  const expectedOwner = w.owner || fronts.get(code)?.owner;
  if (expectedOwner && site.直属领主 !== expectedOwner) return null;
  return w;
}
function inspectTarget(tables, meta, code) {
  const spec = describeTarget(tables, meta, code);
  if (!spec) return null;
  const site = locationRow(tables, code);
  const me = playerOwner(tables, meta);
  const isOwned = tables.domains.some(d => d.据点编号 === code) || site.直属领主 === me;
  const isVassal = isVassalSite(meta, code);
  const conquerable = isConquerable(code, site);
  const active = activeWarOf(tables, meta, code);
  const w = active || (spec.special ? musterSpecial(code) : musterGeneral(spec));
  const field = count(w.field), guard = count(w.guard), reserve = count(w.reserve);
  const changchun = meta.role === 'lord' && me === '张长春〔hm_guiyi01〕';
  const needsProclaim = Boolean(spec.special && changchun && !meta.proclamation);
  const canDeclare = meta.role !== 'admiral' && conquerable && !isOwned && !isVassal && !active && !needsProclaim;
  const declareIssue = meta.role === 'admiral' ? '协理提督不可宣战'
    : !conquerable ? '此处仅可驻足，不能宣战征服'
    : isOwned ? '此地已由你直辖'
    : isVassal ? '此地为你名下封臣或自治领'
    : active ? '已处于交战状态'
    : needsProclaim ? '请先颁布唐蕃再战檄文'
    : '';
  return {
    ...spec,
    conquerable, isOwned, isVassal,
    field, guard, reserve,
    arrival: w.arrival,
    active: Boolean(active),
    total: field + guard + reserve,
    aid: spec.allies.length ? Math.min(3, Math.ceil(spec.allies.length / 2)) : 0,
    canDeclare, declareIssue, needsProclaim,
  };
}
function reinforce(meta, date) {
  const messages = [];
  for (const [code, w] of Object.entries(meta.wars || {})) {
    if (!w.reserve?.length || !w.arrival || date < w.arrival) continue;
    const f = fronts.get(code);
    const name = w.name || f?.name || locations.get(code)?.name || code;
    const support = w.support || f?.support || '友军';
    messages.push(`${name}：${support}增援 ${count(w.reserve)} 队`);
    w.field.push(...w.reserve);
    w.reserve = [];
  }
  return messages;
}
function briefing(tables, meta) {
  const changchun = meta.role === 'lord' && playerOwner(tables,meta) === '张长春〔hm_guiyi01〕';
  const missing = changchun ? required.filter(code => !isControlledByLord(tables, meta, code, '张长春〔hm_guiyi01〕')).map(code => locationRow(tables, code).据点名称) : [];
  const targets = [];
  for (const [code, f] of fronts) {
    if (locationRow(tables,code).直属领主 !== f.owner) continue;
    const active = activeWarOf(tables, meta, code), w = active || musterSpecial(code);
    const field = count(w.field), guard = count(w.guard), reserve = count(w.reserve);
    targets.push({...f,code,field,guard,reserve,arrival:w.arrival,active:!!active,
      total:field+guard+reserve,aid:Math.ceil(f.allies.length/2)});
  }
  const activeWars = [];
  for (const code of Object.keys(meta.wars || {})) {
    const info = inspectTarget(tables, meta, code);
    if (info?.active) activeWars.push(info);
  }
  return {changchun,missing,proclaimed:meta.proclamation,targets,activeWars,
    canDeclare:meta.role !== 'admiral' && (!changchun || !!meta.proclamation)};
}
function check(tables, meta, order, code) {
  const info = briefing(tables, meta);
  need(!meta.campaign || meta.campaign.phase === 'ready', '行军或围城中不可另发战书');
  if (order === 'proclaim') {
    need(info.changchun && !info.proclaimed && !info.missing.length, '须由张长春实控河西五城及金城，檄文只可颁布一次');
    return;
  }
  need(meta.role !== 'admiral', '协理提督不可宣战');
  const t = code ? inspectTarget(tables, meta, code) : null;
  need(t, '须选择尚未宣战的守方');
  if (t.special) need(!t.active, '须选择尚未宣战的河湟守方');
  need(t.canDeclare, t.declareIssue || '须选择尚未宣战的守方');
}
function announce(tables, meta, order, code, date, arrival) {
  if (order === 'proclaim') {
    meta.proclamation = date;
    return '颁布《大唐——吐蕃战争的再开！》檄文，尚未向各镇宣战';
  }
  const w = musterFor(tables, meta, code, date, arrival);
  (meta.wars ??= {})[code] = w;
  const aidText = w.reserve.length
    ? `，${w.support || '援军'} ${count(w.reserve)} 队预计 ${arrival.slice(0,10)} 抵达`
    : '，无周边援军';
  return `向${w.name}守将${w.owner}宣战；野战 ${count(w.field)} 队、留守 ${count(w.guard)} 队${aidText}`;
}
function declareWar(tables, meta, code, date, arrival) {
  check(tables, meta, 'declare', code);
  return announce(tables, meta, 'declare', code, date, arrival);
}
function proclaimWar(tables, meta, date) {
  check(tables, meta, 'proclaim');
  return announce(tables, meta, 'proclaim', null, date);
}
function makePeace(tables, meta, code) {
  need(meta.role !== 'admiral', '协理提督不可独立议和');
  need(locations.has(code), '未知据点');
  need(!meta.campaign || meta.campaign.phase === 'ready', '行军或围城中不可议和停战');
  const w = activeWarOf(tables, meta, code);
  need(w, '尚未与该据点交战');
  const name = w.name || fronts.get(code)?.name || locationRow(tables, code).据点名称;
  delete meta.wars[code];
  if (!Object.keys(meta.wars).length) delete meta.wars;
  return `已与${name}守方达成停战议和，解除该战线敌对状态`;
}
function diplomacy(tables, meta, routeFn) {
  const info = briefing(tables, meta);
  const lockedReason = meta.battle ? '战斗中不可处理外交'
    : meta.role === 'admiral' ? '协理提督不可独立宣战或议和'
    : meta.campaign && meta.campaign.phase !== 'ready' ? '行军或围城中不可变更外交状态'
    : '';
  const me = playerOwner(tables, meta);
  const blocked = Object.keys(meta.wars || {});
  const neighbors = [];
  for (const code of [...catalog.sites.map(s => s.code), 's_derlenka']) {
    const site = locationRow(tables, code);
    if (!isConquerable(code, site) || site.直属领主 === me || isVassalSite(meta, code) ||
        tables.domains.some(d => d.据点编号 === code)) continue;
    const t = inspectTarget(tables, meta, code);
    if (code === meta.siteCode) neighbors.push({...t, km:0, marchDays:0});
    else {
      try {
        const {km, marchDays} = routeFn(meta.siteCode, code, blocked);
        neighbors.push({...t, km, marchDays});
      } catch (e) {
        if (e.status !== 422) throw e;
        neighbors.push({...t, km:null, marchDays:null, routeIssue:e.message});
      }
    }
  }
  neighbors.sort((a,b) => Number(b.active)-Number(a.active) || (a.km ?? Infinity)-(b.km ?? Infinity));
  return { lockedReason, neighbors,
    canProclaim: Boolean(info.changchun && !info.proclaimed && !info.missing.length && !lockedReason) };
}
function settle(w, final) {
  const field = final.source === 'intercept';
  const survivors = final.enemyUnits.filter(u => u.squads).map(u => ({...u,origSquads:u.squads,maxHp:u.hpPerSquad*u.squads}));
  if (field && final.status === 'win') {
    w.field = [];
    w.guard.push(...survivors.map(u => ({...u,terrain:'城防'})));
  } else w[field ? 'field' : 'guard'] = survivors;
}
module.exports = {
  fronts, count, isConquerable, briefing, diplomacy, inspectTarget, activeWarOf,
  check, announce, declareWar, proclaimWar, makePeace, reinforce, settle,
};
'use strict';
const { catalog, need, put } = require('./rules.cjs');
const atlas = new Map(catalog.sites.map(s => [s.code, s]));
const fleet = new Set(['港区制','港区共和制','港区勤务制']);
const identities = new Map();
for (const s of atlas.values()) {
  // 平安京的舰娘在朝廷，实际城主是良房；不可用角色头像判断实控。
  if (!s.shipgirl || !s.rawLord.includes('〔hm_')) continue;
  for (const name of [s.rawLord, s.rawLord.split('〔')[0], s.shipgirl, catalog.lords[s.code]?.name]) {
    if (name) identities.set(name, s.rawLord);
  }
}
// 无封地的可选舰娘只登记本人，不能把所在城市一并算给她。
for (const lord of Object.values(catalog.lords)) {
  if (!identities.has(lord.name)) identities.set(lord.name, lord.name);
}
const urban = s => ['城市','城镇'].includes(s.据点类型);
function system(s) {
  if (!urban(s)) return '';
  if (s.地产改建 === '港区' || fleet.has(s.实行政体)) return '港区制';
  return s.实行政体 === '共和制' ? '共和制' : '';
}
function convert(s, target) {
  need(urban(s), '只有城市和城镇可以改制');
  need(['港区制','共和制'].includes(target), '未知聚落制度');
  const port = target === '港区制';
  s.地产改建 = port ? '港区' : '无';
  s.实行政体 = target;
}
function founding(tables) {
  for (const s of tables.strongholds) {
    const site = atlas.get(s.据点编号);
    if (site.shipOrigin && s.直属领主 === site.shipOrigin.rawLord) s.直属领主 = site.rawLord;
    if (urban(s) && identities.has(s.直属领主)) convert(s, '港区制');
  }
}
function playerOwner(tables, meta) {
  const name = tables.protagonist[0].姓名;
  if (meta.founding) return meta.founding.owner;
  if (meta.role === 'lord') return identities.get(name) || name;
  // Custom names must not inherit another lord's identity or government.
  return identities.has(name) || tables.strongholds.some(s => s.直属领主 === name) ? name+'〔自立〕' : name;
}
function transfer(b, s, next, conquest = false) {
  const owner = conquest ? next : identities.get(next) || next;
  need(owner !== s.直属领主, '领主没有变化');
  const source = b.domains.find(d => b.strongholds.find(x => x.据点编号 === d.据点编号).直属领主 === owner);
  const hero = b.protagonist[0];
  const firstHolding = !b.domains.length && identities.has(owner) && (
    (hero.身份.startsWith('舰娘 · ') && identities.get(hero.姓名) === owner) || hero.身份.startsWith(owner + '召唤的')
  );
  const mandate = /委托提督协理/.test(source?.收支凭据) || /召唤的.*提督/.test(b.protagonist[0].身份);
  s.直属领主 = owner;
  if (!urban(s) && !conquest) return;
  if (urban(s) && identities.has(owner)) convert(s, '港区制');
  else if (system(s) === '港区制') {
    const local = atlas.get(s.据点编号).gov;
    s.实行政体 = fleet.has(local) ? '共和制' : local;
    s.地产改建 = '无';
  }
  if (conquest || source || firstHolding) put(b, '领地税账表', 0, {
    领地名:s.据点名称, 据点编号:s.据点编号, 领地规模:1, 繁荣度:s.繁荣度, 建筑日税加成:0,
    民众好感:0, 控制力:50, 日税折算:0, 已结日期:'未结', 收支凭据:`${b.global[0].当前时间.slice(0,10)} ${owner}接管${mandate ? "，委托提督协理" : ""}`,
  });
}
// 同制城镇按图上距离接入最近的已通商节点；中继城不重复收取每条边的税。
function network(sites) {
  const nodes = new Map(sites.map(s => [s.据点编号, {code:s.据点编号, name:s.据点名称,
    owner:s.直属领主, government:s.实行政体, system:system(s), estate:s.地产改建 || '未核', urban:urban(s), links:[]} ]));
  for (const type of ['港区制','共和制']) {
    const pending = [...nodes.values()].filter(n => n.system === type);
    let last = pending.shift();
    const nearest = new Map();
    while (pending.length) {
      const [x,y] = atlas.get(last.code).xy;
      let best;
      for (const n of pending) {
        const [u,v] = atlas.get(n.code).xy;
        const distance = (x-u)**2 + (y-v)**2;
        if (!nearest.has(n) || distance < nearest.get(n).distance) nearest.set(n, {from:last, distance});
        if (!best || nearest.get(n).distance < nearest.get(best).distance) best = n;
      }
      const {from} = nearest.get(best);
      from.links.push(best.name);
      best.links.push(from.name);
      pending.splice(pending.indexOf(best), 1);
      last = best;
    }
  }
  return nodes;
}
module.exports = { founding, transfer, convert, network, system, playerOwner };

// 领地是政治归属，人物位置优先取本档场景；两者不能互相覆盖。
const secondary = new Set(['s_jerusalem', 's_fes', 's_changle', 's_yonggui']);
const ids = {标枪:'Javelin', 不惧:'Impavido', 金三藩:'SanFrancisco', 曹海圻:'HaiChi', 张赤城:'Akagi'};
const aliases = new Map([['赤城','张赤城'], ['海圻','曹海圻'], ['大淀(苍青幻影)','大淀'], ['Z1 · 蕾贝尔','Z1']]);
const clean = raw => raw.split('〔')[0].trim();
const canonical = name => aliases.get(name) || name;

export function isShipRow(row) {
  const proto = /【原型：([^】]+)】/.exec(row.过往经历)?.[1];
  if (proto) return proto.startsWith('wsg_');
  return /舰娘$/.test(row.角色类型) || /^(?:[^，。；]{1,10}·)?(?:航母|驱逐|战列|轻巡|重巡|潜艇|无地|流浪)?舰娘(?:[，。·、]|$)/.test(row.一句话介绍)
    || /，召唤提督的舰娘。$/.test(row.一句话介绍) || ['曹海圻', '张赤城'].includes(canonical(row.姓名));
}

export function mapPeople(catalog, cities, save) {
  const people = new Map(), places = new Map(), owners = new Map();
  const home = new Map();
  const tables = save?.tables;
  const holdings = new Map(tables?.strongholds.map(s => [s.据点编号, s.直属领主]));
  function person(name) {
    name = canonical(name);
    if (!people.has(name)) people.set(name, {name, id: ids[name] ? 'wsg_'+ids[name] : '', lands: []});
    return people.get(name);
  }
  for (const city of cities) {
    places.set(city.siteId, {code:city.siteId, name:city.city, xy:city.xy});
    if (!city.portrait) continue;
    const p = person(city.portrait.name);
    p.title = city.portrait.title;
    p.img = city.portrait.img;
    if (city.siteId === 's_fuzhou') p.lands.push(places.get(city.siteId));
  }
  for (const site of catalog.sites) {
    places.set(site.code, site);
    if (!site.shipgirl) continue;
    const p = person(site.shipgirl);
    if (site.shipId) p.id = site.shipId;
    if (!secondary.has(site.code)) {
      home.set(p, site);
      p.lore = catalog.lords[site.code];
      p.title = p.lore?.title || p.title;
    }
    if (site.rawLord.includes('〔hm_')) {
      owners.set(site.rawLord, p);
      owners.set(clean(site.rawLord), p);
    }
  }
  // 未扮演瓜州一方时，赤城仍在长春麾下；有本档人物记录则只听从行旅位置。
  const akagi = person('张赤城');
  akagi.retinue = true;
  akagi.title = '张长春随员 · 凉州刺史虚衔';
  const byPlace = new Map([...places.values()].map(s => [s.name, s]));
  const scenes = new Map(tables?.scene.map(s => [s.地点名称, byPlace.get(s.次要地区)]));
  const current = places.get(save?.siteCode);
  for (const row of tables?.characters || []) {
    const proto = /【原型：([^】]+)】/.exec(row.过往经历)?.[1];
    if (proto && !proto.startsWith('wsg_')) continue;
    const name = canonical(row.姓名);
    if (!people.has(name) && !isShipRow(row)) continue;
    const p = person(name);
    p.row = row;
    p.id = proto || p.id;
    p.present = row.在场状态 === '在场';
    p.location = p.present ? current : scenes.get(row.所在地点) || byPlace.get(row.所在地点);
  }
  const hero = tables?.protagonist[0];
  if (save?.role === 'lord') {
    const p = person(hero.姓名);
    p.self = true;
    p.location = current;
  }
  for (const site of catalog.sites.concat((catalog.waypoints || []).filter(s => s.rawLord))) {
    const lord = holdings.get(site.code) || site.rawLord;
    const p = owners.get(lord) || people.get(canonical(lord));
    if (p) p.lands.push(site);
  }
  const groups = new Map();
  for (const p of people.values()) {
    const main = home.get(p);
    if (p.lands.includes(main)) p.lands.sort((a,b) => Number(b===main)-Number(a===main));
    if (!p.self && !p.row) {
      // 武藏在平安京有宫廷，但不把藤原良房的直辖城列作她的领地。
      p.seat = p.lands[0] || (p.name === '武藏' ? main : null);
      p.location = p.seat || (p === akagi ? places.get('s_jinchang') : null);
      // 旧档仍由原城主治理时，只保留原图人物方位，不凭空授地。
      if (!p.location && main?.shipOrigin && holdings.get(main.code) === main.shipOrigin.rawLord) {
        p.location = {...main.shipOrigin, historical:true};
        places.set(p.location.code, p.location);
      }
    }
    const place = p.location;
    if (!place) continue;
    if (!groups.has(place.code)) groups.set(place.code, {place, members:[]});
    groups.get(place.code).members.push(p);
  }
  for (const {place,members} of groups.values()) {
    const rank = p => p.self ? 0 : p.lands.includes(place) ? 1 : p.present ? 2 : 3;
    members.sort((a,b) => rank(a)-rank(b));
  }
  return {people:[...people.values()], groups, places};
}

export function interactionOptions(p, contact) {
  if (p.self) return [];
  const choices = [];
  const name = p.name;
  if (p.present) choices.push(['当面交谈', `我想当面和${name}谈谈。`]);
  if (contact) choices.push(['寄送书信', 'mail']);
  if (!p.row && !contact) {
    choices.push(['派遣使者', `我打算派使者前往${p.location.name}，向${name}递交名帖，请求会面。`],
      ['请求引荐', `我想打听谁与${name}相识，请人代为引荐。`]);
  } else if (!p.lands.length && !p.seat && !(p.present && p.retinue)) {
    const invite = p.present ? '我想邀请' : '我想托人传话，邀请';
    choices.push(['邀请入仕', `${invite}${name}入仕，先听听她的意愿和条件。`],
      ['邀请同行', `${invite}${name}与我一同启程，问她是否愿意。`]);
  }
  return choices;
}

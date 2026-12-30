// 领地是政治归属，人物位置优先取本档场景；两者不能互相覆盖。
const seats = [
  ['c_gilan', '吉兰', '奥丁', 'Odin', 901, 447],
  ['c_ardabil', '阿尔达比勒', '大淀', 'mistOyodo', 888, 429],
  ['c_baishan', '白山', '张赤城', 'Akagi', 1604, 443],
  ['c_brandenburg', '勃兰登堡', '毛奇', 'Moltke', 410, 186],
  ['c_kerch', '刻赤', '莫斯科', 'Moskva', 714, 309],
  ['c_algeciras', '阿尔赫西拉斯', '寒武纪', 'Cambria', 195, 461],
  ['c_nicopolis', '尼科波利斯', '基辅', 'Kiev', 530, 412],
  ['c_sanaa', '萨那', '絮库夫', 'Surcouf', 873, 824],
  ['c_chikugo', '筑后', '秋月', 'Akizuki', 1986, 517],
];
const secondary = new Set(['s_jerusalem', 's_fes', 's_changle', 's_yonggui']);
const ids = {标枪:'Javelin', 不惧:'Impavido', 金三藩:'SanFrancisco', 曹海圻:'HaiChi'};
const aliases = new Map([['赤城','张赤城'], ['海圻','曹海圻'], ['Z1 · 蕾贝尔','Z1']]);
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
    p.imgKey = city.portrait.key;
    if (city.siteId === 's_fuzhou') p.lands.push(places.get(city.siteId));
  }
  for (const site of catalog.sites) {
    places.set(site.code, site);
    if (!site.shipgirl) continue;
    const p = person(site.shipgirl);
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
  for (const [code,name,who,key,x,y] of seats) {
    const place = {code,name,xy:[x,y],historical:true};
    places.set(code,place);
    const p = person(who);
    p.id = 'wsg_'+key;
    p.lands.push(place);
    place.holder = p;
  }
  const tables = save?.tables;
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
  const holdings = new Map(tables?.strongholds.map(s => [s.据点编号, s.直属领主]));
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
      p.location = p.seat;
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
  } else if (!p.lands.length && !p.seat) {
    const invite = p.present ? '我想邀请' : '我想托人传话，邀请';
    choices.push(['邀请入仕', `${invite}${name}入仕，先听听她的意愿和条件。`],
      ['邀请同行', `${invite}${name}与我一同启程，问她是否愿意。`]);
  }
  return choices;
}

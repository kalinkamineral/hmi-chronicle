'use strict';
const strategy = require('./content/strategy-module.js');
const opening = require('./content/opening-module.js');
const world = require('./content/world.json');
const { TABLE_SPECS } = globalThis.HmiStatusBoot;
const specs = Object.entries(TABLE_SPECS).map(([key, { uid, name }]) => {
  const sheet = world.template[uid],
    ddl = sheet.sourceData.ddl;
  if (sheet.name !== name) throw Error(`数据包身份不符: ${name}`);
  return {
    key,
    uid,
    name,
    ddl,
    sql: /CREATE TABLE (\w+)/.exec(ddl)[1],
    columns: sheet.content[0],
    seed: sheet.content.slice(1),
  };
});
const byName = new Map(specs.map((s) => [s.name, s]));
const rowObject = (spec, values) => Object.fromEntries(spec.columns.map((h, i) => [h, values[i]]));
const bookmarksText = (opening.ASSETS && opening.ASSETS.bookmarks) || {};
const lordsCatalog = Object.fromEntries(
  Object.entries(opening.LORDS).map(([code, lord]) => [
    code,
    {
      ...lord,
      bio: bookmarksText['bookmark_hm' + (lord.key === 'Musashi' ? '' : '_') + lord.key + '_desc'] || '',
      projectDesc: bookmarksText['game_concept_story_content_' + lord.key + '_desc'] || '',
    },
  ])
);
const catalog = {
  name: world.name,
  bookCount: world.bookCount,
  creation: opening.creation,
  mapSize: opening.mapSize,
  sites: opening.getSiteList().map((site) => ({ ...site, majorRegion: opening.getMajorRegion(site) })),
  lords: lordsCatalog,
  origins: opening.ORIGINS,
  wealth: opening.WEALTH_TIERS,
  bookmarks: opening.BOOKMARKS,
  terrains: ['平原', '戈壁', '沙漠', '驿道', '丘陵', '山地', '林地', '城防', '河谷'],
  court: strategy.COURT,
  scales: strategy.SCALE_TIERS,
  stats: strategy.SIX_STATS,
  jobs: strategy.MERCENARY_BOUNTIES.map((job) => ({
    ...job,
    terrain: job.terrain === '城关' ? '城防' : job.terrain === '官道' ? '驿道' : job.terrain,
  })),
  facilities: strategy.FACILITY_CATALOG.map(def => {
    const extra = {baggage:'无地冒险者可选辎重调度，旅行速度 +20% / 40% / 60%。',
      hm_helicopte:'无地冒险者可选雨云号转运，旅行速度为 3 / 4 / 5 倍。'}[def.id];
    return extra ? {...def, effect:def.effect+'验收后，'+extra} : def;
  }),
  regiments: strategy.REGIMENT_CATALOG,
  pools: {
    ship: strategy.HOLY_BUILD_POOL.length,
    griffin: strategy.GRIFFIN_POOL.length,
    arknights: strategy.ARKNIGHTS_POOL.length,
  },
  tables: specs.map(({ key, name, columns }) => ({ key, name, columns })),
};
// 原图上只有史载坐标、没有行旅据点的领主。张赤城随张长春，不参加分城。
const seats = [
  ['c_gilan', '吉兰', '奥丁', 'wsg_Odin', 901, 447],
  ['c_ardabil', '阿尔达比勒', '大淀', 'wsg_mistOyodo', 888, 429],
  ['c_brandenburg', '勃兰登堡', '毛奇', 'wsg_Moltke', 410, 186],
  ['c_kerch', '刻赤', '莫斯科', 'wsg_Moskva', 714, 309],
  ['c_algeciras', '阿尔赫西拉斯', '寒武纪', 'wsg_Cambria', 195, 461],
  ['c_nicopolis', '尼科波利斯', '基辅', 'wsg_Kiev', 530, 412],
  ['c_sanaa', '萨那', '絮库夫', 'wsg_Surcouf', 873, 824],
  ['c_chikugo', '筑后', '秋月', 'wsg_Akizuki', 1986, 517],
];
// 保护 10 座核心帝都（与 map-layers.json isCapital 对齐），避免分城覆盖拜占庭皇帝巴西尔、阿巴斯哈里发穆塔兹等关键史实主君。
const PROTECTED_CAPITALS = new Set([
  's_alexandria',
  's_baghdad',
  's_changan',
  's_constantinople',
  's_jerusalem',
  's_jinchang',
  's_kyo',
  's_lhasa',
  's_roma',
  's_venezia',
]);
// 全图最近的一对先落位，撞城者顺延。只改直属领主，不改国家或可选剧本。
function assignSeats({sites, lords}) {
  const towns = sites.filter(
    s => ['城市','城镇'].includes(s.kind) && !s.shipgirl && !s.rawLord.includes('〔hm_') && !lords[s.code] && !PROTECTED_CAPITALS.has(s.code)
  );
  const pairs = seats.flatMap(([code,name,shipgirl,id,x,y]) => towns.map(site => ({
    site, shipgirl, id, code,name,x,y,
    distance: (site.xy[0]-x)**2 + (site.xy[1]-y)**2,
  })));
  const assigned = new Set();
  pairs.sort((a,b) => a.distance-b.distance || a.id.localeCompare(b.id,'en') || a.site.code.localeCompare(b.site.code,'en'));
  for (const {site,shipgirl,id,code,name,x,y} of pairs) {
    if (assigned.has(id) || site.shipgirl) continue;
    const shipOrigin = {code, name, xy:[x,y], rawLord:site.rawLord};
    Object.assign(site, {shipgirl, shipId:id, shipOrigin, rawLord:`${shipgirl}〔hm_${id}〕`});
    assigned.add(id);
  }
  if (assigned.size !== seats.length) throw Error('867 年舰娘分城失败：可分配城镇不足或原型重复');
}
assignSeats(catalog);
// 舆图增补点不参与开局。只有权属已核的德令哈在首次抵达后入正式据点表。
const locations = new Map(catalog.sites.map(s => [s.code,s]));
catalog.waypoints = require('./content/roads.json').cities.filter(c => !locations.has(c.siteId))
  .map(({siteId:code,city:name,xy,atlasGroup,realm,flagColor:color}) => ({
    code,name,xy,majorRegion:atlasGroup || realm,realm,color,kind:'聚落',
    ...(code === 's_derlenka' ? {kind:'游牧营地',rawLord:'吉支〔305890〕',pros:1,
      note:'巴音河出山绿洲，寨垣与木栅围护首领大帐。东循青海湖北岸可抵西宁。'} : {})
  }));
for (const s of catalog.waypoints) locations.set(s.code,s);
function locationRow(tables, code) {
  const row = tables.strongholds.find(s => s.据点编号 === code);
  if (row) return row;
  const s = locations.get(code);
  return {据点名称:s.name,据点编号:code,据点类型:s.kind,直属领主:s.rawLord || '未核',繁荣度:s.pros ?? 0,
    地产改建:'未核',实行政体:'未核',文化:'未核',宗教:'未核',特殊建筑:'未核'};
}
function need(valid, message) {
  if (!valid) throw Object.assign(Error(message), { status: 422 });
}
function text(s, label, max = 160) {
  need(typeof s === 'string' && s.trim() && s.length <= max, `${label}须为 1–${max} 字`);
  return s.trim();
}
function put(tables, name, index, fields) {
  const spec = byName.get(name),
    rows = tables[spec.key];
  for (const k of Object.keys(fields))
    need(k !== 'row_id' && spec.columns.includes(k), `${name}未知字段 ${k}`);
  if (index === 0) {
    const id = (rows.at(-1)?.row_id || 0) + 1;
    rows.push(rowObject(spec, [id, ...spec.columns.slice(1).map((h) => fields[h] ?? null)]));
    return rows.length;
  }
  need(rows[index - 1], `${name}没有第 ${index} 行`);
  Object.assign(rows[index - 1], fields);
  return true;
}
function addChangchunRetinue(tables, st, role) {
  if (st.siteCode !== 's_jinchang' || (role !== 'lord' && role !== 'admiral')) return;
  const heroName = tables.protagonist[0]?.姓名 || '张长春';
  const locTitle = tables.global[0]?.当前位置 || '瓜州行营';
  const isLord = role === 'lord';
  const existingChars = new Set((tables.characters || []).map((c) => c.姓名));
  const existingStats = new Set((tables.stats || []).map((s) => s.角色姓名));
  const existingSkills = new Set((tables.skills || []).map((s) => s.角色姓名 + '::' + s.技能));
  const existingNets = new Set((tables.network || []).map((n) => n.名称));
  const members = [
    {
      char: {
        姓名: '张赤城',
        角色类型: '重要角色',
        性别: '女',
        年龄: '',
        一句话介绍: '张议潮嫡女、张长春堂姐，领凉州刺史兼河西防御使虚衔，在瓜州加入张长春麾下，随队筹划河西防务。',
        外貌特征: '乌黑长直发垂过腰际，齐刘海平贴眉上，头顶一对尖耳，赤褐双瞳，神情沉静。',
        穿着打扮: '黑红交领上衣配深灰宽袖，黑色拼接暗红长裙，白足袋红绊木屐，随身携长弓。',
        所在地点: locTitle,
        在场状态: '在场',
        人际关系: isLord
          ? '张长春:堂妹; 张淮深:堂兄; 张议潮:父亲'
          : '张长春:堂妹; ' + heroName + ':瓜州协理提督; 张议潮:父亲',
        当下想法: '长安只给虚衔不拨兵粮，先在瓜州同长春核清驿路风声与家书，再图凉州。',
        过往经历:
          '张议潮嫡女。曾随父入长安为质，凭机敏周旋神策诸军脱困；867年元日领凉州刺史兼河西防御使虚衔，自白山赴瓜州加入张长春的队伍。【原型：wsg_Akagi】',
        已知秘密: '',
        未知秘密: '',
        交互选项: '',
      },
      stat: isLord
        ? { 角色姓名: '张赤城', 好感度: 55, 信任度: 60, 了解程度: 55, 芥蒂程度: 5, 体力: 100, 金钱: 0, 压力: 10 }
        : { 角色姓名: '张赤城', 好感度: 30, 信任度: 35, 了解程度: 15, 芥蒂程度: 0, 体力: 100, 金钱: 0, 压力: 10 },
      skills: [
        ['外交', 15],
        ['军事', 14],
        ['管理', 12],
        ['谋略', 16],
        ['学识', 13],
        ['勇武', 12],
        ['长安周旋', 16],
        ['弓骑筹划', 15],
      ],
      network: {
        名称: '河西张氏 · 瓜州议事',
        立场: '亲近',
        存在状态: '存续',
        关联角色: isLord ? '张长春; 张赤城' : heroName + '; 张长春; 张赤城',
        关系说明: '张赤城为张议潮嫡女、张长春堂姐，仅有唐廷所授凉州刺史虚衔，现随张长春共理河西军务。',
      },
    },
    {
      char: {
        姓名: '曹海圻',
        角色类型: '重要角色',
        性别: '女',
        年龄: '',
        一句话介绍: '敦煌曹氏家主曹议金的妹妹，海天级二号舰，聪慧敏锐、尤长于理财，随侍于瓜州军府学习军政。',
        外貌特征: '深褐色长发挽成双髻，两束余发垂过膝头，朱红眼瞳，听人说话时略偏着头。',
        穿着打扮: '双髻系红缎，绛红立领长衣滚金边，金色盘扣斜排在左肋，腰后系白色大结，白长袜配红鞋。',
        所在地点: locTitle,
        在场状态: '在场',
        人际关系: isLord
          ? '张长春:老师; 曹议金:兄长; 海天:姊舰'
          : '张长春:老师; ' + heroName + ':瓜州协理提督; 曹议金:兄长',
        当下想法: '这个月的军饷什么时候发？先把粮册核一遍，再去问管饷的人。',
        过往经历:
          '敦煌曹氏家主曹议金的妹妹，海天级二号舰。867年岁首由曹氏送入瓜州军府，名为侍女，实为曹家的人质。张长春亲授军政。【原型：wsg_HaiChi】',
        已知秘密: '',
        未知秘密: '',
        交互选项: '',
      },
      stat: isLord
        ? { 角色姓名: '曹海圻', 好感度: 45, 信任度: 50, 了解程度: 35, 芥蒂程度: 5, 体力: 100, 金钱: 0, 压力: 5 }
        : { 角色姓名: '曹海圻', 好感度: 25, 信任度: 30, 了解程度: 10, 芥蒂程度: 0, 体力: 100, 金钱: 0, 压力: 5 },
      skills: [
        ['外交', 9],
        ['军事', 8],
        ['管理', 14],
        ['谋略', 10],
        ['学识', 12],
        ['勇武', 6],
        ['账目筹算', 14],
        ['军饷核验', 12],
      ],
      network: {
        名称: '敦煌曹氏 · 瓜州授业',
        立场: '亲近',
        存在状态: '存续',
        关联角色: isLord ? '张长春; 曹海圻' : heroName + '; 张长春; 曹海圻',
        关系说明: '敦煌曹议金将妹妹曹海圻送至瓜州府中示好，张长春赏其聪慧与理财之才，留于身边亲授军政。',
      },
    },
  ];
  for (const m of members) {
    if (!existingChars.has(m.char.姓名)) {
      put(tables, '重要角色表', 0, m.char);
      existingChars.add(m.char.姓名);
    }
    if (!existingStats.has(m.stat.角色姓名)) {
      put(tables, '角色数值表', 0, m.stat);
      existingStats.add(m.stat.角色姓名);
    }
    for (const [sk, val] of m.skills) {
      const key = m.char.姓名 + '::' + sk;
      if (!existingSkills.has(key)) {
        put(tables, '才艺技能表', 0, { 角色姓名: m.char.姓名, 技能: sk, 数值: val });
        existingSkills.add(key);
      }
    }
    if (!existingNets.has(m.network.名称)) {
      put(tables, '关系网络表', 0, m.network);
      existingNets.add(m.network.名称);
    }
  }
}
function start({
  role = 'lord',
  siteCode = 's_jinchang',
  heroName,
  gender,
  appearance,
  age,
  stats,
  wealthId,
  originId,
  hexiPilot = false,
} = {}) {
  need(typeof hexiPilot === 'boolean', '河西试点须为布尔值');
  const site = catalog.sites.find((s) => s.code === siteCode);
  need(site && ['lord', 'admiral', 'adventurer'].includes(role), '起点或身份无效');
  need(role === 'adventurer' || Object.hasOwn(catalog.lords, siteCode), '该地没有可选领主');
  const st = opening.createDefaultState();
  opening.selectSiteOrLord(st, siteCode, role);
  if (role === 'adventurer') {
    const origin = catalog.origins.find((o) => o.id === (originId ?? st.originId));
    st.wealthId = wealthId ?? st.wealthId;
    need(origin && catalog.wealth.some((w) => w.id === st.wealthId), '出身或家资无效');
    need(!hexiPilot || siteCode === 's_jinchang', '河西试点仅限瓜州');
    Object.assign(st, {
      originId: origin.id,
      identity: origin.identity,
      appearance: origin.appearance,
      purpose: origin.purpose,
      campName: site.name + origin.campSuffix,
      stats: { ...origin.stats },
      hexiPilot,
    });
  }
  if (role !== 'lord') {
    if (gender !== undefined) {
      need(['男', '女'].includes(gender), '性别无效');
      if (role === 'admiral') opening.setAdmiralGender(st, gender);
      else st.gender = gender;
    }
    if (heroName !== undefined) st.heroName = text(heroName, '姓名', 16);
    if (appearance !== undefined) st.appearance = text(appearance, '外貌', 60);
    if (age !== undefined) {
      need(Number.isInteger(age), '年龄必须是整数');
      st.age = age;
    }
  }
  if (stats !== undefined) {
    need(stats && opening.SIX_STATS.every((k) => Number.isInteger(stats[k])), '需要完整六维');
    st.stats = Object.fromEntries(opening.SIX_STATS.map((k) => [k, stats[k]]));
  }
  const err = opening.validateConfig(st);
  need(!err, err);
  const tables = Object.fromEntries(specs.map((s) => [s.key, s.seed.map((r) => rowObject(s, r))]));
  for (const change of opening.buildSetupChanges({ byKey: tables, tableCount: 20 }, st))
    put(tables, ...change);
  addChangchunRetinue(tables, st, role);
  return { tables, meta: { opening: opening.buildOpeningDraft(st), siteCode, role } };
}
module.exports = { locations, locationRow, world, specs, catalog, rowObject, need, text, start, put, strategy };
catalog.buildings = require('./buildings.cjs').presetSummary();
catalog.deepseaUnits = require('./deepsea.cjs').DEEPSEA_UNITS;

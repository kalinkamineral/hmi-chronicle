(function (global) {
  'use strict';

  /*
   * 867 启程罗盘（纯内嵌交互地图工作台）：
   * - 零弹窗、零 Shadow DOM 依赖、持久化外壳（地图与底部动作栏只创建一次）
   * - 12 位舰娘领主或其召唤的提督，103 处普通据点平滑切换无地冒险者
   * - 兼容首楼独立运行（内置 20 表规格与月税/六维兜底）与状态栏内嵌抽屉运行
   * - 开始游戏先写档并回读，再发送身份设定；严格遵守 20 表 SQLite DDL 约束
   */

  var ASSETS = require('./assets.json');
  var TEXT = (ASSETS && ASSETS.bookmarks) || {};
  var EMBEDDED_TABLE_TEMPLATE = require('./world.json').template;

  var SIX_STATS = ['外交', '军事', '管理', '谋略', '学识', '勇武'];
  var STAT_BASE = 10;
  var STAT_MIN = 6;
  var STAT_MAX = 20;
  var FREE_POINTS = 12;
  var TOTAL_POINTS = STAT_BASE * 6 + FREE_POINTS;
  var MAP_W = 2210;
  var MAP_H = 1020;

  var ESC_MAP = {
    '&': String.fromCharCode(38, 97, 109, 112, 59),
    '<': String.fromCharCode(38, 108, 116, 59),
    '>': String.fromCharCode(38, 103, 116, 59),
    '"': String.fromCharCode(38, 113, 117, 111, 116, 59),
    "'": String.fromCharCode(38, 35, 51, 57, 59)
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (ch) { return ESC_MAP[ch] || ch; });
  }
  function cleanStr(v) {
    return v === null || v === undefined ? '' : String(v).trim();
  }
  function toInt(v, fb) {
    if (typeof v === 'number' && isFinite(v)) return Math.round(v);
    var m = String(v == null ? '' : v).match(/-?\d+/);
    return m ? parseInt(m[0], 10) : (fb === undefined ? 0 : fb);
  }
  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function findHostGlobal(name) {
    try { if (global && global[name]) return global[name]; } catch (e) {}
    var cur = null;
    try { cur = typeof window !== 'undefined' ? window : null; } catch (e) { cur = null; }
    for (var i = 0; i < 4 && cur; i += 1) {
      try { if (cur[name]) return cur[name]; } catch (e) {}
      var next = null;
      try { next = cur.parent; } catch (e) { next = null; }
      if (!next || next === cur) break;
      cur = next;
    }
    try { if (typeof top !== 'undefined' && top && top[name]) return top[name]; } catch (e) {}
    return null;
  }

  /* ===== 独立首楼同构兜底：20 表规范化 + CK3 六维与 12 领主军政目录 ===== */
  var FALLBACK_TABLE_SPECS = {
    global:       { uid: 'sheet_quan_ju_zhuang_tai_biao', name: '全局状态表' },
    scene:        { uid: 'sheet_chang_jing_di_dian_biao', name: '场景地点表' },
    protagonist:  { uid: 'sheet_zhu_jue_xin_xi_biao',     name: '主角信息表' },
    characters:   { uid: 'sheet_zhong_yao_jue_se_biao',   name: '重要角色表' },
    diary:        { uid: 'sheet_lian_ai_ri_ji_biao',      name: '恋爱日记表' },
    memo:         { uid: 'sheet_bei_wang_lu',             name: '备忘录' },
    summary:      { uid: 'sheet_ji_yao_biao',             name: '纪要表' },
    network:      { uid: 'sheet_guan_xi_wang_luo_biao',   name: '关系网络表' },
    items:        { uid: 'sheet_wu_pin_biao',             name: '物品表' },
    stats:        { uid: 'sheet_jue_se_shu_zhi_biao',     name: '角色数值表' },
    skills:       { uid: 'sheet_cai_yi_ji_neng_biao',     name: '才艺技能表' },
    checks:       { uid: 'sheet_jian_ding_jian_yi_biao',  name: '检定建议表' },
    switches:     { uid: 'sheet_yi_jian_kai_guan_biao',   name: '一键开关表' },
    strongholds:  { uid: 'sheet_ju_dian_biao',            name: '据点表' },
    camp:         { uid: 'sheet_ying_di_biao',            name: '营地表' },
    contracts:    { uid: 'sheet_wei_tuo_biao',            name: '委托表' },
    facilities:   { uid: 'sheet_ying_di_she_shi_biao',    name: '营地设施表' },
    quests:       { uid: 'sheet_ren_wu_ren_wu_biao',      name: '人物任务表' },
    domains:      { uid: 'sheet_ling_di_shui_zhang_biao', name: '领地税账表' },
    regiments:    { uid: 'sheet_chang_bei_jun_ji_biao',   name: '常备军籍表' }
  };

  function fallbackNormalizeSheetRows(payload) {
    if (!payload) return [];
    var raw = null;
    if (Array.isArray(payload)) raw = payload;
    else if (Array.isArray(payload.content)) raw = payload.content;
    else if (Array.isArray(payload.rows)) raw = payload.rows;
    else if (Array.isArray(payload.data)) raw = payload.data;
    if (!raw || !raw.length) return [];
    if (typeof raw[0] === 'object' && !Array.isArray(raw[0])) return raw.filter(Boolean);
    if (!Array.isArray(raw[0])) return [];
    var headers = raw[0].map(function (h) { return cleanStr(h); });
    var out = [];
    for (var i = 1; i < raw.length; i += 1) {
      var row = raw[i];
      if (!Array.isArray(row)) continue;
      var hasValue = false;
      var obj = {};
      for (var c = 0; c < headers.length; c += 1) {
        var key = headers[c] || ('col_' + c);
        var val = c < row.length ? row[c] : '';
        obj[key] = val;
        if (c > 0 && cleanStr(val) !== '') hasValue = true;
      }
      if (hasValue || (headers.length <= 2 && cleanStr(row[0]) !== '')) out.push(obj);
    }
    return out;
  }

  function fallbackNormalizeSnapshot(rawInput) {
    var src = rawInput;
    if (typeof src === 'string') {
      try { src = JSON.parse(src); } catch (e) { src = null; }
    }
    if (!src || typeof src !== 'object') return { byKey: {}, counts: {}, tableCount: 0 };
    if (src.seedTables && typeof src.seedTables === 'object') src = src.seedTables;
    else if (src.tables && typeof src.tables === 'object') src = src.tables;
    var registry = {};
    var priorities = {};
    function register(key, rows, prio) {
      var k = cleanStr(key);
      if (!k || k === 'mate') return;
      var score = prio + (rows.length > 0 ? 100 : 0);
      if (!Object.prototype.hasOwnProperty.call(priorities, k) || score >= priorities[k]) {
        priorities[k] = score;
        registry[k] = rows;
      }
    }
    var keys = Object.keys(src);
    var tableCount = 0;
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      if (k === 'mate' || k === 'sheet_da_zong_jie') continue;
      var v = src[k];
      if (!v || typeof v !== 'object') continue;
      tableCount += 1;
      var rows = fallbackNormalizeSheetRows(v);
      register(k, rows, k.indexOf('sheet_') === 0 ? 40 : 10);
      if (!Array.isArray(v)) {
        if (v.uid) register(v.uid, rows, 30);
        if (v.name) register(v.name, rows, 20);
      }
    }
    var byKey = {};
    var counts = {};
    var matchedTables = 0;
    var specKeys = Object.keys(FALLBACK_TABLE_SPECS);
    for (var s = 0; s < specKeys.length; s += 1) {
      var sk = specKeys[s];
      var spec = FALLBACK_TABLE_SPECS[sk];
      var rowsByUid = registry[spec.uid];
      var rowsByName = registry[spec.name];
      if (rowsByUid !== undefined || rowsByName !== undefined) matchedTables += 1;
      var picked = (rowsByUid && rowsByUid.length ? rowsByUid : (rowsByName || rowsByUid || []));
      byKey[sk] = picked;
      counts[sk] = picked.length;
    }
    return { byKey: byKey, counts: counts, tableCount: tableCount, matchedTables: matchedTables, pendingInit: matchedTables < 20, hasSummary: !!src.sheet_da_zong_jie?.content?.[1] };
  }

  var FALLBACK_BOOT = {
    TABLE_SPECS: FALLBACK_TABLE_SPECS,
    normalizeSnapshot: fallbackNormalizeSnapshot
  };

  var FALLBACK_SIX_STAT_ICONS = {
    '外交': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8"/><path d="M8 11h6"/></svg>',
    '军事': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/><path d="M16 16l4 4"/><path d="M8 16l-4 4"/></svg>',
    '管理': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><path d="M5 7h14"/><path d="M5 7l-2.5 6h5L5 7z"/><path d="M19 7l-2.5 6h5L19 7z"/><line x1="8" y1="21" x2="16" y2="21"/></svg>',
    '谋略': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    '学识': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h7a4 4 0 0 1 3 1.4A4 4 0 0 1 15 4h7v15h-7a3 3 0 0 0-3 2.5A3 3 0 0 0 9 19H2V4z"/><line x1="12" y1="5.4" x2="12" y2="21.5"/></svg>',
    '勇武': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/><path d="M12 7v8"/><path d="M8.5 11h7"/></svg>'
  };

  var FALLBACK_REGIMENT_CATALOG = [
    { key: 'light_footmen', name: '轻步兵', unitClass: '散兵', profile: '攻10/韧16·克重步', note: '装备轻甲与标枪短盾的通用散兵，善于依托地形周旋袭扰，牵制行动迟缓的重装步兵。' },
    { key: 'bowmen', name: '弓箭手', unitClass: '弓手', profile: '攻25/韧10·克散兵', note: '各地常备的远程弓手，齐射箭雨足以压制缺乏重甲掩护的散兵阵线。' },
    { key: 'pikemen_unit', name: '长枪兵', unitClass: '长矛', profile: '攻22/韧24·克轻骑/重骑', note: '结阵持长枪拒马的稳固步卒，枪林密布之际足以阻遏轻重骑兵的正面冲锋。' },
    { key: 'light_horsemen', name: '轻骑兵', unitClass: '轻骑兵', profile: '攻22/韧15·克弓手/火器', note: '机动迅捷的轻装哨骑，擅长穿插侧翼、追击溃兵并冲散远程弓手与火器阵线。' },
    { key: 'armored_footmen', name: '披甲步兵', unitClass: '重步兵', profile: '攻32/韧22·克长矛', note: '身披札甲或锁甲的精锐近战步兵，凭厚重盾阵与白刃搏杀足以碾碎长枪方阵。' },
    { key: 'hm_mercenary_infantry', name: '意大利盾弩手', unitClass: '弓手', profile: '攻60/韧40·克诸骑/火器', note: '背负巨型帕维斯盾、操持重弩的精锐雇佣弩手，既能凭盾阵抵御远程火力，也能阻击骑兵突袭。' },
    { key: 'hm_tieyaozi', name: '铁鹞子', unitClass: '重骑兵', profile: '攻110/韧40·克重步', note: '铁鹞子，又作铁鹞军。是长春以平夏部骑兵为基干组建的重装骑兵部队。总数三千，分十队，皆由河西党项羌贵族豪酋子弟和亲信组成，骑良马，着重甲，刺斫不入，用钩索绞联于马上，虽死不坠于地。可以驰骋在平原旷野。作战时，多使之奔袭冲击。' },
    { key: 'hm_han_horse_archers', name: '选锋精锐', unitClass: '骑射手', profile: '攻100/韧60·克散兵/骑射', note: '这些重装骑射手有着比其游牧同胞更精良的武备，装备有包括骑兵弩在内的重型投送武器，用以驱逐向军队发起袭击的游牧部队' },
    { key: 'shatuo_conrois', name: '鸦儿军', unitClass: '重骑兵', profile: '攻110/韧30·克重步', note: '这些由沙陀武士们组成的精锐骑兵是晚唐五代最可怕的力量之一，被称作太保的军官统御他们将敌人送去地狱' },
    { key: 'fursan_al_aqsa', name: '阿克萨骑士', unitClass: '散兵', profile: '攻50/韧12·克诸骑/装甲', note: 'Fursan al-Aqsa，即阿克萨清真寺的骑士，是受到索米尼亚信仰重大影响的伊斯兰教薇尔德派所属的武装力量，虽然被称为骑士，但其实更接近于刺客团体，由于受到索米尼亚信仰的影响，薇尔德派乐于招募那些年轻美丽的女性加入自己的教团并训练她们为武士和刺客，她们被送往巴格达或者伊斯法罕，刺杀阿巴斯朝廷的突厥军官和激进派。' },
    { key: 'hm_kheshig', name: '苏赫巴托尔的神侍', unitClass: '骑射手', profile: '攻85/韧50·克轻骑/战象', note: '作为长生天的一个侧面，伟大的苏赫巴托尔赐予侍奉她的姑娘们999之力，在伟大的苏赫巴托尔面前，即便是蚊子也无法飞跃她们的箭矢。' },
    { key: 'japan_jinjun', name: '北面武士', unitClass: '重步兵', profile: '攻30/韧50·克重步/诸骑', note: '为天皇效忠的武士虽然稀少，但并非不存在。' }
  ];

  function fallbackComputeSixStatEffects(sixStats) {
    var st = sixStats || {};
    var diplomacy = clamp(toInt(st['外交'], 10), 0, 30);
    var martial = clamp(toInt(st['军事'], 10), 0, 30);
    var stewardship = clamp(toInt(st['管理'], 10), 0, 30);
    var intrigue = clamp(toInt(st['谋略'], 10), 0, 30);
    var learning = clamp(toInt(st['学识'], 10), 0, 30);
    var prowess = clamp(toInt(st['勇武'], 10), 0, 30);
    var taxModPct = clamp((stewardship - 10) * 2, -10, 30);
    var domainDiscountPct = clamp(Math.max(0, stewardship - 10) * 2, 0, 20);
    var armyModPct = clamp((martial - 10) * 2, -10, 30);
    var facilityDiscountPct = clamp(Math.max(0, learning - 10) * 2, 0, 20);
    var holyBuildCost = Math.max(85, 100 - Math.max(0, learning - 10) * 2);
    var holyBuildBondBonus = clamp(Math.max(0, diplomacy - 10) * 2, 0, 20);
    var prowessBonusAtk = clamp(Math.max(0, prowess - 10) * 4, 0, 80);
    var intrigueTier = intrigue >= 24 ? '执棋无声' : (intrigue >= 18 ? '深算' : (intrigue >= 14 ? '洞微' : (intrigue >= 10 ? '警觉' : '寻常')));
    return {
      stats: { '外交': diplomacy, '军事': martial, '管理': stewardship, '谋略': intrigue, '学识': learning, '勇武': prowess },
      taxModPct: taxModPct,
      taxMult: Number((1 + taxModPct / 100).toFixed(2)),
      domainDiscountPct: domainDiscountPct,
      armyModPct: armyModPct,
      armyMult: Number((1 + armyModPct / 100).toFixed(2)),
      facilityDiscountPct: facilityDiscountPct,
      holyBuildCost: holyBuildCost,
      holyBuildSave: 100 - holyBuildCost,
      holyBuildBondBonus: holyBuildBondBonus,
      holyBuildInitFavor: 20 + holyBuildBondBonus,
      holyBuildInitTrust: 25 + holyBuildBondBonus,
      prowessBonusAtk: prowessBonusAtk,
      intrigueTier: intrigueTier
    };
  }

  function fallbackFormatSixStatEffect(statName, val) {
    var sample = { '外交': 10, '军事': 10, '管理': 10, '谋略': 10, '学识': 10, '勇武': 10 };
    sample[statName] = clamp(toInt(val, 10), 0, 30);
    var fx = fallbackComputeSixStatEffects(sample);
    if (statName === '外交') return fx.holyBuildBondBonus > 0 ? ('初见好感/信任 +' + fx.holyBuildBondBonus) : '交涉基准';
    if (statName === '军事') return fx.armyModPct !== 0 ? ('战力 ' + (fx.armyModPct > 0 ? '+' : '') + fx.armyModPct + '%') : '战力基准';
    if (statName === '管理') {
      var parts = [];
      if (fx.taxModPct !== 0) parts.push('月税 ' + (fx.taxModPct > 0 ? '+' : '') + fx.taxModPct + '%');
      if (fx.domainDiscountPct > 0) parts.push('扩建 -' + fx.domainDiscountPct + '%');
      return parts.length ? parts.join(' · ') : '税账基准';
    }
    if (statName === '谋略') return '情报 · ' + fx.intrigueTier;
    if (statName === '学识') {
      var lParts = [];
      if (fx.facilityDiscountPct > 0) lParts.push('营造 -' + fx.facilityDiscountPct + '%');
      if (fx.holyBuildSave > 0) lParts.push('抽卡 -' + fx.holyBuildSave + '金');
      return lParts.length ? lParts.join(' · ') : '营造基准';
    }
    if (statName === '勇武') return fx.prowessBonusAtk > 0 ? ('陷阵 +' + fx.prowessBonusAtk) : '陷阵基准';
    return '';
  }

  function fallbackRenderStatChip(statName, val, deltaText, tooltip) {
    var ico = FALLBACK_SIX_STAT_ICONS[statName] || '';
    var tip = tooltip || (statName + ' ' + val + (deltaText ? (' · ' + deltaText) : ''));
    return '<span class="stat-chip" data-stat="' + esc(statName) + '" title="' + esc(tip) + '">' +
      ico +
      '<span class="stat-chip-name">' + esc(statName) + '</span>' +
      '<b class="stat-chip-val">' + esc(val) + '</b>' +
      (deltaText ? ('<em class="stat-chip-delta">' + esc(deltaText) + '</em>') : '') +
      '</span>';
  }

  function fallbackComputeMonthlyTax(domainRow, overrideBonus, stewardship) {
    var scale = clamp(toInt(domainRow && domainRow['领地规模'], 1), 1, 5);
    var prosperity = Math.max(0, toInt(domainRow && domainRow['繁荣度'], 0));
    var rawBonus = domainRow && (domainRow['建筑日税加成'] !== undefined ? domainRow['建筑日税加成'] : domainRow['建筑税加成']);
    var bonus = Math.max(0, overrideBonus !== undefined ? toInt(overrideBonus, 0) : toInt(rawBonus, 0));
    var opinion = clamp(toInt(domainRow && domainRow['民众好感'] !== undefined && cleanStr(domainRow['民众好感']) !== '' ? domainRow['民众好感'] : 20, 20), -100, 100);
    var control = clamp(toInt(domainRow && domainRow['控制力'] !== undefined && cleanStr(domainRow['控制力']) !== '' ? domainRow['控制力'] : 80, 80), 0, 100);
    var subtotal = scale * prosperity * 2 + bonus;
    var stewVal = stewardship === undefined ? 10 : clamp(toInt(stewardship, 10), 0, 30);
    var fx = fallbackComputeSixStatEffects({ '管理': stewVal });
    var total = subtotal <= 0 ? 0 : Math.round(subtotal * (100 + fx.taxModPct) * (100 + control) * (500 + opinion) / 10000000);
    return { scale: scale, prosperity: prosperity, bonus: bonus, subtotal: subtotal, taxModPct: fx.taxModPct, opinion: opinion, control: control, total: total };
  }

  var FALLBACK_STRATEGY = {
    SIX_STAT_ICONS: FALLBACK_SIX_STAT_ICONS,
    REGIMENT_CATALOG: FALLBACK_REGIMENT_CATALOG,
    computeSixStatEffects: fallbackComputeSixStatEffects,
    formatSixStatEffect: fallbackFormatSixStatEffect,
    renderStatChip: fallbackRenderStatChip,
    computeMonthlyTax: fallbackComputeMonthlyTax
  };

  function getBoot() {
    var b = findHostGlobal('HmiStatusBoot');
    if (b && typeof b.normalizeSnapshot === 'function') return b;
    if (!global.HmiStatusBoot) global.HmiStatusBoot = FALLBACK_BOOT;
    return global.HmiStatusBoot;
  }

  function getEngine() {
    var s = findHostGlobal('HmiStrategyEngine');
    if (s && typeof s.computeMonthlyTax === 'function' && Array.isArray(s.REGIMENT_CATALOG)) return s;
    if (!global.HmiStrategyEngine) global.HmiStrategyEngine = FALLBACK_STRATEGY;
    return global.HmiStrategyEngine;
  }

  if (!global.HmiStatusBoot) global.HmiStatusBoot = findHostGlobal('HmiStatusBoot') || FALLBACK_BOOT;
  if (!global.HmiStrategyEngine) global.HmiStrategyEngine = findHostGlobal('HmiStrategyEngine') || FALLBACK_STRATEGY;

  function getEmbeddedTableTemplate() {
    if (EMBEDDED_TABLE_TEMPLATE && typeof EMBEDDED_TABLE_TEMPLATE === 'object') return EMBEDDED_TABLE_TEMPLATE;
    try {
      if (typeof global.__HMI_DECODE_TEMPLATE__ === 'function') {
        var decoded = global.__HMI_DECODE_TEMPLATE__();
        if (decoded && typeof decoded === 'object') {
          EMBEDDED_TABLE_TEMPLATE = decoded;
          return decoded;
        }
      }
    } catch (e) {}
    if (global.__HMI_OPENING_TEMPLATE__ && typeof global.__HMI_OPENING_TEMPLATE__ === 'object') {
      return global.__HMI_OPENING_TEMPLATE__;
    }
    try {
      if (typeof require === 'function') {
        var fsMod = require('node:fs');
        var pathMod = require('node:path');
        var tplPath = pathMod.resolve(__dirname, '../tables/_build/table-template.json');
        if (fsMod.existsSync(tplPath)) return JSON.parse(fsMod.readFileSync(tplPath, 'utf8'));
      }
    } catch (e) {}
    return null;
  }

  var COMPASS_ICO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
  var MAP_PIN_ICO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';
  var SPARK_ICO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.2 6.2L20.5 12l-6.3 2.8L12 21l-2.2-6.2L3.5 12l6.3-2.8L12 3z"/></svg>';
  var DICE_ICO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1"/><circle cx="15.5" cy="8.5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="8.5" cy="15.5" r="1"/><circle cx="15.5" cy="15.5" r="1"/></svg>';
  var ANCHOR_ICO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2.5"/><line x1="12" y1="7.5" x2="12" y2="21"/><line x1="8" y1="11" x2="16" y2="11"/><path d="M5 13a7 7 0 0 0 14 0"/></svg>';
  var WARN_ICO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';

  var BOOKMARKS = [
    ['china', 'bm_867_hm_china', ['s_jinchang', 's_lingwu', 's_nanhai', 's_kyo', 's_changan', 's_huating']],
    ['west', 'bm_867_hm', ['s_exeter', 's_bari', 's_antiocheia', 's_constantinople', 's_roma', 's_paris', 's_london']],
    ['middle', 'bm_867_hmpersia', ['s_ghazza', 's_isfahan', 's_kyzyl-su', 's_jerusalem', 's_alexandria', 's_baghdad']],
    ['south', 'bm_867_hm_raja', ['s_dagon', 's_anuradhapura']]
  ].map(function (entry) {
    return { id: entry[0], label: TEXT[entry[1]] || entry[0], epigraph: TEXT[entry[1] + '_desc'] || '', codes: entry[2] };
  });
  BOOKMARKS.push({ id: 'all', label: '全部 ' + ((ASSETS && ASSETS.sites && ASSETS.sites.length) || 115) + ' 据点', epigraph: '', codes: [] });

  var LORDS = {
    s_jinchang: {
      key: 'changchun', name: '张长春', title: '归义军 · 瓜州守将', gold: 150,
      appearance: '窄袖戎服，腰佩百辟刀，怀里揣着一本军务手册。', stats: [10, 16, 14, 8, 11, 13], skills: ['河西骑射', '军械校准'],
      lands: { s_jinchang: 3, s_changle: 2, s_yonggui: 1 }, army: { 铁鹞子: 2, 选锋精锐: 1 },
      item: ['百辟刀', '叔父张议潮所赠，刀脊铭「唯刀百辟，唯心不易」。'],
      purpose: '守住瓜沙驿路'
    },
    s_lingwu: {
      key: 'anshan', name: '朱邪鞍山', title: '朔方军牙将', gold: 130,
      appearance: '束袖骑装，鞍边悬着水囊，袖中藏着折好的诗笺。', stats: [13, 15, 12, 10, 14, 8], skills: ['沙陀骑战', '汉学策论'],
      lands: { s_lingwu: 3 }, army: { 鸦儿军: 2, 轻骑兵: 1 },
      purpose: '整军守朔方'
    },
    s_nanhai: {
      key: 'royal_li01', name: '李青霞', title: '清河公主 · 岭南总管', gold: 180,
      appearance: '绯色窄袖袍，革带系着金饰，手边常放一卷簿册。', stats: [14, 10, 16, 13, 12, 7], skills: ['港务筹算', '军需转运'],
      lands: { s_nanhai: 4 }, army: { 长枪兵: 2, 弓箭手: 1 },
      purpose: '经略岭南'
    },
    s_kyo: {
      key: 'Musashi', name: '武藏', title: '日本 · 樱瞳天皇', gold: 160,
      appearance: '长发以素带束起，重衣外垂着朱色组绳。', stats: [15, 9, 10, 14, 16, 8], skills: ['宫廷仪礼', '神事'],
      lands: {}, army: { 北面武士: 1 },
      purpose: '亲理朝政'
    },
    s_exeter: {
      key: 'lexington', name: '列克星敦', title: '德赫巴思 · 德文领主', gold: 150,
      appearance: '长发垂肩，海蓝披风以银扣别在肩头。', stats: [16, 13, 13, 10, 12, 8], skills: ['舰队调度', '战团交涉'],
      lands: { s_exeter: 3 }, army: { 披甲步兵: 2, 弓箭手: 1 },
      purpose: '进军威尔士'
    },
    s_bari: {
      key: 'Z1', name: 'Z1', title: '蕾贝尔 · 阿普利亚女将军', gold: 120,
      appearance: '浅色军服，袖口束紧，皮带上挂着一串港库钥匙。', stats: [12, 16, 13, 9, 10, 12], skills: ['渡海作战', '船籍核验'],
      lands: { s_bari: 2 }, army: { 披甲步兵: 2, 意大利盾弩手: 1 },
      purpose: '北进拉文纳'
    },
    s_antiocheia: {
      key: 'renown', name: '声望', title: '奇里乞亚 · 安条克大公', gold: 65,
      appearance: '深色长裙外罩轻甲，手套与衣领一尘不染。', stats: [12, 16, 15, 9, 9, 11], skills: ['边防整备', '军饷稽核'],
      lands: { s_antiocheia: 3 }, army: { 长枪兵: 2, 披甲步兵: 1 },
      purpose: '固守安条克'
    },
    s_ghazza: {
      key: 'Randolph', name: '伦道夫', title: '巴勒斯坦 · 抵抗之弧', gold: 100,
      appearance: '短披风下缠着护肩，腰间佩着圣火令。', stats: [10, 16, 9, 12, 8, 17], skills: ['地道夜战', '圣火令武艺'],
      lands: { s_ghazza: 2, s_jerusalem: 3 }, army: { 阿克萨骑士: 2, 轻步兵: 1 },
      item: ['圣火令', '伦道夫随身携带的令牌。'],
      purpose: '守卫加沙与耶路撒冷'
    },
    s_isfahan: {
      key: 'Hatsunatsu', name: '初夏', title: '哈马丹埃米拉', gold: 140,
      appearance: '长袍束带，肩上披着绣边薄巾，手指沾着印泥。', stats: [14, 14, 12, 14, 10, 8], skills: ['卫队策反', '赋税清查'],
      lands: { s_isfahan: 4 }, army: { 轻骑兵: 2, 长枪兵: 1 },
      purpose: '光复波斯'
    },
    's_kyzyl-su': {
      key: 'Haida', name: '海达人', title: '里海卡奥 · 佣兵首领', gold: 190,
      appearance: '毡帽压住发梢，皮袍上系着弯刀与马鞭。', stats: [13, 16, 9, 11, 8, 15], skills: ['草原骑射', '佣兵议价'],
      lands: { 's_kyzyl-su': 1 }, army: { 苏赫巴托尔的神侍: 1, 轻骑兵: 2 },
      purpose: '为部众寻牧场'
    },
    s_dagon: {
      key: 'Taihou', name: '大凤', title: '郑氏孤儿 · 大光领主', gold: 95,
      appearance: '袖口挽起，衣襟沾着木屑，随身带着一把量尺。', stats: [11, 10, 14, 11, 17, 9], skills: ['船厂营造', '无线电通信'],
      lands: { s_dagon: 2 }, army: { 弓箭手: 1, 轻步兵: 2 },
      item: ['战狼号', '拆解后随船南运的攻城巨械，尚待组装。'],
      purpose: '安置流亡船户'
    },
    s_anuradhapura: {
      key: 'G15', name: '初姬', title: '楞迦之主', gold: 170,
      appearance: '薄披帛以金环相扣，腕上绕着一圈细珠。', stats: [14, 10, 15, 13, 12, 8], skills: ['远洋领航', '港市治理'],
      lands: { s_anuradhapura: 3 }, army: { 长枪兵: 1, 弓箭手: 2 },
      purpose: '守望东方航道'
    }
  };

  var LORD_CODES = Object.keys(LORDS);

  var FEATURED_SET = {};
  BOOKMARKS.forEach(function (bm) {
    bm.codes.forEach(function (c) { FEATURED_SET[c] = bm.id; });
  });

  var BOOKMARK_CAMERAS = {
    china:  { x0: 1210, y0: 255, w: 1000, h: 462 },
    south:  { x0: 1120, y0: 615, w: 820,  h: 378 },
    west:   { x0: 65,   y0: 95,  w: 980,  h: 452 },
    middle: { x0: 410,  y0: 300, w: 900,  h: 415 },
    all:    { x0: 0,    y0: 0,   w: 2210, h: 1020 }
  };

  var PIN_LABEL_POS = {
    s_jerusalem: 'top',
    s_ghazza: 'bottom',
    s_london: 'top',
    s_exeter: 'left',
    s_paris: 'bottom',
    s_roma: 'left',
    s_bari: 'right',
    s_lingwu: 'top',
    s_changan: 'bottom',
    s_anuradhapura: 'right',
    s_alexandria: 'left',
    s_nanhai: 'top',
    s_antiocheia: 'top'
  };

  var STYLE_REGION_LABEL = {
    china: '华夏与东亚',
    japan: '日本列岛',
    se_asia: '南洋',
    india: '天竺与南洋',
    steppe: '草原与西域',
    hexi: '河西走廊',
    iranian: '波斯与河中',
    mena: '两河黎凡特与北非',
    byzantine: '东罗马与地中海',
    mediterranean: '地中海与亚平宁',
    western: '西欧与不列颠',
    iberian: '伊比利亚',
    norse: '北欧与北海',
    east: '东亚'
  };

  var ORIGINS = [
    {
      id: 'merchant', name: '丝路行商', tag: '长于理财交涉',
      identity: '无地冒险者 · 丝路行商',
      appearance: '靛青胡服外罩驼绒短氅，腰悬黄铜戥子与旧水囊，神色精明沉稳',
      purpose: '自由行商', campSuffix: '商旅营',
      stats: { '外交': 13, '军事': 10, '管理': 15, '谋略': 11, '学识': 12, '勇武': 11 },
      specialties: [['商路估价', 14], ['驼队筹运', 13]]
    },
    {
      id: 'ranger', name: '落魄游侠', tag: '精于战阵陷阵',
      identity: '无地冒险者 · 佩剑游侠',
      appearance: '风霜洗旧的深灰旅氅，护腕与长刃皆磨出亮痕，行止干脆利落',
      purpose: '佣兵护卫', campSuffix: '游骑营',
      stats: { '外交': 10, '军事': 14, '管理': 10, '谋略': 11, '学识': 11, '勇武': 16 },
      specialties: [['剑戟游击', 15], ['荒野行止', 13]]
    },
    {
      id: 'aide', name: '退役幕僚', tag: '善筹军政机谋',
      identity: '无地冒险者 · 解职幕僚',
      appearance: '素色圆领襕衫配革带，袖中常携墨盒与折纸舆图，举止有度',
      purpose: '投效诸侯', campSuffix: '幕府旅营',
      stats: { '外交': 13, '军事': 13, '管理': 13, '谋略': 14, '学识': 11, '勇武': 8 },
      specialties: [['军政文书', 15], ['舆地筹划', 13]]
    },
    {
      id: 'scholar', name: '流亡学者', tag: '通晓典籍营造',
      identity: '无地冒险者 · 游历学者',
      appearance: '宽袖灰褐学者袍，肩挎皮质书囊，指节常带墨痕，目光敏锐',
      purpose: '勘舆寻访', campSuffix: '勘舆旅营',
      stats: { '外交': 12, '军事': 9, '管理': 11, '谋略': 12, '学识': 17, '勇武': 11 },
      specialties: [['诸语译注', 15], ['星历勘舆', 14]]
    }
  ];

  var PURPOSES = ['自由行商', '佣兵护卫', '勘舆寻访', '投效诸侯'];

  var WEALTH_TIERS = [
    {
      id: 'poor', label: '白手起家', gold: 30, guards: 0,
      note: '轻装简从，靠第一笔委托打响名号',
      items: [
        { name: '旧行囊与水囊', qty: 1, desc: '磨损的牛皮行囊与缝补过的水囊，勉强够数日行旅。', state: '随身装备' },
        { name: '干粮与盐袋', qty: 3, desc: '耐放的胡饼、风干肉与一小袋粗盐，途中断炊时救急。', state: '在手' }
      ]
    },
    {
      id: 'standard', label: '旅队旧资', gold: 80, guards: 4,
      note: '略有盘缠与随行护卫，攻守进退从容',
      items: [
        { name: '旧黄铜指南针', qty: 1, desc: '针盘微锈却指向灵准的便携罗盘，长途行旅辨向之物。', state: '随身装备' },
        { name: '旅队账册与路引', qty: 1, desc: '夹着数纸旧过所与空白契约的牛皮账簿，便于各地投帖通商。', state: '随身装备' },
        { name: '行军干粮包', qty: 4, desc: '包扎齐整的干粮、茶叶与盐包，足够旅队数日露宿之需。', state: '在手' }
      ]
    },
    {
      id: 'wealthy', label: '商号余财', gold: 150, guards: 8,
      note: '手头宽裕，可尽早兴建营地设施或试行抽卡',
      items: [
        { name: '商号验契铜印', qty: 1, desc: '刻有行商徽记的旧铜印信，在丝路驿栈与港市货栈颇有信用。', state: '随身装备' },
        { name: '旧大陆行旅路图', qty: 1, desc: '以羊皮拼接的驿道里程与港口风信图册，记有多处商路要津。', state: '随身装备' },
        { name: '行商备用药匣', qty: 2, desc: '备有金疮散、退热草药与干净麻布的木匣，可应途中急症。', state: '在手' }
      ]
    }
  ];

  var RANDOM_NAMES = [
    '陆衡', '沈砚', '岑舟', '周明远', '谢清川', '韩昭', '裴度安', '温知行',
    '苏晚晴', '林疏影', '崔明月', '萧景明', '顾长风', '韦子昂', '孟归舟', '程远山'
  ];

  var runtime = {
    hostApi: null,
    instances: [],
    isOpen: false,
    state: null
  };

  function getSiteList() {
    return (ASSETS && ASSETS.sites) || [];
  }

  function getSiteByCode(code) {
    var list = getSiteList();
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].code === code) return list[i];
    }
    throw Error('书签据点不存在：' + code);
  }

  function getOriginById(id) {
    for (var i = 0; i < ORIGINS.length; i += 1) {
      if (ORIGINS[i].id === id) return ORIGINS[i];
    }
    return ORIGINS[0];
  }

  function getWealthById(id) {
    for (var i = 0; i < WEALTH_TIERS.length; i += 1) {
      if (WEALTH_TIERS[i].id === id) return WEALTH_TIERS[i];
    }
    return WEALTH_TIERS[1];
  }

  function getSharedAssets() {
    if (ASSETS && ASSETS.terrain) return ASSETS;
    var cur = null;
    try { cur = typeof window !== 'undefined' ? window : null; } catch (e) { cur = null; }
    for (var i = 0; i < 4 && cur; i += 1) {
      try {
        var m = cur.HmiOpeningModule;
        if (m && m !== api && m.ASSETS && m.ASSETS.terrain) return m.ASSETS;
      } catch (e) {}
      var next = null;
      try { next = cur.parent; } catch (e) { next = null; }
      if (!next || next === cur) break;
      cur = next;
    }
    try {
      if (typeof top !== 'undefined' && top && top.HmiOpeningModule && top.HmiOpeningModule !== api && top.HmiOpeningModule.ASSETS && top.HmiOpeningModule.ASSETS.terrain) {
        return top.HmiOpeningModule.ASSETS;
      }
    } catch (e) {}
    return ASSETS || {};
  }

  function getPortraitDataUrl(key) {
    if (!key) return '';
    if (ASSETS && ASSETS.portraits && ASSETS.portraits[key]) return ASSETS.portraits[key];
    var shared = getSharedAssets();
    return (shared && shared.portraits && shared.portraits[key]) || '';
  }

  function getTerrainDataUrl() {
    if (ASSETS && ASSETS.terrain) return ASSETS.terrain;
    var shared = getSharedAssets();
    return (shared && shared.terrain) || '';
  }

  function getMajorRegion(site) {
    if (!site) return '旧大陆';
    if (site.code === 's_jinchang' || site.code === 's_dunhuang_2' || site.code === 's_changle' || site.code === 's_yonggui' || site.code === 's_mogao' || site.code === 's_shouchang' || site.code === 's_longle') {
      return '河西走廊';
    }
    return STYLE_REGION_LABEL[site.style] || site.realm || '旧大陆';
  }

  function lordAt(st) {
    return st && st.role !== 'adventurer' ? (LORDS[st.siteCode] || null) : null;
  }

  function lordStats(lord) {
    var out = {};
    for (var i = 0; i < SIX_STATS.length; i += 1) out[SIX_STATS[i]] = lord.stats[i];
    return out;
  }

  function armyText(lord) {
    return Object.keys(lord.army).map(function (name) { return name + ' ' + lord.army[name] + ' 队'; }).join('、');
  }

  function getLordBio(lord) {
    if (!lord) return '';
    return TEXT['bookmark_hm' + (lord.key === 'Musashi' ? '' : '_') + lord.key + '_desc'] || '';
  }

  function getLordProjectDesc(lord) {
    if (!lord) return '';
    return TEXT['game_concept_story_content_' + lord.key + '_desc'] || '';
  }

  function lordPlan(st, registeredName) {
    var lord = lordAt(st);
    var engine = getEngine();
    if (!lord) return { domains: [], army: [], income: 0 };
    var domains = Object.keys(lord.lands).map(function (code) {
      var scale = lord.lands[code];
      var site = getSiteByCode(code);
      var row = {
        '领地名': site.name,
        '据点编号': code,
        '领地规模': scale,
        '繁荣度': site.pros,
        '建筑日税加成': 0,
        '民众好感': 20,
        '控制力': 80
      };
      var tax = engine.computeMonthlyTax(row, 0, st.stats['管理']);
      row['日税折算'] = tax.total;
      row['已结日期'] = '未结';
      row['收支凭据'] = '0867-01-01 ' + (registeredName || lord.name) + '直辖' + (st.role === 'admiral' ? '，委托提督协理' : '');
      return row;
    });
    var army = Object.keys(lord.army).map(function (name) {
      var count = lord.army[name];
      var unit = null;
      for (var i = 0; i < engine.REGIMENT_CATALOG.length; i += 1) {
        if (engine.REGIMENT_CATALOG[i].name === name) { unit = engine.REGIMENT_CATALOG[i]; break; }
      }
      if (!unit) {
        for (var j = 0; j < FALLBACK_REGIMENT_CATALOG.length; j += 1) {
          if (FALLBACK_REGIMENT_CATALOG[j].name === name) { unit = FALLBACK_REGIMENT_CATALOG[j]; break; }
        }
      }
      return {
        '兵团名': name,
        '兵种类别': unit ? unit.unitClass : '常备军',
        '队数': count,
        '攻防特性': unit ? unit.profile : '',
        '领队': registeredName || lord.name,
        '驻防位置': getSiteByCode(st.siteCode).name,
        '状态': '驻守',
        '备注': unit ? unit.note : ''
      };
    });
    var income = 0;
    for (var k = 0; k < domains.length; k += 1) income += domains[k]['日税折算'];
    return { domains: domains, army: army, income: income };
  }

  function computeRemainingPoints(stats) {
    var used = 0;
    for (var i = 0; i < SIX_STATS.length; i += 1) {
      used += toInt(stats && stats[SIX_STATS[i]], STAT_BASE);
    }
    return TOTAL_POINTS - used;
  }

  /* 空白新档严格判定：绝不在已有纪要/领地/军籍/已建档角色的老档自动覆盖 */
  function isBlankNewSave(snapshot) {
    var own20 = snapshot && (snapshot.matchedTables !== undefined ? snapshot.matchedTables === 20 : snapshot.tableCount === 20);
    if (!snapshot || !own20 || snapshot.hasSummary) return false;
    var by = snapshot.byKey;
    var nonEmptyKeys = ['summary', 'domains', 'regiments', 'characters', 'quests', 'contracts', 'diary', 'memo', 'network', 'items', 'skills', 'checks', 'scene'];
    for (var i = 0; i < nonEmptyKeys.length; i += 1) {
      if (by[nonEmptyKeys[i]] && by[nonEmptyKeys[i]].length) return false;
    }
    if (by.stats && by.stats.some(function (r) { return r['角色姓名'] !== '未命名旅人'; })) return false;
    if (by.facilities && by.facilities.length > 0) return false;

    var hero = by.protagonist && by.protagonist[0];
    var g = by.global && by.global[0];
    var camp = by.camp && by.camp[0];

    var heroName = hero ? cleanStr(hero['姓名']) : '';
    var curLoc = g ? cleanStr(g['当前位置']) : '';
    var campPos = camp ? cleanStr(camp['营地位置']) : '';
    var campState = camp ? cleanStr(camp['行程状态']) : '';

    if ([by.protagonist, by.camp, by.global, by.stats, by.switches].some(rows => rows.length > 1)) return false;
    var heroBlank = !hero || !heroName || heroName === '未命名旅人';
    var locBlank = !g || !curLoc || /待玩家选定起点|未定位|待定/.test(curLoc);
    var campBlank = !camp || (campPos === '待定' && campState === '待定位');
    return heroBlank && locBlank && campBlank;
  }

  function cloneStats(src) {
    var out = {};
    for (var i = 0; i < SIX_STATS.length; i += 1) {
      out[SIX_STATS[i]] = toInt(src && src[SIX_STATS[i]], STAT_BASE);
    }
    return out;
  }

  function makeFreshAdventurerFields(siteCode) {
    var origin = ORIGINS[0];
    var cityName = '瓜州';
    try { cityName = getSiteByCode(siteCode || 's_jinchang').name; } catch (e) {}
    return {
      originId: origin.id,
      heroName: '陆衡',
      gender: '男',
      age: 24,
      identity: origin.identity,
      appearance: origin.appearance,
      stats: cloneStats(origin.stats),
      campName: cityName === '瓜州' ? '朔风商旅营' : (cityName + origin.campSuffix),
      purpose: origin.purpose,
      customPurpose: '',
      wealthId: 'standard',
      gameMode: '867 纯大世界角色扮演',
      hexiPilot: false
    };
  }

  function snapshotAdvFields(st) {
    return {
      originId: st.originId || ORIGINS[0].id,
      heroName: cleanStr(st.heroName) || '陆衡',
      gender: cleanStr(st.gender) || '男',
      age: toInt(st.age, 24),
      identity: cleanStr(st.identity) || ORIGINS[0].identity,
      appearance: cleanStr(st.appearance) || ORIGINS[0].appearance,
      stats: cloneStats(st.stats),
      campName: cleanStr(st.campName) || '朔风商旅营',
      purpose: cleanStr(st.purpose) || ORIGINS[0].purpose,
      customPurpose: cleanStr(st.customPurpose),
      wealthId: st.wealthId || 'standard',
      gameMode: cleanStr(st.gameMode) || '867 纯大世界角色扮演',
      hexiPilot: !!st.hexiPilot
    };
  }

  function createAdventurer() {
    var base = makeFreshAdventurerFields('s_jinchang');
    return {
      step: 1,
      role: 'adventurer',
      bookmarkId: 'china',
      search: '',
      siteCode: 's_jinchang',
      lastLordCode: 's_jinchang',
      advBackup: Object.assign({}, base, { stats: cloneStats(base.stats) }),
      hexiPilot: base.hexiPilot,
      originId: base.originId,
      heroName: base.heroName,
      gender: base.gender,
      age: base.age,
      identity: base.identity,
      appearance: base.appearance,
      stats: cloneStats(base.stats),
      campName: base.campName,
      purpose: base.purpose,
      customPurpose: base.customPurpose,
      wealthId: base.wealthId,
      gameMode: base.gameMode,
      admiralBackup: null,
      confirmOverwrite: false,
      rosterTab: 'lords',
      mapDensity: 'featured',
      busy: false,
      errorMsg: ''
    };
  }

  var ADMIRAL_STATS = { 外交: 13, 军事: 14, 管理: 12, 谋略: 11, 学识: 12, 勇武: 10 };
  function rememberAdmiral(st) {
    if (st.role === 'admiral') st.admiralBackup = {
      heroName: st.heroName, gender: st.gender, age: st.age, appearance: st.appearance, stats: cloneStats(st.stats)
    };
  }
  function admiralTitle(st) { return st.gender === '女' ? '女提督' : '提督'; }
  function setAdmiralGender(st, gender) {
    st.gender = gender;
    st.identity = LORDS[st.siteCode].name + '召唤的' + admiralTitle(st);
    st.confirmOverwrite = false;
  }
  function selectAdmiral(st, code) {
    selectLord(st, code);
    Object.assign(st, st.admiralBackup || {
      heroName: '岑舟', gender: '男', age: 24, appearance: '短发，深蓝色双排扣制服，肩章缀着金线。', stats: cloneStats(ADMIRAL_STATS)
    });
    st.role = 'admiral';
    setAdmiralGender(st, st.gender);
    return st;
  }
  function lordNames(code) {
    var site = getSiteByCode(code), lord = LORDS[code];
    return [lord.name, site.shipgirl, /hm_/.test(site.rawLord) ? site.rawLord.split('〔')[0].trim() : '', lord.name === 'Z1' ? '蕾贝尔' : ''].filter(Boolean);
  }
  function selectLord(st, code) {
    rememberAdmiral(st);
    var lord = LORDS[code];
    if (!lord) throw Error('未知舰娘领主据点：' + code);
    var site = getSiteByCode(code);
    if (st.role === 'adventurer') {
      st.advBackup = snapshotAdvFields(st);
    }
    st.lastLordCode = code;
    st.role = 'lord';
    st.siteCode = code;
    st.bookmarkId = FEATURED_SET[code] || 'all';
    st.heroName = lord.name;
    st.gender = '女';
    st.age = '';
    st.identity = '舰娘 · ' + lord.title;
    st.appearance = lord.appearance;
    st.stats = lordStats(lord);
    st.campName = site.name + (Object.keys(lord.lands || {}).length ? '行营' : '庄园');
    st.purpose = lord.purpose;
    st.customPurpose = '';
    st.gameMode = '战略与行旅';
    st.hexiPilot = false;
    st.confirmOverwrite = false;
    st.errorMsg = '';
    return st;
  }

  function switchToAdventurerAt(st, code) {
    var targetCode = code || st.siteCode || 's_jinchang';
    var site = getSiteByCode(targetCode);
    rememberAdmiral(st);
    if (lordAt(st)) {
      st.lastLordCode = st.siteCode;
    }
    var wasLord = st.role !== 'adventurer';
    var src = wasLord
      ? (st.advBackup || makeFreshAdventurerFields(targetCode))
      : snapshotAdvFields(st);
    st.role = 'adventurer';
    st.siteCode = targetCode;
    if (wasLord) {
      st.originId = src.originId;
      st.heroName = src.heroName;
      st.gender = src.gender;
      st.age = src.age;
      st.identity = src.identity;
      st.appearance = src.appearance;
      st.stats = cloneStats(src.stats);
      st.purpose = src.purpose;
      st.customPurpose = src.customPurpose;
      st.wealthId = src.wealthId;
      st.gameMode = src.gameMode;
      st.campName = src.campName || (site.name + getOriginById(src.originId).campSuffix);
    }
    if (targetCode !== 's_jinchang') {
      st.hexiPilot = false;
    } else if (wasLord) {
      st.hexiPilot = !!src.hexiPilot;
    }
    if (st.bookmarkId !== 'all') {
      var activeBm = null;
      for (var i = 0; i < BOOKMARKS.length; i += 1) {
        if (BOOKMARKS[i].id === st.bookmarkId) { activeBm = BOOKMARKS[i]; break; }
      }
      if (!activeBm || activeBm.codes.indexOf(targetCode) === -1) {
        st.bookmarkId = FEATURED_SET[targetCode] || 'all';
      }
    }
    st.confirmOverwrite = false;
    st.errorMsg = '';
    return st;
  }

  function selectSiteOrLord(st, code, preferRole) {
    getSiteByCode(code);
    if (preferRole === 'adventurer') return switchToAdventurerAt(st, code);
    if (LORDS[code]) return (preferRole || st.role) === 'admiral' ? selectAdmiral(st, code) : selectLord(st, code);
    return switchToAdventurerAt(st, code);
  }

  function selectBookmark(st, bmId) {
    var bm = BOOKMARKS[0];
    for (var i = 0; i < BOOKMARKS.length; i += 1) {
      if (BOOKMARKS[i].id === bmId) { bm = BOOKMARKS[i]; break; }
    }
    st.bookmarkId = bm.id;
    st.search = '';
    st.errorMsg = '';
    if (bm.id === 'all') return st;
    if (bm.codes.indexOf(st.siteCode) !== -1) return st;
    if (lordAt(st)) {
      for (var j = 0; j < bm.codes.length; j += 1) {
        if (LORDS[bm.codes[j]]) return selectSiteOrLord(st, bm.codes[j]);
      }
    }
    if (bm.codes.length > 0) {
      return switchToAdventurerAt(st, bm.codes[0]);
    }
    return st;
  }

  function createDefaultState(role) {
    var useRole = role === undefined ? 'lord' : role;
    var st = createAdventurer();
    return selectSiteOrLord(st, 's_jinchang', useRole);
  }

  function startIdentity(st) {
    return st.hexiPilot ? '归义军瓜州受封客卿 · 旅团团长' : cleanStr(st.identity);
  }
  function startPlace(st) {
    var city = getSiteByCode(st.siteCode).name;
    var lord = lordAt(st);
    if (lord) return city + (Object.keys(lord.lands || {}).length ? '行营' : '庄园');
    return st.hexiPilot ? '瓜州城西营垒' : city + '城外旅营';
  }
  function buildOpeningDraft(st, textOnly) {
    var site = getSiteByCode(st.siteCode), lord = lordAt(st);
    var lines = ['867年1月1日 08:00 · ' + (site.realm || getMajorRegion(site)) + ' · ' + startPlace(st),
      '玩家扮演：' + cleanStr(st.heroName) + '（' + cleanStr(st.gender) + (st.role === 'lord' ? '' : '，' + st.age + '岁') + '），' + startIdentity(st) + '。'];
    if (st.role === 'admiral') {
      lines.push('召唤者' + lord.name + '（' + lord.title + '）在场，仍任原职，提督受托协理军政。');
    } else if (!lord) {
      lines.push('出身：' + getOriginById(st.originId).name + '。营地：' + cleanStr(st.campName) + '。宗旨：' + (cleanStr(st.customPurpose) || cleanStr(st.purpose)) + '。');
    }
    lines.push((textOnly ? '' : '初始档案已写入表格，请以表中记录为准，不要补猜或重写。') + '请结合此时此地的局势，自然写出开场正文，不复述设定，不替主角发言或决定行动。');
    return lines.join('\n');
  }

  function buildSixStatPreviewHtml(stats) {
    var strat = getEngine();
    if (!strat || typeof strat.computeSixStatEffects !== 'function') return '';
    var fx = strat.computeSixStatEffects(stats);
    var chips = [
      strat.renderStatChip('外交', fx.stats['外交'], fx.holyBuildBondBonus > 0 ? ('初见 +' + fx.holyBuildBondBonus) : '基准'),
      strat.renderStatChip('军事', fx.stats['军事'], fx.armyModPct !== 0 ? ('战力 ' + (fx.armyModPct > 0 ? '+' : '') + fx.armyModPct + '%') : '基准'),
      strat.renderStatChip('管理', fx.stats['管理'], fx.taxModPct !== 0 ? ('月税 ' + (fx.taxModPct > 0 ? '+' : '') + fx.taxModPct + '%') : '基准'),
      strat.renderStatChip('谋略', fx.stats['谋略'], fx.intrigueTier),
      strat.renderStatChip('学识', fx.stats['学识'], fx.facilityDiscountPct > 0 ? ('营造 -' + fx.facilityDiscountPct + '%') : '基准'),
      strat.renderStatChip('勇武', fx.stats['勇武'], fx.prowessBonusAtk > 0 ? ('陷阵 +' + fx.prowessBonusAtk) : '基准')
    ];
    return '<div class="op-fx-chips">' + chips.join('') + '</div>';
  }

  function validateConfig(st) {
    var heroName = cleanStr(st.heroName);
    if (st.role === 'lord' && heroName !== lordAt(st).name) return '请重新选择要扮演的舰娘。';
    if (!heroName) return '请填写主角姓名。';
    if (st.role === 'admiral' && heroName.length > 16) return '提督姓名不能超过 16 字。';
    if (st.role === 'admiral' && lordNames(st.siteCode).includes(heroName)) return '提督与召唤者不能同名。';
    if (heroName === '未命名旅人' || /[;；:：]/.test(heroName)) return '请使用不含冒号、分号的正式姓名。';
    var gender = cleanStr(st.gender);
    if (!gender) return '请选择或填写主角性别。';
    if (st.role !== 'lord') {
      var age = Number(st.age);
      if (!Number.isInteger(age) || age < 14 || age > 80) return '主角年龄需在 14 至 80 岁之间。';
    }
    var identity = cleanStr(st.identity);
    if (!identity) return '请填写主角身份。';
    var appearance = cleanStr(st.appearance);
    if (!appearance) return '请填写主角外貌特征。';
    var campName = cleanStr(st.campName);
    if (!campName) return '请填写营地名号。';
    for (var i = 0; i < SIX_STATS.length; i += 1) {
      var v = toInt(st.stats && st.stats[SIX_STATS[i]], -1);
      if (v < STAT_MIN || v > STAT_MAX) return SIX_STATS[i] + '数值超出允许范围（' + STAT_MIN + '–' + STAT_MAX + '）。';
    }
    if (computeRemainingPoints(st.stats) < 0) return '六维总点数超出上限（最多 ' + TOTAL_POINTS + ' 点）。';
    return '';
  }

  function buildSetupChanges(snapshot, st) {
    var by = (snapshot && snapshot.byKey) || {};
    var site = getSiteByCode(st.siteCode);
    var origin = getOriginById(st.originId);
    var wealth = getWealthById(st.wealthId);
    var cityName = site ? site.name : '瓜州';
    var majorRegion = getMajorRegion(site);
    var heroName = cleanStr(st.heroName) || '陆衡';
    var gender = cleanStr(st.gender) || '男';
    // 沿用空白档案的空串：主角年龄列不接受 NULL，舰娘不填写岁数。
    var age = st.role === 'lord' ? '' : clamp(toInt(st.age, 24), 14, 80);
    var identity = startIdentity(st);
    var appearance = cleanStr(st.appearance) || origin.appearance;
    var campName = cleanStr(st.campName) || (cityName + '旅营');
    var purpose = cleanStr(st.customPurpose) || cleanStr(st.purpose) || origin.purpose;
    var gameMode = st.hexiPilot ? '战略与行旅' : (cleanStr(st.gameMode) || '867 纯大世界角色扮演');
    var lord = lordAt(st);
    var startGold = lord ? lord.gold : wealth.gold;
    var startGuards = lord ? 0 : (st.hexiPilot ? Math.max(20, wealth.guards) : wealth.guards);
    var locTitle = startPlace(st);
    var sceneDesc = st.hexiPilot
      ? '公元 867 年元日，瓜州城西夯土营垒新立，大帐已稳，辕门外铁鹞子与选锋精锐列队待命。'
      : (site && site.note ? site.note.slice(0, 140) : ('公元 867 年元日，初抵' + cityName + '，大帐已于城外平地扎稳。'));
    var normX = site && site.xy ? (site.xy[0] / MAP_W).toFixed(2) : '0.67';
    var normY = site && site.xy ? (site.xy[1] / MAP_H).toFixed(2) : '0.38';
    var nearCond = lord ? (st.role === 'admiral' ? '受' + lord.name + '召唤，与其同在' + locTitle + '。' : '驻' + cityName + '，一切如常。') : (st.hexiPilot
      ? '867年1月1日受任瓜州客卿，城西营垒与大帐均已就位，静待开年军政展开。'
      : ('867年1月1日初抵' + cityName + '，大帐扎于城外，营务整备就绪。'));

    var changes = [];

    /* 1. 全局状态表 */
    var gRows = by.global || [];
    changes.push(['全局状态表', gRows.length >= 1 ? 1 : 0, {
      '全局状态': lord ? (cityName + ' · 岁首') : (st.hexiPilot ? '河西启幕 · 寒晴' : (cityName + '初临 · 岁首')),
      '当前时间': '0867-01-01 08:00',
      '上轮场景时间': '0867-01-01 08:00',
      '经过的时间': '0分钟',
      '当前位置': locTitle
    }]);

    /* 2. 场景地点表 */
    var scRows = by.scene || [];
    var scIdx = -1;
    for (var si = 0; si < scRows.length; si += 1) {
      if (cleanStr(scRows[si]['地点名称']) === locTitle) { scIdx = si + 1; break; }
    }
    var scTarget = scIdx > 0 ? scIdx : 0;
    changes.push(['场景地点表', scTarget, {
      '地点名称': locTitle,
      '场景描述': sceneDesc,
      '次要地区': cityName,
      '主要地区': majorRegion,
      'x': normX,
      'y': normY
    }]);

    /* 3. 主角信息表 */
    var pRows = by.protagonist || [];
    var oldHeroName = pRows[0] ? cleanStr(pRows[0]['姓名']) : '';
    changes.push(['主角信息表', pRows.length >= 1 ? 1 : 0, {
      '主角信息': '主角信息',
      '姓名': heroName,
      '性别': gender,
      '年龄': age,
      '外貌特征': appearance,
      '身份': identity,
      '近况': nearCond,
      '所在地点': locTitle,
      '已知秘密': pRows[0] ? cleanStr(pRows[0]['已知秘密']) : '',
      '未知秘密': pRows[0] ? cleanStr(pRows[0]['未知秘密']) : ''
    }]);

    /* 4. 角色数值表 */
    var stRows = by.stats || [];
    var summoned = st.role === 'admiral';
    var aliases = summoned ? lordNames(st.siteCode) : [];
    var npc = (by.characters || []).find(c => aliases.includes(cleanStr(c.姓名)));
    var npcName = npc ? npc.姓名 : (summoned ? lord.name : '');
    var stTarget = stRows.findIndex(r => r.角色姓名 === heroName) + 1;
    if (!stTarget) stTarget = stRows.findIndex(r => !aliases.includes(r.角色姓名) && (r.角色姓名 === '未命名旅人' || r.角色姓名 === oldHeroName)) + 1;
    changes.push(['角色数值表', stTarget, {
      '角色姓名': heroName,
      '好感度': '',
      '信任度': '',
      '了解程度': '',
      '芥蒂程度': '',
      '体力': 100,
      '金钱': startGold,
      '压力': 0
    }]);

    /* 5. 才艺技能表 */
    var skRows = by.skills || [];
    function upsertSkill(owner, skName, skVal) {
      var found = 0;
      for (var k = 0; k < skRows.length; k += 1) {
        if (cleanStr(skRows[k]['角色姓名']) === owner && cleanStr(skRows[k]['技能']) === skName) {
          found = k + 1;
          break;
        }
      }
      if (found > 0) {
        changes.push(['才艺技能表', found, { '数值': skVal }]);
      } else {
        changes.push(['才艺技能表', 0, { '角色姓名': owner, '技能': skName, '数值': skVal }]);
      }
    }
    SIX_STATS.forEach(function (sn) {
      upsertSkill(heroName, sn, clamp(toInt(st.stats[sn], STAT_BASE), STAT_MIN, STAT_MAX));
    });
    var specialties = summoned ? [] : lord ? lord.skills.map(function (skill, idx) { return [skill, 16 - idx]; }) : origin.specialties;
    specialties.forEach(function (pair) {
      upsertSkill(heroName, pair[0], pair[1]);
    });

    if (summoned) {
      var bond = heroName + ':' + admiralTitle(st);
      var record = { 所在地点: locTitle, 在场状态: '在场', 人际关系: bond };
      if (npc) {
        var links = cleanStr(npc.人际关系).split(/[;；]/).map(cleanStr).filter(Boolean);
        if (!links.includes(bond)) links.push(bond);
        record.人际关系 = links.join('; ');
      } else {
        Object.assign(record, { 姓名: npcName, 角色类型: '重要角色', 性别: '女', 年龄: '',
          一句话介绍: lord.title + '，召唤提督的舰娘。', 外貌特征: lord.appearance,
          穿着打扮: lord.appearance.split(/[，。]/)[0], 过往经历: '867年1月1日，在' + locTitle + '召唤了' + admiralTitle(st) + heroName + '。' });
      }
      changes.push(['重要角色表', npc ? by.characters.indexOf(npc) + 1 : 0, record]);
      var npcStat = stRows.findIndex(r => r.角色姓名 === npcName) + 1;
      if (!npcStat || oldHeroName === npcName) changes.push(['角色数值表', npcStat, {
        角色姓名: npcName, 好感度: 50, 信任度: 55, 了解程度: 30, 芥蒂程度: 0, 体力: 100, 金钱: 0, 压力: 0
      }]);
      SIX_STATS.concat(lord.skills).forEach(function (name, i) {
        if (!skRows.some(r => r.角色姓名 === npcName && r.技能 === name)) upsertSkill(npcName, name, i < 6 ? lord.stats[i] : 22 - i);
      });
      var network = cityName + '行营 · ' + npcName;
      changes.push(['关系网络表', by.network.findIndex(r => r.名称 === network) + 1, {
        名称: network, 立场: '合作', 存在状态: '存续', 关联角色: heroName + '; ' + npcName,
        关系说明: npcName + '召唤了' + admiralTitle(st) + heroName + '，委托其协理军政。' + npcName + '仍任原职并领兵。'
      }]);
    }

    /* 6. 物品表 */
    var itemRows = by.items || [];
    var starterItems = lord ? [] : wealth.items.slice();
    if (!summoned && lord && lord.item) {
      starterItems.push({ name: lord.item[0], qty: 1, desc: lord.item[1], state: lord.name === '大凤' ? '在手' : '随身装备' });
    }
    if (st.hexiPilot) {
      starterItems.push(
        { name: '河西客卿铜鱼符', qty: 1, desc: '瓜州军府签发的客卿印信，可核验河西驿道通行与税册。', state: '随身装备' },
          { name: '抽卡平替资材包', qty: 3, desc: '以河西石油、硝石、精铁与明矾配制的港区召唤媒介。', state: '在手' }
      );
    }
    starterItems.forEach(function (it) {
      var safeName = cleanStr(it.name).slice(0, 15);
      var safeDesc = cleanStr(it.desc).slice(0, 80);
      var found = 0;
      for (var ii = 0; ii < itemRows.length; ii += 1) {
        if (cleanStr(itemRows[ii]['物品名称']) === safeName) { found = ii + 1; break; }
      }
      if (found > 0) {
        changes.push(['物品表', found, { '数量': it.qty, '描述': safeDesc, '状态': it.state }]);
      } else {
        changes.push(['物品表', 0, { '物品名称': safeName, '数量': it.qty, '描述': safeDesc, '状态': it.state }]);
      }
    });

    /* 7. 一键开关表 */
    var swRows = by.switches || [];
    changes.push(['一键开关表', swRows.length >= 1 ? 1 : 0, {
      '当前模式': gameMode,
      '是否NSFW': (swRows[0] && cleanStr(swRows[0]['是否NSFW'])) || '否'
    }]);

    /* 8. 营地表 */
    var campRows = by.camp || [];
    changes.push(['营地表', campRows.length >= 1 ? 1 : 0, {
      '营地名': campName,
      '营地位置': cityName,
      '行程状态': '驻营',
      '营地宗旨': purpose,
      '主建筑': (campRows[0] && cleanStr(campRows[0]['主建筑'])) || '大帐',
      '主建筑等级': clamp(toInt(campRows[0] && campRows[0]['主建筑等级'], 1), 1, 4),
      '主位内装': (campRows[0] && cleanStr(campRows[0]['主位内装'])) || '行军舆图案',
      '主工程': '无',
      '护卫人数': startGuards,
      '收支凭据': '0867-01-01 启程结余 ' + startGold + ' 金'
    }]);

    if (lord) {
      var plan = lordPlan(st, npcName);
      var curDoms = by.domains || [];
      var curRegs = by.regiments || [];
      for (var dIdx = 0; dIdx < plan.domains.length; dIdx += 1) {
        var dRow = plan.domains[dIdx];
        var dHit = 0;
        for (var cd = 0; cd < curDoms.length; cd += 1) {
          if (curDoms[cd]['据点编号'] === dRow['据点编号']) { dHit = cd + 1; break; }
        }
        changes.push(['领地税账表', dHit, dRow]);
      }
      for (var rIdx = 0; rIdx < plan.army.length; rIdx += 1) {
        var rRow = plan.army[rIdx];
        var rHit = 0;
        for (var cr = 0; cr < curRegs.length; cr += 1) {
          if (curRegs[cr]['兵团名'] === rRow['兵团名']) { rHit = cr + 1; break; }
        }
        changes.push(['常备军籍表', rHit, rRow]);
      }
    } else if (st.hexiPilot) {
      var strat = getEngine();
      var stew = clamp(toInt(st.stats['管理'], STAT_BASE), STAT_MIN, STAT_MAX);
      var draftDomain = { '领地名': '瓜州', '据点编号': 's_jinchang', '领地规模': 2, '繁荣度': 3, '建筑日税加成': 0, '民众好感': 30, '控制力': 82 };
      var calc = strat && typeof strat.computeMonthlyTax === 'function'
        ? strat.computeMonthlyTax(draftDomain, 0, stew)
        : { total: 12 };
      var domRows = by.domains || [];
      var domTarget = 0;
      for (var di = 0; di < domRows.length; di += 1) {
        if (cleanStr(domRows[di]['据点编号']) === 's_jinchang' || cleanStr(domRows[di]['领地名']) === '瓜州') {
          domTarget = di + 1;
          break;
        }
      }
      changes.push(['领地税账表', domTarget, {
        '领地名': '瓜州', '据点编号': 's_jinchang', '领地规模': 2, '繁荣度': 3,
        '建筑日税加成': 0, '民众好感': 30, '控制力': 82, '日税折算': calc.total,
        '已结日期': '未结', '收支凭据': '0867-01-01 河西试点初建'
      }]);
      var regRows = by.regiments || [];
      var hexiRegs = [
        { '兵团名': '铁鹞子', '兵种类别': '重骑兵', '队数': 2, '攻防特性': '攻110/韧40·克重步', '领队': '张长春', '驻防位置': '瓜州', '状态': '驻守', '备注': '河西归义军精锐重装骑兵' },
        { '兵团名': '选锋精锐', '兵种类别': '骑射手', '队数': 1, '攻防特性': '攻100/韧60·克散兵/骑射', '领队': '鞍山', '驻防位置': '瓜州', '状态': '驻守', '备注': '重装骑射手，兼司斥候与游击' }
      ];
      hexiRegs.forEach(function (reg) {
        var rTarget = 0;
        for (var j = 0; j < regRows.length; j += 1) {
          if (cleanStr(regRows[j]['兵团名']) === reg['兵团名']) { rTarget = j + 1; break; }
        }
        changes.push(['常备军籍表', rTarget, reg]);
      });
    }

    return changes;
  }

  // 只接受真实导出结果；读取失败不能解释成“空白聊天”。
  function readTables(raw) {
    if (typeof raw === 'string') raw = JSON.parse(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('无法读取当前聊天的表格。');
    return raw.seedTables || raw.tables || raw;
  }
  function sheetsOf(data) {
    return Object.entries(data).filter(([key]) => key !== 'mate' && key !== 'sheet_da_zong_jie');
  }
  function emptyHost(data) {
    data = readTables(data);
    if (data.sheet_da_zong_jie?.content?.[1]) return false;
    var tables = sheetsOf(data);
    if (!tables.length) return true;
    // 仅识别 shujuku 自带的八张空表，不能把其他卡的空模板当成新聊天。
    var defaults = new Set(['全局数据表', '主角信息表', '重要角色表', '主角技能表', '背包物品表', '任务与事件表', '纪要表', '选项表']);
    return tables.length === defaults.size && tables.every(([key,v]) =>
      defaults.delete(v.name || key) && (v.content || v).length === 1);
  }
  var INIT_SETTLE_DELAY_MS = 120;
  var SEND_SETTLE_DELAY_MS = 280;
  function sleepMs(ms) {
    if (!(ms > 0)) return Promise.resolve();
    return new Promise(function (resolve) {
      var id = setTimeout(resolve, ms);
      if (id && typeof id.ref === 'function') id.ref();
    });
  }
  function hasMatchingHeader(rows, baseHeader) {
    return Array.isArray(rows) && Array.isArray(rows[0]) &&
      rows[0].length === baseHeader.length &&
      baseHeader.every(function (h) { return rows[0].includes(h); });
  }
  function hasOwnCard20Tables(tpl, data) {
    if (!tpl || !data) return false;
    var entries = sheetsOf(data);
    for (var [uid, base] of sheetsOf(tpl)) {
      var ids = new Set(sheetIds(uid, base));
      var matched = entries.filter(function (pair) { return sheetIds(pair[0], pair[1]).some(function (id) { return ids.has(id); }); });
      if (!matched.length) return false;
      var baseHeader = base.content[0];
      var headerOk = matched.some(function (pair) {
        var src = pair[1];
        return hasMatchingHeader(src && (src.content || src), baseHeader);
      });
      if (!headerOk) return false;
    }
    return true;
  }
  function hasExistingOwnSave(raw) {
    try {
      var data = readTables(raw);
      var tpl = getEmbeddedTableTemplate();
      if (tpl && !hasOwnCard20Tables(tpl, data)) return false;
      var snap = getBoot().normalizeSnapshot(data);
      var own20 = snap.matchedTables !== undefined ? snap.matchedTables === 20 : snap.tableCount === 20;
      if (!own20) return false;
      return !isBlankNewSave(snap);
    } catch (e) {
      return false;
    }
  }
  function formatWriteError(err, label) {
    var raw = String((err && err.message) || err || '数据库拒绝写入');
    if (/EPERM|EBUSY|EACCES|rename/i.test(raw)) {
      return label + '：' + raw + '（宿主存盘文件可能被桌面同步/OneDrive/杀毒软件占用，本次未发送开局设定，请稍后重试）';
    }
    return label + '：' + raw;
  }
  function checkSession(api) {
    var chat = () => api.getTableHistoryContext?.()?.chatId;
    var id = chat();
    if (api.getTableHistoryContext && !id) throw Error('尚未定位当前聊天，请等待加载。');
    return function () { if (chat() !== id) throw Error('聊天已切换，请返回原档核对。'); };
  }
  async function readLiveTemplate(api) {
    var live = await api.getTableTemplate?.({ scope: 'chat' });
    return live ? readTables(live) : {};
  }
  function sheetIds(key, sheet) {
    return [key, sheet.uid, sheet.name, ...(sheet.sourceData?.tableAliases || [])].filter(Boolean).map(v => cleanStr(v).normalize('NFKC').toLowerCase());
  }
  // 模板只提供结构。行以本聊天导出为准，不把模板种子误当作已写入的进度；外卡表或非本卡列直接忽略覆盖。
  function alignToLiveKeys(tpl, data, live, opts) {
    opts = opts || {};
    var stripSummaryRows = !!opts.stripSummaryRows;
    var result = { mate: data.mate || live.mate || tpl.mate };
    var summarySheet = data.sheet_da_zong_jie || live.sheet_da_zong_jie;
    if (summarySheet) {
      if (stripSummaryRows && Array.isArray(summarySheet.content) && summarySheet.content.length > 1) {
        result.sheet_da_zong_jie = { ...summarySheet, content: [summarySheet.content[0]] };
      } else {
        result.sheet_da_zong_jie = summarySheet;
      }
    }
    for (var [uid, base] of sheetsOf(tpl)) {
      var baseHeader = base.content[0];
      var ids = new Set(sheetIds(uid, base));
      var matches = ([key, sheet]) => sheetIds(key, sheet).some(id => ids.has(id));
      var targets = sheetsOf(live)
        .filter(matches)
        .filter(([key, sheet]) => key.startsWith('sheet_') && hasMatchingHeader(sheet && sheet.content, baseHeader));
      if (targets.length > 1) throw Error(base.name + '在聊天模板中重名，请先核对表格身份。');
      if (targets.length) sheetIds(...targets[0]).forEach(id => ids.add(id));
      var sources = sheetsOf(data)
        .filter(matches)
        .filter(([, src]) => hasMatchingHeader(src && (src.content || src), baseHeader));
      var target = targets[0] || sources.find(([key]) => key.startsWith('sheet_')) || [uid, base];
      var key = target[0], schema = target[1].content ? target[1] : base;
      var header = schema.content[0];
      if (result[key] || !hasMatchingHeader([header], baseHeader)) {
        key = uid;
        schema = base;
        header = baseHeader;
      }
      var content = [header];
      for (var [, src] of sources) {
        var rows = src.content || src;
        var columns = header.map(h => rows[0].indexOf(h));
        if (columns.includes(-1) || rows[0].length !== header.length) continue;
        var mapped = rows.slice(1).map(row => columns.map(i => row[i]));
        if (!mapped.length) continue;
        if (content.length > 1 && JSON.stringify(content.slice(1)) !== JSON.stringify(mapped)) throw Error(base.name + '存在两份不同进度，未覆盖。');
        content = [header, ...mapped];
      }
      result[key] = { ...schema, uid: key, content };
    }
    return result;
  }
  function sheetByName(data, name) { return Object.values(data).find(s => s?.name === name); }
  function missingSeeds(tpl, snap) {
    var changes = [], rows = snap.byKey.strongholds;
    var codes = new Map(rows.map(r => [r.据点编号, r.据点名称]));
    var [head, ...sites] = sheetByName(tpl, '据点表').content;
    if (sites.length !== 115 || codes.size !== rows.length || snap.byKey.camp.length > 1) throw Error('据点编号或营地记录异常。');
    var fields = (header, row) => Object.fromEntries(header.slice(1).map((h,i) => [h, row[i+1]]));
    for (var row of sites) {
      if (!codes.has(row[2])) changes.push(['据点表', 0, fields(head, row)]);
      else if (codes.get(row[2]) !== row[1]) throw Error('据点编号与名称冲突：' + row[2]);
    }
    if (rows.length + changes.length !== 115) throw Error('据点编号与本卡不符。');
    if (!snap.byKey.camp.length) {
      var [columns, camp] = sheetByName(tpl, '营地表').content;
      changes.push(['营地表', 0, fields(columns, camp)]);
    }
    return changes;
  }
  function checkResult(result, label) {
    if (result === false || result?.ok === false || result?.success === false) {
      throw Error(formatWriteError(result?.message || result?.error || '数据库拒绝写入', label));
    }
  }
  async function refreshDb(api, check) {
    check();
    var res;
    try {
      res = await api.refreshDataAndWorldbook();
    } catch (err) {
      throw Error(formatWriteError(err, '数据库刷新失败，未发送'));
    }
    if (res !== true) throw Error('数据库刷新失败，未发送。');
    check();
  }
  function mergeRows(data, changes) {
    for (var [name, at, fields] of changes) {
      var rows = sheetByName(data, name).content, header = rows[0];
      if (!at) {
        var next = 1 + rows.slice(1).reduce((max,r) => Math.max(max, Number(r[0])), 0);
        if (!Number.isSafeInteger(next)) throw Error(name + '行号异常。');
        at = rows.push(header.map((h,i) => i ? null : next)) - 1;
      }
      for (var [field, value] of Object.entries(fields)) {
        var col = header.indexOf(field);
        if (col < 1) throw Error(name + '缺少列：' + field);
        rows[at][col] = value;
      }
    }
  }
  async function importChanges(api, data, changes, check) {
    mergeRows(data, changes);
    check();
    var writeRes;
    try {
      writeRes = await api.importTableAsJson(JSON.stringify(data));
    } catch (err) {
      throw Error(formatWriteError(err, '整表写入失败'));
    }
    checkResult(writeRes, '整表写入失败');
    await refreshDb(api, check);
    var boot = getBoot(), expected = boot.normalizeSnapshot(data), actual = boot.normalizeSnapshot(await api.exportTableAsJson());
    check();
    var actualOwn = actual.matchedTables !== undefined ? actual.matchedTables : actual.tableCount;
    if (actualOwn !== 20) throw Error('回读表格数不符，请检查表格身份。');
    for (var k of Object.keys(boot.TABLE_SPECS)) {
      var saved = actual.byKey[k], planned = expected.byKey[k];
      if (saved.length !== planned.length || planned.some((r,i) => Object.keys(r).some(h => h !== 'row_id' && String(r[h] ?? '') !== String(saved[i][h] ?? '')))) throw Error(boot.TABLE_SPECS[k].name + '刷新后回读不一致。');
    }
    return actual;
  }
  async function prepareTables(api, check, overwrite, starting) {
    var tpl = getEmbeddedTableTemplate(), boot = getBoot();
    if (!tpl) throw Error('找不到本卡的 20 表模板。');
    var data = readTables(await api.exportTableAsJson());
    check();
    var snap = boot.normalizeSnapshot(data), usedApi = '';
    var own20 = hasOwnCard20Tables(tpl, data);
    var replacedNonOwn = !own20;
    if (replacedNonOwn) {
      var copy = JSON.parse(JSON.stringify(tpl));
      if (api.initGameSession) {
        usedApi = 'initGameSession';
        var initRes;
        try {
          initRes = await api.initGameSession({}, { injectTemplate: true, loadPreset: false, templateData: copy });
        } catch (err) {
          throw Error(formatWriteError(err, '初始化失败'));
        }
        checkResult(initRes, '初始化失败');
      } else if (api.importTemplateFromData) {
        usedApi = 'importTemplateFromData';
        var tplRes;
        try {
          tplRes = await api.importTemplateFromData(copy, { scope: 'chat' });
        } catch (err) {
          throw Error(formatWriteError(err, '模板导入失败'));
        }
        checkResult(tplRes, '模板导入失败');
      } else if (api.importTableAsJson) {
        usedApi = 'importTableAsJson';
        var liveDirect = await readLiveTemplate(api);
        check();
        var aligned = alignToLiveKeys(tpl, tpl, liveDirect, { stripSummaryRows: true });
        if (starting) {
          var alignedSnap = boot.normalizeSnapshot(aligned);
          return {
            ok: true,
            usedApi,
            snapshot: alignedSnap,
            pending: aligned,
            original: snap,
            originalRaw: JSON.stringify(data),
            replacedNonOwn: true
          };
        }
        snap = await importChanges(api, aligned, [], check);
        return { ok: true, usedApi, snapshot: snap, message: '20 表、115 处据点及营地已就绪。' };
      } else throw Error('数据库没有模板导入接口。');
      check();
      if (starting && api.importTableAsJson) {
        await sleepMs(INIT_SETTLE_DELAY_MS);
        check();
      }
      data = readTables(await api.exportTableAsJson());
      snap = boot.normalizeSnapshot(data);
    }
    check();
    if (!hasOwnCard20Tables(tpl, data)) throw Error('初始化后未读到本卡表格。');
    var live = await readLiveTemplate(api);
    check();
    var candidate = alignToLiveKeys(tpl, data, live, { stripSummaryRows: replacedNonOwn });
    var normalized = boot.normalizeSnapshot(candidate);
    var blank = isBlankNewSave(normalized);
    if (!blank && !overwrite) throw Error('已有旅途进度，请先确认重新建档。');
    var seeds = missingSeeds(tpl, normalized);
    var needsTables = snap.tableCount !== 20 || sheetsOf(data).some(([key]) => key.startsWith('sheet_') && !candidate[key]);
    // 建档时将 DDL 补种与开局写入合并为单次整表导入，减少磁盘原子重命名冲突（EPERM）。
    if (starting && blank && api.importTableAsJson) {
      if (seeds.length) mergeRows(candidate, seeds);
      return {
        ok: true,
        usedApi,
        snapshot: boot.normalizeSnapshot(candidate),
        pending: candidate,
        original: snap,
        originalRaw: JSON.stringify(data),
        replacedNonOwn
      };
    }
    if (seeds.length || needsTables) {
      if (!blank) throw Error('旧档表格或据点不完整，不用开局模板迁移旧档。');
      if (api.importTableAsJson && normalized.byKey.protagonist.length) {
        throw Error('该空白档有占位主角，请直接点「开始游戏」一并填写档案。');
      }
      if (api.importTableAsJson) snap = await importChanges(api, candidate, seeds, check);
      else if (!needsTables && api.insertRow) {
        for (var [name,, fields] of seeds) {
          check();
          if (!(await api.insertRow(name, fields) > 0)) throw Error(name + '预置行未写入。');
        }
        if (!starting) await refreshDb(api, check);
        snap = boot.normalizeSnapshot(await api.exportTableAsJson());
      } else throw Error('数据库无法补齐本卡表格。');
    }
    check();
    var snapOwn = snap.matchedTables !== undefined ? snap.matchedTables : snap.tableCount;
    if (snapOwn !== 20 || missingSeeds(tpl, snap).length) throw Error('20 表、115 处据点或营地未完整回读。');
    return { ok: true, usedApi, snapshot: snap, message: '20 表、115 处据点及营地已就绪。' };
  }
  async function initBlankTemplate(api) {
    try {
      if (!api?.exportTableAsJson) throw Error('未连接数据库。');
      return await prepareTables(api, checkSession(api), false);
    } catch (e) { return { ok: false, message: e.message }; }
  }
  async function applyOpeningSetup(api, snapshot, st, hostApi) {
    try {
      var err = validateConfig(st);
      if (err) throw Error(err);
      if (!api?.exportTableAsJson) throw Error('未连接存档，请检查数据库扩展。');
      var check = checkSession(api);
      if (st.confirmOverwrite && snapshot && JSON.stringify(getBoot().normalizeSnapshot(await api.exportTableAsJson()).byKey) !== JSON.stringify(snapshot.byKey)) throw Error('已确认的存档发生变化，请重新核对。');
      check();
      var prepared = await prepareTables(api, check, st.confirmOverwrite, true);
      snapshot = prepared.snapshot;
      check();
      var snapOwn = snapshot.matchedTables !== undefined ? snapshot.matchedTables : snapshot.tableCount;
      if (snapOwn !== 20 || missingSeeds(getEmbeddedTableTemplate(), snapshot).length) throw Error('刷新后据点或营地不完整。');
      if (!isBlankNewSave(snapshot) && !st.confirmOverwrite) throw Error('已有旅途进度，请先确认重新建档。');
      var b = snapshot.byKey, lord = lordAt(st);
      if (st.role === 'admiral' && b.characters.filter(c => lordNames(st.siteCode).includes(cleanStr(c.姓名))).length > 1) throw Error('召唤者已重复登记，请先核对重要角色表。');
      if (b.characters.some(c => (st.role === 'lord' ? lordNames(st.siteCode) : [cleanStr(st.heroName)]).includes(cleanStr(c.姓名)))) {
        throw Error('所选主角已是本档重要角色，请另开新档。');
      }
      if (lord) {
        for (var code of new Set([st.siteCode, ...Object.keys(lord.lands)])) {
          if (b.strongholds.find(r => r.据点编号 === code)?.直属领主 !== getSiteByCode(code).rawLord) throw Error(getSiteByCode(code).name + '的领主与开局不符，请在完整的 867 新档中启程。');
        }
      }
      var changes = buildSetupChanges(snapshot, st);
      // 新档（含补种与外卡覆盖）合并为单次整表写入；本卡老档确认覆盖走逐行提交并可撤回。
      if (api.importTableAsJson && prepared.pending) {
        var data = readTables(await api.exportTableAsJson());
        if (prepared.originalRaw !== undefined && JSON.stringify(data) !== prepared.originalRaw) throw Error('建档期间表格已变化。');
        await importChanges(api, prepared.pending, changes, check);
      } else if (api.updateRow && api.insertRow && api.deleteRow) {
        await findHostGlobal('HmiJourney').commit(api, snapshot, hostApi, changes);
      } else throw Error('当前数据库缺少安全的逐行写入接口。');
      check();
      return { ok: true, count: changes.length, check };
    } catch (e) { return { ok: false, message: e.message }; }
  }

  /* ===== 纯内嵌工作台样式（四边 1px 细边框、克制小圆角、零弹窗、平滑动效、4 主题适配） ===== */
  var WORKBENCH_CSS = [
    '.hmi-op-workbench{--op-bg:#fdfaf3;--op-card:#fffdf9;--op-subtle:rgba(110,84,48,0.06);--op-subtle-2:rgba(110,84,48,0.11);--op-text:#2f261c;--op-sub:#6c5b45;--op-muted:#7a6852;--op-border:rgba(120,92,54,0.24);--op-border-strong:rgba(176,125,28,0.52);--op-gold:#b07d1c;--op-gold-soft:rgba(176,125,28,0.13);--op-gold-grad:linear-gradient(135deg,#c9962c,#946512);--op-gold-fg:#fffdf8;--op-port:#2b5b84;--op-port-soft:rgba(43,91,132,0.12);--op-good-bg:rgba(47,107,41,0.12);--op-good-fg:#2f6b29;--op-warn-bg:rgba(196,108,46,0.14);--op-warn-fg:#9e4910;--op-font-main:"KingHwaOldSong","Songti SC","SimSun",serif;--op-font-fangsong:"ChillHuoFangSong","FangSong","STFangsong",serif;font-family:var(--op-font-main);font-weight:normal;color:var(--op-text);background:var(--op-bg);border:1px solid var(--op-border-strong);border-radius:6px;overflow:hidden;font-size:13px;line-height:1.55;font-variant-numeric:tabular-nums;box-sizing:border-box;width:100%;}',
    '.hmi-op-workbench *,.hmi-op-workbench *::before,.hmi-op-workbench *::after{box-sizing:border-box;}',
    '.hmi-op-workbench button,.hmi-op-workbench input,.hmi-op-workbench select,.hmi-op-workbench textarea{font-family:inherit;}',
    '.hmi-op-workbench[data-theme="dark"]{--op-bg:#1c1813;--op-card:#252019;--op-subtle:rgba(255,255,255,0.045);--op-subtle-2:rgba(255,255,255,0.09);--op-text:#ede2cb;--op-sub:#bda988;--op-muted:#a39175;--op-border:rgba(206,168,88,0.22);--op-border-strong:rgba(214,170,74,0.50);--op-gold:#d6aa4a;--op-gold-soft:rgba(214,170,74,0.16);--op-gold-grad:linear-gradient(135deg,#dfba62,#b1842a);--op-gold-fg:#18120c;--op-port:#6aa4d6;--op-port-soft:rgba(106,164,214,0.16);--op-good-bg:rgba(90,174,84,0.16);--op-good-fg:#9fd695;--op-warn-bg:rgba(220,134,78,0.18);--op-warn-fg:#f0aa78;}',
    '.hmi-op-workbench[data-theme="milk-tea"]{--op-bg:#f8ede3;--op-card:#fcf5ec;--op-subtle:rgba(186,152,126,0.12);--op-subtle-2:rgba(186,152,126,0.22);--op-text:#4e3b31;--op-sub:#7e5f52;--op-muted:#85685b;--op-border:rgba(186,152,126,0.36);--op-border-strong:rgba(184,102,82,0.50);--op-gold:#b86652;--op-gold-soft:rgba(184,102,82,0.14);--op-gold-grad:linear-gradient(135deg,#c5705d,#9d4f3e);--op-gold-fg:#fbf4ec;--op-port:#547677;--op-port-soft:rgba(84,118,119,0.15);}',
    '.hmi-op-workbench[data-theme="sea-salt"]{--op-bg:#f0f5f8;--op-card:#f8fbfd;--op-subtle:rgba(118,146,172,0.10);--op-subtle-2:rgba(118,146,172,0.18);--op-text:#2e4255;--op-sub:#567089;--op-muted:#5f778d;--op-border:rgba(118,146,172,0.30);--op-border-strong:rgba(78,115,150,0.48);--op-gold:#4e7396;--op-gold-soft:rgba(78,115,150,0.14);--op-gold-grad:linear-gradient(135deg,#6289ad,#446686);--op-gold-fg:#f5f9fb;--op-port:#3a6a91;--op-port-soft:rgba(58,106,145,0.15);}',
    '.op-wb-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;background:var(--op-subtle);border-bottom:1px solid var(--op-border);flex-wrap:wrap;}',
    '.op-wb-brand{display:flex;align-items:center;gap:9px;min-width:0;}',
    '.op-crest{width:30px;height:30px;border-radius:4px;border:1px solid var(--op-border-strong);background:var(--op-gold-soft);color:var(--op-gold);display:grid;place-items:center;flex-shrink:0;}',
    '.op-wb-title{font-size:15px;font-weight:700;color:var(--op-text);letter-spacing:0.04em;display:flex;align-items:center;gap:7px;flex-wrap:wrap;}',
    '.op-wb-sub{font-size:11.5px;color:var(--op-sub);}',
    '.op-wb-head-right{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
    '.op-tag{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:3px;font-size:11px;font-weight:700;border:1px solid var(--op-border);background:var(--op-card);color:var(--op-sub);white-space:nowrap;}',
    '.op-tag.is-gold{border-color:var(--op-border-strong);background:var(--op-gold-soft);color:var(--op-gold);}',
    '.op-tag.is-good{border-color:rgba(47,107,41,0.34);background:var(--op-good-bg);color:var(--op-good-fg);}',
    '.op-tag.is-warn{border-color:rgba(196,108,46,0.42);background:var(--op-warn-bg);color:var(--op-warn-fg);}',
    '.op-tag.is-port{border-color:rgba(43,91,132,0.30);background:var(--op-port-soft);color:var(--op-port);}',
    '.op-wb-body{padding:12px 14px;display:flex;flex-direction:column;gap:12px;}',
    '.hmi-op-workbench.is-collapsed .op-wb-body,.hmi-op-workbench.is-collapsed .op-wb-foot{display:none;}',
    '.op-wb-grid{display:grid;grid-template-columns:minmax(0,1.16fr) minmax(0,1fr);gap:12px;align-items:start;}',
    '.op-col-map,.op-col-dossier{display:flex;flex-direction:column;gap:10px;min-width:0;}',
    '.op-card{background:var(--op-card);border:1px solid var(--op-border);border-radius:5px;padding:11px 12px;display:flex;flex-direction:column;gap:9px;min-width:0;}',
    '.op-card-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
    '.op-card-title{font-size:13px;font-weight:700;color:var(--op-text);display:inline-flex;align-items:center;gap:6px;}',
    '.op-muted{font-size:11.5px;color:var(--op-sub);}',
    '.op-bm-bar{display:flex;flex-wrap:wrap;gap:5px;align-items:center;}',
    '.op-pill{padding:4px 9px;border-radius:3px;border:1px solid var(--op-border);background:var(--op-card);color:var(--op-sub);font-size:12px;font-weight:700;cursor:pointer;transition:background 0.16s ease,border-color 0.16s ease,color 0.16s ease,transform 0.14s ease;}',
    '.op-pill:hover{border-color:var(--op-gold);color:var(--op-text);}',
    '.op-pill:active{transform:translateY(1px);}',
    '.op-pill.is-active{background:var(--op-gold-grad);border-color:var(--op-gold);color:var(--op-gold-fg);}',
    '.op-foreword{border:1px solid var(--op-border);border-radius:4px;background:var(--op-subtle);padding:6px 10px;font-size:12px;color:var(--op-sub);}',
    '.op-foreword summary{cursor:pointer;font-weight:700;color:var(--op-text);list-style:none;display:flex;align-items:center;justify-content:space-between;gap:8px;}',
    '.op-foreword summary::-webkit-details-marker{display:none;}',
    '.op-foreword p{margin-top:6px;line-height:1.62;color:var(--op-sub);white-space:pre-line;font-family:var(--op-font-fangsong);}',
    '.op-map-shell{position:relative;border:1px solid var(--op-border-strong);border-radius:5px;overflow:hidden;background:#1a252e;}',
    '.op-map-viewport{position:relative;width:100%;aspect-ratio:2210/1020;overflow:hidden;cursor:grab;user-select:none;touch-action:none;background:radial-gradient(circle at 52% 45%,#283947 0%,#18222c 100%);}',
    '.op-map-viewport.is-dragging{cursor:grabbing;}',
    '.op-map-stage{position:absolute;inset:0;transform-origin:0 0;will-change:transform;transition:transform 0.36s cubic-bezier(0.22,1,0.36,1);}',
    '.op-map-viewport.is-dragging .op-map-stage{transition:none;}',
    '.op-map-svg-bg{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;}',
    '.op-map-img{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;display:block;pointer-events:none;filter:saturate(0.95) contrast(1.03);}',
    '.op-map-veil{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,transparent 58%,rgba(12,10,8,0.28) 100%);pointer-events:none;}',
    '.op-map-hud{position:absolute;top:8px;right:8px;z-index:20;display:flex;align-items:center;gap:4px;padding:3px;border-radius:4px;background:rgba(20,16,12,0.82);border:1px solid rgba(232,190,99,0.34);backdrop-filter:blur(4px);}',
    '.op-map-hud-btn{min-width:26px;height:24px;padding:0 7px;border-radius:3px;border:1px solid rgba(255,244,216,0.20);background:rgba(42,34,24,0.88);color:#f5ebd4;font-size:11.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:border-color 0.14s ease,background 0.14s ease;}',
    '.op-map-hud-btn:hover{border-color:#e8be63;background:rgba(82,62,30,0.92);}',
    '.op-map-hud-btn.is-active{background:#b07d1c;border-color:#f0cc75;color:#1b1308;}',
    '.op-map-zoom-val{font-size:11px;font-weight:700;color:#e6d5b3;padding:0 5px;min-width:36px;text-align:center;}',
    '.op-map-legend{position:absolute;left:8px;bottom:8px;z-index:20;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:3px 8px;border-radius:3px;background:rgba(20,16,12,0.80);border:1px solid rgba(255,244,216,0.22);color:#e9dbc0;font-size:10.5px;pointer-events:none;}',
    '.op-pin{position:absolute;transform:translate(-50%,-50%) scale(var(--op-inv-scale,1));transform-origin:center center;border:none;background:transparent;padding:0;cursor:pointer;width:18px;height:18px;display:grid;place-items:center;z-index:3;transition:opacity 0.18s ease;}',
    '.op-pin.is-hidden{opacity:0;pointer-events:none;}',
    '.op-pin.is-lord{z-index:6;}',
    '.op-pin:hover{z-index:14;}',
    '.op-pin.is-selected{z-index:16;}',
    '.op-pin-dot{width:10px;height:10px;border-radius:50%;border:1.5px solid #fffdf8;box-shadow:0 1px 4px rgba(0,0,0,0.72);transition:transform 0.16s ease,box-shadow 0.16s ease;}',
    '.op-pin.is-lord .op-pin-dot{width:13px;height:13px;border:2px solid #ffe7a8;box-shadow:0 0 0 1px rgba(176,125,28,0.8),0 2px 6px rgba(0,0,0,0.82);}',
    '.op-pin.is-minor .op-pin-dot{width:7px;height:7px;opacity:0.78;}',
    '.op-pin:hover .op-pin-dot{transform:scale(1.26);}',
    '.op-pin.is-selected .op-pin-dot{width:15px;height:15px;border:2px solid #fff5d6;box-shadow:0 0 0 3px rgba(232,190,99,0.78),0 2px 9px rgba(0,0,0,0.90);}',
    '.op-pin.is-selected::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:1.5px solid rgba(242,204,116,0.85);animation:opPinPulse 1.9s ease-out infinite;pointer-events:none;}',
    '@keyframes opPinPulse{0%{transform:scale(0.8);opacity:0.95;}100%{transform:scale(1.9);opacity:0;}}',
    '@keyframes opFadeIn{from{opacity:0;transform:translateY(4px);}to{opacity:1;transform:translateY(0);}}',
    '.op-fade-in{animation:opFadeIn 0.22s ease-out;}',
    '.op-pin-lbl{position:absolute;left:50%;top:100%;transform:translateX(-50%);margin-top:2px;padding:1px 5px;border-radius:2px;font-size:10px;font-weight:700;line-height:1.35;white-space:nowrap;background:rgba(18,15,12,0.86);color:#f7ecd2;border:1px solid rgba(255,244,216,0.28);pointer-events:none;}',
    '.op-pin.is-lord .op-pin-lbl{background:rgba(36,24,10,0.92);color:#ffeaaf;border-color:rgba(232,190,99,0.68);}',
    '.op-pin.pos-top .op-pin-lbl{top:auto;bottom:100%;margin-top:0;margin-bottom:2px;}',
    '.op-pin.pos-left .op-pin-lbl{left:auto;right:100%;top:50%;transform:translateY(-50%);margin-top:0;margin-right:4px;}',
    '.op-pin.pos-right .op-pin-lbl{left:100%;top:50%;transform:translateY(-50%);margin-top:0;margin-left:4px;}',
    '.op-pin.is-dim-lbl .op-pin-lbl{display:none;}',
    '.op-pin.is-dim-lbl:hover .op-pin-lbl,.op-pin.is-selected .op-pin-lbl{display:block;}',
    '.op-pin.is-selected .op-pin-lbl{background:#34230b;color:#fff0bd;border-color:#f0c665;}',
    '.op-roster-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
    '.op-tabs{display:inline-flex;gap:4px;flex-wrap:wrap;}',
    '.op-search-box{flex:1 1 160px;min-width:140px;max-width:240px;}',
    '.op-lord-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;max-height:224px;overflow-y:auto;padding-right:2px;}',
    '.op-lord-card{text-align:left;padding:7px 8px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-bg);color:var(--op-text);cursor:pointer;display:flex;align-items:center;gap:7px;min-width:0;transition:border-color 0.15s ease,background 0.15s ease,transform 0.14s ease;}',
    '.op-lord-card:hover{border-color:var(--op-gold);background:var(--op-subtle);transform:translateY(-1px);}',
    '.op-lord-card.is-selected{border-color:var(--op-gold);background:var(--op-gold-soft);box-shadow:inset 0 0 0 1px var(--op-gold);}',
    '.op-lord-card.is-out-bm{opacity:0.78;}',
    '.op-mini-face{width:34px;height:34px;border-radius:4px;object-fit:cover;object-position:top center;border:1px solid var(--op-border-strong);flex-shrink:0;background:var(--op-subtle);display:grid;place-items:center;font-weight:700;font-size:13px;color:var(--op-gold);}',
    '.op-lord-meta{min-width:0;display:flex;flex-direction:column;gap:1px;}',
    '.op-lord-name{font-size:12.5px;font-weight:700;color:var(--op-text);display:flex;align-items:center;gap:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.op-lord-city{font-size:11px;color:var(--op-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.op-site-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;max-height:224px;overflow-y:auto;padding-right:2px;}',
    '.op-site-item{text-align:left;padding:6px 8px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-bg);color:var(--op-text);cursor:pointer;display:flex;flex-direction:column;gap:2px;transition:border-color 0.14s ease,background 0.14s ease;}',
    '.op-site-item:hover{border-color:var(--op-gold);background:var(--op-subtle);}',
    '.op-site-item.is-selected{border-color:var(--op-gold);background:var(--op-gold-soft);}',
    '.op-site-item-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-weight:700;font-size:12px;}',
    '.op-swatch{width:8px;height:8px;border-radius:2px;flex-shrink:0;display:inline-block;}',
    '.op-role-bar{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}',
    '.op-role-btn{padding:7px 10px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-bg);color:var(--op-sub);font-size:12px;font-weight:700;cursor:pointer;text-align:center;transition:all 0.15s ease;}',
    '.op-role-btn:hover{border-color:var(--op-gold);color:var(--op-text);}',
    '.op-role-btn.is-active{background:var(--op-gold-grad);border-color:var(--op-gold);color:var(--op-gold-fg);}',
    '.op-role-banner{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:7px 10px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-subtle);}',
    '.op-hero-head{display:flex;gap:11px;align-items:flex-start;}',
    '.op-face{width:62px;height:62px;border-radius:4px;object-fit:cover;object-position:top center;border:1px solid var(--op-border-strong);flex-shrink:0;background:var(--op-subtle);display:grid;place-items:center;font-size:22px;font-weight:700;color:var(--op-gold);}',
    '.op-hero-name{font-size:17px;font-weight:700;color:var(--op-text);line-height:1.25;}',
    '.op-badges{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;}',
    '.op-ledger-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}',
    '.op-ledger-cell{padding:6px 8px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-bg);display:flex;flex-direction:column;gap:2px;}',
    '.op-ledger-k{font-size:10.5px;color:var(--op-sub);font-weight:700;}',
    '.op-ledger-v{font-size:12px;color:var(--op-text);font-weight:700;}',
    '.op-prefill-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}',
    '.op-prefill-item{padding:5px 8px;border-radius:3px;border:1px solid var(--op-border);background:var(--op-subtle);font-size:11.5px;display:flex;flex-direction:column;gap:1px;}',
    '.op-prefill-item.is-wide{grid-column:1 / -1;}',
    '.op-prefill-k{font-size:10.5px;color:var(--op-sub);font-weight:700;}',
    '.op-prefill-v{color:var(--op-text);}',
    '.op-lore-box{padding:8px 10px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-subtle);font-size:12px;line-height:1.62;color:var(--op-text);font-family:var(--op-font-fangsong);}',
    '.op-lore-hd{font-size:11px;font-weight:700;color:var(--op-gold);margin-bottom:3px;display:flex;align-items:center;gap:4px;}',
    '.op-input,.op-select,.op-textarea{width:100%;padding:6px 9px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-bg);color:var(--op-text);font-size:12.5px;outline:none;transition:border-color 0.15s ease;}',
    '.op-input:focus,.op-select:focus,.op-textarea:focus{border-color:var(--op-gold);}',
    '.op-textarea{min-height:82px;resize:vertical;line-height:1.58;font-family:var(--op-font-fangsong);}',
    '.op-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;}',
    '.op-field{display:flex;flex-direction:column;gap:3px;min-width:0;}',
    '.op-field.is-wide{grid-column:1 / -1;}',
    '.op-label{font-size:11px;font-weight:700;color:var(--op-sub);display:flex;align-items:center;justify-content:space-between;gap:6px;}',
    '.op-origin-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}',
    '.op-origin-card{text-align:left;padding:7px 9px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-bg);color:var(--op-text);cursor:pointer;display:flex;flex-direction:column;gap:2px;transition:all 0.14s ease;}',
    '.op-origin-card:hover{border-color:var(--op-gold);}',
    '.op-origin-card.is-active{border-color:var(--op-gold);background:var(--op-gold-soft);}',
    '.op-wealth-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}',
    '.op-pilot-box{padding:8px 10px;border-radius:4px;border:1px dashed var(--op-border-strong);background:var(--op-gold-soft);display:flex;align-items:center;justify-content:space-between;gap:10px;}',
    '.op-stats-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}',
    '.op-stat-row{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:4px;border:1px solid var(--op-border);background:var(--op-bg);}',
    '.op-stat-left{display:flex;align-items:center;gap:5px;min-width:0;font-weight:700;font-size:12px;}',
    '.op-stat-left .stat-emblem-ico{width:13px;height:13px;color:var(--op-gold);flex-shrink:0;}',
    '.op-stat-ctrl{display:inline-flex;align-items:center;gap:4px;}',
    '.op-step-num{min-width:22px;text-align:center;font-weight:700;font-size:13px;color:var(--op-text);}',
    '.op-mini-btn{width:22px;height:22px;border-radius:3px;border:1px solid var(--op-border);background:var(--op-card);color:var(--op-text);font-weight:700;cursor:pointer;display:grid;place-items:center;transition:border-color 0.14s ease,background 0.14s ease;}',
    '.op-mini-btn:hover:not(:disabled){border-color:var(--op-gold);background:var(--op-gold-soft);}',
    '.op-mini-btn:disabled{opacity:0.42;cursor:not-allowed;}',
    '.op-fx-chips{display:flex;flex-wrap:wrap;gap:5px;}',
    '.hmi-op-workbench .stat-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:3px;border:1px solid var(--op-border);background:var(--op-subtle);font-size:11px;color:var(--op-text);}',
    '.hmi-op-workbench .stat-emblem-ico{width:12px;height:12px;color:var(--op-gold);flex-shrink:0;}',
    '.hmi-op-workbench .stat-chip-val{color:var(--op-gold);font-weight:700;}',
    '.hmi-op-workbench .stat-chip-delta{font-style:normal;color:var(--op-sub);}',
    '.op-warn-box{padding:8px 10px;border-radius:4px;border:1px solid rgba(196,108,46,0.45);background:var(--op-warn-bg);color:var(--op-warn-fg);font-size:12px;display:flex;align-items:flex-start;gap:8px;}',
    '.op-warn-box label{display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:700;margin-top:4px;}',
    '.op-wb-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 14px;background:var(--op-subtle);border-top:1px solid var(--op-border);}',
    '.op-feedback{font-size:12px;color:var(--op-sub);flex:1 1 220px;min-width:0;}',
    '.op-feedback.is-good{color:var(--op-good-fg);font-weight:700;}',
    '.op-feedback.is-warn{color:var(--op-warn-fg);font-weight:700;}',
    '.op-foot-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;}',
    '.op-btn{padding:6px 12px;border-radius:4px;border:1px solid var(--op-border-strong);background:var(--op-card);color:var(--op-text);font-size:12.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:all 0.15s ease;}',
    '.op-btn:hover:not(:disabled){border-color:var(--op-gold);background:var(--op-gold-soft);}',
    '.op-btn:disabled{opacity:0.55;cursor:not-allowed;}',
    '.op-btn-primary{background:var(--op-gold-grad);border-color:var(--op-gold);color:var(--op-gold-fg);}',
    '.op-btn-primary:hover:not(:disabled){filter:brightness(1.06);background:var(--op-gold-grad);}',
    '.op-link-btn{border:none;background:transparent;color:var(--op-gold);font-size:11.5px;font-weight:700;cursor:pointer;padding:0;text-decoration:underline;}',
    '.hmi-op-workbench :focus-visible{outline:2px solid var(--op-port);outline-offset:1px;}#opMessage{overflow-wrap:anywhere;}',
    '@media (prefers-reduced-motion:reduce){.hmi-op-workbench *,.hmi-op-workbench *::after{animation:none!important;transition:none!important;}}',
    '@media (max-width: 860px){.op-wb-grid{grid-template-columns:1fr;}.op-lord-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}',
    '@media (max-width: 520px){.op-wb-body{padding:10px;}.op-wb-head,.op-wb-foot{padding:9px 10px;}.op-lord-grid,.op-site-list,.op-ledger-grid,.op-prefill-grid,.op-form-grid,.op-origin-grid,.op-stats-grid,.op-wealth-grid{grid-template-columns:1fr;}.op-role-btn{padding:8px 2px;}.op-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr));}.op-stat-row{padding:5px 3px;gap:2px;}.op-stat-left svg{display:none;}.op-stat-ctrl{gap:2px;}.op-foot-actions{width:100%;}.op-foot-actions .op-btn{flex:1 1 auto;justify-content:center;}}'
  ].join('\n');

  function ensureStyleInjected(container, doc) {
    if (!doc) return;
    var rootNode = (container && typeof container.getRootNode === 'function') ? container.getRootNode() : doc;
    var target = (rootNode && rootNode.nodeType === 11) ? rootNode : (doc.head || doc.body || container);
    if (!target || typeof target.querySelector !== 'function') return;
    if (target.querySelector('#hmi-opening-workbench-style')) return;
    var styleEl = doc.createElement('style');
    styleEl.id = 'hmi-opening-workbench-style';
    styleEl.textContent = WORKBENCH_CSS;
    target.appendChild(styleEl);
  }

  function buildFallbackSvgMap() {
    return '<svg class="op-map-svg-bg" viewBox="0 0 2210 1020" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="opSeaGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e2d38"/><stop offset="55%" stop-color="#182530"/><stop offset="100%" stop-color="#131e28"/></linearGradient>' +
      '<linearGradient id="opLandGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3a3428" stop-opacity="0.88"/><stop offset="100%" stop-color="#2c261d" stop-opacity="0.84"/></linearGradient></defs>' +
      '<rect width="2210" height="1020" fill="url(#opSeaGrad)"/>' +
      '<g fill="url(#opLandGrad)" stroke="rgba(232,202,138,0.24)" stroke-width="1.4">' +
        '<path d="M95 290 L215 215 L360 185 L520 140 L760 135 L1080 155 L1460 150 L1830 175 L1995 280 L1960 445 L1865 585 L1765 650 L1650 675 L1555 745 L1445 775 L1335 720 L1210 740 L1115 620 L1020 675 L880 715 L775 615 L685 520 L580 515 L455 560 L330 505 L210 530 L125 460 Z"/>' +
        '<path d="M165 610 L390 595 L615 635 L730 745 L770 925 L590 960 L355 950 L165 835 Z"/>' +
        '<path d="M1965 340 L2050 315 L2115 390 L2080 485 L1995 510 L1955 445 Z"/>' +
      '</g>' +
      '<g stroke="rgba(232,202,138,0.11)" stroke-width="1.1" fill="none">' +
        '<line x1="0" y1="255" x2="2210" y2="255"/><line x1="0" y1="510" x2="2210" y2="510"/><line x1="0" y1="765" x2="2210" y2="765"/>' +
        '<line x1="442" y1="0" x2="442" y2="1020"/><line x1="884" y1="0" x2="884" y2="1020"/><line x1="1326" y1="0" x2="1326" y2="1020"/><line x1="1768" y1="0" x2="1768" y2="1020"/>' +
      '</g>' +
      '<path d="M120 340 Q320 260 540 330 T980 390 T1489 390 T1920 440" fill="none" stroke="rgba(232,190,99,0.24)" stroke-width="2" stroke-dasharray="7 7"/>' +
      '<path d="M640 520 Q960 660 1320 790 T1780 650" fill="none" stroke="rgba(122,182,224,0.22)" stroke-width="2" stroke-dasharray="6 6"/>' +
    '</svg>';
  }

  function faceHtml(site, name, cls) {
    var src = site ? getPortraitDataUrl(site.portrait) : '';
    var c = cls || 'op-face';
    if (src) return '<img class="' + c + '" alt="' + esc(name) + '" src="' + src + '">';
    return '<span aria-hidden="true" class="' + c + '">' + esc(cleanStr(name).slice(0, 1) || '舰') + '</span>';
  }

  function findAncestorAttr(startEl, rootEl, attrName) {
    var cur = startEl;
    while (cur && cur !== rootEl) {
      if (typeof cur.getAttribute === 'function') {
        var val = cur.getAttribute(attrName);
        if (val !== null && val !== '') return { el: cur, val: val };
      }
      cur = cur.parentNode;
    }
    return null;
  }

  /* ===== 持久化外壳内嵌工作台（零弹窗 · 地图与底部按钮只创建一次） ===== */
  function mountInline(container, opts) {
    opts = opts || {};
    if (!container) return null;
    var doc = opts.doc || container.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return null;
    ensureStyleInjected(container, doc);

    var st = opts.state || runtime.state || createDefaultState('lord');
    runtime.state = st;

    var getApiFn = typeof opts.getApi === 'function'
      ? opts.getApi
      : function () {
          if (runtime.hostApi && typeof runtime.hostApi.getApi === 'function') return runtime.hostApi.getApi();
          return findHostGlobal('AutoCardUpdaterAPI');
        };
    var getSnapshotFn = typeof opts.getSnapshot === 'function'
      ? opts.getSnapshot
      : function () {
          if (runtime.hostApi && typeof runtime.hostApi.getLatestSnapshot === 'function') return runtime.hostApi.getLatestSnapshot();
          var apiObj = getApiFn();
          if (apiObj && typeof apiObj.exportTableAsJson === 'function') {
            try { return getBoot().normalizeSnapshot(apiObj.exportTableAsJson()); } catch (e) {}
          }
          return null;
        };
    var confirmedSave = null;
    function matchesConfirmation(snap) {
      return confirmedSave && snap && confirmedSave.chatId === getApiFn()?.getTableHistoryContext?.()?.chatId &&
        confirmedSave.summary === snap.hasSummary && confirmedSave.rows === JSON.stringify(snap.byKey);
    }
    var lastFilled = '';
    function tavernInput() {
      var win = doc.defaultView || global, target = doc;
      for (var level = 0; level < 4 && !target.getElementById('send_textarea'); level++) {
        if (!win.parent || win.parent === win) break;
        win = win.parent;
        target = win.document;
      }
      var input = target.getElementById('send_textarea');
      if (input && input.value.trim() && input.value !== lastFilled) throw Error('酒馆输入框有未发送的文字，请先保存或清空。');
      return { win, target, input };
    }
    function sendToTavern(text, send, check) {
      var { win, target, input } = tavernInput();
      if (!input) throw Error('未找到酒馆输入框，请展开开局设定复制。');
      var setter = win.HTMLTextAreaElement && Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value')?.set;
      if (setter) setter.call(input, text);
      else input.value = text;
      for (var type of ['input', 'change']) input.dispatchEvent(win.Event ? new win.Event(type, { bubbles: true }) : { type, target: input });
      lastFilled = text;
      if (!send) return false;
      check();
      var button = target.getElementById('send_but');
      if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return false;
      if (input.value !== text) throw Error('输入内容有变化，未发送。');
      button.click();
      return true;
    }
    var notifyToast = function (msg, tone) {
      if (typeof opts.showToast === 'function') { opts.showToast(msg, tone); return; }
      if (runtime.hostApi && typeof runtime.hostApi.showToast === 'function') runtime.hostApi.showToast(msg, tone);
    };
    var refreshHost = function () {
      if (typeof opts.refreshHost === 'function') return Promise.resolve(opts.refreshHost()).catch(function () {});
      if (runtime.hostApi && typeof runtime.hostApi.refresh === 'function') return Promise.resolve(runtime.hostApi.refresh()).catch(function () {});
      var mount = findHostGlobal('__HMI_STATUS_MOUNT__');
      if (mount && typeof mount.refresh === 'function') { try { mount.refresh(); } catch (e) {} }
      return Promise.resolve();
    };

    var theme = opts.theme || (runtime.hostApi && typeof runtime.hostApi.getTheme === 'function' ? runtime.hostApi.getTheme() : 'light') || 'light';
    var collapsed = !!opts.startCollapsed;
    var sites = getSiteList();
    var terrainUrl = getTerrainDataUrl();

    var wb = doc.createElement('div');
    wb.className = 'hmi-op-workbench' + (collapsed ? ' is-collapsed' : '');
    wb.setAttribute('data-theme', theme);
    wb.setAttribute('data-hmi-opening-workbench', '1');

    var pinsHtml = '';
    for (var pi = 0; pi < sites.length; pi += 1) {
      var s = sites[pi];
      if (!s.xy || s.xy.length < 2) continue;
      var leftPct = ((s.xy[0] / MAP_W) * 100).toFixed(3);
      var topPct = ((s.xy[1] / MAP_H) * 100).toFixed(3);
      var isLordSite = !!LORDS[s.code];
      var isFeatured = !!FEATURED_SET[s.code];
      var lpos = PIN_LABEL_POS[s.code] ? (' pos-' + PIN_LABEL_POS[s.code]) : '';
      var cls = 'op-pin' + lpos + (isLordSite ? ' is-lord' : (isFeatured ? '' : ' is-minor'));
      var lblText = isLordSite ? ('★ ' + s.name + '·' + LORDS[s.code].name) : s.name;
      pinsHtml += '<button type="button" class="' + cls + '" data-op-site="' + esc(s.code) + '" style="left:' + leftPct + '%;top:' + topPct + '%;" title="' + esc(s.name + (isLordSite ? (' · 舰娘领主 ' + LORDS[s.code].name) : (s.realm ? (' · ' + s.realm) : ''))) + '">' +
        '<span class="op-pin-dot" style="background:' + esc(s.color || '#d6aa4a') + ';"></span>' +
        '<span class="op-pin-lbl">' + esc(lblText) + '</span>' +
      '</button>';
    }

    var closeOrCollapseBtn = opts.collapsible
      ? '<button type="button" class="op-btn" id="opCollapseBtn" data-op-action="toggle-collapse">' + (collapsed ? '展开工作台 ▾' : '收起工作台 ▴') + '</button>'
      : (opts.showClose ? '<button type="button" class="op-btn" id="opCloseDockBtn" data-op-action="close-dock">收起启程面板 ▴</button>' : '');

    wb.innerHTML =
      '<div class="op-wb-head">' +
        '<div class="op-wb-brand">' +
          '<span class="op-crest">' + COMPASS_ICO + '</span>' +
          '<div>' +
            '<div class="op-wb-title">867 启程罗盘 <span class="op-tag is-gold" id="opSelectionTag"></span></div>' +
            '<div class="op-wb-sub">在舆图上选定起点，再选择你要扮演的人。</div>' +
          '</div>' +
        '</div>' +
        '<div class="op-wb-head-right">' +
          '<span class="op-tag" id="opSaveBadge">检测存档中…</span>' +
          closeOrCollapseBtn +
        '</div>' +
      '</div>' +
      '<div class="op-wb-body">' +
        '<div class="op-wb-grid">' +
          '<div class="op-col-map">' +
            '<div class="op-card">' +
              '<div class="op-bm-bar" id="opBookmarkBar"></div>' +
              '<div id="opForewordSlot"></div>' +
              '<div class="op-map-shell">' +
                '<div class="op-map-hud">' +
                  '<button type="button" class="op-map-hud-btn" id="opZoomOut" data-op-map="zoom-out" title="缩小">−</button>' +
                  '<span class="op-map-zoom-val" id="opZoomVal">1.0×</span>' +
                  '<button type="button" class="op-map-hud-btn" id="opZoomIn" data-op-map="zoom-in" title="放大">+</button>' +
                  '<button type="button" class="op-map-hud-btn" id="opZoomReset" data-op-map="zoom-reset" title="复位镜头">复位</button>' +
                  '<button type="button" class="op-map-hud-btn" id="opDensityBtn" data-op-map="toggle-density" title="切换重点据点/全部115城">全城</button>' +
                '</div>' +
                '<div class="op-map-viewport" id="opMapViewport">' +
                  '<div class="op-map-stage" id="opMapStage">' +
                    buildFallbackSvgMap() +
                    (terrainUrl ? ('<img class="op-map-img" id="opMapImg" src="' + terrainUrl + '" alt="867 旧大陆地形图" draggable="false">') : '') +
                    '<div class="op-map-veil"></div>' +
                    pinsHtml +
                  '</div>' +
                '</div>' +
                '<div class="op-map-legend"><span>★ 12 位舰娘领主</span><span>● 103 处各地据点</span><span>拖拽平移 · 滚轮缩放</span></div>' +
              '</div>' +
            '</div>' +
            '<div class="op-card">' +
              '<div class="op-roster-hd">' +
                '<div class="op-tabs" id="opRosterTabs">' +
                  '<button type="button" class="op-pill is-active" data-op-roster="lords">十二舰娘领主 (12)</button>' +
                  '<button type="button" class="op-pill" data-op-roster="sites">全图据点 (' + sites.length + ')</button>' +
                '</div>' +
                '<div class="op-search-box"><input type="text" class="op-input" id="opSiteSearch" data-op-field="search" placeholder="检索城名、领主或势力…" value="' + esc(st.search || '') + '"></div>' +
              '</div>' +
              '<div id="opRosterBody"></div>' +
            '</div>' +
          '</div>' +
          '<div class="op-col-dossier" id="opDossierBody"></div>' +
        '</div>' +
      '</div>' +
      '<div class="op-wb-foot">' +
        '<div class="op-feedback" id="opFeedback">开始游戏将先建档，再发送开局设定。</div>' +
        '<div class="op-foot-actions">' +
          '<button type="button" class="op-btn" id="importTemplateButton">仅初始化表格</button>' +
          '<button type="button" class="op-btn" id="fillDraftOnlyButton">仅填入设定</button>' +
          '<button type="button" class="op-btn op-btn-primary start-btn" id="startButton">开始游戏</button>' +
        '</div>' +
      '</div>';

    container.innerHTML = '';
    container.appendChild(wb);

    var elSelTag = wb.querySelector('#opSelectionTag');
    var elSaveBadge = wb.querySelector('#opSaveBadge');
    var elCollapseBtn = wb.querySelector('#opCollapseBtn');
    var elBookmarkBar = wb.querySelector('#opBookmarkBar');
    var elForewordSlot = wb.querySelector('#opForewordSlot');
    var elViewport = wb.querySelector('#opMapViewport');
    var elStage = wb.querySelector('#opMapStage');
    var elZoomVal = wb.querySelector('#opZoomVal');
    var elDensityBtn = wb.querySelector('#opDensityBtn');
    var elRosterTabs = wb.querySelector('#opRosterTabs');
    var elSiteSearch = wb.querySelector('#opSiteSearch');
    var elRosterBody = wb.querySelector('#opRosterBody');
    var elDossierBody = wb.querySelector('#opDossierBody');
    var elFeedback = wb.querySelector('#opFeedback');
    var btnImport = wb.querySelector('#importTemplateButton');
    var btnDraftOnly = wb.querySelector('#fillDraftOnlyButton');
    var btnStart = wb.querySelector('#startButton');
    var allPinEls = elStage ? Array.prototype.slice.call(elStage.querySelectorAll('.op-pin')) : [];

    var camState = { scale: 1, tx: 0, ty: 0 };
    var dragState = null;
    var suppressNextClick = false;

    function getViewportSize() {
      var w = (elViewport && elViewport.clientWidth) || 640;
      var h = (elViewport && elViewport.clientHeight) || Math.round(w * MAP_H / MAP_W);
      return { w: Math.max(100, w), h: Math.max(60, h) };
    }

    function clampCamera(scale, tx, ty) {
      var sz = getViewportSize();
      var s = clamp(scale, 1, 5);
      var minTx = sz.w * (1 - s);
      var minTy = sz.h * (1 - s);
      return { scale: s, tx: clamp(tx, minTx, 0), ty: clamp(ty, minTy, 0) };
    }

    function applyCamera() {
      camState = clampCamera(camState.scale, camState.tx, camState.ty);
      if (elStage) {
        elStage.style.transform = 'translate3d(' + camState.tx.toFixed(1) + 'px,' + camState.ty.toFixed(1) + 'px,0) scale(' + camState.scale.toFixed(3) + ')';
        var inv = (1 / Math.pow(camState.scale, 0.78)).toFixed(3);
        if (elStage.style && typeof elStage.style.setProperty === 'function') {
          elStage.style.setProperty('--op-inv-scale', inv);
        }
      }
      if (elZoomVal) elZoomVal.textContent = camState.scale.toFixed(1) + '×';
      updateMapPins();
    }

    function fitCameraToRect(rect) {
      var sz = getViewportSize();
      var r = rect || BOOKMARK_CAMERAS.all;
      var scale = clamp(Math.min(MAP_W / r.w, MAP_H / r.h), 1, 4.2);
      var cxNorm = (r.x0 + r.w / 2) / MAP_W;
      var cyNorm = (r.y0 + r.h / 2) / MAP_H;
      camState.scale = scale;
      camState.tx = sz.w * 0.5 - cxNorm * sz.w * scale;
      camState.ty = sz.h * 0.5 - cyNorm * sz.h * scale;
      applyCamera();
    }

    function focusSiteOnMap(code, minZoom) {
      var site = null;
      try { site = getSiteByCode(code); } catch (e) { return; }
      if (!site || !site.xy) return;
      var sz = getViewportSize();
      var targetScale = Math.max(camState.scale, minZoom || 2.15);
      var nx = site.xy[0] / MAP_W;
      var ny = site.xy[1] / MAP_H;
      camState.scale = clamp(targetScale, 1, 5);
      camState.tx = sz.w * 0.5 - nx * sz.w * camState.scale;
      camState.ty = sz.h * 0.5 - ny * sz.h * camState.scale;
      applyCamera();
    }

    function zoomAroundCenter(factor) {
      var sz = getViewportSize();
      var cx = sz.w * 0.5;
      var cy = sz.h * 0.5;
      var nextScale = clamp(camState.scale * factor, 1, 5);
      var ratio = nextScale / camState.scale;
      camState.tx = cx - (cx - camState.tx) * ratio;
      camState.ty = cy - (cy - camState.ty) * ratio;
      camState.scale = nextScale;
      applyCamera();
    }

    function setFeedback(msg, tone) {
      if (!elFeedback) return;
      elFeedback.textContent = msg || '';
      elFeedback.className = 'op-feedback' + (tone === 'good' ? ' is-good' : (tone === 'warn' ? ' is-warn' : ''));
    }

    function inspectSaveStatus() {
      var apiObj = getApiFn();
      var raw = null;
      if (apiObj && typeof apiObj.exportTableAsJson === 'function') {
        try { raw = apiObj.exportTableAsJson(); } catch (e) { raw = null; }
      }
      var snap = raw ? getBoot().normalizeSnapshot(raw) : getSnapshotFn();
      var tpl = getEmbeddedTableTemplate();
      var own20 = false;
      if (raw && tpl) {
        try { own20 = hasOwnCard20Tables(tpl, readTables(raw)); } catch (e) { own20 = false; }
      } else if (snap) {
        own20 = snap.matchedTables !== undefined ? snap.matchedTables === 20 : snap.tableCount === 20;
      }
      var tableCount = snap ? snap.tableCount : 0;
      var existing = own20 && !isBlankNewSave(snap);
      var pending = !own20;
      if (elSaveBadge) {
        if (pending) {
          elSaveBadge.textContent = tableCount > 0 ? '待覆盖初始化（20 表）' : '待建档';
          elSaveBadge.className = 'op-tag is-warn';
        } else if (existing) {
          elSaveBadge.textContent = '已有旅途进度（20 表）';
          elSaveBadge.className = 'op-tag is-port';
        } else {
          elSaveBadge.textContent = '新档';
          elSaveBadge.className = 'op-tag is-good';
        }
      }
      return { snap: snap, tableCount: tableCount, own20: own20, existing: existing };
    }

    function updateMapPins() {
      var activeBm = BOOKMARKS[0];
      for (var i = 0; i < BOOKMARKS.length; i += 1) {
        if (BOOKMARKS[i].id === st.bookmarkId) { activeBm = BOOKMARKS[i]; break; }
      }
      var showAllPins = st.mapDensity === 'all' || camState.scale >= 2.2 || activeBm.id === 'all';
      if (elDensityBtn) {
        elDensityBtn.classList.toggle('is-active', st.mapDensity === 'all');
        elDensityBtn.textContent = st.mapDensity === 'all' ? '全城 ✓' : '全城';
      }
      for (var p = 0; p < allPinEls.length; p += 1) {
        var pin = allPinEls[p];
        var code = pin.getAttribute('data-op-site');
        var isSel = code === st.siteCode;
        var isLord = !!LORDS[code];
        var isFeat = !!FEATURED_SET[code];
        var inBm = activeBm.id === 'all' || activeBm.codes.indexOf(code) !== -1;
        var visible = isSel || isLord || isFeat || showAllPins;
        pin.classList.toggle('is-selected', isSel);
        pin.classList.toggle('is-hidden', !visible);
        var showLabel = isSel || (isLord && (inBm || activeBm.id === 'all' || camState.scale >= 1.7)) || (isFeat && inBm && camState.scale >= 1.35) || (camState.scale >= 3.0 && visible);
        pin.classList.toggle('is-dim-lbl', !showLabel);
      }
    }

    function renderBookmarksAndForeword() {
      var activeBm = BOOKMARKS[0];
      for (var i = 0; i < BOOKMARKS.length; i += 1) {
        if (BOOKMARKS[i].id === st.bookmarkId) { activeBm = BOOKMARKS[i]; break; }
      }
      if (elBookmarkBar) {
        elBookmarkBar.innerHTML = BOOKMARKS.map(function (bm) {
          return '<button type="button" class="op-pill' + (bm.id === activeBm.id ? ' is-active' : '') + '" data-op-bm="' + esc(bm.id) + '">' + esc(bm.label) + '</button>';
        }).join('');
      }
      if (elForewordSlot) {
        elForewordSlot.innerHTML = activeBm.epigraph
          ? '<details class="op-foreword"><summary><span>' + esc(activeBm.label) + ' · 时代卷首</span><span class="op-muted">展开 / 收起</span></summary><p>' + esc(activeBm.epigraph) + '</p></details>'
          : '';
      }
    }

    function renderRoster() {
      if (elRosterTabs) {
        var tabBtns = elRosterTabs.querySelectorAll('[data-op-roster]');
        for (var t = 0; t < tabBtns.length; t += 1) {
          tabBtns[t].classList.toggle('is-active', tabBtns[t].getAttribute('data-op-roster') === st.rosterTab);
        }
      }
      if (!elRosterBody) return;
      var q = cleanStr(st.search).toLowerCase();
      if (st.rosterTab === 'lords') {
        var activeBm = BOOKMARKS[0];
        for (var b = 0; b < BOOKMARKS.length; b += 1) {
          if (BOOKMARKS[b].id === st.bookmarkId) { activeBm = BOOKMARKS[b]; break; }
        }
        var list = LORD_CODES.filter(function (code) {
          if (!q) return true;
          var ld = LORDS[code];
          var si = getSiteByCode(code);
          return [ld.name, ld.title, si.name, si.realm, getMajorRegion(si)].join(' ').toLowerCase().indexOf(q) !== -1;
        });
        list.sort(function (a, c) {
          var aIn = activeBm.id === 'all' || activeBm.codes.indexOf(a) !== -1 ? 0 : 1;
          var cIn = activeBm.id === 'all' || activeBm.codes.indexOf(c) !== -1 ? 0 : 1;
          return aIn - cIn;
        });
        if (!list.length) {
          elRosterBody.innerHTML = '<div class="op-muted">未检索到匹配的舰娘领主，可切换至「全图据点」检索全部 ' + sites.length + ' 城。</div>';
          return;
        }
        elRosterBody.innerHTML = '<div class="op-lord-grid">' + list.map(function (code) {
          var ld = LORDS[code];
          var si = getSiteByCode(code);
          var isSel = st.role !== 'adventurer' && st.siteCode === code;
          var inBm = activeBm.id === 'all' || activeBm.codes.indexOf(code) !== -1;
          return '<button type="button" class="op-lord-card' + (isSel ? ' is-selected' : '') + (!inBm ? ' is-out-bm' : '') + '" data-op-lord="' + esc(code) + '">' +
            faceHtml(si, ld.name, 'op-mini-face') +
            '<div class="op-lord-meta">' +
              '<div class="op-lord-name"><span class="op-swatch" style="background:' + esc(si.color || '#d6aa4a') + ';"></span>' + esc(ld.name) + '</div>' +
              '<div class="op-lord-city">' + esc(si.name + ' · ' + (si.realm || getMajorRegion(si))) + '</div>' +
            '</div>' +
          '</button>';
        }).join('') + '</div>';
      } else {
        var activeBm2 = BOOKMARKS[0];
        for (var b2 = 0; b2 < BOOKMARKS.length; b2 += 1) {
          if (BOOKMARKS[b2].id === st.bookmarkId) { activeBm2 = BOOKMARKS[b2]; break; }
        }
        var filtered = sites.filter(function (s) {
          if (q) {
            var hay = [s.name, s.realm, s.shipgirl, s.gov, s.culture, s.troop, getMajorRegion(s)].join(' ').toLowerCase();
            return hay.indexOf(q) !== -1;
          }
          if (activeBm2.id === 'all') return true;
          return activeBm2.codes.indexOf(s.code) !== -1;
        });
        if (!filtered.length) {
          elRosterBody.innerHTML = '<div class="op-muted">当前检索无匹配据点。</div>';
          return;
        }
        elRosterBody.innerHTML = '<div class="op-site-list">' + filtered.map(function (s) {
          var isSel = s.code === st.siteCode;
          var ld = LORDS[s.code];
          return '<button type="button" class="op-site-item' + (isSel ? ' is-selected' : '') + '" data-op-site="' + esc(s.code) + '">' +
            '<div class="op-site-item-top">' +
              '<span><span class="op-swatch" style="background:' + esc(s.color || '#d6aa4a') + ';margin-right:5px;"></span>' + esc(s.name) + '</span>' +
              (ld ? '<span class="op-tag is-gold">★ ' + esc(ld.name) + '</span>' : '<span class="op-muted">' + esc(s.realm || getMajorRegion(s)) + '</span>') +
            '</div>' +
            '<div class="op-muted">' + esc([s.gov, '繁荣 ' + s.pros, s.troop].filter(Boolean).join(' · ')) + '</div>' +
          '</button>';
        }).join('') + '</div>';
      }
    }

    function renderSixStatSection() {
      var strat = getEngine();
      var rem = computeRemainingPoints(st.stats);
      var lord = lordAt(st);
      var rowsHtml = SIX_STATS.map(function (name) {
        var val = toInt(st.stats[name], STAT_BASE);
        var ico = (strat && strat.SIX_STAT_ICONS && strat.SIX_STAT_ICONS[name]) || '';
        var decDis = val <= STAT_MIN ? ' disabled' : '';
        var incDis = (val >= STAT_MAX || rem <= 0) ? ' disabled' : '';
        return '<div class="op-stat-row">' +
          '<div class="op-stat-left">' + ico + '<span>' + esc(name) + '</span></div>' +
          '<div class="op-stat-ctrl">' +
            '<button type="button" class="op-mini-btn" data-op-stat="' + esc(name) + '" data-op-delta="-1"' + decDis + '>−</button>' +
            '<span class="op-step-num">' + val + '</span>' +
            '<button type="button" class="op-mini-btn" data-op-stat="' + esc(name) + '" data-op-delta="1"' + incDis + '>+</button>' +
          '</div>' +
        '</div>';
      }).join('');
      return '<div class="op-card">' +
        '<div class="op-card-hd">' +
          '<div class="op-card-title">' + SPARK_ICO + 'CK3 六维配点</div>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<span class="op-tag' + (rem < 0 ? ' is-warn' : ' is-gold') + '">余点 ' + rem + ' / ' + FREE_POINTS + '</span>' +
            '<button type="button" class="op-link-btn" data-op-action="reset-stats">' + (st.role === 'admiral' ? '还原提督六维' : lord ? '还原领主六维' : '还原出身六维') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="op-stats-grid">' + rowsHtml + '</div>' +
        buildSixStatPreviewHtml(st.stats) +
      '</div>';
    }

    function renderDossier() {
      var saveInfo = inspectSaveStatus();
      var site = getSiteByCode(st.siteCode);
      var lord = lordAt(st);
      var siteLord = LORDS[st.siteCode] || null;

      var admiral = st.role === 'admiral';
      if (elSelTag) elSelTag.textContent = (admiral ? admiralTitle(st) + ' · ' : lord ? '' : '冒险者 · ') + cleanStr(st.heroName) + ' · ' + site.name;
      if (!elDossierBody) return;
      var html = '';

      if (siteLord) {
        html += '<div class="op-role-bar">' + [['lord','扮演' + siteLord.name],['admiral','受召提督'],['adventurer','无地冒险者']].map(function (pair) {
          return '<button type="button" class="op-role-btn' + (st.role === pair[0] ? ' is-active' : '') + '" aria-pressed="' + (st.role === pair[0]) + '" data-op-role="' + pair[0] + '">' + esc(pair[1]) + '</button>';
        }).join('') + '</div>';
      } else {
        var backLordCode = (st.lastLordCode && LORDS[st.lastLordCode]) ? st.lastLordCode : 's_jinchang';
        var backLord = LORDS[backLordCode];
        html += '<div class="op-role-banner">' +
          '<span><strong>无地冒险者起点</strong> · ' + esc(site.name) + '（' + esc(site.realm || getMajorRegion(site)) + '）</span>' +
          '<button type="button" class="op-pill" data-op-lord="' + esc(backLordCode) + '">切回领主：' + esc(backLord.name) + '</button>' +
        '</div>';
      }

      if (lord) {
        var plan = lordPlan(st);
        var landList = plan.domains.map(function (d) { return d['领地名'] + '（' + ['村庄','村镇','城市','都会','大都市'][d['领地规模']-1] + '）'; }).join('、') || '暂无直辖（平安京由藤原良房掌政）';
        var bio = getLordBio(lord);
        var proj = getLordProjectDesc(lord);
        if (admiral) {
          html += '<div class="op-card op-fade-in"><div class="op-card-hd"><strong class="op-card-title">' + ANCHOR_ICO + ' 你的提督档案</strong><div class="op-tabs">' + ['男','女'].map(function (gender) {
            return '<button type="button" class="op-pill' + (gender === st.gender ? ' is-active' : '') + '" data-op-gender="' + gender + '" aria-pressed="' + (gender === st.gender) + '">' + gender + '提督</button>';
          }).join('') + '</div></div><div class="op-form-grid">' +
            '<label class="op-field"><span class="op-label">姓名</span><input class="op-input" maxlength="16" data-op-field="heroName" value="' + esc(st.heroName) + '"></label>' +
            '<label class="op-field"><span class="op-label">年龄</span><input type="number" min="14" max="80" class="op-input" data-op-field="age" value="' + esc(st.age) + '"></label>' +
            '<label class="op-field is-wide"><span class="op-label">外貌特征</span><input class="op-input" maxlength="60" data-op-field="appearance" value="' + esc(st.appearance) + '"></label>' +
          '</div></div>';
        }
        html += '<div class="op-card op-fade-in">' +
          '<div class="op-hero-head">' +
            faceHtml(site, lord.name, 'op-face') +
            '<div style="min-width:0;flex:1;">' +
              '<div class="op-muted">' + esc((admiral ? '召唤者 · ' : '') + lord.title) + '</div>' +
              '<div class="op-hero-name">' + esc(lord.name) + '</div>' +
              '<div class="op-badges">' +
                '<span class="op-tag is-gold">' + MAP_PIN_ICO + esc(site.name) + '</span>' +
                '<span class="op-tag">' + esc((site.realm || getMajorRegion(site)) + ' · ' + site.gov) + '</span>' +
                '<span class="op-tag is-port">女</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="op-ledger-grid">' +
            '<div class="op-ledger-cell"><span class="op-ledger-k">' + (admiral ? '受托协理' : '直辖领地') + '</span><span class="op-ledger-v">' + esc(landList) + '</span></div>' +
            '<div class="op-ledger-cell"><span class="op-ledger-k">常备军籍</span><span class="op-ledger-v">' + esc(armyText(lord)) + '</span></div>' +
            '<div class="op-ledger-cell"><span class="op-ledger-k">起始金币与月税</span><span class="op-ledger-v">' + lord.gold + ' 金　·　+' + plan.income + ' 金/月</span></div>' +
            '<div class="op-ledger-cell"><span class="op-ledger-k">驻地行营与宗旨</span><span class="op-ledger-v">' + esc(st.campName + ' · ' + st.purpose) + '</span></div>' +
          '</div>' +
          (admiral ? '<div class="op-muted">' + esc(lord.name) + '仍任原职并领兵，你受托协理军政。</div>' : '<div class="op-prefill-grid">' +
            '<div class="op-prefill-item"><span class="op-prefill-k">预填身份</span><span class="op-prefill-v">' + esc(st.identity) + '</span></div>' +
            '<div class="op-prefill-item"><span class="op-prefill-k">专长与信物</span><span class="op-prefill-v">' + esc(lord.skills.join(' / ') + (lord.item ? (' · ' + lord.item[0]) : '')) + '</span></div>' +
            '<div class="op-prefill-item is-wide"><span class="op-prefill-k">预填外貌</span><span class="op-prefill-v">' + esc(st.appearance) + '</span></div>' +
          '</div>') +
          (bio && !admiral ? ('<div class="op-lore-box"><div class="op-lore-hd">' + ANCHOR_ICO + ' 势力志略</div>' + esc(bio) + '</div>') : '') +
          (proj ? ('<details class="op-foreword"><summary><span>大型工程与志向</span><span class="op-muted">展开 / 收起</span></summary><p>' + esc(proj) + '</p></details>') : '') +
        '</div>';
      } else {
        var origin = getOriginById(st.originId);
        html += '<div class="op-card op-fade-in">' +
          '<div class="op-card-hd">' +
            '<div class="op-card-title">' + MAP_PIN_ICO + esc(site.name) + ' · 无地冒险者档案</div>' +
            '<div class="op-badges" style="margin-top:0;">' +
              '<span class="op-tag">' + esc(site.realm || getMajorRegion(site)) + '</span>' +
              '<span class="op-tag">繁荣 ' + esc(site.pros) + '</span>' +
              (site.troop ? ('<span class="op-tag is-port">特产兵种：' + esc(site.troop) + '</span>') : '') +
            '</div>' +
          '</div>' +
          (site.note ? ('<div class="op-muted" style="line-height:1.58;">' + esc(site.note) + '</div>') : '') +
          (site.code === 's_jinchang' ? ('<div class="op-pilot-box"><div><div style="font-weight:700;font-size:12.5px;">河西归义军客卿试点</div><div class="op-muted">于瓜州城西起营，附带瓜州直辖试算、铁鹞子两队与选锋精锐一队</div></div><button type="button" class="op-pill' + (st.hexiPilot ? ' is-active' : '') + '" data-op-action="toggle-hexi">' + (st.hexiPilot ? '已启用 ✓' : '启用试点') + '</button></div>') : '') +
          '<div class="op-origin-grid">' + ORIGINS.map(function (og) {
            return '<button type="button" class="op-origin-card' + (og.id === origin.id ? ' is-active' : '') + '" data-op-origin="' + esc(og.id) + '">' +
              '<div style="font-weight:700;font-size:12.5px;">' + esc(og.name) + '</div>' +
              '<div class="op-muted">' + esc(og.tag) + '</div>' +
            '</button>';
          }).join('') + '</div>' +
          '<div class="op-wealth-grid">' + WEALTH_TIERS.map(function (wt) {
            return '<button type="button" class="op-origin-card' + (wt.id === st.wealthId ? ' is-active' : '') + '" data-op-wealth="' + esc(wt.id) + '">' +
              '<div style="font-weight:700;font-size:12px;">' + esc(wt.label) + ' · ' + wt.gold + '金</div>' +
              '<div class="op-muted">护卫 ' + wt.guards + ' 人</div>' +
            '</button>';
          }).join('') + '</div>' +
          '<div class="op-form-grid">' +
            '<div class="op-field"><label class="op-label"><span>姓名</span><button type="button" class="op-link-btn" data-op-action="random-name">' + DICE_ICO + ' 随机</button></label><input type="text" class="op-input" data-op-field="heroName" value="' + esc(st.heroName) + '"></div>' +
            '<div class="op-field"><label class="op-label"><span>性别与年龄</span></label><div style="display:grid;grid-template-columns:1fr 74px;gap:5px;"><input type="text" class="op-input" data-op-field="gender" value="' + esc(st.gender) + '"><input type="number" min="14" max="80" class="op-input" data-op-field="age" value="' + esc(st.age) + '"></div></div>' +
            '<div class="op-field"><label class="op-label"><span>身份名号</span></label><input type="text" class="op-input" data-op-field="identity" value="' + esc(st.identity) + '"></div>' +
            '<div class="op-field"><label class="op-label"><span>营地名号</span></label><input type="text" class="op-input" data-op-field="campName" value="' + esc(st.campName) + '"></div>' +
            '<div class="op-field"><label class="op-label"><span>旅途宗旨</span></label><select class="op-select" data-op-field="purpose">' + PURPOSES.map(function (p) { return '<option value="' + esc(p) + '"' + (st.purpose === p ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('') + '</select></div>' +
            '<div class="op-field"><label class="op-label"><span>游玩节奏</span></label><select class="op-select" data-op-field="gameMode"><option value="867 纯大世界角色扮演"' + (st.gameMode === '867 纯大世界角色扮演' ? ' selected' : '') + '>867 纯大世界角色扮演</option><option value="战略与行旅"' + (st.gameMode === '战略与行旅' ? ' selected' : '') + '>战略与行旅</option></select></div>' +
            '<div class="op-field is-wide"><label class="op-label"><span>外貌特征</span></label><input type="text" class="op-input" data-op-field="appearance" value="' + esc(st.appearance) + '"></div>' +
          '</div>' +
        '</div>';
      }

      html += renderSixStatSection();

      html += '<details class="op-foreword"><summary>开局设定<span class="op-muted">查看首条消息</span></summary><p id="opMessage">' + esc(buildOpeningDraft(st)) + '</p></details>';

      if (saveInfo.existing) {
        html += '<div class="op-warn-box">' + WARN_ICO + '<div><div>本档已有旅途进度。若仅需开场文本请点「仅填入设定」；确需重设基础档案请先勾选确认：</div><label><input type="checkbox" id="opOverwriteCheck" data-op-action="toggle-overwrite"' + (st.confirmOverwrite ? ' checked' : '') + '> 确认重新建档，重设日期、人物、营地及相关军政记录</label></div></div>';
      }
      if (st.errorMsg) {
        html += '<div class="op-warn-box">' + WARN_ICO + '<div>' + esc(st.errorMsg) + '</div></div>';
      }
      elDossierBody.innerHTML = html;
    }

    function refreshUi(options) {
      options = options || {};
      renderBookmarksAndForeword();
      renderRoster();
      renderDossier();
      updateMapPins();
      if (options.fitBookmark) {
        fitCameraToRect(BOOKMARK_CAMERAS[st.bookmarkId] || BOOKMARK_CAMERAS.all);
      } else if (options.focusSite) {
        focusSiteOnMap(st.siteCode, options.minZoom || 2.15);
      }
    }

    /* ===== 持久化地图指针拖拽 + 滚轮缩放 ===== */
    if (elViewport) {
      elViewport.addEventListener('pointerdown', function (ev) {
        if (ev.button !== undefined && ev.button !== 0) return;
        if (findAncestorAttr(ev.target, elViewport, 'data-op-site')) return;
        dragState = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, tx0: camState.tx, ty0: camState.ty, moved: false };
        elViewport.classList.add('is-dragging');
        try { if (typeof elViewport.setPointerCapture === 'function') elViewport.setPointerCapture(ev.pointerId); } catch (e) {}
      });
      elViewport.addEventListener('pointermove', function (ev) {
        if (!dragState) return;
        var dx = ev.clientX - dragState.sx;
        var dy = ev.clientY - dragState.sy;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragState.moved = true;
        camState.tx = dragState.tx0 + dx;
        camState.ty = dragState.ty0 + dy;
        applyCamera();
      });
      var endDrag = function (ev) {
        if (!dragState) return;
        if (dragState.moved) { suppressNextClick = true; setTimeout(function () { suppressNextClick = false; }, 0); }
        elViewport.classList.remove('is-dragging');
        try { if (typeof elViewport.releasePointerCapture === 'function') elViewport.releasePointerCapture(ev.pointerId); } catch (e) {}
        dragState = null;
      };
      elViewport.addEventListener('pointerup', endDrag);
      elViewport.addEventListener('pointercancel', endDrag);
      elViewport.addEventListener('wheel', function (ev) {
        if (!ev || typeof ev.preventDefault !== 'function') return;
        ev.preventDefault();
        var rect = elViewport.getBoundingClientRect ? elViewport.getBoundingClientRect() : { left: 0, top: 0, width: 640, height: 300 };
        var px = ev.clientX - rect.left;
        var py = ev.clientY - rect.top;
        var factor = ev.deltaY < 0 ? 1.24 : (1 / 1.24);
        var nextScale = clamp(camState.scale * factor, 1, 5);
        var ratio = nextScale / camState.scale;
        camState.tx = px - (px - camState.tx) * ratio;
        camState.ty = py - (py - camState.ty) * ratio;
        camState.scale = nextScale;
        applyCamera();
      }, { passive: false });
    }

    /* ===== 委托点击（纯手写向上遍历，零复合选择器依赖） ===== */
    wb.addEventListener('click', function (ev) {
      if (suppressNextClick) { suppressNextClick = false; return; }
      if (st.busy) return;
      var target = ev.target;

      var mapHit = findAncestorAttr(target, wb, 'data-op-map');
      if (mapHit) {
        if (mapHit.val === 'zoom-in') zoomAroundCenter(1.35);
        else if (mapHit.val === 'zoom-out') zoomAroundCenter(1 / 1.35);
        else if (mapHit.val === 'zoom-reset') fitCameraToRect(BOOKMARK_CAMERAS[st.bookmarkId] || BOOKMARK_CAMERAS.all);
        else if (mapHit.val === 'toggle-density') {
          st.mapDensity = st.mapDensity === 'all' ? 'featured' : 'all';
          updateMapPins();
        }
        return;
      }

      var bmHit = findAncestorAttr(target, wb, 'data-op-bm');
      if (bmHit) {
        selectBookmark(st, bmHit.val);
        if (elSiteSearch) elSiteSearch.value = '';
        refreshUi({ fitBookmark: true });
        return;
      }

      var rosterHit = findAncestorAttr(target, wb, 'data-op-roster');
      if (rosterHit) {
        st.rosterTab = rosterHit.val === 'sites' ? 'sites' : 'lords';
        renderRoster();
        return;
      }

      var lordHit = findAncestorAttr(target, wb, 'data-op-lord');
      if (lordHit && LORDS[lordHit.val]) {
        selectSiteOrLord(st, lordHit.val, st.role === 'admiral' ? 'admiral' : 'lord');
        refreshUi({ focusSite: true, minZoom: 2.15 });
        setFeedback('已选定舰娘领主「' + LORDS[lordHit.val].name + '」，档案与直辖家底已完整预填。', 'good');
        return;
      }

      var siteHit = findAncestorAttr(target, wb, 'data-op-site');
      if (siteHit) {
        var pickedCode = siteHit.val;
        selectSiteOrLord(st, pickedCode);
        refreshUi({ focusSite: true, minZoom: 2.2 });
        if (LORDS[pickedCode]) {
          setFeedback('已选定舰娘领主「' + LORDS[pickedCode].name + '」，档案已预填。', 'good');
        } else {
          var pickedSite = getSiteByCode(pickedCode);
          setFeedback('已切换至「' + pickedSite.name + '」无地冒险者起点。', '');
        }
        return;
      }

      var genderHit = findAncestorAttr(target, wb, 'data-op-gender');
      if (genderHit) {
        setAdmiralGender(st, genderHit.val);
        renderDossier();
        return;
      }
      var roleHit = findAncestorAttr(target, wb, 'data-op-role');
      if (roleHit) {
        if (roleHit.val === st.role) return;
        if (roleHit.val === 'admiral') {
          selectAdmiral(st, st.siteCode);
          refreshUi();
          setFeedback('开始游戏将先登记提督与召唤者，再发送开局设定。', '');
        } else if (roleHit.val === 'lord') {
          var targetLord = LORDS[st.siteCode] ? st.siteCode : (st.lastLordCode || 's_jinchang');
          selectLord(st, targetLord);
          refreshUi({ focusSite: true, minZoom: 2.15 });
          setFeedback('已切回舰娘领主「' + LORDS[targetLord].name + '」完整预填档案。', 'good');
        } else {
          switchToAdventurerAt(st, st.siteCode);
          refreshUi();
          setFeedback('已切换为「' + getSiteByCode(st.siteCode).name + '」无地冒险者模式。', '');
        }
        return;
      }

      var originHit = findAncestorAttr(target, wb, 'data-op-origin');
      if (originHit && st.role === 'adventurer') {
        var og = getOriginById(originHit.val);
        var city = getSiteByCode(st.siteCode).name;
        st.originId = og.id;
        st.identity = og.identity;
        st.appearance = og.appearance;
        st.purpose = og.purpose;
        st.campName = city + og.campSuffix;
        st.stats = cloneStats(og.stats);
        st.errorMsg = '';
        renderDossier();
        return;
      }

      var wealthHit = findAncestorAttr(target, wb, 'data-op-wealth');
      if (wealthHit && st.role === 'adventurer') {
        st.wealthId = wealthHit.val;
        renderDossier();
        return;
      }

      var statHit = findAncestorAttr(target, wb, 'data-op-stat');
      if (statHit) {
        var delta = toInt(statHit.el.getAttribute('data-op-delta'), 0);
        var curVal = toInt(st.stats[statHit.val], STAT_BASE);
        var nextVal = clamp(curVal + delta, STAT_MIN, STAT_MAX);
        if (delta > 0 && computeRemainingPoints(st.stats) <= 0) return;
        if (nextVal !== curVal) {
          st.stats[statHit.val] = nextVal;
          st.errorMsg = '';
          renderDossier();
        }
        return;
      }

      var actHit = findAncestorAttr(target, wb, 'data-op-action');
      if (actHit) {
        if (actHit.val === 'toggle-collapse') {
          collapsed = !collapsed;
          wb.classList.toggle('is-collapsed', collapsed);
          if (elCollapseBtn) elCollapseBtn.textContent = collapsed ? '展开工作台 ▾' : '收起工作台 ▴';
          if (!collapsed) fitCameraToRect(BOOKMARK_CAMERAS[st.bookmarkId] || BOOKMARK_CAMERAS.all);
        } else if (actHit.val === 'close-dock') {
          if (typeof opts.onClose === 'function') opts.onClose();
          else closeDock();
        } else if (actHit.val === 'toggle-hexi' && st.role === 'adventurer') {
          st.hexiPilot = !st.hexiPilot;
          renderDossier();
        } else if (actHit.val === 'random-name' && st.role === 'adventurer') {
          var pool = RANDOM_NAMES.filter(function (n) { return n !== st.heroName; });
          st.heroName = pool[Math.floor(Math.random() * pool.length)] || '沈砚';
          renderDossier();
        } else if (actHit.val === 'reset-stats') {
          var ldCur = lordAt(st);
          st.stats = st.role === 'admiral' ? cloneStats(ADMIRAL_STATS) : ldCur ? lordStats(ldCur) : cloneStats(getOriginById(st.originId).stats);
          st.errorMsg = '';
          renderDossier();
        } else if (actHit.val === 'toggle-overwrite') {
          var approved = actHit.el.checked && getSnapshotFn();
          confirmedSave = approved ? { chatId: getApiFn()?.getTableHistoryContext?.()?.chatId,
            summary: approved.hasSummary, rows: JSON.stringify(approved.byKey) } : null;
          st.confirmOverwrite = !!confirmedSave;
          st.errorMsg = '';
        }
      }
    });

    function handleFieldInput(ev) {
      if (st.busy || !ev || !ev.target || typeof ev.target.getAttribute !== 'function') return;
      var field = ev.target.getAttribute('data-op-field');
      if (!field) return;
      var val = ev.target.value;
      if (field === 'search') {
        if (val === st.search) return;
        st.search = val;
        renderRoster();
        return;
      }
      st[field] = field === 'age' && val !== '' ? Number(val) : val;
      if (field === 'heroName') elSelTag.textContent = (st.role === 'admiral' ? admiralTitle(st) : '冒险者') + ' · ' + cleanStr(st.heroName) + ' · ' + getSiteByCode(st.siteCode).name;
      wb.querySelector('#opMessage').textContent = buildOpeningDraft(st);
    }
    wb.addEventListener('input', handleFieldInput);
    wb.addEventListener('change', handleFieldInput);

    /* ===== 底部持久化三按钮：直接绑定 .onclick 且返回 Promise，兼容 mock-host ===== */
    function setButtonsDisabled(flag) {
      if (btnImport) btnImport.disabled = flag;
      if (btnDraftOnly) btnDraftOnly.disabled = flag;
      if (btnStart) btnStart.disabled = flag;
    }

    if (btnImport) {
      btnImport.onclick = function () {
        if (st.busy) return Promise.resolve({ ok: false, message: '操作进行中' });
        st.busy = true;
        setButtonsDisabled(true);
        setFeedback('正在初始化 20 表档案与 115 处据点…', '');
        var apiObj = getApiFn();
        return initBlankTemplate(apiObj, runtime.hostApi).then(function (res) {
          st.busy = false;
          setButtonsDisabled(false);
          if (!res || !res.ok) {
            setFeedback((res && res.message) || '初始化 20 表失败。', 'warn');
            return res;
          }
          setFeedback(res.message || '20 表档案已就绪，可直接点击「开始游戏」。', 'good');
          notifyToast(res.message || '已初始化 20 表基础档案', 'ok');
          return refreshHost().then(function () {
            inspectSaveStatus();
            renderDossier();
            return res;
          });
        }, function (err) {
          st.busy = false;
          setButtonsDisabled(false);
          setFeedback('初始化异常：' + String((err && err.message) || err), 'warn');
          return { ok: false, message: String((err && err.message) || err) };
        });
      };
    }

    btnDraftOnly.onclick = function () {
      if (st.busy) return;
      try {
        sendToTavern(buildOpeningDraft(st, true), false);
        setFeedback('已填入输入框，未建档、未发送。', 'good');
      } catch (e) { setFeedback(e.message, 'warn'); }
    };
    btnStart.onclick = async function () {
      if (st.busy) return { ok: false, message: '正在建档。' };
      var save = inspectSaveStatus();
      if (st.confirmOverwrite && !matchesConfirmation(save.snap)) st.confirmOverwrite = false;
      var error = save.existing && !st.confirmOverwrite ? '已有进度，请先确认重新建档。' : validateConfig(st);
      if (error) {
        setFeedback(error, 'warn');
        st.errorMsg = error;
        renderDossier();
        return { ok: false, message: error };
      }
      var saved = false;
      st.busy = true;
      st.errorMsg = '';
      setButtonsDisabled(true);
      btnStart.textContent = '建档中…';
      setFeedback('正在核对地图并写入人物与军政档案…', '');
      try {
        tavernInput();
        var result = await applyOpeningSetup(getApiFn(), save.snap, st, runtime.hostApi);
        if (!result.ok) throw Error(result.message);
        saved = true;
        result.check();
        var sendDelay = typeof opts.sendDelayMs === 'number' && opts.sendDelayMs >= 0 ? opts.sendDelayMs : SEND_SETTLE_DELAY_MS;
        if (sendDelay > 0) {
          setFeedback('档案已写入并回读，等待宿主存盘落定…', '');
          await sleepMs(sendDelay);
          result.check();
        }
        var sent = sendToTavern(buildOpeningDraft(st), true, result.check);
        setFeedback(sent ? '已建档，已请求酒馆发送开局设定。' : '已建档，设定已填入输入框，请手动发送。', sent ? 'good' : 'warn');
        await refreshHost();
        if (sent && opts.onComplete) opts.onComplete(result);
        return { ok: true, sent, count: result.count };
      } catch (e) {
        st.errorMsg = (saved ? '档案已写入。' : '') + e.message;
        setFeedback(st.errorMsg, 'warn');
        return { ok: false, message: st.errorMsg };
      } finally {
        st.confirmOverwrite = false;
        st.busy = false;
        setButtonsDisabled(false);
        btnStart.textContent = '开始游戏';
        renderDossier();
      }
    };

    refreshUi({ fitBookmark: true });

    var instance = {
      element: wb,
      getState: function () { return st; },
      setTheme: function (nextTheme) { wb.setAttribute('data-theme', nextTheme || 'light'); },
      setCollapsed: function (flag) {
        collapsed = !!flag;
        wb.classList.toggle('is-collapsed', collapsed);
        if (elCollapseBtn) elCollapseBtn.textContent = collapsed ? '展开工作台 ▾' : '收起工作台 ▴';
      },
      refresh: function () {
        if (st.busy) return;
        if (st.confirmOverwrite && !matchesConfirmation(getSnapshotFn())) st.confirmOverwrite = false;
        renderDossier();
        updateMapPins();
      },
      syncSharedAssets: function () {
        var changed = false;
        var nextTerrain = getTerrainDataUrl();
        if (nextTerrain && elStage && !elStage.querySelector('#opMapImg')) {
          var img = doc.createElement('img');
          img.className = 'op-map-img';
          img.id = 'opMapImg';
          img.src = nextTerrain;
          img.alt = '867 旧大陆地形图';
          img.setAttribute('draggable', 'false');
          var veil = elStage.querySelector('.op-map-veil');
          if (veil && typeof elStage.insertBefore === 'function') elStage.insertBefore(img, veil);
          else elStage.appendChild(img);
          changed = true;
        }
        if (changed) {
          renderRoster();
          renderDossier();
        }
        return changed;
      },
      fitCamera: function () { fitCameraToRect(BOOKMARK_CAMERAS[st.bookmarkId] || BOOKMARK_CAMERAS.all); },
      dispose: function () {
        var idx = runtime.instances.indexOf(instance);
        if (idx !== -1) runtime.instances.splice(idx, 1);
        try { if (wb.parentNode) wb.parentNode.removeChild(wb); } catch (e) {}
      }
    };
    runtime.instances.push(instance);
    return instance;
  }

  /* ===== 状态栏内嵌抽屉委托（彻底零弹窗） ===== */
  function openDock(opts) {
    if (runtime.state?.busy) return false;
    opts = opts || {};
    if (!runtime.state || opts.reset) {
      runtime.state = createDefaultState('lord');
    } else {
      runtime.state.confirmOverwrite = false;
      runtime.state.errorMsg = '';
    }
    runtime.isOpen = true;
    if (runtime.hostApi && typeof runtime.hostApi.setOpeningOpen === 'function') {
      runtime.hostApi.setOpeningOpen(true);
      return true;
    }
    return false;
  }

  function closeDock() {
    runtime.isOpen = false;
    if (runtime.hostApi && typeof runtime.hostApi.setOpeningOpen === 'function') {
      runtime.hostApi.setOpeningOpen(false);
    }
  }

  function isDockOpen() {
    if (runtime.hostApi && typeof runtime.hostApi.isOpeningOpen === 'function') {
      return !!runtime.hostApi.isOpeningOpen();
    }
    return !!runtime.isOpen;
  }

  function toggleDock(opts) {
    return isDockOpen() ? (closeDock(), false) : openDock(opts);
  }

  function onThemeChange(nextTheme) {
    for (var i = 0; i < runtime.instances.length; i += 1) {
      try { runtime.instances[i].setTheme(nextTheme || 'light'); } catch (e) {}
    }
  }

  function resetAutoPrompt() {}

  function attach(hostApi) {
    dispose();
    runtime.hostApi = hostApi || null;
    if (hostApi && typeof hostApi.onTablesChange === 'function') {
      hostApi.onTablesChange(function () {
        for (var i = 0; i < runtime.instances.length; i += 1) {
          try { runtime.instances[i].refresh(); } catch (e) {}
        }
      });
    }
    try {
      var win = hostApi && typeof hostApi.getHostWindow === 'function' ? hostApi.getHostWindow() : null;
      if (win) win.HmiOpeningModule = api;
    } catch (e) {}
    return api;
  }

  function dispose() {
    var list = runtime.instances.slice();
    for (var i = 0; i < list.length; i += 1) {
      try { list[i].dispose(); } catch (e) {}
    }
    runtime.instances = [];
    runtime.isOpen = false;
    runtime.hostApi = null;
  }

  var api = {
    version: '2.0.0',
    ASSETS: ASSETS,
    BOOKMARKS: BOOKMARKS,
    LORDS: LORDS,
    ORIGINS: ORIGINS,
    WEALTH_TIERS: WEALTH_TIERS,
    SIX_STATS: SIX_STATS,
    TOTAL_POINTS: TOTAL_POINTS,
    isBlankNewSave: isBlankNewSave,
    emptyHost: emptyHost,
    hasOwnCard20Tables: hasOwnCard20Tables,
    hasExistingOwnSave: hasExistingOwnSave,
    initBlankTemplate: initBlankTemplate,
    createDefaultState: createDefaultState,
    selectLord: selectLord,
    selectAdmiral: selectAdmiral,
    setAdmiralGender: setAdmiralGender,
    switchToAdventurerAt: switchToAdventurerAt,
    selectSiteOrLord: selectSiteOrLord,
    selectBookmark: selectBookmark,
    computeRemainingPoints: computeRemainingPoints,
    validateConfig: validateConfig,
    buildOpeningDraft: buildOpeningDraft,
    buildSetupChanges: buildSetupChanges,
    applyOpeningSetup: applyOpeningSetup,
    getSiteList: getSiteList, getMajorRegion, creation:{min:STAT_MIN,max:STAT_MAX,total:TOTAL_POINTS}, mapSize:[MAP_W,MAP_H],
    mountInline: mountInline,
    attach: attach,
    open: openDock,
    close: closeDock,
    toggle: toggleDock,
    onThemeChange: onThemeChange,
    resetAutoPrompt: resetAutoPrompt,
    isOpen: isDockOpen,
    getState: function () { return runtime.state; },
    dispose: dispose
  };

  global.HmiOpeningModule = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

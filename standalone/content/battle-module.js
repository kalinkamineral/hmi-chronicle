(function (global) {
  'use strict';

  /*
   * 十字军之王·幻萌入侵 · 独立回合制战斗前端模块 (HmiBattleModule v1.0.0)
   * - 扫描酒馆 #chat .mes 正文楼层中的交战标记，幂等注入古朴战旗按钮。
   * - 点击战旗或由状态栏演武/赏金差事唤起独立 Shadow DOM 回合制战术弹层。
   * - 联动 常备军籍表、CK3 军事/勇武六维、兵种克制与地形修正。
   * - 战后确定性写回战损至 常备军籍表、赏金差事至委托表待验收，并提供战报填入 #send_textarea（绝不自动发送）。
   */

  var MODAL_HOST_ID = 'hmi-battle-modal-host';
  var TRIGGER_CLASS = 'hmi-battle-banner-wrap';
  var STYLE_ID = 'hmi-battle-trigger-css';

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

  var SWORD_ICO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><polyline points="9.5 17.5 21 6 21 3 18 3 6.5 14.5"/></svg>';
  var SHIELD_ICO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';
  var FLAG_ICO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"/><path d="M4 4h12l-2 4 2 4H4"/></svg>';
  var COIN_ICO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 12h6M12 9v6"/></svg>';

  var TERRAIN_RULES = {
    '平原': { fav: ['重骑兵', '轻骑兵', '骑射手'], bonus: 0.16, note: '开阔地势利于骑队冲锋与游射' },
    '戈壁': { fav: ['轻骑兵', '骑射手', '重骑兵'], bonus: 0.14, note: '沙砾旷野利于轻骑与骑射周旋' },
    '沙漠': { fav: ['轻骑兵', '骑射手'], bonus: 0.15, note: '黄沙漫卷，机动骑射更具优势' },
    '驿道': { fav: ['重步兵', '轻骑兵', '长枪兵'], bonus: 0.10, note: '驿道狭窄，重步列阵与轻骑截击皆宜' },
    '丘陵': { fav: ['弓箭手', '重步兵', '长枪兵'], bonus: 0.14, note: '高地坡势利于弓弩俯射与重步拒止' },
    '山地': { fav: ['长枪兵', '弓箭手', '轻步兵'], bonus: 0.18, note: '险隘崎岖，骑兵受阻而枪弓占优' },
    '林地': { fav: ['弓箭手', '散兵', '轻步兵'], bonus: 0.15, note: '密林遮蔽利于散兵与弓弩伏击' },
    '城防': { fav: ['攻城器械', '重步兵', '弓箭手'], bonus: 0.18, note: '城垣攻守考验重步、弓手与攻城器械' },
    '河谷': { fav: ['长枪兵', '重步兵', '弓箭手'], bonus: 0.12, note: '渡口险狭，枪阵与远程火力压制显著' }
  };

  var DEFAULT_COUNTER_MAP = {
    '重骑兵': ['弓箭手', '轻步兵', '散兵', '重步兵'],
    '轻骑兵': ['弓箭手', '散兵', '攻城器械'],
    '骑射手': ['轻步兵', '散兵', '骑射手'],
    '长枪兵': ['重骑兵', '轻骑兵', '骑射手'],
    '重步兵': ['长枪兵', '轻步兵'],
    '弓箭手': ['轻步兵', '散兵'],
    '散兵': ['重步兵'],
    '轻步兵': ['长枪兵'],
    '攻城器械': ['城防']
  };

  function normalizeCategory(raw) {
    var s = cleanStr(raw);
    if (!s) return '轻步兵';
    if (s.indexOf('重骑') !== -1) return '重骑兵';
    if (s.indexOf('骑射') !== -1) return '骑射手';
    if (s.indexOf('轻骑') !== -1) return '轻骑兵';
    if (s.indexOf('枪') !== -1 || s.indexOf('戟') !== -1) return '长枪兵';
    if (s.indexOf('重步') !== -1) return '重步兵';
    if (s.indexOf('弓') !== -1 || s.indexOf('弩') !== -1) return '弓箭手';
    if (s.indexOf('攻城') !== -1 || s.indexOf('投石') !== -1 || s.indexOf('火') !== -1) return '攻城器械';
    if (s.indexOf('散兵') !== -1) return '散兵';
    return '轻步兵';
  }

  function parseProfileStats(profileStr, cat) {
    var strat = global.HmiStrategyEngine;
    if (strat && typeof strat.parseUnitProfile === 'function') {
      var p = strat.parseUnitProfile(profileStr);
      if (p && (p.atk > 0 || p.def > 0)) {
        return {
          atk: p.atk || 40,
          def: p.def || 32,
          counters: p.counters && p.counters.length ? p.counters : (DEFAULT_COUNTER_MAP[cat] || [])
        };
      }
    }
    var s = cleanStr(profileStr);
    var mAtk = s.match(/攻\s*(\d+)/);
    var mDef = s.match(/韧\s*(\d+)/);
    var mCtr = s.match(/克([^·\s]+)/);
    return {
      atk: mAtk ? parseInt(mAtk[1], 10) : 42,
      def: mDef ? parseInt(mDef[1], 10) : 34,
      counters: mCtr ? mCtr[1].split(/[\/,、]/).filter(Boolean) : (DEFAULT_COUNTER_MAP[cat] || [])
    };
  }

  function counterHits(attackerCounters, targetCat) {
    if (!attackerCounters || !attackerCounters.length) return false;
    for (var i = 0; i < attackerCounters.length; i += 1) {
      var c = cleanStr(attackerCounters[i]);
      if (!c) continue;
      if (targetCat.indexOf(c) !== -1 || c.indexOf(targetCat) !== -1) return true;
      if (c === '骑射' && targetCat === '骑射手') return true;
      if (c === '重步' && targetCat === '重步兵') return true;
      if (c === '轻步' && targetCat === '轻步兵') return true;
      if (c === '重骑' && targetCat === '重骑兵') return true;
      if (c === '轻骑' && targetCat === '轻骑兵') return true;
      if (c === '骑兵' && (targetCat === '重骑兵' || targetCat === '轻骑兵' || targetCat === '骑射手')) return true;
      if (c === '弓手' && targetCat === '弓箭手') return true;
    }
    return false;
  }

  function buildEnemyForce(opts) {
    var tier = cleanStr(opts.tier || 'mid').toLowerCase();
    var enemyName = cleanStr(opts.enemyName) || '流寇哨队';
    var terrain = cleanStr(opts.terrain) || '平原';
    var presets = {
      low: [
        { name: enemyName + '·前哨轻卒', category: '轻步兵', squads: 1, atk: 24, def: 22, counters: ['长枪兵'] },
        { name: enemyName + '·游弓手', category: '弓箭手', squads: 1, atk: 28, def: 16, counters: ['散兵'] }
      ],
      mid: [
        { name: enemyName + '·游骑队', category: '轻骑兵', squads: 2, atk: 38, def: 28, counters: ['弓箭手', '散兵'] },
        { name: enemyName + '·长矛阵', category: '长枪兵', squads: 1, atk: 34, def: 38, counters: ['重骑兵', '轻骑兵'] }
      ],
      high: [
        { name: enemyName + '·披甲重骑', category: '重骑兵', squads: 2, atk: 74, def: 46, counters: ['轻步兵', '弓箭手'] },
        { name: enemyName + '·精锐骑射', category: '骑射手', squads: 2, atk: 68, def: 42, counters: ['散兵', '轻步兵'] }
      ],
      boss: [
        { name: enemyName + '·中军精骑', category: '重骑兵', squads: 3, atk: 88, def: 54, counters: ['重步兵', '轻步兵'] },
        { name: enemyName + '·铁甲重步', category: '重步兵', squads: 2, atk: 64, def: 62, counters: ['长枪兵'] }
      ]
    };
    if (tier === '低' || tier === '轻' || tier === '小') tier = 'low';
    else if (tier === '高' || tier === '重' || tier === '大') tier = 'high';
    else if (tier === '极高' || tier === '决战' || tier === '首领') tier = 'boss';
    else if (!presets[tier]) tier = 'mid';

    var list = presets[tier].map(function (u, idx) {
      var hpPerSquad = Math.max(45, u.def * 2 + 25);
      return {
        id: 'e_' + idx,
        name: u.name,
        category: u.category,
        squads: u.squads,
        origSquads: u.squads,
        atk: u.atk,
        def: u.def,
        counters: u.counters.slice(),
        hpPerSquad: hpPerSquad,
        hp: hpPerSquad * u.squads,
        maxHp: hpPerSquad * u.squads,
        terrain: terrain
      };
    });
    return list;
  }

  function buildPlayerForce(snapshot, deployedOnly) {
    var regRows = (snapshot && snapshot.byKey && snapshot.byKey.regiments) || [];
    var list = [];
    for (var i = 0; i < regRows.length; i += 1) {
      var r = regRows[i];
      var st = cleanStr(r['状态']);
      var sq = Number(r['队数']);
      if (!Number.isSafeInteger(sq)) continue;
      if (sq <= 0 || st === '解散' || (deployedOnly && st!=='参战')) continue;
      var cat = normalizeCategory(r['兵种类别']);
      var parsed = parseProfileStats(r['攻防特性'], cat);
      var hpPerSquad = Math.max(55, parsed.def * 2 + 32);
      list.push({
        id: 'p_' + i,
        rowIndex: i + 1,
        name: cleanStr(r['兵团名']) || '常备队',
        category: cat,
        squads: sq,
        origSquads: sq,
        atk: parsed.atk,
        def: parsed.def,
        counters: parsed.counters,
        leader: cleanStr(r['领队']) || '主角',
        hpPerSquad: hpPerSquad,
        hp: hpPerSquad * sq,
        maxHp: hpPerSquad * sq,
        isFallback: false
      });
    }
    if (!list.length && !deployedOnly) {
      var camp = snapshot && snapshot.byKey && snapshot.byKey.camp && snapshot.byKey.camp[0];
      var guards = camp ? toInt(camp['护卫人数'], 0) : 0;
      var guardSq = guards >= 20 ? 2 : 1;
      var hpEach = 105;
      list.push({
        id: 'p_guard',
        rowIndex: -1,
        name: guards > 0 ? '营地护卫队' : '旅团随行卫队',
        category: '轻步兵',
        squads: guardSq,
        origSquads: guardSq,
        atk: 44,
        def: 36,
        counters: ['长枪兵', '散兵'],
        leader: '主角亲领',
        hpPerSquad: hpEach,
        hp: hpEach * guardSq,
        maxHp: hpEach * guardSq,
        isFallback: true
      });
    }
    return list;
  }

  function getHeroCombatStats(snapshot) {
    var martial = 10;
    var prowess = 10;
    var heroName = '旅团团长';
    var hero = snapshot && snapshot.byKey && snapshot.byKey.protagonist && snapshot.byKey.protagonist[0];
    if (hero && cleanStr(hero['姓名'])) heroName = cleanStr(hero['姓名']);
    var strat = global.HmiStrategyEngine;
    if (strat && typeof strat.getHeroSixStats === 'function') {
      var six = strat.getHeroSixStats(snapshot);
      if (six) {
        martial = toInt(six['军事'], 10);
        prowess = toInt(six['勇武'], 10);
      }
    }
    const fx=strat.computeSixStatEffects({军事:martial,勇武:prowess});
    return {
      heroName: heroName,
      martial: martial,
      prowess: prowess,
      atkMult: fx.armyMult,
      defMult: fx.armyMult,
      prowessBonus: 1 + clamp((prowess - 10) * 0.03, -0.15, 0.60)
    };
  }

  /* 正文战斗标记解析：支持 【交战：敌方｜地形｜规模｜赏金】 与 [BATTLE:敌方|地形|规模|赏金] */
  function parseBattleMarkers(text) {
    var src = String(text || '');
    var results = [];
    var seen = {};
    var patterns = [
      /【\s*(?:交战|战事|遭遇战)\s*[：:]\s*([^】]+)】/g,
      /\[\s*BATTLE\s*:\s*([^\]]+)\]/gi
    ];
    for (var p = 0; p < patterns.length; p += 1) {
      var re = patterns[p];
      var m;
      while ((m = re.exec(src)) !== null) {
        var raw = cleanStr(m[1]);
        if (!raw) continue;
        var parts = raw.split(/[｜|]/).map(cleanStr).filter(Boolean);
        var enemyName = parts[0] || '敌军前锋';
        var terrain = '平原';
        var tier = 'mid';
        var reward = 0;
        for (var k = 1; k < parts.length; k += 1) {
          var seg = parts[k];
          if (/^(平原|戈壁|沙漠|驿道|丘陵|山地|林地|城防|河谷)$/.test(seg)) {
            terrain = seg;
          } else if (/(?:赏金|战利品|金)/.test(seg)) {
            var g = toInt(seg, 0);
            if (g > 0) reward = g;
          } else if (/^(low|mid|high|boss|低|中|高|小|大|极高|轻|重|首领|决战)$/i.test(seg)) {
            tier = seg;
          } else if (/^[0-9]+$/.test(seg)) {
            reward = parseInt(seg, 10);
          } else if (k === 1) {
            terrain = seg;
          }
        }
        var sig = enemyName + '|' + terrain + '|' + tier + '|' + reward;
        if (!seen[sig]) {
          seen[sig] = true;
          results.push({
            enemyName: enemyName,
            terrain: terrain,
            tier: tier,
            reward: reward,
            source: 'chat_marker'
          });
        }
      }
    }
    return results;
  }

  var TRIGGER_CSS = [
    '.hmi-battle-banner-wrap{margin:10px 0 4px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;}',
    '.hmi-battle-trigger-btn{display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:6px;',
    'border:1px solid rgba(196,154,68,0.65);background:linear-gradient(135deg,#2a1f16,#1b140e);color:#f3deb0;',
    'font-family:"KingHwaOldSong","Songti SC","SimSun",serif;font-size:13px;font-weight:700;letter-spacing:0.04em;',
    'cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,0.34);transition:transform 0.16s ease,border-color 0.16s ease,box-shadow 0.16s ease;}',
    '.hmi-battle-trigger-btn:hover{transform:translateY(-1px);border-color:#ebc46e;color:#fff6dd;box-shadow:0 5px 16px rgba(196,154,68,0.28);}',
    '.hmi-battle-trigger-meta{font-size:11.5px;font-weight:500;color:#d6be8d;padding-left:6px;border-left:1px solid rgba(214,170,74,0.34);}'
  ].join('');

  var MODAL_CSS = [
    ':host{all:initial;position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(10,8,6,0.74);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);font-family:"KingHwaOldSong","Songti SC","SimSun",serif;font-weight:normal;box-sizing:border-box;}',
    '*{box-sizing:border-box;}',
    '.bt-dialog{width:min(860px,100%);max-height:min(90vh,780px);display:flex;flex-direction:column;background:#1c1712;color:#f0e4cc;border:1px solid rgba(214,170,74,0.45);border-radius:9px;box-shadow:0 22px 60px rgba(0,0,0,0.72);overflow:hidden;font-variant-numeric:tabular-nums;}',
    '.bt-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;background:linear-gradient(135deg,#2a2117,#1e1812);border-bottom:1px solid rgba(214,170,74,0.28);}',
    '.bt-title-wrap{display:flex;flex-direction:column;gap:3px;min-width:0;}',
    '.bt-title{font-size:16px;font-weight:700;color:#f6dca0;letter-spacing:0.04em;display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
    '.bt-sub{font-size:12px;color:#bda988;}',
    '.bt-close{width:30px;height:30px;border-radius:5px;border:1px solid rgba(214,170,74,0.34);background:rgba(255,255,255,0.04);color:#e2d1b2;font-size:15px;cursor:pointer;display:grid;place-items:center;flex-shrink:0;}',
    '.bt-close:hover{border-color:#e5bd67;color:#fff;background:rgba(214,170,74,0.2);}',
    '.bt-body{padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;}',
    '.bt-meta-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;}',
    '.bt-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:4px;font-size:11.5px;border:1px solid rgba(214,170,74,0.32);background:rgba(214,170,74,0.10);color:#edd8ab;}',
    '.bt-chip.is-port{border-color:rgba(106,164,214,0.4);background:rgba(43,91,132,0.24);color:#cde4f8;}',
    '.bt-chip.is-dang{border-color:rgba(214,102,96,0.45);background:rgba(148,42,42,0.24);color:#ffd5d2;}',
    '.bt-chip.is-good{border-color:rgba(116,188,120,0.45);background:rgba(36,92,46,0.26);color:#d7f5da;}',
    '.bt-arena{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}',
    '.bt-side{background:#241e17;border:1px solid rgba(214,170,74,0.22);border-radius:7px;padding:11px 12px;display:flex;flex-direction:column;gap:8px;}',
    '.bt-side.is-enemy{border-color:rgba(196,88,78,0.32);}',
    '.bt-side-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px;border-bottom:1px dashed rgba(214,170,74,0.2);}',
    '.bt-side-title{font-size:13.5px;font-weight:700;color:#f5e4be;}',
    '.bt-side.is-enemy .bt-side-title{color:#f5bdb6;}',
    '.bt-unit{background:rgba(15,12,9,0.52);border:1px solid rgba(214,170,74,0.16);border-radius:5px;padding:8px 10px;display:flex;flex-direction:column;gap:5px;}',
    '.bt-unit.is-broken{opacity:0.48;}',
    '.bt-unit-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12.5px;font-weight:700;}',
    '.bt-unit-meta{display:flex;flex-wrap:wrap;gap:6px;font-size:11px;color:#bda988;}',
    '.bt-bar{height:7px;background:rgba(255,255,255,0.08);border-radius:3px;overflow:hidden;}',
    '.bt-bar-fill{height:100%;background:linear-gradient(90deg,#3d8c52,#65b879);transition:width 0.25s ease;}',
    '.bt-bar-fill.is-enemy{background:linear-gradient(90deg,#a63434,#df6860);}',
    '.bt-bar-fill.is-warn{background:linear-gradient(90deg,#b07d1c,#e0b04f);}',
    '.bt-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;}',
    '.bt-cmd{padding:9px 10px;border-radius:6px;border:1px solid rgba(214,170,74,0.36);background:#2b231a;color:#f3e2be;cursor:pointer;display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;transition:all 0.16s ease;}',
    '.bt-cmd:hover:not(:disabled){border-color:#ebc46e;background:#392d1f;transform:translateY(-1px);}',
    '.bt-cmd:disabled{opacity:0.45;cursor:not-allowed;}',
    '.bt-cmd.is-primary{border-color:rgba(226,176,72,0.72);background:linear-gradient(135deg,#664718,#3e2b10);color:#fff6dc;}',
    '.bt-cmd.is-retreat{border-color:rgba(198,94,88,0.45);background:rgba(110,32,32,0.28);color:#ffd5d2;}',
    '.bt-cmd-name{font-size:13px;font-weight:700;}',
    '.bt-cmd-desc{font-size:11px;color:#cbb895;line-height:1.35;}',
    '.bt-log{background:#15110d;border:1px solid rgba(214,170,74,0.18);border-radius:6px;padding:10px 12px;max-height:180px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;font-family:"ChillHuoFangSong","FangSong","STFangsong",serif;font-size:12px;line-height:1.55;}',
    '.bt-log-item{padding-bottom:5px;border-bottom:1px dashed rgba(255,255,255,0.06);color:#dfd2b9;}',
    '.bt-log-item:last-child{border-bottom:none;padding-bottom:0;}',
    '.bt-log-rd{color:#e6bc66;font-weight:700;margin-right:6px;}',
    '.bt-result{padding:11px 13px;border-radius:7px;border:1px solid rgba(214,170,74,0.45);background:rgba(214,170,74,0.11);display:flex;flex-direction:column;gap:8px;}',
    '.bt-result.is-win{border-color:rgba(104,186,112,0.55);background:rgba(42,102,52,0.22);}',
    '.bt-result.is-lose{border-color:rgba(214,96,90,0.55);background:rgba(132,38,38,0.24);}',
    '.bt-result-hd{font-size:14.5px;font-weight:700;color:#fff2ce;}',
    '.bt-result-note{font-size:12px;color:#dfd2b9;line-height:1.5;}',
    '.bt-footer-btns{display:flex;flex-wrap:wrap;gap:8px;}',
    '.bt-foot-btn{padding:6px 13px;border-radius:5px;border:1px solid rgba(214,170,74,0.48);background:#2d2419;color:#f5e2ba;font-size:12.5px;font-weight:700;cursor:pointer;}',
    '.bt-foot-btn.is-gold{background:linear-gradient(135deg,#b58228,#8c6118);border-color:#f0ca76;color:#fffdf6;}',
    '.bt-foot-btn:hover{filter:brightness(1.12);}',
    '@media (max-width:680px){.bt-arena{grid-template-columns:1fr;}.bt-actions{grid-template-columns:repeat(2,minmax(0,1fr));}}'
  ].join('');

  var runtime = {
    hostApi: null,
    hostWin: null,
    hostDoc: null,
    observer: null,
    modalHost: null,
    modalShadow: null,
    battle: null
  };

  function resolveHost() {
    var api = runtime.hostApi;
    var win = (api && typeof api.getHostWindow === 'function' && api.getHostWindow()) ||
      (typeof window !== 'undefined' ? window : null);
    var doc = (api && typeof api.getHostDocument === 'function' && api.getHostDocument()) ||
      (win && win.document) || (typeof document !== 'undefined' ? document : null);
    runtime.hostWin = win;
    runtime.hostDoc = doc;
    return { win: win, doc: doc };
  }

  function ensureTriggerStyle(doc) {
    if (!doc || !doc.head) return;
    if (doc.getElementById(STYLE_ID)) return;
    try {
      var st = doc.createElement('style');
      st.id = STYLE_ID;
      st.textContent = TRIGGER_CSS;
      doc.head.appendChild(st);
    } catch (e) {}
  }

  function scanMessages() {
    var env = resolveHost();
    var doc = env.doc;
    if (!doc) return 0;
    var chat = doc.getElementById('chat') || doc.getElementById('chat_container');
    if (!chat) return 0;
    ensureTriggerStyle(doc);
    var nodes = chat.querySelectorAll('.mes');
    var injected = 0;
    for (var i = 0; i < nodes.length; i += 1) {
      var mes = nodes[i];
      var target = mes.querySelector('.mes_text') || mes;
      var txt = target.textContent || '';
      var markers = parseBattleMarkers(txt);
      if (!markers.length) continue;
      var existing = mes.querySelector('.' + TRIGGER_CLASS);
      if (existing) continue;
      var wrap = doc.createElement('div');
      wrap.className = TRIGGER_CLASS;
      wrap.setAttribute('data-hmi-battle-injected', '1');
      for (var j = 0; j < markers.length; j += 1) {
        (function (cfg) {
          var btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'hmi-battle-trigger-btn';
          btn.setAttribute('data-hmi-battle-btn', '1');
          btn.innerHTML = FLAG_ICO + '<span>升旗迎战 · ' + esc(cfg.enemyName) + '</span>' +
            '<span class="hmi-battle-trigger-meta">' + esc(cfg.terrain) + ' · 约定赏金 ' + cfg.reward + ' 金</span>';
          btn.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            openBattle(cfg);
          });
          wrap.appendChild(btn);
        })(markers[j]);
      }
      target.appendChild(wrap);
      injected += 1;
    }
    return injected;
  }

  function computeSidePower(units, enemyUnits, terrain, heroMod, stanceMod) {
    var tRule = TERRAIN_RULES[terrain];
    var totalAtk = 0;
    var counterHitsList = [];
    var enemyAlive = enemyUnits.filter(function (u) { return u.squads > 0 && u.hp > 0; });
    for (var i = 0; i < units.length; i += 1) {
      var u = units[i];
      if (u.squads <= 0 || u.hp <= 0) continue;
      var base = u.atk * u.squads;
      var tMult = (tRule && tRule.fav.indexOf(u.category) !== -1) ? (1 + tRule.bonus) : 1;
      var cHit = false;
      for (var j = 0; j < enemyAlive.length; j += 1) {
        if (counterHits(u.counters, enemyAlive[j].category)) { cHit = true; break; }
      }
      var cMult = cHit ? (1 + (stanceMod.counterBoost || 0.22)) : 1;
      if (cHit) counterHitsList.push(u.name + '克制敌阵');
      totalAtk += base * tMult * cMult;
    }
    var dmg = Math.max(12, Math.round(totalAtk * 0.42 * heroMod * (stanceMod.atkMult || 1)));
    return { damage: dmg, notes: counterHitsList };
  }

  function applyDamageToSide(units, totalDamage, defenseMult) {
    var alive = units.filter(function (u) { return u.squads > 0 && u.hp > 0; });
    if (!alive.length) return { lostSquads: 0, actualDmg: 0, details: [] };
    var effDmg = Math.max(8, Math.round(totalDamage / Math.max(0.65, defenseMult || 1)));
    var perUnit = Math.max(4, Math.round(effDmg / alive.length));
    var lostSquads = 0;
    var details = [];
    for (var i = 0; i < alive.length; i += 1) {
      var u = alive[i];
      var prevSq = u.squads;
      u.hp = Math.max(0, u.hp - perUnit);
      var nextSq = u.hp <= 0 ? 0 : Math.ceil(u.hp / u.hpPerSquad);
      if (nextSq < prevSq) {
        var diff = prevSq - nextSq;
        u.squads = nextSq;
        lostSquads += diff;
        details.push(u.name + '折损 ' + diff + ' 队');
      }
    }
    return { lostSquads: lostSquads, actualDmg: effDmg, details: details };
  }

  function totalSquads(units) {
    var sum = 0;
    for (var i = 0; i < units.length; i += 1) sum += Math.max(0, units[i].squads);
    return sum;
  }

  function totalHpRatio(units) {
    var cur = 0, max = 0;
    for (var i = 0; i < units.length; i += 1) { cur += Math.max(0, units[i].hp); max += Math.max(1, units[i].maxHp); }
    return max > 0 ? Math.round((cur / max) * 100) : 0;
  }

  function buildBattleReport(b) {
    var outcomeTxt = b.status === 'win' ? '大胜' : (b.status === 'retreat' ? '整队撤离' : '受挫退守');
    var losses = [];
    for (var i = 0; i < b.playerUnits.length; i += 1) {
      var u = b.playerUnits[i];
      var lost = u.origSquads - u.squads;
      if (lost > 0) losses.push(u.name + '折损' + lost + '队（余' + u.squads + '队）');
    }
    var lossStr = losses.length ? losses.join('、') : '全军建制完好';
    var rewardStr = b.source==='skirmish'?'（仅演武，不计战损和赏金）':('。'+b.settleNote);
    return (b.source==='skirmish'?'【演武】于':'【战报】于') + b.location + '（' + b.terrain + '）与「' + b.enemyName + '」交战 ' + b.round + ' 回合，最终' + outcomeTxt + '。我方战况：' + lossStr + rewardStr + '。请据此次战果续写战场后续与各方反响。';
  }

  async function settleBattleToArchive(b) {
    const host=runtime.hostApi, engine=global.HmiStrategyEngine;
    try {
      if(b.source==='skirmish') {
        b.settleNote='演武结束，不扣兵、不领赏。';
      } else {
        const api=host.getApi(),snap=b.startSnapshot;
        if(!api || api.getTableHistoryContext?.()?.chatId!==b.chatId) throw Error('存档未连接或聊天已切换');
        const changes=[],notes=[];
        if(b.dealCode && b.status==='win') {
          const i=snap.byKey.contracts.findIndex(r=>r.委托号===b.dealCode && r.委托名===b.bountyName && r.进度==='进行中');
          if(i<0) throw Error('找不到进行中的对应差事');
          const row=snap.byKey.contracts[i];
          changes.push(['委托表',i+1,{进度:'待验收',履约记录:row.履约记录+'；'+snap.byKey.global[0].当前时间+' 击退'+b.enemyName+'，待交验凭据。'}]);
          notes.push(b.dealCode+' 待验收，尚未收款');
        }
        // 先更新再倒序删除；不写违反队数约束的零队行。
        const lost=b.playerUnits.filter(u=>!u.isFallback && u.origSquads>u.squads)
          .sort((a,c)=>Number(!a.squads)-Number(!c.squads)||c.rowIndex-a.rowIndex);
        for(const u of lost){
          changes.push(['常备军籍表',u.rowIndex,u.squads?{队数:u.squads}:null]);
          notes.push(u.name+' 损失 '+(u.origSquads-u.squads)+' 队');
        }
        if(changes.length) await engine.commit(api,snap,host,changes);
        b.settleNote=notes.length?notes.join(' · '):'无军籍变动；战利品按实际交割。';
      }
      b.settled=true;
    } catch (e) { b.settleNote='战果未确认：'+e.message; }
    if(runtime.battle===b){ host.showToast(b.settleNote,b.settled?'ok':'warn'); renderModal(); }
  }

  function runRound(stance) {
    var b = runtime.battle;
    if (!b || b.status !== 'fighting') return;

    if (stance === 'retreat') {
      b.round += 1;
      b.status = 'retreat';
      b.logs.unshift({
        round: b.round,
        text: '鸣金收兵！' + b.hero.heroName + '果断稳住后卫，掩护诸队有序脱离接触。'
      });
      settleBattleToArchive(b);
      renderModal();
      return;
    }

    b.round += 1;
    var stanceCfg = {
      assault: { label: '冲阵突击', atkMult: 1.28, defTakenMult: 0.84, counterBoost: 0.24 },
      hold:    { label: '稳守结阵', atkMult: 0.86, defTakenMult: 1.38, counterBoost: 0.20 },
      flank:   { label: '侧翼包抄', atkMult: 1.08, defTakenMult: 1.04, counterBoost: 0.46 }
    }[stance] || { label: '正面接战', atkMult: 1.0, defTakenMult: 1.0, counterBoost: 0.22 };

    var heroAtk = b.hero.atkMult * (stance === 'flank' ? (0.95 + b.hero.prowessBonus * 0.12) : 1);
    var heroDef = b.hero.defMult * stanceCfg.defTakenMult;

    var pAtk = computeSidePower(b.playerUnits, b.enemyUnits, b.terrain, heroAtk, stanceCfg);
    var eAtk = computeSidePower(b.enemyUnits, b.playerUnits, b.terrain, 0.94, { atkMult: 1, counterBoost: 0.18 });

    var eHit = applyDamageToSide(b.enemyUnits, pAtk.damage, 1.0);
    var pHit = totalSquads(b.enemyUnits) > 0
      ? applyDamageToSide(b.playerUnits, eAtk.damage, heroDef)
      : { lostSquads: 0, actualDmg: 0, details: [] };

    var parts = ['我方施展【' + stanceCfg.label + '】，造成打击 ' + pAtk.damage + ' 点'];
    if (pAtk.notes.length) parts.push('（' + pAtk.notes.slice(0, 2).join('、') + '）');
    if (eHit.details.length) parts.push('，敌军' + eHit.details.join('、'));
    if (pHit.actualDmg > 0) {
      parts.push('；敌军反扑造成 ' + pHit.actualDmg + ' 点冲击');
      if (pHit.details.length) parts.push('，我方' + pHit.details.join('、'));
    }
    b.logs.unshift({ round: b.round, text: parts.join('') + '。' });

    if (totalSquads(b.enemyUnits) <= 0) {
      b.status = 'win';
      b.logs.unshift({ round: b.round, text: '敌阵溃散！我军击破「' + b.enemyName + '」，掌控战场。' });
      settleBattleToArchive(b);
    } else if (totalSquads(b.playerUnits) <= 0) {
      b.status = 'lose';
      b.logs.unshift({ round: b.round, text: '我方前阵不支，被迫退守收拢残部。' });
      settleBattleToArchive(b);
    } else if (b.round >= b.maxRounds) {
      var pPct = totalHpRatio(b.playerUnits);
      var ePct = totalHpRatio(b.enemyUnits);
      b.status = pPct >= ePct ? 'win' : 'lose';
      b.logs.unshift({
        round: b.round,
        text: b.status === 'win'
          ? '鏖战至第 ' + b.round + ' 回合，敌军锐气已竭先行退走，我军险胜！'
          : '鏖战至第 ' + b.round + ' 回合，敌军援势未衰，我军暂退休整。'
      });
      settleBattleToArchive(b);
    }
    renderModal();
  }

  function closeModal() {
    if (runtime.modalHost && runtime.modalHost.parentNode) {
      runtime.modalHost.parentNode.removeChild(runtime.modalHost);
    }
    runtime.modalHost = null;
    runtime.modalShadow = null;
    runtime.battle = null;
  }

  function renderUnitRow(u, isEnemy) {
    var pct = u.maxHp > 0 ? Math.round((u.hp / u.maxHp) * 100) : 0;
    var broken = u.squads <= 0 || u.hp <= 0;
    var fillCls = isEnemy ? 'is-enemy' : (pct <= 40 ? 'is-warn' : '');
    return '<div class="bt-unit' + (broken ? ' is-broken' : '') + '">' +
      '<div class="bt-unit-top"><span>' + esc(u.name) + ' · ' + esc(u.category) + '</span><span>' + (broken ? '已溃散' : (u.squads + ' / ' + u.origSquads + ' 队')) + '</span></div>' +
      '<div class="bt-unit-meta"><span>攻 ' + u.atk + '</span><span>韧 ' + u.def + '</span>' +
      (u.counters && u.counters.length ? ('<span>克 ' + esc(u.counters.slice(0, 3).join('/')) + '</span>') : '') +
      (u.leader ? ('<span>领队 ' + esc(u.leader) + '</span>') : '') +
      '</div>' +
      '<div class="bt-bar"><div class="bt-bar-fill ' + fillCls + '" style="width:' + pct + '%"></div></div>' +
      '</div>';
  }

  function renderModal() {
    if (!runtime.modalShadow || !runtime.battle) return;
    var b = runtime.battle;
    var tRule = TERRAIN_RULES[b.terrain] || { note: '双方正面交锋' };
    var pTotal = totalSquads(b.playerUnits);
    var eTotal = totalSquads(b.enemyUnits);

    var html = '<style>' + MODAL_CSS + '</style>';
    html += '<div class="bt-dialog" role="dialog" aria-modal="true" aria-label="战术交锋弹层">';
    html += '<div class="bt-head">' +
      '<div class="bt-title-wrap">' +
        '<div class="bt-title">' + SWORD_ICO + '<span>战阵交锋 · ' + esc(b.enemyName) + '</span></div>' +
        '<div class="bt-sub">' + esc(b.location) + ' · 地形：' + esc(b.terrain) + '（' + esc(tRule.note) + '）</div>' +
      '</div>' +
      '<button type="button" class="bt-close" data-bt-act="close" aria-label="关闭战阵">✕</button>' +
    '</div>';

    html += '<div class="bt-body">';
    html += '<div class="bt-meta-bar">' +
      '<span class="bt-chip">第 ' + b.round + ' / ' + b.maxRounds + ' 回合</span>' +
      '<span class="bt-chip is-port">' + SHIELD_ICO + ' ' + esc(b.hero.heroName) + ' · 军事 ' + b.hero.martial + ' / 勇武 ' + b.hero.prowess + '</span>' +
      (b.reward > 0 ? ('<span class="bt-chip is-good">' + COIN_ICO + ' 约定赏金 ' + b.reward + ' 金</span>') : '') +
      (b.bountyName ? ('<span class="bt-chip">关联差事：' + esc(b.bountyName) + '</span>') : '') +
    '</div>';

    html += '<div class="bt-arena">';
    html += '<div class="bt-side">' +
      '<div class="bt-side-hd"><span class="bt-side-title">我方阵线</span><span class="bt-chip is-good">余 ' + pTotal + ' 队 · 战力 ' + totalHpRatio(b.playerUnits) + '%</span></div>' +
      b.playerUnits.map(function (u) { return renderUnitRow(u, false); }).join('') +
    '</div>';
    html += '<div class="bt-side is-enemy">' +
      '<div class="bt-side-hd"><span class="bt-side-title">敌方阵线 · ' + esc(b.enemyName) + '</span><span class="bt-chip is-dang">余 ' + eTotal + ' 队 · 战力 ' + totalHpRatio(b.enemyUnits) + '%</span></div>' +
      b.enemyUnits.map(function (u) { return renderUnitRow(u, true); }).join('') +
    '</div>';
    html += '</div>';

    if (b.status === 'fighting') {
      html += '<div class="bt-actions">' +
        '<button type="button" class="bt-cmd is-primary" data-bt-stance="assault"><span class="bt-cmd-name">⚔ 冲阵突击</span><span class="bt-cmd-desc">强攻破阵（输出 +28%，受创 +18%）</span></button>' +
        '<button type="button" class="bt-cmd" data-bt-stance="hold"><span class="bt-cmd-name">🛡 稳守结阵</span><span class="bt-cmd-desc">收紧盾墙（受创 -30%，稳步耗敌）</span></button>' +
        '<button type="button" class="bt-cmd" data-bt-stance="flank"><span class="bt-cmd-name">🏹 侧翼包抄</span><span class="bt-cmd-desc">放大兵种克制与勇武突袭</span></button>' +
        '<button type="button" class="bt-cmd is-retreat" data-bt-stance="retreat"><span class="bt-cmd-name">⚑ 整队撤离</span><span class="bt-cmd-desc">立即鸣金退兵，保全残余队数</span></button>' +
      '</div>';
    } else {
      var resCls = b.status === 'win' ? 'is-win' : (b.status === 'lose' ? 'is-lose' : '');
      var resTitle = b.status === 'win' ? '旗开得胜 · 战局已定' : (b.status === 'retreat' ? '鸣金收兵 · 有序撤离' : '前阵失利 · 退守整编');
      html += '<div class="bt-result ' + resCls + '">' +
        '<div class="bt-result-hd">' + resTitle + '</div>' +
        '<div class="bt-result-note">' + esc(b.settleNote || '正在结算战果…') + '</div>' +
        '<div class="bt-footer-btns">' +
          (b.settled?'<button type="button" class="bt-foot-btn is-gold" data-bt-act="fill-report">填入战报至输入框</button>':'') +
          '<button type="button" class="bt-foot-btn" data-bt-act="close">收起战阵</button>' +
        '</div>' +
      '</div>';
    }

    html += '<div class="bt-log" aria-live="polite">' +
      b.logs.map(function (it) {
        return '<div class="bt-log-item"><span class="bt-log-rd">[第 ' + it.round + ' 合]</span>' + esc(it.text) + '</div>';
      }).join('') +
    '</div>';

    html += '</div></div>';
    runtime.modalShadow.innerHTML = html;
  }

  function openBattle(opts) {
    opts = opts || {};
    var env = resolveHost();
    var doc = env.doc;
    if (!doc || !doc.body) return null;

    closeModal();

    var snap = runtime.hostApi && typeof runtime.hostApi.getLatestSnapshot === 'function'
      ? runtime.hostApi.getLatestSnapshot()
      : null;
    var sc = snap && snap.byKey && snap.byKey.scene && snap.byKey.scene[0];
    var g = snap && snap.byKey && snap.byKey.global && snap.byKey.global[0];
    var loc = cleanStr(opts.location) || (sc && cleanStr(sc['次要地区'])) || (g && cleanStr(g['当前位置'])) || '荒野驿道';

    if(opts.source!=='skirmish'){
      const issue=global.HmiStrategyEngine.writeIssue(snap) || global.HmiStrategyEngine.regimentIssue(snap.byKey.regiments);
      if(issue || !snap.byKey.regiments.some(r=>r.状态==='参战')) {
        runtime.hostApi.showToast(issue||'请先在常备军籍中将出战兵团调至参战。','warn');
        return null;
      }
    }
    var playerUnits = buildPlayerForce(snap,opts.source!=='skirmish');
    var enemyUnits = buildEnemyForce(opts);
    var hero = getHeroCombatStats(snap);

    runtime.battle = {
      enemyName: cleanStr(opts.enemyName) || '游骑伏兵',
      terrain: cleanStr(opts.terrain) || '平原',
      tier: cleanStr(opts.tier) || 'mid',
      reward: Math.max(0, toInt(opts.reward, 0)),
      bountyName: cleanStr(opts.bountyName),dealCode:opts.dealCode,
      startSnapshot:snap,chatId:runtime.hostApi.getApi()?.getTableHistoryContext?.()?.chatId,
      location: loc,
      source: cleanStr(opts.source) || 'manual',
      round: 0,
      maxRounds: 8,
      status: 'fighting',
      settled: false,
      settleNote: '',
      hero: hero,
      playerUnits: playerUnits,
      enemyUnits: enemyUnits,
      logs: [{
        round: 0,
        text: '战鼓擂响！' + hero.heroName + '率部于' + loc + '（' + (cleanStr(opts.terrain) || '平原') + '）迎击「' + (cleanStr(opts.enemyName) || '游骑伏兵') + '」，请择阵法接敌。'
      }]
    };

    var host = doc.createElement('div');
    host.id = MODAL_HOST_ID;
    host.setAttribute('data-swipe-ignore', 'true');
    var shadow = typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'open' }) : host;
    shadow.addEventListener('click', function (e) {
      var target = e.target;
      if (target === host) { closeModal(); return; }
      var btn = target && target.closest ? target.closest('[data-bt-act], [data-bt-stance]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-bt-act');
      var stance = btn.getAttribute('data-bt-stance');
      if (act === 'close') {
        closeModal();
      } else if (act === 'fill-report') {
        if (runtime.battle && runtime.hostApi && typeof runtime.hostApi.fillInput === 'function') {
          runtime.hostApi.fillInput(buildBattleReport(runtime.battle), '战报');
        }
        closeModal();
      } else if (stance) {
        runRound(stance);
      }
    });
    doc.body.appendChild(host);
    runtime.modalHost = host;
    runtime.modalShadow = shadow;
    renderModal();
    return runtime.battle;
  }

  function attach(hostApi) {
    dispose();
    runtime.hostApi = hostApi || null;
    var env = resolveHost();
    scanMessages();
    if (env.doc && env.win && typeof env.win.MutationObserver === 'function') {
      var chat = env.doc.getElementById('chat') || env.doc.getElementById('chat_container');
      if (chat) {
        runtime.observer = new env.win.MutationObserver(function () {
          scanMessages();
        });
        runtime.observer.observe(chat, { childList: true, subtree: true });
      }
    }
    try { if (env.win) env.win.HmiBattleModule = api; } catch (e) {}
    return api;
  }

  function dispose() {
    if (runtime.observer) {
      try { runtime.observer.disconnect(); } catch (e) {}
      runtime.observer = null;
    }
    closeModal();
    runtime.hostApi = null;
  }

  var api = {
    version: '1.0.0',
    parseBattleMarkers: parseBattleMarkers,
    buildEnemyForce: buildEnemyForce,
    buildPlayerForce: buildPlayerForce,
    computeSidePower: computeSidePower,
    applyDamageToSide: applyDamageToSide,
    buildBattleReport: buildBattleReport,
    attach: attach,
    scan: scanMessages,
    open: openBattle,
    close: closeModal,
    runRound: runRound,
    getState: function () { return runtime.battle; },
    dispose: dispose
  };

  global.HmiBattleModule = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

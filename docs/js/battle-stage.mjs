// 原生像素战阵演出舞台：复用群友像素素材包角色/战马底模与小件，
// 表现各类兵团的列阵、冲锋对撞、齐射轰击、受挫硬直、减员倒地与溃散逃离。

const STAGE_W = 480;
const STAGE_H = 196;
const INK = '#261a26';
const FONT_SERIF = 'bold 12px "KingHwaOldSong", "Microsoft YaHei", serif';
const FONT_SUB = 'bold 10.5px "KingHwaOldSong", "Microsoft YaHei", sans-serif';
const FONT_DMG = 'bold 15px Consolas, monospace';
const FONT_TINY = '10px "Microsoft YaHei", sans-serif';

const STANCE_LABELS = {
  assault: '猛攻冲阵',
  hold: '固守待机',
  flank: '侧翼包抄',
  normal: '稳步接战',
  retreat: '鸣金撤退',
};

const STANCE_SUBS = {
  assault: '全军突击 · 锐不可当',
  hold: '结盾稳线 · 固若金汤',
  flank: '轻骑绕袭 · 攻其侧翼',
  normal: '阵线齐进 · 稳步接战',
  retreat: '鸣金收兵 · 整队后撤',
};

// 共享资源单次加载缓存
let assetsPromise = null;
const assets = {
  ready: false,
  sheet: null,
  manifest: null,
  props: {},
};

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function preloadBattleAssets() {
  if (assetsPromise) return assetsPromise;
  assetsPromise = (async () => {
    const [sheet, manifest, tent, fence, bush, tree, grass] = await Promise.all([
      loadImage('/hmi-chronicle/assets/battle/units-sheet.png'),
      fetch('/hmi-chronicle/assets/battle/units-manifest.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      loadImage('/hmi-chronicle/assets/battle/props/tent.png'),
      loadImage('/hmi-chronicle/assets/battle/props/fence.png'),
      loadImage('/hmi-chronicle/assets/battle/props/bush.png'),
      loadImage('/hmi-chronicle/assets/battle/props/tree.png'),
      loadImage('/hmi-chronicle/assets/battle/props/grass.png'),
    ]);
    assets.sheet = sheet;
    assets.manifest = manifest || {
      cellWidth: 64,
      cellHeight: 56,
      groundY: 51,
      poses: ['idle', 'march', 'attack', 'hurt', 'down'],
      rows: {
        'heavy_cav:player': 0, 'heavy_cav:enemy': 1,
        'light_cav:player': 2, 'light_cav:enemy': 3,
        'horse_archer:player': 4, 'horse_archer:enemy': 5,
        'pikeman:player': 6, 'pikeman:enemy': 7,
        'heavy_inf:player': 8, 'heavy_inf:enemy': 9,
        'archer:player': 10, 'archer:enemy': 11,
        'skirmisher:player': 12, 'skirmisher:enemy': 13,
        'gunner:player': 14, 'gunner:enemy': 15,
        'siege:player': 16, 'siege:enemy': 17,
        'flamer:player': 18, 'flamer:enemy': 19,
      },
    };
    assets.props = { tent, fence, bush, tree, grass };
    assets.ready = Boolean(sheet);
    return assets;
  })();
  return assetsPromise;
}

// 优先按兵团名关键词判别视觉原型（避开 battle-module.js 将含「火」字类别归入攻城器械的误差）
export function resolveUnitArchetype(unit) {
  const name = String(unit?.name || '');
  const cat = String(unit?.category || '');
  if (/喷火|基耶罗|深海航空/.test(name)) return 'flamer';
  if (/列车炮|随行舰炮|野驴炮|投石|攻城|Kamikaze|神风/.test(name)) return 'siege';
  if (/火枪|青岛|火器|铳|有明牙兵/.test(name)) return 'gunner';
  if (/铁鹞子|鸦儿军|玄甲军|甲胄骑兵|掷弹骑兵|索米突击|御林铁卫|海龙骑士|重骑|精骑/.test(name)) return 'heavy_cav';
  if (/选锋|奇兹尔|苏赫巴托尔|蒙古突骑|骑射/.test(name)) return 'horse_archer';
  if (/深海掠夺者骑手|轻骑|游骑/.test(name)) return 'light_cav';
  if (/幼明工兵|神火长枪|长枪|长矛|枪阵/.test(name)) return 'pikeman';
  if (/神臂弓|盾弩|弓|弩/.test(name)) return 'archer';
  if (/港区警备|御林军|北面武士|教廷|护教|步人甲|瓦兰吉|荣誉卫队|誓约卫队|花舞|披甲|重步|铁甲/.test(name)) return 'heavy_inf';
  if (/深海掠夺者|散兵|阿克萨|卑尔根|轻步|轻卒|卫队|民兵/.test(name)) return 'skirmisher';

  if (cat.includes('重骑')) return 'heavy_cav';
  if (cat.includes('骑射')) return 'horse_archer';
  if (cat.includes('轻骑')) return 'light_cav';
  if (cat.includes('枪') || cat.includes('矛')) return 'pikeman';
  if (cat.includes('重步')) return 'heavy_inf';
  if (cat.includes('弓') || cat.includes('弩')) return 'archer';
  if (cat.includes('火器')) return 'gunner';
  if (cat.includes('攻城')) return 'siege';
  return 'skirmisher';
}

function isRangedArchetype(arch) {
  return arch === 'archer' || arch === 'horse_archer' || arch === 'gunner' || arch === 'siege' || arch === 'flamer';
}

function isCavalryArchetype(arch) {
  return arch === 'heavy_cav' || arch === 'light_cav' || arch === 'horse_archer';
}

function isSiegeArchetype(arch) {
  return arch === 'siege' || arch === 'flamer';
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeOutCubic(t) { const u = 1 - clamp(t, 0, 1); return 1 - u * u * u; }
function easeInOutQuad(t) { const x = clamp(t, 0, 1); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }

function seededRandom(seedStart) {
  let s = seedStart >>> 0;
  return (n = 1) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 4294967296) * n;
  };
}

// ==================== 9 种地形原生像素底景缓存 ====================
const terrainPlates = new Map();

function getTerrainPlate(terrainName) {
  const key = (terrainName || '平原') + ':' + (assets.ready ? 1 : 0);
  if (terrainPlates.has(key)) return terrainPlates.get(key);
  const plate = document.createElement('canvas');
  plate.width = STAGE_W;
  plate.height = STAGE_H;
  const ctx = plate.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawTerrainBackdrop(ctx, terrainName || '平原');
  terrainPlates.set(key, plate);
  return plate;
}

function drawTerrainBackdrop(ctx, terrain) {
  const rnd = seededRandom(terrain.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 719));
  const r = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const oval = (cx, cy, rx, ry, c) => {
    for (let dy = -ry; dy <= ry; dy++) {
      const half = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy / (ry + 0.35)) ** 2)));
      r(cx - half, cy + dy, half * 2 + 1, 1, c);
    }
  };
  const drawProp = (name, x, y, scale = 1, flip = false) => {
    const img = assets.props[name];
    if (!img) return;
    const dw = Math.round(img.width * scale);
    const dh = Math.round(img.height * scale);
    oval(x, y - 1, Math.round(dw * 0.34), 3, 'rgba(38, 26, 38, 0.24)');
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (flip) {
      ctx.translate(Math.round(x + dw / 2), Math.round(y - dh));
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, dw, dh);
    } else {
      ctx.drawImage(img, Math.round(x - dw / 2), Math.round(y - dh), dw, dh);
    }
    ctx.restore();
  };

  const THEMES = {
    平原: {
      sky: ['#5c7ba8', '#7fa1c6', '#b8cde0', '#ebd9b9', '#f6e8c8'],
      sun: [384, 34, '#fff2bc', '#ffd584'],
      farHill: '#6c8598', nearHill: '#6d945f', nearHi: '#8eb26e',
      ground: ['#8aa35a', '#7c964f', '#9cb268', '#b7a770'],
      dust: '#c9b482',
    },
    戈壁: {
      sky: ['#6b5882', '#9b6a88', '#d48678', '#f0ad72', '#f7d494'],
      sun: [110, 36, '#fff3c4', '#ffbd69'],
      farHill: '#8d5d63', nearHill: '#b27556', nearHi: '#cf8e63',
      ground: ['#c5925d', '#b37f4f', '#d4a36d', '#9c6c4a'],
      dust: '#dfb682',
    },
    沙漠: {
      sky: ['#666a9e', '#9e7c9c', '#de997e', '#f4be7d', '#fae0a2'],
      sun: [370, 32, '#fff7cc', '#ffd078'],
      farHill: '#c9885b', nearHill: '#df9f60', nearHi: '#f3be78',
      ground: ['#e2b16c', '#d19d5a', '#efc47f', '#bd884c'],
      dust: '#f4d498',
    },
    驿道: {
      sky: ['#5a6f9c', '#8299be', '#bfc7d6', '#e8d4b2', '#f5e4c2'],
      sun: [130, 34, '#fff1c1', '#ffd080'],
      farHill: '#687990', nearHill: '#768c5e', nearHi: '#93a66e',
      ground: ['#8e9c5c', '#7f8c51', '#c7ae82', '#b0966c'],
      dust: '#d4be96',
      hasRoad: true,
    },
    丘陵: {
      sky: ['#55729c', '#7c9bbf', '#b5c7d8', '#e3d5b8', '#f2e5c6'],
      sun: [340, 30, '#fff3c6', '#ffd989'],
      farHill: '#667e8f', nearHill: '#698c5c', nearHi: '#8ba86a',
      ground: ['#849c5a', '#748d4d', '#98ae6a', '#ab9c6e'],
      dust: '#c2b384',
      highHills: true,
    },
    山地: {
      sky: ['#495d82', '#6e83a4', '#a4b2c4', '#d8cbb8', '#eadcc6'],
      sun: [250, 34, '#fff0c8', '#f0c482'],
      farHill: '#576278', nearHill: '#6d6b76', nearHi: '#8f8b92',
      ground: ['#8c8276', '#7a7066', '#a39789', '#6b625c'],
      dust: '#b8aa98',
      peaks: true,
    },
    林地: {
      sky: ['#466c7e', '#69929c', '#9ec0bc', '#d8dfbe', '#ecf0cc'],
      sun: [390, 32, '#fff7cc', '#d8e89e'],
      farHill: '#406666', nearHill: '#396b54', nearHi: '#568d5f',
      ground: ['#5d844c', '#4f7342', '#739958', '#8c7e54'],
      dust: '#9db074',
      forest: true,
    },
    城防: {
      sky: ['#4a5178', '#75668c', '#b47a82', '#df9d7a', '#f2c790'],
      sun: [96, 36, '#ffebb8', '#f5a566'],
      farHill: '#5e566e', nearHill: '#7d727c', nearHi: '#9e9296',
      ground: ['#a89a82', '#968770', '#baac93', '#7f7363'],
      dust: '#c9bba2',
      castle: true,
    },
    河谷: {
      sky: ['#5274a0', '#799ec4', '#b6cfe0', '#e6dac0', '#f5ebd0'],
      sun: [360, 30, '#fff4c8', '#ffd888'],
      farHill: '#5e7e94', nearHill: '#5d8a68', nearHi: '#7da678',
      ground: ['#7e9d62', '#6f8e56', '#94b072', '#b9a67a'],
      dust: '#c4ba8c',
      river: true,
    },
  };
  const th = THEMES[terrain] || THEMES['平原'];

  // 天空色带与像素云
  const skyH = 74;
  const bandH = Math.ceil(skyH / th.sky.length);
  th.sky.forEach((c, i) => r(0, i * bandH, STAGE_W, bandH, c));
  for (let i = 1; i < th.sky.length; i++) {
    for (let j = 0; j < 26; j++) {
      r(rnd(STAGE_W), i * bandH - 2 + rnd(4), 4 + rnd(16), 1, th.sky[i]);
    }
  }
  oval(th.sun[0], th.sun[1], 14, 14, th.sun[3]);
  oval(th.sun[0], th.sun[1], 10, 10, th.sun[2]);
  for (let i = 0; i < 9; i++) {
    const cx = rnd(STAGE_W - 40) + 10;
    const cy = 12 + rnd(32);
    const cw = 20 + rnd(34);
    r(cx, cy, cw, 3, 'rgba(255, 246, 224, 0.55)');
    r(cx + 4, cy - 3, cw - 8, 3, 'rgba(255, 250, 236, 0.72)');
  }

  // 远景山脉 / 丘陵 / 城垣
  const horizonY = 82;
  for (let x = 0; x < STAGE_W; x++) {
    const farAmp = th.peaks ? 24 : th.highHills ? 15 : 8;
    const fy = horizonY - 12 - Math.round(
      Math.abs(Math.sin(x / (th.peaks ? 28 : 44))) * farAmp +
      Math.sin(x / 17) * (th.peaks ? 5 : 2)
    );
    r(x, fy, 1, horizonY - fy + 6, th.farHill);
    if (th.peaks && fy < horizonY - 26) r(x, fy, 1, 3, '#efeae2');
    const nearAmp = th.highHills ? 11 : th.peaks ? 10 : 5;
    const ny = horizonY - 2 - Math.round(Math.sin(x / 32 + 1.2) * nearAmp + Math.cos(x / 13) * 2);
    r(x, ny, 1, horizonY - ny + 8, th.nearHill);
    r(x, ny, 1, 2, th.nearHi);
  }

  if (th.castle) {
    r(36, 52, STAGE_W - 72, 32, '#695f6e');
    r(36, 54, STAGE_W - 72, 28, '#877d88');
    for (let x = 40; x < STAGE_W - 44; x += 12) {
      r(x, 47, 7, 6, '#9d919a');
      r(x, 47, 7, 1, '#c4b8b8');
    }
    for (const tx of [90, 240, 390]) {
      r(tx - 16, 36, 32, 48, '#584e5e');
      r(tx - 14, 38, 28, 44, '#7c7180');
      r(tx - 18, 33, 36, 5, '#463848');
      r(tx - 15, 31, 30, 3, '#a84448');
      r(tx - 3, 48, 6, 10, '#2a202d');
    }
  }

  // 战场地面
  r(0, horizonY, STAGE_W, STAGE_H - horizonY, th.ground[0]);
  r(0, horizonY, STAGE_W, 4, th.ground[1]);
  for (let y = horizonY + 5; y < STAGE_H; y += 3) {
    const stripe = y % 6 === 0 ? th.ground[2] : th.ground[1];
    for (let j = 0; j < 14; j++) {
      r(rnd(STAGE_W), y, 6 + rnd(20), 1, stripe);
    }
  }
  for (let y = 96; y < 176; y++) {
    const spread = 128 + Math.round(Math.sin(y / 14) * 14);
    const x0 = Math.round(STAGE_W / 2 - spread);
    if (y % 2 === 0) r(x0, y, spread * 2, 1, th.dust + '55');
  }

  if (th.hasRoad) {
    r(0, 114, STAGE_W, 48, '#bfa67c');
    r(0, 114, STAGE_W, 2, '#917a56');
    r(0, 161, STAGE_W, 2, '#917a56');
    for (let i = 0; i < 85; i++) {
      r(rnd(STAGE_W), 117 + rnd(42), 5 + rnd(10), 2, i % 2 ? '#d4be96' : '#a88f68');
    }
  }

  if (th.river) {
    r(0, horizonY + 2, STAGE_W, 13, '#4c8ca0');
    r(0, horizonY + 2, STAGE_W, 2, '#d2c298');
    r(0, horizonY + 14, STAGE_W, 2, '#c4b388');
    for (let i = 0; i < 42; i++) {
      r(rnd(STAGE_W), horizonY + 4 + rnd(9), 6 + rnd(14), 1, i % 2 ? '#8ed0da' : '#356f87');
    }
  }

  // 像素剧场小件点缀边缘与后景（绝不遮挡中线交战区）
  if (th.forest) {
    drawProp('tree', 24, 96, 0.72);
    drawProp('tree', 84, 90, 0.62);
    drawProp('tree', 398, 90, 0.62, true);
    drawProp('tree', 456, 96, 0.74, true);
    drawProp('bush', 142, 92, 0.85);
    drawProp('bush', 338, 92, 0.85);
  } else if (th.castle) {
    drawProp('fence', 46, 98, 0.72);
    drawProp('fence', 434, 98, 0.72, true);
    drawProp('tent', 24, 102, 0.42);
    drawProp('tent', 456, 102, 0.42, true);
  } else if (terrain === '沙漠' || terrain === '戈壁') {
    drawProp('tent', 26, 98, 0.44);
    drawProp('tent', 454, 98, 0.44, true);
    drawProp('fence', 72, 96, 0.65);
    drawProp('fence', 408, 96, 0.65, true);
  } else {
    drawProp('tent', 24, 98, 0.44);
    drawProp('tent', 456, 98, 0.44, true);
    drawProp('tree', 64, 91, 0.56);
    drawProp('tree', 416, 91, 0.56, true);
    drawProp('fence', 112, 95, 0.62);
    drawProp('fence', 368, 95, 0.62, true);
    drawProp('bush', 158, 93, 0.72);
    drawProp('bush', 322, 93, 0.72);
  }

  for (let i = 0; i < 16; i++) {
    const gx = 18 + rnd(STAGE_W - 36);
    const gy = 100 + rnd(84);
    if (terrain === '沙漠' || terrain === '戈壁' || terrain === '山地' || terrain === '城防') {
      r(gx, gy, 3, 2, th.ground[3]);
      r(gx, gy, 2, 1, th.dust);
    } else {
      // 细腻像素草丛簇（边缘保留少量小花点缀，避免战场中央散落白花）
      r(gx, gy, 2, 1, th.ground[1]);
      r(gx - 1, gy - 2, 1, 2, th.ground[1]);
      r(gx + 1, gy - 3, 1, 3, th.ground[2]);
      r(gx + 3, gy - 2, 1, 2, th.ground[1]);
    }
  }
  if (assets.props.grass && terrain !== '沙漠' && terrain !== '戈壁' && terrain !== '山地' && terrain !== '城防') {
    ctx.drawImage(assets.props.grass, 24, 174, 10, 9);
    ctx.drawImage(assets.props.grass, STAGE_W - 38, 176, 10, 9);
  }
  r(0, STAGE_H - 4, STAGE_W, 4, 'rgba(30, 20, 30, 0.25)');
}

function drawWarPennant(ctx, x, y, side, time) {
  const dir = side === 'player' ? 1 : -1;
  const poleH = 26;
  ctx.fillStyle = INK;
  ctx.fillRect(Math.round(x), Math.round(y - poleH), 2, poleH);
  ctx.fillStyle = '#e5b85c';
  ctx.fillRect(Math.round(x), Math.round(y - poleH), 1, poleH);
  ctx.fillRect(Math.round(x - 1), Math.round(y - poleH - 2), 3, 2);
  const cMain = side === 'player' ? '#3676a8' : '#a6343c';
  const cDark = side === 'player' ? '#224870' : '#6e1e28';
  const cTrim = side === 'player' ? '#f6cb68' : '#d69c5a';
  for (let i = 1; i <= 16; i++) {
    const wave = Math.round(Math.sin(time * 5.2 + i * 0.45) * 1.4);
    const h = Math.max(3, 9 - Math.floor(i / 3));
    const px = Math.round(x + dir * i);
    const py = Math.round(y - poleH + 2 + wave);
    ctx.fillStyle = cDark;
    ctx.fillRect(px, py, 1, h + 1);
    ctx.fillStyle = cMain;
    ctx.fillRect(px, py, 1, h);
    if (i < 13) {
      ctx.fillStyle = cTrim;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

// ==================== 兵团列阵与兵卒实体构建 ====================
function soldierCountForUnit(u) {
  const arch = resolveUnitArchetype(u);
  const orig = Math.max(1, Number(u.origSquads) || Number(u.squads) || 1);
  if (isSiegeArchetype(arch)) return Math.min(3, orig);
  if (isCavalryArchetype(arch)) return Math.min(5, orig * 2);
  return Math.min(6, orig * 2);
}

function aliveCountForUnit(u, totalSlots) {
  const sq = Math.max(0, Number(u.squads) || 0);
  const orig = Math.max(1, Number(u.origSquads) || 1);
  if (sq <= 0 || Number(u.hp) <= 0) return 0;
  const ratio = Math.max(sq / orig, (Number(u.hp) || 0) / Math.max(1, Number(u.maxHp) || 1));
  return Math.max(1, Math.min(totalSlots, Math.ceil(totalSlots * ratio)));
}

function buildFormationActors(battle) {
  const actors = [];
  const buildSide = (units, side) => {
    const list = (units || []).map((u, idx) => ({
      unit: u,
      idx,
      arch: resolveUnitArchetype(u),
      total: soldierCountForUnit(u),
    }));
    // 前排近战/骑兵，后排远程/攻城
    const front = list.filter((item) => !isRangedArchetype(item.arch));
    const back = list.filter((item) => isRangedArchetype(item.arch));
    const ordered = [...front, ...back];
    const lanes = ordered.length || 1;

    ordered.forEach((item, groupIdx) => {
      const { unit, arch, total } = item;
      const alive = aliveCountForUnit(unit, total);
      const isRanged = isRangedArchetype(arch);
      const isCav = isCavalryArchetype(arch);
      const laneCenterY = lanes === 1
        ? 144
        : 120 + (groupIdx / Math.max(1, lanes - 1)) * 52;
      const baseX = side === 'player'
        ? (isRanged ? 86 : isCav ? 156 : 166)
        : (isRanged ? STAGE_W - 86 : isCav ? STAGE_W - 156 : STAGE_W - 166);
      const dir = side === 'player' ? 1 : -1;

      for (let k = 0; k < total; k++) {
        const col = Math.floor(k / 2);
        const row = k % 2;
        const xSpread = isSiegeArchetype(arch) ? 30 : isCav ? 24 : 18;
        const ySpread = total === 1 ? 0 : (row === 0 ? -11 : 11);
        const hx = clamp(baseX - dir * col * xSpread + (row ? -dir * 6 : 0), 34, STAGE_W - 34);
        const hy = clamp(laneCenterY + ySpread + (col % 2 ? 3 : -2), 108, 184);
        const isAlive = k < alive;
        actors.push({
          id: side + ':' + (unit.id || unit.name) + ':' + k,
          unitId: unit.id || unit.name,
          unitName: unit.name,
          side,
          arch,
          slotIndex: k,
          colIndex: col,
          homeX: hx,
          homeY: hy,
          x: hx,
          y: hy,
          facing: dir,
          pose: isAlive ? 'idle' : 'down',
          alive: isAlive,
          visible: isAlive,
          opacity: isAlive ? 1 : 0,
          flash: 0,
          recoilX: 0,
          jumpY: 0,
          routing: false,
          routSpeed: 78 + (k % 3) * 20,
          falling: false,
          panicMark: false,
          bobPhase: (groupIdx * 1.7 + k * 0.9) % 6.28,
          flankSign: groupIdx % 2 === 0 ? -1 : 1,
        });
      }
    });
  };
  buildSide(battle?.playerUnits, 'player');
  buildSide(battle?.enemyUnits, 'enemy');
  return actors;
}

// ==================== 主控制器 ====================
export class BattleStageController {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = STAGE_W;
    this.canvas.height = STAGE_H;
    this.canvas.className = 'battle-stage-canvas';
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this._flashCanvas = document.createElement('canvas');
    this._flashCanvas.width = 64;
    this._flashCanvas.height = 56;
    this._flashCtx = this._flashCanvas.getContext('2d');
    this._flashCtx.imageSmoothingEnabled = false;

    this.battleKey = '';
    this.terrain = '平原';
    this.actors = [];
    this.particles = [];
    this.projectiles = [];
    this.floatTexts = [];
    this.slashes = [];
    this.callout = null;
    this.shieldWallAlpha = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;

    this.playback = null;
    this.lastEventId = 0;
    this._lastEvent = null;
    this.hud = { playerPct: 1, enemyPct: 1, playerSquads: 0, enemySquads: 0, targetPlayerPct: 1, targetEnemyPct: 1 };
    this.rafId = 0;
    this.lastTs = 0;
    this.clock = 0;

    preloadBattleAssets().then(() => {
      terrainPlates.clear();
    });
  }

  mount(container) {
    if (!container) return;
    if (this.canvas.parentElement !== container) {
      container.innerHTML = '';
      container.appendChild(this.canvas);
    }
    this._ensureLoop();
  }

  unmount() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  reset() {
    this.battleKey = '';
    this.actors = [];
    this.particles = [];
    this.projectiles = [];
    this.floatTexts = [];
    this.slashes = [];
    this.callout = null;
    this.shieldWallAlpha = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.playback = null;
    this.lastEventId = 0;
    this._lastEvent = null;
  }

  isPlaying() {
    return Boolean(this.playback);
  }

  syncBattle(battle, pendingEvent = null) {
    if (!battle) return;
    const key = [
      battle.enemyName || '',
      battle.terrain || '',
      battle.location || '',
      (battle.playerUnits || []).map((u) => u.name).join(','),
    ].join('|');
    this.terrain = battle.terrain || '平原';

    if (pendingEvent && pendingEvent.id && pendingEvent.id !== this.lastEventId) {
      this.lastEventId = pendingEvent.id;
      this._lastEvent = pendingEvent;
      this.battleKey = key;
      this._startRoundPlayback(pendingEvent);
      this._ensureLoop();
      return;
    }

    if (this.playback && this.battleKey === key) {
      this._ensureLoop();
      return;
    }

    if (this.battleKey !== key || !this.actors.length) {
      this.battleKey = key;
      this.actors = buildFormationActors(battle);
      this.particles = [];
      this.projectiles = [];
      this.floatTexts = [];
      this.slashes = [];
      this.callout = null;
      this.playback = null;
    } else if (!battle.status || battle.status === 'fighting') {
      if ((Number(battle.round) || 0) === 0 && !pendingEvent) {
        this.callout = null;
        this.particles = [];
        this.projectiles = [];
        this.floatTexts = [];
        this.slashes = [];
      }
      this._applyStaticUnitCounts(battle);
    }
    this._syncHudFromBattle(battle, true);
    this._ensureLoop();
  }

  replayLast() {
    if (!this._lastEvent) return false;
    this._startRoundPlayback(this._lastEvent);
    this._ensureLoop();
    return true;
  }

  _syncHudFromBattle(battle, immediate = false) {
    const calc = (units) => {
      const list = units || [];
      const hp = list.reduce((s, u) => s + Math.max(0, Number(u.hp) || 0), 0);
      const maxHp = list.reduce((s, u) => s + Math.max(1, Number(u.maxHp) || 1), 0);
      const sq = list.reduce((s, u) => s + Math.max(0, Number(u.squads) || 0), 0);
      return { pct: maxHp ? clamp(hp / maxHp, 0, 1) : 0, sq };
    };
    const p = calc(battle?.playerUnits);
    const e = calc(battle?.enemyUnits);
    this.hud.targetPlayerPct = p.pct;
    this.hud.targetEnemyPct = e.pct;
    this.hud.playerSquads = p.sq;
    this.hud.enemySquads = e.sq;
    if (immediate) {
      this.hud.playerPct = p.pct;
      this.hud.enemyPct = e.pct;
    }
  }

  _applyStaticUnitCounts(battle) {
    const mapSide = (units, side) => {
      const byId = new Map((units || []).map((u) => [u.id || u.name, u]));
      const grouped = new Map();
      for (const a of this.actors) {
        if (a.side !== side) continue;
        if (!grouped.has(a.unitId)) grouped.set(a.unitId, []);
        grouped.get(a.unitId).push(a);
      }
      for (const [uid, list] of grouped) {
        const u = byId.get(uid);
        const alive = u ? aliveCountForUnit(u, list.length) : 0;
        list.forEach((a, idx) => {
          a.alive = idx < alive;
          a.visible = a.alive;
          a.opacity = a.alive ? 1 : 0;
          a.pose = a.alive ? 'idle' : 'down';
          a.x = a.homeX;
          a.y = a.homeY;
          a.facing = side === 'player' ? 1 : -1;
          a.routing = false;
          a.falling = false;
          a.panicMark = false;
        });
      }
    };
    mapSide(battle.playerUnits, 'player');
    mapSide(battle.enemyUnits, 'enemy');
  }

  _startRoundPlayback(ev) {
    const before = ev.beforeBattle || ev.afterBattle;
    const after = ev.afterBattle || ev.beforeBattle;
    this.terrain = after?.terrain || before?.terrain || this.terrain || '平原';
    this.actors = buildFormationActors(before);
    this._syncHudFromBattle(before, true);
    this.particles = [];
    this.projectiles = [];
    this.floatTexts = [];
    this.slashes = [];

    const markCasualties = (afterUnits, side) => {
      const byId = new Map((afterUnits || []).map((u) => [u.id || u.name, u]));
      const grouped = new Map();
      for (const a of this.actors) {
        if (a.side !== side) continue;
        if (!grouped.has(a.unitId)) grouped.set(a.unitId, []);
        grouped.get(a.unitId).push(a);
      }
      const victims = [];
      for (const [uid, list] of grouped) {
        const u = byId.get(uid);
        const nextAlive = u ? aliveCountForUnit(u, list.length) : 0;
        list.forEach((a, idx) => {
          if (a.alive && idx >= nextAlive) victims.push(a);
        });
      }
      return victims;
    };

    const enemyVictims = markCasualties(after?.enemyUnits, 'enemy');
    const playerVictims = markCasualties(after?.playerUnits, 'player');
    const enemyHasAliveAfter = (after?.enemyUnits || []).some((u) => Number(u.squads) > 0 && Number(u.hp) > 0);

    this.callout = {
      title: STANCE_LABELS[ev.stance] || '阵线接战',
      sub: STANCE_SUBS[ev.stance] || '',
      timer: 1.5,
      tone: ev.stance === 'retreat' ? 'warn' : ev.stance === 'hold' ? 'guard' : 'gold',
    };

    this.playback = {
      ev,
      t: 0,
      duration: ev.stance === 'retreat' ? 1.5 : (ev.status !== 'fighting' ? 2.2 : 1.62),
      playerFired: false,
      playerImpacted: false,
      enemyFired: false,
      enemyImpacted: false,
      finaleTriggered: false,
      enemyVictims,
      playerVictims,
      enemyCanCounter: ev.stance !== 'retreat' && (Number(ev.taken) > 0 || (enemyHasAliveAfter && ev.status === 'fighting')),
    };
  }

  // ==================== 粒子与弹道发射器 ====================
  _spawnDust(x, y, count = 4, dir = 0) {
    const dustCols = ['#e6d2a8', '#cbb284', '#a89068'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'dust',
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 4,
        vx: dir * (16 + Math.random() * 24) + (Math.random() - 0.5) * 18,
        vy: -8 - Math.random() * 18,
        size: 2 + Math.floor(Math.random() * 3),
        color: dustCols[i % dustCols.length],
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
      });
    }
  }

  _spawnSparks(x, y, count = 8, palette = ['#fff6cc', '#ffd166', '#ff8c42']) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 34 + Math.random() * 58;
      this.particles.push({
        kind: 'spark',
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        size: i % 3 === 0 ? 3 : 2,
        color: palette[i % palette.length],
        life: 0.22 + Math.random() * 0.2,
        maxLife: 0.42,
      });
    }
  }

  _spawnSmoke(x, y, dir, count = 6) {
    const cols = ['#f3efe6', '#d8d2c8', '#a8a29c'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'smoke',
        x: x + dir * (6 + Math.random() * 6),
        y: y - 16 + (Math.random() - 0.5) * 6,
        vx: dir * (18 + Math.random() * 26),
        vy: -14 - Math.random() * 16,
        size: 4 + Math.floor(Math.random() * 4),
        color: cols[i % cols.length],
        life: 0.48 + Math.random() * 0.32,
        maxLife: 0.8,
      });
    }
  }

  _spawnFireStream(x, y, targetX, targetY) {
    const cols = ['#fff199', '#ffb833', '#f25c2a', '#c9302c'];
    for (let i = 0; i < 18; i++) {
      const frac = i / 18;
      this.particles.push({
        kind: 'fire',
        x: lerp(x, targetX, frac * 0.25) + (Math.random() - 0.5) * 4,
        y: lerp(y, targetY, frac * 0.25) + (Math.random() - 0.5) * 5,
        vx: (targetX - x) * (1.5 + Math.random() * 0.7),
        vy: (targetY - y) * 1.1 - 8 + (Math.random() - 0.5) * 18,
        size: 3 + (i % 3),
        color: cols[i % cols.length],
        life: 0.3 + Math.random() * 0.18,
        maxLife: 0.48,
      });
    }
  }

  _spawnSlash(x, y, dir, color = '#fff2b2') {
    this.slashes.push({ x, y, dir, color, life: 0.28, maxLife: 0.28 });
  }

  _spawnFloatText(text, x, y, color = '#ffe588', sub = false) {
    this.floatTexts.push({
      text, x, y, color, sub,
      life: sub ? 1.18 : 1.0,
      maxLife: sub ? 1.18 : 1.0,
    });
  }

  _fireSideAttacks(side) {
    const attackers = this.actors.filter((a) => a.side === side && a.alive && !a.routing);
    const targets = this.actors.filter((a) => a.side !== side && a.alive && !a.routing);
    if (!attackers.length || !targets.length) return;
    const dir = side === 'player' ? 1 : -1;

    attackers.forEach((att, idx) => {
      const tgt = targets[idx % targets.length];
      if (att.arch === 'archer' || att.arch === 'horse_archer') {
        for (let volley = 0; volley < 2; volley++) {
          this.projectiles.push({
            kind: 'arrow',
            x0: att.x + dir * 10,
            y0: att.y - 22,
            x1: tgt.x + (Math.random() - 0.5) * 18,
            y1: tgt.y - 16 + (Math.random() - 0.5) * 10,
            arc: 28 + volley * 10,
            t: -volley * 0.12,
            dur: 0.24,
            color: side === 'player' ? '#f6d67a' : '#f29b8a',
          });
        }
      } else if (att.arch === 'gunner') {
        this._spawnSmoke(att.x + dir * 14, att.y, dir, 7);
        this._spawnSparks(att.x + dir * 18, att.y - 18, 5, ['#fff7be', '#ffb84d', '#f26430']);
        this.projectiles.push({
          kind: 'bullet',
          x0: att.x + dir * 18,
          y0: att.y - 18,
          x1: tgt.x,
          y1: tgt.y - 16,
          arc: 2,
          t: 0,
          dur: 0.14,
          color: '#fff3a8',
        });
      } else if (att.arch === 'siege') {
        this._spawnDust(att.x, att.y, 4, -dir);
        this.projectiles.push({
          kind: 'boulder',
          x0: att.x + dir * 8,
          y0: att.y - 28,
          x1: tgt.x,
          y1: tgt.y - 4,
          arc: 54,
          t: 0,
          dur: 0.28,
          color: '#b8c0d4',
        });
      } else if (att.arch === 'flamer') {
        this._spawnFireStream(att.x + dir * 22, att.y - 15, tgt.x, tgt.y - 14);
      } else {
        const clashX = Math.round(lerp(att.x, tgt.x, 0.55));
        const clashY = Math.round(lerp(att.y, tgt.y, 0.45));
        this._spawnSlash(clashX, clashY - 18, dir, side === 'player' ? '#fff0a8' : '#ff9b8a');
        this._spawnSparks(clashX, clashY - 16, 7);
        this._spawnDust(clashX, clashY, 4, -dir);
      }
    });
  }

  _applyImpact(targetSide, dmg, victims, counterNotes) {
    const defenders = this.actors.filter((a) => a.side === targetSide && a.alive && !a.routing);
    const knockDir = targetSide === 'enemy' ? 1 : -1;

    for (const d of defenders) {
      d.flash = 0.24;
      d.recoilX = knockDir * (9 + Math.random() * 5);
      d.pose = 'hurt';
      this._spawnDust(d.x, d.y, 2, knockDir);
    }
    this.shakeTime = 0.24;
    this.shakeMag = dmg >= 140 ? 4.4 : 2.8;

    // 折损减员：一部分倒地受挫，一部分惊慌转身溃逃
    victims.forEach((v, idx) => {
      v.alive = false;
      v.flash = 0.28;
      const shouldRout = idx % 2 === 1 && !isSiegeArchetype(v.arch);
      if (shouldRout) {
        v.routing = true;
        v.panicMark = true;
        v.facing = targetSide === 'enemy' ? 1 : -1;
        v.pose = 'march';
        this._spawnDust(v.x, v.y, 5, -v.facing);
      } else {
        v.falling = true;
        v.pose = 'down';
        v.jumpY = -4;
        this._spawnSparks(v.x, v.y - 14, 7, ['#ffecd2', '#ff8c66', '#d9483b']);
        this._spawnDust(v.x, v.y, 5, knockDir);
      }
    });

    const cx = targetSide === 'enemy' ? 336 : 144;
    if (dmg > 0) {
      this._spawnFloatText('-' + dmg, cx, 82, targetSide === 'enemy' ? '#ffe278' : '#ff9280', false);
    }
    if (Array.isArray(counterNotes) && counterNotes.length) {
      const raw = String(counterNotes[0]);
      const label = raw.length > 11 ? raw.slice(0, 10) + '…' : raw;
      this._spawnFloatText(label, cx, 60, '#96f5c8', true);
    }
    if (victims.length) {
      this._spawnFloatText('阵脚受挫！', cx, 102, '#ffb685', true);
    }
  }

  _triggerFinale(status) {
    if (status === 'win') {
      for (const a of this.actors) {
        if (a.side === 'enemy' && a.visible && !a.falling) {
          a.alive = false;
          a.routing = true;
          a.panicMark = true;
          a.facing = 1;
          a.pose = 'march';
          a.routSpeed = 95 + Math.random() * 40;
          this._spawnDust(a.x, a.y, 4, -1);
        } else if (a.side === 'player' && a.alive) {
          a.pose = 'idle';
          a.jumpY = -7;
        }
      }
      this.callout = { title: '大破敌阵 · 战局告捷', sub: '敌军全线溃散', timer: 4.5, tone: 'win' };
    } else if (status === 'lose') {
      for (const a of this.actors) {
        if (a.side === 'player' && a.visible && !a.falling) {
          a.alive = false;
          a.routing = true;
          a.panicMark = true;
          a.facing = -1;
          a.pose = 'march';
          a.routSpeed = 95 + Math.random() * 40;
          this._spawnDust(a.x, a.y, 4, 1);
        }
      }
      this.callout = { title: '阵线崩溃 · 暂避锋芒', sub: '我军后撤重整', timer: 4.5, tone: 'lose' };
    } else if (status === 'retreat') {
      this.callout = { title: '鸣金撤退 · 脱离战场', sub: '全军整队收兵', timer: 4.0, tone: 'warn' };
    }
  }

  // ==================== 主更新循环 ====================
  _ensureLoop() {
    if (this.rafId) return;
    this.lastTs = performance.now();
    const tick = (ts) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this._update(dt);
      this._render();
      if (this.canvas.isConnected) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = 0;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _update(dt) {
    this.clock += dt;
    this.hud.playerPct = lerp(this.hud.playerPct, this.hud.targetPlayerPct, Math.min(1, dt * 8));
    this.hud.enemyPct = lerp(this.hud.enemyPct, this.hud.targetEnemyPct, Math.min(1, dt * 8));
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.shieldWallAlpha > 0) this.shieldWallAlpha = Math.max(0, this.shieldWallAlpha - dt * 1.1);

    if (this.callout) {
      this.callout.timer -= dt;
      if (this.callout.timer <= 0) this.callout = null;
    }

    if (this.playback) {
      const pb = this.playback;
      const { ev } = pb;
      pb.t += dt;
      const t = pb.t;

      if (ev.stance === 'retreat') {
        for (const a of this.actors) {
          if (a.side === 'player' && a.alive) {
            a.facing = -1;
            a.pose = 'march';
            a.x -= 115 * dt;
            if (Math.random() < dt * 8) this._spawnDust(a.x + 8, a.y, 1, 1);
            if (a.x < -34) a.visible = false;
          } else if (a.side === 'enemy' && a.alive) {
            a.pose = t < 0.7 ? 'march' : 'idle';
            a.x = lerp(a.homeX, a.homeX - 24, easeOutCubic(t / 0.7));
          }
        }
        if (!pb.finaleTriggered && t >= 0.75) {
          pb.finaleTriggered = true;
          this._triggerFinale('retreat');
        }
      } else {
        if (t < 0.44) {
          const p = easeInOutQuad(t / 0.44);
          if (ev.stance === 'hold') this.shieldWallAlpha = Math.max(this.shieldWallAlpha, 0.76);
          for (const a of this.actors) {
            if (!a.alive || a.routing) continue;
            const isRanged = isRangedArchetype(a.arch);
            const stagger = (a.colIndex || 0) * (isCavalryArchetype(a.arch) ? 20 : 14);
            if (a.side === 'player') {
              const clashX = isRanged
                ? a.homeX + (ev.stance === 'assault' ? 22 : 10)
                : (ev.stance === 'hold'
                  ? a.homeX + 18
                  : (ev.stance === 'assault' ? 234 : 222) - stagger);
              a.x = lerp(a.homeX, clashX, p);
              if (ev.stance === 'flank' && !isRanged) {
                a.y = a.homeY + Math.sin(p * Math.PI) * 22 * a.flankSign;
              } else {
                a.y = a.homeY;
              }
              a.pose = p > 0.68 ? 'attack' : 'march';
              if ((ev.stance === 'assault' || ev.stance === 'flank') && Math.random() < dt * 10) {
                this._spawnDust(a.x - 8, a.y, 1, -1);
              }
            } else {
              const meetX = isRanged
                ? a.homeX - 6
                : Math.min(a.homeX, 260 + stagger);
              a.x = lerp(a.homeX, meetX, p * 0.88);
              a.pose = p > 0.74 ? 'attack' : 'march';
            }
          }
        }

        if (!pb.playerFired && t >= 0.34) {
          pb.playerFired = true;
          this._fireSideAttacks('player');
        }
        if (!pb.playerImpacted && t >= 0.56) {
          pb.playerImpacted = true;
          this._applyImpact('enemy', ev.damage || 0, pb.enemyVictims, ev.playerNotes);
          this._syncHudFromBattle({ playerUnits: ev.beforeBattle?.playerUnits, enemyUnits: ev.afterBattle?.enemyUnits }, false);
        }

        if (t >= 0.66 && t < 1.14) {
          const p2 = easeInOutQuad((t - 0.66) / 0.42);
          for (const a of this.actors) {
            if (!a.alive || a.routing) continue;
            const isRanged = isRangedArchetype(a.arch);
            if (a.side === 'player') {
              a.x = lerp(a.x, a.homeX + (isRanged ? 0 : 10), Math.min(1, dt * 6));
              a.y = lerp(a.y, a.homeY, Math.min(1, dt * 6));
              if (a.pose !== 'hurt') a.pose = t < 0.84 ? 'march' : 'idle';
            } else if (pb.enemyCanCounter) {
              const stagger = (a.colIndex || 0) * (isCavalryArchetype(a.arch) ? 20 : 14);
              const clashX = isRanged ? a.homeX - 12 : 246 + stagger;
              a.x = lerp(a.homeX - 16, clashX, p2);
              a.pose = p2 > 0.68 ? 'attack' : 'march';
            }
          }
        }

        if (pb.enemyCanCounter && !pb.enemyFired && t >= 0.88) {
          pb.enemyFired = true;
          this._fireSideAttacks('enemy');
        }
        if (pb.enemyCanCounter && !pb.enemyImpacted && t >= 1.08) {
          pb.enemyImpacted = true;
          this._applyImpact('player', ev.taken || 0, pb.playerVictims, ev.enemyNotes);
          this._syncHudFromBattle(ev.afterBattle, false);
        }

        const finaleAt = pb.enemyCanCounter ? 1.18 : 0.88;
        if (t >= finaleAt) {
          if (ev.status !== 'fighting' && !pb.finaleTriggered) {
            pb.finaleTriggered = true;
            this._triggerFinale(ev.status);
          }
          for (const a of this.actors) {
            if (!a.alive || a.routing) continue;
            a.x = lerp(a.x, a.homeX, Math.min(1, dt * 6.5));
            a.y = lerp(a.y, a.homeY, Math.min(1, dt * 6.5));
            const dist = Math.abs(a.x - a.homeX) + Math.abs(a.y - a.homeY);
            if (a.pose !== 'hurt' || a.flash <= 0) {
              a.pose = dist > 3 ? 'march' : 'idle';
            }
          }
        }
      }

      if (pb.t >= pb.duration) {
        this.playback = null;
        if (ev.status === 'fighting') {
          for (const a of this.actors) {
            if (a.alive) {
              a.x = a.homeX;
              a.y = a.homeY;
              a.pose = 'idle';
            }
          }
        }
      }
    }

    for (const a of this.actors) {
      if (a.flash > 0) a.flash = Math.max(0, a.flash - dt);
      if (Math.abs(a.recoilX) > 0.1) a.recoilX *= Math.pow(0.015, dt);
      else a.recoilX = 0;
      if (a.jumpY < 0) a.jumpY = Math.min(0, a.jumpY + 26 * dt);

      if (a.routing && a.visible) {
        a.x += a.facing * a.routSpeed * dt;
        a.pose = 'march';
        if (Math.random() < dt * 9) this._spawnDust(a.x - a.facing * 8, a.y, 1, -a.facing);
        if (a.x < -38 || a.x > STAGE_W + 38) a.visible = false;
      }
      if (a.falling && a.visible && !this.playback) {
        a.opacity = Math.max(0.4, a.opacity - dt * 0.35);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.t += dt;
      if (pr.t >= pr.dur) {
        if (pr.kind === 'boulder') {
          this._spawnDust(pr.x1, pr.y1, 8, 0);
          this._spawnSparks(pr.x1, pr.y1 - 4, 8, ['#e8d4a2', '#b8a080', '#ffcf70']);
          this.shakeTime = Math.max(this.shakeTime, 0.22);
          this.shakeMag = Math.max(this.shakeMag, 4.6);
        } else {
          this._spawnSparks(pr.x1, pr.y1, 3, ['#fff4c4', '#ffab5e']);
        }
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { this.particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'spark') pt.vy += 120 * dt;
      else if (pt.kind === 'dust' || pt.kind === 'smoke') {
        pt.vx *= Math.pow(0.25, dt);
        pt.vy *= Math.pow(0.4, dt);
      }
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life -= dt;
      ft.y -= 16 * dt;
      if (ft.life <= 0) this.floatTexts.splice(i, 1);
    }
  }

  // ==================== 像素渲染 ====================
  _render() {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);

    const sx = this.shakeTime > 0 ? Math.round((Math.random() - 0.5) * 2 * this.shakeMag) : 0;
    const sy = this.shakeTime > 0 ? Math.round((Math.random() - 0.5) * 2 * this.shakeMag) : 0;

    ctx.save();
    ctx.translate(sx, sy);

    ctx.drawImage(getTerrainPlate(this.terrain), 0, 0);
    drawWarPennant(ctx, 18, 114, 'player', this.clock);
    drawWarPennant(ctx, STAGE_W - 18, 114, 'enemy', this.clock + 1.2);

    if (this.shieldWallAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = this.shieldWallAlpha * 0.65;
      ctx.fillStyle = '#f8d274';
      ctx.fillRect(184, 98, 3, 86);
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(185, 102, 1, 78);
      ctx.restore();
    }

    const sorted = [...this.actors].filter((a) => a.visible).sort((a, b) => a.y - b.y);
    const m = assets.manifest;
    for (const a of sorted) {
      this._drawActor(ctx, a, m);
    }

    for (const sl of this.slashes) {
      const alpha = clamp(sl.life / sl.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sl.color;
      const x = Math.round(sl.x);
      const y = Math.round(sl.y);
      for (let i = -8; i <= 8; i += 2) {
        const ox = Math.round(sl.dir * (4 - Math.abs(i) * 0.45));
        ctx.fillRect(x + ox, y + i, 3, 2);
      }
      ctx.restore();
    }

    for (const pr of this.projectiles) {
      if (pr.t < 0) continue;
      const u = clamp(pr.t / pr.dur, 0, 1);
      const px = lerp(pr.x0, pr.x1, u);
      const py = lerp(pr.y0, pr.y1, u) - Math.sin(u * Math.PI) * pr.arc;
      const dir = pr.x1 >= pr.x0 ? 1 : -1;
      if (pr.kind === 'arrow') {
        ctx.fillStyle = INK;
        ctx.fillRect(Math.round(px - 4), Math.round(py - 1), 9, 3);
        ctx.fillStyle = pr.color;
        ctx.fillRect(Math.round(px - 3), Math.round(py), 7, 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(px + dir * 3), Math.round(py), 2, 1);
      } else if (pr.kind === 'bullet') {
        ctx.fillStyle = pr.color;
        ctx.fillRect(Math.round(px - dir * 8), Math.round(py), 10, 2);
      } else if (pr.kind === 'boulder') {
        ctx.fillStyle = INK;
        ctx.fillRect(Math.round(px - 4), Math.round(py - 4), 8, 8);
        ctx.fillStyle = '#9aa4ba';
        ctx.fillRect(Math.round(px - 3), Math.round(py - 3), 6, 6);
        ctx.fillStyle = '#dce2ef';
        ctx.fillRect(Math.round(px - 2), Math.round(py - 2), 3, 2);
      }
    }

    for (const pt of this.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = pt.kind === 'smoke' ? alpha * 0.78 : alpha;
      ctx.fillStyle = pt.color;
      const s = pt.kind === 'smoke' ? Math.round(pt.size * (1.4 - alpha * 0.4)) : pt.size;
      ctx.fillRect(Math.round(pt.x - s / 2), Math.round(pt.y - s / 2), s, s);
      ctx.restore();
    }

    for (const ft of this.floatTexts) {
      const alpha = clamp(ft.life / Math.min(0.45, ft.maxLife), 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = ft.sub ? FONT_SUB : FONT_DMG;
      ctx.textAlign = 'center';
      const fx = Math.round(ft.x);
      const fy = Math.round(ft.y);
      if (ft.sub) {
        const tw = Math.ceil(ctx.measureText(ft.text).width) + 10;
        ctx.fillStyle = 'rgba(30, 18, 28, 0.82)';
        ctx.fillRect(Math.round(fx - tw / 2), fy - 10, tw, 13);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, fx, fy);
      } else {
        ctx.lineWidth = 3;
        ctx.strokeStyle = INK;
        ctx.strokeText(ft.text, fx, fy);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, fx, fy);
      }
      ctx.restore();
    }

    ctx.restore();

    this._drawSideHud(ctx);

    if (this.callout) {
      const alpha = clamp(this.callout.timer / 0.35, 0, 1);
      const w = 224;
      const h = this.callout.sub ? 30 : 20;
      const x = Math.round((STAGE_W - w) / 2);
      const y = 7;
      ctx.save();
      ctx.globalAlpha = alpha * 0.94;
      const bg = this.callout.tone === 'win' ? '#254a36'
        : this.callout.tone === 'lose' ? '#5e2024'
        : this.callout.tone === 'guard' ? '#233b56'
        : '#35222a';
      const border = this.callout.tone === 'win' ? '#8ce0a8'
        : this.callout.tone === 'lose' ? '#f29086'
        : '#ecc56c';
      ctx.fillStyle = INK;
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = border;
      ctx.fillRect(x, y, w, 1);
      ctx.fillRect(x, y + h - 1, w, 1);
      ctx.fillRect(x, y, 2, h);
      ctx.fillRect(x + w - 2, y, 2, h);
      ctx.textAlign = 'center';
      ctx.font = FONT_SERIF;
      ctx.fillStyle = '#fff4d4';
      ctx.fillText(this.callout.title, STAGE_W / 2, y + 14);
      if (this.callout.sub) {
        ctx.font = FONT_TINY;
        ctx.fillStyle = '#e7d4b4';
        ctx.fillText(this.callout.sub, STAGE_W / 2, y + 25);
      }
      ctx.restore();
    }
  }

  _drawSideHud(ctx) {
    const barW = 104;
    const barH = 7;
    const y = 9;
    // 我军（左上）
    ctx.fillStyle = INK;
    ctx.fillRect(9, y - 1, barW + 2, barH + 2);
    ctx.fillStyle = 'rgba(24, 18, 26, 0.78)';
    ctx.fillRect(10, y, barW, barH);
    const pw = Math.round(barW * clamp(this.hud.playerPct, 0, 1));
    if (pw > 0) {
      ctx.fillStyle = '#3c84bd';
      ctx.fillRect(10, y, pw, barH);
      ctx.fillStyle = '#7ec4f2';
      ctx.fillRect(10, y, pw, 2);
    }
    ctx.font = FONT_TINY;
    ctx.textAlign = 'left';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    const pTxt = '我军 ' + this.hud.playerSquads + '队';
    ctx.strokeText(pTxt, 10, y + 19);
    ctx.fillStyle = '#f6e7c6';
    ctx.fillText(pTxt, 10, y + 19);

    // 敌军（右上）
    const ex = STAGE_W - 10 - barW;
    ctx.fillStyle = INK;
    ctx.fillRect(ex - 1, y - 1, barW + 2, barH + 2);
    ctx.fillStyle = 'rgba(24, 18, 26, 0.78)';
    ctx.fillRect(ex, y, barW, barH);
    const ew = Math.round(barW * clamp(this.hud.enemyPct, 0, 1));
    if (ew > 0) {
      ctx.fillStyle = '#b93f46';
      ctx.fillRect(ex + barW - ew, y, ew, barH);
      ctx.fillStyle = '#eb7d78';
      ctx.fillRect(ex + barW - ew, y, ew, 2);
    }
    ctx.textAlign = 'right';
    const eTxt = '敌军 ' + this.hud.enemySquads + '队';
    ctx.strokeText(eTxt, STAGE_W - 10, y + 19);
    ctx.fillStyle = '#ffd2c8';
    ctx.fillText(eTxt, STAGE_W - 10, y + 19);
  }

  _drawActor(ctx, a, manifest) {
    const bob = a.pose === 'idle'
      ? Math.round(Math.sin(this.clock * 3.4 + a.bobPhase) * 0.7)
      : a.pose === 'march'
        ? (Math.floor(this.clock * 11 + a.bobPhase) % 2 === 0 ? -1 : 0)
        : 0;
    const drawX = Math.round(a.x + a.recoilX);
    const drawY = Math.round(a.y + a.jumpY + bob);

    ctx.save();
    ctx.globalAlpha = a.opacity;

    if (assets.sheet && manifest) {
      const rowKey = a.arch + ':' + a.side;
      const rowIdx = manifest.rows?.[rowKey] ?? 0;
      let poseName = a.pose;
      if (poseName === 'march' && Math.floor(this.clock * 10 + a.bobPhase) % 2 === 1) {
        poseName = 'idle';
      }
      const colIdx = Math.max(0, (manifest.poses || []).indexOf(poseName));
      const cw = manifest.cellWidth || 64;
      const ch = manifest.cellHeight || 56;
      const gy = manifest.groundY || 51;
      const sx = colIdx * cw;
      const sy = rowIdx * ch;

      ctx.save();
      ctx.translate(drawX, drawY - gy);
      if (a.facing < 0) ctx.scale(-1, 1);
      if (a.flash > 0 && this._flashCtx) {
        const fc = this._flashCtx;
        if (this._flashCanvas.width !== cw || this._flashCanvas.height !== ch) {
          this._flashCanvas.width = cw;
          this._flashCanvas.height = ch;
          fc.imageSmoothingEnabled = false;
        }
        fc.clearRect(0, 0, cw, ch);
        fc.globalCompositeOperation = 'source-over';
        fc.drawImage(assets.sheet, sx, sy, cw, ch, 0, 0, cw, ch);
        fc.globalCompositeOperation = 'source-atop';
        fc.fillStyle = 'rgba(255, 250, 236, 0.78)';
        fc.fillRect(0, 0, cw, ch);
        fc.globalCompositeOperation = 'source-over';
        ctx.drawImage(this._flashCanvas, -Math.round(cw / 2), 0);
      } else {
        ctx.drawImage(assets.sheet, sx, sy, cw, ch, -Math.round(cw / 2), 0, cw, ch);
      }
      ctx.restore();
    } else {
      ctx.fillStyle = a.side === 'player' ? '#4e8ec2' : '#c44b52';
      ctx.fillRect(drawX - 6, drawY - 18, 12, 18);
    }

    if (a.panicMark) {
      const py = drawY - 40 + Math.round(Math.sin(this.clock * 18) * 1.5);
      ctx.fillStyle = INK;
      ctx.fillRect(drawX - 3, py - 9, 7, 11);
      ctx.fillStyle = '#ffdf6b';
      ctx.fillRect(drawX - 2, py - 8, 5, 9);
      ctx.fillStyle = '#a8222a';
      ctx.fillRect(drawX, py - 7, 1, 4);
      ctx.fillRect(drawX, py - 1, 1, 1);
    }

    ctx.restore();
  }
}

// ==================== 样例预览用本地模拟回合（不改真实存档） ====================
export function simulatePreviewRound(battle, stance) {
  const before = structuredClone(battle);
  const after = structuredClone(battle);
  after.round = (Number(after.round) || 0) + 1;
  if (stance === 'retreat') {
    after.status = 'retreat';
    return {
      stance,
      round: after.round,
      status: 'retreat',
      damage: 0,
      taken: 0,
      playerNotes: [],
      enemyNotes: [],
      beforeBattle: before,
      afterBattle: after,
      message: '样例演武：鸣金撤退，全军脱离接触。',
    };
  }
  const mult = stance === 'assault' ? 1.32 : stance === 'flank' ? 1.16 : stance === 'hold' ? 0.84 : 1;
  const defMult = stance === 'hold' ? 1.45 : stance === 'assault' ? 0.8 : 1;
  const pAlive = after.playerUnits.filter((u) => u.squads > 0 && u.hp > 0);
  const eAlive = after.enemyUnits.filter((u) => u.squads > 0 && u.hp > 0);
  const rawDmg = Math.max(40, Math.round(pAlive.reduce((s, u) => s + (u.atk || 40) * u.squads, 0) * 0.45 * mult));
  const perEnemy = eAlive.length ? Math.max(24, Math.round(rawDmg / eAlive.length)) : 0;
  let actualDmg = 0;
  for (const u of eAlive) {
    const dealt = Math.min(u.hp, perEnemy);
    u.hp = Math.max(0, u.hp - dealt);
    u.squads = u.hp > 0 ? Math.max(1, Math.ceil(u.hp / Math.max(1, u.hpPerSquad || 60))) : 0;
    actualDmg += dealt;
  }
  const eStill = after.enemyUnits.filter((u) => u.squads > 0 && u.hp > 0);
  let actualTaken = 0;
  if (eStill.length) {
    const rawTaken = Math.max(24, Math.round(eStill.reduce((s, u) => s + (u.atk || 34) * u.squads, 0) * 0.36 / defMult));
    const perPlayer = pAlive.length ? Math.max(12, Math.round(rawTaken / pAlive.length)) : 0;
    for (const u of pAlive) {
      const dealt = Math.min(u.hp, perPlayer);
      u.hp = Math.max(0, u.hp - dealt);
      u.squads = u.hp > 0 ? Math.max(1, Math.ceil(u.hp / Math.max(1, u.hpPerSquad || 80))) : 0;
      actualTaken += dealt;
    }
  }
  const status = !after.enemyUnits.some((u) => u.squads > 0)
    ? 'win'
    : !after.playerUnits.some((u) => u.squads > 0)
      ? 'lose'
      : after.round >= 8
        ? 'win'
        : 'fighting';
  after.status = status;
  return {
    stance,
    round: after.round,
    status,
    damage: actualDmg,
    taken: actualTaken,
    playerNotes: stance === 'flank' ? ['侧翼突袭克制敌阵'] : [],
    enemyNotes: [],
    beforeBattle: before,
    afterBattle: after,
    message: status === 'win'
      ? '样例演武：第 ' + after.round + ' 回合大破' + after.enemyName + '！'
      : '样例演武：第 ' + after.round + ' 回合，造成 ' + actualDmg + '，承受 ' + actualTaken,
  };
}

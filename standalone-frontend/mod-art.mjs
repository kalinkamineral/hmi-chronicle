// CK3《幻萌入侵》全系列创意工坊模组美术桥接器
// 自动扫描本机 6 个关联 CK3 Mod（主扩展 / 角色包 / 婚舰通用库 / 誓约场景包 / 少女前线 / 明日方舟重制版），
// 建立 100% 匹配的三池角色与 12 领主立绘索引 + 全量事件/奇观/地标/宫廷/誓约/情书 CG 索引，
// 并通过常驻 Pillow worker 按需将 .dds 解码为本地缓存 .webp。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(__dirname, 'tools', 'dds-worker.py');
const CACHE_DIR = path.join(__dirname, '.cache', 'mod-art');

const MOD_DEFS = [
  { id: '2973143830', key: 'expand', label: '幻萌入侵·一年战争异闻录（主扩展）' },
  { id: '2224124758', key: 'base', label: '幻萌入侵角色包（舰娘/深海/杂项立绘与原画）' },
  { id: '3009113176', key: 'hunjian', label: '婚舰通用库（圣建/誓约事件场景）' },
  { id: '3818986521', key: 'oath', label: '幻萌入侵·誓约场景包（誓约与情书 CG）' },
  { id: '2824455388', key: 'gf', label: '少女前线（格里芬人形立绘与原画）' },
  { id: '2839796643', key: 'ark', label: '明日方舟重制版（罗德岛干员立绘）' },
];

// 867 剧本 12 位核心领主与常见历史别名 -> 模组立绘标准角色 ID
const CANONICAL_ALIASES = {
  张长春: 'wsg_Changchun',
  长春: 'wsg_Changchun',
  朱邪鞍山: 'wsg_Anshan',
  鞍山: 'wsg_Anshan',
  李青霞: 'wsg_Vulcan',
  伏尔坎: 'wsg_Vulcan',
  武藏: 'wsg_Musashi',
  列克星敦: 'wsg_Lexington',
  '列克星敦(CV-2)': 'wsg_Lexington',
  '列克星敦(CV-16)': 'wsg_newLexington',
  Z1: 'wsg_Z1',
  蕾贝尔: 'wsg_Z1',
  '蕾贝尔·诺蒂卡斯': 'wsg_Z1',
  'Z1·蕾贝尔': 'wsg_Z1',
  声望: 'wsg_Renown',
  安条克大公声望: 'wsg_Renown',
  伦道夫: 'wsg_Randolph',
  '伦道夫·亚辛': 'wsg_Randolph',
  初夏: 'wsg_Hatsunatsu',
  '初夏·穆斯里姆': 'wsg_Hatsunatsu',
  海达人: 'wsg_Haida',
  海达: 'wsg_Haida',
  大凤: 'wsg_Taihou',
  初姬: 'wsg_G15',
  赤城: 'wsg_Akagi',
  张赤城: 'wsg_Akagi',
  海圻: 'wsg_HaiChi',
  曹海圻: 'wsg_HaiChi',
  萨拉托加: 'wsg_Saratoga',
  毛奇: 'wsg_Moltke',
  大淀: 'wsg_Ooyodo',
  奥丁: 'wsg_Odin',
  无畏: 'wsg_Impavido',
  胡德: 'wsg_Hood',
  俾斯麦: 'wsg_Bismarck',
  提尔比茨: 'wsg_Tirpitz',
  威尔士亲王: 'wsg_PrinceofWales',
  维内托: 'wsg_VittorioVeneto',
  黎塞留: 'wsg_Richelieu',
  企业: 'wsg_Enterprise',
  密苏里: 'wsg_Missouri',
  大和: 'wsg_Yamato',
  雪风: 'wsg_Yukikaze',
  丹阳: 'wsg_Yukikaze',
  逸仙: 'wsg_YatSen',
  平海: 'wsg_PingHai',
  宁海: 'wsg_NingHai',
  重庆: 'wsg_Chongqing',
  应瑞: 'wsg_YingSwei',
  肇和: 'wsg_ChaoHo',
  索米: 'tactics_GFSuomi',
};

// 重要据点 -> 精选 CK3 模组地标 / 故事 CG
const SITE_CG_MAP = {
  s_jinchang: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_mogao_caves.dds', title: '瓜州 · 莫高窟与河西风物' },
  s_dunhuang: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_mogao_caves.dds', title: '沙州 · 敦煌莫高窟' },
  s_lingwu: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/hm_hexi_liberation.dds', title: '灵武 · 河西朔方雄镇' },
  s_changan: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_the_great_city_changan.dds', title: '京兆 · 大唐长安城' },
  s_luoyang: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_chinese_city_walls.dds', title: '洛阳 · 东都城阙' },
  s_kaifeng: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_chinese_canal.dds', title: '汴州 · 运河通衢' },
  s_nanhai: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_hepu_harbor.dds', title: '广州 · 南海通商良港' },
  s_huating: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_blue_haven.dds', title: '华亭 · 东方圣地魔都港' },
  s_hangzhou: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_chinese_garden.dds', title: '杭州 · 江南水乡园林' },
  s_chengdu: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_wuhou_shrine.dds', title: '成都 · 锦官城与武侯祠' },
  s_dengzhou: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_lvshun_harbor.dds', title: '登州 · 渤海咽喉军港' },
  s_lvshun: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_lvshun_harbor.dds', title: '旅顺 · 东方海军要港' },
  s_lhasa: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_potala.dds', title: '逻些 · 雪域红山宫殿' },
  s_kashgar: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_kashgar_hive.dds', title: '疏勒 · 喀什绿洲城寨' },
  s_kyo: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_chinese_temple.dds', title: '平安京 · 扶桑朱门古刹' },
  s_dagon: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_natural_selection_atoll.dds', title: '大光 · 南洋环礁泊地' },
  s_anuradhapura: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_mahabodhi.dds', title: '楞迦 · 古寺佛塔港' },
  s_isfahan: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/hatsunatsu_story.dds', title: '伊斯法罕 · 波斯高原烽火' },
  s_baghdad: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_middle_east_civic.dds', title: '巴格达 · 两河圆城' },
  s_ghazza: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_gaza_tunnels.dds', title: '加沙 · 黎凡特岸防阵地' },
  s_jerusalem: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_jerusalem_council.dds', title: '耶路撒冷 · 圣城议会' },
  s_antiocheia: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_antioch_cathedral.dds', title: '安条克 · 叙利亚雄关大堂' },
  s_constantinopolis: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_mediterranean_harbor.dds', title: '君士坦丁堡 · 金角湾' },
  s_bari: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/z1_story.dds', title: '巴里 · 亚得里亚海舰队基地' },
  s_roma: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_rome_fortress.dds', title: '罗马 · 永恒之城堡垒' },
  s_piran: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_piran_tartini_square.dds', title: '皮兰 · 索米尼亚显要圣地' },
  s_exeter: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_great_naval_barracks.dds', title: '埃克塞特 · 康沃尔海峡军营' },
  s_paris: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_gothic_cathedral.dds', title: '巴黎 · 塞纳河畔大教堂' },
  s_london: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_gothic_cathedral.dds', title: '伦敦 · 泰晤士古城' },
  s_bjorgvin: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_uppsala_memorial.dds', title: '卑尔根 · 北海峡湾圣地' },
  s_kyzyl_su: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_steppe_stele.dds', title: '克孜勒苏 · 草原石碑与雪岭' },
  's_kyzyl-su': { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_steppe_stele.dds', title: '克孜勒苏 · 草原石碑与雪岭' },
};

// 大区回退 CG
const REGION_CG_MAP = {
  河西走廊: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_hezhou_ancient_road.dds', title: '河西古道 · 丝路烽燧' },
  华夏与东亚: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_chinese_river_city.dds', title: '华夏城邑 · 江河画卷' },
  日本列岛: { mod: '2224124758', path: 'gfx/interface/illustrations/character_view/throneroom_hm_other_yinghua.dds', title: '扶桑樱海 · 列岛港湾' },
  草原与西域: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_steppe_stele.dds', title: '西域草原 · 瀚海长风' },
  波斯与河中: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_middle_east_civic.dds', title: '波斯河中 · 丝路明珠' },
  两河黎凡特与北非: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_middle_east_civic.dds', title: '黎凡特与两河 · 棕榈古城' },
  东罗马与地中海: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_mediterranean_harbor.dds', title: '东罗马与爱琴海 · 碧波石港' },
  地中海与亚平宁: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_mediterranean_harbor.dds', title: '地中海与亚平宁 · 蔚蓝军港' },
  伊比利亚: { mod: '2224124758', path: 'gfx/interface/illustrations/character_view/throneroom_algeciras.dds', title: '伊比利亚 · 直布罗陀海峡' },
  西欧与不列颠: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_gothic_cathedral.dds', title: '西欧与不列颠 · 石堡教堂' },
  北欧与北海: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_uppsala_memorial.dds', title: '北欧峡湾 · 寒海长船' },
  天竺与南洋: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_khajuraho_temples.dds', title: '天竺与南洋 · 热带神庙港' },
  南洋: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_natural_selection_atoll.dds', title: '南洋群岛 · 珊瑚泊地' },
};

// 特殊场景/事件 CG（开局领主故事、抽卡池、战斗、任务线）
const EVENT_CG_MAP = {
  pool_ship: { mod: '3009113176', path: 'gfx/interface/illustrations/event_scenes/wsg_holy_construction.dds', title: '港区大建 · 战舰少女圣建池' },
  pool_griffin: { mod: '3009113176', path: 'gfx/interface/illustrations/event_scenes/gf_10_gacha.dds', title: '格里芬安全承包商 · 战术人形派遣' },
  pool_arknights: { mod: '3009113176', path: 'gfx/interface/illustrations/event_scenes/ark_10_gacha.dds', title: '罗德岛制药 · 泰拉干员寻访' },
  battle_land: { mod: '2973143830', path: 'gfx/interface/illustrations/event_scenes/devoted_combat.dds', title: '战阵交锋 · 临阵决胜' },
  battle_practice: { mod: '2973143830', path: 'gfx/interface/illustrations/event_story/hm_military_parade_hexi_tarim.dds', title: '校场演武 · 阅兵整军' },
  quest_hexi: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/hm_hexi_liberation.dds', title: '西北有孤忠 · 河西归义线' },
  quest_z1: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/z1_story.dds', title: '西部帝国再征服 · Z1 故事线' },
  quest_randolph: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/randolph_story.dds', title: '从河到海，终得自由 · 伦道夫线' },
  quest_hatsunatsu: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/hatsunatsu_story.dds', title: '光复波斯 · 初夏故事线' },
  lord_changchun: { mod: '2973143830', path: 'gfx/interface/illustrations/event_scenes/changchun_bookmark.dds', title: '归义靖海 · 张长春' },
  lord_Z1: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/z1_story.dds', title: '巴里扬帆 · Z1 蕾贝尔' },
  lord_Randolph: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/randolph_story.dds', title: '黎凡特岸 · 伦道夫' },
  lord_Hatsunatsu: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/hatsunatsu_story.dds', title: '波斯烽火 · 初夏' },
  lord_lexington: { mod: '2224124758', path: 'gfx/interface/illustrations/decisions/change_lexingtond.dds', title: '埃克塞特 · 列克星敦' },
  backdrop_port: { mod: '2224124758', path: 'gfx/interface/illustrations/character_view/throneroom_hm_empire.dds', title: '港区王座厅' },
  backdrop_sakura: { mod: '2224124758', path: 'gfx/interface/illustrations/character_view/throneroom_hm_other_yinghua.dds', title: '樱庭茶轩' },
  backdrop_beach: { mod: '2224124758', path: 'gfx/interface/illustrations/character_view/throneroom_hm_other_haitan.dds', title: '碧海晴滩' },
  backdrop_dating: { mod: '2224124758', path: 'gfx/interface/illustrations/character_view/throneroom_hm_other_dating.dds', title: '黄昏约会廊' },
  backdrop_night: { mod: '2224124758', path: 'gfx/interface/illustrations/character_view/throneroom_hm_other_darkhouse.dds', title: '夜灯内室' },
};

// 皮肤编号中文标签
function formatSkinLabel(pool, code) {
  const c = String(code || '');
  if (pool === 'wsg') {
    if (c === '100') return '初始立绘';
    if (c === '101') return '改造立绘';
    if (c === '199' || c === '198') return '特别换装';
    if (c === '500') return '誓约婚纱';
    if (/^50\d$/.test(c)) return `誓约换装 ${Number(c) - 499}`;
    if (/^10\d$/.test(c)) return `换装 ${Number(c) - 101}`;
    return `装扮 ${c}`;
  }
  if (pool === 'gf') {
    if (c === '0') return '初始立绘';
    return `换装 ${c}`;
  }
  if (pool === 'ark') {
    if (c === '1') return '初始/精一';
    if (c === '2') return '精英化二';
    return `时装 · ${c}`;
  }
  if (c === '0' || c === 'default') return '默认立绘';
  if (c === 'texun') return '特训换装';
  return `样式 ${c}`;
}

function detectPythonExecutable() {
  const candidates = [
    process.env.HMI_PYTHON,
    process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'miniconda3', 'envs', 'my-neuro', 'python.exe') : '',
    'python',
    'python3',
  ].filter(Boolean);

  for (const exe of candidates) {
    try {
      if (exe.includes(path.sep) && !fs.existsSync(exe)) continue;
      const out = execFileSync(exe, ['-c', 'import PIL; print(PIL.__version__)'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000,
      });
      if (out && out.trim()) return exe;
    } catch {
      // try next
    }
  }
  return null;
}

function detectSteamApps(overridePath) {
  const candidates = [
    overridePath,
    process.env.CK3_STEAMAPPS,
    process.env.HMI_CK3_STEAMAPPS,
    'C:\\Program Files (x86)\\Steam\\steamapps',
    'C:\\Program Files\\Steam\\steamapps',
    'D:\\SteamLibrary\\steamapps',
    'D:\\Steam\\steamapps',
    'E:\\SteamLibrary\\steamapps',
    'F:\\SteamLibrary\\steamapps',
  ].filter(Boolean);

  for (const dir of candidates) {
    const ws = path.join(dir, 'workshop', 'content', '1158310');
    if (fs.existsSync(ws)) return dir;
  }
  return overridePath || candidates[0] || '';
}

function parseParadoxLocNames(filePath, prefixRegex) {
  const out = new Map();
  if (!fs.existsSync(filePath)) return out;
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    for (const raw of text.split(/\r?\n/)) {
      const m = /^\s*([A-Za-z0-9_.-]+):\d*\s+"([^"]+)"/.exec(raw);
      if (!m) continue;
      const key = m[1];
      const val = m[2].trim();
      if (!val || key.endsWith('_desc')) continue;
      const pm = prefixRegex.exec(key);
      if (pm) {
        const id = pm[1];
        if (!out.has(id.toLowerCase())) out.set(id.toLowerCase(), { id, name: val });
      }
    }
  } catch {
    // ignore malformed loc
  }
  return out;
}

function normalizeLookupName(name) {
  return String(name || '')
    .trim()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[·•\s]/g, '')
    .toLowerCase();
}

function prettifyFilename(stem) {
  return String(stem || '')
    .replace(/^(hm_|wsg_|bm_867_|ep3_story_|throneroom_|frontend_)/i, '')
    .replace(/_/g, ' ')
    .trim();
}

class PersistentDdsWorker {
  constructor(pythonExe) {
    this.pythonExe = pythonExe;
    this.proc = null;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
  }

  _ensureStarted() {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) return;
    if (!this.pythonExe) throw new Error('本机未检测到带 Pillow 的 Python，无法解码 CK3 .dds 文件');
    this.proc = spawn(this.pythonExe, ['-u', '-B', WORKER_SCRIPT], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.buffer = '';
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed);
          const entry = this.pending.get(msg.id);
          if (!entry) continue;
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.ok) entry.resolve(msg);
          else entry.reject(new Error(msg.error || 'DDS 解码失败'));
        } catch {
          // ignore non-json noise
        }
      }
    });
    this.proc.on('exit', () => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('DDS 解码子进程已退出'));
      }
      this.pending.clear();
      this.proc = null;
    });
  }

  convert({ src, dst, mode = 'cg', w = 0, q = 84 }) {
    this._ensureStarted();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('DDS 解码超时'));
      }, 15000);
      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(JSON.stringify({ id, src, dst, mode, w, q }) + '\n');
    });
  }

  dispose() {
    if (this.proc && !this.proc.killed) { try { this.proc.kill(); } catch {} }
    this.proc = null;
  }
}

export function createModArtService({ contentDir, steamAppsOverride = '' }) {
  const pythonExe = detectPythonExecutable();
  const worker = new PersistentDdsWorker(pythonExe);
  const inFlight = new Map();

  let state = null;

  function imgUrl(mod, relPath, mode = 'cg', w = 0) {
    const params = new URLSearchParams({ mod, path: relPath, mode });
    if (w) params.set('w', String(w));
    return `/mod-art/img?${params.toString()}`;
  }

  function scan(customSteamApps) {
    const steamApps = detectSteamApps(customSteamApps ?? steamAppsOverride);
    const workshopRoot = steamApps ? path.join(steamApps, 'workshop', 'content', '1158310') : '';
    const modRoots = new Map();
    const modSummaries = [];

    for (const def of MOD_DEFS) {
      const dir = workshopRoot ? path.join(workshopRoot, def.id) : '';
      const exists = Boolean(dir && fs.existsSync(dir));
      if (exists) modRoots.set(def.id, dir);
      modSummaries.push({ ...def, exists, dir: exists ? dir : '' });
    }

    // 读取 standalone/content 三池权威元数据（含中文名、舰种、阵营、台词）
    const readPoolJson = (name) => {
      const fp = path.join(contentDir, name);
      if (!fs.existsSync(fp)) return [];
      try {
        return JSON.parse(fs.readFileSync(fp, 'utf8'));
      } catch {
        return [];
      }
    };
    const wsgPool = readPoolJson('warshipgirls.json');
    const gfPool = readPoolJson('griffin.json');
    const arkPool = readPoolJson('arknights.json');

    const poolMetaById = new Map();
    for (const item of wsgPool) { if (item?.id) poolMetaById.set(item.id.toLowerCase(), { ...item, pool: 'wsg' }); }
    for (const item of gfPool) { if (item?.id) poolMetaById.set(item.id.toLowerCase(), { ...item, pool: 'gf' }); }
    for (const item of arkPool) { if (item?.id) poolMetaById.set(item.id.toLowerCase(), { ...item, pool: 'ark' }); }

    // 补充模组本地化中文名（覆盖未入三池的深海、杂项、特例舰娘）
    const locMaps = new Map();
    const mergeLoc = (modId, rel, rx) => {
      const root = modRoots.get(modId);
      if (!root) return;
      const parsed = parseParadoxLocNames(path.join(root, rel), rx);
      for (const [k, v] of parsed) { if (!locMaps.has(k)) locMaps.set(k, v); }
    };
    mergeLoc('2224124758', 'localization/simp_chinese/name/wsg_names_l_simp_chinese.yml', /^(?:trait_)?(wsg_[A-Za-z0-9]+)$/);
    mergeLoc('2224124758', 'localization/simp_chinese/name/00_hm_misc_names_l_simp_chinese.yml', /^(?:trait_)?(misc_[A-Za-z0-9]+)$/);
    mergeLoc('2224124758', 'localization/simp_chinese/name/ds_names_l_simp_chinese.yml', /^(?:trait_)?(ds_[A-Za-z0-9]+)$/);
    mergeLoc('2824455388', 'localization/simp_chinese/gf_name_l_simp_chinese.yml', /^(?:trait_)?(tactics_[A-Za-z0-9]+)$/);
    mergeLoc('2839796643', 'localization/simp_chinese/ark_operators_l_simp_chinese.yml', /^(?:trait_)?(ark_[A-Za-z0-9]+)$/);

    // 扫描全部角色立绘
    const charactersById = new Map();
    const ensureChar = (rawId, pool) => {
      const key = rawId.toLowerCase();
      let entry = charactersById.get(key);
      if (!entry) {
        const meta = poolMetaById.get(key);
        const loc = locMaps.get(key);
        entry = {
          id: meta?.id || loc?.id || rawId,
          key,
          pool: meta?.pool || pool,
          name: meta?.name || loc?.name || rawId.replace(/^(wsg_|tactics_|ark_|misc_|ds_|hm_prophet_)/i, ''),
          nation: meta?.nation || '',
          hull: meta?.hull || '',
          quote: meta?.quote || '',
          skins: new Map(),
          oathCgs: [],
          letterCgs: [],
        };
        charactersById.set(key, entry);
      }
      return entry;
    };

    const scanPortraitDir = ({ modId, relDir, pool, regex }) => {
      const root = modRoots.get(modId);
      if (!root) return;
      const fullDir = path.join(root, relDir);
      if (!fs.existsSync(fullDir)) return;
      const files = fs.readdirSync(fullDir);
      for (const file of files) {
        const m = regex.exec(file);
        if (!m) continue;
        const charId = m[1];
        const skinCode = m[2] || 'default';
        const isBreak = Boolean(m[3]);
        const entry = ensureChar(charId, pool);
        let skin = entry.skins.get(skinCode);
        if (!skin) {
          skin = {
            code: skinCode,
            label: formatSkinLabel(pool, skinCode),
            mod: modId,
            normal: '',
            damaged: '',
          };
          entry.skins.set(skinCode, skin);
        }
        const relPath = `${relDir}/${file}`;
        if (isBreak) skin.damaged = relPath;
        else skin.normal = relPath;
      }
    };

    scanPortraitDir({
      modId: '2224124758',
      relDir: 'gfx/models/portraits/props/WSG',
      pool: 'wsg',
      regex: /^(wsg_[^_]+)_([^_]+?)(_break)?_diffuse\.dds$/i,
    });
    scanPortraitDir({
      modId: '2824455388',
      relDir: 'gfx/models/portraits/props/GF',
      pool: 'gf',
      regex: /^(tactics_[^_]+)_([^_]+?)(_break)?_diffuse\.dds$/i,
    });
    scanPortraitDir({
      modId: '2839796643',
      relDir: 'gfx/models/portraits/props/ARK',
      pool: 'ark',
      regex: /^(ark_[^_]+)_(.+?)(_break)?_diffuse\.dds$/i,
    });
    scanPortraitDir({
      modId: '2224124758',
      relDir: 'gfx/models/portraits/props/Misc',
      pool: 'misc',
      regex: /^(misc_[^_]+)_([^_]+?)(_break)?_diffuse\.dds$/i,
    });
    scanPortraitDir({
      modId: '2224124758',
      relDir: 'gfx/models/portraits/props/Deepsea',
      pool: 'deepsea',
      regex: /^(ds_[^_]+)_([^_]+?)(_break)?_diffuse\.dds$/i,
    });
    scanPortraitDir({
      modId: '2224124758',
      relDir: 'gfx/models/portraits/props/Ct',
      pool: 'ct',
      regex: /^(hm_prophet_[^_]+)(?:_(texun))?()_diffuse\.dds$/i,
    });

    // 关联 3818986521 誓约 CG 与情书 CG 到对应角色，并录入图鉴分类
    const gallery = {
      loading_screens: [],
      event_story: [],
      event_scenes: [],
      great_projects: [],
      districts: [],
      thronerooms: [],
      oath_scenes: [],
      letter_scenes: [],
    };

    const scanOathFolder = (relDir, targetProp, galleryKey, labelPrefix) => {
      const root = modRoots.get('3818986521');
      if (!root) return;
      const fullDir = path.join(root, relDir);
      if (!fs.existsSync(fullDir)) return;
      const files = fs.readdirSync(fullDir).filter((f) => /\.dds$/i.test(f)).sort();
      for (const file of files) {
        const stem = file.replace(/\.dds$/i, '');
        const relPath = `${relDir}/${file}`;
        // 匹配 wsg_Name, wsg_Name_101, wsg_Name_oath, misc_Name 等
        const m = /^((?:wsg|misc)_[^_]+)(?:_(.+))?$/i.exec(stem);
        let charName = prettifyFilename(stem);
        let charId = '';
        if (m) {
          const baseKey = m[1].toLowerCase();
          const suffix = m[2] || '';
          const ch = charactersById.get(baseKey);
          if (ch) {
            charId = ch.id;
            charName = suffix ? `${ch.name} · ${suffix === 'oath' ? '誓约礼装' : suffix}` : ch.name;
            ch[targetProp].push({
              mod: '3818986521',
              path: relPath,
              label: suffix ? (suffix === 'oath' ? '誓约特别版' : `样式 ${suffix}`) : labelPrefix,
            });
          }
        }
        gallery[galleryKey].push({
          id: `3818986521:${relPath}`,
          mod: '3818986521',
          path: relPath,
          title: `${charName}（${labelPrefix}）`,
          charId,
          category: galleryKey,
        });
      }
    };
    scanOathFolder('gfx/interface/illustrations/oath_event_scenes', 'oathCgs', 'oath_scenes', '誓约 CG');
    scanOathFolder('gfx/interface/illustrations/lover_letter_event_scenes', 'letterCgs', 'letter_scenes', '情书约会 CG');

    // 扫描各模组的通用原画与事件 CG
    const scanCgDir = (modId, relDir, galleryKey, tagLabel, excludeRegex = null) => {
      const root = modRoots.get(modId);
      if (!root) return;
      const fullDir = path.join(root, relDir);
      if (!fs.existsSync(fullDir)) return;
      const files = fs.readdirSync(fullDir).filter((f) => /\.(dds|png|jpg|webp)$/i.test(f)).sort();
      for (const file of files) {
        if (excludeRegex && excludeRegex.test(file)) continue;
        const stem = file.replace(/\.[^.]+$/, '');
        const relPath = `${relDir}/${file}`;
        gallery[galleryKey].push({
          id: `${modId}:${relPath}`,
          mod: modId,
          path: relPath,
          title: `${tagLabel} · ${prettifyFilename(stem)}`,
          category: galleryKey,
        });
      }
    };

    scanCgDir('2224124758', 'gfx/interface/illustrations/loading_screens', 'loading_screens', '幻萌原画');
    scanCgDir('2824455388', 'gfx/interface/illustrations/loading_screens', 'loading_screens', '少前原画');
    scanCgDir('2973143830', 'gfx/interface/illustrations/event_story', 'event_story', '异闻录故事');
    scanCgDir('2224124758', 'gfx/interface/illustrations/event_story', 'event_story', '幻萌故事');
    scanCgDir('2973143830', 'gfx/interface/illustrations/great_projects', 'great_projects', '大型工程');
    scanCgDir('2973143830', 'gfx/interface/illustrations/districts', 'districts', '地标风物');
    scanCgDir('2973143830', 'gfx/interface/illustrations/event_scenes', 'event_scenes', '主扩事件');
    scanCgDir('2224124758', 'gfx/interface/illustrations/event_scenes', 'event_scenes', '角色包事件');
    scanCgDir('3009113176', 'gfx/interface/illustrations/event_scenes', 'event_scenes', '圣建誓约');
    scanCgDir('2824455388', 'gfx/interface/illustrations/event_scenes', 'event_scenes', '格里芬事件');
    scanCgDir('2839796643', 'gfx/interface/illustrations/event_scenes', 'event_scenes', '罗德岛事件');
    scanCgDir('2224124758', 'gfx/interface/illustrations/character_view', 'thronerooms', '港区宫廷');
    scanCgDir('2224124758', 'gfx/interface/illustrations/main_menu', 'thronerooms', '主界面宫廷');
    scanCgDir('2224124758', 'gfx/interface/super_event', 'event_story', '超级事件', /^(button|frame)\./i);

    // 规范化皮肤顺序并生成前端快速查表索引
    const sortSkins = (pool, skinsMap) => {
      const arr = [...skinsMap.values()].filter((s) => s.normal || s.damaged);
      arr.sort((a, b) => {
        const score = (c) => {
          if (pool === 'wsg') {
            if (c === '100') return 0;
            if (c === '101') return 1;
            if (c === '500') return 90;
            const n = Number(c);
            return Number.isFinite(n) ? 10 + n : 500;
          }
          if (pool === 'gf') {
            const n = Number(c);
            return Number.isFinite(n) ? n : 500;
          }
          if (pool === 'ark') {
            if (c === '1') return 0;
            if (c === '2') return 1;
            return 100;
          }
          return 50;
        };
        const diff = score(a.code) - score(b.code);
        return diff !== 0 ? diff : a.code.localeCompare(b.code);
      });
      return arr;
    };

    const lookupByName = {}; // normalizedName -> compact record
    const lookupById = {};   // lowerId -> compact record
    const serializedChars = new Map();
    const poolCounts = { wsg: 0, gf: 0, ark: 0, misc: 0, deepsea: 0, ct: 0 };

    for (const [key, ch] of charactersById) {
      const skins = sortSkins(ch.pool, ch.skins);
      if (!skins.length) continue;
      poolCounts[ch.pool] = (poolCounts[ch.pool] || 0) + 1;
      const defSkin = skins[0];
      const defaultRel = defSkin.normal || defSkin.damaged;
      const fullRecord = {
        id: ch.id,
        pool: ch.pool,
        name: ch.name,
        nation: ch.nation,
        hull: ch.hull,
        quote: ch.quote,
        defaultMod: defSkin.mod,
        defaultPath: defaultRel,
        skinCount: skins.length,
        hasBreak: skins.some((s) => Boolean(s.damaged)),
        oathCount: ch.oathCgs.length,
        letterCount: ch.letterCgs.length,
        skins: skins.map((s) => ({
          code: s.code,
          label: s.label,
          mod: s.mod,
          normal: s.normal,
          damaged: s.damaged,
        })),
        oathCgs: ch.oathCgs,
        letterCgs: ch.letterCgs,
      };
      serializedChars.set(key, fullRecord);

      // 发给前端的极简查表记录（约 150KB gzip 前，加载瞬间完成）
      const compact = {
        id: ch.id,
        p: ch.pool,
        n: ch.name,
        m: defSkin.mod,
        f: defaultRel,
        sc: skins.length,
        oc: ch.oathCgs.length,
        lc: ch.letterCgs.length,
      };
      lookupById[key] = compact;
      const normName = normalizeLookupName(ch.name);
      if (normName && !lookupByName[normName]) lookupByName[normName] = compact;
      if (ch.name && !lookupByName[ch.name.toLowerCase()]) lookupByName[ch.name.toLowerCase()] = compact;
    }

    // 注入 867 领主与常用历史别名（带括号消歧项不覆盖同名无括号基础映射）
    for (const [alias, targetId] of Object.entries(CANONICAL_ALIASES)) {
      const rec = lookupById[targetId.toLowerCase()];
      if (!rec) continue;
      const lower = alias.toLowerCase();
      lookupByName[lower] = rec;
      const norm = normalizeLookupName(alias);
      if (norm && (norm === lower || !lookupByName[norm])) {
        lookupByName[norm] = rec;
      }
    }

    // 验证精选地标/事件 CG 确实存在于本机模组中
    const verifyMap = (mapObj) => {
      const out = {};
      for (const [k, item] of Object.entries(mapObj)) {
        const root = modRoots.get(item.mod);
        if (root && fs.existsSync(path.join(root, item.path))) {
          out[k] = { ...item, url: imgUrl(item.mod, item.path, 'cg', 1280) };
        }
      }
      return out;
    };

    const siteCgs = verifyMap(SITE_CG_MAP);
    const regionCgs = verifyMap(REGION_CG_MAP);
    const eventCgs = verifyMap(EVENT_CG_MAP);

    const available = Boolean(pythonExe && modRoots.size > 0);
    const totalCgs = Object.values(gallery).reduce((acc, arr) => acc + arr.length, 0);

    state = {
      available,
      pythonExe: pythonExe || '',
      steamApps,
      mods: modSummaries,
      modRoots,
      poolCounts,
      totalCharacters: serializedChars.size,
      totalCgs,
      serializedChars,
      lookupByName,
      lookupById,
      gallery,
      siteCgs,
      regionCgs,
      eventCgs,
      galleryCounts: Object.fromEntries(Object.entries(gallery).map(([k, v]) => [k, v.length])),
    };
    return state;
  }

  function ensureScanned() {
    if (!state) scan();
    return state;
  }

  function getBootstrapPayload() {
    const s = ensureScanned();
    return {
      available: s.available,
      pythonReady: Boolean(s.pythonExe),
      steamApps: s.steamApps,
      mods: s.mods.map(({ id, key, label, exists }) => ({ id, key, label, exists })),
      counts: {
        characters: s.totalCharacters,
        pools: s.poolCounts,
        cgs: s.totalCgs,
        gallery: s.galleryCounts,
      },
      lookupByName: s.lookupByName,
      lookupById: s.lookupById,
      siteCgs: s.siteCgs,
      regionCgs: s.regionCgs,
      eventCgs: s.eventCgs,
    };
  }

  function getCharacterDetail({ id = '', name = '' }) {
    const s = ensureScanned();
    let targetKey = String(id || '').trim().toLowerCase();
    if (!targetKey || !s.serializedChars.has(targetKey)) {
      const rawName = String(name || '').trim();
      const hit =
        s.lookupByName[rawName.toLowerCase()] ||
        s.lookupByName[normalizeLookupName(rawName)] ||
        s.lookupById[rawName.toLowerCase()];
      if (hit) targetKey = hit.id.toLowerCase();
    }
    const rec = s.serializedChars.get(targetKey);
    if (!rec) return null;
    return {
      ...rec,
      skins: rec.skins.map((sk) => ({
        ...sk,
        normalUrl: sk.normal ? imgUrl(sk.mod, sk.normal, 'full', 1024) : '',
        normalPortraitUrl: sk.normal ? imgUrl(sk.mod, sk.normal, 'portrait', 380) : '',
        damagedUrl: sk.damaged ? imgUrl(sk.mod, sk.damaged, 'full', 1024) : '',
        damagedPortraitUrl: sk.damaged ? imgUrl(sk.mod, sk.damaged, 'portrait', 380) : '',
      })),
      oathCgs: rec.oathCgs.map((cg) => ({
        ...cg,
        thumbUrl: imgUrl(cg.mod, cg.path, 'cg', 640),
        fullUrl: imgUrl(cg.mod, cg.path, 'cg', 1600),
      })),
      letterCgs: rec.letterCgs.map((cg) => ({
        ...cg,
        thumbUrl: imgUrl(cg.mod, cg.path, 'cg', 640),
        fullUrl: imgUrl(cg.mod, cg.path, 'cg', 1600),
      })),
    };
  }

  function queryGallery({ category = 'loading_screens', q = '', offset = 0, limit = 36 }) {
    const s = ensureScanned();
    const kw = String(q || '').trim().toLowerCase();
    const safeOffset = Math.max(0, Number(offset) || 0);
    const safeLimit = Math.max(1, Math.min(80, Number(limit) || 36));

    if (category.startsWith('portraits_')) {
      const pool = category.slice('portraits_'.length);
      let list = [...s.serializedChars.values()].filter((c) => pool === 'all' || c.pool === pool);
      if (kw) {
        list = list.filter(
          (c) =>
            c.name.toLowerCase().includes(kw) ||
            c.id.toLowerCase().includes(kw) ||
            (c.nation && c.nation.toLowerCase().includes(kw)) ||
            (c.hull && c.hull.toLowerCase().includes(kw))
        );
      }
      const total = list.length;
      const items = list.slice(safeOffset, safeOffset + safeLimit).map((c) => ({
        type: 'character',
        id: c.id,
        name: c.name,
        pool: c.pool,
        nation: c.nation,
        hull: c.hull,
        skinCount: c.skinCount,
        oathCount: c.oathCount,
        letterCount: c.letterCount,
        thumbUrl: imgUrl(c.defaultMod, c.defaultPath, 'portrait', 340),
        fullUrl: imgUrl(c.defaultMod, c.defaultPath, 'full', 1024),
      }));
      return { category, total, offset: safeOffset, limit: safeLimit, items };
    }

    let list = s.gallery[category] || [];
    if (kw) {
      list = list.filter(
        (item) => item.title.toLowerCase().includes(kw) || item.path.toLowerCase().includes(kw)
      );
    }
    const total = list.length;
    const items = list.slice(safeOffset, safeOffset + safeLimit).map((item) => ({
      type: 'cg',
      id: item.id,
      mod: item.mod,
      path: item.path,
      title: item.title,
      charId: item.charId || '',
      thumbUrl: imgUrl(item.mod, item.path, 'cg', 600),
      fullUrl: imgUrl(item.mod, item.path, 'cg', 1600),
    }));
    return { category, total, offset: safeOffset, limit: safeLimit, items };
  }

  async function resolveImageFile({ mod, relPath, mode = 'cg', w = 0 }) {
    const s = ensureScanned();
    const root = s.modRoots.get(String(mod || ''));
    if (!root) throw Object.assign(new Error('未找到对应的 CK3 模组目录'), { status: 404 });

    const cleanRel = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel.startsWith('gfx/') || cleanRel.includes('..')) {
      throw Object.assign(new Error('仅允许读取模组 gfx/ 目录内的图像文件'), { status: 403 });
    }
    if (!/\.(dds|png|jpg|jpeg|webp)$/i.test(cleanRel)) {
      throw Object.assign(new Error('不支持的图像扩展名'), { status: 400 });
    }

    const srcPath = path.resolve(root, cleanRel);
    const resolvedRoot = path.resolve(root);
    if (!srcPath.startsWith(resolvedRoot + path.sep) || !fs.existsSync(srcPath)) {
      throw Object.assign(new Error('模组图像文件不存在'), { status: 404 });
    }

    const safeMode = ['full', 'portrait', 'avatar', 'cg'].includes(mode) ? mode : 'cg';
    const defaultWidths = { avatar: 160, portrait: 360, full: 1024, cg: 1440 };
    const safeW = Math.max(64, Math.min(2048, Number(w) || defaultWidths[safeMode]));

    const stat = fs.statSync(srcPath);
    const cacheKey = crypto
      .createHash('sha1')
      .update(`${mod}|${cleanRel}|${safeMode}|${safeW}|${stat.mtimeMs}|${stat.size}|v1`)
      .digest('hex');
    const dstPath = path.join(CACHE_DIR, cacheKey.slice(0, 2), `${cacheKey}.webp`);

    if (fs.existsSync(dstPath)) {
      return dstPath;
    }

    if (inFlight.has(cacheKey)) {
      await inFlight.get(cacheKey);
      return dstPath;
    }

    const task = worker.convert({ src: srcPath, dst: dstPath, mode: safeMode, w: safeW });
    inFlight.set(cacheKey, task);
    try {
      await task;
      return dstPath;
    } finally {
      inFlight.delete(cacheKey);
    }
  }

  return {
    scan,
    getBootstrapPayload,
    getCharacterDetail,
    queryGallery,
    resolveImageFile,
    dispose: () => worker.dispose(),
  };
}

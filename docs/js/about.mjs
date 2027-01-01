// 主菜单关于页与 GitHub 版本更新检查模块
import { escapeHtml, formatRealTime, ICONS } from './format.mjs?v=cc48c517';

export const APP_VERSION = '0.4.1';
export const APP_CODENAME = '沧海筑轨';
export const RELEASE_NOTES_SEEN_KEY = 'hmi_seen_release_notes_v1';
export const GITHUB_REPO = 'kalinkamineral/hmi-chronicle';
export const GITHUB_BRANCH = 'main';
export const GITHUB_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_URL}/releases`;
export const GITHUB_ISSUES_URL = `${GITHUB_URL}/issues`;
export const GITHUB_ZIP_URL = `${GITHUB_URL}/archive/refs/heads/${GITHUB_BRANCH}.zip`;

const RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const PAGES_VERSION_URL = 'https://kalinkamineral.github.io/hmi-chronicle/version.json';
const RAW_VERSION_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/${GITHUB_BRANCH}/docs/version.json`;
const COMMIT_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/commits/${GITHUB_BRANCH}`;

export const GITHUB_ICON_SVG = '<svg class="about-github-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.64 3.01 8.57 7.18 9.96.53.1.72-.23.72-.51 0-.25-.01-1.08-.01-1.96-2.92.63-3.54-1.24-3.54-1.24-.48-1.21-1.17-1.53-1.17-1.53-.95-.65.07-.64.07-.64 1.06.07 1.61 1.09 1.61 1.09.94 1.61 2.46 1.14 3.06.87.09-.68.37-1.14.67-1.41-2.33-.26-4.78-1.17-4.78-5.19 0-1.15.41-2.08 1.08-2.82-.11-.27-.47-1.34.1-2.78 0 0 .88-.28 2.89 1.08a10.04 10.04 0 0 1 5.26 0c2-1.36 2.88-1.08 2.88-1.08.58 1.44.22 2.51.11 2.78.67.74 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.71.97.71 1.96 0 1.41-.01 2.55-.01 2.9 0 .28.19.61.73.51A10.5 10.5 0 0 0 22.5 12C22.5 6.2 17.8 1.5 12 1.5Z"/></svg>';

export const RELEASE_NOTES = {
  version: APP_VERSION,
  codename: APP_CODENAME,
  date: '2027-01-01',
  lead: 'v0.4.1「沧海筑轨」小版本更新现已发布。本次更新聚焦沙盘视野减负与界面重构，优化了桌面悬浮顶栏、居中镜头条、左下轻浮编年长卷、单轨右侧司署、领地二级分页与开局页窄屏据点卡显示。',
  sections: [
    {
      id: 'v041-ui-polish',
      title: 'v0.4.1 新增 · 沙盘减负重构与据点卡修复',
      items: [
        '桌面端顶栏拆分为左右两枚悬浮胶囊，并将全境至西欧共 6 项舆图镜头按钮嵌入顶栏正中空档，四套主题（暗夜玄金、羊皮史志、海盐青瓷、羊脂奶茶）同步适配。',
        '编年长卷在桌面端默认以左下轻浮态展示，标题栏新增一键切换全高模式按钮，并支持 ?chronicleFull=1 启动参数。',
        '右侧司署导航与正文助手「笺」印章合为单轨悬浮胶囊，左下小地图自动右移避开轻浮长卷，底部空间拥挤时自动隐藏小地图以避免与右下角图例重叠。',
        '领地与税账页新增三列核心摘要（月度净结余、直辖规模、封臣纳贡）、四项二级分页（概览城邑、建筑奇观、内政法案、封臣自治）、折叠式月度收支明细与直辖城邑手风琴，手机端三列摘要保持紧凑横排。',
        '修复开局页在窄屏桌面与手机竖屏下据点详情卡头图被压扁、详情栏挤到右上角的问题，38px 紧凑回退态仅在高度不足 500px 的极矮窗口触发。',
      ],
    },
    {
      id: 'highlights',
      title: 'v0.4 核心内容 · 决议、法案与宫廷活动',
      items: [
        '新增决议系统，位于「任务与委托」栏下方，包含「开启明日方舟起源」、「建立强大的海军」（120 金，月税 +6 金）、22 处海军要港／潜在圣地／四叶草剧场专项决议，以及舰娘好感度满 100 时可执行的「誓约仪式」。',
        '开启「明日方舟起源」决议后，将依次播送《黑暗时代》《生于黑夜》两幕事件弹窗，并在庄园／行营下方开辟独立的「罗德岛」栏位（不占用庄园既有建筑空位），内置罗德岛陆行舰、人事办公室、控制中枢、发电站、制造站、贸易站、宿舍、会客室、材料加工站与训练室共 10 项设施。',
        '在罗德岛栏位升级「人事办公室」至 Lv.1「准时下班」后解锁抽卡栏中的「罗德岛寻访」；后续升级（Lv.2–Lv.6）将逐步减免寻访费用（最高 -25 金）。原「圣建」入口现已统一更名为「抽卡」。',
        '缔结「誓约仪式」时将播放对应舰娘誓约台词，并解锁誓约专属兵团「花舞的旋律-誓约卫队」。',
        '新增 53 座名城攻占事件弹窗，攻克长安、洛阳、成都、广州、平安京、罗马、君士坦丁堡、巴格达、耶路撒冷、科尔多瓦等名城后将直接触发对应事件。',
        '新增 4 组内政法案，每组提供 3 档优劣并存的路线：「统辖法 · 中央特权」（松散分封／有限权威／集中资源）、「税役法 · 租庸调度」（轻徭薄赋／常例税制／严核商税）、「军制法 · 兵役粮饷」（精兵募役／府兵常备／屯田守备）与「港区法 · 港务管治」（宽松商港／港区常制／戒严军港），直接联动直辖上限、超限税损、月税、民心、控制力与军费维护。',
        '新增短期「宴会」活动，分为朴素家宴（3 日）、雅集清宴（4 日）与盛筵大宴（5 日），可邀约相识舰娘赴宴并按路程计入赴约时间。',
        '新增「港区研学」活动，开放瓜州海军学校、长安国子监、威尼斯海事学院、君士坦丁堡帝国大学、巴格达智慧宫与平安京大学寮共 6 所学府。',
        '张长春及瓜州提督任务树新增「长鞍之缘 · 沙陀客军来附」事件分支：实控河西五城且未与灵武交战时可触发，使朱邪鞍山归附为归义军封臣。',
      ],
    },
    {
      id: 'warfare',
      title: '军事、持久攻守城与深海入侵',
      items: [
        '常备军兵种扩充至 37 支，包含 8 支各地通用兵种、23 支地区特色兵种、5 支港区专属兵种（列车炮、幼明工兵团、随行舰炮、荣誉卫队、御林铁卫）及 1 支誓约专属兵种；地区特色新增玄甲军、步人甲士、神臂弓手、有明牙兵、神火长枪、瓦兰吉卫队、甲胄骑兵、重装掷弹骑兵、索米突击骑兵与蒙古突骑等。',
        '重构攻城战为 4 阶段持久围城（「外郭合围」「沟壕掘进」「破壁缺口」「内城困兽」），引入守军存粮天数与「筑垒断粮」「炮火轰城」「掘道爆破」「劝降瓦解」4 种围城战术。',
        '新增「深海入侵」机制：自 868 年 3 月起，深海栖姬舰队（苍潮旗舰、黑潮、幽雾、涡流等）将率领深海掠夺者、深海掠夺者骑手、近卫海龙骑士、深海航空队与 Kamikaze 按月随机袭扰玩家与友方舰娘领地；深海部队在戈壁、沙漠等干旱地形中战力受抑。',
        '面对深海袭扰时，玩家可据城固守或拨付 50 金军资驰援友方舰娘领地以提升好感与信任；击退来敌将触发《成功的抵抗》，据点失守将触发《利维坦之怒》并沦为「深海废墟」，事后可通过《重建废墟地产》决议重建。',
      ],
    },
    {
      id: 'infrastructure',
      title: '城邑建筑、奇观与 NEOFORCE 联络处',
      items: [
        '新增城邑通用建筑系统：115 座主城据点均可营造并升级城墙塔楼、市场广场、行会工坊、港口卸货场（仅沿海）、宿营场地与职员办公室共 6 类通用设施（最高 4 级），提供月税、控制力、守城耐久与存粮加成。',
        '实装 67 座特殊建筑与世界奇观（含 22 座幻萌模组奇观与 45 座原版奇观，覆盖 53 座名城，如唐代长安城、大雁塔、蓝田玉矿等），并在舆图据点详情卡直接展示城邑建筑清单。',
        '重做卑尔根要塞「NEOFORCE 联络处」：移除未实装机制的无效条目，实装「观测姿态」（被动观测／主动观测／无限制观测）与「银河政局」（风平浪静／反击深海／马库斯内乱）状态。',
        '新增 4 项 NEOFORCE 业务往来（金钱支持、贡献宝物、派驻军官、呈报深海战报）用于换取阿尔法结晶，并可兑换 7 项实用援助（寻求军事支持、请赐舰娘官僚、陆军学说与条令、要塞驻扎与基建许可、萌铁奠基与运行权、请赐氨纶制造经验、申请反深海战术补给）。',
        '实装「萌铁轻载铁路网」：取得运行权后立即沿陆路商道贯通首批 2 段铁路，此后每月初按沿线繁荣度自动延伸，也可投资手动扩轨；通车路段行军提速至 2.2 倍，月红利随里程递增（最高 +24 金／月），大地图同步渲染铁轨图层与列车行进动画。',
      ],
    },
    {
      id: 'atlas',
      title: '旧大陆舆图与世界书',
      items: [
        '旧大陆大地图底图重绘为 4420×2040 双倍分辨率地形图，同步替换新版缩略图与装订、罗盘、信笺、航海志、胡桃木 5 张案头装帧纹理。',
        '整合新版旧大陆聚落与路网数据：现收录 115 座主城据点、123 处次级城镇风物志、309 条主干官道（含 48 处桥梁与 60 处驿站细节）及 61 条小道短渡。',
        '世界书新增动态读取次级城镇志能力，自动附带 #901–#910 共 10 卷按地理大区分卷的只读《次级城镇志》（仅作阅览，不进入正文模型上下文）。',
      ],
    },
    {
      id: 'interface',
      title: '移动端适配、界面优化与兼容性',
      items: [
        '新增移动端专属样式与「自动／手机／桌面」三档界面切换，局内适配底部五栏导航（编年／舆图／司署／书信／更多）与底部抽屉弹窗，并缩减主菜单动效与移动端模糊合成开销。',
        '编年长卷默认展示最近 20 条记录并支持逐页展开，同时完整保留正文插件所需的原始记录序号。',
        '拆分轻量化只读存档索引，主菜单不再提前载入完整数据库、局内引擎与各类业务窗口。',
        '统一移除全站弧形左括号与拥挤多列标签，改为单列直条标识；活动、法案、攻守城、NEOFORCE 与城邑建筑全面启用线性 SVG 图标。',
        '萌铁铁轨渲染新增新版路网多段拆分与节点映射兼容（如盐亭→阆中、天长→寿春），避免旧档或切分路段铁轨断线。',
        '网页版样式与脚本现统一附加构建指纹参数，减少浏览器旧缓存导致的新旧模块混用问题。',
      ],
    },
  ],
};

let lastCheckState = null;

export function shouldShowReleaseNotes(version = APP_VERSION, storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    return storage.getItem(RELEASE_NOTES_SEEN_KEY) !== String(version);
  } catch {
    return false;
  }
}

export function markReleaseNotesSeen(version = APP_VERSION, storage = globalThis.localStorage) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(RELEASE_NOTES_SEEN_KEY, String(version));
    return true;
  } catch {
    return false;
  }
}

export function formatReleaseNotesPlainText(notes = RELEASE_NOTES) {
  const lines = [`v${notes.version}「${notes.codename}」更新公告（${notes.date}）`, '', notes.lead];
  for (const sec of notes.sections || []) {
    lines.push('', `【${sec.title}】`);
    for (const item of sec.items || []) lines.push(`- ${item}`);
  }
  return lines.join('\n');
}

export function parseVersion(raw) {
  const text = String(raw ?? '').trim().replace(/^[vV]/, '');
  const match = /^(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text);
  if (!match) return null;
  const nums = match[1].split('.').map((part) => Number(part));
  if (nums.some((n) => !Number.isSafeInteger(n))) return null;
  const pre = match[2] ? match[2].split('.') : [];
  return { raw: match[0], nums, pre };
}

export function compareVersions(a, b) {
  const pa = typeof a === 'string' ? parseVersion(a) : a;
  const pb = typeof b === 'string' ? parseVersion(b) : b;
  if (!pa || !pb) return null;
  const len = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < len; i++) {
    const na = pa.nums[i] ?? 0;
    const nb = pb.nums[i] ?? 0;
    if (na !== nb) return na > nb ? 1 : -1;
  }
  if (!pa.pre.length && !pb.pre.length) return 0;
  if (!pa.pre.length) return 1;
  if (!pb.pre.length) return -1;
  const preLen = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < preLen; i++) {
    const xa = pa.pre[i];
    const xb = pb.pre[i];
    if (xa === undefined) return -1;
    if (xb === undefined) return 1;
    if (xa === xb) continue;
    const aNum = /^\d+$/.test(xa);
    const bNum = /^\d+$/.test(xb);
    if (aNum && bNum) return Number(xa) > Number(xb) ? 1 : -1;
    if (aNum) return -1;
    if (bNum) return 1;
    return xa > xb ? 1 : -1;
  }
  return 0;
}

async function fetchJsonWithTimeout(fetchImpl, url, { headers = {}, timeoutMs = 10000 } = {}) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      cache: 'no-store',
      headers,
      signal: controller?.signal,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function formatCheckError(err) {
  if (err?.name === 'AbortError') return '连接 GitHub 超时，请稍后重试或直接打开仓库查看。';
  if (err?.status === 403 || err?.status === 429) return 'GitHub 接口请求次数暂时受限，请稍后再试或直接访问仓库页面。';
  return '无法连接 GitHub 检查更新，请确认网络可用或直接前往仓库查看。';
}

function buildComparisonResult({ currentVersion, remoteVersion, source, sourceLabel, title, codename, notes, publishedAt, url }) {
  const cmp = compareVersions(remoteVersion, currentVersion);
  const checkedAt = new Date().toISOString();
  if (cmp > 0) {
    return {
      status: 'update-available',
      currentVersion,
      remoteVersion,
      source,
      sourceLabel,
      title: title || `v${remoteVersion}`,
      codename: codename || '',
      notes: notes || '',
      publishedAt: publishedAt || '',
      url: url || GITHUB_URL,
      checkedAt,
    };
  }
  if (cmp === 0) {
    return {
      status: 'up-to-date',
      currentVersion,
      remoteVersion,
      source,
      sourceLabel,
      title: title || `v${remoteVersion}`,
      codename: codename || '',
      notes: '',
      publishedAt: publishedAt || '',
      url: url || GITHUB_URL,
      checkedAt,
    };
  }
  return {
    status: 'ahead',
    currentVersion,
    remoteVersion,
    source,
    sourceLabel,
    title: title || `v${remoteVersion}`,
    codename: codename || '',
    notes: '',
    publishedAt: publishedAt || '',
    url: url || GITHUB_URL,
    checkedAt,
  };
}

export async function checkForUpdates({ fetchImpl = globalThis.fetch, currentVersion = APP_VERSION, timeoutMs = 10000 } = {}) {
  if (typeof fetchImpl !== 'function') {
    return {
      status: 'error',
      currentVersion,
      message: '当前运行环境不支持联网检查更新。',
      url: GITHUB_URL,
      checkedAt: new Date().toISOString(),
    };
  }

  const ghHeaders = { Accept: 'application/vnd.github+json' };
  let firstNetworkError = null;

  try {
    const release = await fetchJsonWithTimeout(fetchImpl, RELEASE_API_URL, { headers: ghHeaders, timeoutMs });
    const parsed = parseVersion(release?.tag_name || release?.name);
    if (parsed) {
      return buildComparisonResult({
        currentVersion,
        remoteVersion: parsed.raw,
        source: 'release',
        sourceLabel: 'GitHub 发行版',
        title: String(release.name || release.tag_name || '').trim(),
        notes: String(release.body || '').trim(),
        publishedAt: release.published_at || release.created_at || '',
        url: release.html_url || GITHUB_RELEASES_URL,
      });
    }
  } catch (err) {
    if (err?.status !== 404) firstNetworkError = err;
  }

  try {
    const pagesManifest = await fetchJsonWithTimeout(fetchImpl, `${PAGES_VERSION_URL}?t=${Date.now()}`, { timeoutMs });
    const parsed = parseVersion(pagesManifest?.version);
    if (parsed) {
      return buildComparisonResult({
        currentVersion,
        remoteVersion: parsed.raw,
        source: 'pages-manifest',
        sourceLabel: 'GitHub Pages 线上版本清单',
        title: String(pagesManifest.title || `线上版本 v${parsed.raw}`).trim(),
        codename: String(pagesManifest.codename || '').trim(),
        notes: String(pagesManifest.notes || '').trim(),
        publishedAt: pagesManifest.updatedAt || '',
        url: GITHUB_URL,
      });
    }
  } catch (err) {
    if (err?.status !== 404 && !firstNetworkError) firstNetworkError = err;
  }

  try {
    const rawManifest = await fetchJsonWithTimeout(fetchImpl, `${RAW_VERSION_URL}?t=${Date.now()}`, { timeoutMs });
    const parsed = parseVersion(rawManifest?.version);
    if (parsed) {
      return buildComparisonResult({
        currentVersion,
        remoteVersion: parsed.raw,
        source: 'branch-manifest',
        sourceLabel: 'GitHub 主分支版本清单',
        title: String(rawManifest.title || `主分支 v${parsed.raw}`).trim(),
        codename: String(rawManifest.codename || '').trim(),
        notes: String(rawManifest.notes || '').trim(),
        publishedAt: rawManifest.updatedAt || '',
        url: GITHUB_URL,
      });
    }
  } catch (err) {
    if (err?.status !== 404 && !firstNetworkError) firstNetworkError = err;
  }

  try {
    const commit = await fetchJsonWithTimeout(fetchImpl, COMMIT_API_URL, { headers: ghHeaders, timeoutMs });
    const sha = String(commit?.sha || '').slice(0, 7);
    const summary = String(commit?.commit?.message || '').split(/\r?\n/)[0].trim();
    const date = commit?.commit?.committer?.date || commit?.commit?.author?.date || '';
    if (sha) {
      return {
        status: 'commit-only',
        currentVersion,
        commitSha: sha,
        commitSummary: summary,
        publishedAt: date,
        url: commit?.html_url || GITHUB_URL,
        checkedAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    if (!firstNetworkError) firstNetworkError = err;
  }

  return {
    status: 'error',
    currentVersion,
    message: formatCheckError(firstNetworkError),
    url: GITHUB_URL,
    checkedAt: new Date().toISOString(),
  };
}

function isWebPagesRuntime() {
  return Boolean(document.body?.dataset?.saveBackup);
}

function reloadForLatestBuild() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_refresh', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

function syncMenuUpdateDot(res) {
  const menuBtn = document.getElementById('btn-menu-about');
  if (menuBtn) menuBtn.classList.toggle('has-update', res?.status === 'update-available');
}

function renderUpdateResultHtml(result, isWeb) {
  if (!result) {
    return `
      <div class="about-update-result">
        <div class="about-update-headline">当前已安装版本 <strong class="num">v${escapeHtml(APP_VERSION)}</strong> · ${escapeHtml(APP_CODENAME)}</div>
        <div class="about-update-meta">点击右上角「检查更新」联网核对 GitHub 最新发行版或主分支版本号。</div>
      </div>`;
  }
  if (result.status === 'checking') {
    return `
      <div class="about-update-result is-checking">
        <div class="about-update-headline">正在连接 GitHub 检查更新…</div>
        <div class="about-update-meta">正在查询仓库 ${escapeHtml(GITHUB_REPO)} 的最新发行版与主分支版本清单。</div>
      </div>`;
  }
  if (result.status === 'update-available') {
    const notesPreview = result.notes
      ? `<div class="about-update-notes">${escapeHtml(result.notes)}</div>`
      : '';
    const codenameTag = result.codename ? `<span class="about-ver-note">· ${escapeHtml(result.codename)}</span>` : '';
    const timeText = result.publishedAt ? ` · 发布于 ${escapeHtml(formatRealTime(result.publishedAt))}` : '';
    return `
      <div class="about-update-result is-update">
        <div class="about-update-headline">
          <span class="hmi-badge gold">发现新版本</span>
          <strong class="num">v${escapeHtml(result.currentVersion)} → v${escapeHtml(result.remoteVersion)}</strong>
          ${codenameTag}
        </div>
        <div class="about-update-meta">来源 ${escapeHtml(result.sourceLabel)}${timeText}</div>
${notesPreview}
        <div class="about-update-actions">
          <a class="strat-btn is-seal" href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer">前往 GitHub 查看更新</a>
          ${isWeb
            ? '<button type="button" class="action-pill-btn" data-reload-page>刷新加载新版</button>'
            : `<a class="action-pill-btn" href="${escapeHtml(GITHUB_ZIP_URL)}" target="_blank" rel="noopener noreferrer">下载最新源码包</a>`}
        </div>
      </div>`;
  }
  if (result.status === 'up-to-date') {
    const timeText = result.publishedAt ? ` · 更新于 ${escapeHtml(formatRealTime(result.publishedAt))}` : '';
    return `
      <div class="about-update-result is-ok">
        <div class="about-update-headline">
          <span class="hmi-badge good">已是最新</span>
          <span>当前版本 <strong class="num">v${escapeHtml(result.currentVersion)}</strong> 与线上一致</span>
        </div>
        <div class="about-update-meta">核对来源 ${escapeHtml(result.sourceLabel)}${timeText}</div>
        <div class="about-update-actions">
          ${isWeb
            ? '<button type="button" class="action-pill-btn" data-reload-page>强制刷新最新构建</button>'
            : `<a class="action-pill-btn" href="${escapeHtml(GITHUB_ZIP_URL)}" target="_blank" rel="noopener noreferrer">下载最新源码包</a>`}
        </div>
      </div>`;
  }
  if (result.status === 'ahead') {
    return `
      <div class="about-update-result is-info">
        <div class="about-update-headline">
          <span class="hmi-badge gold">本地较新</span>
          <span>当前 <strong class="num">v${escapeHtml(result.currentVersion)}</strong> 高于线上 <strong class="num">v${escapeHtml(result.remoteVersion)}</strong></span>
        </div>
        <div class="about-update-meta">你正在运行尚未推送到 ${escapeHtml(result.sourceLabel)} 的本地更新版本。</div>
      </div>`;
  }
  if (result.status === 'commit-only') {
    const timeText = result.publishedAt ? `（${escapeHtml(formatRealTime(result.publishedAt))}）` : '';
    return `
      <div class="about-update-result is-info">
        <div class="about-update-headline">
          <span class="hmi-badge gold">已连通仓库</span>
          <span>当前版本 <strong class="num">v${escapeHtml(result.currentVersion)}</strong></span>
        </div>
        <div class="about-update-meta">线上仓库暂未发布带版本号的发行版，主分支最新提交为 <code class="num">${escapeHtml(result.commitSha)}</code>${timeText}${result.commitSummary ? ` · ${escapeHtml(result.commitSummary)}` : ''}。</div>
        <div class="about-update-actions">
          <a class="action-pill-btn" href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer">查看最新提交</a>
        </div>
      </div>`;
  }
  return `
    <div class="about-update-result is-err">
      <div class="about-update-headline">检查更新失败</div>
      <div class="about-update-meta">${escapeHtml(result.message || '无法连接 GitHub。')}</div>
      <div class="about-update-actions">
        <a class="action-pill-btn" href="${escapeHtml(GITHUB_RELEASES_URL)}" target="_blank" rel="noopener noreferrer">手动前往 GitHub 查看</a>
        ${isWeb ? '<button type="button" class="action-pill-btn" data-reload-page>强制刷新页面</button>' : ''}
      </div>
    </div>`;
}

function renderChangelogUpdateBanner(result, isWeb) {
  if (result?.status === 'update-available') {
    return `
      <div class="changelog-update-banner is-update">
        <div class="changelog-update-copy">
          <div class="about-update-headline">
            <span class="hmi-badge gold">发现更新</span>
            <strong class="num">v${escapeHtml(result.currentVersion)} → v${escapeHtml(result.remoteVersion)}</strong>
            ${result.codename ? `<span>· ${escapeHtml(result.codename)}</span>` : ''}
          </div>
          <p>线上已发布更新版本（${escapeHtml(result.sourceLabel)}）。${isWeb ? '点击「立即刷新更新」即可获取最新构建。' : '本机独立版可下载最新源码包覆盖更新，更新前请保留 standalone/saves 目录。'}</p>
        </div>
        <div class="changelog-update-ops">
          ${isWeb
            ? '<button type="button" class="strat-btn is-seal" data-reload-page>立即刷新更新</button>'
            : `<a class="strat-btn is-seal" href="${escapeHtml(GITHUB_ZIP_URL)}" target="_blank" rel="noopener noreferrer">下载最新源码包</a>`}
          <a class="action-pill-btn" href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer">GitHub 仓库</a>
        </div>
      </div>`;
  }
  if (result?.status === 'up-to-date') {
    return `
      <div class="changelog-update-banner is-ok">
        <div class="changelog-update-copy">
          <div class="about-update-headline">
            <span class="hmi-badge good">已同步最新</span>
            <span>当前运行 <strong class="num">v${escapeHtml(APP_VERSION)}</strong>「${escapeHtml(APP_CODENAME)}」与线上一致</span>
          </div>
          <p>${isWeb ? '网页版刷新页面即可同步后续更新；若遇旧缓存未生效，可点击「强制刷新」立即同步。' : '本机独立版可通过 GitHub 主分支或最新源码包获取后续更新（请保留 standalone/saves 存档）。'}</p>
        </div>
        <div class="changelog-update-ops">
          <button type="button" class="action-pill-btn" id="btn-changelog-check-update">重新检查</button>
          ${isWeb
            ? '<button type="button" class="action-pill-btn" data-reload-page>强制刷新</button>'
            : `<a class="action-pill-btn" href="${escapeHtml(GITHUB_ZIP_URL)}" target="_blank" rel="noopener noreferrer">下载源码包</a>`}
        </div>
      </div>`;
  }
  if (result?.status === 'checking') {
    return `
      <div class="changelog-update-banner">
        <div class="changelog-update-copy">
          <div class="about-update-headline">
            <span>正在向 GitHub 核对最新版本…</span>
          </div>
          <p>当前版本 v${escapeHtml(APP_VERSION)}「${escapeHtml(APP_CODENAME)}」· ${isWeb ? '网页版（GitHub Pages）' : '本机独立版'}。</p>
        </div>
        <div class="changelog-update-ops">
          <button type="button" class="action-pill-btn" id="btn-changelog-check-update" disabled>检查中…</button>
        </div>
      </div>`;
  }
  return `
    <div class="changelog-update-banner">
      <div class="changelog-update-copy">
        <div class="about-update-headline">
          <span>更新引导</span>
          <span class="about-ver-note num">当前 v${escapeHtml(APP_VERSION)} · ${escapeHtml(APP_CODENAME)}</span>
        </div>
        <p>${result?.status === 'error'
          ? `${escapeHtml(result.message)} 可手动访问 GitHub，或点击「强制刷新」获取最新构建。`
          : (isWeb
            ? '网页版打开即自动加载最新构建；若浏览器残留旧缓存，可点击「检查更新」或「强制刷新」立即同步。'
            : '本机独立版可随时点击「检查更新」或前往 GitHub 下载最新源码包覆盖更新（请保留 standalone/saves 目录）。')}</p>
      </div>
      <div class="changelog-update-ops">
        <button type="button" class="action-pill-btn" id="btn-changelog-check-update">检查更新</button>
        ${isWeb
          ? '<button type="button" class="action-pill-btn" data-reload-page>强制刷新</button>'
          : `<a class="action-pill-btn" href="${escapeHtml(GITHUB_ZIP_URL)}" target="_blank" rel="noopener noreferrer">下载源码包</a>`}
      </div>
    </div>`;
}

export function openReleaseNotesModal({ openModal, closeModal, toast, isFirstLaunch = false, autoCheckUpdate = true } = {}) {
  const isWeb = isWebPagesRuntime();
  const notes = RELEASE_NOTES;
  markReleaseNotesSeen(notes.version);

  const sectionsHtml = notes.sections.map((sec) => `
    <section class="changelog-section" aria-labelledby="cl-sec-${escapeHtml(sec.id)}">
      <h4 class="changelog-section-title" id="cl-sec-${escapeHtml(sec.id)}">${escapeHtml(sec.title)}</h4>
      <ul class="changelog-list">
        ${sec.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
      </ul>
    </section>
  `).join('');

  const html = `
    <div class="changelog-modal">
      <div class="settings-head changelog-head">
        <div class="changelog-title-wrap">
          <div class="about-title-row">
            <span class="changelog-head-ico" aria-hidden="true">${ICONS.scroll}</span>
            <h3>v${escapeHtml(notes.version)} 更新公告 · ${escapeHtml(notes.codename)}</h3>
            <span class="hmi-badge gold num">v${escapeHtml(notes.version)}</span>
          </div>
          <p>发布日期 ${escapeHtml(notes.date)} · ${isFirstLaunch ? '首次打开本版本展示一次，后续可随时在主菜单「关于」中重阅' : '十字军之王 · 幻萌入侵 完整更新日志'}</p>
        </div>
        <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
      </div>

      <p class="changelog-lead">${escapeHtml(notes.lead)}</p>

      <div id="changelog-update-box" role="status" aria-live="polite"></div>

      <div class="changelog-body" tabindex="0" aria-label="v${escapeHtml(notes.version)} 更新条目">
        ${sectionsHtml}
      </div>

      <div class="settings-footer changelog-footer">
        <div class="changelog-footer-left">
          <button type="button" class="action-pill-btn" id="btn-changelog-open-about">关于与检查更新</button>
          <a class="action-pill-btn" href="${escapeHtml(GITHUB_RELEASES_URL)}" target="_blank" rel="noopener noreferrer">GitHub 发行页</a>
        </div>
        <button type="button" class="strat-btn is-seal" data-close-modal>收阅并继续</button>
      </div>
    </div>
  `;

  openModal(html, (sheet) => {
    sheet.classList.add('is-wide', 'is-changelog-sheet');
    const updateBox = sheet.querySelector('#changelog-update-box');
    const openAboutBtn = sheet.querySelector('#btn-changelog-open-about');
    let disposed = false;

    sheet.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.onclick = () => {
        disposed = true;
        markReleaseNotesSeen(notes.version);
        closeModal();
      };
    });

    if (openAboutBtn) {
      openAboutBtn.onclick = () => {
        disposed = true;
        openAboutModal({ openModal, closeModal, toast });
      };
    }

    const bindUpdateBox = (state) => {
      if (disposed || !updateBox.isConnected) return;
      updateBox.innerHTML = renderChangelogUpdateBanner(state, isWeb);
      const reloadBtn = updateBox.querySelector('[data-reload-page]');
      if (reloadBtn) reloadBtn.onclick = () => reloadForLatestBuild();
      const checkBtn = updateBox.querySelector('#btn-changelog-check-update');
      if (checkBtn) checkBtn.onclick = () => runCheck({ manual: true });
    };

    const runCheck = async ({ manual = false } = {}) => {
      bindUpdateBox({ status: 'checking' });
      const res = await checkForUpdates({ currentVersion: APP_VERSION });
      lastCheckState = res;
      syncMenuUpdateDot(res);
      bindUpdateBox(res);
      if (manual) {
        if (res.status === 'update-available') toast?.(`发现新版本 v${res.remoteVersion}`);
        else if (res.status === 'up-to-date') toast?.(`当前已是最新版本 v${res.currentVersion}`);
        else if (res.status === 'error') toast?.('检查更新失败，请稍后重试', { error: true });
      }
    };

    if (lastCheckState) {
      bindUpdateBox(lastCheckState);
    } else if (autoCheckUpdate) {
      bindUpdateBox(null);
      runCheck({ manual: false });
    } else {
      bindUpdateBox(null);
    }
  });
}

export function maybeOpenReleaseNotesModal({ openModal, closeModal, toast, storage = globalThis.localStorage } = {}) {
  if (!shouldShowReleaseNotes(APP_VERSION, storage)) return false;
  markReleaseNotesSeen(APP_VERSION, storage);
  openReleaseNotesModal({ openModal, closeModal, toast, isFirstLaunch: true, autoCheckUpdate: true });
  return true;
}

export function openAboutModal({ openModal, closeModal, toast }) {
  const isWeb = isWebPagesRuntime();
  const runtimeLabel = isWeb ? '网页版（GitHub Pages）' : '本机独立版';
  const html = `
    <div class="about-modal">
      <div class="settings-head about-head">
        <div class="about-brand">
          <a class="about-github-badge" href="${escapeHtml(GITHUB_URL)}" target="_blank" rel="noopener noreferrer" title="打开 GitHub 仓库主页" aria-label="打开 GitHub 仓库主页">
            ${GITHUB_ICON_SVG}
          </a>
          <div class="about-brand-text">
            <div class="about-title-row">
              <h3>十字军之王 · 幻萌入侵</h3>
              <span class="hmi-badge gold num">v${escapeHtml(APP_VERSION)}</span>
              <span class="about-ver-note">${escapeHtml(APP_CODENAME)}</span>
            </div>
            <p>${escapeHtml(runtimeLabel)} · 开源仓库 ${escapeHtml(GITHUB_REPO)}</p>
          </div>
        </div>
        <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
      </div>

      <section class="settings-section about-update-card" aria-label="版本与更新检查">
        <div class="settings-section-head">
          <div class="about-section-title">
            <strong>版本与更新检查</strong>
            <span class="about-ver-note num">当前 v${escapeHtml(APP_VERSION)} · ${escapeHtml(APP_CODENAME)}</span>
          </div>
          <div class="about-head-actions">
            <button type="button" class="action-pill-btn" id="btn-about-changelog">查看 v${escapeHtml(APP_VERSION)} 更新公告</button>
            <button type="button" class="strat-btn is-seal" id="btn-about-check-update">检查更新</button>
          </div>
        </div>
        <div id="about-update-box" role="status" aria-live="polite"></div>
      </section>

      <section class="settings-section about-info-card" aria-label="项目简介与开源链接">
        <div class="settings-section-head">
          <strong>关于本作</strong>
          <a class="settings-link-btn" href="${escapeHtml(GITHUB_URL)}" target="_blank" rel="noopener noreferrer">访问 GitHub 仓库</a>
        </div>
        <p class="about-desc">
          基于《十字军之王 III · 幻萌入侵》模组制作的独立前端，内置公元 867 年旧大陆舆图、领地治理、庄园营造、三池召集、校场演武、书信与世界书。无需配置模型即可游玩战略模式，接入自定义接口与酒馆正文预设后可开启完整长卷叙事。
        </p>
        <p class="about-desc">
          ${isWeb
            ? '当前运行在浏览器离线引擎中，存档与预设保存在本地浏览器，更换设备或清理网站数据前请先在「存档」中导出备份。'
            : '当前运行在本机独立前端，模型密钥与世界线存档均保存在本地目录中。'}
        </p>
        <div class="about-links-grid">
          <a class="about-link-tile" href="${escapeHtml(GITHUB_URL)}" target="_blank" rel="noopener noreferrer">
            ${GITHUB_ICON_SVG}
            <span>
              <strong>GitHub 仓库主页</strong>
              <small>查看源码、文档与最近改动</small>
            </span>
          </a>
          <a class="about-link-tile" href="${escapeHtml(GITHUB_RELEASES_URL)}" target="_blank" rel="noopener noreferrer">
            <svg class="about-tile-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
            <span>
              <strong>发行版与更新日志</strong>
              <small>浏览各版本说明与历史发布</small>
            </span>
          </a>
          <a class="about-link-tile" href="${escapeHtml(GITHUB_ISSUES_URL)}" target="_blank" rel="noopener noreferrer">
            <svg class="about-tile-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <span>
              <strong>问题反馈与建议</strong>
              <small>提交报错、排版问题或功能建议</small>
            </span>
          </a>
          <a class="about-link-tile" href="${escapeHtml(GITHUB_ZIP_URL)}" target="_blank" rel="noopener noreferrer">
            <svg class="about-tile-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            <span>
              <strong>下载本机版源码包</strong>
              <small>获取最新主分支完整 ZIP 压缩包</small>
            </span>
          </a>
        </div>
      </section>

      <div class="settings-footer">
        <span class="about-footer-meta num">十字军之王 · 幻萌入侵 v${escapeHtml(APP_VERSION)} · ${escapeHtml(APP_CODENAME)}</span>
        <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
      </div>
    </div>
  `;

  openModal(html, (sheet) => {
    sheet.classList.add('is-wide');
    const updateBox = sheet.querySelector('#about-update-box');
    const checkBtn = sheet.querySelector('#btn-about-check-update');
    const changelogBtn = sheet.querySelector('#btn-about-changelog');
    let disposed = false;
    sheet.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.onclick = () => {
        disposed = true;
        closeModal();
      };
    });

    if (changelogBtn) {
      changelogBtn.onclick = () => {
        disposed = true;
        openReleaseNotesModal({ openModal, closeModal, toast, isFirstLaunch: false, autoCheckUpdate: false });
      };
    }

    const renderState = (state) => {
      if (disposed || !updateBox.isConnected) return;
      updateBox.innerHTML = renderUpdateResultHtml(state, isWeb);
      const reloadBtn = updateBox.querySelector('[data-reload-page]');
      if (reloadBtn) {
        reloadBtn.onclick = () => reloadForLatestBuild();
      }
    };

    renderState(lastCheckState);

    const runCheck = async () => {
      checkBtn.disabled = true;
      checkBtn.textContent = '检查中…';
      renderState({ status: 'checking' });
      try {
        const res = await checkForUpdates({ currentVersion: APP_VERSION });
        lastCheckState = res;
        syncMenuUpdateDot(res);
        renderState(res);
        if (res.status === 'update-available') {
          toast?.(`发现新版本 v${res.remoteVersion}`);
        } else if (res.status === 'up-to-date') {
          toast?.(`当前已是最新版本 v${res.currentVersion}`);
        } else if (res.status === 'error') {
          toast?.('检查更新失败，请稍后重试', { error: true });
        }
      } finally {
        if (!disposed && checkBtn.isConnected) {
          checkBtn.disabled = false;
          checkBtn.textContent = '重新检查';
        }
      }
    };

    checkBtn.onclick = runCheck;
  });
}

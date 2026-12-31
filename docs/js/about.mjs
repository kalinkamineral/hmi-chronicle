// 主菜单关于页与 GitHub 版本更新检查模块
import { escapeHtml, formatRealTime } from './format.mjs?v=48ba2c5d';

export const APP_VERSION = '0.4';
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

let lastCheckState = null;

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

function buildComparisonResult({ currentVersion, remoteVersion, source, sourceLabel, title, notes, publishedAt, url }) {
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
        title: `线上版本 v${parsed.raw}`,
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
        title: `主分支 v${parsed.raw}`,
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

function renderUpdateResultHtml(result, isWeb) {
  if (!result) {
    return `
      <div class="about-update-result">
        <div class="about-update-headline">当前已安装版本 <strong class="num">v${escapeHtml(APP_VERSION)}</strong></div>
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
      ? `<div class="about-update-notes">${escapeHtml(result.notes.slice(0, 260))}${result.notes.length > 260 ? '…' : ''}</div>`
      : '';
    const timeText = result.publishedAt ? ` · 发布于 ${escapeHtml(formatRealTime(result.publishedAt))}` : '';
    return `
      <div class="about-update-result is-update">
        <div class="about-update-headline">
          <span class="hmi-badge gold">发现新版本</span>
          <strong class="num">v${escapeHtml(result.currentVersion)} → v${escapeHtml(result.remoteVersion)}</strong>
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
      </div>
    </div>`;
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
            <span class="about-ver-note num">当前 v${escapeHtml(APP_VERSION)}</span>
          </div>
          <button type="button" class="strat-btn is-seal" id="btn-about-check-update">检查更新</button>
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
        <span class="about-footer-meta num">十字军之王 · 幻萌入侵 v${escapeHtml(APP_VERSION)}</span>
        <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
      </div>
    </div>
  `;

  openModal(html, (sheet) => {
    sheet.classList.add('is-wide');
    const updateBox = sheet.querySelector('#about-update-box');
    const checkBtn = sheet.querySelector('#btn-about-check-update');
    let disposed = false;
    sheet.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.onclick = () => {
        disposed = true;
        closeModal();
      };
    });

    const renderState = (state) => {
      if (disposed || !updateBox.isConnected) return;
      updateBox.innerHTML = renderUpdateResultHtml(state, isWeb);
      const reloadBtn = updateBox.querySelector('[data-reload-page]');
      if (reloadBtn) {
        reloadBtn.onclick = () => window.location.reload();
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
        const menuBtn = document.getElementById('btn-menu-about');
        if (menuBtn) menuBtn.classList.toggle('has-update', res.status === 'update-available');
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

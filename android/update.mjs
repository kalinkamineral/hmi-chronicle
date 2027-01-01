let port;
let phase = 'idle';
let release;
let message = '';
let view;
let received = 0;

// 只接受打包时约定的正式 Android 发行版，网页版本和预发行版互不干扰。
export function latestApk(releases) {
  let latest;
  for (const item of releases) {
    if (item.draft || item.prerelease) continue;
    const tag = /^android-v(\d+\.\d+\.\d+)$/.exec(item.tag_name);
    if (!tag) continue;
    const prefix = `HMI-Chronicle-v${tag[1]}-`;
    const files = item.assets.filter(a => a.state === 'uploaded' && a.name.startsWith(prefix) && a.name.endsWith('.apk'));
    const asset = files[0];
    const code = asset?.name.slice(prefix.length, -4);
    if (files.length !== 1 || !/^[1-9]\d{0,9}$/.test(code) || Number(code) > 2100000000 || !(asset.size > 0)) {
      throw Error(`GitHub 上的 ${item.tag_name} 安装包信息不完整，请查看发行页。`);
    }
    if (!latest || Number(code) > latest.code) {
      latest = { version: tag[1], code: Number(code), name: asset.name, size: asset.size, notes: item.body?.trim() || '' };
    }
  }
  return latest;
}

function setPhase(next, text = '') {
  phase = next;
  message = text;
  render();
}

if (typeof window !== 'undefined') window.addEventListener('message', event => {
  if (event.source !== null || event.data !== 'hmi-update-port' || event.ports.length !== 1) return;
  port = event.ports[0];
  port.onmessage = ({ data }) => {
    if (data.startsWith('retry:')) return setPhase('ready', data.slice(6));
    if (data.startsWith('error:')) return setPhase('failed', data.slice(6));
    if (phase !== 'downloading') return;
    if (data.startsWith('bytes:')) {
      received = Number(data.slice(6));
      updateProgress();
    } else if (data === 'ready') {
      setPhase('ready');
      if (view.box.isConnected && !document.hidden) port.postMessage('install');
    }
  };
  if (view) render();
});

async function check() {
  setPhase('checking');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`https://api.github.com/repos/${view.repo}/releases?per_page=100`, {
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
    });
    if (!res.ok) throw Error(`GitHub 返回 HTTP ${res.status}，请稍后重试或打开发行页。`);
    release = latestApk(await res.json());
    const available = release && release.code > view.code;
    document.getElementById('btn-menu-about')?.classList.toggle('has-update', !!available);
    setPhase(!release ? 'empty' : available ? 'available' : 'current');
  } catch (e) {
    setPhase('error', controller.signal.aborted ? '连接 GitHub 超时，请稍后重试。'
      : e instanceof TypeError ? '无法读取 GitHub 发行信息，请检查网络或打开发行页。' : e.message);
  } finally { clearTimeout(timer); }
}

function download() {
  received = 0;
  setPhase('downloading');
  port.postMessage(release.name);
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function updateProgress() {
  const bar = view.box.querySelector('progress');
  if (!bar) return;
  bar.value = received;
  const percent = Math.min(100, Math.floor(100 * received / release.size));
  bar.nextSibling.textContent = percent === 100 ? '正在验证安装包…' : `已下载 ${percent}%`;
}

function render() {
  const { box, button, repo, version } = view;
  const busy = phase === 'checking' || phase === 'downloading';
  const update = ['available', 'downloading', 'ready', 'failed'].includes(phase);
  const error = phase === 'failed' || phase === 'error';
  const panel = element('div', 'about-update-result ' + (error ? 'is-err' : update ? 'is-update' : phase === 'current' ? 'is-ok' : ''));
  const titles = {
    idle: '检查安装包更新', checking: '正在查询 GitHub…', current: '已是最新版本', empty: '暂无正式安装包',
    available: `可更新至 v${release?.version}`, downloading: `正在下载 v${release?.version}`,
    ready: `v${release?.version} 已验证`, error: '检查失败', failed: '更新失败',
  };
  panel.append(element('div', 'about-update-headline', `Android v${version} · ${titles[phase]}`));
  const tip = message || (update ? '请先备份存档。首次安装需允许「幻萌入侵」安装应用，再按系统提示更新。'
    : '更新来自 GitHub Releases。覆盖安装即可，请勿卸载旧版。');
  panel.append(element('div', 'about-update-meta', tip));
  if (phase === 'available' && release.notes) {
    const notes = element('div', 'about-update-notes', release.notes);
    notes.tabIndex = 0;
    panel.append(notes);
  }
  const actions = element('div', 'about-update-actions');
  function action(text, handler, primary = false) {
    const btn = element('button', primary ? 'strat-btn is-seal' : 'action-pill-btn', text);
    btn.type = 'button';
    btn.onclick = handler;
    actions.append(btn);
    return btn;
  }
  if (phase === 'downloading') {
    const bar = document.createElement('progress');
    bar.setAttribute('aria-label', '安装包下载进度');
    bar.max = release.size;
    actions.append(bar, element('span', 'num'));
    action('取消下载', () => { port.postMessage('cancel'); setPhase('available'); });
  } else if (phase === 'ready') {
    action('继续安装', () => port.postMessage('install'), true);
  } else if (update) {
    const label = phase === 'failed' ? '重新下载' : `下载并安装 · ${(release.size / 1048576).toFixed(1)} MiB`;
    action(port ? label : '正在连接安装器…', download, true).disabled = !port;
  }
  const checkButton = button || action('检查更新', check);
  checkButton.disabled = busy;
  checkButton.textContent = phase === 'checking' ? '检查中…' : phase === 'idle' ? '检查更新' : '重新检查';
  checkButton.onclick = check;
  if (error || update || phase === 'empty') {
    const link = element('a', 'action-pill-btn', 'GitHub 发行页');
    link.href = `https://github.com/${repo}/releases`;
    actions.append(link);
  }
  if (actions.childElementCount) panel.append(actions);
  box.replaceChildren(panel);
  if (phase === 'downloading') updateProgress();
}

export function mountUpdater(box, button, repo, version, code) {
  view = { box, button, repo, version, code };
  render();
}

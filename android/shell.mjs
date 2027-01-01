// 只在打包后的游戏首页与备份页加载，地图和用户脚本没有此端口。
let savePort;
window.addEventListener('message', event => {
  if (event.source !== null || event.data !== 'hmi-save-port' || event.ports.length !== 1) return;
  savePort = event.ports[0];
});

window.hmiExportSave = backup => {
  if (!savePort) throw Error('系统文件选择器尚未就绪，请稍后再试。');
  const name = `hmi-${backup.sourceId}-r${backup.history.at(-1).revision}.json`;
  savePort.postMessage(`${name}\n${JSON.stringify(backup)}`);
};

window.hmiBack = () => {
  if (location.pathname.endsWith('/backup.html')) {
    location.replace('./');
    return true;
  }
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (dialog) {
    const close = dialog.querySelector('[data-lb-close],[data-hx-close],[data-close]');
    if (close) close.click();
    else dialog.close();
    return true;
  }
  const visible = selector => document.querySelector(selector)?.getClientRects().length;
  const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  if (visible('#modal-backdrop') || visible('#btn-menu-gallery-exit')) {
    escape();
    return true;
  }
  if (visible('#screen-opening')) {
    document.getElementById('btn-back-menu-opening').click();
    return true;
  }
  if (visible('#screen-main')) {
    const tab = document.querySelector('#mobile-tabbar [aria-current=page]')?.dataset.mobileTab;
    if (tab === 'ledger' || tab === 'mail' || visible('.hud-more[open]')) {
      escape();
      return true;
    }
    if (tab === 'map') {
      const card = document.querySelector('#main-map-viewport iframe').contentDocument
        .querySelector('#siteCard:not([hidden]) #scClose');
      if (card) card.click();
      else document.querySelector('[data-mobile-tab=chronicle]').click();
      return true;
    }
  }
  return false;
};

// GitHub 的版本号描述游戏内容。APK 只能用相同签名的安装包覆盖升级。
window.hmiAndroidUpdate = result => {
  const box = document.createElement('div');
  box.className = 'about-update-result';
  const line = document.createElement('div');
  line.className = 'about-update-headline';
  if (!result) line.textContent = 'Android 版 · 核心玩法与舆图可离线使用';
  else if (result.status === 'checking') line.textContent = '正在查询 GitHub 游戏版本…';
  else if (result.status === 'error') line.textContent = result.message;
  else if (result.status === 'commit-only') line.textContent = `GitHub 最新提交 ${result.commitSha}，未取得版本号。`;
  else line.textContent = `本机游戏 v${result.currentVersion} · GitHub 游戏 v${result.remoteVersion}`;
  const info = document.createElement('div');
  info.className = 'about-update-meta';
  info.textContent = '更新请用同签名 APK 覆盖安装。卸载会清除本机进度，请先在「存档」中导出 JSON。';
  box.append(line, info);
  return box;
};

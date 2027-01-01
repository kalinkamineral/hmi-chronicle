import './update.mjs';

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

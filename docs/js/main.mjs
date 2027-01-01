// 独立游戏前端主控：单点持有当前存档 ID 与 revision；协调原画轮播主菜单、开局舆图、编年长卷与原卡状态栏五司

import { bootstrapDataSources, loadHistory } from './api.mjs?v=cc48c517';
import {
  escapeHtml,
  formatGameDate,
  formatClock,
  formatRealTime,
  getProtagonistInfo,
  resolveHeroPortraitUri,
  renderPortraitImage, lookupModCharacter, resolveModCharPortraitUri,
  getRegimentArtUri, getRegimentFallbackArtUri,
  sumTotalSquads,
  signedGold, monthlySummary,
  ICONS,
  THEME_ORDER,
  THEME_META,
} from './format.mjs?v=cc48c517';
import { MenuController } from './menu.mjs?v=cc48c517';
import { createUiModeController } from './ui-mode.mjs?v=cc48c517';

// 跨界面共用的入口。保留字面量路径，Pages 构建时会为每个模块加上同一指纹。
const showStrategy = (...args) => import('./expedition.mjs?v=cc48c517').then(m => m.showStrategy(...args), reportLoadFailure);
const showDiplomacy = (...args) => import('./expedition.mjs?v=cc48c517').then(m => m.showDiplomacy(...args), reportLoadFailure);
const openWorldbook = (...args) => import('./worldbook.mjs?v=cc48c517').then(m => m.openWorldbook(...args), reportLoadFailure);
const openCharacterGalleryModal = options => import('./gallery.mjs?v=cc48c517').then(m => m.openCharacterGalleryModal(options), reportLoadFailure);

const THEME_STORAGE_KEY = 'hmi_standalone_theme_v1';

const store = {
  mode: 'preview', // 'live' | 'preview'
  api: null,
  health: null,
  catalog: null,
  art: null,
  examples: null,
  savesList: [],

  // 唯一权威存档状态
  activeSaveId: null,
  save: null,
  options: null,
  history: [],
  submittedReceiptRevs: new Set(),
  activeDraft: null,
  mailbox: null,
  mailBusy: false,
  mailBackendUnavailable: false,
  streamState: null,

  screen: 'menu', // 'menu' | 'opening' | 'main'
  windows: {
    chronicleOpen: true,
    chronicleWide: false,
    chronicleCompact: true,
    ledgerOpen: false,
    ledgerWide: false,
    mailOpen: false,
    mailWide: false,
    focused: 'chronicle',
  },
  theme: 'light', // 'light' | 'dark' | 'milk-tea' | 'sea-salt'
  busy: false,
  sampleKey: 'lord',
  battlePlayback: null,
  previewBaseBattle: null,
};

let menuCtrl = null;
let openingMap = null;
let mainMap = null;
let openingCtrl = null;
let chronicleView = null;
let ledgerView = null;
let mailView = null;
let viewsReady, chronicle, mail, galleryReady, gameReady, loadGameData, modArt;
const pendingMailReadIds = new Set();
let battleEventSeq = 0;

function distributeFallbackDamage(units, totalDmg) {
  const list = (units || []).filter((u) => Number(u.squads) > 0 && Number(u.hp) > 0);
  if (!list.length || totalDmg <= 0) return;
  const per = Math.max(1, Math.round(totalDmg / list.length));
  let remain = totalDmg;
  for (let i = 0; i < list.length && remain > 0; i++) {
    const u = list[i];
    const hit = i === list.length - 1 ? Math.min(u.hp, remain) : Math.min(u.hp, per);
    u.hp = Math.max(0, Number(u.hp) - hit);
    u.squads = u.hp > 0 ? Math.max(1, Math.ceil(u.hp / Math.max(1, Number(u.hpPerSquad) || 80))) : 0;
    remain -= hit;
  }
}

function inferFallbackAfterBattle(beforeBattle, { stance, status, round, damage, taken }) {
  const after = structuredClone(beforeBattle);
  after.round = Number(round) || (Number(after.round) || 0) + 1;
  after.status = status;
  if (status === 'win') {
    for (const u of after.enemyUnits || []) {
      u.hp = 0;
      u.squads = 0;
    }
    distributeFallbackDamage(after.playerUnits, Number(taken) || 0);
  } else if (status === 'lose') {
    for (const u of after.playerUnits || []) {
      u.hp = 0;
      u.squads = 0;
    }
    distributeFallbackDamage(after.enemyUnits, Number(damage) || 0);
  } else if (status !== 'retreat' && stance !== 'retreat') {
    distributeFallbackDamage(after.enemyUnits, Number(damage) || 0);
    distributeFallbackDamage(after.playerUnits, Number(taken) || 0);
  }
  return after;
}

function buildBattleRoundEvent(beforeBattle, resResult, afterBattle, fallbackStance) {
  const status = resResult?.status || afterBattle?.status || 'fighting';
  return {
    id: ++battleEventSeq,
    stance: resResult?.stance || fallbackStance || 'normal',
    status,
    round: Number(resResult?.round) || Number(afterBattle?.round) || (Number(beforeBattle?.round) || 0) + 1,
    damage: Number(resResult?.damage) || 0,
    taken: Number(resResult?.taken) || 0,
    playerNotes: Array.isArray(resResult?.playerNotes) ? resResult.playerNotes : [],
    enemyNotes: Array.isArray(resResult?.enemyNotes) ? resResult.enemyNotes : [],
    message: resResult?.message || '',
    beforeBattle,
    afterBattle,
  };
}

function dismissBattlePlayback() {
  store.battlePlayback = null;
  ledgerView?.resetBattleStage?.();
  renderMainScreen();
}

async function runPreviewBattleRound(stance) {
  const { simulatePreviewRound } = await import('./battle-stage.mjs?v=cc48c517');
  if (!store.save?.battle || store.busy) return;
  const sim = simulatePreviewRound(store.save.battle, stance);
  const ev = buildBattleRoundEvent(sim.beforeBattle, sim, sim.afterBattle, stance);
  const finished = sim.status !== 'fighting';
  store.save = {
    ...store.save,
    battle: finished ? null : structuredClone(sim.afterBattle),
  };
  store.battlePlayback = {
    event: ev,
    battle: structuredClone(sim.afterBattle),
    finished,
    message: sim.message,
  };
  toast(sim.message);
  renderMainScreen();
}

function resetPreviewBattle() {
  if (store.activeSaveId || !store.previewBaseBattle) return;
  store.save = {
    ...store.save,
    battle: structuredClone(store.previewBaseBattle),
  };
  store.battlePlayback = null;
  ledgerView?.resetBattleStage?.();
  toast('已重置校场演武战局。');
  renderMainScreen();
}

const appRoot = document.getElementById('app-root');
const screenMenu = document.getElementById('screen-menu');
const screenOpening = document.getElementById('screen-opening');
const screenMain = document.getElementById('screen-main');
const ribbonEl = document.getElementById('imperial-ribbon');
const workspaceEl = document.getElementById('main-workspace');
const rightDockEl = document.getElementById('ck-right-dock');
const rightDockNavEl = document.getElementById('ck-right-dock-nav') || rightDockEl;
const winChronicleEl = document.getElementById('win-chronicle');
const winLedgerEl = document.getElementById('win-ledger');
const ledgerExpandBtn = document.getElementById('btn-toggle-ledger-full');
const ledgerCloseBtn = document.getElementById('btn-close-ledger');
const winMailEl = document.getElementById('win-mail');
const mailExpandBtn = document.getElementById('btn-toggle-mail-wide');
const mailCloseBtn = document.getElementById('btn-close-mail');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalSheet = document.getElementById('modal-sheet');
const toastStack = document.getElementById('toast-stack');

const tabbar = document.getElementById('mobile-tabbar');
const moreDialog = document.getElementById('mobile-more-backdrop');
const moreSheet = document.getElementById('mobile-more-sheet');
const ui = createUiModeController({ rootEl: appRoot, onChange: onModeChange });
const tabs = [
  ['chronicle', '编年', ICONS.navChronicle, () => setChronicleOpen(true)],
  ['map', '舆图', ICONS.navMap, closeAllFloatingWindows],
  ['ledger', '司署', ICONS.council, () => openLedgerWindow()],
  ['mail', '书信', ICONS.navMail, () => openMailWindow()],
  ['more', '更多', ICONS.scroll, () => { moreDialog.showModal(); syncTabs(); syncMainMapPause(); }],
];
for (const [key, label, icon, activate] of tabs) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.mobileTab = key;
  btn.innerHTML = `${icon}<span>${label}</span><b hidden></b>`;
  btn.onclick = activate;
  if (key === 'more') btn.setAttribute('aria-haspopup', 'dialog');
  tabbar.append(btn);
}
moreSheet.querySelector('[data-draw]').onclick = () => openDrawModal('ship');
moreDialog.addEventListener('click', event => {
  if (event.target === moreDialog || event.target.closest('button:not(:disabled)')) moreDialog.close();
}, true);
moreDialog.addEventListener('close', () => { syncTabs(); syncMainMapPause(); });

function syncTabs() {
  const w = store.windows;
  const current = moreDialog.open ? 'more' : w.ledgerOpen ? 'ledger' : w.mailOpen ? 'mail' : w.chronicleOpen ? 'chronicle' : 'map';
  for (const btn of tabbar.children) {
    const key = btn.dataset.mobileTab;
    btn.setAttribute('aria-current', key === current ? 'page' : 'false');
    const badge = btn.querySelector('b');
    const unread = store.mailbox?.unreadTotal;
    badge.textContent = key === 'mail' && unread ? (unread > 99 ? '99+' : unread) : key === 'ledger' && store.save?.battle ? '战中' : '';
    badge.hidden = !badge.textContent;
  }
}

const DESKTOP_FONT_URLS = [
  'https://fontsapi.zeoseven.com/309/main/result.css',
  'https://fontsapi.zeoseven.com/292/main/result.css',
];
let desktopFontLinks = null;

function syncDesktopFonts() {
  const wantDesktopFonts = !ui.isMobile() && !navigator.connection?.saveData;
  if (!desktopFontLinks) {
    if (!wantDesktopFonts) return;
    desktopFontLinks = DESKTOP_FONT_URLS.map(href => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.referrerPolicy = 'no-referrer';
      link.dataset.desktopFont = '1';
      document.head.append(link);
      return link;
    });
    return;
  }
  for (const link of desktopFontLinks) link.disabled = !wantDesktopFonts;
}

function syncModeLabel() {
  const { shortLabel, title } = ui.describe();
  menuCtrl.updateUiMode({ label: shortLabel, title });
}

function onModeChange({ mode, changed }) {
  syncModeLabel();
  syncDesktopFonts();
  if (changed) {
    moreDialog.close();
    moreSheet.querySelector('.mobile-tools').replaceChildren();
    moreSheet.querySelector('.mobile-commands').replaceChildren();
    openingMap?.setUiMode(mode);
    mainMap?.setUiMode(mode);
    openingCtrl?.syncMobileInsets();
    if (ui.isMobile()) {
      for (const win of [winChronicleEl, winLedgerEl, winMailEl]) resetWindowDragPosition(win);
    }
  }
  if (store.save) {
    renderRibbon();
    syncWindowClasses();
    if (changed && store.windows.mailOpen) renderMailWindow();
  }
}

function syncMainMapPause() {
  const w = store.windows;
  const covered = document.hidden || !modalBackdrop.classList.contains('hidden') ||
    Boolean(document.querySelector('dialog[open], .prompt-panel .prompt-inside:not([hidden])'));
  const fullScreen = ui.isMobile() && (w.ledgerOpen || w.chronicleOpen || w.mailOpen);
  mainMap?.setPaused(store.screen !== 'main' || covered || fullScreen);
  openingMap?.setPaused(covered);
  document.getElementById('atlas-stage-wrap').inert = fullScreen;
}
document.addEventListener('visibilitychange', syncMainMapPause);
// 控制台可独立折叠，原生对话框也可通过 Esc 或其自身的关闭按钮离开。
const overlays = new MutationObserver(records => {
  for (const record of records) {
    for (const node of record.addedNodes) {
      if (node.nodeName === 'DIALOG') overlays.observe(node, { attributeFilter: ['open'] });
      if (node.classList?.contains('prompt-panel')) overlays.observe(node.querySelector('.prompt-inside'), { attributeFilter: ['hidden'] });
    }
  }
  syncMainMapPause();
});
overlays.observe(appRoot, { childList: true });
overlays.observe(document.body, { childList: true });

function toast(message, { error = false } = {}) {
  const el = document.createElement('div');
  el.className = `toast-item ${error ? 'error' : ''}`;
  el.textContent = message;
  if (ui.isMobile() && !error) toastStack.querySelector('.toast-item:not(.error)')?.remove();
  toastStack.appendChild(el);
  setTimeout(() => el.remove(), error ? 5200 : 3200);
}

// 各视图按需加载的失败在操作入口报告，保留控制台中的模块地址与原始异常。
function reportLoadFailure(error) {
  console.error('载入游戏界面失败', error);
  const message = '界面加载失败，请检查网络并刷新页面后重试。';
  if (toastStack.querySelector('.error')?.textContent !== message) toast(message, { error: true });
}

function applyTheme(next) {
  const theme = THEME_ORDER.includes(next) ? next : 'light';
  store.theme = theme;
  appRoot.setAttribute('data-theme', theme);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 忽略无痕模式存储限制
  }
  updateThemeButtons();
}

function cycleTheme() {
  const idx = THEME_ORDER.indexOf(store.theme);
  const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
  applyTheme(next);
  toast(`已切换至「${THEME_META[next].label}」主题`);
}

function updateThemeButtons() {
  const meta = THEME_META[store.theme] || THEME_META.light;
  const iconSvg = ICONS[meta.iconKey] || ICONS.themeLight;
  const tip = `当前主题：${meta.label}（点击切换四套状态栏主题）`;
  for (const id of ['btn-theme-opening', 'btn-theme-main']) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.innerHTML = id === 'btn-theme-main' ? `主题 · ${escapeHtml(meta.label)}` : iconSvg;
    btn.title = tip;
    btn.setAttribute('aria-label', tip);
  }
  menuCtrl?.updateTheme(store.theme);
}

function resetWindowDragPosition(winEl) {
  if (!winEl) return;
  winEl.classList.remove('is-custom-pos');
  winEl.style.left = '';
  winEl.style.top = '';
  winEl.style.right = '';
  winEl.style.bottom = '';
  winEl.style.height = '';
}

function bindWindowDrag(winEl, handleEl, winKey) {
  if (!winEl || !handleEl) return;
  let dragging = null;
  winEl.addEventListener('pointerdown', () => focusWindow(winKey));
  handleEl.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, input, select, a, label')) return;
    resetWindowDragPosition(winEl);
    syncMapInsets();
  });
  handleEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || ui.isMobile()) return;
    if (e.target.closest('button, input, select, a, label')) return;
    const rect = winEl.getBoundingClientRect();
    dragging = {
      id: e.pointerId,
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
      w: rect.width,
      h: rect.height,
    };
    focusWindow(winKey);
    winEl.classList.add('is-dragging', 'is-custom-pos');
    winEl.style.left = `${rect.left}px`;
    winEl.style.top = `${rect.top}px`;
    winEl.style.right = 'auto';
    winEl.style.bottom = 'auto';
    winEl.style.height = `${rect.height}px`;
    handleEl.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  handleEl.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== dragging.id) return;
    const maxL = Math.max(8, window.innerWidth - Math.min(dragging.w, 260));
    const maxT = Math.max(66, window.innerHeight - 96);
    const nextL = Math.max(8 - dragging.w + 220, Math.min(maxL, e.clientX - dragging.dx));
    const nextT = Math.max(66, Math.min(maxT, e.clientY - dragging.dy));
    winEl.style.left = `${nextL}px`;
    winEl.style.top = `${nextT}px`;
    if (winKey === 'ledger') ledgerView?.syncSubdrawerPosition?.();
  });
  const stopDrag = (e) => {
    if (!dragging || e.pointerId !== dragging.id) return;
    dragging = null;
    winEl.classList.remove('is-dragging');
  };
  handleEl.addEventListener('pointerup', stopDrag);
  handleEl.addEventListener('pointercancel', stopDrag);
}

function focusWindow(winKey) {
  store.windows.focused = winKey;
  winChronicleEl?.classList.toggle('is-focused', winKey === 'chronicle');
  winLedgerEl?.classList.toggle('is-focused', winKey === 'ledger');
  winMailEl?.classList.toggle('is-focused', winKey === 'mail');
}

function syncMapInsets() {
  const vw = window.innerWidth || 1440;
  let hudBottom = 66;
  let topSlot = null;
  if (ribbonEl && store.screen === 'main') {
    const leftCap = !ui.isMobile() ? ribbonEl.querySelector('.situationStrip') : null;
    const rightCap = !ui.isMobile() ? ribbonEl.querySelector('.hud-right-capsule') : null;
    if (leftCap && rightCap) {
      const lr = leftCap.getBoundingClientRect();
      const rr = rightCap.getBoundingClientRect();
      const maxBottom = Math.max(lr.bottom, rr.bottom);
      if (maxBottom > 24) hudBottom = Math.ceil(maxBottom + 10);
      if (vw >= 1080 && Math.abs(lr.top - rr.top) < 18) {
        const gapLeft = Math.ceil(lr.right + 8);
        const gapRight = Math.floor(rr.left - 8);
        const gapW = gapRight - gapLeft;
        if (gapW >= 280) {
          topSlot = {
            top: Math.max(10, Math.round(lr.top + Math.max(0, (lr.height - 32) / 2))),
            centerX: Math.round((gapLeft + gapRight) / 2),
            maxWidth: gapW,
          };
        }
      }
    } else {
      const rect = ribbonEl.getBoundingClientRect();
      if (rect.height > 24) {
        hudBottom = Math.ceil(rect.bottom + (ui.isMobile() ? 0 : 10));
      }
    }
  }
  workspaceEl?.style.setProperty('--ck-hud-bottom', `${hudBottom}px`);

  if (!mainMap) return;
  if (ui.isMobile()) {
    const bottom = Math.ceil(tabbar.getBoundingClientRect().height);
    mainMap.setViewportInsets({ left: 8, right: 8, top: hudBottom + 6, bottom: bottom + 6, tight: false });
    return;
  }
  const w = store.windows;
  const isManorCenter = w.ledgerOpen && ledgerView?.activeTab === 'manor' && !winLedgerEl?.classList.contains('is-custom-pos');
  const isChronicleDocked = w.chronicleOpen && !winChronicleEl?.classList.contains('is-custom-pos');
  const isChronicleCompact = isChronicleDocked && w.chronicleCompact && !w.chronicleWide;
  const leftW = isChronicleDocked && !isChronicleCompact
    ? (w.chronicleWide ? Math.min(820, vw - 104) : Math.min(492, vw - 104)) + 24
    : 14;
  const bottomLeft = isChronicleCompact
    ? Math.min(436, vw - 116) + 24
    : leftW;
  let rightW = 84;
  if (w.ledgerOpen && !isManorCenter && !winLedgerEl?.classList.contains('is-custom-pos')) {
    rightW = Math.max(rightW, (w.ledgerWide ? Math.min(860, vw - 108) : Math.min(560, vw - 108)) + 96);
  }
  if (w.mailOpen && !winMailEl?.classList.contains('is-custom-pos')) {
    rightW = Math.max(rightW, (w.mailWide ? Math.min(980, vw - 108) : Math.min(760, vw - 108)) + 96);
  }
  mainMap.setViewportInsets({
    left: leftW,
    bottomLeft,
    right: rightW,
    top: hudBottom,
    bottom: 14,
    tight: isManorCenter,
    topSlot: isManorCenter ? null : topSlot,
  });
}

function syncWindowClasses() {
  const w = store.windows;
  if (ui.isMobile()) {
    for (const key of ['ledger', 'chronicle', 'mail']) {
      if (key !== w.focused) w[key + 'Open'] = false;
    }
  }
  if (!w.ledgerOpen && !winLedgerEl.classList.contains('is-closed')) ledgerView.pauseBattleStage();
  const isManorCenter = ledgerView?.activeTab === 'manor';

  if (winChronicleEl) {
    winChronicleEl.classList.toggle('is-closed', !w.chronicleOpen);
    winChronicleEl.classList.toggle('is-wide', w.chronicleWide);
    winChronicleEl.classList.toggle('is-compact', !ui.isMobile() && w.chronicleCompact && !w.chronicleWide);
    winChronicleEl.setAttribute('aria-hidden', String(!w.chronicleOpen));
  }
  if (winLedgerEl) {
    winLedgerEl.classList.toggle('is-closed', !w.ledgerOpen);
    winLedgerEl.classList.toggle('is-wide', w.ledgerWide && !isManorCenter);
    winLedgerEl.classList.toggle('is-center-stage', isManorCenter);
    winLedgerEl.setAttribute('aria-hidden', String(!w.ledgerOpen));
  }
  if (ledgerExpandBtn) {
    ledgerExpandBtn.classList.toggle('is-active', w.ledgerWide || isManorCenter);
    ledgerExpandBtn.title = isManorCenter ? '驻地大窗模式' : w.ledgerWide ? '恢复标准宽度' : '展宽司署窗口';
  }
  if (winMailEl) {
    winMailEl.classList.toggle('is-closed', !w.mailOpen);
    winMailEl.classList.toggle('is-wide', w.mailWide);
    winMailEl.setAttribute('aria-hidden', String(!w.mailOpen));
  }
  if (mailExpandBtn) {
    mailExpandBtn.classList.toggle('is-active', w.mailWide);
    mailExpandBtn.title = w.mailWide ? '恢复标准宽度' : '展宽书信窗口';
  }
  focusWindow(w.focused);
  syncMainMapPause();
  syncMapInsets();
  renderRightDock();
  requestAnimationFrame(() => ledgerView?.syncSubdrawerPosition?.());
}

function setChronicleOpen(open) {
  store.windows.chronicleOpen = Boolean(open);
  if (open) {
    store.windows.focused = 'chronicle';
    if (ui.isMobile() || window.innerWidth <= 980) {
      store.windows.ledgerOpen = false;
      store.windows.mailOpen = false;
    }
  }
  syncWindowClasses();
}

function toggleChronicleWide() {
  resetWindowDragPosition(winChronicleEl);
  store.windows.chronicleWide = !store.windows.chronicleWide;
  if (store.windows.chronicleWide) store.windows.chronicleCompact = false;
  syncWindowClasses();
  renderMainScreen();
}

function toggleChronicleCompact() {
  resetWindowDragPosition(winChronicleEl);
  store.windows.chronicleCompact = !store.windows.chronicleCompact;
  if (store.windows.chronicleCompact) store.windows.chronicleWide = false;
  syncWindowClasses();
  renderMainScreen();
}

function openLedgerWindow(tabId = null, { toggle = false } = {}) {
  const curTab = ledgerView?.activeTab || 'overview';
  const nextTab = tabId || curTab;
  if (toggle && store.windows.ledgerOpen && curTab === nextTab) {
    closeLedgerWindow();
    return;
  }
  if (nextTab === 'manor' || curTab === 'manor') {
    resetWindowDragPosition(winLedgerEl);
  }
  if (tabId) ledgerView?.setTab(tabId);
  store.windows.ledgerOpen = true;
  if (!winMailEl?.classList.contains('is-custom-pos')) store.windows.mailOpen = false;
  store.windows.focused = 'ledger';
  if (ui.isMobile() || window.innerWidth <= 980) {
    store.windows.chronicleOpen = false;
    store.windows.mailOpen = false;
  }
  syncWindowClasses();
  if (store.save) {
    ledgerView.render({
      mode: store.activeSaveId ? store.mode : 'preview',
      save: store.save,
      options: store.options,
      busy: store.busy,
      battlePlayback: store.battlePlayback,
      canResetPreviewBattle: Boolean(!store.activeSaveId && store.previewBaseBattle),
      saveKey: store.activeSaveId || ('sample:' + store.sampleKey),
    });
  }
}

function closeLedgerWindow() {
  store.windows.ledgerOpen = false;
  if (store.windows.mailOpen) store.windows.focused = 'mail';
  else if (store.windows.chronicleOpen) store.windows.focused = 'chronicle';
  syncWindowClasses();
}

function openMailWindow({ contactId = null, toggle = false } = {}) {
  if (toggle && store.windows.mailOpen && !contactId) {
    closeMailWindow();
    return;
  }
  if (contactId) mailView.selectContact(contactId);
  else if (ui.isMobile()) mailView.setMobilePane('list');
  store.windows.mailOpen = true;
  if (!winLedgerEl?.classList.contains('is-custom-pos')) {
    store.windows.ledgerOpen = false;
  }
  store.windows.focused = 'mail';
  if (ui.isMobile() || window.innerWidth <= 980) {
    store.windows.chronicleOpen = false;
    store.windows.ledgerOpen = false;
  }
  syncWindowClasses();
  renderMailWindow();
}

function closeMailWindow() {
  store.windows.mailOpen = false;
  if (store.windows.ledgerOpen) store.windows.focused = 'ledger';
  else if (store.windows.chronicleOpen) store.windows.focused = 'chronicle';
  syncWindowClasses();
}

function toggleMailWide() {
  resetWindowDragPosition(winMailEl);
  store.windows.mailWide = !store.windows.mailWide;
  syncWindowClasses();
}

function toggleLedgerWide() {
  resetWindowDragPosition(winLedgerEl);
  if (ledgerView?.activeTab === 'manor') {
    winLedgerEl?.classList.toggle('is-center-stage');
    syncMapInsets();
    return;
  }
  store.windows.ledgerWide = !store.windows.ledgerWide;
  syncWindowClasses();
}

function closeAllFloatingWindows() {
  store.windows.chronicleOpen = false;
  store.windows.ledgerOpen = false;
  store.windows.mailOpen = false;
  syncWindowClasses();
}

let modalOrigin;
function openModal(html, onBind) {
  if (modalBackdrop.classList.contains('hidden')) {
    modalOrigin = document.activeElement;
    for (const screen of [screenMenu, screenOpening, screenMain]) screen.inert = true;
  }
  modalSheet.classList.remove('is-wide', 'is-gallery-sheet', 'is-changelog-sheet');
  modalSheet.innerHTML = html;
  modalBackdrop.classList.remove('hidden');
  syncMainMapPause();
  modalSheet.scrollTop = 0;
  modalSheet.focus({ preventScroll: true });
  onBind?.(modalSheet);
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
  syncMainMapPause();
  modalSheet.classList.remove('is-wide', 'is-gallery-sheet', 'is-changelog-sheet');
  modalSheet.innerHTML = '';
  for (const screen of [screenMenu, screenOpening, screenMain]) screen.inert = false;
  // 保存设置可能重建顶栏，按原入口的 ID 找回当前按钮。
  const origin = modalOrigin?.id ? document.getElementById(modalOrigin.id) : modalOrigin;
  origin?.focus({ preventScroll: true });
  modalOrigin = null;
}

// 子窗口可自行处理 Tab。通用窗口在首尾控件之间循环，加载中则留在面板上。
modalSheet.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || e.defaultPrevented) return;
  const controls = [...modalSheet.querySelectorAll('button:enabled, input:enabled, textarea:enabled, select:enabled, a[href], summary, [tabindex]')]
    .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length);
  if (!controls.length || e.target === modalSheet || e.target === (e.shiftKey ? controls[0] : controls.at(-1))) {
    e.preventDefault();
    (e.shiftKey ? controls.at(-1) : controls[0])?.focus();
  }
});

modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});
function dismissMoreOutside(e) {
  const menu = ribbonEl.querySelector('.hud-more[open]');
  if (menu && !menu.contains(e.target)) menu.open = false;
}
document.addEventListener('pointerdown', dismissMoreOutside, true);
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
  const menu = ribbonEl.querySelector('.hud-more[open]');
  if (menu) {
    menu.open = false;
    menu.querySelector('summary').focus();
    return;
  }
  if (!modalBackdrop.classList.contains('hidden')) {
    closeModal();
    return;
  }
  if (store.screen !== 'main') return;
  if (store.windows.ledgerOpen && ledgerView?.hasSubdrawerOpen?.()) {
    ledgerView.clearSubdrawer();
  } else if (store.windows.mailOpen && store.windows.focused === 'mail') {
    closeMailWindow();
  } else if (store.windows.ledgerOpen) {
    closeLedgerWindow();
  } else if (store.windows.mailOpen) {
    closeMailWindow();
  } else if (store.windows.chronicleOpen) {
    setChronicleOpen(false);
  }
});

window.addEventListener('resize', () => {
  openingCtrl?.syncMobileInsets();
  if (store.screen === 'main') {
    syncMapInsets();
    ledgerView?.syncSubdrawerPosition?.();
  }
});

function setScreen(name) {
  // Transfer only after a successful save. A failed or cancelled start keeps the opening interactive.
  if (name === 'main' && !mainMap.frame) mainMap.mount(openingMap);
  if (store.screen === 'opening' && name !== 'opening') {
    openingCtrl.destroy();
    openingMap.destroy();
    openingCtrl = openingMap = null;
  }
  if (name !== 'main') ledgerView?.pauseBattleStage();
  store.screen = name;
  screenMenu.classList.toggle('hidden', name !== 'menu');
  screenOpening.classList.toggle('hidden', name !== 'opening');
  screenMain.classList.toggle('hidden', name !== 'main');
  menuCtrl?.setVisible(name === 'menu');
  syncMainMapPause();
  if (name === 'main') {
    syncWindowClasses();
    requestAnimationFrame(() => {
      syncMapInsets();
      setTimeout(() => {
        if (store.screen !== 'main') return;
        syncMapInsets();
        if (store.save?.siteCode) mainMap?.focusSite(store.save.siteCode, { openCard: false, instant: true });
      }, 60);
    });
  }
}

// 本地启动时已取得目录。Pages 菜单只需存档摘要，进入开局、读档或查看图鉴时才请求引擎。
async function ensureGameData() {
  if (store.catalog) return;
  gameReady ??= loadGameData().then(data => {
    Object.assign(store, data);
    if (modArt) store.art.modArt = modArt;
    updateModeBadge();
  }, error => {
    gameReady = null;
    throw error;
  });
  await gameReady;
}

function updateModeBadge() {
  const badge = document.getElementById('opening-mode-badge');
  if (badge && store.health) {
    badge.dataset.mode = store.mode;
    const txt = badge.querySelector('.mode-text');
    if (store.mode === 'live') {
      const mCount = store.health?.models?.length || 0;
      const runtime = store.health.runtime === 'browser' ? '浏览器存档' : '已连本地后端';
      txt.textContent = `${runtime} · ${mCount ? `${mCount} 阶段模型就绪` : '仅战略模式'}`;
    } else {
      txt.textContent = '交接包样例预览（未检测到 18670 后端）';
    }
  }
  menuCtrl?.updateStatus({
    mode: store.mode,
    health: store.health,
    saves: store.savesList,
  });
}

/**
 * 在主菜单或局内修改 API Key / 重启 18670 后端后，无缝刷新连接状态与模型就绪度
 */
async function refreshBackendConnection() {
  if (!store.health) return;
  if (store.health?.runtime === 'browser') {
    store.health = await store.api.get('/health');
    store.savesList = await store.api.get('/saves');
    updateModeBadge();
    if (store.screen === 'main' && store.save) renderMainScreen();
    return;
  }
  try {
    const boot = await bootstrapDataSources();
    store.mode = boot.mode;
    store.api = boot.api;
    store.health = boot.health;
    store.savesList = boot.saves || [];
    if (!store.catalog && boot.catalog) store.catalog = boot.catalog;
    if (!store.art && boot.art) store.art = boot.art;
    if (!store.examples && boot.examples) store.examples = boot.examples;
    openingCtrl?.setMode(store.mode);
    updateModeBadge();
    if (store.screen === 'main' && store.save) {
      renderMainScreen();
    }
  } catch {
    // 忽略瞬时探测异常
  }
}

function openSettingsDialog() {
  return import('./settings.mjs?v=cc48c517').then(({ openApiSettingsModal }) => openApiSettingsModal({
    openModal,
    closeModal,
    toast,
    onSaved: async () => {
      await refreshBackendConnection();
    },
  }), reportLoadFailure);
}

function renderRightDock() {
  if (!store.save) return;
  if (ui.isMobile()) return syncTabs();
  const inBattle = Boolean(store.save.battle);
  const domainsCount = store.save.tables?.domains?.length || 0;
  const squads = sumTotalSquads(store.save);
  const built = store.save.tables?.facilities?.length || 0;
  const decReady =
    (store.options?.decisions || []).filter((d) => d.canExecute).length +
    (store.options?.oathCandidates || []).filter((c) => c.canOath).length;
  const activeQuests = (store.save.tables?.quests?.length || 0) + (store.save.tables?.contracts?.length || 0) + decReady;
  const w = store.windows;
  const activeTab = ledgerView?.activeTab || 'overview';

  const items = [
    { id: 'overview', label: '人物', icon: ICONS.navHero, badge: '' },
    { id: 'domains', label: '领地', icon: ICONS.navDomain, badge: domainsCount > 0 ? String(domainsCount) : '' },
    { id: 'army', label: inBattle ? '战阵' : '军籍', icon: ICONS.navArmy, badge: inBattle ? '战' : `${squads}`, battle: inBattle },
    { id: 'manor', label: store.options.residence.manor ? '庄园' : '行营', icon: ICONS.navCamp, badge: built > 0 ? String(built) : '' },
    { id: 'quests', label: '任务', icon: ICONS.navQuests, badge: activeQuests > 0 ? String(activeQuests) : '' },
  ];

  const unreadMail = store.mailbox?.unreadTotal || 0;
  const anyOpen = w.chronicleOpen || w.ledgerOpen || w.mailOpen;
  rightDockNavEl.innerHTML = `
    <button type="button" class="ck-dock-btn ${w.chronicleOpen ? 'is-active' : ''}" data-dock-action="chronicle" title="展开或收起编年长卷">
      ${ICONS.navChronicle}
      <span>长卷</span>
    </button>
    <button type="button" class="ck-dock-btn ${w.mailOpen ? 'is-active' : ''}" data-dock-action="mail" title="NEOFORCE 舰娘实时书信与角色简报">
      ${ICONS.navMail}
      <span>书信</span>
      ${unreadMail > 0 ? `<span class="ck-dock-badge is-unread num">${unreadMail > 99 ? '99+' : unreadMail}</span>` : ''}
    </button>
    <button type="button" class="ck-dock-btn" data-dock-action="draw" title="舰娘抽卡、格里芬支援与罗德岛寻访">
      ${ICONS.anchor}<span>抽卡</span>
    </button>
    <div class="ck-dock-sep"></div>
    ${items
      .map((it) => {
        const isAct = w.ledgerOpen && activeTab === it.id;
        return `
          <button type="button" class="ck-dock-btn ${isAct ? 'is-active' : ''} ${it.battle ? 'is-battle' : ''}" data-dock-tab="${it.id}" title="打开或收起${it.label}窗口">
            ${it.icon}
            <span>${it.label}</span>
            ${it.badge ? `<span class="ck-dock-badge num">${escapeHtml(it.badge)}</span>` : ''}
          </button>`;
      })
      .join('')}
    <div class="ck-dock-sep"></div>
    <button type="button" class="ck-dock-btn ${!anyOpen ? 'is-active' : ''}" data-dock-action="clear" title="收起全部浮窗，专览全屏大地图">
      ${ICONS.navMap}
      <span>全图</span>
    </button>
  `;

  rightDockNavEl.onclick = (e) => {
    const tabBtn = e.target.closest('[data-dock-tab]');
    if (tabBtn) {
      openLedgerWindow(tabBtn.dataset.dockTab, { toggle: true });
      return;
    }
    const actBtn = e.target.closest('[data-dock-action]');
    if (!actBtn) return;
    const act = actBtn.dataset.dockAction;
    if (act === 'draw') return openDrawModal('ship');
    if (act === 'mail') return openMailWindow({ toggle: true });
    if (act === 'chronicle') {
      setChronicleOpen(!store.windows.chronicleOpen);
    } else if (act === 'clear') {
      if (store.windows.chronicleOpen || store.windows.ledgerOpen || store.windows.mailOpen) {
        closeAllFloatingWindows();
        if (store.save?.siteCode) mainMap?.focusSite(store.save.siteCode, { openCard: false });
      } else {
        setChronicleOpen(true);
      }
    }
  };
}

function renderRibbon() {
  if (!store.save) return;
  const hero = getProtagonistInfo(store.save, store.catalog);
  const portraitUri = resolveHeroPortraitUri(store.save, store.catalog, store.art, { mode: 'avatar', w: 112 });
  const globalRow = store.save.tables?.global?.[0] || {};
  const dateStr = formatGameDate(globalRow.当前时间);
  const clockStr = formatClock(globalRow.当前时间);
  const finance = store.options.finance;
  const squads = sumTotalSquads(store.save);
  const inBattle = Boolean(store.save.battle);
  const unread = store.mailbox?.unreadTotal || 0;
  const wars = store.options.strategy?.fronts?.activeWars?.length || 0;
  const campaign = store.save.campaign;
  const status = campaign?.phase === 'siege' ? ` · 围城 ${campaign.progress}%` : campaign?.phase === 'march' ? ' · 在途' : campaign ? ' · 待命' : '';
  const activeDefSieges = store.options?.defensiveSieges || [];
  const activeActivity = store.options?.activity?.active || null;
  const nfState = store.options?.neoforce || null;
  const showNfChip = Boolean(nfState && (nfState.crystals > 0 || nfState.activeBuffs?.length > 0 || nfState.policy?.id === 'marcus_unrest'));
  const locked = store.busy || inBattle ? 'disabled' : '';
  const isMobileMode = ui.isMobile();
  const dateBlockHtml = `
    <div class="strip-item hud-date">
      <span class="strip-label">历日</span>
      <span class="strip-value is-gold num">${escapeHtml(dateStr)}</span>
      ${clockStr ? `<span class="strip-badge num">${escapeHtml(clockStr)}</span>` : ''}
    </div>
  `;
  const mailBadgeHtml = unread
    ? `<button type="button" class="strip-badge is-action-btn is-mail-unread" id="btn-ribbon-mail" aria-label="${unread} 封未读书信">信 ${unread > 99 ? '99+' : unread}</button>`
    : '';
  const topToolsHtml = `
    <div class="hmi-top-tools">
      ${store.mode === 'live' && store.activeSaveId ? `
        <button type="button" class="strat-btn is-primary" id="btn-strategy" ${locked}>军事${status}</button>
        <button type="button" class="strat-btn" id="btn-diplomacy" ${locked}>外交${wars ? ` · ${wars}战` : ''}</button>
        ${!campaign ? `<button type="button" class="strat-btn" id="btn-advance-day" ${locked}>推进</button>` : ''}` : ''}
      <details class="hud-more">
        <summary class="action-pill-btn" id="btn-more-menu">更多</summary>
        <div class="hud-menu">
      ${
        store.mode === 'preview' || !store.activeSaveId
          ? `<select id="sample-switcher" class="field-input" style="width:auto;min-height:29px;padding:3px 8px;font-size:12px" aria-label="切换交接包样例">
              <option value="lord" ${store.sampleKey === 'lord' ? 'selected' : ''}>样例 · 瓜州张长春</option>
              <option value="admiral" ${store.sampleKey === 'admiral' ? 'selected' : ''}>样例 · 女提督沈砚</option>
              <option value="adventurer" ${store.sampleKey === 'adventurer' ? 'selected' : ''}>样例 · 长安行商陆衡</option>
              <option value="battle" ${store.sampleKey === 'battle' ? 'selected' : ''}>样例 · 瓜州校场演武</option>
            </select>`
          : `<button type="button" class="action-pill-btn" id="btn-open-saves">存档/分支</button>`
      }
      <button type="button" class="action-pill-btn" id="btn-art">图鉴</button>
      <button type="button" class="action-pill-btn" id="btn-worldbook">世界书</button>
      <button type="button" class="action-pill-btn" id="btn-prompt-presets">预设</button>
      <button type="button" class="action-pill-btn" id="btn-settings-main" title="配置 AI 模型与 API Key">API设置</button>
      <button type="button" class="action-pill-btn" id="btn-theme-main" aria-label="切换主题"></button>
      <button type="button" class="action-pill-btn" id="btn-ui-main" title="${ui.describe().title}">${ui.describe().shortLabel}</button>
      <button type="button" class="action-pill-btn" id="btn-clear-windows">全图</button>
      <button type="button" class="action-pill-btn" id="btn-back-opening">开局</button>
      <button type="button" class="action-pill-btn" id="btn-back-menu-main">主菜单</button>
        </div>
      </details>
    </div>
  `;
  ribbonEl.innerHTML = `
    <div class="situationStrip">
      <div class="strip-main">
        <button type="button" class="strip-hero-chip" id="btn-ribbon-hero" title="${escapeHtml(hero.name)} · ${escapeHtml(hero.identity)}">
          ${renderPortraitImage(hero.name, portraitUri, { className: 'ruler-avatar', fallbackClass: 'ruler-seal-monogram', mode: 'avatar', w: 112 })}
          <div class="hud-name">
            <strong>${escapeHtml(hero.name)}</strong>
            <span>${escapeHtml(hero.identity)}</span>
          </div>
        </button>

        ${isMobileMode ? dateBlockHtml : ''}

        <button type="button" class="strip-item strip-item-btn" id="btn-ribbon-loc" title="定位到${escapeHtml(hero.location)}">
          <span class="strip-label">身处</span>
          <span class="strip-value">${escapeHtml(hero.location || '待定')}</span>
        </button>

        <button type="button" class="strip-item strip-item-btn" data-ribbon-open="domains" title="${finance ? monthlySummary(finance) : '请重启后端启用月度财政'}${store.options?.domainLimit?.overLimit ? ` · 直辖超限 ${store.options.domainLimit.current}/${store.options.domainLimit.limit}（直辖税 -${store.options.domainLimit.penaltyPct}%）` : ''} · 查看领地与封臣明细">
          <span class="strip-label">${hero.gold < 0 ? '欠款' : '库银'}</span>
          <span class="strip-value is-gold num">${hero.gold} 金</span>
          ${finance ? `<span class="strip-badge ${finance.net < 0 ? 'is-deficit' : 'is-income'} num">${signedGold(finance.net)}/月</span>` : ''}
          ${store.options?.domainLimit?.overLimit ? `<span class="strip-badge is-deficit num">超限 ${store.options.domainLimit.current}/${store.options.domainLimit.limit}</span>` : ''}
        </button>

        <button type="button" class="strip-item strip-item-btn" id="btn-ribbon-army" title="点击打开军籍与战阵浮窗">
          <span class="strip-label">军籍</span>
          <span class="strip-value num">${squads} 队</span>
          ${activeDefSieges.length ? `<span class="strip-badge is-deficit">${ICONS.fortify}<span>守城 ${activeDefSieges.length}</span></span>` : ''}
        </button>
        ${
          activeActivity
            ? `<button type="button" class="strip-item strip-item-btn" data-ribbon-open="overview" title="${escapeHtml(activeActivity.title || activeActivity.academyName || '进行中的活动')}">
                <span class="strip-label">活动</span>
                <span class="strip-value ico-inline">${activeActivity.kind === 'feast' ? ICONS.feast : ICONS.study}<span>${activeActivity.kind === 'feast' ? (activeActivity.phase === 'waiting' ? '宴会候客' : '宴会中') : '研学中'}</span></span>
              </button>`
            : ''
        }
        ${
          showNfChip
            ? `<button type="button" class="strip-item strip-item-btn" data-ribbon-open="quests" title="NEOFORCE 联络处 · ${escapeHtml(nfState.stance?.label || '')} · ${escapeHtml(nfState.policy?.label || '')}">
                <span class="strip-label">结晶</span>
                <span class="strip-value is-gold num ico-inline">${ICONS.nfCrystal}<span>${nfState.crystals}</span></span>
                ${nfState.policy?.id === 'marcus_unrest' ? '<span class="strip-badge is-deficit">内乱</span>' : nfState.activeBuffs?.length ? `<span class="strip-badge is-port num">+${nfState.activeBuffs.length}</span>` : ''}
              </button>`
            : ''
        }
      </div>

      ${isMobileMode ? mailBadgeHtml : ''}
    </div>
    ${isMobileMode ? topToolsHtml : `<div class="hud-right-capsule">${dateBlockHtml}${mailBadgeHtml}${topToolsHtml}</div>`}
  `;

  updateThemeButtons();

  const heroChipBtn = ribbonEl.querySelector('#btn-ribbon-hero');
  if (heroChipBtn) heroChipBtn.onclick = () => openLedgerWindow('overview', { toggle: true });
  const locBtn = ribbonEl.querySelector('#btn-ribbon-loc');
  if (locBtn) locBtn.onclick = () => {
    if (ui.isMobile()) closeAllFloatingWindows();
    if (store.save?.siteCode) mainMap?.focusSite(store.save.siteCode, { openCard: false });
  };
  const armyChipBtn = ribbonEl.querySelector('#btn-ribbon-army');
  if (armyChipBtn) armyChipBtn.onclick = () => openLedgerWindow('army', { toggle: true });
  ribbonEl.querySelectorAll('[data-ribbon-open]').forEach((btn) => {
    btn.onclick = () => openLedgerWindow(btn.dataset.ribbonOpen, { toggle: true });
  });
  const mailRibbonBtn = ribbonEl.querySelector('#btn-ribbon-mail');
  if (mailRibbonBtn) mailRibbonBtn.onclick = () => openMailWindow({ toggle: true });
  const more = ribbonEl.querySelector('.hud-more');
  more.addEventListener('click', e => {
    if (!e.target.closest('button')) return;
    more.open = false;
    more.querySelector('summary').focus({ preventScroll: true });
  }, true);
  more.onfocusout = e => { if (e.relatedTarget && !more.contains(e.relatedTarget)) more.open = false; };
  const diplomacyBtn = ribbonEl.querySelector('#btn-diplomacy');
  if (diplomacyBtn) diplomacyBtn.onclick = () => showDiplomacy(expeditionUI);
  const clearWinBtn = ribbonEl.querySelector('#btn-clear-windows');
  if (clearWinBtn) clearWinBtn.onclick = () => {
    closeAllFloatingWindows();
    if (store.save?.siteCode) mainMap?.focusSite(store.save.siteCode, { openCard: false });
  };
  const strategyBtn = ribbonEl.querySelector('#btn-strategy');
  if (strategyBtn) strategyBtn.onclick = () => showStrategy(expeditionUI);
  const advBtn = ribbonEl.querySelector('#btn-advance-day');
  if (advBtn) advBtn.onclick = () => openAdvanceModal();
  const savesBtn = ribbonEl.querySelector('#btn-open-saves');
  if (savesBtn) savesBtn.onclick = () => openSavesModal();
  ribbonEl.querySelector('#btn-art').onclick = showGallery;
  ribbonEl.querySelector('#btn-worldbook').onclick = () => openWorldbook(store.activeDraft);
  ribbonEl.querySelector('#btn-prompt-presets').onclick = () => import('./presets.mjs?v=cc48c517').then(m => m.openPresets('write', false, chronicleView.displayContext), reportLoadFailure);
  const settingsBtn = ribbonEl.querySelector('#btn-settings-main');
  if (settingsBtn) settingsBtn.onclick = () => openSettingsDialog();
  const themeBtn = ribbonEl.querySelector('#btn-theme-main');
  if (themeBtn) themeBtn.onclick = () => cycleTheme();
  const backBtn = ribbonEl.querySelector('#btn-back-opening');
  if (backBtn) backBtn.onclick = () => openOpening().catch(reportLoadFailure);
  const menuBtn = ribbonEl.querySelector('#btn-back-menu-main');
  if (menuBtn) menuBtn.onclick = () => setScreen('menu');
  ribbonEl.querySelector('#btn-ui-main').onclick = () => ui.cyclePref();
  const sampleSel = ribbonEl.querySelector('#sample-switcher');
  if (sampleSel) {
    sampleSel.onchange = () => {
      moreDialog.close();
      return loadPreviewSample(sampleSel.value).catch(reportLoadFailure);
    };
  }
  // 直接移入已绑定的控件，沿用同一套禁用条件、存档与战略动作。
  if (ui.isMobile()) {
    const commands = ribbonEl.querySelectorAll('.hmi-top-tools > button');
    const menu = more.querySelector('.hud-menu');
    moreSheet.querySelector('.mobile-commands').replaceChildren(...commands);
    moreSheet.querySelector('.mobile-tools').replaceChildren(...menu.children);
    syncTabs();
  }
}

function renderMailWindow() {
  if (!mailView || !store.save) return;
  const effectiveMode = store.activeSaveId ? store.mode : 'preview';
  const modelsConfigured = store.health.models.includes('mail');
  mailView.render({
    mode: effectiveMode,
    mailbox: store.mailbox,
    modelsConfigured,
    busy: store.busy,
    mailBusy: store.mailBusy,
    backendUnavailable: store.mailBackendUnavailable,
    isOpen: store.windows.mailOpen,
  });
}

function renderMainScreen() {
  if (!store.save) return;
  if (store.save.battle && !store.windows.ledgerOpen && (!ui.isMobile() || !mainMap.save?.battle || mainMap.save.id !== store.save.id)) {
    store.windows.ledgerOpen = true;
    store.windows.focused = 'ledger';
  }
  renderRibbon();
  // 读档或切换样例会替换快照；仅忙碌状态改变时只更新地点操作按钮。
  if (mainMap.save !== store.save || mainMap.options !== store.options) {
    mainMap.setSave(store.save, store.options);
  } else {
    mainMap.refreshActions();
  }

  const modelsConfigured = store.health.models.includes('write');
  const effectiveMode = store.activeSaveId ? store.mode : 'preview';
  chronicleView.render({
    mode: effectiveMode,
    save: store.save,
    history: store.history,
    submittedReceiptRevs: store.submittedReceiptRevs,
    activeDraft: store.activeDraft,
    streamState: store.streamState?.saveId === store.activeSaveId ? store.streamState : null,
    modelsConfigured,
    busy: store.busy,
    isWide: store.windows.chronicleWide,
    isCompact: !ui.isMobile() && store.windows.chronicleCompact && !store.windows.chronicleWide,
  });
  if (store.windows.ledgerOpen) ledgerView.render({
    mode: effectiveMode,
    save: store.save,
    options: store.options,
    busy: store.busy,
    battlePlayback: store.battlePlayback,
    canResetPreviewBattle: Boolean(!store.activeSaveId && store.previewBaseBattle),
    saveKey: store.activeSaveId || ('sample:' + store.sampleKey),
  });
  if (store.windows.mailOpen) renderMailWindow();
  syncWindowClasses();
}

/**
 * 重新从后端加载当前存档、options、历史与未提交草稿（保持单一权威 revision）
 */
async function refreshLiveSave(saveId, { focusMap = false } = {}) {
  await ensureMainViews();
  const S = `/saves/${saveId}`;
  let mailUnavailable = false;
  const [save, options, drafts, mailbox] = await Promise.all([
    store.api.get(S),
    store.api.get(`${S}/options`),
    store.api.get(`${S}/drafts`),
    store.api.get(`${S}/mail`).catch((err) => {
      if (store.health.runtime === 'browser') throw err;
      if (err?.status === 404) {
        mailUnavailable = true;
        return null;
      }
      return null;
    }),
  ]);
  const previous = store.activeSaveId === save.id ? store.history : [];
  const open = drafts.find(d => d.committed === null && d.base === save.revision);
  const [history, activeDraft] = await Promise.all([
    loadHistory(store.api, save, previous),
    open ? store.api.get(`${S}/drafts/${open.id}`) : null,
  ]);
  const lastTurn = history.findLast(e => e.type === 'turn')?.revision ?? -1;
  const submitted = new Set();
  for (const meta of drafts) {
    if (meta.committed !== null || meta.base <= lastTurn || meta.base > save.revision) continue;
    let draft = meta === open ? activeDraft : meta;
    // 已运行的旧后端列表没有正文标志，仅对可能含回执的草稿补查详情。
    if (draft === meta && meta.hasBody === undefined && meta.input.includes(chronicle.RECEIPT_BLOCK_HEADER)) {
      draft = await store.api.get(`${S}/drafts/${meta.id}`);
    }
    chronicle.markDraftReceipts(submitted, history, draft, save.opening);
  }
  const prevSaveId = store.activeSaveId;
  if (prevSaveId !== save.id) store.streamState?.controller?.abort();
  store.activeSaveId = save.id;
  if (prevSaveId !== save.id) {
    mailView.reset();
    store.battlePlayback = null;
    store.previewBaseBattle = null;
    ledgerView?.resetBattleStage?.();
  }
  store.save = save;
  // 本地新建和分支也要更新主菜单的继续入口，无需重新启动整套数据源。
  if (store.health.runtime === 'browser' || !store.savesList.some(meta => meta.id === save.id)) {
    try {
      store.savesList = await store.api.get('/saves');
    } catch (error) {
      // 存档本身已读取成功。列表失败不能让玩家以为建档失败而重复创建。
      toast(`已读取存档，但主菜单存档列表刷新失败：${error.message}`, { error: true });
    }
    updateModeBadge();
  }
  store.options = options;
  store.history = history;
  store.mailBackendUnavailable = mailUnavailable;
  store.mailbox = mailbox;

  store.submittedReceiptRevs = submitted;
  store.activeDraft = activeDraft;

  renderMainScreen();
  if (focusMap && save.siteCode) {
    mainMap.focusSite(save.siteCode, { openCard: false });
  }
}

/**
 * 免后端交接包样例预览（绝不拿样例 UUID 请求真实后端）
 */
async function loadPreviewSample(key = 'lord') {
  const sampleSave = store.examples?.saves?.[key];
  if (!sampleSave) return;
  await ensureMainViews();
  mailView.reset();
  store.streamState?.controller?.abort();
  store.sampleKey = key;
  store.activeSaveId = null;
  store.battlePlayback = null;
  store.previewBaseBattle = sampleSave.battle ? structuredClone(sampleSave.battle) : null;
  ledgerView?.resetBattleStage?.();
  store.save = structuredClone(sampleSave);
  store.options = store.examples.options[key];
  store.history = [
    {
      revision: 0,
      type: 'create',
      message: sampleSave.opening,
    },
  ];
  store.activeDraft = null;
  store.submittedReceiptRevs = new Set();
  store.mailBackendUnavailable = false;
  store.mailbox = mail.buildPreviewMailbox(sampleSave, store.catalog);
  setScreen('main');
  renderMainScreen();
  mainMap.focusSite(sampleSave.siteCode, { openCard: false, instant: true });
}

/**
 * 统一战略动作执行（遵循幂等 key 与 409 重读不自动重放原则）
 */
async function sendMailMessage(contactId, body) {
  if (store.mode !== 'live' || !store.activeSaveId || store.mailBusy) return false;
  const saveId = store.activeSaveId;
  store.mailBusy = true;
  renderMailWindow();
  try {
    const res = await store.api.post(`/saves/${saveId}/mail/send`, { contactId, body });
    if (store.activeSaveId === saveId && res?.mailbox) {
      store.mailbox = res.mailbox;
      store.mailBackendUnavailable = false;
    }
    return store.activeSaveId === saveId;
  } catch (err) {
    if (err?.status === 404) {
      store.mailBackendUnavailable = true;
      toast('当前后端未启用书信接口，请重启独立后端后重试。', { error: true });
    } else if (err?.status === 503) {
      toast(err.message || '尚未配置 AI 模型，请先前往 API 设置配置模型后再发实时书信。', { error: true });
    } else {
      toast(err.message || '发送书信失败', { error: true });
    }
    return false;
  } finally {
    store.mailBusy = false;
    renderMailWindow();
    renderRightDock();
    renderRibbon();
  }
}

async function pullProactiveMail({ reason = 'auto', contactId = undefined, force = false, silent = false } = {}) {
  if (store.mode !== 'live' || !store.activeSaveId || store.mailBackendUnavailable) return null;
  if (force && store.mailBusy) return null;
  const saveId = store.activeSaveId;
  if (force) {
    store.mailBusy = true;
    renderMailWindow();
  }
  try {
    const payload = { reason, force };
    if (contactId) payload.contactId = contactId;
    const res = await store.api.post(`/saves/${saveId}/mail/pull`, payload);
    if (store.activeSaveId !== saveId) return null;
    if (res?.mailbox) store.mailbox = res.mailbox;
    if (res?.created && res?.letter) {
      toast(`收到 ${res.letter.contactName} 通过 NEOFORCE 寄来的来信：「${res.letter.subject}」`);
    } else if (force && !silent) {
      toast('暂未收到新的远方来笺。');
    }
    renderMailWindow();
    renderRightDock();
    renderRibbon();
    return res;
  } catch (err) {
    if (err?.status === 404) {
      store.mailBackendUnavailable = true;
      if (!silent) toast('当前后端未启用书信接口，请重启独立后端。', { error: true });
    } else if (!silent) {
      toast(err.message || '接收远方来信失败', { error: true });
    }
    return null;
  } finally {
    if (force) {
      store.mailBusy = false;
      renderMailWindow();
    }
  }
}

function applyLocalMarkRead(contactId) {
  const mb = store.mailbox;
  if (!mb) return false;
  let changed = false;
  for (const m of mb.messages || []) {
    if (m.contactId === contactId && m.direction === 'in' && !m.read) {
      m.read = true;
      changed = true;
    }
  }
  if (!changed) return false;
  let total = 0;
  for (const c of mb.contacts || []) {
    if (c.id === contactId) c.unreadCount = 0;
    total += c.unreadCount || 0;
  }
  mb.unreadTotal = total;
  return true;
}

async function markMailRead(contactId) {
  if (!contactId || !store.mailbox) return;
  if (!applyLocalMarkRead(contactId)) return;
  renderRightDock();
  renderRibbon();
  renderMailWindow();
  if (store.mode !== 'live' || !store.activeSaveId || store.mailBackendUnavailable) return;
  const saveId = store.activeSaveId;
  const key = `${saveId}:${contactId}`;
  if (pendingMailReadIds.has(key)) return;
  pendingMailReadIds.add(key);
  try {
    const res = await store.api.post(`/saves/${store.activeSaveId}/mail/read`, { contactId });
    if (store.activeSaveId === saveId && typeof res?.unreadTotal === 'number' && res.unreadTotal !== store.mailbox.unreadTotal) {
      store.mailbox.unreadTotal = res.unreadTotal;
      renderRightDock();
      renderRibbon();
    }
  } catch {
    // 忽略标已读偶发网络抖动
  } finally {
    pendingMailReadIds.delete(key);
  }
}

async function executeAction(type, fields = {}) {
  if (store.mode !== 'live' || !store.activeSaveId || !store.save || store.busy) return;
  const beforeBattle = type === 'round' && store.save.battle ? structuredClone(store.save.battle) : null;
  if (type === 'battle' || (type === 'strategy' && ['assault','field','march','expedition'].includes(fields.order))) {
    store.battlePlayback = null;
    ledgerView?.resetBattleStage?.();
  }
  store.busy = true;
  renderMainScreen();
  const order = store.api.order(store.save, type, fields);
  try {
    const res = await store.api.post(`/saves/${store.save.id}/actions`, order);
    const msg = res?.result?.message || '敕令已执行';
    toast(msg);
    await refreshLiveSave(store.save.id, { focusMap: type === 'travel' || Boolean(res.result.site) });
    if ((type === 'strategy' || type === 'defense' || type === 'battle') && store.save.battle) openLedgerWindow('army');
    if (type === 'round' && beforeBattle) {
      const r = res?.result || {};
      const status = r.status || (store.save?.battle ? 'fighting' : (fields.stance === 'retreat' ? 'retreat' : 'win'));
      const afterBattle = store.save?.battle
        ? structuredClone(store.save.battle)
        : r.finalBattle
          ? structuredClone(r.finalBattle)
          : inferFallbackAfterBattle(beforeBattle, {
              stance: fields.stance,
              status,
              round: r.round,
              damage: r.damage,
              taken: r.taken,
            });
      const ev = buildBattleRoundEvent(beforeBattle, r, afterBattle, fields.stance);
      store.battlePlayback = {
        event: ev,
        battle: structuredClone(afterBattle),
        finished: status !== 'fighting',
        message: ev.message,
      };
      store.windows.ledgerOpen = true;
      store.windows.focused = 'ledger';
      ledgerView?.setTab('army');
    }
    const queuedEvents = [
      ...(Array.isArray(res?.result?.storyEvents) ? res.result.storyEvents : []),
      ...(res?.result?.conquestEvent ? [res.result.conquestEvent] : []),
    ];
    if (type === 'draw') {
      const { showArrival } = await import('./recruitment.mjs?v=cc48c517');
      showArrival(res.result, store, openModal, closeModal);
    } else if (queuedEvents.length) {
      const { showStoryEventQueue } = await import('./story-events.mjs?v=cc48c517');
      showStoryEventQueue(queuedEvents, { art: store.art, openModal, closeModal });
    }
    chronicleView.scrollToBottom();
    if (['draw', 'reform', 'travel', 'advance', 'strategy'].includes(type) && !store.save.battle) {
      pullProactiveMail({ reason: type === 'strategy' ? 'advance' : type, silent: true });
    }
    return res.result;
  } catch (err) {
    if (err.status === 409) {
      toast('存档版本已变化，已为你重新同步最新世界状态。', { error: true });
      await refreshLiveSave(store.save.id);
    } else {
      toast(err.message || '执行行动失败', { error: true });
    }
  } finally {
    store.busy = false;
    renderMainScreen();
  }
}

function useNarrativeDraft(draft) {
  store.activeDraft = draft;
  chronicle.markDraftReceipts(store.submittedReceiptRevs, store.history, draft, store.save.opening);
}

function beginTurnProgress(steps, active = false) {
  store.busy = true;
  store.streamState = {
    saveId: store.save.id, active, steps, stage: steps[0], startedAt: performance.now(), text: '',
  };
  renderMainScreen();
  return store.streamState;
}

function finishTurnProgress() {
  store.streamState = null;
  store.busy = false;
  renderMainScreen();
}

function allProposalIndices(draft) {
  return Array.from({ length: draft?.facts?.proposals?.length || 0 }, (_, idx) => idx);
}

function formatAutoFillMessage(draft, baseLabel) {
  const count = draft?.facts?.proposals?.length || 0;
  if (draft?.kind === 'world') {
    return count > 0
      ? `场外推演已完成并自动填表（更新 ${count} 处据点归属）。`
      : '场外推演已完成并自动填表（本轮无据点易主）。';
  }
  const label = baseLabel || '正文已生成并自动填表';
  return count > 0 ? `${label}（写入 ${count} 项变动）。` : `${label}。`;
}

async function commitDraftAutomatically(saveId, draft, progress, { baseLabel } = {}) {
  if (store.activeSaveId !== saveId) return null;
  if (progress) {
    progress.stage = 'accept';
    if (draft.kind === 'turn' && draft.body) progress.text = draft.body;
    chronicleView.showTurnProgress(progress);
  }
  const D = `/saves/${saveId}/drafts/${draft.id}`;
  const committed = await store.api.post(`${D}/accept`, {
    version: draft.version,
    approve: allProposalIndices(draft),
  });
  if (store.activeSaveId !== saveId) return null;
  store.activeDraft = null;
  if (progress) {
    progress.active = false;
    progress.text = '';
  }
  toast(formatAutoFillMessage(draft, baseLabel));
  await refreshLiveSave(saveId);
  if (store.activeSaveId !== saveId) return null;
  chronicleView.scrollToBottom();
  pullProactiveMail({ reason: 'turn', silent: true });
  return committed;
}

/**
 * 叙事回合完整生命周期：create draft -> lore -> plan -> stream write -> extract(填表) -> auto accept(保存)
 */
async function startNarrativeTurn({ input, receiptRevisions, plan = true, lore = true, draft = null, isOpening = false }) {
  if (store.mode !== 'live' || !store.activeSaveId || !store.save || store.busy) return;
  const steps = chronicle.narrativeSteps({ lore, plan, draft });
  const stream = beginTurnProgress(steps, true);
  const { saveId } = stream;
  chronicleView.scrollToBottom();
  try {
    const { selectedPresets } = await import('./presets.mjs?v=cc48c517');
    const presets = selectedPresets();
    if ((presets.write || (plan && presets.plan)) && !(await store.api.get('/health')).promptPresets)
      throw Error('当前后端尚未加载预设功能，请先重启独立后端。');
    if (store.activeSaveId !== saveId) return;
    draft ??= await store.api.post(`/saves/${saveId}/drafts`, {
      base: store.save.revision, kind: 'turn', input, receiptRevisions,
    });
    if (store.activeSaveId !== saveId) return;
    store.activeDraft = draft;
    if (!isOpening) chronicleView.clearInput();

    for (const stage of steps) {
      if (stage !== 'lore' && stage !== 'plan') continue;
      stream.stage = stage;
      chronicleView.showTurnProgress(stream);
      draft = await store.api.post(`/saves/${saveId}/drafts/${draft.id}/stage`, {
        version: draft.version,
        stage, ...(stage === 'plan' ? { preset: presets.plan } : {}),
      });
      if (store.activeSaveId !== saveId) return;
      store.activeDraft = draft;
    }

    const ac = new AbortController();
    stream.stage = 'write';
    stream.controller = ac;
    renderMainScreen();
    chronicleView.scrollToBottom();

    let rawStream = '';
    let paint = 0;
    const paintPreview = () => {
      paint = 0;
      if (store.activeSaveId !== saveId || ac.signal.aborted) return;
      if (presets.write?.contentOnly) {
        const start = rawStream.lastIndexOf('<content>');
        if (start < 0) return;
        stream.text = rawStream.slice(start + 9).split('</content>')[0];
      } else stream.text = rawStream;
      chronicleView.updateStreamPreview(stream.text);
    };
    try {
      draft = await store.api.stream(
        saveId, draft, 'write', (chunk) => {
          rawStream += chunk;
          if (!paint) paint = requestAnimationFrame(paintPreview);
        }, ac.signal, presets.write
      );
    } finally {
      if (paint) cancelAnimationFrame(paint);
    }
    if (store.activeSaveId !== saveId) return;
    useNarrativeDraft(draft);
    stream.controller = null;
    stream.stage = 'extract';
    stream.text = draft.body;
    // 同帧收尾和非流式返回都以服务端确认的完整草稿为准。
    chronicleView.updateStreamPreview(draft.body, true);
    chronicleView.showTurnProgress(stream);

    draft = await store.api.post(`/saves/${saveId}/drafts/${draft.id}/run`, {
      version: draft.version,
      plan: false,
    });
    if (store.activeSaveId !== saveId) return;
    store.activeDraft = draft;
    await commitDraftAutomatically(saveId, draft, stream, {
      baseLabel: isOpening ? '开场正文已生成并自动填表' : '正文已生成并自动填表',
    });
  } catch (err) {
    if (store.activeSaveId !== saveId) return;
    if (stream.controller?.signal.aborted || err.name === 'AbortError') {
      toast('已中止流式生成，未提交残缺片段。');
    } else if (err.status === 409) {
      toast('世界版本已变化，草稿未覆盖当前存档；正在刷新状态。', { error: true });
      await refreshLiveSave(saveId);
      return;
    } else if (stream.stage === 'extract' || stream.stage === 'accept') {
      toast(
        err.message
          ? `正文已保留，自动填表未完成：${err.message}`
          : '正文已保留，自动填表未完成，请在上方点击重新填表。',
        { error: true }
      );
    } else {
      toast(err.message || '叙事生成中断，请重读草稿后继续', { error: true });
    }
    if (store.activeDraft) {
      stream.stage = 'recover';
      stream.steps = ['recover'];
      stream.text = '';
      renderMainScreen();
      try {
        const latest = await store.api.get(`/saves/${saveId}/drafts/${store.activeDraft.id}`);
        if (store.activeSaveId === saveId) useNarrativeDraft(latest);
      } catch (readError) {
        if (store.activeSaveId === saveId) toast('重读草稿失败：' + readError.message, { error: true });
      }
    }
  } finally {
    finishTurnProgress();
    if (store.activeSaveId === saveId) chronicleView.scrollToBottom();
  }
}

async function runWorldTurnModal() {
  openModal(
    `
    <h3 style="margin:0 0 8px;color:var(--text-main);letter-spacing:0.06em">发起场外政局推演</h3>
    <p class="fangsong" style="margin:0 0 10px;font-size:13px;color:var(--text-sub)">
      由你主动发起四方政局动向推演，仅对非直辖地判断易主，推演完成后会自动填表并更新舆图。
    </p>
    <textarea id="world-prompt-input" class="field-input" rows="3" placeholder="例如：推演近期巴里、安条克与河西周边的军政动向…"></textarea>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
      <button type="button" class="action-pill-btn" data-close-modal>取消</button>
      <button type="button" class="strat-btn is-seal" id="btn-confirm-world">开始推演</button>
    </div>
  `,
    (sheet) => {
      sheet.querySelector('[data-close-modal]').onclick = closeModal;
      sheet.querySelector('#btn-confirm-world').onclick = async () => {
        const input = sheet.querySelector('#world-prompt-input').value.trim();
        if (!input) return toast('请填写推演关注方向', { error: true });
        closeModal();
        const progress = beginTurnProgress(['world', 'accept']);
        const { saveId } = progress;
        try {
          const d = await store.api.post(`/saves/${saveId}/drafts`, {
            base: store.save.revision,
            input,
            kind: 'world',
          });
          if (store.activeSaveId !== saveId) return;
          store.activeDraft = d;
          const done = await store.api.post(`/saves/${saveId}/drafts/${d.id}/run`, { version: d.version });
          if (store.activeSaveId !== saveId) return;
          store.activeDraft = done;
          await commitDraftAutomatically(saveId, done, progress);
        } catch (err) {
          if (store.activeSaveId !== saveId) return;
          if (err.status === 409) {
            toast('世界版本已变化，推演结果未覆盖当前存档；正在刷新状态。', { error: true });
            await refreshLiveSave(saveId);
          } else {
            toast(err.message || '场外推演或自动填表失败', { error: true });
          }
        } finally {
          finishTurnProgress();
          if (store.activeSaveId === saveId) chronicleView.scrollToBottom();
        }
      };
    }
  );
}

function openDrawModal(pool) {
  return import('./recruitment.mjs?v=cc48c517').then(({ openRecruitment }) =>
    openRecruitment({ pool, store, openModal, closeModal, executeAction }), reportLoadFailure);
}

function openAdvanceModal() {
  if (!store.options.finance) return toast('请先重启独立后端以启用月度财政',{error:true});
  openModal(
    `
    <h3 style="margin:0 0 8px;color:var(--text-main)">推进游戏时日</h3>
    <div class="field-group" style="margin-bottom:10px">
      <label for="adv-days">推进天数（1–31 日）</label>
      <input id="adv-days" type="number" min="1" max="31" value="1" class="field-input num">
    </div>
    <p class="card-muted-text">每月 1 日自动结算，先恢复港区控制，再收税和发饷。<br>当前估算：${monthlySummary(store.options.finance)}</p>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button type="button" class="action-pill-btn" data-close-modal>取消</button>
      <button type="button" class="strat-btn is-seal" id="btn-confirm-adv">确认推进</button>
    </div>
  `,
    (sheet) => {
      sheet.querySelector('[data-close-modal]').onclick = closeModal;
      sheet.querySelector('#btn-confirm-adv').onclick = () => {
        const days = Number(sheet.querySelector('#adv-days').value);
        if (!Number.isInteger(days) || days < 1 || days > 31) {
          return toast('每次推进须为 1–31 整数日', { error: true });
        }
        closeModal();
        executeAction('advance', { days });
      };
    }
  );
}

const expeditionUI = {store, openModal, closeModal, executeAction, openLedgerWindow, toast,
  focusSite(code) {
    closeAllFloatingWindows();
    mainMap.focusSite(code,{openCard:true});
  }
};

function openBattleModal(kind) {
  const isPractice = kind === 'practice';
  const terrains = store.catalog.terrains || ['平原', '河谷', '戈壁'];
  openModal(
    `
    <h3 style="margin:0 0 8px;color:var(--text-main)">${isPractice ? '发起校场演武（不损实兵）' : '发起临阵交锋（须有参战兵团）'}</h3>
    <div class="form-row" style="margin-bottom:10px">
      <div class="field-group">
        <label for="bt-enemy">对手名号</label>
        <input id="bt-enemy" class="field-input" value="${isPractice ? '演练军' : '边鄙游寇'}">
      </div>
      <div class="field-group">
        <label for="bt-terrain">交战地形</label>
        <select id="bt-terrain" class="field-input">
          ${terrains.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('')}
        </select>
      </div>
    </div>
    ${
      !isPractice
        ? `<div class="field-group" style="margin-bottom:12px">
            <label for="bt-tier">敌军强度</label>
            <select id="bt-tier" class="field-input">
              <option value="low">低（流寇游匪）</option>
              <option value="mid" selected>中（边镇精锐）</option>
              <option value="high">高（诸侯主力）</option>
              <option value="boss">强敌（统帅亲军）</option>
            </select>
          </div>`
        : ''
    }
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button type="button" class="action-pill-btn" data-close-modal>取消</button>
      <button type="button" class="strat-btn is-seal" id="btn-confirm-bt">擂鼓开战</button>
    </div>
  `,
    (sheet) => {
      sheet.querySelector('[data-close-modal]').onclick = closeModal;
      sheet.querySelector('#btn-confirm-bt').onclick = () => {
        const enemyName = sheet.querySelector('#bt-enemy').value.trim();
        const terrain = sheet.querySelector('#bt-terrain').value;
        const tier = sheet.querySelector('#bt-tier')?.value || 'mid';
        if (!enemyName) return toast('请填写对手名号', { error: true });
        closeModal();
        executeAction('battle', isPractice ? { practice: true, terrain, enemyName } : { terrain, enemyName, tier });
      };
    }
  );
}

async function openSavesModal() {
  if (store.api.showSaveBook) {
    return store.api.showSaveBook({
      store, openModal, closeModal, toast, updateModeBadge,
      async load(id) {
        await refreshLiveSave(id, { focusMap: true });
        setScreen('main');
      },
      onDelete() {
        store.activeSaveId = store.save = store.activeDraft = store.options = store.mailbox = null;
        store.history = [];
        setScreen('menu');
      },
    }).catch(reportLoadFailure);
  }
  const sampleGridHtml = store.examples
    ? `
      <div style="padding-top:10px;margin-top:8px;border-top:1px solid var(--border-light)">
        <div style="font-size:12px;font-weight:700;color:var(--text-sub);margin-bottom:7px">交接包样例快捷试玩（只读快照，不改动本机存档）</div>
        <div class="grid-2">
          <button type="button" class="action-pill-btn" data-pick-sample="lord">瓜州 · 张长春（领主）</button>
          <button type="button" class="action-pill-btn" data-pick-sample="admiral">瓜州 · 沈砚（女提督）</button>
          <button type="button" class="action-pill-btn" data-pick-sample="adventurer">长安 · 陆衡（无地行商）</button>
          <button type="button" class="action-pill-btn" data-pick-sample="battle">瓜州 · 校场演武战局</button>
        </div>
      </div>`
    : '';

  if (store.mode !== 'live') {
    openModal(
      `
      <h3 style="margin:0 0 8px;color:var(--text-main)">世界线存档与样例预览</h3>
      <p class="fangsong" style="margin:0 0 10px;font-size:13px;color:var(--text-sub)">
        当前尚未连接到本地 18670 独立后端。你可以直接打开下方四份样例预览，或在「API 设置」里一键启动本地后端建立真实世界线存档。
      </p>
      ${sampleGridHtml}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px">
        <button type="button" class="strat-btn is-primary" id="btn-saves-open-settings">启动后端 / API 设置</button>
        <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
      </div>
    `,
      (sheet) => {
        sheet.querySelector('[data-close-modal]').onclick = closeModal;
        const setBtn = sheet.querySelector('#btn-saves-open-settings');
        if (setBtn) setBtn.onclick = () => openSettingsDialog();
        sheet.querySelectorAll('[data-pick-sample]').forEach((b) => {
          b.onclick = () => {
            closeModal();
            return loadPreviewSample(b.dataset.pickSample).catch(reportLoadFailure);
          };
        });
      }
    );
    return;
  }

  try {
    const saves = await store.api.get('/saves');
    store.savesList = saves;
    updateModeBadge();
    openModal(
      `
      <h3 style="margin:0 0 8px;color:var(--text-main)">世界线存档簿</h3>
      <div style="max-height:280px;overflow-y:auto;display:flex;flex-direction:column;gap:7px;margin-bottom:8px">
        ${
          saves.length
            ? saves
                .map(
                  (s) => `
                  <div class="data-card ${s.id === store.activeSaveId ? 'accent-left' : ''}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px">
                    <div>
                      <strong>${escapeHtml(s.hero || '未命名')}</strong>
                      <span class="num" style="font-size:12px;color:var(--accent-gold);margin-left:8px;font-weight:700">${escapeHtml(formatGameDate(s.date))}</span>
                      <div style="font-size:11px;color:var(--text-muted)">版本 r${s.revision} · 更新于 ${escapeHtml(formatRealTime(s.updated))}</div>
                    </div>
                    <button type="button" class="strat-btn ${s.id === store.activeSaveId ? 'is-gold' : 'is-primary'}" data-load-save="${escapeHtml(s.id)}">${s.id === store.activeSaveId ? '当前档' : '载入'}</button>
                  </div>`
                )
                .join('')
            : '<div class="empty-state">本机尚未建立存档，请前往开局沙盘确认启程，或先打开下方样例试玩。</div>'
        }
      </div>
      ${
        store.activeSaveId && store.save && store.save.revision > 0
          ? `<div style="padding:9px 0;border-top:1px solid var(--border-light);display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span style="font-size:12px;color:var(--text-sub)">保留原档，从初始版本开启平行世界线分支</span>
              <button type="button" class="action-pill-btn" id="btn-fork-zero">从第 0 版分支</button>
            </div>`
          : ''
      }
      ${sampleGridHtml}
      <div style="display:flex;justify-content:flex-end;margin-top:10px">
        <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
      </div>
    `,
      (sheet) => {
        sheet.querySelector('[data-close-modal]').onclick = closeModal;
        sheet.querySelectorAll('[data-load-save]').forEach((b) => {
          b.onclick = async () => {
            closeModal();
            try {
              await refreshLiveSave(b.dataset.loadSave, { focusMap: true });
              setScreen('main');
            } catch (error) {
              toast(`读档失败，${error.message}`, { error: true });
            }
          };
        });
        sheet.querySelectorAll('[data-pick-sample]').forEach((b) => {
          b.onclick = () => {
            closeModal();
            return loadPreviewSample(b.dataset.pickSample).catch(reportLoadFailure);
          };
        });
        const forkBtn = sheet.querySelector('#btn-fork-zero');
        if (forkBtn) {
          forkBtn.onclick = async () => {
            closeModal();
            try {
              const forked = await store.api.post(`/saves/${store.save.id}/fork`, { revision: 0 });
              toast('已开辟新世界线分支（原档保留）');
              await refreshLiveSave(forked.id, { focusMap: true });
            } catch (err) {
              toast(err.message || '分支失败', { error: true });
            }
          };
        }
      }
    );
  } catch (err) {
    toast(err.message || '读取存档列表失败', { error: true });
  }
}

function refreshPortraits(container) {
  if (!container) return;
  for (const img of container.querySelectorAll('img[data-portrait-name]')) {
    const { portraitName, portraitId, portraitMode, portraitWidth } = img.dataset;
    const record = lookupModCharacter(portraitName, store.art, { id: portraitId });
    const uri = resolveModCharPortraitUri(record, { mode: portraitMode, w: Number(portraitWidth) });
    if (!uri || img.getAttribute('src') === uri) continue;
    img.src = uri;
    img.hidden = false;
  }
}

function refreshUnitArts(container) {
  if (!container || !store.catalog) return;
  for (const img of container.querySelectorAll('img[data-unit-art-name]')) {
    const { unitArtName, unitArtW } = img.dataset;
    const w = Number(unitArtW) || 640;
    const uri = getRegimentArtUri(store.catalog, store.art, unitArtName, { w });
    const fallback = getRegimentFallbackArtUri(store.catalog, store.art, unitArtName);
    if (fallback && fallback !== uri) img.dataset.fallbackSrc = fallback;
    else delete img.dataset.fallbackSrc;
    if (!uri || img.getAttribute('src') === uri) continue;
    img.src = uri;
    img.hidden = false;
  }
}

// 远端兵种图加载异常时无感降级到本地内嵌图，避免裂图图标。
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const fallback = img.dataset?.fallbackSrc;
    if (fallback && img.getAttribute('src') !== fallback) {
      delete img.dataset.fallbackSrc;
      img.src = fallback;
      img.hidden = false;
    } else if (img.dataset?.unitArtName && !fallback) {
      img.hidden = true;
    }
  },
  true
);

function onSkinChanged() {
  openingCtrl?.refreshPortrait();
  refreshUnitArts(openingCtrl?.charterEl);
  openingMap?.refreshPortraits?.();
  refreshPortraits(modalSheet);
  refreshUnitArts(modalSheet);
  if (store.screen !== 'main') return;
  // 只替换图片，保留输入法、菜单、抽屉和已挂载的战阵与庄园。
  mainMap.refreshPortraits?.();
  refreshPortraits(ribbonEl);
  refreshPortraits(chronicleView.castEl);
  if (store.windows.ledgerOpen) {
    refreshPortraits(winLedgerEl);
    refreshUnitArts(winLedgerEl);
  }
  if (store.windows.mailOpen) refreshPortraits(winMailEl);
}

function showGallery() {
  return Promise.all([import('./gallery.mjs?v=cc48c517'), galleryReady, ensureGameData()]).then(([gallery]) => {
    gallery.openModGalleryModal({ art: store.art, openModal, closeModal, toast, onSkinChanged, initialCategory: 'portraits_wsg' });
  }, reportLoadFailure);
}

function inspectPeople(view, group, selected) {
  return import('./audience.mjs?v=cc48c517').then(({ showAudience }) => showAudience(view, group, {
    store, openModal, closeModal, toast, galleryReady, clearWindows:closeAllFloatingWindows,
    profile: () => openLedgerWindow('overview'),
    mail: contactId => openMailWindow({contactId}),
    gallery: p => openCharacterGalleryModal({id:p.gallery, name:p.name, art:store.art, openModal, closeModal, toast,
      onSkinChanged}),
    write: text => {
      setChronicleOpen(true);
      chronicleView.fillPrompt(text, {append:true});
      toast('已追加到长卷，可修改后再落笔。');
    },
  }, selected), reportLoadFailure);
}

async function openOpening() {
  const [{ WorldMapView }, { OpeningController }, { installShipgirlMarkers }] = await Promise.all([
    import('./map.mjs?v=cc48c517'), import('./opening.mjs?v=cc48c517'), import('./shipgirl-markers.mjs?v=cc48c517'), ensureGameData(),
  ]);
  if (openingCtrl) return;

  openingMap = new WorldMapView({
    viewportEl: document.getElementById('opening-map-viewport'),
    catalog: store.catalog,
    art: store.art,
    surface: 'opening',
    onFrameReady: view => installShipgirlMarkers(view, group => inspectPeople(view, group)),
    onSelectSite: (code) => openingCtrl.selectSite(code, { pan: false }),
    renderInspectorActions: (site, live, container) =>
      openingCtrl?.renderInspectorActions(site, live, container),
  });

  openingMap.mount();
  openingMap.setUiMode(ui.mode);
  const controller = new OpeningController({
    onOpenCg: options => import('./gallery.mjs?v=cc48c517').then(m => m.openCgLightbox(options), reportLoadFailure),
    onInspectCharacter: ({ id, name }) => openCharacterGalleryModal({
      id, name, art: store.art, openModal, closeModal, toast,
      onSkinChanged,
    }),
    catalog: store.catalog,
    art: store.art,
    mapView: openingMap,
    mode: store.mode,
    onConfirmStart: async (payload) => {
      if (store.mode === 'preview') {
        const key = payload.role === 'admiral' ? 'admiral' : payload.role === 'adventurer' ? 'adventurer' : 'lord';
        return loadPreviewSample(key).catch(reportLoadFailure);
      }
      controller.setBusy(true);
      try {
        // 先确认局内模块可用。断网或退出开局时，不能先创建一个玩家尚未进入的存档。
        try {
          await ensureMainViews();
        } catch (error) {
          reportLoadFailure(error);
          return;
        }
        if (openingCtrl !== controller) return;
        const created = await store.api.post('/saves', payload);
        await refreshLiveSave(created.id, { focusMap: true });
        setScreen('main');
        toast('建档完成，欢迎踏入公元867年旧大陆。');
      } catch (err) {
        toast(err.message || '建档失败', { error: true });
      } finally {
        if (openingCtrl === controller) controller.setBusy(false);
      }
    },
    onOpenSample: (sampleKey) => loadPreviewSample(sampleKey).catch(reportLoadFailure),
  });
  openingCtrl = controller;
  setScreen('opening');
  controller.init();
}

function initMainMap(WorldMapView, installShipgirlMarkers) {
  mainMap = new WorldMapView({
    viewportEl: document.getElementById('main-map-viewport'),
    catalog: store.catalog,
    art: store.art,
    surface: 'main',
    onFrameReady: view => {
      view.frame.contentDocument.addEventListener('pointerdown', dismissMoreOutside, true);
      installShipgirlMarkers(view, group => inspectPeople(view, group));
    },
    onSelectSite: () => {},
    renderInspectorActions: (site, live, container) => {
      if (!store.save) return;
      const inBattle = Boolean(store.save.battle);
      const vassalPill = live.isVassal
        ? (live.vassal.kind === 'autonomous'
          ? '<span class="hmi-ext-pill">当地自治 · 封臣</span>'
          : `<span class="hmi-ext-pill">封臣 · ${escapeHtml(live.vassal.holder)}</span>`)
        : '';
      const estatePill = (live.reform === '港区'
        ? `<span class="hmi-ext-pill">港区制</span>`
        : live.isDomain
          ? `<span class="hmi-ext-pill">${escapeHtml(live.gov || '直辖领地')}</span>`
          : '') + vassalPill;
      const holders = mainMap.peopleMap?.people.filter(p=>p.lands.some(s=>s.code===site.code)) || [];
      function addOwner() {
        for (const p of holders) {
          const btn = container.ownerDocument.createElement('button');
          btn.className = 'hmi-ext-btn';
          btn.textContent = '领主 · ' + p.name;
          btn.onclick = () => inspectPeople(mainMap, {place:site,members:[p]},p);
          container.append(btn);
        }
      }
      const c = store.save.campaign;
      const target = store.options.diplomacy?.neighbors.find(t => t.code === site.code);
      const disabled = store.mode !== 'live' || !store.activeSaveId || store.busy || inBattle ? 'disabled' : '';
      const canChoose = !c || c.phase === 'ready';
      container.innerHTML = `
        ${estatePill}${live.isCurrent ? '<span class="hmi-ext-pill">当前驻地</span>' : !c ?
          `<button type="button" class="hmi-ext-btn" data-travel-to="${escapeHtml(site.code)}" ${disabled}>启程前往</button>` : ''}
        ${target ? `<button type="button" class="hmi-ext-btn" data-diplomacy ${disabled}>${target.active?'交战中 · 议和':'外交 / 宣战'}</button>` : ''}
        ${c || target ? `<button type="button" class="hmi-ext-btn is-primary" data-campaign ${disabled}>${!canChoose ? '当前军令' : target && store.save.role !== 'admiral' ? '出征攻打' : '行军部署'}</button>` : ''}`;
      container.querySelector('[data-travel-to]')?.addEventListener('click',() => import('./expedition.mjs?v=cc48c517').then(m => m.showTravel(expeditionUI, site.code), reportLoadFailure));
      container.querySelector('[data-diplomacy]')?.addEventListener('click',()=>showDiplomacy(expeditionUI,site.code));
      container.querySelector('[data-campaign]')?.addEventListener('click',()=>showStrategy(expeditionUI,canChoose ? site.code : ''));
      addOwner();
    },
  });
  // Direct loads and browsers without state-preserving DOM moves can start immediately.
  if (!openingMap || !mainMap.viewportEl.moveBefore) mainMap.mount();
  mainMap.setUiMode(ui.mode);
  syncMainMapPause();
}

function ensureMainViews() {
  return viewsReady ??= initMainViews().catch(error => {
    viewsReady = null;
    throw error;
  });
}

async function initMainViews() {
  const [map, markers, chronicleModule, { LedgerView }, mailModule] = await Promise.all([
    import('./map.mjs?v=cc48c517'), import('./shipgirl-markers.mjs?v=cc48c517'), import('./chronicle.mjs?v=cc48c517'),
    import('./ledger.mjs?v=cc48c517'), import('./mail.mjs?v=cc48c517'), ensureGameData(),
  ]);
  chronicle = chronicleModule;
  mail = mailModule;
  // 初始化编年长卷控制器
  chronicleView = new chronicle.ChronicleView({
    catalog: store.catalog,
    art: store.art,
    onOpenSettings: () => openSettingsDialog(),
    onSubmitTurn: startNarrativeTurn,
    onGenerateOpening: opts => startNarrativeTurn({ ...opts, isOpening: true }),
    onRunWorldTurn: runWorldTurnModal,
    onAbortStream: () => store.streamState.controller.abort(),
    onDraftEdit: async ({ previewOnly, body, reExtract }) => {
      if (previewOnly) {
        renderMainScreen();
        return;
      }
      if (!store.activeDraft || !store.save) return;
      const progress = beginTurnProgress(reExtract ? ['edit', 'extract', 'accept'] : ['edit']);
      const { saveId } = progress;
      try {
        const D = `/saves/${saveId}/drafts/${store.activeDraft.id}`;
        const d = await store.api.post(`${D}/edit`, { version: store.activeDraft.version, body });
        if (store.activeSaveId !== saveId) return;
        useNarrativeDraft(d);
        if (reExtract) {
          progress.stage = 'extract';
          chronicleView.showTurnProgress(progress);
          const extracted = await store.api.post(`${D}/run`, { version: d.version, plan: false });
          if (store.activeSaveId !== saveId) return;
          store.activeDraft = extracted;
          await commitDraftAutomatically(saveId, extracted, progress, {
            baseLabel: '已保存修改后的正文并自动填表',
          });
        } else {
          toast('已保存修改后的正文。');
        }
      } catch (err) {
        if (store.activeSaveId !== saveId) return;
        if (err.status === 409) {
          toast('世界版本已变化，草稿未覆盖当前存档；正在刷新状态。', { error: true });
          await refreshLiveSave(saveId);
        } else {
          toast(err.message || '保存正文或自动填表失败', { error: true });
        }
      } finally {
        finishTurnProgress();
        if (store.activeSaveId === saveId) chronicleView.scrollToBottom();
      }
    },
    onResume: startNarrativeTurn,
    onDraftExtract: async () => {
      if (!store.activeDraft) return;
      if (!store.save) return;
      const stage = store.activeDraft.kind === 'world' ? 'world' : 'extract';
      const progress = beginTurnProgress([stage, 'accept']);
      const { saveId } = progress;
      try {
        const D = `/saves/${saveId}/drafts/${store.activeDraft.id}`;
        const extracted = await store.api.post(`${D}/stage`, {
          version: store.activeDraft.version,
          stage,
        });
        if (store.activeSaveId !== saveId) return;
        store.activeDraft = extracted;
        await commitDraftAutomatically(saveId, extracted, progress, {
          baseLabel: '已重新填表并保存',
        });
      } catch (err) {
        if (store.activeSaveId !== saveId) return;
        if (err.status === 409) {
          toast('世界版本已变化，草稿未覆盖当前存档；正在刷新状态。', { error: true });
          await refreshLiveSave(saveId);
        } else {
          toast(err.message ? `填表失败：${err.message}` : '填表失败', { error: true });
        }
      } finally {
        finishTurnProgress();
        if (store.activeSaveId === saveId) chronicleView.scrollToBottom();
      }
    },
    onDraftAccept: async () => {
      if (!store.activeDraft) return;
      if (!store.save) return;
      const progress = beginTurnProgress(['accept']);
      const { saveId } = progress;
      try {
        await commitDraftAutomatically(saveId, store.activeDraft, progress, {
          baseLabel: '已完成填表并保存',
        });
      } catch (err) {
        if (store.activeSaveId !== saveId) return;
        if (err.status === 409) {
          toast('世界版本已变化，草稿未覆盖当前存档；正在刷新状态。', { error: true });
          await refreshLiveSave(saveId);
        } else {
          toast(err.message || '保存填表结果失败', { error: true });
        }
      } finally {
        finishTurnProgress();
        if (store.activeSaveId === saveId) chronicleView.scrollToBottom();
      }
    },
    onDraftDiscard: () => {
      store.activeDraft = null;
      renderMainScreen();
      toast('已收起草稿（存档中仍保留记录，刷新后可继续处理）');
    },
    onToggleWide: () => toggleChronicleWide(),
    onToggleCompact: () => toggleChronicleCompact(),
    onCloseWindow: () => setChronicleOpen(false),
  });

  // 初始化原卡状态栏司署控制器
  ledgerView = new LedgerView({
    catalog: store.catalog,
    art: store.art,
    onAction: (type, fields) => executeAction(type, fields),
    onCampaignOrders: () => showStrategy(expeditionUI),
    onOpenDrawModal: (pool) => openDrawModal(pool),
    onOpenBattleModal: (kind) => openBattleModal(kind),
    onFocusSite: (code) => {
      if (ui.isMobile() || ledgerView.activeTab === 'manor') closeLedgerWindow();
      mainMap.focusSite(code);
    },
    isMappedPerson: row => mainMap.peopleMap?.people.some(p => p.row === row),
    onInspectPerson: name => {
      const map = mainMap.peopleMap;
      if (!map) return toast('地图载入中，请稍后再试。');
      const p = map.people.find(m => m.row?.姓名 === name || m.name === name);
      if (!p) return toast('没有对应的舰娘档案。');
      const group = map.groups.get(p.location?.code) || {place:{name:'位置未明'},members:[p]};
      inspectPeople(mainMap,group,p);
    },
    onFillPrompt: (text) => {
      setChronicleOpen(true);
      chronicleView.fillPrompt(text);
      toast('已填入编年长卷笔砚，可继续修改后落笔。');
    },
    onTabChange: (tabId) => {
      if (tabId === 'manor') resetWindowDragPosition(winLedgerEl);
      syncWindowClasses();
    },
    onDismissBattle: () => dismissBattlePlayback(),
    onLoadError: reportLoadFailure,
    onPreviewRound: (stance) => runPreviewBattleRound(stance).catch(reportLoadFailure),
    onResetPreviewBattle: () => resetPreviewBattle(),
    openModal,
    closeModal,
  });

  // 初始化 NEOFORCE 星海书信控制器
  mailView = new mail.MailView({
    catalog: store.catalog,
    art: store.art,
    onSend: (contactId, body) => sendMailMessage(contactId, body),
    onPull: (opts) => pullProactiveMail({ ...opts, reason: 'auto' }),
    onMarkRead: (contactId) => markMailRead(contactId),
    onOpenSettings: () => openSettingsDialog(),
    onReferenceToChronicle: (msg) => {
      const snippet = String(msg.body || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      const refText = `我收阅了${msg.contactName}经 NEOFORCE 寄来的来信《${msg.subject || '星海来笺'}》：「${snippet}」`;
      setChronicleOpen(true);
      chronicleView.fillPrompt(refText, { append: true });
      toast('已将书信要点填入编年长卷笔砚。');
    },
  });

  const tab = new URLSearchParams(location.search).get('tab');
  if (tab) ledgerView.setTab(tab);
  initMainMap(map.WorldMapView, markers.installShipgirlMarkers);
}

async function initApp() {
  try {
    const params = new URLSearchParams(window.location.search);
    let savedTheme = 'light';
    try {
      savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY) || 'light';
    } catch {
      savedTheme = 'light';
    }

    // 初始化主菜单原画轮播控制器（首屏立即可见）
    document.getElementById('btn-menu-worldbook').onclick = () => openWorldbook();
    const savesButton = document.getElementById('btn-menu-saves');
    const newButton = document.getElementById('btn-menu-new');
    newButton.disabled = savesButton.disabled = true;
    const viewParam = params.get('view') || 'menu';
    const slide = Number(params.get('slide'));
    menuCtrl = new MenuController({
      visible: viewParam !== 'main' && viewParam !== 'opening',
      initialSlide: Number.isInteger(slide) ? slide : 0,
      onLoadError: reportLoadFailure,
      onNewGame: openOpening,
      onContinue: async (saveId) => {
        try {
          await refreshLiveSave(saveId, { focusMap: true });
          setScreen('main');
        } catch (err) {
          toast(err.message || '载入最近存档失败', { error: true });
        }
      },
      onOpenSaves: () => openSavesModal(),
      onOpenSettings: () => openSettingsDialog(),
      onCycleTheme: () => cycleTheme(),
      onOpenAbout: () => import('./about.mjs?v=cc48c517').then(m => m.openAboutModal({ openModal, closeModal, toast }), reportLoadFailure),
      onCycleUiMode: () => ui.cyclePref(),
    });

    syncModeLabel();
    syncDesktopFonts();
    applyTheme(params.get('theme') || savedTheme);

    const openThemeBtn = document.getElementById('btn-theme-opening');
    if (openThemeBtn) openThemeBtn.onclick = () => cycleTheme();
    const openSettingsBtn = document.getElementById('btn-settings-opening');
    if (openSettingsBtn) openSettingsBtn.onclick = () => openSettingsDialog();
    const backMenuOpeningBtn = document.getElementById('btn-back-menu-opening');
    if (backMenuOpeningBtn) backMenuOpeningBtn.onclick = () => setScreen('menu');
    if (ledgerExpandBtn) ledgerExpandBtn.onclick = () => toggleLedgerWide();
    if (ledgerCloseBtn) ledgerCloseBtn.onclick = () => closeLedgerWindow();
    if (mailExpandBtn) mailExpandBtn.onclick = () => toggleMailWide();
    if (mailCloseBtn) mailCloseBtn.onclick = () => closeMailWindow();
    bindWindowDrag(winChronicleEl, document.getElementById('folio-head'), 'chronicle');
    bindWindowDrag(winLedgerEl, document.getElementById('ledger-drag-handle'), 'ledger');
    bindWindowDrag(winMailEl, document.getElementById('mail-drag-handle'), 'mail');

    const boot = await bootstrapDataSources();
    store.mode = boot.mode;
    store.api = boot.api;
    store.health = boot.health;
    loadGameData = boot.loadGameData;
    store.catalog = boot.catalog;
    store.art = boot.art;
    store.examples = boot.examples;
    store.savesList = boot.saves;
    const artButton = document.getElementById('btn-menu-art');
    artButton.onclick = showGallery;
    galleryReady = boot.galleryReady.then(index => {
      modArt = index;
      if (modArt && store.art) store.art.modArt = modArt;
      if (modArt?.error) artButton.textContent = '图鉴 · 离线';
      artButton.disabled = false;
      if (modArt?.available && (openingCtrl || store.save)) onSkinChanged();
    });
    newButton.disabled = savesButton.disabled = false;

    updateModeBadge();

    document.getElementById('btn-open-saves-from-opening').onclick = () => openSavesModal();

    // 默认落于全屏原画主菜单；支持 URL 查询参数直达指定视图/原画/设置窗
    if (params.get('chronicle') === '0' || params.get('layout') === 'atlas') {
      store.windows.chronicleOpen = false;
    } else if (params.get('layout') === 'chronicle') {
      store.windows.chronicleOpen = true;
      store.windows.chronicleWide = true;
      store.windows.chronicleCompact = false;
      store.windows.ledgerOpen = false;
    } else if (params.get('chronicleFull') === '1') {
      store.windows.chronicleOpen = true;
      store.windows.chronicleCompact = false;
    }
    if (params.get('ledgerFull') === '1') {
      store.windows.ledgerOpen = true;
      store.windows.ledgerWide = true;
      store.windows.focused = 'ledger';
    }
    if (params.get('tab')) {
      store.windows.ledgerOpen = true;
      store.windows.focused = 'ledger';
    }
    if (params.get('mail') === '1') {
      store.windows.mailOpen = true;
      store.windows.ledgerOpen = false;
      store.windows.focused = 'mail';
    }

    if (viewParam === 'main') {
      const sample = params.get('sample') || 'lord';
      if (store.examples && (store.mode === 'preview' || params.has('sample'))) {
        await loadPreviewSample(sample);
      } else if (store.savesList.length) {
        const id = params.get('save') || store.savesList[0].id;
        if (!store.savesList.some(s => s.id === id)) throw Error('未找到指定存档');
        await refreshLiveSave(id, { focusMap: true });
        setScreen('main');
        if (!store.save.battle) {
          if (params.get('orders') === '1') showStrategy(expeditionUI);
          if (params.get('orders') === 'diplomacy') showDiplomacy(expeditionUI);
        }
      } else if (store.examples) {
        await loadPreviewSample(sample);
      } else {
        await openOpening();
      }
    } else if (viewParam === 'opening') {
      await openOpening();
    } else {
      setScreen('menu');
    }

    if (params.get('modal') === 'settings') {
      openSettingsDialog();
    } else if (params.get('modal') === 'changelog') {
      import('./about.mjs?v=cc48c517').then(
        (m) => m.openReleaseNotesModal({ openModal, closeModal, toast, isFirstLaunch: false, autoCheckUpdate: false }),
        reportLoadFailure
      );
    } else if (viewParam !== 'main' && viewParam !== 'opening' && !params.get('modal')) {
      import('./about.mjs?v=cc48c517').then(
        (m) => m.maybeOpenReleaseNotesModal({ openModal, closeModal, toast }),
        (err) => console.error('载入更新公告失败', err)
      );
    }
  } catch (err) {
    document.body.innerHTML = `<div style="padding:40px;max-width:640px;margin:auto;color:#2f261c">
      <h2>启动失败</h2>
      <p>${escapeHtml(err.message || String(err))}</p>
      ${document.body.dataset.saveBackup ? `<a href="${escapeHtml(document.body.dataset.saveBackup)}">只读导出浏览器存档</a>` : ''}
    </div>`;
  }
}

initApp();


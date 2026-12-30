// 原卡 867 旧大陆地图系统（output/map-only/showcase.html）同源宿主适配器
// 零修改原地图源文件：通过 hmi:atlas 协议同步 115 据点实时领地、势力与易主光环，
// 并通过同源 DOM 桥接实现选点回传、当前驻地高亮与详卡快捷行动条。

import { installDuchies } from './duchies.mjs?v=f9ec0a55';
import { resolveLiveSiteStatus } from './format.mjs?v=f9ec0a55';

const ATLAS_URL = '/hmi-chronicle/map-only/showcase.html?travel=1';

const BOOKMARK_PRESETS = {
  china: 'hexi',
  west: 'west',
  middle: 'levant',
  south: 'world',
  all: 'world',
};

export class WorldMapView {
  constructor({
    viewportEl,
    catalog,
    art,
    surface = 'main', // 'opening' | 'main'
    onSelectSite,
    renderInspectorActions,
  }) {
    this.viewportEl = viewportEl;
    this.catalog = catalog;
    this.art = art;
    this.surface = surface;
    this.onSelectSite = onSelectSite;
    this.renderInspectorActions = renderInspectorActions;

    this.siteByCode = new Map((catalog?.sites || []).concat(surface === 'main' ? catalog?.waypoints || [] : []).map((s) => [s.code, s]));
    this.save = null;
    this.options = null;
    this.selectedCode = null;
    this.highlightCodes = null;
    this.previewLands = new Set();

    this.frame = null;
    this.loaded = false;
    this.pendingFocus = null;
    this.pendingPreset = null;
    this.pendingBounds = null;
    this._suppressNotify = false;
    this._lastObservedSelected = null;
    this._observer = null;
    this._actionSlot = null;
    this.insets = { left: 14, right: 84, top: 66, bottom: 14, tight: false };

    this._mountFrame();
  }

  _mountFrame() {
    this.viewportEl.innerHTML = '';
    const frame = document.createElement('iframe');
    frame.className = 'map-atlas-frame';
    frame.title = '867 旧大陆行旅图';
    frame.src = ATLAS_URL;
    frame.addEventListener('load', () => this._onFrameLoad());
    this.viewportEl.appendChild(frame);
    this.frame = frame;
  }

  _onFrameLoad() {
    this.loaded = true;
    this._injectHostBridge();
    installDuchies(this.frame, { surface: this.surface });
    this._syncAtlas();

    if (this.pendingBounds) {
      const codes = this.pendingBounds;
      this.pendingBounds = null;
      this.focusBounds(codes, { instant: true });
    } else if (this.pendingPreset) {
      const preset = this.pendingPreset;
      this.pendingPreset = null;
      this._sendAtlasMessage({ cameraPreset: preset });
    }
    if (this.pendingFocus) {
      const { code, notify, openCard = true, scale = null } = this.pendingFocus;
      this.pendingFocus = null;
      if (openCard) this.selectSite(code, { pan: true, notify, instant: true });
      else this.focusSite(code, { openCard: false, scale, instant: true });
    }
  }

  _getFrameWin() {
    try {
      return this.frame?.contentWindow || null;
    } catch {
      return null;
    }
  }

  _getFrameDoc() {
    try {
      return this.frame?.contentDocument || null;
    } catch {
      return null;
    }
  }

  /**
   * 向同源原地图注入最小运行时桥接样式与事件监听（不修改 output/map-only/showcase.html 源文件）
   */
  _injectHostBridge() {
    const doc = this._getFrameDoc();
    const win = this._getFrameWin();
    if (!doc || !win) return;

    const style = doc.createElement('style');
    style.id = 'hmi-standalone-bridge-css';
    style.textContent = `
      .brand { display: none !important; }
      .site-card {
        animation: none !important;
        opacity: 1 !important;
        background: rgba(18, 15, 12, 0.94) !important;
      }
      ${
        this.surface === 'opening'
          ? `
        .preset-bar { top: 72px !important; left: auto !important; right: 506px !important; transform: none !important; }
        .realm-banner { top: 114px !important; left: calc(50% - 200px) !important; }
        .layer-btn { top: 72px !important; right: 430px !important; }
        .layer-menu { top: 112px !important; right: 430px !important; }
        .legend-box { right: 430px !important; bottom: 14px !important; }
        .minimap-wrap.with-card { right: 430px !important; }
        .site-card { left: 14px !important; bottom: 14px !important; max-height: min(60vh, 430px) !important; }
        .hover-info { left: calc(50% - 200px) !important; max-width: calc(100vw - 540px) !important; }
        @media (max-width: 1220px) {
          .preset-bar { left: 12px !important; right: auto !important; transform: none !important; }
          .layer-btn, .layer-menu, .legend-box, .minimap-wrap.with-card { right: 382px !important; }
        }
        @media (max-width: 760px) {
          .preset-bar { top: 96px !important; left: 8px !important; right: 88px !important; transform: none !important; }
          .layer-btn { top: 96px !important; right: 8px !important; }
          .layer-menu { top: 134px !important; right: 8px !important; max-height: calc(44vh - 138px) !important; overflow-y: auto; }
          .legend-box, .minimap-wrap { display: none !important; }
          .site-card { bottom: 56vh !important; max-height: 35vh !important; }
        }
      `
          : `
        :root {
          --hmi-top: 74px;
          --hmi-left: 14px;
          --hmi-right: 84px;
          --hmi-bottom: 14px;
        }
        .preset-bar {
          top: var(--hmi-top) !important;
          left: calc(var(--hmi-left) + (100vw - var(--hmi-left) - var(--hmi-right)) / 2) !important;
          right: auto !important;
          transform: translateX(-50%) !important;
          max-width: calc(100vw - var(--hmi-left) - var(--hmi-right) - 104px) !important;
          overflow-x: auto !important;
          scrollbar-width: none !important;
        }
        .preset-bar button {
          white-space: nowrap !important;
          flex-shrink: 0 !important;
        }
        .preset-bar::-webkit-scrollbar { display: none; }
        html[data-hmi-tight="1"] .preset-bar,
        html[data-hmi-tight="1"] .realm-banner,
        html[data-hmi-tight="1"] .layer-btn,
        html[data-hmi-tight="1"] .layer-menu,
        html[data-hmi-tight="1"] .legend-box,
        html[data-hmi-tight="1"] .minimap-wrap {
          opacity: 0 !important;
          pointer-events: none !important;
        }
        .realm-banner {
          top: calc(var(--hmi-top) + 42px) !important;
          left: calc(var(--hmi-left) + (100vw - var(--hmi-left) - var(--hmi-right)) / 2) !important;
          transform: translateX(-50%) !important;
          max-width: calc(100vw - var(--hmi-left) - var(--hmi-right) - 40px) !important;
        }
        .layer-btn {
          top: var(--hmi-top) !important;
          right: var(--hmi-right) !important;
          padding: 6px 11px !important;
          font-size: 11.5px !important;
        }
        .layer-menu {
          top: calc(var(--hmi-top) + 38px) !important;
          right: var(--hmi-right) !important;
        }
        .minimap-box { width: 176px !important; height: 82px !important; }
        .minimap-wrap {
          left: var(--hmi-left) !important;
          right: auto !important;
          bottom: var(--hmi-bottom) !important;
          gap: 5px !important;
        }
        .minimap-wrap.with-card {
          right: var(--hmi-right) !important;
          left: auto !important;
        }
        .legend-box {
          right: var(--hmi-right) !important;
          bottom: var(--hmi-bottom) !important;
          width: 218px !important;
          padding: 8px 10px !important;
        }
        .site-card {
          left: var(--hmi-left) !important;
          bottom: var(--hmi-bottom) !important;
          width: clamp(276px, 28vw, 336px) !important;
          max-height: calc(100vh - var(--hmi-top) - 24px) !important;
        }
        .hover-info {
          left: calc(var(--hmi-left) + (100vw - var(--hmi-left) - var(--hmi-right)) / 2) !important;
          bottom: 18px !important;
          transform: translateX(-50%) !important;
          max-width: calc(100vw - var(--hmi-left) - var(--hmi-right) - 40px) !important;
        }
        .sc-hero { min-height: 102px !important; aspect-ratio: 16/6.6 !important; }
        @media (max-width: 760px) {
          .preset-bar {
            top: var(--hmi-top) !important;
            left: 8px !important;
            transform: none !important;
            max-width: calc(100vw - 88px) !important;
          }
          .layer-btn { top: var(--hmi-top) !important; right: 8px !important; }
          .layer-menu { top: calc(var(--hmi-top) + 36px) !important; right: 8px !important; }
          .minimap-wrap, .legend-box { display: none !important; }
          .site-card { left: 8px !important; bottom: 66px !important; width: calc(100vw - 16px) !important; max-height: 46vh !important; }
        }
      `
      }
      .city-pin.is-hmi-current .ring {
        opacity: 1 !important;
        border: 2.5px solid #ffe48a !important;
        box-shadow: 0 0 0 2px rgba(18, 12, 8, 0.9), 0 0 14px 3px rgba(246, 206, 102, 0.95) !important;
      }
      .city-pin.is-hmi-current .label {
        border-color: #f3ce74 !important;
        background: rgba(54, 34, 16, 0.96) !important;
        color: #fff6da !important;
      }
      .city-pin.is-hmi-preview .ring {
        opacity: 0.96 !important;
        border-color: #f0ca72 !important;
      }
      .city-pin.is-hmi-dimmed { opacity: 0.42; }
      .city-dot.is-hmi-dimmed { opacity: 0.32; }
      .hmi-ext-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        padding: 8px 11px;
        border-top: 1px solid rgba(200, 162, 88, 0.28);
        background: rgba(24, 19, 14, 0.96);
      }
      .hmi-ext-actions:empty { display: none; }
      .hmi-ext-btn {
        appearance: none;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid rgba(226, 184, 102, 0.56);
        background: rgba(200, 162, 88, 0.16);
        color: #f7e7c2;
        font-family: "Noto Serif SC", serif;
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
        transition: background 0.15s, border-color 0.15s;
      }
      .hmi-ext-btn:hover:not(:disabled) {
        background: rgba(214, 170, 74, 0.34);
        border-color: #ffe29e;
        color: #fff;
      }
      .hmi-ext-btn.is-primary {
        background: linear-gradient(135deg, #b83a34, #87231e);
        border-color: rgba(245, 196, 126, 0.65);
        color: #fff7e6;
      }
      .hmi-ext-btn.is-active {
        background: linear-gradient(135deg, #c9922c, #996a14);
        border-color: #ffe095;
        color: #1a120a;
      }
      .hmi-ext-btn:disabled {
        opacity: 0.46;
        cursor: not-allowed;
      }
      .hmi-ext-pill {
        display: inline-flex;
        align-items: center;
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid rgba(114, 196, 134, 0.52);
        background: rgba(34, 90, 48, 0.36);
        color: #cef5d4;
        font-size: 11px;
        font-weight: 700;
      }
    `;
    doc.head.appendChild(style);
    this._applyViewportInsetsToFrame();

    // 在原地图 .site-card 底部挂载独立前端专属动作条（启程 / 选开局身份）
    const siteCard = doc.getElementById('siteCard');
    if (siteCard) {
      const slot = doc.createElement('div');
      slot.className = 'hmi-ext-actions';
      slot.id = 'hmiExtActions';
      siteCard.appendChild(slot);
      this._actionSlot = slot;

      const notifyChange = () => {
        const cur = win.__atlas?.selected || null;
        if (cur === this._lastObservedSelected) return;
        this._lastObservedSelected = cur;
        this.selectedCode = cur;
        this._refreshActionSlot();
        // Only catalog sites can be selected as a starting location.
        if (this.siteByCode.has(cur) && !this._suppressNotify) {
          this.onSelectSite?.(cur);
        }
      };

      this._observer = new MutationObserver(() => notifyChange());
      this._observer.observe(siteCard, { attributes: true, attributeFilter: ['hidden'] });
      const scName = doc.getElementById('scName');
      if (scName) {
        this._observer.observe(scName, { childList: true, characterData: true, subtree: true });
      }
      // 兜底监听一次 pointerup 与键盘 Esc
      doc.addEventListener('pointerup', () => setTimeout(notifyChange, 10));
      doc.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') setTimeout(notifyChange, 10);
      });
    }
  }

  _buildAtlasPayload() {
    const sitesPayload = {};
    let changedCount = 0;
    const optDomainMap = new Map((this.options?.domains || []).map((d) => [d.rowId, d]));

    if (!this.save) {
      for (const site of this.siteByCode.values()) {
        if (!site.shipOrigin) continue;
        const live = resolveLiveSiteStatus(site, null, this.catalog);
        sitesPayload[site.code] = {rawOwner:live.liveLord, owner:live.cleanLord, gov:live.gov};
      }
    } else {
      for (const site of this.siteByCode.values()) {
        if (site.kind === '聚落') continue;
        const live = resolveLiveSiteStatus(site, this.save, this.catalog);
        if (live.changed) changedCount += 1;
        const domOpt = live.domain ? optDomainMap.get(live.domain.row_id) : null;
        const sent = domOpt?.tax?.sentiment || null;
        sitesPayload[site.code] = {
          rawOwner: live.liveLord,
          owner: live.cleanLord,
          realm: live.realm,
          color: live.color,
          changed: live.changed,
          gov: live.gov,
          culture: live.culture,
          kind: live.stronghold?.据点类型 || site.kind || '',
          prosperity: live.pros,
          isDirect: live.isDomain,
          opinion: live.domain ? live.domain.民众好感 : null,
          control: live.domain ? live.domain.控制力 : null,
          opinionLabel: sent?.opinionLabel || '',
          controlLabel: sent?.controlLabel || '',
          sentiment: sent?.text || '',
          sentimentTone: sent?.tone || 'norm',
        };
      }
    }

    return {
      sites: sitesPayload,
      realmOverrides: {},
      realmBanner: changedCount > 0 ? `格局已变 · ${changedCount} 城易主` : '',
      currentSite: this.save?.siteCode || '',
      blocked: this.save?.campaign ? Object.keys(this.save.wars || {}) : [],
    };
  }

  _sendAtlasMessage(extra = {}) {
    const win = this._getFrameWin();
    if (!this.loaded || !win) return;
    const base = this._buildAtlasPayload();
    win.postMessage(
      {
        type: 'hmi:atlas',
        ...base,
        ...extra,
      },
      '*'
    );
  }

  _applyCustomHighlights() {
    const doc = this._getFrameDoc();
    if (!doc) return;
    const currentCode = this.save?.siteCode || '';
    const hasFilter = this.highlightCodes && this.highlightCodes.size > 0;

    doc.querySelectorAll('.city-pin[data-city]').forEach((el) => {
      const id = el.dataset.city;
      el.classList.toggle('is-hmi-current', Boolean(currentCode && id === currentCode));
      el.classList.toggle('is-hmi-preview', this.previewLands.has(id));
      el.classList.toggle('is-hmi-dimmed', Boolean(hasFilter && !this.highlightCodes.has(id)));
    });
    doc.querySelectorAll('.city-dot[data-city]').forEach((el) => {
      const id = el.dataset.city;
      el.classList.toggle('is-hmi-dimmed', Boolean(hasFilter && !this.highlightCodes.has(id)));
    });
  }

  _syncAtlas() {
    if (!this.loaded) return;
    this._sendAtlasMessage();
    this._applyCustomHighlights();
    this._refreshActionSlot();
  }

  _refreshActionSlot() {
    if (!this._actionSlot || !this.renderInspectorActions) return;
    const code = this.selectedCode;
    const site = code ? this.siteByCode.get(code) : null;
    if (!site) {
      this._actionSlot.innerHTML = '';
      return;
    }
    const live = resolveLiveSiteStatus(site, this.save, this.catalog);
    this.renderInspectorActions(site, live, this._actionSlot);
  }

  setSave(save, options = null) {
    this.save = save;
    this.options = options;
    this.refreshPeople?.();
    this._syncAtlas();
  }

  setHighlightCodes(codes) {
    this.highlightCodes = codes && codes.length ? new Set(codes) : null;
    this._applyCustomHighlights();
  }

  setPreviewLands(codes) {
    this.previewLands = new Set(codes || []);
    this._applyCustomHighlights();
  }

  setViewportInsets({ left = 14, right = 84, top = 66, bottom = 14, tight = false } = {}) {
    this.insets = { left, right, top, bottom, tight: Boolean(tight) };
    this._applyViewportInsetsToFrame();
  }

  _applyViewportInsetsToFrame() {
    if (this.surface !== 'main') return;
    const doc = this._getFrameDoc();
    if (!doc?.documentElement) return;
    const root = doc.documentElement.style;
    const fullW = this.viewportEl.clientWidth || 1280;
    const leftPx = Math.max(14, Math.min(this.insets.left || 0, fullW - 320));
    const rightPx = Math.max(84, Math.min(this.insets.right || 84, fullW - leftPx - 240));
    const openW = fullW - leftPx - rightPx;
    const isTight = Boolean(this.insets.tight) || (fullW > 760 && openW < 520);
    doc.documentElement.setAttribute('data-hmi-tight', isTight ? '1' : '0');
    root.setProperty('--hmi-top', `${this.insets.top || 66}px`);
    root.setProperty('--hmi-left', `${leftPx}px`);
    root.setProperty('--hmi-right', `${rightPx}px`);
    root.setProperty('--hmi-bottom', `${this.insets.bottom || 14}px`);
  }

  _getRightReserve() {
    const fullW = this.viewportEl.clientWidth || 1200;
    if (fullW <= 760) return 0;
    if (this.surface === 'opening') return 420;
    return this.insets.right || 0;
  }

  _getLeftReserve() {
    const fullW = this.viewportEl.clientWidth || 1200;
    if (fullW <= 760 || this.surface === 'opening') return 0;
    return this.insets.left || 0;
  }

  selectSite(code, { pan = false, notify = false, instant = false, scale = null } = {}) {
    if (!code || !this.siteByCode.has(code)) return;
    this.selectedCode = code;
    if (!this.loaded) {
      this.pendingFocus = { code, notify, openCard: true, scale };
      return;
    }
    const win = this._getFrameWin();
    const site = this.siteByCode.get(code);
    if (pan && win?.__atlas) {
      this._suppressNotify = !notify;
      try {
        win.__atlas.select(code);
        this._lastObservedSelected = code;
        if (site?.xy) {
          const rightReserve = this._getRightReserve();
          const leftReserve = this._getLeftReserve();
          const minS = win.__atlas.minScale || 0.6;
          const targetS =
            scale ||
            (this.surface === 'opening'
              ? Math.max(minS * 1.6, 1.95)
              : Math.max(minS * 2.2, 1.85));
          const shiftedX = site.xy[0] + ((rightReserve - leftReserve) / 2) / targetS;
          win.__atlas.flyTo(shiftedX, site.xy[1], targetS, instant ? 1 : 480);
        }
      } finally {
        setTimeout(() => {
          this._suppressNotify = false;
        }, 40);
      }
    }
    this._refreshActionSlot();
    if (notify) this.onSelectSite?.(code);
  }

  /**
   * 将镜头平滑飞跃到指定据点；openCard=false 时仅居中不强弹详卡（用于主界面初载，保持地图通透）
   */
  focusSite(code, { openCard = true, scale = null, instant = false } = {}) {
    if (!code || !this.siteByCode.has(code)) return;
    if (openCard) {
      this.selectSite(code, { pan: true, notify: false, instant, scale });
      return;
    }
    if (!this.loaded) {
      this.pendingFocus = { code, notify: false, openCard: false, scale };
      return;
    }
    const win = this._getFrameWin();
    const site = this.siteByCode.get(code);
    if (win?.__atlas && site?.xy) {
      this._suppressNotify = true;
      try {
        win.__atlas.clear?.();
        this._lastObservedSelected = null;
        this.selectedCode = null;
        const rightReserve = this._getRightReserve();
        const leftReserve = this._getLeftReserve();
        const targetScale = scale || Math.max((win.__atlas.minScale || 0.5) * 2.2, 1.75);
        const shiftedX = site.xy[0] + ((rightReserve - leftReserve) / 2) / targetScale;
        win.__atlas.flyTo(shiftedX, site.xy[1], targetScale, instant ? 1 : 480);
      } finally {
        setTimeout(() => {
          this._suppressNotify = false;
        }, 40);
      }
    }
    this._refreshActionSlot();
  }

  focusBookmark(bookmarkId) {
    const preset = BOOKMARK_PRESETS[bookmarkId] || 'world';
    if (!this.loaded) {
      this.pendingPreset = preset;
      return;
    }
    this._sendAtlasMessage({ cameraPreset: preset });
  }

  focusBounds(codes, { instant = false } = {}) {
    const list = (codes || []).map((c) => this.siteByCode.get(c)).filter((s) => s && s.xy);
    if (!list.length) {
      this.fitAll();
      return;
    }
    if (!this.loaded) {
      this.pendingBounds = codes;
      return;
    }
    const win = this._getFrameWin();
    if (!win?.__atlas) {
      this.fitAll();
      return;
    }
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const s of list) {
      minX = Math.min(minX, s.xy[0]);
      maxX = Math.max(maxX, s.xy[0]);
      minY = Math.min(minY, s.xy[1]);
      maxY = Math.max(maxY, s.xy[1]);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const spanX = Math.max(260, maxX - minX + 220);
    const spanY = Math.max(180, maxY - minY + 180);
    const fullW = this.viewportEl.clientWidth || 1200;
    const rightReserve = this._getRightReserve();
    const leftReserve = this._getLeftReserve();
    const vpW = Math.max(360, fullW - rightReserve - leftReserve);
    const vpH = Math.max(240, this.viewportEl.clientHeight || 720);
    const targetS = Math.max(win.__atlas.minScale || 0.6, Math.min(2.6, Math.min(vpW / spanX, vpH / spanY)));
    // 抵消右侧开局敕令浮层占位，让书签核心区域落在左侧开阔视野正中
    const shiftedCx = cx + ((rightReserve - leftReserve) / 2) / targetS;
    win.__atlas.flyTo(shiftedCx, cy, targetS, instant ? 1 : 540);
  }

  fitAll() {
    if (!this.loaded) {
      this.pendingPreset = 'world';
      return;
    }
    this._sendAtlasMessage({ cameraPreset: 'world' });
  }

  refreshActions() {
    this._refreshActionSlot();
  }
}

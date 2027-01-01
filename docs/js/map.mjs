// 原卡 867 旧大陆地图系统（output/map-only/showcase.html）同源宿主适配器
// 通过 hmi:atlas 协议同步 115 据点实时领地、势力与易主光环，
// 并通过同源 DOM 桥接实现选点回传、当前驻地高亮与详卡快捷行动条。

import { installTravelMap } from './travel-map.mjs?v=bf7a177f';
import { resolveLiveSiteStatus } from './format.mjs?v=bf7a177f';

// Keep the iframe and its host on the same Pages build.
const ATLAS_URL = new URL('/hmi-chronicle/map-only/showcase.html?travel=1', import.meta.url);
const assetTag = new URL(import.meta.url).searchParams.get('v');
if (assetTag) ATLAS_URL.searchParams.set('v', assetTag);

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
    onFrameReady,
    onSelectSite,
    renderInspectorActions,
  }) {
    this.viewportEl = viewportEl;
    this.catalog = catalog;
    this.art = art;
    this.surface = surface;
    this.onFrameReady = onFrameReady;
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
    this.paused = false;
    this._uiMode = 'desktop';
    this._openingBottomPx = null;
    this._destroyed = false;
    this._suppressNotify = false;
    this._lastObservedSelected = null;
    this._observer = null;
    this._epigraphObserver = null;
    this._docCleanup = [];
    this._cleanupFns = [];
    this._actionSlot = null;
    this.insets = { left: 14, bottomLeft: 14, right: 84, top: 66, bottom: 14, tight: false, topSlot: null };
  }

  mount(opening) {
    this._onLoadBound = () => this._onFrameLoad();
    if (opening?.loaded && this.viewportEl.moveBefore && !opening.frame.contentDocument.querySelector('.travel-error')) {
      // Moving via appendChild would navigate the iframe again and discard all decoded tiles.
      this.frame = opening.frame;
      opening.destroy({ keepFrame: true });
      this.viewportEl.moveBefore(this.frame, null);
      this.frame.addEventListener('load', this._onLoadBound);
      this.frame.contentWindow.__atlas.clear();
      this._onFrameLoad(true);
      return;
    }
    const frame = document.createElement('iframe');
    frame.className = 'map-atlas-frame';
    frame.title = '867 旧大陆行旅图';
    frame.src = ATLAS_URL;
    frame.addEventListener('load', this._onLoadBound);
    this.viewportEl.appendChild(frame);
    this.frame = frame;
  }

  _onFrameLoad(reused = false) {
    if (this._destroyed || !this.frame?.isConnected) return;
    this.loaded = true;
    // Change only this view's focus targets, never the game's shared catalog.
    for (const [code, xy] of Object.entries(this.frame.contentWindow.__atlas.chartPositions)) {
      const site = this.siteByCode.get(code);
      if (site) this.siteByCode.set(code, { ...site, xy });
    }
    this._injectHostBridge();
    this._applyUiModeToFrame();
    this._applyPausedState();
    this._applyOpeningBottomToFrame();
    if (reused) this.frame.contentDocument.getElementById('root').dataset.surface = this.surface;
    else installTravelMap(this.frame.contentWindow, this.surface);
    this.onFrameReady(this);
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
   * 向同源舆图注入宿主面板占位、桥接样式与事件监听。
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
      html[data-hmi-ui="mobile"] .layer-menu .lm-item { min-height: 36px; }
      ${
        this.surface === 'opening'
          ? `
        :root { --charter-gap: 430px; }
        #chartTable { inset: 72px var(--charter-gap) 12px 12px; }
        @media (min-width: 1121px) {
          /* 全境自带上沿留白，长题记只需让出超出的部分。 */
          #chartTable { top: max(144px, calc(var(--epigraph-edge, 0px) - 5vh)); }
          #vp[data-overview] ~ #legendBox:not(:hover,:focus-within) { width: 184px; }
        }
        @media (max-width: 1120px) {
          :root {
            --charter-gap: min(384px, calc(46vw + 24px));
            --charter-bottom: 12px;
            --map-tools-top: 72px;
          }
        }
        .preset-bar {
          top: 72px !important; left: auto !important; right: calc(var(--charter-gap) + 76px) !important;
          max-width: calc(100vw - var(--charter-gap) - 88px); transform: none !important;
          overflow-x: auto; scrollbar-width: none; white-space: nowrap;
        }
        .realm-banner { top: 114px !important; left: calc(50% - 200px) !important; }
        .layer-btn { top: 72px !important; right: var(--charter-gap) !important; }
        .layer-menu { top: 112px !important; right: var(--charter-gap) !important; }
        .legend-box { right: var(--charter-gap) !important; bottom: 14px !important; }
        .minimap-wrap.with-card { right: var(--charter-gap) !important; }
        .site-card { left: 14px !important; bottom: 14px !important; max-height: min(60vh, 430px) !important; }
        .hover-info { left: calc(50% - 200px) !important; max-width: calc(100vw - 540px) !important; }
        @media (min-width: 1121px) and (max-width: 1360px) {
          .preset-bar { max-width: 350px; }
          .preset-bar button { padding-inline: 8px; }
        }
        @media (max-width: 1120px) and (orientation: portrait) {
          :root {
            --charter-gap: 8px;
            --charter-bottom: var(--hmi-opening-bottom, calc(min(55vh, 100vh - 292px) + 12px));
            --map-tools-top: 96px;
          }
        }
        html[data-hmi-ui="mobile"] {
          --charter-gap: 8px;
          --charter-bottom: var(--hmi-opening-bottom, 128px);
          --map-tools-top: var(--hmi-opening-top, 96px);
        }
        html[data-hmi-ui="mobile"] #chartTable {
          inset: calc(var(--map-tools-top) + 38px) 8px var(--charter-bottom) 8px !important;
        }
        html[data-hmi-ui="mobile"] .preset-bar {
          top: var(--map-tools-top) !important;
          left: 8px !important;
          right: 84px !important;
          max-width: none !important;
        }
        html[data-hmi-ui="mobile"] .layer-btn {
          top: var(--map-tools-top) !important;
          right: 8px !important;
        }
        html[data-hmi-ui="mobile"] .layer-menu {
          top: calc(var(--map-tools-top) + 38px) !important;
          right: 8px !important;
          max-height: calc(100vh - var(--charter-bottom) - var(--map-tools-top) - 44px) !important;
          overflow-y: auto;
        }
        html[data-hmi-ui="mobile"] .legend-box,
        html[data-hmi-ui="mobile"] .minimap-wrap {
          display: none !important;
        }
        html[data-hmi-ui="mobile"] .site-card {
          left: 8px !important;
          right: 8px !important;
          bottom: var(--charter-bottom) !important;
          width: auto !important;
          max-width: none !important;
          max-height: min(46vh, calc(100vh - var(--charter-bottom) - var(--map-tools-top) - 44px)) !important;
          overflow-y: auto;
        }
        html[data-hmi-ui="mobile"] .site-card .sc-hero { height: auto; min-height: 76px; aspect-ratio: 16/5; }
        html[data-hmi-ui="mobile"] .site-card .sc-head { padding: 8px 10px 7px; }
        html[data-hmi-ui="mobile"] .site-card .sc-title h2 { font-size: 15px; }
        html[data-hmi-ui="mobile"] .site-card .sc-style { display: none; }
        html[data-hmi-ui="mobile"] .site-card .sc-detail { overflow-y: auto; }
        html[data-hmi-ui="mobile"] .site-card .hmi-ext-actions { flex-wrap: nowrap; overflow-x: auto; padding: 6px 8px; gap: 6px; flex: none; }
        html[data-hmi-ui="mobile"] .site-card .hmi-ext-btn { flex: none; padding: 5px 10px; }
        @media (max-width: 1120px) {
          #chartTable { inset: calc(var(--map-tools-top) + 38px) var(--charter-gap) var(--charter-bottom) 8px; }
          #vp:has(~ #siteCard:not([hidden])) #chartTable { bottom: calc(var(--charter-bottom) + 76px); }
          .preset-bar { top: var(--map-tools-top) !important; left: 8px !important; right: calc(var(--charter-gap) + 80px) !important; max-width: none; }
          .layer-btn { top: var(--map-tools-top) !important; }
          .layer-menu {
            top: calc(var(--map-tools-top) + 38px) !important;
            max-height: calc(100vh - var(--charter-bottom) - var(--map-tools-top) - 44px) !important;
            overflow-y: auto;
          }
          .minimap-wrap.with-card { display: none; }
          .site-card {
            left: 8px !important; bottom: var(--charter-bottom) !important;
            width: min(356px, calc(100vw - var(--charter-gap) - 16px));
            max-height: min(58vh, calc(100vh - var(--charter-bottom) - var(--map-tools-top) - 44px)) !important;
            overflow-y: auto;
          }
          .site-card .sc-hero { height: auto; min-height: 98px; aspect-ratio: 16/6.6; }
          .site-card .sc-head { padding: 10px 11px 8px; }
          .site-card .sc-title h2 { font-size: 15px; }
          .site-card .sc-detail { overflow-y: auto; }
          .site-card .hmi-ext-actions { padding: 7px 10px; gap: 6px; flex: none; }
        }
        @media (max-height: 500px) {
          html:root .site-card .sc-hero { height: 38px; min-height: 38px; aspect-ratio: auto; }
          html:root .site-card .sc-close { top: 5px; right: 5px; }
          html:root .site-card .sc-head { right: 112px; padding: 6px 9px; }
          html:root .site-card :is(.sc-style,.sc-sub) { display: none; }
          html:root .site-card .sc-detail summary { position: absolute; top: 3px; right: 36px; padding: 6px 8px; }
          html:root .site-card .hmi-ext-actions { flex-wrap: nowrap; overflow-x: auto; padding: 4px 6px; gap: 4px; flex: none; }
          html:root .site-card .hmi-ext-btn { flex: none; padding: 3px 7px; }
        }
        /* 矮窗口的全境已显示整幅地图，保留缩放键和可展开的图例。 */
        @media (max-height: 900px) {
          #vp[data-overview] ~ #minimapWrap #minimapBox { display: none; }
          #vp[data-overview] ~ #legendBox:not(:hover,:focus-within) { width: auto; padding: 5px 10px; }
          #vp[data-overview] ~ #legendBox:not(:hover,:focus-within) .legend-title { padding: 0; border: 0; }
          #vp[data-overview] ~ #legendBox:not(:hover,:focus-within) .scale-row { display: none; }
        }
        @media (max-width: 940px), (max-width: 1120px) and (orientation: portrait) {
          .legend-box, .minimap-wrap { display: none !important; }
        }
      `
          : `
        :root {
          --hmi-top: 74px;
          --hmi-left: 14px;
          --hmi-right: 84px;
          --hmi-bottom: 14px;
          --hmi-bottom-left: 14px;
          --hmi-preset-top: 74px;
          --hmi-preset-left: 50vw;
          --hmi-preset-maxw: calc(100vw - 180px);
        }
        #chartTable { inset: var(--hmi-top) var(--hmi-right) var(--hmi-bottom) var(--hmi-left); }
        html[data-hmi-tight="1"] #chartTable { inset: var(--hmi-top) 84px 14px 14px; }
        @media (max-width: 760px) {
          #chartTable { inset: min(var(--hmi-top), 30vh) 8px var(--hmi-bottom); }
        }
        .preset-bar {
          top: var(--hmi-top) !important;
          left: calc(var(--hmi-left) + (100vw - var(--hmi-left) - var(--hmi-right)) / 2) !important;
          right: auto !important;
          transform: translateX(-50%) !important;
          max-width: calc(100vw - var(--hmi-left) - var(--hmi-right) - 104px) !important;
          overflow-x: auto !important;
          scrollbar-width: none !important;
          border-radius: 14px !important;
        }
        html[data-hmi-top-slot="1"]:not([data-hmi-ui="mobile"]) .preset-bar {
          top: var(--hmi-preset-top) !important;
          left: var(--hmi-preset-left) !important;
          max-width: var(--hmi-preset-maxw) !important;
          gap: 2px !important;
          padding: 3px 4px !important;
          border-radius: 16px !important;
          opacity: 1 !important;
          pointer-events: auto !important;
        }
        html[data-hmi-top-slot="1"]:not([data-hmi-ui="mobile"]) .preset-bar button {
          padding: 4px 8px !important;
          font-size: 11.5px !important;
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
        html[data-hmi-bottom-crowd="1"] .minimap-wrap {
          opacity: 0 !important;
          pointer-events: none !important;
        }
        .realm-banner {
          top: calc(var(--hmi-top) + 42px) !important;
          left: calc(var(--hmi-left) + (100vw - var(--hmi-left) - var(--hmi-right)) / 2) !important;
          transform: translateX(-50%) !important;
          max-width: calc(100vw - var(--hmi-left) - var(--hmi-right) - 40px) !important;
        }
        html[data-hmi-top-slot="1"]:not([data-hmi-ui="mobile"]) .realm-banner {
          top: var(--hmi-top) !important;
        }
        .layer-btn {
          top: var(--hmi-top) !important;
          right: var(--hmi-right) !important;
          padding: 6px 11px !important;
          font-size: 11.5px !important;
          border-radius: 12px !important;
        }
        .layer-menu {
          top: calc(var(--hmi-top) + 38px) !important;
          right: var(--hmi-right) !important;
        }
        .minimap-box { width: 176px !important; height: 82px !important; }
        .minimap-wrap {
          left: var(--hmi-bottom-left, var(--hmi-left)) !important;
          right: auto !important;
          bottom: var(--hmi-bottom) !important;
          gap: 5px !important;
        }
        .minimap-wrap.with-card {
          right: var(--hmi-right) !important;
          left: auto !important;
        }
        .legend-box {
          /* 正文助手已与右侧司署单轨合一，图例紧贴右侧留白即可。 */
          right: var(--hmi-right) !important;
          bottom: var(--hmi-bottom) !important;
          width: 218px !important;
          padding: 8px 10px !important;
        }
        .site-card {
          left: var(--hmi-bottom-left, var(--hmi-left)) !important;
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
        html[data-hmi-ui="mobile"] #chartTable {
          inset: min(var(--hmi-top), 28vh) 8px var(--hmi-bottom) 8px !important;
        }
        html[data-hmi-ui="mobile"] .preset-bar {
          top: var(--hmi-top) !important;
          left: 8px !important;
          right: 84px !important;
          transform: none !important;
          max-width: none !important;
        }
        html[data-hmi-ui="mobile"] .realm-banner {
          top: calc(var(--hmi-top) + 40px) !important;
          left: 50% !important;
          max-width: calc(100vw - 24px) !important;
        }
        html[data-hmi-ui="mobile"] .layer-btn { top: var(--hmi-top) !important; right: 8px !important; }
        html[data-hmi-ui="mobile"] .layer-menu {
          top: calc(var(--hmi-top) + 38px) !important;
          right: 8px !important;
          max-height: calc(100vh - var(--hmi-top) - var(--hmi-bottom) - 44px) !important;
          overflow-y: auto;
          overscroll-behavior: contain;
        }
        html[data-hmi-ui="mobile"] .minimap-wrap,
        html[data-hmi-ui="mobile"] .legend-box { display: none !important; }
        html[data-hmi-ui="mobile"] .site-card {
          left: 8px !important;
          right: 8px !important;
          bottom: var(--hmi-bottom) !important;
          width: auto !important;
          max-width: none !important;
          max-height: 44vh !important;
        }
        html[data-hmi-ui="mobile"] .site-card .sc-hero { min-height: 68px !important; aspect-ratio: 16/5 !important; }
        html[data-hmi-ui="mobile"] .site-card .hmi-ext-actions { flex-wrap: nowrap; overflow-x: auto; }
        html[data-hmi-ui="mobile"] .site-card .hmi-ext-btn { flex: none; padding: 6px 10px; }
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
    if (this.surface === 'opening') {
      const epigraph = document.getElementById('opening-epigraph');
      if (epigraph) {
        this._epigraphObserver = new ResizeObserver(() => {
          doc.documentElement.style.setProperty('--epigraph-edge', `${epigraph.getBoundingClientRect().bottom}px`);
        });
        this._epigraphObserver.observe(epigraph);
      }
    }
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
        if (this._destroyed) return;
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
      const onPointerUp = () => setTimeout(notifyChange, 10);
      const onKeyDown = (e) => {
        if (e.key === 'Escape') setTimeout(notifyChange, 10);
      };
      doc.addEventListener('pointerup', onPointerUp);
      doc.addEventListener('keydown', onKeyDown);
      this._docCleanup.push(
        () => doc.removeEventListener('pointerup', onPointerUp),
        () => doc.removeEventListener('keydown', onKeyDown)
      );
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
      trade: this.options?.trade || [],
      railways: this.options?.neoforce?.railways || null,
      siteBuildings: this.options?.siteBuildings || this.catalog?.buildings?.siteMap || null,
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

  setViewportInsets({ left = 14, bottomLeft = null, right = 84, top = 66, bottom = 14, tight = false, topSlot = null } = {}) {
    this.insets = {
      left,
      bottomLeft: bottomLeft == null ? left : bottomLeft,
      right,
      top,
      bottom,
      tight: Boolean(tight),
      topSlot: topSlot || null,
    };
    this._applyViewportInsetsToFrame();
  }

  setUiMode(mode) {
    this._uiMode = mode === 'mobile' ? 'mobile' : 'desktop';
    this._applyUiModeToFrame();
    this._applyViewportInsetsToFrame();
  }

  _applyUiModeToFrame() {
    const doc = this._getFrameDoc();
    if (!doc?.documentElement) return;
    doc.documentElement.setAttribute('data-hmi-ui', this._uiMode);
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (this.paused === next) return;
    this.paused = next;
    this._applyPausedState();
  }

  _applyPausedState() {
    const doc = this._getFrameDoc();
    if (!doc?.documentElement) return;
    if (this.paused) doc.documentElement.setAttribute('data-hmi-paused', '1');
    else doc.documentElement.removeAttribute('data-hmi-paused');
  }

  setOpeningInsets({ top = null, bottom = null } = {}) {
    this._openingTopPx = top;
    this._openingBottomPx = bottom;
    this._applyOpeningBottomToFrame();
  }

  _applyOpeningBottomToFrame() {
    if (this.surface !== 'opening') return;
    const doc = this._getFrameDoc();
    if (!doc?.documentElement) return;
    if (Number.isFinite(this._openingTopPx)) {
      doc.documentElement.style.setProperty('--hmi-opening-top', `${Math.max(48, Math.round(this._openingTopPx))}px`);
    } else {
      doc.documentElement.style.removeProperty('--hmi-opening-top');
    }
    if (Number.isFinite(this._openingBottomPx)) {
      doc.documentElement.style.setProperty('--hmi-opening-bottom', `${Math.max(72, Math.round(this._openingBottomPx))}px`);
    } else {
      doc.documentElement.style.removeProperty('--hmi-opening-bottom');
    }
  }

  destroy({ keepFrame = false } = {}) {
    if (this._destroyed) return;
    this._destroyed = true;
    this.setPaused(true);
    this._observer?.disconnect();
    this._observer = null;
    this._epigraphObserver?.disconnect();
    this._epigraphObserver = null;
    for (const fn of this._docCleanup) fn();
    this._docCleanup = [];
    for (const fn of this._cleanupFns) fn();
    this._cleanupFns = [];
    if (this.frame) {
      if (this._onLoadBound) this.frame.removeEventListener('load', this._onLoadBound);
      if (keepFrame) {
        const doc = this.frame.contentDocument;
        doc.getElementById('hmi-standalone-bridge-css').remove();
        this._actionSlot.remove();
        for (const prop of ['--epigraph-edge', '--hmi-opening-top', '--hmi-opening-bottom']) {
          doc.documentElement.style.removeProperty(prop);
        }
        if (!doc.getElementById('layerMenu').hidden) doc.getElementById('layerBtn').click();
      } else this.frame.remove();
      this.frame = null;
    }
    this.loaded = false;
    this._actionSlot = null;
    this.peopleMap = null;
    this.refreshPeople = null;
    this.refreshPortraits = null;
  }

  _applyViewportInsetsToFrame() {
    if (this.surface !== 'main') return;
    const doc = this._getFrameDoc();
    if (!doc?.documentElement) return;
    const root = doc.documentElement.style;
    if (this._uiMode === 'mobile') {
      doc.documentElement.setAttribute('data-hmi-tight', '0');
      doc.documentElement.setAttribute('data-hmi-top-slot', '0');
      doc.documentElement.setAttribute('data-hmi-bottom-crowd', '0');
      root.setProperty('--hmi-top', `${this.insets.top || 60}px`);
      root.setProperty('--hmi-left', '8px');
      root.setProperty('--hmi-bottom-left', '8px');
      root.setProperty('--hmi-right', '8px');
      root.setProperty('--hmi-bottom', `${this.insets.bottom || 72}px`);
      return;
    }
    const fullW = this.viewportEl.clientWidth || 1280;
    const leftPx = Math.max(14, Math.min(this.insets.left || 0, fullW - 320));
    const bottomLeftPx = Math.max(leftPx, Math.min(this.insets.bottomLeft ?? leftPx, fullW - 320));
    const rightPx = Math.max(84, Math.min(this.insets.right || 84, fullW - leftPx - 240));
    const openW = fullW - leftPx - rightPx;
    const isTight = Boolean(this.insets.tight) || (fullW > 760 && openW < 520);
    const bottomCrowd = bottomLeftPx > leftPx && (fullW - bottomLeftPx - rightPx) < 420;
    const topSlot = this.insets.topSlot || null;
    doc.documentElement.setAttribute('data-hmi-tight', isTight ? '1' : '0');
    doc.documentElement.setAttribute('data-hmi-bottom-crowd', bottomCrowd ? '1' : '0');
    doc.documentElement.setAttribute('data-hmi-top-slot', topSlot && !isTight ? '1' : '0');
    if (topSlot && !isTight) {
      root.setProperty('--hmi-preset-top', `${topSlot.top}px`);
      root.setProperty('--hmi-preset-left', `${topSlot.centerX}px`);
      root.setProperty('--hmi-preset-maxw', `${topSlot.maxWidth}px`);
    }
    root.setProperty('--hmi-top', `${this.insets.top || 66}px`);
    root.setProperty('--hmi-left', `${leftPx}px`);
    root.setProperty('--hmi-bottom-left', `${bottomLeftPx}px`);
    root.setProperty('--hmi-right', `${rightPx}px`);
    root.setProperty('--hmi-bottom', `${this.insets.bottom || 14}px`);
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
          const minS = win.__atlas.minScale;
          const targetS =
            scale ||
            (this.surface === 'opening'
              ? Math.max(minS * 1.6, 1.95)
              : Math.max(minS * 2.2, 1.85));
          win.__atlas.flyTo(...site.xy, targetS, instant ? 1 : 480);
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
        const targetScale = scale || Math.max(win.__atlas.minScale * 2.2, 1.75);
        win.__atlas.flyTo(...site.xy, targetScale, instant ? 1 : 480);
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
    const table = win.document.getElementById('chartTable');
    const targetS = Math.max(win.__atlas.minScale, Math.min(2.6, table.clientWidth / spanX, table.clientHeight / spanY));
    win.__atlas.flyTo(cx, cy, targetS, instant ? 1 : 540);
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

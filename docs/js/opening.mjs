import { scenery } from './residence.mjs?v=cb62723f';
// 开局选择舞台控制器：书签、特殊领主 / 受召提督（男/女） / 自定义冒险者
// 遵循约定：默认瓜州张长春；切女提督仍显示召唤者张长春；不悄悄切回无地身份

import {
  escapeHtml,
  buildModImgUrl,
  findRegimentDef,
  getRegimentArtUri,
  renderUnitProfileBadges,
  resolveLordPortraitUri,
  resolveSiteCg,
  resolveEventCg,
  lookupModCharacter,
  ICONS,
  SIX_STAT_ICONS,
} from './format.mjs?v=cb62723f';

const DEFAULT_ADMIRAL_STATS = { 外交: 13, 军事: 14, 管理: 12, 谋略: 11, 学识: 12, 勇武: 10 };

function renderCgThumbnail(cg) {
  if (!cg) return '';
  const thumb = buildModImgUrl(cg.mod, cg.path, 'cg', 288);
  return `<button type="button" class="lord-cg-banner" data-open-cg-src="${escapeHtml(cg.url)}" data-open-cg-title="${escapeHtml(cg.title)}" aria-haspopup="dialog">
    <img src="${escapeHtml(thumb)}" alt="" loading="lazy">
    <span class="lord-cg-cap">${escapeHtml(cg.title)}<small>点击查看大图</small></span>
  </button>`;
}

export class OpeningController {
  constructor({ catalog, art, mapView, mode, onConfirmStart, onOpenSample, onInspectCharacter, onOpenCg }) {
    this.catalog = catalog;
    this.art = art;
    this.mapView = mapView;
    this.mode = mode;
    this.onConfirmStart = onConfirmStart;
    this.onOpenSample = onOpenSample;
    this.onInspectCharacter = onInspectCharacter;
    this.onOpenCg = onOpenCg;

    this.bookmarksEl = document.getElementById('opening-bookmarks');
    this.epigraphEl = document.getElementById('opening-epigraph');
    this.charterEl = document.getElementById('opening-charter');

    this.bookmarkId = 'china';
    this.role = 'lord'; // 'lord' | 'admiral' | 'adventurer'
    this.siteCode = 's_jinchang';
    this.lastLordCode = 's_jinchang';
    this.busy = false;
    this.mobileSheetState = 'half'; // 'collapsed' | 'half' | 'expanded'

    // 受召提督自定义状态
    this.admiralForm = {
      heroName: '沈砚',
      gender: '女',
      age: 24,
      appearance: '短发，深蓝色双排扣制服，肩章缀着金线。',
      stats: { ...DEFAULT_ADMIRAL_STATS },
    };

    // 无地冒险者自定义状态
    const defaultOrigin = catalog.origins?.[0];
    this.adventurerForm = {
      heroName: '陆衡',
      gender: '男',
      age: 24,
      originId: defaultOrigin?.id || 'merchant',
      wealthId: 'standard',
      appearance: defaultOrigin?.appearance || '',
      hexiPilot: false,
      stats: { ...(defaultOrigin?.stats || DEFAULT_ADMIRAL_STATS) },
    };
  }

  init() {
    this.renderBookmarks();
    this.selectBookmark('china', { keepSite: true });
    this.selectSite('s_jinchang', { pan: true });
    this.syncMobileInsets();
  }

  destroy() {
    cancelAnimationFrame(this.insetFrame);
    this.bookmarksEl.onclick = null;
    this.bookmarksEl.replaceChildren();
    this.charterEl.replaceChildren();
    this.epigraphEl.replaceChildren();
  }

  _isMobileUi() {
    return document.getElementById('app-root')?.getAttribute('data-ui-mode') === 'mobile';
  }

  setMobileSheetState(nextState) {
    const valid = ['collapsed', 'half', 'expanded'].includes(nextState) ? nextState : 'half';
    this.mobileSheetState = valid;
    if (this.charterEl) {
      this.charterEl.dataset.mobileSheet = valid;
      this.charterEl.querySelectorAll('[data-sheet-state]').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.sheetState === valid);
        btn.setAttribute('aria-pressed', String(btn.dataset.sheetState === valid));
      });
    }
    cancelAnimationFrame(this.insetFrame);
    this.insetFrame = requestAnimationFrame(() => this.syncMobileInsets());
  }

  cycleMobileSheetState() {
    const order = ['collapsed', 'half', 'expanded'];
    const next = order[(order.indexOf(this.mobileSheetState) + 1) % order.length];
    this.setMobileSheetState(next);
  }

  syncMobileInsets() {
    if (!this.mapView) return;
    if (!this._isMobileUi()) {
      this.charterEl?.removeAttribute('data-mobile-sheet');
      this.mapView.setOpeningInsets({ top: null, bottom: null });
      return;
    }
    if (this.charterEl) this.charterEl.dataset.mobileSheet = this.mobileSheetState;
    const topbar = document.querySelector('#screen-opening .opening-topbar');
    const topRect = topbar?.getBoundingClientRect();
    const topPx = topRect && topRect.height > 20 ? Math.ceil(topRect.bottom + 6) : 96;
    const charterRect = this.charterEl?.getBoundingClientRect();
    const vh = window.innerHeight || 844;
    const fallbackBottom = this.mobileSheetState === 'collapsed' ? 124 : this.mobileSheetState === 'expanded' ? Math.round(vh * 0.78) : Math.round(vh * 0.48);
    const bottomPx = charterRect && charterRect.height > 40 ? Math.ceil(charterRect.height + 12) : fallbackBottom;
    this.mapView.setOpeningInsets({ top: topPx, bottom: bottomPx });
  }

  setMode(mode) {
    this.mode = mode;
    this.renderCharter();
  }

  setBusy(busy) {
    this.busy = busy;
    this.renderCharter();
  }

  renderBookmarks() {
    const list = this.catalog.bookmarks || [];
    this.bookmarksEl.innerHTML = list
      .map(
        (bm) => `
        <button type="button" class="action-pill-btn ${bm.id === this.bookmarkId ? 'is-active' : ''}" data-bm="${escapeHtml(bm.id)}">
          ${escapeHtml(bm.label)}
        </button>`
      )
      .join('');
    this.bookmarksEl.onclick = (e) => {
      const btn = e.target.closest('[data-bm]');
      if (!btn) return;
      this.selectBookmark(btn.dataset.bm);
    };
  }

  selectBookmark(id, { keepSite = false } = {}) {
    this.bookmarkId = id;
    const bm = (this.catalog.bookmarks || []).find((b) => b.id === id);
    this.renderBookmarks();
    this.renderEpigraph(bm);

    if (bm && bm.codes && bm.codes.length) {
      this.mapView.setHighlightCodes(id === 'middle' ? [...bm.codes, 's_tabriz'] : bm.codes);
      if (!keepSite) {
        const firstValid =
          this.role === 'adventurer'
            ? bm.codes[0]
            : bm.codes.find((c) => Object.hasOwn(this.catalog.lords, c)) || bm.codes[0];
        if (firstValid && (this.role === 'adventurer' || Object.hasOwn(this.catalog.lords, firstValid))) {
          // 先同步原图选点与详卡，再将镜头退到整组书签范围。
          this.selectSite(firstValid, { pan: true });
        }
      }
      this.mapView.focusBounds(bm.codes);
    } else {
      this.mapView.setHighlightCodes(null);
      if (!keepSite) this.mapView.fitAll();
    }
  }

  renderEpigraph(bm) {
    if (!bm || !bm.epigraph) {
      this.epigraphEl.style.display = 'none';
      return;
    }
    this.epigraphEl.style.display = '';
    const excerpt = bm.epigraph.length > 125 ? bm.epigraph.slice(0, 125) + '……' : bm.epigraph;
    this.epigraphEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
        <span style="font-size:11.5px;font-weight:700;letter-spacing:0.1em;color:var(--accent-gold)">${escapeHtml(bm.label)} · 岁在公元867年</span>
        <button type="button" class="action-pill-btn" style="min-height:22px;padding:1px 7px;font-size:11px" data-toggle-epigraph>展开</button>
      </div>
      <p class="fangsong" style="margin:0;font-size:12.5px;line-height:1.65;color:var(--text-main)">${escapeHtml(excerpt)}</p>
    `;
    let expanded = false;
    const btn = this.epigraphEl.querySelector('[data-toggle-epigraph]');
    const p = this.epigraphEl.querySelector('p');
    btn.onclick = () => {
      expanded = !expanded;
      p.textContent = expanded ? bm.epigraph : excerpt;
      btn.textContent = expanded ? '收起' : '展开';
    };
  }

  /**
   * 响应原地图点选或快捷领主点击
   * 重要约束：处于领主或受召提督模式时，点选普通据点只更新左下角舆图详卡，绝不悄悄切回无地冒险者
   */
  selectSite(code, { pan = false } = {}) {
    const hasLord = Object.hasOwn(this.catalog.lords, code);
    if (hasLord) {
      this.lastLordCode = code;
      this.siteCode = code;
    } else if (this.role === 'adventurer') {
      this.siteCode = code;
    }
    const activeLord = this.catalog.lords[this.siteCode];
    const previewLands =
      this.role !== 'adventurer' && activeLord ? Object.keys(activeLord.lands || {}) : [this.siteCode];
    this.mapView.setPreviewLands(previewLands);
    this.mapView.selectSite(code, { pan, notify: false });
    this.renderCharter();
    this.mapView.refreshActions();
  }

  setRole(role) {
    if (!['lord', 'admiral', 'adventurer'].includes(role)) return;
    this.role = role;
    if (role !== 'adventurer' && !Object.hasOwn(this.catalog.lords, this.siteCode)) {
      this.siteCode = this.lastLordCode || 's_jinchang';
    }
    const activeLord = this.catalog.lords[this.siteCode];
    const previewLands =
      this.role !== 'adventurer' && activeLord ? Object.keys(activeLord.lands || {}) : [this.siteCode];
    this.mapView.setPreviewLands(previewLands);
    this.mapView.selectSite(this.siteCode, { pan: true, notify: false });
    this.renderCharter();
    this.mapView.refreshActions();
  }

  /**
   * 渲染到原地图 .site-card 底部的快捷行动条（同源 iframe 内）
   */
  renderInspectorActions(site, _live, container) {
    const hasLord = Object.hasOwn(this.catalog.lords, site.code);
    const parts = [];
    if (hasLord) {
      const lord = this.catalog.lords[site.code];
      parts.push(
        `<button type="button" class="hmi-ext-btn ${this.siteCode === site.code && this.role === 'lord' ? 'is-active' : ''}" data-insp-act="pick-lord">以 ${escapeHtml(lord.name)} 开局</button>`
      );
      parts.push(
        `<button type="button" class="hmi-ext-btn ${this.siteCode === site.code && this.role === 'admiral' ? 'is-active' : ''}" data-insp-act="pick-admiral">受 ${escapeHtml(lord.name)} 召唤</button>`
      );
    }
    parts.push(
      `<button type="button" class="hmi-ext-btn ${this.siteCode === site.code && this.role === 'adventurer' ? 'is-active' : ''}" data-insp-act="pick-adv">在此作无地冒险者</button>`
    );
    container.innerHTML = parts.join('');
    container.onclick = (e) => {
      const btn = e.target.closest('[data-insp-act]');
      if (!btn) return;
      const act = btn.dataset.inspAct;
      if (act === 'pick-lord') {
        this.role = 'lord';
        this.selectSite(site.code, { pan: false });
      } else if (act === 'pick-admiral') {
        this.role = 'admiral';
        this.selectSite(site.code, { pan: false });
      } else if (act === 'pick-adv') {
        this.role = 'adventurer';
        this.selectSite(site.code, { pan: false });
      }
    };
  }

  validateCurrentPayload() {
    const { min, max, total } = this.catalog.creation || { min: 6, max: 20, total: 72 };
    if (this.role === 'lord') {
      return { ok: true, payload: { role: 'lord', siteCode: this.siteCode } };
    }
    const form = this.role === 'admiral' ? this.admiralForm : this.adventurerForm;
    const name = String(form.heroName || '').trim();
    if (!name || name.length > 16) return { ok: false, error: '姓名须为 1–16 字' };
    const age = Number(form.age);
    if (!Number.isInteger(age) || age < 14 || age > 80) return { ok: false, error: '年龄须为 14–80 整数' };
    const appearance = String(form.appearance || '').trim();
    if (!appearance || appearance.length > 60) return { ok: false, error: '外貌描述须为 1–60 字' };
    const sum = Object.values(form.stats).reduce((a, b) => a + Number(b || 0), 0);
    for (const [k, v] of Object.entries(form.stats)) {
      if (!Number.isInteger(v) || v < min || v > max) {
        return { ok: false, error: `${k}须在 ${min}–${max} 之间` };
      }
    }
    if (sum > total) return { ok: false, error: `六维总和 ${sum} 超过上限 ${total}` };

    if (this.role === 'admiral') {
      return {
        ok: true,
        payload: {
          role: 'admiral',
          siteCode: this.siteCode,
          heroName: name,
          gender: form.gender,
          age,
          appearance,
          stats: { ...form.stats },
        },
      };
    }
    return {
      ok: true,
      payload: {
        role: 'adventurer',
        siteCode: this.siteCode,
        heroName: name,
        gender: form.gender,
        age,
        appearance,
        originId: form.originId,
        wealthId: form.wealthId,
        hexiPilot: this.siteCode === 's_jinchang' ? Boolean(form.hexiPilot) : false,
        stats: { ...form.stats },
      },
    };
  }

  refreshPortrait() {
    const site = this.catalog.sites.find(s => s.code === this.siteCode);
    this.charterEl.querySelector('[data-opening-art]').innerHTML = this._renderArt(site, this.catalog.lords[this.siteCode]);
    this._bindArtEvents();
  }

  renderCharter() {
    const site = this.catalog.sites.find((s) => s.code === this.siteCode) || this.catalog.sites[0];
    const lord = this.catalog.lords[this.siteCode];
    const validation = this.validateCurrentPayload();
    const lordCodes = Object.keys(this.catalog.lords || {});

    let bodyHtml = '';
    if (this.role === 'lord' && lord) {
      bodyHtml = this._renderLordBody(site, lord, lordCodes);
    } else if (this.role === 'admiral' && lord) {
      bodyHtml = this._renderAdmiralBody(site, lord, lordCodes);
    } else {
      bodyHtml = this._renderAdventurerBody(site);
    }

    const manor = this.role !== 'adventurer' && !!lord?.lands?.[site.code];
    const dwelling = scenery(site.name, manor, manor && ['城市','城镇'].includes(site.kind));
    const primaryLabel =
      this.mode === 'live'
        ? this.busy
          ? '正在建档启程…'
          : '确认建档 · 启程 867'
        : '进入该身份样例预览';
    const roleTitle = this.role === 'lord' && lord
      ? `${lord.name} · 领主`
      : this.role === 'admiral' && lord
        ? `${this.admiralForm.heroName} · 受召提督`
        : `${this.adventurerForm.heroName} · 无地冒险者`;

    if (this._isMobileUi()) {
      this.charterEl.dataset.mobileSheet = this.mobileSheetState;
    }
    this.charterEl.innerHTML = `
      <div class="charter-mobile-handle" id="opening-sheet-handle">
        <button type="button" class="charter-handle-drag" data-sheet-cycle aria-label="切换敕令抽屉高度">
          <span class="charter-handle-pill" aria-hidden="true"></span>
          <span class="charter-handle-summary">${escapeHtml(site.name)} · ${escapeHtml(roleTitle)}</span>
        </button>
        <div class="charter-handle-states" role="group" aria-label="抽屉高度">
          <button type="button" class="charter-state-btn ${this.mobileSheetState === 'collapsed' ? 'is-active' : ''}" data-sheet-state="collapsed">看图</button>
          <button type="button" class="charter-state-btn ${this.mobileSheetState === 'half' ? 'is-active' : ''}" data-sheet-state="half">半屏</button>
          <button type="button" class="charter-state-btn ${this.mobileSheetState === 'expanded' ? 'is-active' : ''}" data-sheet-state="expanded">展开</button>
        </div>
      </div>
      <div class="charter-header">
        <div class="charter-eyebrow">启程敕令 · 公元867年1月1日</div>
        <div class="role-segmented" role="tablist" aria-label="开局身份选择">
          <button type="button" class="role-tab ${this.role === 'lord' ? 'active' : ''}" data-role="lord">特殊领主</button>
          <button type="button" class="role-tab ${this.role === 'admiral' ? 'active' : ''}" data-role="admiral">受召提督</button>
          <button type="button" class="role-tab ${this.role === 'adventurer' ? 'active' : ''}" data-role="adventurer">无地冒险者</button>
        </div>
      </div>

      <div class="charter-body"><div class="badge-row"><span class="hmi-badge info">${escapeHtml(site.name)} · ${dwelling.label}</span></div>${bodyHtml}</div>

      <div class="charter-footer">
        ${!validation.ok ? `<div style="font-size:12px;color:var(--accent-seal);font-weight:700">${escapeHtml(validation.error)}</div>` : ''}
        <button type="button" class="strat-btn is-seal" style="width:100%;padding:8px 12px;font-size:13.5px" id="btn-confirm-start" ${this.busy || !validation.ok ? 'disabled' : ''}>
          ${escapeHtml(primaryLabel)}
        </button>
${
          this.mode === 'preview'
            ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
                <button type="button" class="action-pill-btn" data-sample-jump="lord">瓜州领主样例</button>
                <button type="button" class="action-pill-btn" data-sample-jump="admiral">女提督样例</button>
                <button type="button" class="action-pill-btn" data-sample-jump="adventurer">长安行商样例</button>
                <button type="button" class="action-pill-btn" data-sample-jump="battle">战阵演武样例</button>
              </div>`
            : ''
        }
      </div>
    `;

    this._bindCharterEvents();
    cancelAnimationFrame(this.insetFrame);
    this.insetFrame = requestAnimationFrame(() => this.syncMobileInsets());
  }

  _renderLordQuickStrip(lordCodes) {
    return `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--text-sub);margin-bottom:5px">
          <strong style="color:var(--text-main)">十二方特殊领主</strong>
          <span>点击或点图切换据点</span>
        </div>
        <div class="lord-quick-chips">
          ${lordCodes
            .map((code) => {
              const l = this.catalog.lords[code];
              const s = this.catalog.sites.find((x) => x.code === code);
              return `<button type="button" class="lord-chip ${code === this.siteCode ? 'active' : ''}" data-pick-lord="${escapeHtml(code)}">
                ${escapeHtml(s?.name || '')} · ${escapeHtml(l.name)}
              </button>`;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  _renderArt(site, lord) {
    if (this.role === 'adventurer') return renderCgThumbnail(resolveSiteCg(site, this.art));
    const portraitUri = resolveLordPortraitUri(site, lord, this.art, { mode: 'full', w: 224 });
    const modChar = lookupModCharacter(lord.name, this.art);
    const lordCg = resolveEventCg(`lord_${lord.key}`, this.art);

    return `
      ${renderCgThumbnail(lordCg)}

      <div class="lord-showcase">
        ${
          portraitUri
            ? `<button type="button" class="portrait-btn" data-inspect-char="${escapeHtml(lord.name)}" ${modChar ? 'title="点击欣赏全幅立绘与换装"' : 'disabled'}>
                <img class="lord-portrait-frame" src="${portraitUri}" alt="${escapeHtml(lord.name)}">
                ${modChar && modChar.sc > 1 ? `<span class="portrait-skin-pill num">${modChar.sc}装</span>` : ''}
              </button>`
            : ''
        }
        <div class="lord-identity">
          ${this.role === 'admiral' ? `
          <div style="font-size:11px;font-weight:700;color:var(--accent-port);letter-spacing:0.06em">召唤者仍在原职 · 委以协理军政</div>
          <h4>${escapeHtml(lord.name)}</h4>
          <div class="sub">${escapeHtml(lord.title)} · 驻守${escapeHtml(site.name)}</div>` : `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <h4>${escapeHtml(lord.name)}</h4>
            ${
              modChar
                ? `<button type="button" class="action-pill-btn" style="min-height:22px;padding:1px 7px;font-size:11px" data-inspect-char="${escapeHtml(lord.name)}">立绘 / 换装</button>`
                : ''
            }
          </div>
          <div class="sub">${escapeHtml(lord.title)}</div>`}
          <p class="appearance">${escapeHtml(lord.appearance)}</p>
        </div>
      </div>`;
  }

  _renderLordBody(site, lord, lordCodes) {
    const sixNames = this.catalog.stats || ['外交', '军事', '管理', '谋略', '学识', '勇武'];
    const lands = Object.entries(lord.lands || {});
    const armyEntries = Object.entries(lord.army || {});
    const totalSquads = armyEntries.reduce((a, [, n]) => a + Number(n || 0), 0);
    return `
      ${this._renderLordQuickStrip(lordCodes)}
      <div data-opening-art style="display:contents">${this._renderArt(site, lord)}</div>

${
        lord.bio
          ? `<div class="lord-lore-box">
              <div class="lord-lore-hd">${ICONS.anchor} 势力志略</div>
              <p class="fangsong">${escapeHtml(lord.bio)}</p>
            </div>`
          : ''
      }

      ${
        lord.projectDesc
          ? `<details class="lord-project-details">
              <summary><span>大型工程与志向</span><span class="lord-project-hint">展开 / 收起</span></summary>
              <p class="fangsong">${escapeHtml(lord.projectDesc)}</p>
            </details>`
          : ''
      }

      <div class="badge-row">
        <span class="hmi-badge gold num">${ICONS.coin} 起家 ${lord.gold} 金</span>
        <span class="hmi-badge info num">直辖领地 ${lands.length} 处</span>
        <span class="hmi-badge norm num">常备军籍 ${totalSquads} 队</span>
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--text-sub);margin-bottom:5px">
          <strong style="color:var(--text-main)">人物六维</strong>
          <span>特长：${escapeHtml((lord.skills || []).join(' · '))}</span>
        </div>
        <div class="attr-grid">
          ${sixNames
            .map((k, i) => {
              const v = lord.stats?.[i] ?? 10;
              return `
                <div class="attr-card" style="padding:6px 8px">
                  <div class="attr-head">
                    <span class="attr-name">${SIX_STAT_ICONS[k] || ''}${escapeHtml(k)}</span>
                    <span class="attr-val num">${v}</span>
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--text-sub);margin-bottom:5px">
          <strong style="color:var(--text-main)">初始常备军籍</strong>
          <span class="num">${totalSquads} 队</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${armyEntries
            .map(([name, squads]) => {
              const def = findRegimentDef(this.catalog, name);
              const uri = getRegimentArtUri(this.catalog, this.art, name);
              return `
                <div class="mini-army-row">
                  ${uri ? `<div class="bg"><img src="${uri}" alt=""></div>` : ''}
                  <div class="fg">
                    <div style="min-width:0">
                      <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
                        <strong style="font-size:13px;color:#fff4dc">${escapeHtml(name)}</strong>
                        ${def ? `<span style="font-size:10.5px;color:#e7cf98">${escapeHtml(def.unitClass)}</span>` : ''}
                      </div>
                      ${def ? renderUnitProfileBadges(def) : ''}
                    </div>
                    <span class="hmi-badge gold num" style="flex-shrink:0;background:rgba(20,14,10,0.78);color:#ffe49b;border-color:rgba(226,184,102,0.55)">${squads} 队</span>
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      </div>

      ${
        lord.item
          ? `<div class="data-card" style="padding:8px 10px;font-size:12px">
              <span style="color:var(--text-sub)">随身信物：</span><strong>${escapeHtml(lord.item[0])}</strong> — <span class="fangsong" style="color:var(--text-sub)">${escapeHtml(lord.item[1])}</span>
            </div>`
          : ''
      }
    `;
  }

  _renderAdmiralBody(site, lord, lordCodes) {
    const f = this.admiralForm;
    const sixNames = this.catalog.stats || ['外交', '军事', '管理', '谋略', '学识', '勇武'];
    const sum = Object.values(f.stats).reduce((a, b) => a + Number(b || 0), 0);
    const totalCap = this.catalog.creation?.total || 72;
    return `
      ${this._renderLordQuickStrip(lordCodes)}
      <div data-opening-art style="display:contents">${this._renderArt(site, lord)}</div>

      <div class="form-row">
        <div class="field-group">
          <label for="adm-name">提督姓名</label>
          <input id="adm-name" class="field-input" maxlength="16" value="${escapeHtml(f.heroName)}" data-form="admiral" data-field="heroName">
        </div>
        <div class="field-group">
          <label>性别与称谓</label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px">
            <button type="button" class="action-pill-btn ${f.gender === '女' ? 'is-active' : ''}" data-adm-gender="女">女提督</button>
            <button type="button" class="action-pill-btn ${f.gender === '男' ? 'is-active' : ''}" data-adm-gender="男">男提督</button>
          </div>
        </div>
      </div>

      <div class="form-row">
        <div class="field-group">
          <label for="adm-age">年龄（14–80）</label>
          <input id="adm-age" type="number" min="14" max="80" class="field-input num" value="${escapeHtml(f.age)}" data-form="admiral" data-field="age">
        </div>
        <div class="field-group">
          <label>起点与库银</label>
          <div class="field-input" style="background:var(--bg-subtle)">${escapeHtml(site.name)} · 沿用领主 ${lord.gold} 金</div>
        </div>
      </div>

      <div class="field-group">
        <label for="adm-app">外貌特征（60字以内）</label>
        <input id="adm-app" class="field-input" maxlength="60" value="${escapeHtml(f.appearance)}" data-form="admiral" data-field="appearance">
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--text-sub);margin-bottom:5px">
          <strong style="color:var(--text-main)">提督六维（6–20）</strong>
          <span class="num" style="font-weight:700;color:${sum > totalCap ? 'var(--accent-seal)' : 'var(--accent-gold)'}">${sum} /${totalCap}</span>
        </div>
        <div class="attr-grid">
          ${sixNames
            .map(
              (k) => `
            <div class="attr-card" style="padding:6px 8px">
              <div class="attr-head">
                <span class="attr-name">${escapeHtml(k)}</span>
                <div class="stat-stepper">
                  <button type="button" class="stat-step-btn" data-stat-form="admiral" data-stat-key="${k}" data-delta="-1">−</button>
                  <strong class="num" style="min-width:18px;text-align:center">${f.stats[k]}</strong>
                  <button type="button" class="stat-step-btn" data-stat-form="admiral" data-stat-key="${k}" data-delta="1">+</button>
                </div>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  _renderAdventurerBody(site) {
    const f = this.adventurerForm;
    const sixNames = this.catalog.stats || ['外交', '军事', '管理', '谋略', '学识', '勇武'];
    const sum = Object.values(f.stats).reduce((a, b) => a + Number(b || 0), 0);
    const totalCap = this.catalog.creation?.total || 72;
    const isGuazhou = site.code === 's_jinchang';

    return `
      <div data-opening-art style="display:contents">${this._renderArt(site)}</div>

      <div class="data-card accent-left" style="padding:8px 10px;font-size:12.5px">
        起行据点：<strong>${escapeHtml(site.name)}</strong>
        <span style="color:var(--text-sub);margin-left:6px">${escapeHtml(site.majorRegion)} · 舆图任选 115 处</span>
      </div>

      <div class="form-row">
        <div class="field-group">
          <label for="adv-name">旅人姓名</label>
          <input id="adv-name" class="field-input" maxlength="16" value="${escapeHtml(f.heroName)}" data-form="adventurer" data-field="heroName">
        </div>
        <div class="field-group">
          <label>性别与年龄</label>
          <div style="display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:4px">
            <button type="button" class="action-pill-btn ${f.gender === '男' ? 'is-active' : ''}" style="padding:4px" data-adv-gender="男">男</button>
            <button type="button" class="action-pill-btn ${f.gender === '女' ? 'is-active' : ''}" style="padding:4px" data-adv-gender="女">女</button>
            <input type="number" min="14" max="80" class="field-input num" value="${escapeHtml(f.age)}" data-form="adventurer" data-field="age">
          </div>
        </div>
      </div>

      <div>
        <div style="font-size:11.5px;font-weight:700;color:var(--text-main);margin-bottom:5px">江湖出身</div>
        <div class="choice-grid">
          ${(this.catalog.origins || [])
            .map(
              (o) => `
            <button type="button" class="choice-card ${f.originId === o.id ? 'active' : ''}" data-origin="${escapeHtml(o.id)}">
              <strong>${escapeHtml(o.name)}</strong>
              <span>${escapeHtml(o.tag)}</span>
            </button>`
            )
            .join('')}
        </div>
      </div>

      <div>
        <div style="font-size:11.5px;font-weight:700;color:var(--text-main);margin-bottom:5px">行囊家资</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
          ${(this.catalog.wealth || [])
            .map(
              (w) => `
            <button type="button" class="choice-card ${f.wealthId === w.id ? 'active' : ''}" data-wealth="${escapeHtml(w.id)}">
              <strong>${escapeHtml(w.label)}</strong>
              <span class="num">${w.gold} 金</span>
            </button>`
            )
            .join('')}
        </div>
      </div>

      <div class="field-group">
        <label for="adv-app">外貌特征（60字以内）</label>
        <input id="adv-app" class="field-input" maxlength="60" value="${escapeHtml(f.appearance)}" data-form="adventurer" data-field="appearance">
      </div>

      ${
        isGuazhou
          ? `<label class="quill-check" style="font-size:12.5px;color:var(--text-main);padding:7px 10px;border:1px solid var(--strip-border);background:var(--bg-subtle);border-radius:var(--radius-sm)">
              <input type="checkbox" id="chk-hexi-pilot" ${f.hexiPilot ? 'checked' : ''}>
              <span>启用河西试点（仅限瓜州起行）</span>
            </label>`
          : ''
      }

      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--text-sub);margin-bottom:5px">
          <strong style="color:var(--text-main)">六维分配（6–20）</strong>
          <span class="num" style="font-weight:700;color:${sum > totalCap ? 'var(--accent-seal)' : 'var(--accent-gold)'}">${sum} / ${totalCap}</span>
        </div>
        <div class="attr-grid">
          ${sixNames
            .map(
              (k) => `
            <div class="attr-card" style="padding:6px 8px">
              <div class="attr-head">
                <span class="attr-name">${escapeHtml(k)}</span>
                <div class="stat-stepper">
                  <button type="button" class="stat-step-btn" data-stat-form="adventurer" data-stat-key="${k}" data-delta="-1">−</button>
                  <strong class="num" style="min-width:18px;text-align:center">${f.stats[k]}</strong>
                  <button type="button" class="stat-step-btn" data-stat-form="adventurer" data-stat-key="${k}" data-delta="1">+</button>
                </div>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  _bindCharterEvents() {
    const cycleBtn = this.charterEl.querySelector('[data-sheet-cycle]');
    if (cycleBtn) cycleBtn.onclick = () => this.cycleMobileSheetState();
    this.charterEl.querySelectorAll('[data-sheet-state]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.sheetState === this.mobileSheetState));
      btn.onclick = () => this.setMobileSheetState(btn.dataset.sheetState);
    });
    this.charterEl.querySelectorAll('[data-role]').forEach((btn) => {
      btn.onclick = () => this.setRole(btn.dataset.role);
    });
    this.charterEl.querySelectorAll('[data-pick-lord]').forEach((btn) => {
      btn.onclick = () => this.selectSite(btn.dataset.pickLord, { pan: true });
    });
    this.charterEl.querySelectorAll('[data-adm-gender]').forEach((btn) => {
      btn.onclick = () => {
        this.admiralForm.gender = btn.dataset.admGender;
        this.renderCharter();
      };
    });
    this.charterEl.querySelectorAll('[data-adv-gender]').forEach((btn) => {
      btn.onclick = () => {
        this.adventurerForm.gender = btn.dataset.advGender;
        this.renderCharter();
      };
    });
    this.charterEl.querySelectorAll('[data-origin]').forEach((btn) => {
      btn.onclick = () => {
        const origin = (this.catalog.origins || []).find((o) => o.id === btn.dataset.origin);
        if (!origin) return;
        this.adventurerForm.originId = origin.id;
        this.adventurerForm.appearance = origin.appearance;
        this.adventurerForm.stats = { ...origin.stats };
        this.renderCharter();
      };
    });
    this.charterEl.querySelectorAll('[data-wealth]').forEach((btn) => {
      btn.onclick = () => {
        this.adventurerForm.wealthId = btn.dataset.wealth;
        this.renderCharter();
      };
    });
    this.charterEl.querySelectorAll('[data-stat-form]').forEach((btn) => {
      btn.onclick = () => {
        const form = btn.dataset.statForm === 'admiral' ? this.admiralForm : this.adventurerForm;
        const key = btn.dataset.statKey;
        const delta = Number(btn.dataset.delta);
        const { min, max, total } = this.catalog.creation || { min: 6, max: 20, total: 72 };
        const next = (form.stats[key] || 10) + delta;
        if (next < min || next > max) return;
        const sum = Object.values(form.stats).reduce((a, b) => a + b, 0) + delta;
        if (delta > 0 && sum > total) return;
        form.stats[key] = next;
        this.renderCharter();
      };
    });
    this.charterEl.querySelectorAll('[data-form]').forEach((input) => {
      input.oninput = () => {
        const form = input.dataset.form === 'admiral' ? this.admiralForm : this.adventurerForm;
        const field = input.dataset.field;
        form[field] = field === 'age' ? Number(input.value) : input.value;
      };
      input.onchange = () => this.renderCharter();
    });
    const hexiChk = this.charterEl.querySelector('#chk-hexi-pilot');
    if (hexiChk) {
      hexiChk.onchange = () => {
        this.adventurerForm.hexiPilot = hexiChk.checked;
      };
    }
    const startBtn = this.charterEl.querySelector('#btn-confirm-start');
    if (startBtn) {
      startBtn.onclick = () => {
        const latest = this.validateCurrentPayload();
        if (!latest.ok) return;
        this.onConfirmStart?.(latest.payload);
      };
    }
    this.charterEl.querySelectorAll('[data-sample-jump]').forEach((btn) => {
      btn.onclick = () => this.onOpenSample?.(btn.dataset.sampleJump);
    });
    this._bindArtEvents();
  }

  _bindArtEvents() {
    this.charterEl.querySelectorAll('[data-inspect-char]').forEach((btn) => {
      btn.onclick = () => this.onInspectCharacter({ name: btn.dataset.inspectChar, id: lookupModCharacter(btn.dataset.inspectChar, this.art).id });
    });
    this.charterEl.querySelectorAll('[data-open-cg-src]').forEach((btn) => {
      btn.querySelector('img').onerror = () => btn.remove();
      btn.onclick = () => this.onOpenCg?.({ src: btn.dataset.openCgSrc, title: btn.dataset.openCgTitle || '' });
    });
  }
}

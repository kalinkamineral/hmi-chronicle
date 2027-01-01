import { isShipRow } from './map-people.mjs?v=bf7a177f';
// 原卡状态栏 UI 基底司署卷册：
// 1) 人物与抽卡（10 格六维刻度卡 + 三池抽卡 + 结识人物）
// 2) 领地与税账（城市风评条 + 控制/民心双进度条 + 治理/升阶）
// 3) 军籍与战阵（原卡全幅大图兵种卡 + 纯图标攻防克制条 + 战中回合面板）
// 4) 行营与庄园（CK3 像素全景画布 + 10 菱形槽位 + 右侧深漆建筑详情与开工抽屉 + 罗德岛独立栏位）
// 5) 任务与委托（特殊舰娘任务树 + 国家与特殊决议 + 已知人物任务 + 佣兵布告栏）

import { capitalPlots } from './capital-estate.mjs?v=bf7a177f';
import { courtText } from './court-text.mjs?v=bf7a177f';
import { scenery } from './residence.mjs?v=bf7a177f';
import {
  escapeHtml,
  formatGameDate,
  getProtagonistInfo,
  resolveHeroPortraitUri,
  resolveCharacterPortraitUri,
  renderPortraitImage,
  findRegimentDef,
  findFacilityDef,
  renderRegimentArtImg,
  getFacilityArtUri,
  outerSlotCapacity,
  shortFacilityLabel,
  formatSixStatEffect,
  parseUnitProfile,
  renderUnitProfileBadges,
  sumTotalSquads,
  signedGold,
  ICONS,
  SIX_STAT_ICONS,
} from './format.mjs?v=bf7a177f';

const TABS = [
  { id: 'overview', label: '人物与抽卡', short: '人物', icon: ICONS.navHero },
  { id: 'domains', label: '领地与税账', short: '领地', icon: ICONS.navDomain },
  { id: 'army', label: '军籍与战阵', short: '军籍', icon: ICONS.navArmy },
  { id: 'manor', label: '行营与庄园', short: '庄园', icon: ICONS.navCamp },
  { id: 'quests', label: '任务与委托', short: '任务', icon: ICONS.navQuests },
];

const MEMO_PLACEHOLDER_RE = /^(无|暂无|none|null|n\/a|-|—|--)$/i;
const MEMO_KNOWN_KEYS = new Set([
  'row_id', 'id',
  '任务名称', '标题', '名称', '事项',
  '详细描述', '内容', '描述', '详情', '备忘',
  '关联角色', '相关人物', '关联人物', '角色',
  '任务时限', '时限', '期限',
  '进度及后果', '进度', '后果', '状态',
]);

function cleanFieldText(val) {
  if (val == null) return '';
  if (typeof val === 'string') {
    const s = val.trim();
    return s && !MEMO_PLACEHOLDER_RE.test(s) ? s : '';
  }
  if (typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  if (Array.isArray(val)) {
    return val.map(cleanFieldText).filter(Boolean).join('、');
  }
  if (typeof val === 'object') {
    return Object.entries(val)
      .map(([k, v]) => {
        const text = cleanFieldText(v);
        return text ? `${k}：${text}` : '';
      })
      .filter(Boolean)
      .join('；');
  }
  return '';
}

function splitPeopleList(val) {
  const raw = Array.isArray(val)
    ? val.flatMap((v) => String(v ?? '').split(/[;；,，、/|]+/))
    : String(val ?? '').split(/[;；,，、/|]+/);
  const seen = new Set();
  const list = [];
  for (const part of raw) {
    const name = cleanFieldText(part);
    if (name && !seen.has(name)) {
      seen.add(name);
      list.push(name);
    }
  }
  return list;
}

export function normalizeMemoEntry(m) {
  if (typeof m === 'string') {
    const text = cleanFieldText(m);
    return {
      rowId: null,
      title: '',
      body: text,
      summaryNote: '',
      characters: [],
      deadline: '',
      progress: '',
      extras: [],
    };
  }
  if (!m || typeof m !== 'object') {
    return {
      rowId: null,
      title: '',
      body: '',
      summaryNote: '',
      characters: [],
      deadline: '',
      progress: '',
      extras: [],
    };
  }

  const rawRowId = m.row_id ?? m.id ?? null;
  const rowId = rawRowId != null && Number.isFinite(Number(rawRowId)) ? Number(rawRowId) : null;
  const rawTitle = cleanFieldText(m.任务名称 ?? m.标题 ?? m.名称 ?? m.事项);
  const rawBody = cleanFieldText(m.详细描述 ?? m.内容 ?? m.描述 ?? m.详情 ?? m.备忘);
  const characters = splitPeopleList(m.关联角色 ?? m.相关人物 ?? m.关联人物 ?? m.角色);
  const deadline = cleanFieldText(m.任务时限 ?? m.时限 ?? m.期限);
  const progress = cleanFieldText(m.进度及后果 ?? m.进度 ?? m.后果 ?? m.状态);

  const extras = [];
  for (const [key, val] of Object.entries(m)) {
    if (MEMO_KNOWN_KEYS.has(key)) continue;
    const text = cleanFieldText(val);
    if (text) extras.push({ key, value: text });
  }

  let title = '';
  let body = '';
  let summaryNote = '';

  if (rawTitle && rawBody && rawTitle !== rawBody) {
    if (rawTitle.length <= 26) {
      title = rawTitle;
      body = rawBody;
    } else {
      body = rawBody;
      summaryNote = rawTitle;
    }
  } else if (rawTitle) {
    if (rawTitle.length <= 26) {
      title = rawTitle;
    } else {
      body = rawTitle;
    }
  } else if (rawBody) {
    body = rawBody;
  }

  return {
    rowId,
    title,
    body,
    summaryNote,
    characters,
    deadline,
    progress,
    extras,
  };
}

export function renderMemoItemHtml(m, idx = 0) {
  const item = normalizeMemoEntry(m);
  const num = item.rowId ?? idx + 1;
  const numLabel = `#${String(num).padStart(2, '0')}`;
  const hasContent =
    item.title ||
    item.body ||
    item.summaryNote ||
    item.deadline ||
    item.progress ||
    item.characters.length ||
    item.extras.length;

  return `
    <article class="memo-card">
      <div class="memo-card-head">
        <div class="memo-card-lead">
          <span class="memo-tag">备忘 ${escapeHtml(numLabel)}</span>
          ${item.title ? `<strong class="memo-title">${escapeHtml(item.title)}</strong>` : ''}
        </div>
        ${item.deadline ? `<span class="hmi-badge warn memo-deadline">时限 · ${escapeHtml(item.deadline)}</span>` : ''}
      </div>
      ${item.body ? `<div class="memo-body">${escapeHtml(item.body)}</div>` : ''}
      ${
        item.summaryNote
          ? `<div class="memo-context"><span class="memo-context-label">前情</span><span class="memo-context-text">${escapeHtml(item.summaryNote)}</span></div>`
          : ''
      }
      ${
        item.progress
          ? `<div class="memo-progress"><span class="memo-progress-label">进度与后果</span><span class="memo-progress-text">${escapeHtml(item.progress)}</span></div>`
          : ''
      }
      ${
        item.extras.length
          ? `<div class="memo-extras">${item.extras
              .map(
                (e) =>
                  `<div class="memo-extra-row"><span class="memo-extra-key">${escapeHtml(e.key)}</span><span class="memo-extra-val">${escapeHtml(e.value)}</span></div>`
              )
              .join('')}</div>`
          : ''
      }
      ${!hasContent ? '<div class="memo-empty">（空白备忘）</div>' : ''}
      ${
        item.characters.length
          ? `<div class="memo-chars">${item.characters
              .map((name) => `<span class="memo-char-chip">${escapeHtml(name)}</span>`)
              .join('')}</div>`
          : ''
      }
    </article>`;
}

function relationStanceClass(stance) {
  const s = cleanFieldText(stance);
  if (!s) return '';
  if (/(亲近|友善|盟友|信赖|合作|效忠|同盟|和睦|有效|准募|已缔结)/.test(s)) return 'good';
  if (/(敌对|仇视|交恶|戒备|紧张|冲突|冷淡|失效|已解除)/.test(s)) return 'dang';
  if (/(中立|观望|审慎|试探|雇佣|暂离)/.test(s)) return 'norm';
  return 'info';
}

function renderRelationItemHtml(n) {
  const name = cleanFieldText(n?.名称) || '未命名关系';
  const stance = cleanFieldText(n?.立场);
  const presence = cleanFieldText(n?.存在状态);
  const desc = cleanFieldText(n?.关系说明);
  const chars = splitPeopleList(n?.关联角色);
  const stanceCls = relationStanceClass(stance);
  const showPresence = presence && presence !== '存续';
  return `
    <div class="relation-item">
      <div class="relation-item-head">
        <strong class="relation-name">${escapeHtml(name)}</strong>
        <div class="badge-row">
          ${stance ? `<span class="hmi-badge ${stanceCls}">${escapeHtml(stance)}</span>` : ''}
          ${showPresence ? `<span class="hmi-badge norm">${escapeHtml(presence)}</span>` : ''}
        </div>
      </div>
      ${desc ? `<div class="card-muted-text fangsong relation-desc">${escapeHtml(desc)}</div>` : ''}
      ${
        chars.length
          ? `<div class="memo-chars is-compact">${chars
              .map((c) => `<span class="memo-char-chip">${escapeHtml(c)}</span>`)
              .join('')}</div>`
          : ''
      }
    </div>`;
}

const STANCES = [
  { id: 'assault', label: '猛攻冲阵' },
  { id: 'hold', label: '固守待机' },
  { id: 'flank', label: '侧翼包抄' },
  { id: 'normal', label: '稳步接战' },
  { id: 'retreat', label: '鸣金撤退' },
];

// 对应 560x350 像素底图的真实地基坐标
const CAMP_SLOT_COORDS = [
  [22, 52],
  [78, 52],
  [30.5, 79],
  [69.5, 79],
  [14, 67],
  [86, 67],
  [16, 36],
  [84, 36],
  [37, 65],
  [63, 65],
];

const PORT_SLOT_COORDS = [
  [13, 39], [87, 39], [13, 67], [32, 67], [68, 67],
  [26, 31], [74, 31], [22, 52], [78, 52], [87, 67],
];

function lockedSlotHint(slotNo) {
  if (slotNo <= 5) return '主建筑「大帐」升至 Lv.2 开放（或改建汉尼拔级陆地战舰）';
  if (slotNo <= 6) return '主建筑「大帐」升至 Lv.3 开放（或改建汉尼拔级陆地战舰）';
  if (slotNo <= 8) return '主建筑升为「汉尼拔级陆地战舰」Lv.1 开放（共 8 槽）';
  return '主建筑升为「汉尼拔级陆地战舰」Lv.2 开放（满额 10 槽）';
}

function facilityBadgeCls(status) {
  const s = String(status || '').trim();
  if (s === '可用') return 'good';
  if (s === '在建' || s === '检修') return 'norm';
  if (s === '停工') return 'warn';
  if (s === '受损') return 'dang';
  return '';
}

const STANDARD_BUILD_DAYS = [0, 7, 10, 14, 20, 25, 30];

function extractIsoDate(raw) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(raw || '').trim());
  return m ? m[1] : '0867-01-01';
}

function diffGameDays(fromIso, toIso) {
  const a = Date.parse(fromIso);
  const b = Date.parse(toIso);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function parseBuildTicket(row, curIsoDate) {
  const m = /^目标Lv\.(\d)｜验收日(\d{4}-\d{2}-\d{2})｜(新建|升级)｜/.exec(String(row?.工程记录 || ''));
  if (!m) return null;
  const targetLv = Number(m[1]);
  const dueDate = m[2];
  const kind = m[3];
  const daysLeft = diffGameDays(curIsoDate, dueDate);
  return { targetLv, dueDate, kind, daysLeft };
}

function estimateBuildDuration(def, targetLv, builtRows, catalog) {
  const baseDays = STANDARD_BUILD_DAYS[targetLv] || 7;
  let speedRank = 0;
  const helperId = def?.camp
    ? targetLv > 1 && def.id !== 'baggage'
      ? 'baggage'
      : ''
    : def?.id !== 'hm_workshop'
      ? 'hm_workshop'
      : '';
  if (helperId && Array.isArray(builtRows)) {
    for (const r of builtRows) {
      if (r.设施状态 !== '可用') continue;
      const d = findFacilityDef(catalog, r.设施名);
      if (d?.id === helperId) {
        speedRank = Math.max(speedRank, Math.ceil((Number(r.等级) || 1) / 2));
      }
    }
  }
  const pct = [0, 10, 15, 20][speedRank] || 0;
  const days = Math.max(1, Math.ceil((baseDays * (100 - pct)) / 100));
  return { baseDays, days, pct };
}

export class LedgerView {
  constructor({
    catalog,
    art,
    onAction,
    onOpenDrawModal,
    onOpenBattleModal,
    onFocusSite,
    isMappedPerson,
    onInspectPerson,
    onFillPrompt,
    onTabChange,
    onDismissBattle,
    onCampaignOrders,
    onLoadError,
    openModal,
    closeModal,
  }) {
    this.catalog = catalog;
    this.art = art;
    this.onAction = onAction;
    this.onOpenDrawModal = onOpenDrawModal;
    this.onOpenBattleModal = onOpenBattleModal;
    this.onFocusSite = onFocusSite;
    this.isMappedPerson = isMappedPerson;
    this.onInspectPerson = onInspectPerson;
    this.onFillPrompt = onFillPrompt;
    this.onTabChange = onTabChange;
    this.onDismissBattle = onDismissBattle;
    this.onCampaignOrders = onCampaignOrders;
    this.onLoadError = onLoadError;
    this.openModal = openModal;
    this.closeModal = closeModal;

    this.winEl = document.getElementById('win-ledger');
    this.tabsEl = document.getElementById('ledger-tabs');
    this.dockEl = this.winEl.querySelector('.ledger-dock');
    this.contentEl = document.getElementById('ledger-content');
    this.tabsEl.onkeydown = event => {
      const index = TABS.findIndex(t => t.id === this.activeTab);
      const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      this.tabsEl.children[(next + TABS.length) % TABS.length].click();
    };
    this.subdrawerEl = document.getElementById('ledger-subdrawer');
    this.subdrawerBackdropEl = document.getElementById('ledger-subdrawer-backdrop');
    if (this.subdrawerBackdropEl) {
      this.subdrawerBackdropEl.onclick = () => this.clearSubdrawer();
    }
    this.activeTab = 'overview';

    // 军籍页招募目录展开态与左侧二级详情抽屉选中项
    this.recruitOpen = false;
    this.recruitFilter = 'common'; // 'common' | 'port' | 'regional'
    this.recruitOnlyAvailable = false;
    this.selectedArmyItem = null; // { kind: "active", rowId } | { kind: "catalog", name }

    // 庄园/行营全景与右侧抽屉状态
    this.manorSelected = 'slot:1'; // 'main' | 'slot:N'
    this.manorDrawerOpen = true;
    this.manorCatalogId = '';
    this.courtPreview = null;

    // 活动中心（宴会与港区研学）表单状态
    this.activityTab = 'feast'; // 'feast' | 'study'
    this.feastTier = 'elegant';
    this.feastSelectedGuests = null; // Set<string> | null
    this.studyAcademy = 'guazhou_naval';
    this.studyFocusStat = '';
    this.studyCompanion = '';
    this.activitySaveId = '';

    // NEOFORCE 联络处表单状态
    this.nfTab = 'gifts'; // 'gifts' | 'boons'
    this.nfArtifactRowId = '';
    this.nfSaveId = '';
    this.domainSubtab = 'overview'; // 'overview' | 'buildings' | 'laws' | 'vassals'
    this.domainCardOpen = new Map();
    this.domainBldgOpen = new Map();

    this._lastState = null;
    this.hexiView = {};
    this.decisionHolyFilter = 'owned'; // 'owned' | 'all' | 'navy' | 'holy' | 'clover'
    this.battleStage = null;
    this._battleStagePromise = null;
    this._renderGen = 0;
  }

  async _ensureBattleStage() {
    if (this.battleStage) return this.battleStage;
    if (!this._battleStagePromise) {
      this._battleStagePromise = import('./battle-stage.mjs?v=bf7a177f').then(({ BattleStageController }) => {
        this.battleStage = new BattleStageController();
        return this.battleStage;
      });
    }
    return this._battleStagePromise;
  }

  setTab(id) {
    if (TABS.some((t) => t.id === id)) {
      if (this.activeTab !== id) {
        this.selectedArmyItem = null;
        this.contentEl.scrollTop = 0;
      }
      this.activeTab = id;
      if (id !== "army") {
        this._hideSubdrawer();
        this.battleStage?.unmount();
      }
    }
  }

  pauseBattleStage() {
    this.selectedArmyItem = null;
    this._hideSubdrawer();
    this._renderGen += 1;
    this.battleStage?.unmount();
  }

  resetBattleStage() {
    this._renderGen += 1;
    this.battleStage?.unmount();
    this.battleStage?.reset();
  }

  hasSubdrawerOpen() {
    return Boolean(this.subdrawerEl?.classList.contains("is-open"));
  }

  clearSubdrawer() {
    const origin = this.contentEl.querySelector('[data-army-select][aria-pressed="true"]');
    this.selectedArmyItem = null;
    this._hideSubdrawer();
    if (origin) {
      origin.classList.remove('is-selected');
      origin.setAttribute('aria-pressed', 'false');
      origin.focus({ preventScroll: true });
    }
  }

  _hideSubdrawer() {
    if (!this.subdrawerEl) return;
    this.dockEl.inert = false;
    this.subdrawerEl.classList.remove("is-open", "is-overlay");
    this.subdrawerEl.setAttribute("aria-hidden", "true");
    this.subdrawerEl.innerHTML = "";
    if (this.subdrawerBackdropEl) {
      this.subdrawerBackdropEl.classList.remove("is-open");
      this.subdrawerBackdropEl.setAttribute("aria-hidden", "true");
    }
  }

  syncSubdrawerPosition() {
    if (!this.subdrawerEl || !this.winEl) return;
    if (!this.subdrawerEl.classList.contains("is-open")) return;
    const isMobile = document.getElementById('app-root')?.getAttribute('data-ui-mode') === 'mobile';
    this.dockEl.inert = isMobile;
    if (isMobile) {
      this.subdrawerEl.classList.add("is-overlay");
      if (this.subdrawerBackdropEl) {
        this.subdrawerBackdropEl.classList.add("is-open");
        this.subdrawerBackdropEl.setAttribute("aria-hidden", "false");
      }
      return;
    }
    if (this.subdrawerBackdropEl) {
      this.subdrawerBackdropEl.classList.remove("is-open");
      this.subdrawerBackdropEl.setAttribute("aria-hidden", "true");
    }
    const navShell = document.getElementById("ledger-drag-handle");
    if (navShell) {
      const navH = Math.ceil(navShell.getBoundingClientRect().height);
      if (navH > 20) this.winEl.style.setProperty("--ledger-nav-h", `${navH}px`);
    }
    const rect = this.winEl.getBoundingClientRect();
    const needOverlay = window.innerWidth <= 760 || rect.left < 396;
    this.subdrawerEl.classList.toggle("is-overlay", needOverlay);
  }

  render(state) {
    const renderGen = ++this._renderGen;
    const onSceneError = error => {
      if (this._renderGen === renderGen) this.onLoadError(error);
    };
    if (this._lastState?.save?.id !== state.save?.id ||
        this._lastState?.options?.residence.courtStage !== state.options?.residence.courtStage) {
      this.courtPreview = null;
    }
    this.manorContext = null;
    this._lastState = state;
    const { mode, save, options, busy, battlePlayback = null, saveKey = '' } = state;
    if (!save) return;
    const resolvedSaveKey = saveKey || save.id || 'offline';
    if (this.hexiView.saveId !== resolvedSaveKey) {
      this.hexiView = { saveId: resolvedSaveKey, folded: Boolean(this.hexiView.folded) };
    }
    const inBattle = Boolean(save.battle);
    if (inBattle && this.activeTab !== 'army') {
      this.setTab('army');
    }

    this.tabsEl.innerHTML = TABS.map((t) => {
      let countHtml = '';
      if (t.id === 'domains') {
        const dl = options?.domainLimit;
        const domCnt = save.tables?.domains?.length || 0;
        const vasCnt = options?.vassalSummary?.count || save.vassals?.length || 0;
        if (dl && (domCnt > 0 || vasCnt > 0)) {
          countHtml = `<span class="nav-btn-count num ${dl.overLimit > 0 ? 'is-danger' : ''}" title="直辖 ${dl.current}/${dl.limit}${vasCnt ? ` · 封臣 ${vasCnt} 处` : ''}">${dl.current}/${dl.limit}</span>`;
        } else if (domCnt > 0) {
          countHtml = `<span class="nav-btn-count num">${domCnt}</span>`;
        }
      } else if (t.id === 'army') {
        const squads = sumTotalSquads(save);
        const defCount = (options?.defensiveSieges || []).length;
        countHtml = inBattle
          ? '<span class="nav-btn-count" style="background:var(--accent-seal);color:#fff">战中</span>'
          : defCount > 0
            ? `<span class="nav-btn-count" style="background:var(--accent-seal);color:#fff">守城${defCount}</span>`
            : `<span class="nav-btn-count num">${squads}队</span>`;
      } else if (t.id === 'manor') {
        const built = save.tables?.facilities?.length || 0;
        const camp = save.tables?.camp?.[0];
        const cap = camp ? outerSlotCapacity(camp.主建筑, camp.主建筑等级) : 4;
        countHtml = `<span class="nav-btn-count num">${built}/${cap}</span>`;
      } else if (t.id === 'quests') {
        const decReady =
          (options?.decisions || []).filter((d) => d.canExecute).length +
          (options?.oathCandidates || []).filter((c) => c.canOath).length;
        const count = (save.tables?.quests?.length || 0) + (save.tables?.contracts?.length || 0) + decReady;
        if (count > 0) countHtml = `<span class="nav-btn-count num">${count}</span>`;
      }
      const active = this.activeTab === t.id;
      return `<button type="button" role="tab" class="nav-btn" title="${escapeHtml(t.label)}" aria-pressed="${active}" aria-selected="${active}" aria-controls="ledger-content" tabindex="${active ? 0 : -1}" data-tab="${t.id}">
        ${t.icon}<span class="nav-label">${escapeHtml(t.label)}</span><span class="nav-label-short" aria-hidden="true">${t.short}</span>${countHtml}</button>`;
    }).join('');

    this.tabsEl.onclick = (e) => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      this.setTab(btn.dataset.tab);
      this.render(this._lastState);
      this.onTabChange?.(this.activeTab);
      const activeBtn = this.tabsEl.querySelector('[aria-selected="true"]');
      activeBtn?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      activeBtn?.focus({ preventScroll: true });
    };

    if (this.activeTab === 'overview') {
      this.contentEl.innerHTML = this._renderOverview({ mode, save, options, busy, inBattle });
    } else if (this.activeTab === 'domains') {
      this.contentEl.innerHTML = this._renderDomains({ mode, save, options, busy, inBattle });
    } else if (this.activeTab === 'army') {
      this.contentEl.innerHTML = this._renderArmy({
        mode,
        save,
        options,
        busy,
        inBattle,
        battlePlayback,
      });
      const displayBattle = save.battle || (battlePlayback?.battle || null);
      const stageMount = this.contentEl.querySelector('[data-battle-stage-mount]');
      if (displayBattle && stageMount) {
        this._ensureBattleStage().then((stage) => {
          if (this._renderGen !== renderGen || this.activeTab !== 'army' || !stageMount.isConnected) return;
          stage.mount(stageMount);
          stage.syncBattle(displayBattle, battlePlayback?.event || null);
        }, onSceneError);
      } else {
        this.battleStage?.unmount();
      }
    } else if (this.activeTab === 'manor') {
      this.contentEl.innerHTML = this._renderManor({ mode, save, options, busy, inBattle });
      const scene = this.contentEl.querySelector('canvas[data-landscape]');
      if (scene) {
        const landscape = scene.dataset.landscape;
        const isPort = options.residence.isPortSettlement;
        import('./inland-estate.mjs?v=bf7a177f').then(({ drawEstate }) => {
          if (this._renderGen !== renderGen || !scene.isConnected) return;
          drawEstate(scene, landscape, isPort);
        }, onSceneError);
      }
    } else {
      this.contentEl.innerHTML = this._renderQuests({ mode, save, options, busy, inBattle });
      const treeHost = this.contentEl.querySelector('.hexi-tree');
      if (treeHost) {
        import('./story-tree.mjs?v=bf7a177f').then(({ mountStoryTree }) => {
          if (this._renderGen !== renderGen || this.activeTab !== 'quests' || !treeHost.isConnected) return;
          mountStoryTree(treeHost, save.tables.strongholds, this.hexiView, {
            save,
            catalog: this.catalog,
            vassals: save.vassals || [],
            openModal: this.openModal,
            closeModal: this.closeModal,
            art: this.art,
            saveKey: resolvedSaveKey,
            onAction: this.onAction,
            storyActions: options?.storyActions || {},
            mode,
            busy,
            inBattle,
          });
        }, onSceneError);
      }
    }

    if (this.activeTab === 'army') {
      this._renderArmySubdrawer({ mode, save, options, busy, inBattle });
    } else {
      this._hideSubdrawer();
      this.battleStage?.unmount();
    }

    this._bindContentEvents({ mode, save, options, busy });
  }

  /* =====================================================================
     1. 人物与抽卡（10 格六维刻度卡 + 三池抽卡 + 人物档案与行囊）
     ===================================================================== */
  _renderOverview({ mode, save, options, busy, inBattle }) {
    const hero = getProtagonistInfo(save, this.catalog);
    const portraitUri = resolveHeroPortraitUri(save, this.catalog, this.art);
    const sixNames = this.catalog.stats || ['外交', '军事', '管理', '谋略', '学识', '勇武'];
    const effects = options?.effects || {};
    const holyCost = effects.holyBuildCost ?? 100;
    const drawPools = options?.drawPools || {};
    const shipCost = drawPools.ship?.cost ?? holyCost;
    const griffinCost = drawPools.griffin?.cost ?? 100;
    const arkPool = drawPools.arknights || {
      unlocked: false,
      cost: 100,
      reason: '请先在「任务与委托 → 决议」中开启「明日方舟起源」',
    };
    const rhodesActive = Boolean(options?.rhodes?.active);
    const oathByName = new Map((options?.oathCandidates || []).map((c) => [c.name, c]));
    const chars = save.tables?.characters || [];
    const items = save.tables?.items || [];
    const eq = options?.equipment || null;
    const baseStats = effects.baseStats || hero.sixStats || {};
    const eqBonus = effects.equipmentBonus || eq?.bonuses || {};
    const canAct = mode === 'live' && !busy && !inBattle;
    const hpCls = hero.stamina >= 60 ? 'good' : hero.stamina >= 30 ? 'warn' : 'danger';
    const stCls = hero.stress <= 35 ? 'port' : hero.stress <= 70 ? 'warn' : 'danger';

    return `
      <div class="panel-section">
        <div class="data-card accent-left">
          <div style="display:flex;gap:12px;align-items:flex-start">
            ${renderPortraitImage(hero.name, portraitUri, { className: 'lord-portrait-frame ledger-hero-portrait', w: 360 })}
            <div style="flex:1;min-width:0">
              <div class="card-head" style="margin-bottom:4px">
                <div>
                  <div class="card-title" style="font-size:16px">${escapeHtml(hero.name)}</div>
                  <div class="card-sub">${escapeHtml(hero.identity)} · ${escapeHtml(hero.gender)}${hero.age ? ` · ${escapeHtml(hero.age)}岁` : ''}</div>
                </div>
                <span class="hmi-badge gold">${escapeHtml(hero.location)}</span>
              </div>
              <div class="card-muted-text fangsong">${escapeHtml(hero.appearance)}</div>
              ${hero.situation ? `<div class="card-body-text" style="margin-top:4px">近况：${escapeHtml(hero.situation)}</div>` : ''}
              ${
                hero.specialties.length
                  ? `<div class="badge-row" style="margin-top:6px">
                      ${hero.specialties
                        .map((sp) => `<span class="hmi-badge info">${escapeHtml(sp.name)} <b class="num">${sp.value}</b></span>`)
                        .join('')}
                    </div>`
                  : ''
              }
            </div>
          </div>

          <div class="grid-2" style="margin-top:9px">
            <div class="meter-wrap">
              <div class="meter-head"><span>体力</span><b class="num">${hero.stamina} / 100</b></div>
              <div class="progress-bar"><div class="progress-fill ${hpCls}" style="width:${Math.max(0, Math.min(100, hero.stamina))}%"></div></div>
            </div>
            <div class="meter-wrap">
              <div class="meter-head"><span>压力</span><b class="num">${hero.stress} / 100</b></div>
              <div class="progress-bar"><div class="progress-fill ${stCls}" style="width:${Math.max(0, Math.min(100, hero.stress))}%"></div></div>
            </div>
          </div>
        </div>
      </div>

      <div class="panel-section">
        <div class="panel-section-title">
          <span>基础六维 · ${escapeHtml(hero.name)}</span>
          <span class="section-meta">${eq?.bonusSummary ? `装备加成 ${escapeHtml(eq.bonusSummary)}` : '常人基准 10 · 满值 30'}</span>
        </div>
        <div class="attr-grid">
          ${sixNames
            .map((k) => {
              const baseVal = Number(baseStats[k] ?? hero.sixStats[k] ?? 0);
              const addVal = Number(eqBonus[k] ?? 0);
              const val = baseVal + addVal;
              const lit = Math.round(Math.max(0, Math.min(30, val)) / 3);
              const pips = Array.from({ length: 10 }, (_, idx) => `<span class="attr-pip ${idx < lit ? 'is-on' : ''}"></span>`).join('');
              const eff = formatSixStatEffect(k, val, effects);
              return `
                <div class="attr-card">
                  <div class="attr-top">
                    <span class="attr-name">${SIX_STAT_ICONS[k] || ''}${escapeHtml(k)}</span>
                    <span class="attr-num-wrap">
                      <span class="attr-num num">${val}</span>
                      ${addVal > 0 ? `<span class="attr-bonus-tag num" title="基础 ${baseVal} + 装备 ${addVal}">+${addVal}</span>` : ''}
                    </span>
                  </div>
                  <div class="attr-pips">${pips}</div>
                  ${eff ? `<div class="attr-effect">${escapeHtml(eff)}</div>` : ''}
                </div>`;
            })
            .join('')}
        </div>
      </div>

      ${this._renderEquipmentPanel({ eq, canAct })}

      <div class="panel-section">
        <div class="panel-section-title">
          <span>抽卡 · 派遣 · 寻访</span>
          <span class="section-meta num">舰娘抽卡 ${shipCost} 金 · 初始好感 ${effects.holyBuildInitFavor ?? 20} / 信任 ${effects.holyBuildInitTrust ?? 25}</span>
        </div>
        <div class="draw-pool-grid">
          <div class="data-card accent-left draw-pool-card">
            <div class="card-head"><div class="card-title">${ICONS.anchor} 舰娘抽卡</div><span class="hmi-badge gold num">${shipCost}金</span></div>
            <div class="card-muted-text" style="margin-bottom:8px">以资材进行单抽，迎接舰娘入队。学识享减免。</div>
            <button type="button" class="strat-btn is-gold" style="width:100%" data-open-draw="ship">${ICONS.dice}<span>开启抽卡池</span></button>
          </div>
          <div class="data-card port-left draw-pool-card">
            <div class="card-head"><div class="card-title">${ICONS.griffin} 格里芬支援</div><span class="hmi-badge info num">${griffinCost}金</span></div>
            <div class="card-muted-text" style="margin-bottom:8px">委托格里芬派遣战术人形担任随队顾问。</div>
            <button type="button" class="strat-btn is-primary" style="width:100%" data-open-draw="griffin">${ICONS.griffin}<span>选择派遣</span></button>
          </div>
          <div class="data-card accent-left draw-pool-card ${arkPool.unlocked ? '' : 'is-pool-locked'}">
            <div class="card-head">
              <div class="card-title">${ICONS.arknights} 罗德岛寻访</div>
              <span class="hmi-badge ${arkPool.unlocked ? 'gold' : 'norm'} num">${arkPool.unlocked ? `${arkPool.cost}金` : '未解锁'}</span>
            </div>
            <div class="card-muted-text" style="margin-bottom:8px">${
              arkPool.unlocked
                ? `经罗德岛人事渠道寻访泰拉干员${arkPool.cost < 100 ? `（人事办公室减免至 ${arkPool.cost} 金）` : ''}。`
                : escapeHtml(arkPool.reason || '需先开启明日方舟起源并点出「准时下班」')
            }</div>
            ${
              arkPool.unlocked
                ? `<button type="button" class="strat-btn is-primary" style="width:100%" data-open-draw="arknights">${ICONS.arknights}<span>干员寻访</span></button>`
                : `<div class="pool-lock-actions">
                    <button type="button" class="strat-btn" style="flex:1" data-jump-tab="${rhodesActive ? 'manor' : 'quests'}">${ICONS.scroll}<span>${rhodesActive ? '去罗德岛点出准时下班' : '去决议开启方舟起源'}</span></button>
                    <button type="button" class="action-pill-btn" data-open-draw="arknights">${ICONS.arknights}<span>浏览名单</span></button>
                  </div>`
            }
          </div>
        </div>
      </div>

      ${this._renderActivityPanel({ mode, save, options, busy, inBattle })}

      <div class="stack-list">
        <div class="data-card">
          <div class="card-head"><div class="card-title">结识人物</div><span class="hmi-badge num">${chars.length} 位</span></div>
          ${
            chars.length
              ? chars
                  .map((c) => {
                    const st = (save.tables?.stats || []).find((s) => s.角色姓名 === c.姓名) || {};
                    const uri = resolveCharacterPortraitUri(c.姓名, this.catalog, this.art);
                    const isHere = c.在场状态 === '在场';
                    const oathInfo = oathByName.get(c.姓名);
                    return `
                      <div style="display:flex;gap:8px;align-items:flex-start;padding:7px 0;border-top:1px dashed var(--border-light)">
                        ${renderPortraitImage(c.姓名, uri, { className: 'ledger-character-portrait' })}
                        <div style="min-width:0;flex:1">
                          <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap">
                            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                              <strong>${escapeHtml(c.姓名)}</strong>
                              ${oathInfo?.oathed ? '<span class="hmi-badge seal">婚舰 · 已誓约</span>' : ''}
                            </div>
                            <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
                              ${oathInfo?.canOath ? `<button type="button" class="strat-btn is-seal" style="padding:2px 8px;min-height:24px;font-size:11.5px" data-act="oath" data-name="${escapeHtml(c.姓名)}" ${canAct ? '' : 'disabled'}>${ICONS.oath}<span>缔结誓约</span></button>` : ''}
                              ${oathInfo?.oathed ? `<button type="button" class="action-pill-btn" data-replay-oath="${escapeHtml(c.姓名)}">重温誓约</button>` : ''}
                              ${isShipRow(c) || this.isMappedPerson(c) ? `<button class="action-pill-btn" data-inspect-person="${escapeHtml(c.姓名)}">交涉</button>` : ''}
                              <span class="hmi-badge ${isHere ? 'good' : ''}">${escapeHtml(c.在场状态 || '离场')}</span>
                            </div>
                          </div>
                          <div class="card-sub">${escapeHtml(c.一句话介绍 || c.角色类型 || '')}</div>
                          <div class="badge-row" style="margin-top:4px">
                            ${st.好感度 !== '' && st.好感度 !== undefined ? `<span class="hmi-badge gold num">好感 ${escapeHtml(st.好感度)}</span>` : ''}
                            ${st.信任度 !== '' && st.信任度 !== undefined ? `<span class="hmi-badge info num">信任 ${escapeHtml(st.信任度)}</span>` : ''}
                          </div>
                        </div>
                      </div>`;
                  })
                  .join('')
              : '<div class="empty-state">尚未结识同行者，可通过抽卡或正文行止结缘。</div>'
          }
        </div>

        <div class="data-card" data-inventory-card>
          <div class="card-head"><div class="card-title">随身行囊</div><span class="hmi-badge num">${(eq?.inventory || items).length} 件</span></div>
          ${
            (eq?.inventory || items).length
              ? (eq?.inventory || items.map((it) => ({ rowId: it.row_id, name: it.物品名称, qty: it.数量 ?? 1, state: it.状态 || '', desc: it.描述 || '', equippable: false })))
                  .map((it) => {
                    const targetOccupied = Boolean(it.preferredSlot && eq?.equippedMap?.[it.preferredSlot]);
                    const actionBtn = it.equippedSlot
                      ? `<button type="button" class="strat-btn is-sm" data-act="equip" data-mode="unequip" data-slot-id="${escapeHtml(it.equippedSlot)}" ${canAct ? '' : 'disabled'}>卸下</button>`
                      : it.equippable
                        ? `<button type="button" class="strat-btn is-sm is-primary" data-act="equip" data-mode="equip" data-row-id="${it.rowId}" data-slot-id="${escapeHtml(it.preferredSlot || '')}" ${canAct ? '' : 'disabled'}>${targetOccupied ? '替换穿戴' : '穿戴'}</button>`
                        : '';
                    return `
                    <div class="inv-item-row" data-inv-item="${escapeHtml(it.name)}">
                      <div class="inv-item-head">
                        <div class="inv-item-title-wrap">
                          <strong>${escapeHtml(it.name)}</strong>
                          ${it.bonusText ? `<span class="hmi-badge good num">${escapeHtml(it.bonusText)}</span>` : ''}
                          ${it.equippedSlot ? `<span class="hmi-badge info">已装备 · ${escapeHtml(it.equippedSlotLabel || '')}</span>` : ''}
                        </div>
                        <div class="inv-item-actions">
                          <span class="hmi-badge gold num">×${escapeHtml(it.qty ?? 1)} · ${escapeHtml(it.state || '在手')}</span>
                          ${actionBtn}
                        </div>
                      </div>
                      ${it.desc ? `<div class="card-muted-text fangsong" style="margin-top:2px">${escapeHtml(it.desc)}</div>` : ''}
                    </div>`;
                  })
                  .join('')
              : '<div class="empty-state">行囊目前空空如也。</div>'
          }
        </div>
      </div>
    `;
  }

  _renderEquipmentPanel({ eq, canAct }) {
    if (!eq || !Array.isArray(eq.slots) || !eq.slots.length) return '';
    const mainSlots = eq.slots.filter((s) => s.group === 'gear');
    const trinketSlots = eq.slots.filter((s) => s.group === 'trinket');
    const renderSlot = (s) => {
      const filled = Boolean(s.itemName);
      const masterCls = filled && s.rarity === 'masterwork' ? ' is-masterwork' : '';
      return `
        <div class="equip-slot-card ${filled ? 'is-filled' : 'is-empty'}${masterCls}" data-equip-slot="${escapeHtml(s.id)}">
          <div class="equip-slot-head">
            <span class="equip-slot-label">${escapeHtml(s.label)}</span>
            ${
              filled
                ? `<button type="button" class="strat-btn is-sm" data-act="equip" data-mode="unequip" data-slot-id="${escapeHtml(s.id)}" ${canAct ? '' : 'disabled'}>卸下</button>`
                : '<span class="equip-slot-empty-tag">空置</span>'
            }
          </div>
          ${
            filled
              ? `<div class="equip-slot-name">${escapeHtml(s.itemName)}</div>
                 ${s.bonusText ? `<div class="equip-slot-bonus num">${escapeHtml(s.bonusText)}</div>` : ''}
                 ${s.desc ? `<div class="equip-slot-desc fangsong">${escapeHtml(s.desc)}</div>` : ''}`
              : `<div class="equip-slot-hint">${escapeHtml(s.emptyHint || '可从下方随身行囊穿戴')}</div>`
          }
        </div>`;
    };
    return `
      <div class="panel-section" data-equipment-panel>
        <div class="panel-section-title">
          <span>装备栏与饰品栏</span>
          <span class="section-meta num">已穿戴 ${eq.equippedCount || 0}/${eq.slots.length}${eq.bonusSummary ? ` · ${escapeHtml(eq.bonusSummary)}` : ''}</span>
        </div>
        <div class="equip-group">
          <div class="equip-group-title">主装备（武器 · 甲胄 · 冠冕 · 印信）</div>
          <div class="equip-grid">${mainSlots.map(renderSlot).join('')}</div>
        </div>
        <div class="equip-group">
          <div class="equip-group-title">随身饰品（4 槽位）</div>
          <div class="equip-grid">${trinketSlots.map(renderSlot).join('')}</div>
        </div>
      </div>`;
  }

  _renderActivityPanel({ mode, save, options, busy, inBattle }) {
    const actState = options?.activity || null;
    if (!actState) return '';
    if (this.activitySaveId !== (save?.id || 'offline')) {
      this.activitySaveId = save?.id || 'offline';
      this.feastSelectedGuests = null;
      this.studyFocusStat = '';
      this.studyCompanion = '';
    }
    const canAct = mode === 'live' && !busy && !inBattle && !save.campaign;
    const active = actState.active;
    const history = actState.history || [];
    const blocked = actState.blockedReason || (mode !== 'live' ? '预览模式暂不可发起活动' : '');

    if (active) {
      const isFeast = active.kind === 'feast';
      const logLines = (active.log || []).slice(-4);
      if (isFeast) {
        const guests = active.guests || [];
        const arrived = guests.filter((g) => g.arrived);
        const waiting = guests.filter((g) => !g.arrived);
        const firstArrived = arrived[0]?.name || '';
        return `
          <div class="panel-section activity-panel" data-activity-panel>
            <div class="panel-section-title">
              <span class="ico-heading">${ICONS.feast}<span>活动进行中 · ${escapeHtml(active.title)}</span></span>
              <span class="section-meta">${active.phase === 'waiting' ? '候客赴约期' : `第 ${active.daysElapsed}/${active.durationDays} 日`}</span>
            </div>
            <div class="data-card seal-left">
              <div class="card-head">
                <div>
                  <div class="card-title">${ICONS.feast}<span>${escapeHtml(active.title)}</span></div>
                  <div class="card-sub">地点：${escapeHtml(active.hostSiteName)} · ${active.phase === 'waiting' ? `预计最迟 ${escapeHtml(active.startedDate)} 开席` : `预计 ${escapeHtml(active.endDate)} 结宴`}</div>
                </div>
                <span class="hmi-badge ${active.phase === 'waiting' ? 'gold' : 'seal'}">${active.phase === 'waiting' ? `在途 ${waiting.length} 人` : '开席中'}</span>
              </div>
              <div class="stack-list" style="gap:5px;margin:8px 0">
                ${guests
                  .map(
                    (g) => `
                    <div class="activity-guest-item" style="cursor:default">
                      <span><strong>${escapeHtml(g.name)}</strong> <small style="color:var(--text-muted)">（${escapeHtml(g.source)}）</small></span>
                      <span class="hmi-badge ${g.arrived ? 'good' : 'gold'} num">${g.arrived ? '已抵宴席' : `自${escapeHtml(g.fromName)}在途 · 尚余 ${g.daysLeft} 日`}</span>
                    </div>`
                  )
                  .join('')}
              </div>
              ${logLines.length ? `<div class="siege-log-box" style="margin-bottom:8px">${logLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>` : ''}
              <div class="badge-row">
                ${
                  active.phase === 'waiting'
                    ? `<button type="button" class="strat-btn is-gold" data-act="activity" data-mode="wait_guests" ${canAct ? '' : 'disabled'}>${ICONS.hourglass}<span>静候诸客齐至</span></button>`
                    : `
                      <button type="button" class="strat-btn is-gold" data-act="activity" data-mode="interact" data-subaction="toast" ${canAct ? '' : 'disabled'}>${ICONS.toast}<span>举杯祝酒（推进1日）</span></button>
                      <button type="button" class="strat-btn is-primary" data-act="activity" data-mode="interact" data-subaction="chat" data-guest-name="${escapeHtml(firstArrived)}" ${canAct ? '' : 'disabled'}>${ICONS.chat}<span>移席私谈${firstArrived ? ` · ${escapeHtml(firstArrived)}` : ''}</span></button>
                      <button type="button" class="strat-btn" data-act="activity" data-mode="interact" data-subaction="council" ${canAct ? '' : 'disabled'}>${ICONS.council}<span>席间议政（推进1日）</span></button>
                      <button type="button" class="strat-btn" data-act="activity" data-mode="finish" ${canAct ? '' : 'disabled'}>${ICONS.check}<span>提前结宴</span></button>
                    `
                }
                <button type="button" class="action-pill-btn" data-act="activity" data-mode="cancel" ${canAct ? '' : 'disabled'}>取消活动</button>
              </div>
            </div>
          </div>`;
      }
      // study
      const pct = Math.max(0, Math.min(100, Number(active.progress) || 0));
      return `
        <div class="panel-section activity-panel" data-activity-panel>
          <div class="panel-section-title">
            <span class="ico-heading">${ICONS.study}<span>港区研学 · ${escapeHtml(active.academyName)}</span></span>
            <span class="section-meta num">主修 ${escapeHtml(active.focusStat)} · 进度 ${pct}%</span>
          </div>
          <div class="data-card port-left">
            <div class="card-head">
              <div>
                <div class="card-title">${ICONS.study}<span>${escapeHtml(active.academyName)}（${escapeHtml(active.siteName)}）</span></div>
                <div class="card-sub">主修：${escapeHtml(active.focusStat)}${active.companion ? ` · 同窗：${escapeHtml(active.companion)}` : ''} · 周期 ${active.daysElapsed}/${active.durationDays} 日</div>
              </div>
              <span class="hmi-badge port num">${pct}%</span>
            </div>
            ${active.flavor ? `<div class="card-muted-text fangsong" style="margin:6px 0">${escapeHtml(active.flavor)}</div>` : ''}
            <div class="progress-bar" style="margin:6px 0 8px"><div class="progress-fill port" style="width:${pct}%"></div></div>
            ${logLines.length ? `<div class="siege-log-box" style="margin-bottom:8px">${logLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>` : ''}
            <div class="badge-row">
              <button type="button" class="strat-btn is-primary" data-act="activity" data-mode="interact" data-subaction="lecture" ${canAct ? '' : 'disabled'}>${ICONS.lecture}<span>听讲笔记（2日 · +40%）</span></button>
              <button type="button" class="strat-btn is-gold" data-act="activity" data-mode="interact" data-subaction="explore" ${canAct ? '' : 'disabled'}>${ICONS.explore}<span>游历风土（2日 · 减压）</span></button>
              <button type="button" class="strat-btn" data-act="activity" data-mode="interact" data-subaction="seminar" ${canAct ? '' : 'disabled'}>${ICONS.seminar}<span>同窗夜话（1日 · 增谊）</span></button>
              <button type="button" class="action-pill-btn" data-act="activity" data-mode="finish" ${canAct ? '' : 'disabled'}>${ICONS.check}<span>即刻结业</span></button>
              <button type="button" class="action-pill-btn" data-act="activity" data-mode="cancel" ${canAct ? '' : 'disabled'}>中途离校</button>
            </div>
          </div>
        </div>`;
    }

    const feastTiers = actState.feastTiers || [];
    const invitees = actState.invitees || [];
    const academies = actState.academies || [];
    const companions = actState.companions || [];
    const sixNames = this.catalog.stats || ['外交', '军事', '管理', '谋略', '学识', '勇武'];
    if (!this.feastSelectedGuests) {
      this.feastSelectedGuests = new Set(invitees.slice(0, Math.min(3, invitees.length)).map((g) => g.name));
    }
    const selectedAc = academies.find((a) => a.id === this.studyAcademy) || academies[0];
    if (selectedAc && !this.studyFocusStat) {
      this.studyFocusStat = selectedAc.recommended?.[0] || '学识';
    }

    const feastForm = `
      <div class="stack-list" style="gap:8px">
        <div class="badge-row">
          ${feastTiers
            .map(
              (t) => `
              <button type="button" class="action-pill-btn ${this.feastTier === t.id ? 'is-active' : ''}" data-feast-tier="${escapeHtml(t.id)}">
                ${ICONS.feast}<span>${escapeHtml(t.label)} · ${t.cost}金 / ${t.duration}日</span>
              </button>`
            )
            .join('')}
        </div>
        ${(() => {
          const curTier = feastTiers.find((t) => t.id === this.feastTier) || feastTiers[0];
          return curTier ? `<div class="card-muted-text fangsong">${escapeHtml(curTier.desc)}（压力 -${curTier.stressRelief} · 到场好感 +${curTier.favorGain}）</div>` : '';
        })()}
        <div class="card-sub">选择受邀宾客（远方已相识舰娘将按真实路程旅行赴约）：</div>
        ${
          invitees.length
            ? `<div class="activity-guest-grid">
                ${invitees
                  .map((g) => {
                    const checked = this.feastSelectedGuests.has(g.name);
                    return `
                      <label class="activity-guest-item">
                        <span class="activity-guest-left">
                          <input type="checkbox" data-feast-guest="${escapeHtml(g.name)}" ${checked ? 'checked' : ''}>
                          <strong>${escapeHtml(g.name)}</strong>
                          <small style="color:var(--text-muted)">${escapeHtml(g.source)}</small>
                        </span>
                        <span class="hmi-badge ${g.travelDays === 0 ? 'good' : 'gold'} num">${g.travelDays === 0 ? '在场 · 即刻入席' : `行程 ${g.travelDays} 日（${g.km}km）`}</span>
                      </label>`;
                  })
                  .join('')}
              </div>`
            : '<div class="empty-state">尚无在场同僚或已相识的舰娘可供邀请。</div>'
        }
        <div class="badge-row">
          <button type="button" class="strat-btn is-gold" data-act="activity" data-mode="start_feast" ${canAct && invitees.length ? '' : 'disabled'}>${ICONS.feast}<span>发出请柬 · 筹办宴会</span></button>
          ${blocked ? `<span class="card-sub">${escapeHtml(blocked)}</span>` : ''}
        </div>
      </div>`;

    const studyForm = `
      <div class="stack-list" style="gap:8px">
        <div class="stack-list" style="gap:6px">
          ${academies
            .map(
              (ac) => `
              <div class="academy-option ${ac.id === selectedAc?.id ? 'is-selected' : ''}" data-study-academy="${escapeHtml(ac.id)}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                  <strong class="ico-heading">${ICONS.study}<span>${escapeHtml(ac.name)} · ${escapeHtml(ac.siteName)}</span></strong>
                  <div class="badge-row">
                    <span class="hmi-badge gold num">${ac.cost}金</span>
                    <span class="hmi-badge info num">${ac.days}日${ac.travelDays > 0 ? ` · 路程${ac.travelDays}日` : ' · 当地'}</span>
                  </div>
                </div>
                <div class="card-muted-text fangsong">${escapeHtml(ac.flavor)}</div>
                <div class="card-sub">推荐主修：${escapeHtml((ac.recommended || []).join(' / '))}</div>
              </div>`
            )
            .join('')}
        </div>
        <div class="badge-row" style="align-items:center">
          <label class="card-sub">主修能力
            <select class="field-input" id="study-focus-select" style="width:auto;margin-left:6px;min-height:28px;padding:2px 8px">
              ${sixNames.map((k) => `<option value="${escapeHtml(k)}" ${this.studyFocusStat === k ? 'selected' : ''}>${escapeHtml(k)}（当前 ${actState.heroSix?.[k] ?? 10}）</option>`).join('')}
            </select>
          </label>
          ${
            companions.length
              ? `<label class="card-sub">同行同窗
                  <select class="field-input" id="study-companion-select" style="width:auto;margin-left:6px;min-height:28px;padding:2px 8px">
                    <option value="">独自前往</option>
                    ${companions.map((c) => `<option value="${escapeHtml(c)}" ${this.studyCompanion === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                  </select>
                </label>`
              : ''
          }
        </div>
        <div class="badge-row">
          <button type="button" class="strat-btn is-primary" data-act="activity" data-mode="start_study" ${canAct ? '' : 'disabled'}>${ICONS.study}<span>启程港区研学（结业对应六维 +1）</span></button>
          ${blocked ? `<span class="card-sub">${escapeHtml(blocked)}</span>` : ''}
        </div>
      </div>`;

    return `
      <div class="panel-section activity-panel" data-activity-panel>
        <div class="panel-section-title">
          <span class="ico-heading">${this.activityTab === 'study' ? ICONS.study : ICONS.feast}<span>活动中心 · 短周期宴会与港区研学</span></span>
          <div class="activity-tabs">
            <button type="button" class="action-pill-btn ${this.activityTab === 'feast' ? 'is-active' : ''}" data-activity-tab="feast">${ICONS.feast}<span>举办宴会（3-5日）</span></button>
            <button type="button" class="action-pill-btn ${this.activityTab === 'study' ? 'is-active' : ''}" data-activity-tab="study">${ICONS.study}<span>港区研学（5-7日）</span></button>
          </div>
        </div>
        <div class="data-card accent-left">
          ${this.activityTab === 'study' ? studyForm : feastForm}
          ${
            history.length
              ? `<details style="margin-top:8px"><summary class="card-sub" style="cursor:pointer">近期活动记事（${history.length}）</summary>
                  <div class="siege-log-box" style="margin-top:6px">${history.slice(0, 4).map((h) => `<div>${escapeHtml(h.summary)}</div>`).join('')}</div>
                </details>`
              : ''
          }
        </div>
      </div>`;
  }

  /* =====================================================================
     2. 领地与税账（原卡状态栏城市风评 + 民心控制双条）
     ===================================================================== */
  _renderDomains({ mode, save, options, busy, inBattle }) {
    const domains = save.tables?.domains || [];
    const optDomains = options?.domains || [];
    const hero = getProtagonistInfo(save, this.catalog);
    const f = options?.finance, last = save.lastSettlement;
    if (!f) return '<div class="empty-state">月度财政数据暂未就绪，请刷新页面重试。</div>';
    const dl = options?.domainLimit || null;
    const vassals = options?.vassals || [];
    const vs = options?.vassalSummary || null;
    const canAct = mode === 'live' && !busy && !inBattle;
    const canFeudal = !busy && !inBattle && !save.campaign;
    const canFeudalLive = canAct && !save.campaign;

    const item = (label, value, danger = false) =>
      `<div class="kv-row"><span class="kv-k">${label}</span><b class="kv-v num${danger ? ' is-danger' : ''}">${signedGold(value)}</b></div>`;
    const validSubtabs = ['overview', 'buildings', 'laws', 'vassals'];
    const activeSubtab = validSubtabs.includes(this.domainSubtab) ? this.domainSubtab : 'overview';
    const cardOpenMap = this.domainCardOpen instanceof Map ? this.domainCardOpen : new Map();
    const bldgOpenMap = this.domainBldgOpen instanceof Map ? this.domainBldgOpen : new Map();

    const avgProsperity = domains.length
      ? Math.round(domains.reduce((sum, d) => sum + (Number(d.繁荣度) || 0), 0) / domains.length)
      : 0;
    const avgControl = domains.length
      ? Math.round(domains.reduce((sum, d) => sum + (Number(d.控制力) || 0), 0) / domains.length)
      : 0;
    const bldgDomains = domains
      .map((d, idx) => ({ d, idx, opt: optDomains.find((x) => x.rowId === d.row_id) }))
      .filter((x) => x.opt?.buildings);
    const totalSpecials = bldgDomains.reduce((sum, x) => sum + (x.opt.buildings.specials?.length || 0), 0);
    const builtSpecialsTotal = bldgDomains.reduce(
      (sum, x) => sum + (x.opt.buildings.specials || []).filter((s) => s.built).length,
      0
    );
    const lawsGroups = options?.laws?.groups || [];
    const milExpense = (f.maintenance || 0) + (f.expedition || 0) + (f.march || 0) + (f.siege || 0);

    const kpiStrip = `
      <div class="domain-kpi-grid" data-domain-kpi>
        <div class="domain-kpi-card ${f.net < 0 ? 'is-danger' : 'is-gold'}">
          <span class="domain-kpi-label">月度净结余</span>
          <strong class="domain-kpi-val num">${signedGold(f.net)}/月</strong>
          <span class="domain-kpi-sub num">${hero.gold < 0 ? `欠款 ${-hero.gold} 金` : `库银 ${hero.gold} 金`}</span>
        </div>
        <div class="domain-kpi-card ${dl?.overLimit > 0 ? 'is-danger' : 'is-port'}">
          <span class="domain-kpi-label">直辖规模</span>
          <strong class="domain-kpi-val num">${dl ? `${dl.current}/${dl.limit}` : `${domains.length} 处`}</strong>
          <span class="domain-kpi-sub num">${domains.length ? `均繁 ${avgProsperity} · 均控 ${avgControl}` : '暂无直辖城邑'}</span>
        </div>
        <div class="domain-kpi-card">
          <span class="domain-kpi-label">封臣纳贡</span>
          <strong class="domain-kpi-val num">${vs && vs.count > 0 ? `+${vs.tributeTax} 金/月` : '0 金/月'}</strong>
          <span class="domain-kpi-sub num">${vs && vs.count > 0 ? `${vs.count} 处 · 动员 ${vs.totalLevySquads} 队` : '暂无封臣'}</span>
        </div>
      </div>
    `;

    const subtabs = [
      { id: 'overview', label: '概览城邑', count: domains.length ? String(domains.length) : '' },
      { id: 'buildings', label: '建筑奇观', count: totalSpecials ? `${builtSpecialsTotal}/${totalSpecials}` : (bldgDomains.length ? String(bldgDomains.length) : '') },
      { id: 'laws', label: '内政法案', count: lawsGroups.length ? String(lawsGroups.length) : '' },
      { id: 'vassals', label: '封臣自治', count: vassals.length ? String(vassals.length) : '' },
    ];
    const domainSubtabBar = `
      <nav class="ledger-subnav domain-subtabs" role="tablist" aria-label="领地二级分页">
        ${subtabs
          .map(
            (st) => `
          <button type="button" role="tab" aria-selected="${activeSubtab === st.id ? 'true' : 'false'}" class="ledger-subnav-btn domain-subtab-btn ${activeSubtab === st.id ? 'is-active' : ''}" data-domain-subtab="${st.id}">
            <span>${escapeHtml(st.label)}</span>
            ${st.count ? `<span class="domain-subtab-count num">${escapeHtml(st.count)}</span>` : ''}
          </button>`
          )
          .join('')}
      </nav>
    `;

    const statement = `<details class="domain-statement-fold" data-finance data-ledger-anchor="dom-finance">
      <summary class="domain-statement-summary">
        <span class="domain-statement-title">月度收支明细</span>
        <span class="badge-row">
          <span class="hmi-badge norm num">直辖税 +${f.directTax ?? f.tax}</span>
          ${f.manorTax ? `<span class="hmi-badge good num">庄园 +${f.manorTax}</span>` : ''}
          <span class="hmi-badge norm num">军费 -${milExpense}</span>
          <span class="hmi-badge ${f.net < 0 ? 'dang' : 'good'} num">结余 ${signedGold(f.net)}/月</span>
          <span class="domain-acc-chevron" aria-hidden="true">▾</span>
        </span>
      </summary>
      <div class="domain-statement-body">
      <div class="card-sub">${hero.gold < 0 ? `欠款 ${-hero.gold} 金 · 后续收入先抵扣欠款` : `库银 ${hero.gold} 金`} · 每月 1 日自动结算${vs && vs.count > 0 ? ` · 封臣 ${vs.count} 处（可动员 ${vs.totalLevySquads} 队）` : ''}</div>
      ${f.overLimitLoss > 0
        ? item('直辖月税（原额）', (f.directTax ?? f.tax) + f.overLimitLoss) + item(`超直辖上限折损（-${dl?.penaltyPct || 0}%）`, -f.overLimitLoss, true)
        : item('直辖月税', f.directTax ?? f.tax)}
      ${f.vassalTax ? item('封臣纳贡', f.vassalTax) : ''}
      ${f.manorTax ? item('庄园设施收益', f.manorTax) : ''}
      ${f.specialTax ? item('圣地/罗德岛/星海红利', f.specialTax) : ''}
      ${item('常备军维护', -f.maintenance)}
      ${f.expedition ? item('出征加饷', -f.expedition) : ''}
      ${f.march ? item(`行军补给 · ${f.supplies} 份`, -f.march) : ''}
      ${f.siege ? item('围城开支', -f.siege) : ''}
      <p class="card-muted-text">按当前领地、封臣和军籍估算。月初先恢复港区控制，再计税；封臣军平时军饷由封臣自理，军费按当月军令结算。</p>
      ${last ? `<details><summary>上次月结 · ${escapeHtml(last.date)}　${signedGold(last.net)}</summary>
      ${last.overLimitLoss > 0
        ? item('直辖月税（原额）', (last.directTax ?? last.tax) + last.overLimitLoss) + item('超直辖上限折损', -last.overLimitLoss, true)
        : item('直辖月税', last.directTax ?? last.tax)}
      ${last.vassalTax ? item('封臣纳贡', last.vassalTax) : ''}
      ${last.manorTax ? item('庄园设施收益', last.manorTax) : ''}
      ${last.specialTax ? item('圣地/罗德岛/星海红利', last.specialTax) : ''}
      ${item('常备军维护', -last.maintenance)}${item('出征加饷', -last.expedition)}${item('行军补给', -last.march)}${item('围城开支', -last.siege)}${item('月结时余额', last.balance)}</details>` : ''}
      </div>
    </details>`;

    const overLimitBanner = dl && dl.overLimit > 0
      ? `<div class="domain-limit-alert" data-over-limit-alert>
          <strong>直辖领地超限（${dl.current}/${dl.limit}）</strong>：超出 ${dl.overLimit} 处，所有直辖领地月税折减 <b class="num">-${dl.penaltyPct}%</b>（每月少收 <b class="num">${f.overLimitLoss || 0} 金</b>）。可将多余地产分封给麾下人物或交由当地自治以恢复满额税收。
        </div>`
      : '';

    const routes = options?.trade || [];
    const network = routes.length ? `<details class="trade-register" data-ledger-anchor="dom-trade">
      <summary>商路簿 · ${routes.filter(n => n.links.length).length} 城通商</summary>
      <p>同制城镇按距离接入商路。每座通商城镇月税加 1 金，不按线路叠加。易主后重新核定。</p>
      ${routes.map(n => `<div class="trade-line"><b>${escapeHtml(n.name)} · ${n.system}</b><span>${escapeHtml(n.links.join('、') || '待接通')}</span></div>`).join('')}
    </details>` : '';

    const vassalsSection = this._renderVassalsSection({ mode, save, vassals, vs, dl, canFeudal, canFeudalLive });
    const lawsSection = this._renderLawsPanel({ mode, save, options, canAct });

    if (activeSubtab === 'laws') {
      return `${domainSubtabBar}${kpiStrip}${overLimitBanner}${lawsSection || '<div class="empty-state">当前局势暂无可颁行的内政法案。</div>'}`;
    }

    if (activeSubtab === 'vassals') {
      const emptyVassal = `
        <div class="data-card accent-left">
          <div class="card-title">暂无封臣与自治领</div>
          <p class="card-muted-text fangsong" style="margin:6px 0 0">
            当前名下暂无分封出去的封臣或当地自治领。${domains.length > 1 ? '可在「概览城邑」中将多余直辖地产分封给麾下人物或交由当地自治。' : '待疆土拓展后再按需分封即可。'}
          </p>
          ${domains.length ? '<div class="badge-row" style="margin-top:8px"><button type="button" class="strat-btn" data-domain-subtab="overview">返回概览城邑</button></div>' : ''}
        </div>
      `;
      return `${domainSubtabBar}${kpiStrip}${overLimitBanner}${vassalsSection || emptyVassal}`;
    }

    if (activeSubtab === 'buildings') {
      if (!bldgDomains.length) {
        return `${domainSubtabBar}${kpiStrip}${overLimitBanner}
          <div class="data-card accent-left">
            <div class="card-title">暂无可营造的直辖城邑</div>
            <p class="card-muted-text fangsong" style="margin:6px 0 0">
              当前尚无直辖城邑建筑数据。受封或夺取城池后，可在此集中兴建特殊奇观与通用城邑建筑。
            </p>
          </div>`;
      }
      const bldgCardsHtml = bldgDomains
        .map(({ d, opt }, idx) => {
          const scaleInfo = this.catalog.scales?.[String(d.领地规模)] || { name: `规模${d.领地规模}` };
          const bldgs = opt.buildings;
          const bldgOpen = bldgOpenMap.has(d.row_id) ? bldgOpenMap.get(d.row_id) : idx === 0;
          return `
            <div class="data-card port-left domain-bldg-city-card" data-domain-bldg-city="${d.row_id}">
              <div class="card-head" style="margin-bottom:6px">
                <div>
                  <div class="card-title">${escapeHtml(d.领地名)} · ${escapeHtml(scaleInfo.name)}</div>
                  <div class="card-sub">规模 Lv.${escapeHtml(d.领地规模)} · 繁荣 ${escapeHtml(d.繁荣度)}${bldgs.coastal ? ' · 沿海港埠' : ''}</div>
                </div>
                <div class="badge-row">
                  <button type="button" class="action-pill-btn" style="min-height:24px;padding:2px 7px;font-size:11px" data-focus-site="${escapeHtml(d.据点编号)}">定位</button>
                </div>
              </div>
              ${this._renderDomainBuildings({ d, bldgs, canAct, mode, open: bldgOpen })}
            </div>
          `;
        })
        .join('');
      return `${domainSubtabBar}${kpiStrip}${overLimitBanner}
        <div class="panel-section-title">
          <div>
            <div class="card-title">城邑建筑与奇观 · ${bldgDomains.length} 处直辖</div>
            <div class="card-sub">集中查看各直辖城邑的特殊奇观与通用设施营造进度</div>
          </div>
        </div>
        <div class="stack-list">${bldgCardsHtml}</div>`;
    }

    if (!domains.length) {
      const landlessManor = Boolean(options?.residence?.landlessManor);
      return `${domainSubtabBar}${kpiStrip}${overLimitBanner}${statement}
        <div class="data-card accent-left">
          <div class="card-title">${landlessManor ? '无地庄园贵族 · 尚无直辖封邑' : '无地行旅 · 暂无直辖封邑'}</div>
          <p class="card-muted-text fangsong" style="margin:6px 0 0">
            ${
              landlessManor
                ? '当前依托庄园立身，暂无直辖城池税账。可在「行营与庄园」兴建创收设施并在「任务与委托」承接贵族与朝堂委托，夺取首城后已建庄园设施将完整保留。'
                : `当前身份尚无直辖领地税账。${save.role === 'adventurer' ? '可从军籍募兵，再到「军事」选择目标，出征夺取首邑。' : '受封城池后，可在此查看每月税收并理顺民心与控制力。'}`
            }
          </p>
        </div>
        ${network}
      `;
    }

    return `${domainSubtabBar}${kpiStrip}${overLimitBanner}${statement}
      <div class="panel-section-title" data-ledger-anchor="dom-direct">
          <div>
            <div class="card-title">直辖领地 · ${domains.length} 处</div>
            <div class="stat-chip-row" style="margin-top:4px">
              <span class="stat-chip">${SIX_STAT_ICONS.管理} 管理 <b class="num">${Number(options?.effects?.baseStats?.管理 ?? hero.sixStats.管理 ?? 10) + Number(options?.effects?.equipmentBonus?.管理 ?? 0)}</b></span>
              ${dl ? `<span class="stat-chip num ${dl.overLimit > 0 ? 'is-danger' : 'is-port'}" title="基础 ${dl.base} + 管理加成 ${dl.stewardshipBonus}${dl.manorBonus ? ` + 庄园/宫廷 ${dl.manorBonus}` : ''}${dl.lawBonus ? ` + 法案 ${dl.lawBonus > 0 ? '+' : ''}${dl.lawBonus}` : ''}${dl.nfBonus ? ` + 舰娘官僚 +${dl.nfBonus}` : ''}">直辖上限 ${dl.current}/${dl.limit}${dl.overLimit > 0 ? `（-${dl.penaltyPct}%）` : ''}</span>` : ''}
              ${options?.effects?.taxModPct ? `<span class="stat-chip is-discount num">月税 ${options.effects.taxModPct>0?'+':''}${options.effects.taxModPct}%</span>` : ''}
              ${options?.effects?.domainDiscountPct ? `<span class="stat-chip is-discount num">扩建 -${options.effects.domainDiscountPct}%</span>` : ''}
            </div>
          </div>
      </div>
      <div class="stack-list domain-acc-list">
        ${domains
          .map((d, domainIdx) => {
            const opt = optDomains.find((x) => x.rowId === d.row_id);
            const scaleInfo = this.catalog.scales?.[String(d.领地规模)] || { name: `规模${d.领地规模}` };
            const control = Number(d.控制力 ?? 0);
            const opinion = Number(d.民众好感 ?? 0);
            const sentiment = opt?.tax?.sentiment;
            const node = opt?.settlement;
            const upgradeCost = opt?.upgradeCost;
            const rawUpgradeCost = opt?.rawUpgradeCost;
            const hasUpgradeDisc = Boolean(upgradeCost && rawUpgradeCost && upgradeCost < rawUpgradeCost);
            const bldgs = opt?.buildings || null;
            const cardOpen = cardOpenMap.has(d.row_id) ? cardOpenMap.get(d.row_id) : domainIdx === 0;
            const opPct = Math.round(((opinion + 100) / 200) * 100);
            const opCls = opinion >= 20 ? 'good' : opinion >= 0 ? 'port' : opinion >= -25 ? 'warn' : 'danger';
            const ctrlCls = control >= 75 ? 'good' : control >= 45 ? 'warn' : 'danger';
            const hasPenalty = (opt?.tax?.overLimitLoss || 0) > 0;
            const canOpenGrant = canFeudal && Boolean(opt?.canGrant);
            const grantTip = opt?.grantIssue || (save.campaign ? '出征期间不可分封地产' : '将此直辖地产分封予麾下人物或交由当地自治');
            const bldgSpecialCount = bldgs?.specials?.length || 0;
            const bldgBuiltCount = (bldgs?.specials || []).filter((s) => s.built).length;
            const bldgTotalLv = (bldgs?.generic || []).reduce((acc, g) => acc + (Number(g.level) || 0), 0);

            return `
              <details class="data-card port-left domain-acc-card" data-domain-row="${d.row_id}" data-domain-acc="${d.row_id}" ${cardOpen ? 'open' : ''}>
                <summary class="domain-acc-summary">
                  <div class="domain-acc-lead">
                    <div class="card-title">${escapeHtml(d.领地名)} · ${escapeHtml(scaleInfo.name)}</div>
                    <div class="card-sub num">Lv.${escapeHtml(d.领地规模)} · 繁荣 ${escapeHtml(d.繁荣度)} · 控制 ${control} · 民心 ${opinion >= 0 ? '+' : ''}${opinion}</div>
                  </div>
                  <div class="badge-row domain-acc-tail">
                    <span class="hmi-badge ${hasPenalty ? 'dang' : 'gold'} num" ${hasPenalty ? `title="原月税 +${opt.tax.rawTotal} 金，超直辖上限折减 -${opt.tax.overLimitPenaltyPct}%"` : ''}>+${opt.tax.total} 金/月</span>
                    <button type="button" class="action-pill-btn" style="min-height:24px;padding:2px 7px;font-size:11px" data-focus-site="${escapeHtml(d.据点编号)}">定位</button>
                    <span class="domain-acc-chevron" aria-hidden="true">▾</span>
                  </div>
                </summary>
                <div class="domain-acc-body">

                ${sentiment?.text ? `<div class="city-sentiment is-${escapeHtml(sentiment.tone || 'norm')}" style="margin-bottom:8px">“${escapeHtml(sentiment.text)}”</div>` : ''}

                <div class="grid-2" style="margin-bottom:8px">
                  <div class="meter-wrap">
                    <div class="meter-head"><span>民心${sentiment?.opinionLabel ? `（${escapeHtml(sentiment.opinionLabel)}）` : ''}</span><b class="num">${opinion >= 0 ? '+' : ''}${opinion}</b></div>
                    <div class="progress-bar"><div class="progress-fill ${opCls}" style="width:${opPct}%"></div></div>
                  </div>
                  <div class="meter-wrap">
                    <div class="meter-head"><span>控制${sentiment?.controlLabel ? `（${escapeHtml(sentiment.controlLabel)}）` : ''}</span><b class="num">${control}/100</b></div>
                    <div class="progress-bar"><div class="progress-fill ${ctrlCls}" style="width:${Math.max(0, Math.min(100, control))}%"></div></div>
                  </div>
                </div>

                ${node ? (() => {
                  const isPortEstate = node.estate === '港区' || node.system === '港区制';
                  const estateLabel = isPortEstate ? '港区地产' : (node.estate && node.estate !== '无' && node.estate !== '未核' ? node.estate : '传统地产');
                  return `<div class="trade-summary">
                    <div class="trade-estate-row">
                      <span class="hmi-badge ${isPortEstate ? 'port' : ''}">${escapeHtml(estateLabel)}</span>${isPortEstate && options.strategy ? `<span class="card-sub">每月初控制 +${options.strategy.portGain}，上限 100</span>` : ''}
                      <b>${escapeHtml(node.system || node.government)}</b> · ${node.links.length ? '通商 +1 金/月' : node.urban ? '未通商' : '非城镇'}
                    </div>
                    ${node.links.length ? `<div>直达：${escapeHtml(node.links.join('、'))}</div>` : ''}
                    ${opt?.canReform ? `<div class="badge-row">${['港区制', '共和制'].filter(t => t !== node.system).map(t => `<button type="button" class="strat-btn ${t === '港区制' ? 'is-gold' : ''}" data-act="reform" data-row-id="${d.row_id}" data-system="${t}" ${canAct ? '' : 'disabled'}>${t === '港区制' ? '改建地产为港区制' : '改行共和制' }</button>`).join('')}</div>` : (opt?.reformIssue ? `<div class="trade-issue">${escapeHtml(opt.reformIssue)}</div>` : '')}
                  </div>`;
                })() : ''}
                <div class="kv-row"><span class="kv-k">上次结账</span><span class="kv-v num">${escapeHtml(d.已结日期)}</span></div>
                <div class="badge-row" style="margin-top:8px">
                  <button type="button" class="strat-btn" data-act="govern" data-row-id="${d.row_id}" data-mode="pacify" ${canAct ? '' : 'disabled'}>整饬治安</button>
                  <button type="button" class="strat-btn" data-act="govern" data-row-id="${d.row_id}" data-mode="appease" ${canAct ? '' : 'disabled'}>巡城安民</button>
                  ${upgradeCost ? `<button type="button" class="strat-btn is-primary" data-act="upgrade" data-row-id="${d.row_id}" ${hasUpgradeDisc ? `title="原价 ${rawUpgradeCost} 金，NEOFORCE 基建许可减免"` : ''} ${canAct ? '' : 'disabled'}>扩建（${upgradeCost}金${hasUpgradeDisc ? ' · 折' : ''}）</button>` : ''}
                  <button type="button" class="strat-btn is-gold" data-open-grant="domain" data-row-id="${d.row_id}" title="${escapeHtml(grantTip)}" ${canOpenGrant ? '' : 'disabled'}>分封地产</button>
                  ${bldgs ? `<button type="button" class="action-pill-btn" data-domain-subtab="buildings" data-open-bldg-domain="${d.row_id}">建筑奇观（${bldgSpecialCount ? `${bldgBuiltCount}/${bldgSpecialCount} 奇观 · ` : ''}总 Lv.${bldgTotalLv}）</button>` : ''}
                </div>
                ${opt && !opt.canGrant && opt.grantIssue ? `<div class="domain-grant-hint">${escapeHtml(opt.grantIssue)}</div>` : ''}
                </div>
              </details>`;
          })
          .join('')}
      </div>
      ${network}
    `;
  }

  _renderDomainBuildings({ d, bldgs, canAct, mode, open = false }) {
    const isLive = mode === 'live' && canAct;
    const specials = bldgs.specials || [];
    const generic = bldgs.generic || [];
    const builtSpecials = specials.filter((s) => s.built).length;
    const totalGenericLv = generic.reduce((acc, g) => acc + (Number(g.level) || 0), 0);
    const specialsHtml = specials.length
      ? `<div class="domain-bldg-subhead">${ICONS.wonder}<span>特殊奇观（已建成 ${builtSpecials}/${specials.length}）</span></div>
         <div class="domain-bldg-list">
           ${specials
             .map((sp) => {
               const stLabel = sp.playerBuilt ? '已由你落成' : sp.built ? '867 年既有' : '可兴建';
               const stCls = sp.built ? 'good' : 'port';
               const discTag = sp.discountPct ? `（原 ${sp.rawCost} · -${sp.discountPct}%）` : '';
               const isHm = sp.source === 'hm_mod' || sp.source === '幻萌';
               const srcLabel = isHm ? '幻萌' : '原版';
               return `
                 <div class="domain-bldg-row ${sp.built ? 'is-built' : 'is-special'}" data-city-special="${escapeHtml(sp.id)}">
                   <div class="domain-bldg-head">
                     <span class="domain-bldg-title">${ICONS.wonder}<span>${escapeHtml(sp.name)}</span></span>
                     <div class="badge-row">
                       <span class="hmi-badge ${isHm ? 'port' : 'norm'}">${srcLabel}</span>
                       <span class="hmi-badge ${stCls}">${stLabel}</span>
                     </div>
                   </div>
                   <div class="domain-bldg-effect">${escapeHtml(sp.effectSummary)}</div>
                   ${sp.desc ? `<div class="domain-bldg-desc fangsong">${escapeHtml(sp.desc)}</div>` : ''}
                   ${
                     !sp.built
                       ? `<div class="domain-bldg-foot">
                            <span class="nf-row-note">${escapeHtml(sp.canBuild ? `可动工兴建${discTag}` : sp.reason)}</span>
                            <button type="button" class="strat-btn ${sp.canBuild && isLive ? 'is-gold' : ''}" data-act="city_building" data-row-id="${d.row_id}" data-site-code="${escapeHtml(d.据点编号)}" data-bldg-kind="special" data-bldg-id="${escapeHtml(sp.id)}" ${isLive && sp.canBuild ? '' : 'disabled'}>${ICONS.wonder}<span>兴建奇观（${sp.cost}金）</span></button>
                          </div>`
                       : ''
                   }
                 </div>`;
             })
             .join('')}
         </div>`
      : '';
    const genericHtml = `
      <div class="domain-bldg-subhead">${ICONS.cityBuilding}<span>通用城邑建筑${bldgs.coastal ? ' · 沿海港埠' : ''}${bldgs.discountPct ? ` · 基建许可 -${bldgs.discountPct}%` : ''}</span></div>
      <div class="domain-bldg-list">
        ${generic
          .map((g) => {
            const ico = ICONS[g.iconKey] || ICONS.cityBuilding;
            const btnLabel = !g.available
              ? '需沿海'
              : g.level >= g.maxLevel
                ? '已满级'
                : `${g.level === 0 ? '兴建' : '扩建'}至 Lv.${g.level + 1}（${g.nextCost}金）`;
            const discTitle = g.discountPct ? `原价 ${g.rawCost} 金，NEOFORCE 基建许可 -${g.discountPct}%` : '';
            return `
              <div class="domain-bldg-row ${g.addedLevels > 0 ? 'is-upgraded' : ''} ${!g.available ? 'is-locked' : ''}" data-city-generic="${escapeHtml(g.id)}">
                <div class="domain-bldg-head">
                  <span class="domain-bldg-title">${ico}<span>${escapeHtml(g.name)}</span></span>
                  <div class="badge-row">
                    <span class="hmi-badge norm">${escapeHtml(g.category)}</span>
                    <span class="hmi-badge ${g.level > 0 ? 'gold' : 'norm'} num">Lv.${g.level}/${g.maxLevel}${g.addedLevels > 0 ? ` (+${g.addedLevels})` : ''}</span>
                  </div>
                </div>
                <div class="domain-bldg-effect">${escapeHtml(g.effectSummary)}</div>
                <div class="domain-bldg-foot">
                  <span class="nf-row-note">${escapeHtml(g.canBuild ? (discTitle || '资金充足，可主持营造') : g.reason)}</span>
                  <button type="button" class="strat-btn ${g.canBuild && isLive ? 'is-primary' : ''}" data-act="city_building" data-row-id="${d.row_id}" data-site-code="${escapeHtml(d.据点编号)}" data-bldg-kind="generic" data-bldg-id="${escapeHtml(g.id)}" title="${escapeHtml(discTitle || g.desc || '')}" ${isLive && g.canBuild ? '' : 'disabled'}>${ico}<span>${btnLabel}</span></button>
                </div>
              </div>`;
          })
          .join('')}
      </div>
    `;
    return `
      <details class="domain-bldg-wrap" data-bldg-domain="${d.row_id}" ${open ? 'open' : ''}>
        <summary class="domain-bldg-summary">
          <span class="domain-bldg-sum-title">${ICONS.cityBuilding}<span>城邑建筑与奇观</span></span>
          <span class="badge-row">
            ${specials.length ? `<span class="hmi-badge ${builtSpecials ? 'gold' : 'port'} num">奇观 ${builtSpecials}/${specials.length}</span>` : ''}
            <span class="hmi-badge norm num">通用总等级 ${totalGenericLv}</span>
          </span>
        </summary>
        <div class="domain-bldg-body">
          ${specialsHtml}
          ${genericHtml}
        </div>
      </details>
    `;
  }

  _renderLawsPanel({ mode, save, options, canAct }) {
    const lawsState = options?.laws || null;
    if (!lawsState || !Array.isArray(lawsState.groups)) return '';
    const lawIcons = {
      centralization: ICONS.lawCentral,
      taxation: ICONS.lawTax,
      military: ICONS.lawMilitary,
      portPolicy: ICONS.lawPort,
    };
    return `
      <section class="laws-panel" style="margin-top:14px" data-laws-panel data-ledger-anchor="dom-laws" aria-label="内政法案">
        <div class="panel-section-title">
          <div>
            <div class="card-title">${ICONS.scroll}<span>内政法案 · 四司敕令</span></div>
            <div class="card-sub">不同法案各有利弊，每次颁改耗资 ${lawsState.cost} 金并触发 ${lawsState.cooldownDays} 日改法冷却</div>
          </div>
        </div>
        <div class="stack-list">
          ${lawsState.groups
            .map(
              (g) => `
              <div class="law-group-card" data-law-group="${escapeHtml(g.id)}">
                <div class="law-group-head">
                  <div>
                    <strong class="ico-heading" style="font-size:14px">${lawIcons[g.id] || ICONS.scroll}<span>${escapeHtml(g.name)}</span></strong>
                    <span class="card-sub" style="margin-left:6px">${escapeHtml(g.summary)}</span>
                  </div>
                  <div class="badge-row">
                    <span class="hmi-badge gold">现行：${escapeHtml(g.currentLabel)}</span>
                    ${g.cooldownDays > 0 ? `<span class="hmi-badge warn num">冷却 ${g.cooldownDays} 日</span>` : ''}
                  </div>
                </div>
                <div class="law-options-list">
                  ${g.options
                    .map(
                      (o) => `
                      <div class="law-option-row ${o.isCurrent ? 'is-active' : ''}" data-law-option="${escapeHtml(g.id)}:${escapeHtml(o.id)}">
                        <div class="law-option-copy">
                          <div class="law-option-title">
                            <span>${escapeHtml(o.label)}</span>
                            ${o.isCurrent ? '<span class="hmi-badge good">施行中</span>' : ''}
                          </div>
                          <div class="law-option-pros">利：${escapeHtml(o.pros)}</div>
                          <div class="law-option-cons">弊：${escapeHtml(o.cons)}</div>
                        </div>
                        ${
                          o.isCurrent
                            ? '<span class="card-sub">当前</span>'
                            : `<button type="button" class="strat-btn ${o.canEnact && canAct ? 'is-primary' : ''}" data-act="law" data-law-group="${escapeHtml(g.id)}" data-law-option="${escapeHtml(o.id)}" title="${escapeHtml(o.reason || `颁行「${o.label}」（${lawsState.cost}金）`)}" ${canAct && o.canEnact ? '' : 'disabled'}>${ICONS.scroll}<span>颁行 · ${lawsState.cost}金</span></button>`
                        }
                      </div>`
                    )
                    .join('')}
                </div>
              </div>`
            )
            .join('')}
        </div>
      </section>`;
  }

  _renderVassalsSection({ save, vassals, vs, dl, canFeudal, canFeudalLive }) {
    if (!vassals || !vassals.length) return '';
    const summary = vs || {
      count: vassals.length,
      autonomousCount: vassals.filter((v) => v.kind === 'autonomous').length,
      characterCount: vassals.filter((v) => v.kind === 'character').length,
      grossTax: vassals.reduce((s, v) => s + (v.grossTax || 0), 0),
      tributeTax: vassals.reduce((s, v) => s + (v.tributeTax || 0), 0),
      totalLevySquads: vassals.reduce((s, v) => s + (v.levySquads || 0), 0),
      totalLevyMen: vassals.reduce((s, v) => s + (v.levyMen || 0), 0),
      raisedSquads: vassals.filter((v) => v.levyRaised).reduce((s, v) => s + (v.levySquads || 0), 0),
    };
    const willOverLimit = dl ? dl.current + 1 > dl.limit : false;
    return `
      <div class="panel-section-title" style="margin-top:14px" data-vassals-section data-ledger-anchor="dom-vassals">
        <div>
          <div class="card-title">封臣与自治领 · ${summary.count} 处</div>
          <div class="stat-chip-row" style="margin-top:4px">
            ${summary.characterCount ? `<span class="stat-chip">具名封臣 <b class="num">${summary.characterCount}</b></span>` : ''}
            ${summary.autonomousCount ? `<span class="stat-chip">当地自治 <b class="num">${summary.autonomousCount}</b></span>` : ''}
            <span class="stat-chip is-discount num">封臣纳贡 +${summary.tributeTax} 金/月（月产 ${summary.grossTax} 金）</span>
            <span class="stat-chip is-port num">可动员 ${summary.totalLevySquads} 队 / ${summary.totalLevyMen} 人${summary.raisedSquads ? ` · 已征召 ${summary.raisedSquads} 队` : ''}</span>
          </div>
        </div>
      </div>
      <div class="stack-list">
        ${vassals.map((v) => {
          const isChar = v.kind === 'character';
          const avatarUri = isChar ? resolveCharacterPortraitUri(v.holder, this.catalog, this.art) : '';
          const officerClean = String(v.localOfficer || '').replace(/〔[^〕]+〕/g, '').trim();
          const specialTag = v.hasSpecial && v.specialBuilding && v.specialBuilding !== '未核' && v.specialBuilding !== '无'
            ? ` · ${v.specialBuilding}` : '';
          const revokeTip = !v.canRevoke
            ? '当前身份不可收回封地'
            : save.campaign
              ? '出征期间不可收回封地'
              : willOverLimit
                ? `收回后直辖将变为 ${dl.current + 1}/${dl.limit}（超出直辖上限）`
                : '收回封地并纳入直辖税账';
          return `
            <div class="data-card accent-left vassal-card" data-vassal-code="${escapeHtml(v.code)}">
              <div class="card-head" style="margin-bottom:0">
                <div>
                  <div class="card-title">${escapeHtml(v.name)} · ${escapeHtml(v.siteKind)}</div>
                  <div class="card-sub">规模 Lv.${v.scale} · 繁荣 ${v.prosperity} · 发展度 <b class="num">${v.devScore}</b>（${escapeHtml(v.devLabel)}）${v.hasPort ? ' · 港区制' : ''}${escapeHtml(specialTag)}</div>
                </div>
                <div class="badge-row">
                  <span class="hmi-badge gold num">纳贡 +${v.tributeTax} 金/月</span>
                  <button type="button" class="action-pill-btn" style="min-height:24px;padding:2px 7px;font-size:11px" data-focus-site="${escapeHtml(v.code)}">定位</button>
                </div>
              </div>

              <div class="vassal-holder-bar">
                ${isChar
                  ? renderPortraitImage(v.holder, avatarUri, { className: 'vassal-avatar', fallbackClass: 'vassal-seal' })
                  : '<span class="vassal-seal">自治</span>'}
                <div class="vassal-holder-copy">
                  <div class="vassal-holder-name">
                    <span>${escapeHtml(v.holder)}</span>
                    <span class="hmi-badge ${isChar ? 'port' : 'norm'}">${isChar ? '具名封臣' : '当地自治'}</span>
                    <span class="hmi-badge">${escapeHtml(v.government)}</span>
                  </div>
                  <div class="vassal-holder-sub">
                    综合 <b class="num">${v.overallScore}</b>（治政 ${v.govScore} · 军事 ${v.milScore}）· ${isChar ? `好感 ${v.favor} / 信任 ${v.trust}` : `纳贡率 ${v.taxRatePct}%${officerClean ? ` · 地方官署（原${escapeHtml(officerClean)}）` : ''}`}
                  </div>
                </div>
              </div>

              <div class="vassal-metrics">
                <div class="vassal-metric-box">
                  <div class="vassal-metric-k">封臣税核算</div>
                  <div class="vassal-metric-v num">月产 ${v.grossTax} 金 × ${v.taxRatePct}% → +${v.tributeTax} 金</div>
                  <div class="vassal-metric-sub">治政修正 ${v.govModPct >= 0 ? '+' : ''}${v.govModPct}%${v.tradeIncome ? ` · 通商 +${v.tradeIncome} 金` : ''}</div>
                </div>
                <div class="vassal-metric-box">
                  <div class="vassal-metric-k">动员兵力</div>
                  <div class="vassal-metric-v num">${v.levySquads} 队（${v.levyMen} 人）· ${escapeHtml(v.levyUnit)}</div>
                  <div class="vassal-metric-sub">${v.levyRaised ? `已征召入籍（${escapeHtml(v.levyRegimentStatus || '驻守')}）` : (v.levySquads > 0 ? '未征召 · 平时 0 维护' : '发展度不足，暂不可动员')}</div>
                </div>
              </div>

              <div class="badge-row">
                ${v.levyRaised
                  ? `<button type="button" class="strat-btn" data-act="vassal_levy" data-code="${escapeHtml(v.code)}" data-mode="dismiss" ${canFeudalLive ? '' : 'disabled'}>解散封臣军</button>`
                  : `<button type="button" class="strat-btn is-primary" data-act="vassal_levy" data-code="${escapeHtml(v.code)}" data-mode="raise" ${canFeudalLive && v.canRaiseLevy && v.levySquads > 0 ? '' : 'disabled'}>征召封臣军（${v.levySquads}队）</button>`}
                <button type="button" class="strat-btn is-gold" data-open-grant="vassal" data-code="${escapeHtml(v.code)}" ${canFeudal && v.canReassign ? '' : 'disabled'}>改封</button>
                <button type="button" class="strat-btn" data-act="revoke" data-code="${escapeHtml(v.code)}" title="${escapeHtml(revokeTip)}" ${canFeudalLive && v.canRevoke ? '' : 'disabled'}>收回直辖</button>
              </div>
            </div>`;
        }).join('')}
      </div>`;
  }

  _openGrantModal({ kind, rowId = null, code = '' }) {
    if (typeof this.openModal !== 'function' || !this._lastState) return;
    const { mode, save, options } = this._lastState;
    const candidates = options?.grantCandidates || [];
    const dl = options?.domainLimit || null;
    let title = '';
    let subtitle = '';
    let estimates = {};
    let currentKey = '';
    const isDomainGrant = kind === 'domain';

    if (isDomainGrant) {
      const dom = (save?.tables?.domains || []).find((d) => Number(d.row_id) === Number(rowId));
      const opt = (options?.domains || []).find((x) => Number(x.rowId) === Number(rowId));
      if (!dom || !opt) return;
      title = `分封直辖地产 · ${dom.领地名}`;
      const afterCur = dl ? Math.max(0, dl.current - 1) : 0;
      const limitNote = dl
        ? (dl.overLimit > 0
          ? `分封后直辖由 ${dl.current}/${dl.limit} 降至 ${afterCur}/${dl.limit}${afterCur <= dl.limit ? '（消除超限税损）' : ''}`
          : `当前直辖 ${dl.current}/${dl.limit}，分封后为 ${afterCur}/${dl.limit}`)
        : '';
      subtitle = `规模 Lv.${dom.领地规模} · 繁荣 ${dom.繁荣度} · 当前直辖月税 +${opt.tax?.total ?? 0} 金${limitNote ? ` · ${limitNote}` : ''}`;
      estimates = opt.grantEstimates || {};
    } else {
      const vas = (options?.vassals || []).find((v) => v.code === code);
      if (!vas) return;
      title = `改封封臣领地 · ${vas.name}`;
      subtitle = `现由【${vas.holder}】治理 · 发展度 ${vas.devScore}（${vas.devLabel}）· 当前纳贡 +${vas.tributeTax} 金/月、可动员 ${vas.levySquads} 队`;
      estimates = vas.estimates || {};
      currentKey = vas.kind === 'autonomous' ? '__autonomous__' : vas.holder;
    }

    const isLive = mode === 'live';
    const html = `
      <div class="grant-modal" data-grant-modal>
        <div class="grant-modal-hd">
          <div>
            <div class="grant-modal-title">${escapeHtml(title)}</div>
            <div class="grant-modal-sub">${escapeHtml(subtitle)}</div>
          </div>
          <button type="button" class="ck-win-btn is-close" data-grant-close aria-label="关闭分封弹窗">✕</button>
        </div>
        <div class="card-muted-text" style="margin:0">
          受封者的<strong>治政分</strong>（管理/学识/外交）与<strong>军事分</strong>（军事/勇武/谋略）结合聚落发展度决定该领地的月产税、封臣纳贡与可动员兵力；舰娘受封城市或城镇时自动推行<strong>港区制</strong>。
        </div>
        <div class="grant-cand-list">
          ${candidates.map((c) => {
            const est = estimates[c.id];
            const isChar = c.kind === 'character';
            const isCurrent = Boolean(currentKey && c.id === currentKey);
            const avatarUri = isChar ? resolveCharacterPortraitUri(c.name, this.catalog, this.art) : '';
            const btnLabel = isCurrent
              ? '当前治主'
              : !isLive
                ? '预览模式仅可查看'
                : isChar
                  ? (isDomainGrant ? `分封予 ${c.name}` : `改封予 ${c.name}`)
                  : '交由当地自治';
            return `
              <div class="grant-cand ${isCurrent ? 'is-current' : ''}" data-grant-cand="${escapeHtml(c.id)}">
                <div class="grant-cand-top">
                  <div class="grant-cand-id">
                    ${isChar
                      ? renderPortraitImage(c.name, avatarUri, { className: 'vassal-avatar', fallbackClass: 'vassal-seal' })
                      : '<span class="vassal-seal">自治</span>'}
                    <div class="vassal-holder-copy">
                      <div class="vassal-holder-name">
                        <span>${escapeHtml(c.name)}</span>
                        <span class="hmi-badge ${isChar ? 'port' : 'norm'}">${escapeHtml(c.roleType || (isChar ? '人物' : '地方自治'))}</span>
                        ${c.isShip ? '<span class="hmi-badge gold">舰娘 · 自动港区制</span>' : ''}
                        ${c.holdingCount ? `<span class="hmi-badge num">现领 ${c.holdingCount} 处</span>` : ''}
                      </div>
                      <div class="vassal-holder-sub">
                        综合 <b class="num">${c.overallScore}</b>（治政 ${c.govScore} · 军事 ${c.milScore}）· 管理 ${c.stats?.管理 ?? '-'} / 军事 ${c.stats?.军事 ?? '-'} / 外交 ${c.stats?.外交 ?? '-'}
                        ${isChar ? ` · 好感 ${c.favor} / 信任 ${c.trust}` : ' · 固定纳贡 20%'}
                      </div>
                    </div>
                  </div>
                  <button type="button" class="strat-btn ${isCurrent ? '' : 'is-gold'}" data-grant-confirm="${escapeHtml(c.id)}" data-grant-kind="${escapeHtml(c.kind)}" ${isCurrent || !isLive ? 'disabled' : ''}>${escapeHtml(btnLabel)}</button>
                </div>
                ${est ? `
                  <div class="grant-cand-est">
                    <div class="vassal-metric-box">
                      <div class="vassal-metric-k">预计税收与纳贡</div>
                      <div class="vassal-metric-v num">月产 ${est.grossTax} 金 × ${est.taxRatePct}% → +${est.tributeTax} 金/月</div>
                    </div>
                    <div class="vassal-metric-box">
                      <div class="vassal-metric-k">预计可动员兵力</div>
                      <div class="vassal-metric-v num">${est.levySquads} 队（${est.levyMen} 人）· ${escapeHtml(est.levyUnit)}</div>
                    </div>
                  </div>
                ` : ''}
              </div>`;
          }).join('')}
        </div>
        <div class="grant-modal-foot">
          <span class="card-muted-text" style="margin:0">${isDomainGrant ? '具名受封好感 +10、信任 +6。' : '改封后新封臣好感 +8、信任 +5；原具名封臣好感 -8、信任 -4。'}</span>
          <button type="button" class="strat-btn" data-grant-close>取消</button>
        </div>
      </div>`;

    this.openModal(html, (sheet) => {
      sheet.scrollTop = 0;
      sheet.querySelectorAll('[data-grant-close]').forEach((btn) => {
        btn.onclick = () => this.closeModal?.();
      });
      sheet.querySelectorAll('[data-grant-confirm]').forEach((btn) => {
        btn.onclick = () => {
          if (btn.disabled) return;
          const candId = btn.dataset.grantConfirm;
          const candKind = btn.dataset.grantKind;
          const payload = isDomainGrant
            ? { rowId: Number(rowId) }
            : { code };
          if (candKind === 'autonomous' || candId === '__autonomous__') {
            payload.targetType = 'autonomous';
          } else {
            payload.targetType = 'character';
            payload.holder = candId;
          }
          this.closeModal?.();
          this.onAction?.('grant', payload);
        };
      });
    });
  }

  /* =====================================================================
     3. 军籍与战阵（三列紧凑兵团小块 + 左侧推出二级详情介绍抽屉 + 战中回合面板）
     ===================================================================== */
  _renderTileMiniStats(defOrStr) {
    const p = parseUnitProfile(defOrStr);
    const parts = [];
    if (p.atk > 0) parts.push(`<span class="army-tile-stat is-atk num" title="攻击力 ${p.atk}">${ICONS.sword}${p.atk}</span>`);
    if (p.def > 0) parts.push(`<span class="army-tile-stat is-def num" title="韧性 ${p.def}">${ICONS.shield}${p.def}</span>`);
    if (p.siege > 0) parts.push(`<span class="army-tile-stat is-siege num" title="攻城效率 ${p.siege}">${ICONS.siege}${p.siege}</span>`);
    return parts.length ? `<div class="army-tile-stats">${parts.join('')}</div>` : '';
  }

  _renderArmy({ mode, save, options, busy, inBattle, battlePlayback = null }) {
    const regiments = save.tables?.regiments || [];
    const optRegs = options?.regiments || [];
    const totalSquads = sumTotalSquads(save);
    const canAct = mode === 'live' && !busy && !inBattle && !save.campaign;
    const displayBattle = save.battle || (battlePlayback?.battle || null);
    const isFinishedView = !save.battle && Boolean(battlePlayback?.finished && battlePlayback?.battle);
    const canRound = !busy && Boolean(save.battle) && mode === 'live';

    const battleHtml = displayBattle
      ? this._renderBattleSection(displayBattle, {
          canRound,
          canContinue: save.campaign?.phase === 'ready' && displayBattle.source === 'intercept' && isFinishedView,
          isFinishedView,
          battlePlayback,
          busy,
        })
      : '';

    const allCatalog = this.catalog.regiments || [];
    const commonList = allCatalog.filter((u) => u.tier === 'common');
    const portList = allCatalog.filter((u) => u.tier === 'port');
    const regionalList = allCatalog.filter((u) => u.tier === 'regional');
    const eligMap = new Map(optRegs.map((o) => [o.name, o]));
    const getElig = (u) => eligMap.get(u.name) ?? { name: u.name, cost: u.cost, ok: u.tier === 'common', reason: u.tier === 'common' ? '各地可募' : '' };
    const availPort = portList.filter((u) => getElig(u).ok).length;
    const availRegional = regionalList.filter((u) => getElig(u).ok).length;
    const activeRecruitList =
      this.recruitFilter === 'port' ? portList : this.recruitFilter === 'regional' ? regionalList : commonList;
    const visibleRecruitList = this.recruitOnlyAvailable
      ? activeRecruitList.filter((rc) => getElig(rc).ok)
      : activeRecruitList;

    // 校验已选兵团是否仍有效
    if (this.selectedArmyItem?.kind === 'active') {
      const stillExists = regiments.some((r) => Number(r.row_id) === Number(this.selectedArmyItem.rowId));
      if (!stillExists) this.selectedArmyItem = null;
    } else if (this.selectedArmyItem?.kind === 'catalog') {
      const stillExists = this.recruitOpen && visibleRecruitList.some((u) => u.name === this.selectedArmyItem.name);
      if (!stillExists) this.selectedArmyItem = null;
    }

    const recruitDrawerHtml = this.recruitOpen
      ? `
      <div class="panel-section">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <div class="badge-row">
            <button type="button" class="action-pill-btn ${this.recruitFilter === 'common' ? 'is-active' : ''}" data-recruit-filter="common">通用常备兵 (${commonList.length})</button>
            <button type="button" class="action-pill-btn ${this.recruitFilter === 'port' ? 'is-active' : ''}" data-recruit-filter="port">港区与誓约专属 (${availPort}/${portList.length} 可募)</button>
            <button type="button" class="action-pill-btn ${this.recruitFilter === 'regional' ? 'is-active' : ''}" data-recruit-filter="regional">地域特色精锐 (${availRegional}/${regionalList.length} 可募)</button>
            <button type="button" class="action-pill-btn ${this.recruitOnlyAvailable ? 'is-active' : ''}" data-toggle-recruit-avail aria-pressed="${this.recruitOnlyAvailable}">仅看可募</button>
          </div>
          <span class="section-meta">${this.recruitFilter === 'common' ? '选择兵种查看详情与募兵条件' : this.recruitFilter === 'port' ? '掌控或身处港区制领地可募；誓约卫队须先缔结婚舰誓约' : '点击查看详情，地域精锐按驻地或所属大区招募（现役可随时扩编）'}</span>
        </div>
        ${
          visibleRecruitList.length
            ? `<div class="army-tile-grid">
                ${visibleRecruitList
                  .map((rc) => {
                    const artImg = renderRegimentArtImg(this.catalog, this.art, rc.name, {
                      className: 'army-tile-art',
                      alt: rc.name,
                      w: 640,
                    });
                    const elig = getElig(rc);
                    const isSel = this.selectedArmyItem?.kind === 'catalog' && this.selectedArmyItem.name === rc.name;
                    return `
                      <button type="button" class="army-tile ${elig.ok ? '' : 'is-locked'} ${isSel ? 'is-selected' : ''}" data-army-select="catalog" data-unit-name="${escapeHtml(rc.name)}" aria-pressed="${isSel}" title="点击查看「${escapeHtml(rc.name)}」详情">
                        <div class="army-tile-media">
                          ${artImg}
                          <div class="army-tile-overlay">
                            <span class="army-tile-tag is-class">${escapeHtml(rc.unitClass)}</span>
                            ${
                              elig.ok
                                ? `<span class="army-tile-tag is-squad num">${elig.cost}金</span>`
                                : `<span class="army-tile-tag is-locked-pill">${ICONS.lock}</span>`
                            }
                          </div>
                        </div>
                        <div class="army-tile-body">
                          <div class="army-tile-name">${escapeHtml(rc.name)}</div>
                          <div class="army-tile-sub">${escapeHtml(rc.region)}</div>
                          ${this._renderTileMiniStats(rc)}
                        </div>
                      </button>`;
                  })
                  .join('')}
              </div>`
            : `<div class="empty-state">当前分类下暂无满足招募条件的兵种。<button type="button" class="action-pill-btn" style="margin-left:6px" data-toggle-recruit-avail>显示全部兵种</button></div>`
        }
      </div>`
      : '';

    const activeRegsHtml = regiments.length
      ? `<div class="army-tile-grid">${regiments
          .map((r) => {
            const vassalMeta = this._parseVassalRegiment(r);
            const baseName = vassalMeta?.unitName || r.兵团名;
            const def = findRegimentDef(this.catalog, baseName);
            const artImg = renderRegimentArtImg(this.catalog, this.art, baseName, {
              className: 'army-tile-art',
              alt: r.兵团名,
              w: 640,
            });
            const st = String(r.状态 || '驻守');
            const stCls = st === '驻守' ? 'is-good' : st === '参战' ? 'is-dang' : st === '在途' ? 'is-gold' : 'is-norm';
            const isSel = this.selectedArmyItem?.kind === 'active' && Number(this.selectedArmyItem.rowId) === Number(r.row_id);
            const subMeta = [vassalMeta ? '封臣征召 · 0维护' : r.兵种类别, r.驻防位置 || '随营'].filter(Boolean).join(' · ');
            return `
              <button type="button" class="army-tile ${isSel ? 'is-selected' : ''}" data-army-select="active" data-row-id="${r.row_id}" aria-pressed="${isSel}" title="点击查看「${escapeHtml(r.兵团名)}」详情与调令">
                <div class="army-tile-media">
                  ${artImg}
                  <div class="army-tile-overlay">
                    <span class="army-tile-tag is-squad num">${escapeHtml(r.队数)}队</span>
                    ${vassalMeta ? '<span class="army-tile-tag is-vassal">封臣军</span>' : ''}
                    <span class="army-tile-tag ${stCls}">${escapeHtml(st)}</span>
                  </div>
                </div>
                <div class="army-tile-body">
                  <div class="army-tile-name">${escapeHtml(r.兵团名)}</div>
                  <div class="army-tile-sub">${escapeHtml(subMeta)}</div>
                  ${this._renderTileMiniStats(def || r.攻防特性)}
                </div>
              </button>`;
          })
          .join('')}</div>`
      : '<div class="empty-state">当前尚无在编常备兵团，可展开上方「募兵名录」招募。</div>';

    return `
      ${battleHtml}
      ${this._renderDefenseAndDeepseaPanel({ mode, save, options, busy, inBattle })}
      ${save.campaign && !inBattle ? '<p class="card-sub">出征中，请在上方「军事」下令。收兵后可募兵、调防和演武。</p>' : ''}

      <div class="data-card accent-left" style="margin-bottom:10px">
        <div class="card-head" style="margin-bottom:0">
          <div>
            <div class="card-title">常备军籍 · <span class="num" style="color:var(--accent-gold)">${totalSquads} 队</span></div>
            <div class="card-sub">共 ${regiments.length} 支兵团${options?.effects?.armyModPct ? ` · 军事加成 +${options.effects.armyModPct}%` : ''}</div>
          </div>
          <div class="badge-row">
            <button type="button" class="strat-btn ${this.recruitOpen ? 'is-primary' : ''}" data-toggle-recruit>${this.recruitOpen ? '收起募兵名录 ▴' : '展开募兵名录 ▾'}</button>
            <button type="button" class="strat-btn is-gold" data-open-battle="practice" ${canAct ? '' : 'disabled'}>校场演武</button>
            <button type="button" class="strat-btn" data-open-battle="skirmish" ${canAct ? '' : 'disabled'}>临阵交锋</button>
          </div>
        </div>
        ${options?.vassalSummary?.count > 0 ? `
          <div class="army-vassal-banner">
            <span>封臣可动员预备兵力：<b class="num">${options.vassalSummary.totalLevySquads} 队（${options.vassalSummary.totalLevyMen} 人）</b> · 已征召 <b class="num">${options.vassalSummary.raisedSquads} 队</b>（平时 0 维护）</span>
            <button type="button" class="action-pill-btn" data-jump-tab="domains">前往领地征召</button>
          </div>
        ` : ''}
      </div>

      ${recruitDrawerHtml}

      <div class="panel-section-title">
        <span>现役兵团</span>
        <span class="section-meta">点击小块在左侧展开详册 · 共 <span class="num">${regiments.length}</span> 支 / <span class="num">${totalSquads}</span> 队</span>
      </div>
      ${activeRegsHtml}
    `;
  }

  _renderDefenseAndDeepseaPanel({ mode, save, options, busy, inBattle }) {
    const ds = options?.deepsea || null;
    const activeSieges = options?.defensiveSieges || ds?.activeSieges || [];
    if (!ds && !activeSieges.length) return '';
    const canLive = mode === 'live' && !busy && !inBattle;
    const npcRaids = ds?.npcRaids || [];
    const ruins = ds?.ruins || [];
    const history = ds?.history || [];

    const siegesHtml = activeSieges
      .map((s) => {
        const wallCls = s.wallIntegrity >= 60 ? 'good' : s.wallIntegrity >= 30 ? 'warn' : 'danger';
        const morCls = s.garrisonMorale >= 60 ? 'port' : s.garrisonMorale >= 30 ? 'warn' : 'danger';
        const supPct = Math.max(0, Math.min(100, Math.round((s.supplyDays / Math.max(1, s.maxSupplyDays)) * 100)));
        const liveEnemies = (s.enemyUnits || []).filter((u) => u.squads > 0);
        const enemyDesc = liveEnemies.map((u) => `${u.name}×${u.squads}`).join('、') || '残部';
        const enemyChipsHtml = liveEnemies.length
          ? `<div class="siege-enemy-strip">${liveEnemies
              .map((u) => {
                const thumb = renderRegimentArtImg(this.catalog, this.art, u.key || u.name, {
                  className: 'siege-enemy-thumb',
                  alt: u.name,
                  w: 640,
                });
                return `<span class="siege-enemy-chip">${thumb}<span class="siege-enemy-name">${escapeHtml(u.name)}</span><b class="num">×${escapeHtml(u.squads)}</b></span>`;
              })
              .join('')}</div>`
          : '';
        return `
          <div class="siege-defense-card" data-defense-siege="${escapeHtml(s.id)}">
            <div class="card-head" style="margin-bottom:0">
              <div>
                <div class="card-title">${ICONS.fortify}<span>持久守城 · ${escapeHtml(s.siteName)}（遭 ${escapeHtml(s.attackerName)} 围攻）</span></div>
                <div class="card-sub">第 ${s.monthsUnderSiege || 0} 月 · 地形 ${escapeHtml(s.terrain)}${s.terrain === '沙漠' || s.terrain === '戈壁' ? '（干旱削弱深海 30%）' : ''} · 敌军：${escapeHtml(enemyDesc)}</div>
              </div>
              <div class="badge-row">
                <span class="hmi-badge dang">${s.source === 'deepsea' ? '深海突袭' : '城防拉锯'}</span>
                <button type="button" class="action-pill-btn" style="min-height:24px;padding:2px 7px;font-size:11px" data-focus-site="${escapeHtml(s.siteCode)}">定位</button>
              </div>
            </div>
            ${enemyChipsHtml}
            <div class="siege-meters-row">
              <div class="meter-wrap">
                <div class="meter-head"><span>城防耐久</span><b class="num">${s.wallIntegrity}%</b></div>
                <div class="progress-bar"><div class="progress-fill ${wallCls}" style="width:${s.wallIntegrity}%"></div></div>
              </div>
              <div class="meter-wrap">
                <div class="meter-head"><span>守军士气</span><b class="num">${s.garrisonMorale}%</b></div>
                <div class="progress-bar"><div class="progress-fill ${morCls}" style="width:${s.garrisonMorale}%"></div></div>
              </div>
              <div class="meter-wrap">
                <div class="meter-head"><span>城内存粮</span><b class="num">${s.supplyDays}/${s.maxSupplyDays}日</b></div>
                <div class="progress-bar"><div class="progress-fill gold" style="width:${supPct}%"></div></div>
              </div>
            </div>
            ${s.log?.length ? `<div class="siege-log-box">${s.log.slice(-3).map((line) => `<div>${escapeHtml(line)}</div>`).join('')}</div>` : ''}
            <div class="badge-row">
              <button type="button" class="strat-btn is-gold" data-act="defense" data-siege-id="${escapeHtml(s.id)}" data-mode="fortify" ${canLive ? '' : 'disabled'}>${ICONS.fortify}<span>抢修城防与补粮（25金）</span></button>
              <button type="button" class="strat-btn is-primary" data-act="defense" data-siege-id="${escapeHtml(s.id)}" data-mode="artillery" ${canLive ? '' : 'disabled'}>${ICONS.artillery}<span>城头炮击反制（35金）</span></button>
              <button type="button" class="strat-btn is-seal" data-act="defense" data-siege-id="${escapeHtml(s.id)}" data-mode="sally" ${canLive ? '' : 'disabled'}>${ICONS.sally}<span>出城反击 / 驰援（进战阵）</span></button>
              ${s.source !== 'deepsea' ? `<button type="button" class="strat-btn" data-act="defense" data-siege-id="${escapeHtml(s.id)}" data-mode="negotiate" ${canLive ? '' : 'disabled'}>${ICONS.parley}<span>犒军议和（75金）</span></button>` : ''}
            </div>
          </div>`;
      })
      .join('');

    const npcHtml = npcRaids.length
      ? `<div class="stack-list" style="gap:6px">
          ${npcRaids
            .map(
              (r) => `
              <div class="deepsea-raid-row" data-npc-raid="${escapeHtml(r.id)}">
                <div>
                  <strong>${escapeHtml(r.lordName)} · ${escapeHtml(r.siteName)}</strong>
                  <div class="card-sub">遭 ${escapeHtml(r.attackerName)} 袭扰 · 尚余 ${r.monthsLeft} 月战期${r.assisted ? ' · 已获我方驰援' : ''}</div>
                </div>
                <div class="badge-row">
                  <button type="button" class="action-pill-btn" data-focus-site="${escapeHtml(r.siteCode)}">定位</button>
                  ${
                    r.assisted
                      ? '<span class="hmi-badge good">已驰援</span>'
                      : `<button type="button" class="strat-btn is-gold" data-act="deepsea" data-mode="assist_npc" data-raid-id="${escapeHtml(r.id)}" ${canLive ? '' : 'disabled'}>${ICONS.assist}<span>驰援军资（${ds.assistCost || 40}金）</span></button>`
                  }
                </div>
              </div>`
            )
            .join('')}
        </div>`
      : '<div class="card-sub">当前暂无友方舰娘领地遭遇深海袭扰。</div>';

    return `
      <section class="defense-panel" data-deepsea-panel aria-label="持久守城与深海入侵">
        ${siegesHtml}
        ${
          ds
            ? `<div class="data-card port-left">
                <div class="card-head" style="margin-bottom:6px">
                  <div>
                    <div class="card-title">${ICONS.deepsea}<span>深海入侵态势</span></div>
                    <div class="card-sub">${ds.enabled ? `已启用随机袭扰（保护期至 ${escapeHtml(ds.graceUntil)}，其后沿岸与领地按月判定）` : '已关闭深海袭扰'}</div>
                  </div>
                  <div class="badge-row">
                    <span class="hmi-badge ${ds.enabled ? 'seal' : 'norm'}">${ds.enabled ? '警戒中' : '已关闭'}</span>
                    <button type="button" class="action-pill-btn" data-act="deepsea" data-mode="toggle" ${canLive ? '' : 'disabled'}>${ds.enabled ? '关闭深海' : '开启深海'}</button>
                  </div>
                </div>
                ${
                  ruins.length
                    ? `<div class="domain-limit-alert" style="margin-bottom:8px">
                        <strong>深海废墟待重建（${ruins.length} 处）</strong>：${escapeHtml(ruins.map((r) => r.siteName).join('、'))}。可前往「任务与委托 → 决议」执行《重建废墟地产》。
                        <button type="button" class="action-pill-btn" style="margin-left:6px" data-jump-tab="quests">前往重建</button>
                      </div>`
                    : ''
                }
                ${npcHtml}
                <div class="badge-row" style="margin-top:8px">
                  <button type="button" class="strat-btn is-seal" data-act="deepsea" data-mode="trigger_raid" data-target="player" ${canLive && (save.tables?.domains?.length || save.vassals?.length) ? '' : 'disabled'}>${ICONS.deepsea}<span>模拟深海突袭我方领地</span></button>
                  <button type="button" class="strat-btn" data-act="deepsea" data-mode="trigger_raid" data-target="npc" ${canLive ? '' : 'disabled'}>${ICONS.deepsea}<span>推演友方舰娘遇袭</span></button>
                </div>
                ${
                  history.length
                    ? `<details style="margin-top:8px"><summary class="card-sub" style="cursor:pointer">深海战报录（${history.length}）</summary>
                        <div class="siege-log-box" style="margin-top:6px">${history.slice(0, 5).map((h) => `<div>${escapeHtml(h.date)}：${escapeHtml(h.summary)}</div>`).join('')}</div>
                      </details>`
                    : ''
                }
              </div>`
            : ''
        }
      </section>`;
  }

  _parseVassalRegiment(reg) {
    if (!reg) return null;
    const remark = String(reg.备注 || '');
    const m = /【封臣征召:([^|】]+)(?:\|([^】]+))?】/.exec(remark);
    if (m) return { code: m[1], unitName: m[2] || '' };
    if (String(reg.兵团名 || '').startsWith('封臣军·')) {
      return { code: '', unitName: String(reg.兵种类别 || '') };
    }
    return null;
  }

  _renderArmySubdrawer({ mode, save, options, busy, inBattle }) {
    if (!this.subdrawerEl) return;
    if (!this.selectedArmyItem) {
      this._hideSubdrawer();
      return;
    }
    const regiments = save.tables?.regiments || [];
    const optRegs = options?.regiments || [];
    const allCatalog = this.catalog.regiments || [];
    const eligMap = new Map(optRegs.map((o) => [o.name, o]));
    const getElig = (u) => eligMap.get(u.name) ?? { name: u.name, cost: u.cost, ok: u.tier === 'common', reason: u.tier === 'common' ? '各地可募' : '' };
    const canAct = mode === 'live' && !busy && !inBattle && !save.campaign;

    let html = '';
    if (this.selectedArmyItem.kind === 'active') {
      const r = regiments.find((item) => Number(item.row_id) === Number(this.selectedArmyItem.rowId));
      if (!r) {
        this.selectedArmyItem = null;
        this._hideSubdrawer();
        return;
      }
      const vassalMeta = this._parseVassalRegiment(r);
      const baseName = vassalMeta?.unitName || r.兵团名;
      const def = findRegimentDef(this.catalog, baseName);
      const artImg = renderRegimentArtImg(this.catalog, this.art, baseName, { alt: r.兵团名, w: 1600 });
      const st = String(r.状态 || '驻守');
      const stCls = st === '驻守' ? 'is-good' : st === '参战' ? 'is-dang' : st === '在途' ? 'is-gold' : 'is-norm';
      const elig = !vassalMeta && def ? getElig(def) : { ok: false, cost: 0, reason: vassalMeta ? '封臣征召军不可扩编' : '' };
      const note = r.备注 || def?.note || '暂无详细兵志记载。';
      const leaderName = r.领队 ? r.领队 : '前锋';
      const garrisonLoc = r.驻防位置 ? r.驻防位置 : '营地';
      const orderText = `我传令${leaderName}率领${r.队数}队${r.兵团名}自${garrisonLoc}出发执行任务。`;
      html = `
        <div class="subdrawer-hd">
          <div class="subdrawer-hd-copy">
            <span class="subdrawer-eyebrow">${vassalMeta ? '封臣征召军 · 平时 0 维护' : '现役兵团 · 军籍详册'}</span>
            <div class="subdrawer-title">${escapeHtml(r.兵团名)}</div>
          </div>
          <button type="button" class="ck-win-btn is-close" data-subdrawer-close title="收起兵团详册（Esc）" aria-label="收起兵团详册">✕</button>
        </div>
        <div class="subdrawer-body">
          <div class="subdrawer-hero">
            ${artImg}
            <div class="subdrawer-hero-top">
              <span class="strat-unit-pill is-class">${escapeHtml(r.兵种类别)}</span>
              <div class="strat-unit-badges">
                <span class="strat-unit-pill is-squad num">${escapeHtml(r.队数)} 队</span>
                <span class="strat-unit-pill ${stCls}">${escapeHtml(st)}</span>
              </div>
            </div>
            <div class="subdrawer-hero-bottom">
              ${renderUnitProfileBadges(def || r.攻防特性)}
            </div>
          </div>
          <div class="subdrawer-kv-grid">
            <div class="subdrawer-kv-item">
              <span>现任领队</span>
              <strong>${escapeHtml(r.领队 ? r.领队 : '未指定')}</strong>
            </div>
            <div class="subdrawer-kv-item">
              <span>驻防位置</span>
              <strong>${escapeHtml(r.驻防位置 ? r.驻防位置 : '随营')}</strong>
            </div>
            <div class="subdrawer-kv-item">
              <span>${vassalMeta ? '编制来源' : '所属地域 / 谱系'}</span>
              <strong>${escapeHtml(vassalMeta ? '封臣应征兵团' : (def?.region || '常备编制'))}</strong>
            </div>
            <div class="subdrawer-kv-item">
              <span>扩编花费</span>
              <strong class="num">${elig.ok ? `${elig.cost} 金 / 队` : escapeHtml(elig.reason || '暂不可扩编')}</strong>
            </div>
          </div>
          ${vassalMeta
            ? '<div class="card-sub">平时军饷 0 金（封臣自理）· 出征补贴半额出征饷与行军口粮</div>'
            : (elig.upkeep ? `<div class="card-sub">每队月饷 ${elig.upkeep} 金 · 出征另加 ${elig.fieldPay} 金/月</div>` : '')}
          <div class="subdrawer-lore">${escapeHtml(note)}</div>
        </div>
        <div class="subdrawer-foot">
          ${vassalMeta && vassalMeta.code
            ? `<button type="button" class="strat-btn" data-act="vassal_levy" data-code="${escapeHtml(vassalMeta.code)}" data-mode="dismiss" ${canAct ? '' : 'disabled'}>解散归建</button>`
            : (elig.ok
              ? `<button type="button" class="strat-btn is-gold" data-act="recruit" data-name="${escapeHtml(r.兵团名)}" ${canAct ? '' : 'disabled'}>扩编 +1 队（-${elig.cost} 金）</button>`
              : '')}
          <button type="button" class="strat-btn" data-act="deploy" data-row-id="${r.row_id}" ${canAct ? '' : 'disabled'}>态：${escapeHtml(st)} ↻</button>
          <button type="button" class="action-pill-btn" data-fill-prompt="${escapeHtml(orderText)}">写调令</button>
        </div>`;
    } else if (this.selectedArmyItem.kind === 'catalog') {
      const rc = allCatalog.find((u) => u.name === this.selectedArmyItem.name);
      if (!rc) {
        this.selectedArmyItem = null;
        this._hideSubdrawer();
        return;
      }
      const artImg = renderRegimentArtImg(this.catalog, this.art, rc.name, { alt: rc.name, w: 1600 });
      const elig = getElig(rc);
      const owned = regiments.find((r) => r.兵团名 === rc.name);
      html = `
        <div class="subdrawer-hd">
          <div class="subdrawer-hd-copy">
            <span class="subdrawer-eyebrow">募兵名录 · 兵种详册</span>
            <div class="subdrawer-title">${escapeHtml(rc.name)}</div>
          </div>
          <button type="button" class="ck-win-btn is-close" data-subdrawer-close title="收起兵种详册（Esc）" aria-label="收起兵种详册">✕</button>
        </div>
        <div class="subdrawer-body">
          <div class="subdrawer-hero ${elig.ok ? '' : 'is-locked'}">
            ${artImg}
            <div class="subdrawer-hero-top">
              <span class="strat-unit-pill is-region">${escapeHtml(rc.region)}</span>
              <div class="strat-unit-badges">
                <span class="strat-unit-pill is-class">${escapeHtml(rc.unitClass)}</span>
                ${!elig.ok ? `<span class="strat-unit-pill is-locked-pill">${ICONS.lock} 未解锁</span>` : ''}
              </div>
            </div>
            <div class="subdrawer-hero-bottom">
              ${renderUnitProfileBadges(rc)}
            </div>
          </div>
          <div class="subdrawer-kv-grid">
            <div class="subdrawer-kv-item">
              <span>兵种类别</span>
              <strong>${escapeHtml(rc.unitClass)}</strong>
            </div>
            <div class="subdrawer-kv-item">
              <span>招募花费</span>
              <strong class="num">${elig.cost} 金 / 队</strong>
            </div>
            <div class="subdrawer-kv-item">
              <span>现役编成</span>
              <strong class="num">${owned ? `已编 ${owned.队数} 队` : '尚未编成'}</strong>
            </div>
            <div class="subdrawer-kv-item">
              <span>招募条件</span>
              <strong>${escapeHtml(elig.ok ? (elig.reason || '当前可募') : (elig.reason || '当前不可募'))}</strong>
            </div>
          </div>
          ${elig.upkeep ? `<div class="card-sub">每队月饷 ${elig.upkeep} 金 · 出征另加 ${elig.fieldPay} 金/月</div>` : ''}
          <div class="subdrawer-lore">${escapeHtml(rc.note || '暂无兵种介绍。')}</div>
        </div>
        <div class="subdrawer-foot">
          ${
            elig.ok
              ? `<button type="button" class="strat-btn is-gold" data-act="recruit" data-name="${escapeHtml(rc.name)}" ${canAct ? '' : 'disabled'}>募兵 +1 队（-${elig.cost} 金）</button>`
              : `<button type="button" class="strat-btn" disabled>${ICONS.lock} ${escapeHtml(elig.reason || '暂不可募')}</button>`
          }
        </div>`;
    }

    this.subdrawerEl.innerHTML = html;
    this.subdrawerEl.classList.add('is-open');
    this.subdrawerEl.setAttribute('aria-hidden', 'false');
    this.syncSubdrawerPosition();
  }

  _renderBattleSection(b, {
    canRound = false,
    canContinue = false,
    isFinishedView = false,
    battlePlayback = null,
    busy = false,
  } = {}) {
    const ev = battlePlayback?.event || null;
    const finalStatus = isFinishedView ? (ev?.status || b.status || 'win') : 'fighting';
    const statusTitle = !isFinishedView
      ? `战阵交锋 · 迎战 ${escapeHtml(b.enemyName)}`
      : finalStatus === 'win'
        ? `大破敌阵 · 击溃 ${escapeHtml(b.enemyName)}`
        : finalStatus === 'lose'
          ? `阵线受挫 · 退避 ${escapeHtml(b.enemyName)}`
          : `鸣金收兵 · 脱离 ${escapeHtml(b.enemyName)}`;
    const badgeHtml = isFinishedView
      ? `<span class="strat-unit-pill ${finalStatus === 'win' ? 'is-exc' : finalStatus === 'lose' ? 'is-dang' : 'is-warn'}">${finalStatus === 'win' ? '战局告捷' : finalStatus === 'lose' ? '阵线受挫' : '已鸣金撤退'}</span>`
      : '<span class="strat-unit-pill is-dang">战中仅允许回合指令</span>';

    const stageMeta = ev
      ? `第 ${ev.round} 回合 · ${escapeHtml(STANCES.find((x) => x.id === ev.stance)?.label || '接战')}${ev.damage || ev.taken ? `（伤敌 ${ev.damage} / 受创 ${ev.taken}）` : ''}`
      : `${escapeHtml(b.terrain || '平原')}列阵 · 候令接战`;

    const notes = [
      ...(ev?.playerNotes || []).map((t) => ({ side: 'player', text: t })),
      ...(ev?.enemyNotes || []).map((t) => ({ side: 'enemy', text: t })),
    ];

    const renderUnit = (u) => {
      const artImg = renderRegimentArtImg(this.catalog, this.art, u.key || u.name, { alt: u.name, w: 640 });
      const pct = u.maxHp ? Math.max(0, Math.min(100, Math.round((u.hp / u.maxHp) * 100))) : 0;
      const isBroken = Number(u.squads) <= 0 || Number(u.hp) <= 0;
      return `
        <div class="battle-unit-row ${isBroken ? 'is-broken' : ''}">
          ${artImg}
          <div style="flex:1;min-width:0">
            <div class="battle-unit-head">
              <strong class="battle-unit-name">${escapeHtml(u.name)}</strong>
              <span class="num battle-unit-hp">${isBroken ? '溃散' : `${u.squads}/${u.origSquads} 队 · ${u.hp}/${u.maxHp}`}</span>
            </div>
            <div class="battle-unit-meta">
              <span class="battle-unit-cat">${escapeHtml(u.category)}</span>
              ${renderUnitProfileBadges(u)}
            </div>
            <div class="progress-bar"><div class="progress-fill ${pct > 45 ? 'good' : 'danger'}" style="width:${pct}%"></div></div>
          </div>
        </div>`;
    };

    const reportHtml = battlePlayback?.message
      ? `<div class="battle-report-box ${isFinishedView ? `is-${finalStatus}` : ''}">
          <div class="battle-report-text">${escapeHtml(battlePlayback.message)}</div>
          ${notes.length ? `<div class="battle-notes-row">${notes.map((n) => `<span class="battle-note-pill is-${n.side}">${escapeHtml(n.text)}</span>`).join('')}</div>` : ''}
        </div>`
      : '';

    const canReplay = Boolean(ev);

    return `
      <div class="battle-banner ${isFinishedView ? `is-finished is-${finalStatus}` : ''}">
        <div class="battle-banner-head">
          <div>
            <strong class="battle-banner-title">${statusTitle}</strong>
            <div class="battle-banner-sub">地点：${escapeHtml(b.location)} · 地形：${escapeHtml(b.terrain)}${b.wall ? ` · 城墙防御 ×${b.wall.toFixed(2)}` : ''} · 第 <span class="num">${b.round} / 8</span> 回合</div>
          </div>
          ${badgeHtml}
        </div>

        <div class="battle-stage-shell">
          <div class="battle-stage-bar">
            <span class="battle-stage-meta">${stageMeta}</span>
            <div class="battle-stage-actions">
              ${canReplay ? '<button type="button" class="battle-stage-btn" data-battle-replay>重播本回合</button>' : ''}
              ${canContinue ? `<button type="button" class="battle-stage-btn is-accent" data-campaign-orders ${busy?'disabled':''}>围城 / 班师</button>` : ''}
              ${isFinishedView ? '<button type="button" class="battle-stage-btn is-accent" data-battle-dismiss>收起战阵</button>' : ''}
            </div>
          </div>
          <div class="battle-stage-mount" data-battle-stage-mount aria-label="像素战阵演出画布"></div>
        </div>

        ${reportHtml}

        <div class="battle-sides">
          <div>
            <div class="battle-side-label is-player">我军阵线</div>
            ${(b.playerUnits || []).map(renderUnit).join('')}
          </div>
          <div>
            <div class="battle-side-label is-enemy">敌军阵线</div>
            ${(b.enemyUnits || []).map(renderUnit).join('')}
          </div>
        </div>

        ${
          isFinishedView
            ? `<div class="battle-controls-row">
                ${canReplay ? '<button type="button" class="strat-btn" style="flex:1" data-battle-replay>重播最后一回合</button>' : ''}
                <button type="button" class="strat-btn is-gold" style="flex:1.2" data-battle-dismiss>收起战阵</button>
              </div>`
            : `<div class="battle-controls-row">
                ${STANCES.map(
                  (s) => `
                  <button type="button" class="strat-btn ${s.id === 'retreat' ? '' : 'is-seal'}" style="flex:1" data-act="round" data-stance="${s.id}" ${canRound && !busy ? '' : 'disabled'}>${escapeHtml(s.label)}</button>`
                ).join('')}
              </div>`
        }
      </div>`;
  }

  /* =====================================================================
     4. CK3 像素全景庄园 / 行营 + 右侧深漆建造与详情抽屉
     ===================================================================== */
  _renderManor({ mode, save, options, busy, inBattle }) {
    const camp = (save.tables?.camp || [])[0] || {};
    const built = save.tables?.facilities || [];
    const domains = save.tables?.domains || [];
    const hero = getProtagonistInfo(save, this.catalog);
    const residence = options?.residence || {};
    const facOptions = residence.facilities || [];
    const facOptMap = new Map(facOptions.map((o) => [o.id, o]));
    const canAct = mode === 'live' && !busy && !inBattle;
    const curIsoDate = extractIsoDate(save.tables?.global?.[0]?.当前时间);

    const mainLabel = residence.manor ? (residence.isPortSettlement ? '提督府主楼' : '庄园主楼') : camp.主建筑;
    const mainLv = Math.max(1, Number(camp.主建筑等级) || 1);
    const isHannibal = String(mainLabel).includes('汉尼拔');
    const mainMaxLv = isHannibal ? 2 : 4;
    const cap = residence.capacity ?? outerSlotCapacity(mainLabel, mainLv);

    const place = camp.营地位置;
    const isManor = residence.manor;
    const { landscape, label } = scenery(place, isManor, residence.isPortSettlement);
    const frontUri = landscape === 'coast' ? getFacilityArtUri(this.art, 'port_front') : '';
    const plots = capitalPlots[landscape];
    const coords = plots ? plots.map(([x,y]) => [x/5.6, y/3.5]) : isManor ? PORT_SLOT_COORDS : CAMP_SLOT_COORDS;
    const move = residence.relocation;
    const title = isManor ? place + '庄园' : camp.营地名;

    const bySlot = new Map();
    const builtByName = new Map();
    for (let i = 0; i < built.length; i++) {
      const row = built[i];
      const sNo = Number(row.外位) || i + 1;
      bySlot.set(sNo, row);
      builtByName.set(String(row.设施名 || ''), { row, slotNo: sNo });
    }

    let lowestEmptySlot = 0;
    for (let s = 1; s <= cap; s++) {
      if (!bySlot.has(s)) {
        lowestEmptySlot = s;
        break;
      }
    }

    const facilityTaxBonus = residence.facilityTax ?? 0;

    // 渲染 10 个槽位节点
    const slotNodesHtml = Array.from({ length: 10 }, (_, idx) => {
      const slotNo = idx + 1;
      const [xPct, yPct] = coords[idx];
      const row = bySlot.get(slotNo);
      const isSel = this.manorSelected === `slot:${slotNo}`;
      const pos = `left:${xPct}%;top:${yPct}%;`;

      if (row) {
        const def = findFacilityDef(this.catalog, row.设施名);
        const isBuilding = row.设施状态 === '在建';
        const spr = getFacilityArtUri(this.art, isBuilding ? 'fac_construction' : def?.sprite || 'supply');
        const lv = Math.max(1, Number(row.等级) || 1);
        const ticket = isBuilding ? parseBuildTicket(row, curIsoDate) : null;
        const badgeText = isBuilding
          ? ticket
            ? ticket.daysLeft > 0
              ? `余${ticket.daysLeft}日`
              : '已到期'
            : '施工'
          : `${lv}级`;
        return `
          <button type="button" class="manor-slot-node is-built ${isSel ? 'is-selected' : ''}" style="${pos}" data-manor-node="slot:${slotNo}" title="外位 ${slotNo}：${escapeHtml(row.设施名)} Lv.${lv}">
            ${spr ? `<img class="manor-fac-sprite" src="${spr}" alt="${escapeHtml(row.设施名)}">` : ''}
            <span class="manor-ribbon ${isBuilding ? 'is-building' : ''}">
              <span class="manor-diamond">${isBuilding ? ICONS.manorHammer : spr ? `<img class="manor-diamond-img" src="${spr}" alt="">` : ICONS.manorAnchor}</span>
              <span class="manor-ribbon-name">${escapeHtml(shortFacilityLabel(row.设施名))}</span>
              <span class="manor-ribbon-lv">${badgeText}</span>
            </span>
          </button>`;
      }
      if (slotNo <= cap) {
        return `
          <button type="button" class="manor-slot-node is-empty ${isSel ? 'is-selected' : ''}" style="${pos}" data-manor-node="slot:${slotNo}" title="外位 ${slotNo} · 空置（点击展开建造目录）">
            <span class="manor-diamond is-empty">${ICONS.manorPlus}</span>
            <span class="manor-slot-num">外位 ${slotNo}</span>
          </button>`;
      }
      return `
        <button type="button" class="manor-slot-node is-locked ${isSel ? 'is-selected' : ''}" style="${pos}" data-manor-node="slot:${slotNo}" title="外位 ${slotNo} · 未解锁">
          <span class="manor-diamond is-locked">${ICONS.manorLock}</span>
        </button>`;
    }).join('');

    // 右侧深漆抽屉
    this.manorContext = {
      mode, camp, domains, hero, curIsoDate, built, bySlot, builtByName, cap,
      mainLabel, mainLv, mainMaxLv, isManor, residence, facOptMap, canAct,
    };
    const drawerHtml = this.manorDrawerOpen ? this._renderManorDrawer(this.manorContext) : '';

    return `
      <div class="manor-shell">
        <div class="manor-top-bar">
          <div class="manor-kpi-strip">
            <span class="manor-kpi"><b>库银</b><em class="is-gold num">${hero.gold} 金</em></span>
            <span class="manor-kpi"><b>外位</b><em class="num">${built.length} / ${cap}</em></span>
            ${isManor ? `<span class="manor-kpi"><b>设施月税</b><em class="is-good num">+${facilityTaxBonus}/月</em></span>` : ''}
            <span class="manor-kpi"><b>护卫</b><em class="num">${escapeHtml(camp.护卫人数 ?? 0)} 人</em></span>
            ${options?.effects?.facilityDiscountPct ? `<span class="manor-kpi"><b>学识减免</b><em class="is-port num">-${options.effects.facilityDiscountPct}%</em></span>` : ''}
          </div>
          ${save.stowedCamp?.length ? `<span class="manor-kpi" title="${escapeHtml(save.stowedCamp.map(f=>f.设施名).join("、"))}">行营封存 ${save.stowedCamp.length} 件</span>` : ""}
          ${!this.manorDrawerOpen ? '<button type="button" class="strat-btn" data-manor-drawer="open">展开建造栏</button>' : ''}
        </div>

        <div class="manor-board ${this.manorDrawerOpen ? 'has-drawer' : 'is-wide'}">
          <div class="manor-stage-frame">
            <div class="manor-stage-head">
              <div class="manor-stage-title-group">
                <span class="manor-stage-title">${escapeHtml(title)}</span>
                <span class="manor-stage-sub">${isManor ? (options?.residence?.landlessManor ? '无地庄园 · 常驻' : '常驻') : escapeHtml(camp.行程状态 || '驻营')}</span>
              </div>
              <span class="hmi-badge ${isManor ? 'info' : 'gold'}">${label}</span>
            </div>
            <div class="manor-stage-wrap">
              <div class="manor-stage-canvas${isManor ? ' is-estate' : ''}">
                ${isManor
                  ? `<canvas class="manor-bg-img" data-landscape="${landscape}" width="560" height="350" role="img" aria-label="${label}"></canvas>`
                  : `<img class="manor-bg-img" src="${getFacilityArtUri(this.art, 'camp_base')}" alt="${label}">`}
                <button type="button" class="manor-main-node ${this.manorSelected === 'main' ? 'is-selected' : ''}" style="top:${isManor ? 8 : 46}%" data-manor-node="main" title="查看主建筑">
                  <span class="manor-ribbon is-main">
                    <span class="manor-diamond">${ICONS.manorAnchor}</span>
                    <span class="manor-ribbon-name">${escapeHtml(mainLabel)}</span>
                    <span class="manor-ribbon-lv">${mainLv}级</span>
                  </span>
                </button>
                ${slotNodesHtml}
                ${frontUri ? `<img class="manor-front-img" src="${frontUri}" alt="">` : ''}
              </div>
            </div>
            <div class="manor-stage-footer">
              <span class="manor-stage-hint">${escapeHtml(move?.issue || '点选主楼或外位查看详情')}</span>
              <div class="manor-stage-actions">
                ${move && !save.campaign && !move.issue ? `<button type="button" class="strat-btn" data-act="relocate" ${canAct ? '' : 'disabled'}>${isManor ? '迁庄园至' : '移营至'}${escapeHtml(move.destination)}</button>` : ''}
                <button type="button" class="strat-btn is-primary" data-manor-node="${lowestEmptySlot ? `slot:${lowestEmptySlot}` : 'main'}">${lowestEmptySlot ? `建造外位 ${lowestEmptySlot}` : '查看主建筑'}</button>
              </div>
            </div>
          </div>
          ${drawerHtml}
        </div>
        ${options?.rhodes?.active ? this._renderRhodesDeck({ rhodes: options.rhodes, canAct, gold: hero.gold }) : ''}
      </div>
    `;
  }

  _renderRhodesDeck({ rhodes, canAct, gold }) {
    const rooms = rhodes.rooms || [];
    return `
      <section class="rhodes-deck" aria-label="罗德岛陆行舰独立栏位" data-rhodes-deck>
        <header class="rhodes-head">
          <div class="rhodes-title-group">
            <h3>罗德岛陆行舰</h3>
            <span class="hmi-badge info">独立栏位 · 不占庄园/行营外位</span>
            <span class="hmi-badge ${rhodes.arknightsUnlocked ? 'good' : 'gold'}">${rhodes.arknightsUnlocked ? '罗德岛寻访已解锁' : '未解锁罗德岛寻访'}</span>
          </div>
          <div class="rhodes-kpi-row">
            <span class="rhodes-kpi">主舰 <b class="num">Lv.${rhodes.baseLevel}</b></span>
            <span class="rhodes-kpi">舱室上限 <b class="num">Lv.${rhodes.maxRoomLevel}</b></span>
            <span class="rhodes-kpi">罗德岛月收 <b class="num is-good">+${rhodes.totalIncome} 金</b></span>
            ${rhodes.arknightsDiscount ? `<span class="rhodes-kpi">寻访减免 <b class="num">-${rhodes.arknightsDiscount} 金</b></span>` : ''}
            <span class="rhodes-kpi">库银 <b class="num is-gold">${gold} 金</b></span>
          </div>
        </header>
        ${
          !rhodes.arknightsUnlocked
            ? `<div class="rhodes-banner">提示：在下方「人事办公室」点出 Lv.1「准时下班」后，将自动解锁抽卡栏中的「罗德岛寻访」卡池。</div>`
            : `<div class="rhodes-banner is-ready">已点出「准时下班」：抽卡栏「罗德岛寻访」已解锁（当前每次 ${rhodes.arknightsCost} 金），可随时前往寻访泰拉干员。<button type="button" class="action-pill-btn" data-open-draw="arknights">前往罗德岛寻访</button></div>`
        }
        <div class="rhodes-grid">
          ${rooms
            .map((r) => {
              const isGate = r.unlocksArknights && r.level < 1;
              const btnLabel = r.nextLevel
                ? `${r.level === 0 ? '建设' : '升级'} Lv.${r.nextLevel}（${r.nextCost} 金）`
                : '已满级';
              return `
                <article class="rhodes-card ${r.isMain ? 'is-main' : ''} ${isGate ? 'is-gate' : ''}" data-rhodes-room="${escapeHtml(r.id)}">
                  <div class="rhodes-card-head">
                    <div>
                      <strong>${escapeHtml(r.label)}</strong>
                      <span class="rhodes-role">${escapeHtml(r.role)}</span>
                    </div>
                    <span class="hmi-badge ${r.level > 0 ? 'gold' : 'norm'} num">Lv.${r.level} / ${r.maxLevel}</span>
                  </div>
                  <div class="rhodes-cur-name">${escapeHtml(r.currentName)}</div>
                  <div class="rhodes-cur-eff">${escapeHtml(r.currentEffect)}</div>
                  ${r.desc ? `<p class="rhodes-desc fangsong">${escapeHtml(r.desc)}</p>` : ''}
                  ${
                    r.nextLevel
                      ? `<div class="rhodes-next">
                          <div class="rhodes-next-meta">下一级：<b>${escapeHtml(r.nextName)}</b> · ${escapeHtml(r.nextEffect)}</div>
                          <button type="button" class="strat-btn ${isGate ? 'is-seal' : 'is-gold'}" data-act="rhodes" data-room-id="${escapeHtml(r.id)}" ${canAct && r.canUpgrade ? '' : 'disabled'}>${escapeHtml(btnLabel)}</button>
                          ${r.reason && !r.canUpgrade ? `<div class="rhodes-reason">${escapeHtml(r.reason)}</div>` : ''}
                        </div>`
                      : `<div class="rhodes-next"><span class="hmi-badge good">已达最高级</span></div>`
                  }
                </article>`;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  _renderManorLevelChain(curLv, maxLv, buildingTargetLv, spriteUri) {
    const pips = [];
    for (let lv = 1; lv <= maxLv; lv++) {
      let cls = 'manor-lv-pip';
      if (lv <= curLv) cls += ' is-done';
      if (lv === curLv && curLv > 0) cls += ' is-current';
      if (buildingTargetLv && lv === buildingTargetLv) cls += ' is-building';
      else if (!buildingTargetLv && lv === curLv + 1 && curLv < maxLv) cls += ' is-next';
      pips.push(`
        <div class="${cls}" title="Lv.${lv}">
          <div class="manor-lv-diamond">
            ${spriteUri ? `<img class="manor-lv-ico" src="${spriteUri}" alt="">` : `<span class="manor-lv-num-in">${lv}</span>`}
          </div>
          <span class="manor-lv-idx num">${lv}</span>
        </div>`);
    }
    return `<div class="manor-lv-chain">${pips.join('')}</div>`;
  }

  _renderCourt({ residence, camp, built, curIsoDate, mode, canAct }) {
    const list = this.catalog.court;
    const { courtStage: stage, courtIssue: issue } = residence;
    const index = this.courtPreview ?? Math.min(stage, list.length - 1);
    const due = /^宫廷改造·[^｜]+｜阶段[1-4]｜验收日(\d{4}-\d{2}-\d{2})｜/.exec(camp.主工程)?.[1];
    const chips = list.map((item, i) => {
      const icon = getFacilityArtUri(this.art, item.id);
      const status = i < stage ? '已完成' : i > stage ? `第 ${i + 1} 阶` : issue ? '未开放' :
        !due ? (mode === 'live' ? '可开工' : '可预览') : curIsoDate < due ? '营造中' : '已到期';
      return `<button type="button" class="manor-court-chip ${i < stage ? 'is-done' : ''}" data-court-preview="${i}" aria-pressed="${i === index}" aria-describedby="tip-${item.id}">
        ${icon ? `<img src="${icon}" alt="">` : ''}<span>${escapeHtml(item.name)}</span><small>${status}</small>
      </button>
      <div popover="manual" role="tooltip" id="tip-${item.id}" class="manor-court-tip">
        <b>${escapeHtml(courtText[item.id].facility)}</b>${escapeHtml(courtText[item.id].description)}
      </div>`;
    }).join('');
    const detail = list.map((def, i) => {
      const text = courtText[def.id];
      const current = i === stage;
      let action;
      if (i < stage) {
        action = '<div class="manor-eta-row">已完工启用 · 无需再次营造</div>';
      } else if (issue) {
        action = `<div class="manor-status-banner">${escapeHtml(issue)}</div>`;
      } else if (i > stage) {
        action = `<button type="button" class="strat-btn" data-court-preview="${stage}">须按顺序营造 · 查看${escapeHtml(list[stage].name)}</button>`;
      } else if (due) {
        const left = diffGameDays(curIsoDate, due);
        action = left > 0
          ? `<div class="manor-work-box is-progress">
              <div class="manor-progress-head">
                <span class="manor-progress-title">营造中 · 还有 <b class="num">${left}</b> 天完工</span>
                <span class="manor-progress-due num">预计 ${escapeHtml(formatGameDate(due))} 完工</span>
              </div>
              <div class="manor-progress-note">推进日期至 ${escapeHtml(formatGameDate(due))} 时将自动完工启用，无需手动验收。</div>
            </div>`
          : `<div class="manor-work-box is-ready">
              <div class="manor-progress-head">
                <span class="manor-progress-title">旧档工程已到期 · 推进日期将自动完工</span>
                <span class="manor-progress-due num">${escapeHtml(formatGameDate(due))}</span>
              </div>
              <button type="button" class="manor-primary-btn is-accept" data-manor-submit="court-accept" ${canAct ? '' : 'disabled'}>立即补验${escapeHtml(def.name)}</button>
            </div>`;
      } else {
        const { days, baseDays } = estimateBuildDuration(def, 1, built, this.catalog);
        action = `<button type="button" class="manor-primary-btn" data-manor-submit="court" data-days="${baseDays}" ${canAct ? '' : 'disabled'}>开工营造${escapeHtml(def.name)} · 预计 ${days} 天</button>`;
      }
      return `<div class="manor-work-box" data-court-detail="${i}" ${i === index ? '' : 'hidden'}>
          <div class="manor-cost-row"><b>${escapeHtml(def.name)}</b>${i >= stage && !(current && due) ? `<span class="manor-cost-val">基础造价 ${def.baseCost} 金</span>` : ''}</div>
          <div class="manor-effect-bullets"><b>独立版效果：</b>${escapeHtml(def.effect)}</div>
          <div class="manor-court-story"><b>原模组 · ${escapeHtml(text.title)}</b>${escapeHtml(text.event)}
            <details><summary>${escapeHtml(text.facility)} · 设施原文</summary>${escapeHtml(text.description)}</details>
          </div>${action}
        </div>`;
    }).join('');
    return `<div class="manor-drawer-sec-title">王室宫廷营造 · 已完成 ${stage}/${list.length}</div>
      <div class="manor-court-row">${chips}</div>
      <div aria-live="polite">${detail}</div>`;
  }

  _renderManorDrawer({
    mode,
    camp,
    domains,
    hero,
    curIsoDate,
    built,
    bySlot,
    builtByName,
    cap,
    mainLabel,
    mainLv,
    mainMaxLv,
    isManor,
    residence,
    facOptMap,
    canAct,
  }) {
    const sel = this.manorSelected || 'main';

    // 1. 主建筑 + 王室宫廷四项
    if (sel === 'main') {
      const localDomain = domains.find(d => d.领地名 === camp.营地位置);
      const interior = camp.主位内装.replace(/【宫廷改造·[^·】]+·[1-4]·([^】]+)】/, '宫廷 · $1');
      const receipt = camp.收支凭据.replace(/^宫廷改造·[^｜]+｜阶段[1-4]｜验收日[\d-]+｜/, '')
        .replace(/；领工：[^｜]+｜/, ' · ').replace(/\d{4}-\d{2}-\d{2}/g, date => formatGameDate(date));
      const expandPrompt = `我想核对当前金币与材料，筹备扩建主建筑【${mainLabel}】以开放更多外位。`;
      return `
        <aside class="manor-drawer" aria-label="主建筑与宫廷详情">
          <div class="manor-drawer-hd">
            <div>
              <div class="manor-drawer-title">${escapeHtml(mainLabel)}</div>
              <div class="manor-drawer-sub">${isManor ? '庄园主位' : '行营主位'} · Lv.${mainLv} / ${mainMaxLv}</div>
            </div>
            <button type="button" class="manor-drawer-close" data-manor-drawer="close" aria-label="收起">✕</button>
          </div>
          <div class="manor-emblem-bar">
            <div class="manor-emblem-main">${ICONS.manorAnchor}</div>
            <div class="manor-emblem-connector"></div>
            <div class="manor-interior-pill ${camp.主位内装 && camp.主位内装 !== '无' ? 'is-filled' : ''}">
              <span class="manor-interior-dot">✦</span>
              <span class="manor-interior-txt">${escapeHtml(interior && interior !== '无' ? interior : '主位内装空置')}</span>
            </div>
          </div>
          ${this._renderManorLevelChain(mainLv, mainMaxLv, 0, '')}
          <div class="manor-drawer-body">
            <div class="manor-kv-list">
              <div class="manor-kv"><span>${isManor ? '庄园宗旨' : '营地宗旨'}</span><b>${escapeHtml(camp.营地宗旨 || '自由')}</b></div>
              <div class="manor-kv"><span>驻地状态</span><b>${escapeHtml(camp.营地位置 || '待定')} · ${escapeHtml(camp.行程状态 || '驻营')}</b></div>
              <div class="manor-kv"><span>外位容量</span><b class="num">已占 ${built.length} / 开放 ${cap} 槽</b></div>
              <div class="manor-kv"><span>收支凭据</span><b>${escapeHtml(receipt || '—')}</b></div>
              ${localDomain ? `<div class="manor-kv"><span>驻地月税</span><b>${escapeHtml(localDomain.领地名)} · +${escapeHtml(localDomain.日税折算)}金/月</b></div>` : ''}
            </div>

            ${isManor ? this._renderCourt({ residence, camp, built, curIsoDate, mode, canAct }) : ''}

            <div style="margin-top:auto;display:flex;flex-direction:column;gap:5px">
              <button type="button" class="strat-btn" data-fill-prompt="${escapeHtml(expandPrompt)}">筹划扩建主建筑</button>
            </div>
          </div>
        </aside>`;
    }

    const slotNo = Number(sel.replace('slot:', '')) || 1;
    const row = bySlot.get(slotNo);

    // 2. 已建成槽位详情 + 升级/验收工单
    if (row) {
      const def = findFacilityDef(this.catalog, row.设施名);
      const opt = def ? facOptMap.get(def.id) : null;
      const curLv = Math.max(1, Number(row.等级) || 1);
      const maxLv = def?.maxLevel || 6;
      const status = String(row.设施状态 || '可用');
      const isBuilding = status === '在建';
      const spr = getFacilityArtUri(this.art, def?.sprite || 'supply');
      const ticket = parseBuildTicket(row, curIsoDate);
      const targetLv = isBuilding && ticket ? ticket.targetLv : curLv + 1;
      const levelDesc = def?.levelDescs?.[curLv] || def?.desc || '';
      const nextDur = def && curLv < maxLv ? estimateBuildDuration(def, curLv + 1, built, this.catalog) : null;
      const nextCost = opt?.cost ?? def?.baseCost ?? 0;
      const needsBranch = Boolean(def?.branches && curLv + 1 === (def.levels?.length || 0) + 1);
      const canAffordNext = mode !== 'live' || hero.gold >= nextCost;

      return `
        <aside class="manor-drawer" aria-label="已建设施详情">
          <div class="manor-drawer-hd">
            <div>
              <div class="manor-drawer-title">${escapeHtml(row.设施名)}</div>
              <div class="manor-drawer-sub">外位 ${slotNo} · Lv.${curLv} / ${maxLv} · ${escapeHtml(status)}</div>
            </div>
            <button type="button" class="manor-drawer-close" data-manor-drawer="close" aria-label="收起">✕</button>
          </div>
          <div class="manor-emblem-bar">
            <div class="manor-emblem-main">${spr ? `<img class="manor-emblem-img" src="${spr}" alt="">` : ICONS.manorAnchor}</div>
            <div class="manor-emblem-connector"></div>
            <div class="manor-interior-pill ${row.内装 && row.内装 !== '无' ? 'is-filled' : ''}">
              <span class="manor-interior-dot">✦</span>
              <span class="manor-interior-txt">${escapeHtml(row.内装 && row.内装 !== '无' ? row.内装 : '内装空位')}</span>
            </div>
          </div>
          ${this._renderManorLevelChain(curLv, maxLv, isBuilding ? targetLv : 0, spr)}
          <div class="manor-drawer-body">
            <div class="manor-effect-box">
              <div class="manor-effect-hd">
                <span class="manor-effect-name">${escapeHtml(def?.levels?.[curLv - 1] || row.设施名)}</span>
                <span class="hmi-badge ${facilityBadgeCls(status)}">${escapeHtml(status)}</span>
              </div>
              <div class="manor-effect-bullets">· <b>${escapeHtml(def?.effect || '随营常规设施')}</b></div>
              ${levelDesc ? `<div class="manor-desc-text">${escapeHtml(levelDesc)}</div>` : ''}
            </div>
            <div class="manor-kv-list">
              <div class="manor-kv"><span>所在位置</span><b>${escapeHtml(row.设施位置 || '随营')}</b></div>
              <div class="manor-kv"><span>负责人</span><b>${escapeHtml(row.负责人 || '未指定')}</b></div>
              <div class="manor-kv"><span>工程记录</span><b>${escapeHtml(row.工程记录 || '—')}</b></div>
            </div>
            ${
              isBuilding
                ? ticket && ticket.daysLeft > 0
                  ? `<div class="manor-work-box is-progress">
                      <div class="manor-progress-head">
                        <span class="manor-progress-title">施工中 · 还有 <b class="num">${ticket.daysLeft}</b> 天建立完成</span>
                        <span class="manor-progress-due num">预计 ${escapeHtml(formatGameDate(ticket.dueDate))} 完工</span>
                      </div>
                      <div class="manor-progress-note">推进日期至 ${escapeHtml(formatGameDate(ticket.dueDate))} 时将自动完工启用 Lv.${targetLv}，无需手动验收。</div>
                    </div>`
                  : `<div class="manor-work-box is-ready">
                      <div class="manor-progress-head">
                        <span class="manor-progress-title">旧档工程已到期 · 推进日期将自动完工</span>
                        ${ticket ? `<span class="manor-progress-due num">${escapeHtml(formatGameDate(ticket.dueDate))}</span>` : ''}
                      </div>
                      <button type="button" class="manor-primary-btn is-accept" data-manor-submit="accept" data-slot="${slotNo}" ${canAct ? '' : 'disabled'}>立即补验 Lv.${targetLv}</button>
                    </div>`
                : curLv < maxLv && def
                  ? `<div class="manor-work-box">
                      <div class="manor-cost-row">
                        <span class="manor-cost-lbl">升级至 Lv.${curLv + 1}</span>
                        <span class="manor-cost-val num ${canAffordNext ? '' : 'is-short'}">${nextCost} 金</span>
                      </div>
                      <div class="manor-eta-row">
                        <span>预计工期</span>
                        <b class="num">${nextDur.days} 天建成${nextDur.pct ? `（已提速 ${nextDur.pct}%）` : ''}</b>
                      </div>
                      ${
                        needsBranch
                          ? `<div class="manor-branch-row">
                              <label for="manor-branch">改建方向</label>
                              <select id="manor-branch">
                                ${def.branches.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('')}
                              </select>
                            </div>`
                          : ''
                      }
                      <button type="button" class="manor-primary-btn" data-manor-submit="upgrade" data-slot="${slotNo}" data-days="${nextDur.baseDays}" ${canAct && !opt?.reason && canAffordNext ? '' : 'disabled'}>${!canAffordNext ? `金币不足（需 ${nextCost} 金）` : `升级至 ${curLv + 1} 级（${nextDur.days} 天完工）`}</button>
                    </div>`
                  : `<div class="manor-status-banner">已达最高等级 Lv.${maxLv}</div>`
            }
          </div>
        </aside>`;
    }

    // 3. 空置槽位：右侧展开建筑图标目录 + 选中详情 + 开工工单（完全贴合 CK3 庄园体验）
    if (slotNo <= cap) {
      const sorted = (this.catalog.facilities || []).filter(f => f.camp !== isManor &&
        facOptMap.has(f.id) && !builtByName.has(f.name));
      let activeDef = sorted.find((f) => f.id === this.manorCatalogId) || sorted[0];
      if (activeDef) this.manorCatalogId = activeDef.id;
      const activeOpt = activeDef ? facOptMap.get(activeDef.id) : null;
      const activeSpr = activeDef ? getFacilityArtUri(this.art, activeDef.sprite) : '';
      const lockedReason = activeOpt?.reason || '';
      const buildDur = activeDef ? estimateBuildDuration(activeDef, 1, built, this.catalog) : null;
      const buildCost = activeOpt?.cost ?? activeDef?.baseCost ?? 0;
      const canAffordBuild = mode !== 'live' || hero.gold >= buildCost;

      return `
        <aside class="manor-drawer" aria-label="外位建造目录">
          <div class="manor-drawer-hd">
            <div>
              <div class="manor-drawer-title">外位 <span data-empty-slot>${slotNo}</span> · 选择建造</div>
              <div class="manor-drawer-sub">点选下方建筑预览效果、工期与费用</div>
            </div>
            <button type="button" class="manor-drawer-close" data-manor-drawer="close" aria-label="收起">✕</button>
          </div>
          <div class="manor-drawer-body">
            <div class="manor-catalog-grid">
              ${sorted
                .map((f) => {
                  const opt = facOptMap.get(f.id);
                  const spr = getFacilityArtUri(this.art, f.sprite);
                  const isAct = activeDef && f.id === activeDef.id;
                  const isLock = Boolean(opt?.reason);
                  return `
                    <button type="button" class="manor-cat-item ${isAct ? 'is-active' : ''} ${isLock ? 'is-locked' : ''}" data-manor-cat="${escapeHtml(f.id)}">
                      ${spr ? `<img class="manor-cat-ico" src="${spr}" alt="">` : ''}
                      <span class="manor-cat-info">
                        <b>${escapeHtml(shortFacilityLabel(f.name))}</b>
                        <small class="num">${opt?.cost ?? f.baseCost}金 · ${f.camp ? '行营' : '庄园'}</small>
                      </span>
                    </button>`;
                })
                .join('')}
            </div>

            ${
              activeDef
                ? `
              ${this._renderManorLevelChain(0, activeDef.maxLevel || 6, 0, activeSpr)}
              <div class="manor-effect-box">
                <div class="manor-effect-hd">
                  <span class="manor-effect-name">${escapeHtml(activeDef.name)}</span>
                  <span class="hmi-badge ${lockedReason ? 'warn' : 'info'}">${activeDef.camp ? '随营设施' : '庄园设施'}</span>
                </div>
                <div class="manor-effect-bullets">
                  <div>· 效果：<b>${escapeHtml(activeDef.effect)}</b></div>
                  ${activeDef.taxPerLevel ? `<div>· 月税：<em>+${activeDef.taxPerLevel} 金/级</em>（满级 +${activeDef.taxPerLevel * activeDef.maxLevel} 金/月）</div>` : ''}
                </div>
                ${activeDef.desc ? `<div class="manor-desc-text">${escapeHtml(activeDef.desc)}</div>` : ''}
              </div>

              ${
                lockedReason
                  ? `<div class="manor-status-banner">未达筹建条件：${escapeHtml(lockedReason)}</div>`
                  : `<div class="manor-work-box">
                      <div class="manor-cost-row">
                        <span class="manor-cost-lbl">开工建造 Lv.1</span>
                        <span class="manor-cost-val num ${canAffordBuild ? '' : 'is-short'}">${buildCost} 金</span>
                      </div>
                      <div class="manor-eta-row">
                        <span>预计工期</span>
                        <b class="num">${buildDur.days} 天建成${buildDur.pct ? `（已提速 ${buildDur.pct}%）` : ''}</b>
                      </div>
                      <button type="button" class="manor-primary-btn" data-manor-submit="build" data-facility-id="${escapeHtml(activeDef.id)}" data-days="${buildDur.baseDays}" data-target-slot="${slotNo}" ${canAct && canAffordBuild ? '' : 'disabled'}>${mode === 'live' ? (!canAffordBuild ? `金币不足（需 ${buildCost} 金）` : `开工建造 ${escapeHtml(activeDef.name)}（${buildDur.days} 天完工）`) : '连接后端后可开工建造'}</button>
                    </div>`
              }`
                : ''
            }
          </div>
        </aside>`;
    }

    // 4. 未解锁槽位
    return `
      <aside class="manor-drawer" aria-label="未解锁外位">
        <div class="manor-drawer-hd">
          <div>
            <div class="manor-drawer-title">外位 ${slotNo} · 尚未解锁</div>
            <div class="manor-drawer-sub">当前已开放 ${cap} / 10 个外位</div>
          </div>
          <button type="button" class="manor-drawer-close" data-manor-drawer="close" aria-label="收起">✕</button>
        </div>
        <div class="manor-drawer-body">
          <div class="manor-effect-box">
            <div class="manor-effect-hd"><span class="manor-effect-name">解锁条件</span><span class="hmi-badge warn">未开放</span></div>
            <div class="manor-effect-bullets">
              <div>· ${escapeHtml(isManor ? (slotNo > 6 ? '庄园最多开放 6 个外位' : `主楼升至 Lv.${slotNo - 3} 开放`) : lockedSlotHint(slotNo))}</div>
              <div>· 当前主建筑：<b>${escapeHtml(mainLabel)} · Lv.${mainLv}</b>（容量 ${cap} 槽）</div>
              <div>· ${isManor ? '主楼 Lv.1–4 对应 4/5/6/6 槽。' : '大帐 Lv.1–4 对应 4/5/6/6 槽；汉尼拔级 Lv.1–2 对应 8/10 槽。'}</div>
            </div>
          </div>
          <button type="button" class="manor-primary-btn" style="margin-top:auto" data-manor-node="main">返回查看主建筑</button>
        </div>
      </aside>`;
  }

  /* =====================================================================
     5. 任务与委托（特殊舰娘任务树 + 国家与特殊决议 + 人物任务 + 佣兵委托）
     ===================================================================== */
  _renderQuests({ mode, save, options, busy, inBattle }) {
    const quests = save.tables?.quests || [];
    const contracts = save.tables?.contracts || [];
    const memos = save.tables?.memo || [];
    const network = save.tables?.network || [];
    const canAct = mode === 'live' && !busy && !inBattle;
    const questJumpItems = [
      { id: 'q-tree', label: '舰娘任务树' },
      { id: 'q-decisions', label: '决议与誓约' },
      ...(options?.neoforce ? [{ id: 'q-neoforce', label: 'NEOFORCE' }] : []),
      { id: 'q-personal', label: '人物与备忘' },
      { id: 'q-contracts', label: '佣兵委托' },
    ];
    const questSubnav = `<nav class="ledger-subnav" aria-label="任务分区导航">${questJumpItems
      .map((it) => `<button type="button" class="ledger-subnav-btn" data-ledger-jump="${it.id}">${escapeHtml(it.label)}</button>`)
      .join('')}</nav>`;

    return `
      ${questSubnav}
      <section class="hexi-tree" data-ledger-anchor="q-tree" aria-label="867 特殊舰娘任务树"></section>
      ${this._renderDecisionsPanel({ mode, save, options, canAct })}
      ${this._renderNeoforcePanel({ mode, save, options, canAct })}
      <div class="stack-list" style="margin-bottom:10px" data-ledger-anchor="q-personal">
        <div class="data-card accent-left">
          <div class="card-head"><div class="card-title">已知人物任务</div><span class="hmi-badge gold num">${quests.length} 条</span></div>
          ${
            quests.length
              ? quests
                  .map(
                    (q) => `
                    <div style="padding:6px 0;border-top:1px dashed var(--border-light)">
                      <div style="display:flex;justify-content:space-between;gap:6px">
                        <strong>${escapeHtml(q.任务名 || q.任务ID)}</strong>
                        <span class="hmi-badge norm">${escapeHtml(q.状态)} · 阶段${escapeHtml(q.阶段)}</span>
                      </div>
                      <div class="card-muted-text fangsong" style="margin-top:2px">下一步：${escapeHtml(q.下一步 || '待续')}</div>
                    </div>`
                  )
                  .join('')
              : '<div class="empty-state">尚未触发已登记的人物任务，须随剧情见闻逐步显露。</div>'
          }
        </div>

        <div class="data-card port-left">
          <div class="card-head">
            <div class="card-title">关系网络与备忘</div>
            <div class="badge-row">
              ${network.length ? `<span class="hmi-badge info num">关系 ${network.length}</span>` : ''}
              ${memos.length ? `<span class="hmi-badge gold num">备忘 ${memos.length}</span>` : ''}
              ${!network.length && !memos.length ? '<span class="hmi-badge info num">0 条</span>' : ''}
            </div>
          </div>
          ${
            network.length || memos.length
              ? `
                ${
                  network.length
                    ? `
                      ${memos.length ? '<div class="ledger-subhead"><span>关系网络</span></div>' : ''}
                      <div class="relation-list">${network.map((n) => renderRelationItemHtml(n)).join('')}</div>
                    `
                    : ''
                }
                ${
                  memos.length
                    ? `
                      ${network.length ? '<div class="ledger-subhead"><span>私人备忘</span></div>' : ''}
                      <div class="memo-list">${memos.map((m, i) => renderMemoItemHtml(m, i)).join('')}</div>
                    `
                    : ''
                }
              `
              : '<div class="empty-state">暂无已立约的关系或私人待办。</div>'
          }
        </div>
      </div>

      <div class="data-card" style="margin-bottom:10px" data-ledger-anchor="q-contracts">
        <div class="card-head"><div class="card-title">已承接委托</div><span class="hmi-badge num">${contracts.length} 份</span></div>
        ${
          contracts.length
            ? contracts
                .map((c) => {
                  const phase = String(c.进度 || c.状态 || '').trim();
                  const paid = String(c.收讫记录 || '').trim();
                  const isPureGold = /^(?:(?:赏金|报酬|酬金)\s*[:：]?\s*)?(\d+)\s*(?:枚)?金(?:币)?$/.test(
                    String(c.报酬 || '').trim()
                  );
                  const unpaid = !paid || ['未收款', '未收讫', '未收', '无'].includes(paid);
                  const battleJob = (this.catalog.jobs || []).find((j) => j.name === c.委托名 && j.canBattle);
                  const badgeHtml =
                    phase === '待结算'
                      ? isPureGold && unpaid
                        ? `<button type="button" class="strat-btn is-gold" data-act="collect" data-row-id="${c.row_id}" ${canAct ? '' : 'disabled'}>补领结款</button>`
                        : '<span class="hmi-badge norm">按条款核结</span>'
                      : phase === '已结清'
                        ? '<span class="hmi-badge good">已自动结清</span>'
                        : ['进行中', '待验收'].includes(phase) && isPureGold && unpaid
                          ? '<span class="hmi-badge gold">完成后自动结清</span>'
                          : `<span class="hmi-badge norm">${escapeHtml(phase || '处理中')}</span>`;
                  const battleBtnHtml =
                    battleJob && phase === '进行中'
                      ? `<button type="button" class="strat-btn is-seal" data-act="contract_battle" data-contract="${escapeHtml(c.委托号)}" ${canAct && !save.campaign ? '' : 'disabled'}>出战履约</button>`
                      : '';
                  const rightHtml = battleBtnHtml
                    ? `<div class="badge-row" style="flex-shrink:0">${badgeHtml}${battleBtnHtml}</div>`
                    : badgeHtml;
                  return `
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0;border-top:1px dashed var(--border-light)">
                    <div>
                      <strong>${escapeHtml(c.委托号)} · ${escapeHtml(c.委托名)}</strong>
                      <div class="card-sub">主顾：${escapeHtml(c.主顾 || c.委托人 || '—')} · 报酬 ${escapeHtml(c.报酬)} · 进度：${escapeHtml(phase)}${phase === '已结清' && paid && !unpaid ? ` · ${escapeHtml(paid)}` : ''}</div>
                    </div>
                    ${rightHtml}
                  </div>`;
                })
                .join('')
            : '<div class="empty-state">尚未承接地方契约，可在下方布告栏揭榜。</div>'
        }
      </div>

      ${this._renderContractBoardSection({ options, canAct })}
    `;
  }

  _renderContractBoardSection({ options, canAct }) {
    const board = options?.contractBoard || null;
    if (board?.lordBoardEnabled) {
      const offers = board.offers || [];
      const refreshLabel = board.freeRefreshAvailable
        ? '刷新委托（本月免费）'
        : `刷新委托（${board.refreshCost || 10} 金）`;
      return `
        <div class="contract-board-head" data-contract-board="${escapeHtml(board.kind || 'lord')}">
          <div>
            <div class="panel-section-title" style="margin:0">
              <span>${escapeHtml(board.title || '领主委托榜')}</span>
              <span class="section-meta">${offers.length} 项</span>
            </div>
            ${board.subtitle ? `<div class="contract-board-sub">${escapeHtml(board.subtitle)}</div>` : ''}
          </div>
          <button type="button" class="strat-btn" data-act="contract_board" data-mode="refresh" ${canAct ? '' : 'disabled'}>${refreshLabel}</button>
        </div>
        <div class="stack-list">
          ${
            offers.length
              ? offers
                  .map((o) => {
                    const diffCls = o.difficulty === '高' ? 'dang' : o.difficulty === '中' ? 'norm' : 'good';
                    return `
                      <div class="data-card port-left" data-contract-offer="${escapeHtml(o.id)}">
                        <div class="card-head">
                          <div>
                            <div class="card-title">${escapeHtml(o.name)}</div>
                            <div class="card-sub">${escapeHtml(o.patron || '本地仕绅')}${o.category ? ` · ${escapeHtml(o.category)}` : ''}${o.origin ? ` · ${escapeHtml(o.origin)}` : ''}${o.source ? ` · ${escapeHtml(o.source)}` : ''}</div>
                          </div>
                          <div class="badge-row">
                            <span class="hmi-badge ${diffCls}">险度 ${escapeHtml(o.difficulty || '低')}</span>
                            <span class="hmi-badge gold num">+${o.reward}金</span>
                          </div>
                        </div>
                        <div class="card-muted-text fangsong" style="margin-bottom:8px">${escapeHtml(o.terms || '')}${o.deadline ? `（期限 ${escapeHtml(o.deadline)}）` : ''}</div>
                        <button type="button" class="strat-btn is-primary" data-act="contract_board" data-mode="accept" data-offer-id="${escapeHtml(o.id)}" ${canAct && !o.accepted ? '' : 'disabled'}>${o.accepted ? '已承接' : escapeHtml(board.acceptLabel || '承接委托')}</button>
                      </div>`;
                  })
                  .join('')
              : '<div class="empty-state">暂无可接委托，可点击上方刷新委托。</div>'
          }
        </div>
        <div class="contract-board-note">雇佣兵与短期赏金差事仅向无地冒险者开放。正文推进中谈妥的新委托亦可由填表 AI 自动登记入委托表。</div>
      `;
    }
    return `
      <div class="panel-section-title" data-contract-board="adventurer">
        <span>雇佣兵与短期赏金差事</span>
        <span class="section-meta">仅无地冒险者开放 · ${(this.catalog.jobs || []).length} 项</span>
      </div>
      <div class="stack-list">
        ${(this.catalog.jobs || [])
          .map((j) => {
            const diffCls = j.difficulty === '高' ? 'dang' : j.difficulty === '中' ? 'norm' : 'good';
            return `
              <div class="data-card port-left">
                <div class="card-head">
                  <div>
                    <div class="card-title">${escapeHtml(j.name)}</div>
                    <div class="card-sub">${escapeHtml(j.patron)} · ${escapeHtml(j.terrain)}</div>
                  </div>
                  <div class="badge-row">
                    <span class="hmi-badge ${diffCls}">险度 ${escapeHtml(j.difficulty)}</span>
                    <span class="hmi-badge gold num">+${j.reward}金</span>
                  </div>
                </div>
                <div class="card-muted-text fangsong" style="margin-bottom:8px">${escapeHtml(j.terms)}</div>
                <button type="button" class="strat-btn is-primary" data-act="accept" data-job-id="${escapeHtml(j.id)}" ${canAct ? '' : 'disabled'}>揭榜承接</button>
              </div>`;
          })
          .join('')}
      </div>
      <div class="contract-board-note">除赏金差事外，行旅中结缘承接的新委托亦可由填表 AI 自动登记入委托表。</div>
    `;
  }

  _renderDecisionsPanel({ mode, save, options, canAct }) {
    const decisions = options?.decisions || [];
    const oathCandidates = options?.oathCandidates || [];
    const rhodes = options?.rhodes || {};
    const origin = decisions.find((d) => d.id === 'ark_origin') || null;
    const navyMaster = decisions.find((d) => d.id === 'hm_activate_holysite_decision') || null;
    const ruinDecisions = decisions.filter((d) => String(d.id || '').startsWith('restore_ruin:'));
    const holyAll = decisions.filter((d) => d.siteCode && !String(d.id || '').startsWith('restore_ruin:'));
    const readyCount =
      decisions.filter((d) => d.canExecute).length + oathCandidates.filter((c) => c.canOath).length;
    const doneCount =
      decisions.filter((d) => d.done).length + oathCandidates.filter((c) => c.oathed).length;

    const filter = this.decisionHolyFilter || 'owned';
    const ownedOrDoneHoly = holyAll.filter((d) => d.owned || d.done);
    const filteredHoly =
      filter === 'owned'
        ? (ownedOrDoneHoly.length ? ownedOrDoneHoly : holyAll.slice(0, 6))
        : filter === 'all'
          ? holyAll
          : holyAll.filter((d) => d.subGroup === filter);

    const sortedOaths = [...oathCandidates].sort((a, b) => {
      const rank = (x) => (x.canOath ? 0 : x.oathed ? 1 : 2);
      return rank(a) - rank(b) || b.favor - a.favor;
    });

    const renderDecisionCard = (d) => {
      if (!d) return '';
      const subTag =
        d.subGroup === 'clover'
          ? '四叶草剧场'
          : d.subGroup === 'navy'
            ? '海军要港'
            : d.subGroup === 'navy_master'
              ? '海军总纲'
              : d.siteCode
                ? '潜在圣地'
                : '特殊起源';
      return `
        <article class="dec-card ${d.done ? 'is-done' : d.canExecute ? 'is-ready' : ''}" data-decision-card="${escapeHtml(d.id)}">
          <div class="dec-card-head">
            <div class="dec-title-wrap">
              <strong>${escapeHtml(d.title)}</strong>
              <span class="hmi-badge ${d.done ? 'good' : d.canExecute ? 'seal' : 'norm'}">${escapeHtml(d.done ? '已颁行' : subTag)}</span>
              ${d.siteName ? `<span class="hmi-badge info">${escapeHtml(d.siteName)}</span>` : ''}
            </div>
            <span class="hmi-badge gold num">${d.cost > 0 ? `${d.cost} 金` : '免费'}</span>
          </div>
          <div class="dec-summary">${escapeHtml(d.summary || '')}</div>
          ${d.desc ? `<p class="dec-desc fangsong">${escapeHtml(d.desc)}</p>` : ''}
          <div class="dec-foot">
            <span class="dec-status">${
              d.done
                ? `已于 ${escapeHtml(d.doneDate ? formatGameDate(d.doneDate) : '先前')} 颁行`
                : d.canExecute
                  ? '条件已满足，可立即颁行'
                  : escapeHtml(d.reason || '尚未满足条件')
            }</span>
            <div class="dec-actions">
              ${d.siteCode ? `<button type="button" class="action-pill-btn" data-focus-site="${escapeHtml(d.siteCode)}">定位</button>` : ''}
              ${
                d.done
                  ? `${d.replayEvents?.length ? `<button type="button" class="action-pill-btn" data-replay-decision="${escapeHtml(d.id)}">重温事件</button>` : ''}
                     ${d.id === 'ark_origin' ? `<button type="button" class="strat-btn is-gold" data-jump-tab="manor">前往罗德岛栏位</button>` : ''}`
                  : `<button type="button" class="strat-btn ${d.canExecute ? 'is-seal' : ''}" data-act="decision" data-decision-id="${escapeHtml(d.id)}" ${canAct && d.canExecute ? '' : 'disabled'}>${escapeHtml(d.confirmLabel || '颁行决议')}</button>`
              }
            </div>
          </div>
        </article>`;
    };

    return `
      <section class="decisions-panel" aria-label="国家与特殊决议" data-decisions-panel data-ledger-anchor="q-decisions">
        <header class="dec-panel-head">
          <div class="dec-panel-titles">
            <h3 class="ico-heading">${ICONS.scroll}<span>国家与特殊决议</span></h3>
            <span class="dec-panel-sub">开启特殊起源、重建强大海军与潜在圣地、缔结教堂誓约</span>
          </div>
          <div class="badge-row">
            <span class="hmi-badge ${readyCount > 0 ? 'seal' : 'norm'} num">可执行 ${readyCount} 项</span>
            <span class="hmi-badge good num">已完成 ${doneCount} 项</span>
          </div>
        </header>

        <div class="dec-group">
          <div class="dec-group-title">
            <span>一、特殊起源</span>
            ${rhodes.active ? `<span class="dec-group-note">罗德岛已接入庄园 · 方舟寻访${rhodes.arknightsUnlocked ? '已解锁' : '待点出「准时下班」'}</span>` : ''}
          </div>
          ${renderDecisionCard(origin)}
          ${ruinDecisions.map((d) => renderDecisionCard(d)).join('')}
        </div>

        <div class="dec-group">
          <div class="dec-group-title">
            <span>二、强大海军与潜在圣地</span>
            <div class="dec-filter-bar" role="group" aria-label="筛选圣地决议">
              <button type="button" class="action-pill-btn ${filter === 'owned' ? 'is-active' : ''}" data-decision-filter="owned">已控 / 优先 (${ownedOrDoneHoly.length})</button>
              <button type="button" class="action-pill-btn ${filter === 'all' ? 'is-active' : ''}" data-decision-filter="all">全部圣地 (${holyAll.length})</button>
              <button type="button" class="action-pill-btn ${filter === 'navy' ? 'is-active' : ''}" data-decision-filter="navy">海军要港</button>
              <button type="button" class="action-pill-btn ${filter === 'holy' ? 'is-active' : ''}" data-decision-filter="holy">地域圣地</button>
              <button type="button" class="action-pill-btn ${filter === 'clover' ? 'is-active' : ''}" data-decision-filter="clover">四叶草剧场</button>
            </div>
          </div>
          ${renderDecisionCard(navyMaster)}
          ${
            filter === 'owned' && !ownedOrDoneHoly.length
              ? `<div class="dec-hint">当前尚未实控潜在圣地据点，以下先展示 6 处代表圣地；点击「全部圣地」可查阅完整 22 处名录并定位地图。</div>`
              : ''
          }
          <div class="dec-holy-grid">
            ${filteredHoly.map((d) => renderDecisionCard(d)).join('')}
          </div>
        </div>

        <div class="dec-group">
          <div class="dec-group-title">
            <span>三、教堂誓约仪式</span>
            <span class="dec-group-note">与已结识舰娘好感度达到 100 即可缔结誓约</span>
          </div>
          ${
            sortedOaths.length
              ? `<div class="dec-oath-list">
                  ${sortedOaths
                    .map((c) => {
                      const uri = resolveCharacterPortraitUri(c.name, this.catalog, this.art, { id: c.wsgId, mode: 'avatar', w: 96 });
                      const pct = Math.max(0, Math.min(100, Number(c.favor) || 0));
                      return `
                        <div class="dec-oath-row ${c.oathed ? 'is-done' : c.canOath ? 'is-ready' : ''}" data-oath-row="${escapeHtml(c.name)}">
                          ${renderPortraitImage(c.name, uri, { className: 'dec-oath-avatar', fallbackClass: 'dec-oath-avatar is-fallback', id: c.wsgId, mode: 'avatar', w: 96 })}
                          <div class="dec-oath-info">
                            <div class="dec-oath-name">
                              <strong>${escapeHtml(c.name)}</strong>
                              <span class="hmi-badge ${c.oathed ? 'seal' : c.canOath ? 'good' : 'gold'} num">${c.oathed ? '婚舰 · 已誓约' : `好感 ${c.favor} / 100`}</span>
                            </div>
                            <div class="dec-oath-bar"><span style="width:${pct}%"></span></div>
                            <div class="dec-oath-sub">${escapeHtml(c.oathed ? `已于 ${c.oathDate ? formatGameDate(c.oathDate) : '先前'} 举行教堂誓约仪式` : c.canOath ? '已达誓约条件，可前往教堂举行誓约仪式' : c.reason)}</div>
                          </div>
                          <div class="dec-oath-actions">
                            ${
                              c.oathed
                                ? `<button type="button" class="action-pill-btn" data-replay-oath="${escapeHtml(c.name)}">重温誓约</button>`
                                : `<button type="button" class="strat-btn ${c.canOath ? 'is-seal' : ''}" data-act="oath" data-name="${escapeHtml(c.name)}" ${canAct && c.canOath ? '' : 'disabled'}>${ICONS.oath}<span>缔结誓约</span></button>`
                            }
                          </div>
                        </div>`;
                    })
                    .join('')}
                </div>`
              : '<div class="empty-state">尚未结识可缔结誓约的舰娘；抽卡或结识舰娘且好感度达到 100 后可在此举行誓约仪式。</div>'
          }
        </div>
      </section>
    `;
  }

  _renderNeoforcePanel({ mode, save, options, canAct }) {
    const nf = options?.neoforce || null;
    if (!nf) return '';
    if (this.nfSaveId !== (save?.id || 'offline')) {
      this.nfSaveId = save?.id || 'offline';
      this.nfArtifactRowId = '';
    }
    const isLive = mode === 'live' && canAct;
    const policyCls = nf.policy?.id === 'marcus_unrest' ? 'dang' : nf.policy?.id === 'counter_deepsea' ? 'seal' : 'port';
    const items = nf.tradableItems || [];
    if (items.length && !items.some((it) => String(it.rowId) === String(this.nfArtifactRowId))) {
      this.nfArtifactRowId = String(items[0].rowId);
    }
    const readyGifts = (nf.gifts || []).filter((g) => g.canExecute).length;
    const readyBoons = (nf.boons || []).filter((b) => b.canExecute).length;

    const buffsHtml = nf.activeBuffs?.length
      ? `<div class="nf-buff-strip">
          ${nf.activeBuffs
            .map(
              (b) => `
              <div class="nf-buff-row">
                <strong class="ico-heading">${ICONS.spark}<span>${escapeHtml(b.label)}</span></strong>
                <span class="card-sub">${escapeHtml(b.detail)} · 有效至 ${escapeHtml(b.until)}</span>
              </div>`
            )
            .join('')}
        </div>`
      : '';

    const rw = nf.railways || null;
    const railCardHtml = rw
      ? rw.unlocked
        ? `<div class="nf-rail-card is-active" data-nf-railways>
            <div class="nf-row-head">
              <span class="nf-row-title">${ICONS.nfRail}<span>萌铁轻载铁路网 · 沿陆路商道延伸</span></span>
              <div class="badge-row">
                <span class="hmi-badge port num">通车 ${rw.edges.length} 段 · ${rw.stationCount} 站</span>
                <span class="hmi-badge gold num">月红利 +${rw.monthlyDividend} 金</span>
              </div>
            </div>
            <div class="nf-rail-lines">
              ${rw.edges.map((e) => `<span class="nf-rail-line-tag">${escapeHtml(e.aName)}—${escapeHtml(e.bName)}</span>`).join('')}
            </div>
            ${
              rw.nextEdge
                ? `<div class="nf-rail-next">
                    <div class="meter-head">
                      <span>下一延伸段：<strong>${escapeHtml(rw.nextEdge.aName)}—${escapeHtml(rw.nextEdge.bName)}</strong>（每月初自动 +${rw.monthlyProgressGain}%）</span>
                      <b class="num">${rw.progress}/100</b>
                    </div>
                    <div class="progress-bar"><div class="progress-fill port" style="width:${Math.min(100, rw.progress)}%"></div></div>
                    <div class="nf-row-foot">
                      <span class="nf-row-note">${escapeHtml(rw.canExpand ? '可自筹经费加速铺通本段，通车后地图列车即刻发车' : rw.expandReason)}</span>
                      <button type="button" class="strat-btn ${rw.canExpand && isLive ? 'is-gold' : ''}" data-act="neoforce" data-nf-mode="rail_expand" data-nf-id="rail_expand" ${isLive && rw.canExpand ? '' : 'disabled'}>${ICONS.nfRail}<span>投资铺轨（${rw.expandCost}金）</span></button>
                    </div>
                  </div>`
                : `<div class="nf-row-note">旧大陆主要陆路商道均已贯通萌铁轻载铁路。</div>`
            }
          </div>`
        : `<div class="nf-rail-card" data-nf-railways>
            <div class="nf-row-head">
              <span class="nf-row-title">${ICONS.nfRail}<span>萌铁轻载铁路网 · 尚未铺轨</span></span>
              <span class="hmi-badge norm">枢纽：${escapeHtml(rw.hubName)}</span>
            </div>
            <div class="nf-row-note">在下方「请求援助」申领「萌铁奠基与运行权」后，将自${escapeHtml(rw.hubName)}沿陆路商道首批铺通 2 段并逐月向外延伸。</div>
          </div>`
      : '';

    const giftsHtml = `<div class="nf-list">
      ${(nf.gifts || [])
        .map((g) => {
          const ico = ICONS[g.iconKey] || ICONS.nfSignal;
          const artifactSelect =
            g.id === 'gift_artifact' && items.length
              ? `<select class="field-input" id="nf-artifact-select" style="width:auto;min-height:26px;padding:2px 8px;font-size:12px">
                  ${items.map((it) => `<option value="${escapeHtml(it.rowId)}" ${String(this.nfArtifactRowId) === String(it.rowId) ? 'selected' : ''}>${escapeHtml(it.name)} ×${it.qty}</option>`).join('')}
                </select>`
              : '';
          return `
            <div class="nf-row ${g.canExecute ? 'is-ready' : ''}" data-nf-gift="${escapeHtml(g.id)}">
              <div class="nf-row-head">
                <span class="nf-row-title">${ico}<span>${escapeHtml(g.label)}</span></span>
                <div class="badge-row">
                  <span class="hmi-badge gold num">+${g.effectiveGain} 结晶</span>
                  ${g.goldCost > 0 ? `<span class="hmi-badge norm num">-${g.goldCost} 金</span>` : ''}
                  ${g.cooldownDaysLeft > 0 ? `<span class="hmi-badge warn num">冷却 ${g.cooldownDaysLeft} 日</span>` : `<span class="hmi-badge info num">CD ${g.cooldownDays} 日</span>`}
                </div>
              </div>
              <div class="nf-row-desc fangsong">${escapeHtml(g.desc)}</div>
              <div class="nf-row-foot">
                <div class="badge-row">
                  ${artifactSelect}
                  <span class="nf-row-note">${escapeHtml(g.canExecute ? '条件满足，可向卑尔根要塞提交往来' : g.reason)}</span>
                </div>
                <button type="button" class="strat-btn ${g.canExecute && isLive ? 'is-gold' : ''}" data-act="neoforce" data-nf-mode="gift" data-nf-id="${escapeHtml(g.id)}" ${isLive && g.canExecute ? '' : 'disabled'}>${ico}<span>办理往来</span></button>
              </div>
            </div>`;
        })
        .join('')}
    </div>`;

    const boonsHtml = `<div class="nf-list">
      ${(nf.boons || [])
        .map((b) => {
          const ico = ICONS[b.iconKey] || ICONS.nfCrystal;
          return `
            <div class="nf-row ${b.unlocked || b.activeUntil ? 'is-active' : b.canExecute ? 'is-ready' : ''}" data-nf-boon="${escapeHtml(b.id)}">
              <div class="nf-row-head">
                <span class="nf-row-title">${ico}<span>${escapeHtml(b.label)}</span></span>
                <div class="badge-row">
                  <span class="hmi-badge ${b.routine ? 'good' : 'port'}">${b.routine ? '日常事务' : '要塞特批'}</span>
                  ${
                    b.unlocked
                      ? '<span class="hmi-badge good">已永久解锁</span>'
                      : b.activeUntil
                        ? `<span class="hmi-badge port num">生效至 ${escapeHtml(b.activeUntil)}</span>`
                        : `<span class="hmi-badge gold num">${b.crystalCost} 结晶</span>`
                  }
                  ${b.cooldownDaysLeft > 0 ? `<span class="hmi-badge warn num">冷却 ${b.cooldownDaysLeft} 日</span>` : ''}
                </div>
              </div>
              <div class="nf-row-effect">${escapeHtml(b.effectText)}</div>
              <div class="nf-row-desc fangsong">${escapeHtml(b.desc)}</div>
              <div class="nf-row-foot">
                <div class="badge-row">
                  <span class="nf-row-note">${escapeHtml(b.canExecute ? '结晶与局势均满足，可发起援助申请' : b.reason)}</span>
                </div>
                <button type="button" class="strat-btn ${b.canExecute && isLive ? 'is-primary' : ''}" data-act="neoforce" data-nf-mode="boon" data-nf-id="${escapeHtml(b.id)}" ${isLive && b.canExecute ? '' : 'disabled'}>${ico}<span>${b.unlocked ? '已解锁' : '申领援助'}</span></button>
              </div>
            </div>`;
        })
        .join('')}
    </div>`;

    return `
      <section class="neoforce-panel" data-neoforce-panel data-ledger-anchor="q-neoforce" aria-label="NEOFORCE 联络处">
        <header class="nf-head">
          <div>
            <h3>${ICONS.nfSignal}<span>NEOFORCE 联络处 · 卑尔根要塞</span></h3>
            <div class="card-sub">遵循有限干涉原则，通过阿尔法结晶与要塞进行往来及技术援助申请</div>
          </div>
          <div class="badge-row">
            <span class="hmi-badge gold num ico-inline">${ICONS.nfCrystal}<span>阿尔法结晶 ${nf.crystals}</span></span>
            <span class="hmi-badge info">姿态：${escapeHtml(nf.stance?.label || '被动观测')}</span>
            <span class="hmi-badge ${policyCls}">局势：${escapeHtml(nf.policy?.label || '风平浪静')}</span>
          </div>
        </header>
        <div class="nf-status-bar">
          <div class="nf-status-row"><strong>观测姿态</strong><span>${escapeHtml(nf.stance?.desc || '')}</span></div>
          <div class="nf-status-row"><strong>星海局势</strong><span>${escapeHtml(nf.policy?.desc || '')}</span></div>
        </div>
        ${buffsHtml}
        ${railCardHtml}
        <div class="nf-tabs" role="tablist" aria-label="NEOFORCE 互动分类">
          <button type="button" class="action-pill-btn ${this.nfTab === 'gifts' ? 'is-active' : ''}" data-nf-tab="gifts">${ICONS.coin}<span>业务往来（可办 ${readyGifts}/${(nf.gifts || []).length}）</span></button>
          <button type="button" class="action-pill-btn ${this.nfTab === 'boons' ? 'is-active' : ''}" data-nf-tab="boons">${ICONS.nfCrystal}<span>请求援助（可申 ${readyBoons}/${(nf.boons || []).length}）</span></button>
        </div>
        ${this.nfTab === 'boons' ? boonsHtml : giftsHtml}
        ${
          nf.history?.length
            ? `<details><summary class="card-sub" style="cursor:pointer">要塞联络记录（${nf.history.length}）</summary>
                <div class="siege-log-box" style="margin-top:6px">${nf.history.slice(0, 6).map((h) => `<div>${escapeHtml(h.date)}：${escapeHtml(h.summary)}</div>`).join('')}</div>
              </details>`
            : ''
        }
      </section>
    `;
  }

  // 外位、目录切换只影响右栏和选中态，保留像素画布与主场景节点。
  _selectManorNode(key) {
    this.courtPreview = null;
    this.manorSelected = key;
    if (!this.manorDrawerOpen) {
      this.manorDrawerOpen = true;
      this.render(this._lastState);
      return;
    }
    for (const node of this.contentEl.querySelectorAll('.manor-stage-canvas [data-manor-node]')) {
      node.classList.toggle('is-selected', node.dataset.manorNode === key);
    }
    // 同一份驻地快照下，空位之间只需同步标题和工单目标。
    const number = this.contentEl.querySelector('[data-empty-slot]');
    const slot = Number(key.replace('slot:', ''));
    if (number && slot <= this.manorContext.cap && !this.manorContext.bySlot.has(slot)) {
      number.textContent = slot;
      const order = this.contentEl.querySelector('[data-manor-submit="build"]');
      if (order) order.dataset.targetSlot = slot;
      return;
    }
    this._refreshManorDrawer();
  }

  _refreshManorDrawer() {
    const drawer = this.contentEl.querySelector('.manor-drawer');
    const scroll = drawer.querySelector('.manor-catalog-grid')?.scrollTop;
    drawer.outerHTML = this._renderManorDrawer(this.manorContext).trim();
    const list = this.contentEl.querySelector('.manor-catalog-grid');
    if (list && scroll) list.scrollTop = scroll;
    this._bindCourtTips();
  }

  _bindCourtTips() {
    for (const chip of this.contentEl.querySelectorAll('.manor-court-chip')) {
      const tip = chip.nextElementSibling;
      const show = () => {
        tip.showPopover();
        const box = chip.getBoundingClientRect();
        const left = Math.min(innerWidth - tip.offsetWidth - 8, box.left + (box.width - tip.offsetWidth) / 2);
        tip.style.left = `${Math.max(8, left)}px`;
        tip.style.top = `${box.top > tip.offsetHeight + 12 ? box.top - tip.offsetHeight - 8 : box.bottom + 8}px`;
      };
      chip.onmouseenter = show;
      chip.onkeydown = e => { if (e.key === 'Escape') tip.hidePopover(); };
      chip.onfocus = () => { if (chip.matches(':focus-visible')) show(); };
      chip.onmouseleave = chip.onblur = () => tip.hidePopover();
    }
  }

  _bindContentEvents() {
    this._bindCourtTips();
    const handleClick = (e) => {
      const closeSub = e.target.closest('[data-subdrawer-close]');
      if (closeSub) {
        this.clearSubdrawer();
        return;
      }
      if (e.target.closest('[data-battle-replay]')) {
        this.battleStage?.replayLast();
        return;
      }
      if (e.target.closest('[data-campaign-orders]')) return this.onCampaignOrders();
      if (e.target.closest('[data-battle-dismiss]')) {
        this.onDismissBattle?.();
        return;
      }
      const armyTile = e.target.closest('[data-army-select]');
      if (armyTile) {
        const kind = armyTile.dataset.armySelect;
        if (kind === 'active') {
          const rowId = Number(armyTile.dataset.rowId);
          if (this.selectedArmyItem?.kind === 'active' && Number(this.selectedArmyItem.rowId) === rowId) {
            this.selectedArmyItem = null;
          } else {
            this.selectedArmyItem = { kind: 'active', rowId };
          }
        } else if (kind === 'catalog') {
          const name = armyTile.dataset.unitName || "";
          if (this.selectedArmyItem?.kind === 'catalog' && this.selectedArmyItem.name === name) {
            this.selectedArmyItem = null;
          } else {
            this.selectedArmyItem = { kind: 'catalog', name };
          }
        }
        this.render(this._lastState);
        if (this.dockEl.inert) this.subdrawerEl.querySelector('[data-subdrawer-close]').focus({ preventScroll: true });
        return;
      }
      const inspect = e.target.closest('[data-inspect-person]');
      if (inspect) return this.onInspectPerson(inspect.dataset.inspectPerson);
      const fillBtn = e.target.closest('[data-fill-prompt]');
      if (fillBtn) {
        this.onFillPrompt?.(fillBtn.dataset.fillPrompt);
        return;
      }
      const focusBtn = e.target.closest('[data-focus-site]');
      if (focusBtn) {
        e.preventDefault();
        e.stopPropagation();
        this.onFocusSite?.(focusBtn.dataset.focusSite);
        return;
      }
      const domainSubtabBtn = e.target.closest('[data-domain-subtab]');
      if (domainSubtabBtn) {
        this.domainSubtab = domainSubtabBtn.dataset.domainSubtab || 'overview';
        if (domainSubtabBtn.dataset.openBldgDomain) {
          const targetRowId = Number(domainSubtabBtn.dataset.openBldgDomain);
          if (Number.isFinite(targetRowId)) this.domainBldgOpen.set(targetRowId, true);
        }
        this.render(this._lastState);
        this.contentEl.scrollTop = 0;
        return;
      }
      const drawBtn = e.target.closest('[data-open-draw]');
      if (drawBtn && !drawBtn.disabled) {
        this.onOpenDrawModal?.(drawBtn.dataset.openDraw);
        return;
      }
      const battleBtn = e.target.closest('[data-open-battle]');
      if (battleBtn && !battleBtn.disabled) {
        this.onOpenBattleModal?.(battleBtn.dataset.openBattle);
        return;
      }
      const toggleRecruit = e.target.closest('[data-toggle-recruit]');
      if (toggleRecruit) {
        this.recruitOpen = !this.recruitOpen;
        this.render(this._lastState);
        return;
      }
      const recFilter = e.target.closest('[data-recruit-filter]');
      if (recFilter) {
        this.recruitFilter = recFilter.dataset.recruitFilter;
        this.render(this._lastState);
        return;
      }
      const toggleRecAvail = e.target.closest('[data-toggle-recruit-avail]');
      if (toggleRecAvail) {
        this.recruitOnlyAvailable = !this.recruitOnlyAvailable;
        this.render(this._lastState);
        return;
      }
      const anchorJump = e.target.closest('[data-ledger-jump]');
      if (anchorJump) {
        const id = anchorJump.dataset.ledgerJump;
        const target = this.contentEl.querySelector(`[data-ledger-anchor="${id}"]`);
        if (target) {
          if (target.tagName === 'DETAILS') target.open = true;
          const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
          target.scrollIntoView({ behavior, block: 'start' });
        }
        return;
      }
      const actTabBtn = e.target.closest('[data-activity-tab]');
      if (actTabBtn) {
        this.activityTab = actTabBtn.dataset.activityTab;
        this.render(this._lastState);
        return;
      }
      const feastTierBtn = e.target.closest('[data-feast-tier]');
      if (feastTierBtn) {
        this.feastTier = feastTierBtn.dataset.feastTier;
        this.render(this._lastState);
        return;
      }
      const academyBtn = e.target.closest('[data-study-academy]');
      if (academyBtn) {
        this.studyAcademy = academyBtn.dataset.studyAcademy;
        const ac = (this._lastState?.options?.activity?.academies || []).find((x) => x.id === this.studyAcademy);
        if (ac?.recommended?.[0]) this.studyFocusStat = ac.recommended[0];
        this.render(this._lastState);
        return;
      }
      const guestChk = e.target.closest('[data-feast-guest]');
      if (guestChk) {
        if (!this.feastSelectedGuests) this.feastSelectedGuests = new Set();
        const name = guestChk.dataset.feastGuest;
        if (guestChk.checked) this.feastSelectedGuests.add(name);
        else this.feastSelectedGuests.delete(name);
        return;
      }
      const manorDrawer = e.target.closest('[data-manor-drawer]');
      if (manorDrawer) {
        this.manorDrawerOpen = manorDrawer.dataset.manorDrawer === 'open';
        this.render(this._lastState);
        return;
      }
      const manorNode = e.target.closest('[data-manor-node]');
      if (manorNode) {
        this._selectManorNode(manorNode.dataset.manorNode);
        return;
      }
      const preview = e.target.closest('[data-court-preview]');
      if (preview) {
        this.courtPreview = Number(preview.dataset.courtPreview);
        const chips = this.contentEl.querySelectorAll('.manor-court-chip');
        chips.forEach((chip, i) => {
          chip.setAttribute('aria-pressed', String(i === this.courtPreview));
          chip.nextElementSibling.hidePopover();
        });
        const panels = this.contentEl.querySelectorAll('[data-court-detail]');
        panels.forEach((panel, i) => { panel.hidden = i !== this.courtPreview; });
        if (!preview.matches('.manor-court-chip')) chips[this.courtPreview].focus({ preventScroll: true });
        panels[this.courtPreview].scrollIntoView({ block: 'nearest' });
        return;
      }
      const manorCat = e.target.closest('[data-manor-cat]');
      if (manorCat) {
        this.manorCatalogId = manorCat.dataset.manorCat;
        this._refreshManorDrawer();
        return;
      }
      const manorSubmit = e.target.closest('[data-manor-submit]');
      if (manorSubmit && !manorSubmit.disabled) {
        const op = manorSubmit.dataset.manorSubmit;
        if (op === 'court-accept') {
          this.onAction('court', { confirmed: true, accept: true });
          return;
        }
        if (op === 'accept') {
          this.onAction?.('facility', {
            slotNo: Number(manorSubmit.dataset.slot),
            confirmed: true,
            accept: true,
          });
          return;
        }
        const heroInfo = this._lastState?.save ? getProtagonistInfo(this._lastState.save, this.catalog) : null;
        const foreman = heroInfo?.name ? `${heroInfo.name}部工匠` : '营地工匠';
        const materials = '常规木石工料';
        const days = Math.max(1, Number(manorSubmit.dataset.days) || 7);
        const branch = (this.contentEl.querySelector('#manor-branch')?.value || '').trim();
        if (op === 'court') {
          this.onAction('court', { confirmed: true, days, foreman, materials });
        } else if (op === 'build') {
          const targetSlot = Number(manorSubmit.dataset.targetSlot);
          if (targetSlot > 0) this.manorSelected = `slot:${targetSlot}`;
          this.onAction?.('facility', {
            facilityId: manorSubmit.dataset.facilityId,
            targetSlot,
            confirmed: true,
            days,
            foreman,
            materials,
          });
        } else if (op === 'upgrade') {
          this.onAction?.('facility', {
            slotNo: Number(manorSubmit.dataset.slot),
            confirmed: true,
            days,
            foreman,
            materials,
            ...(branch ? { branch } : {}),
          });
        }
        return;
      }
      const jumpTab = e.target.closest('[data-jump-tab]');
      if (jumpTab) {
        const target = jumpTab.dataset.jumpTab;
        if (target && TABS.some((t) => t.id === target)) {
          this.setTab(target);
          this.render(this._lastState);
          this.onTabChange?.(this.activeTab);
        }
        return;
      }
      const decFilter = e.target.closest('[data-decision-filter]');
      if (decFilter) {
        this.decisionHolyFilter = decFilter.dataset.decisionFilter;
        this.render(this._lastState);
        return;
      }
      const nfTabBtn = e.target.closest('[data-nf-tab]');
      if (nfTabBtn) {
        this.nfTab = nfTabBtn.dataset.nfTab;
        this.render(this._lastState);
        return;
      }
      const replayDec = e.target.closest('[data-replay-decision]');
      if (replayDec) {
        const d = (this._lastState?.options?.decisions || []).find((x) => x.id === replayDec.dataset.replayDecision);
        if (d?.replayEvents?.length) {
          import('./story-events.mjs?v=bf7a177f').then(({ showStoryEventQueue }) => {
            showStoryEventQueue(d.replayEvents, { art: this.art, openModal: this.openModal, closeModal: this.closeModal });
          }, this.onLoadError);
        }
        return;
      }
      const replayOath = e.target.closest('[data-replay-oath]');
      if (replayOath) {
        const c = (this._lastState?.options?.oathCandidates || []).find((x) => x.name === replayOath.dataset.replayOath);
        if (c?.event) {
          import('./story-events.mjs?v=bf7a177f').then(({ showStoryEventQueue }) => {
            showStoryEventQueue([c.event], { art: this.art, openModal: this.openModal, closeModal: this.closeModal });
          }, this.onLoadError);
        }
        return;
      }
      const grantBtn = e.target.closest('[data-open-grant]');
      if (grantBtn && !grantBtn.disabled) {
        this._openGrantModal({
          kind: grantBtn.dataset.openGrant,
          rowId: grantBtn.dataset.rowId ? Number(grantBtn.dataset.rowId) : null,
          code: grantBtn.dataset.code || '',
        });
        return;
      }
      const actBtn = e.target.closest('[data-act]');
      if (!actBtn || actBtn.disabled) return;
      const type = actBtn.dataset.act;
      if (type === 'reform') this.onAction?.('reform', {rowId:Number(actBtn.dataset.rowId), system:actBtn.dataset.system});
      else if (type === 'revoke') this.onAction?.('revoke', { code: actBtn.dataset.code });
      else if (type === 'vassal_levy') this.onAction?.('vassal_levy', { code: actBtn.dataset.code, mode: actBtn.dataset.mode });
      else if (type === 'relocate') this.onAction?.('relocate', {});
      else if (type === 'govern') {
        this.onAction?.('govern', { rowId: Number(actBtn.dataset.rowId), mode: actBtn.dataset.mode });
      } else if (type === 'upgrade') {
        this.onAction?.('upgrade', { rowId: Number(actBtn.dataset.rowId) });
      } else if (type === 'city_building') {
        this.onAction?.('city_building', {
          rowId: Number(actBtn.dataset.rowId),
          siteCode: actBtn.dataset.siteCode,
          kind: actBtn.dataset.bldgKind,
          buildingId: actBtn.dataset.bldgId,
        });
      } else if (type === 'deploy') {
        this.onAction?.('deploy', { rowId: Number(actBtn.dataset.rowId) });
      } else if (type === 'recruit') {
        this.onAction?.('recruit', { name: actBtn.dataset.name });
      } else if (type === 'accept') {
        this.onAction?.('accept', { jobId: actBtn.dataset.jobId });
      } else if (type === 'equip') {
        this.onAction?.('equip', {
          mode: actBtn.dataset.mode || 'equip',
          ...(actBtn.dataset.rowId ? { rowId: Number(actBtn.dataset.rowId) } : {}),
          ...(actBtn.dataset.slotId ? { slotId: actBtn.dataset.slotId } : {}),
        });
      } else if (type === 'contract_board') {
        this.onAction?.('contract_board', {
          mode: actBtn.dataset.mode || 'refresh',
          ...(actBtn.dataset.offerId ? { offerId: actBtn.dataset.offerId } : {}),
        });
      } else if (type === 'collect') {
        this.onAction?.('collect', { rowId: Number(actBtn.dataset.rowId) });
      } else if (type === 'contract_battle') {
        this.onAction?.('battle', { contract: actBtn.dataset.contract });
      } else if (type === 'decision') {
        this.onAction?.('decision', { id: actBtn.dataset.decisionId });
      } else if (type === 'rhodes') {
        this.onAction?.('rhodes', { roomId: actBtn.dataset.roomId });
      } else if (type === 'oath') {
        this.onAction?.('oath', { name: actBtn.dataset.name });
      } else if (type === 'law') {
        this.onAction?.('law', { group: actBtn.dataset.lawGroup, option: actBtn.dataset.lawOption });
      } else if (type === 'defense') {
        this.onAction?.('defense', { siegeId: actBtn.dataset.siegeId, mode: actBtn.dataset.mode });
      } else if (type === 'deepsea') {
        this.onAction?.('deepsea', {
          mode: actBtn.dataset.mode,
          ...(actBtn.dataset.target ? { target: actBtn.dataset.target } : {}),
          ...(actBtn.dataset.raidId ? { raidId: actBtn.dataset.raidId } : {}),
        });
      } else if (type === 'activity') {
        const mode = actBtn.dataset.mode;
        if (mode === 'start_feast') {
          const guests = [...(this.feastSelectedGuests || [])];
          this.onAction?.('activity', { mode, tierId: this.feastTier, guests });
        } else if (mode === 'start_study') {
          const focusStat = this.contentEl.querySelector('#study-focus-select')?.value || this.studyFocusStat;
          const companion = this.contentEl.querySelector('#study-companion-select')?.value || '';
          this.onAction?.('activity', { mode, academyId: this.studyAcademy, focusStat, companion });
        } else if (mode === 'interact') {
          this.onAction?.('activity', {
            mode,
            action: actBtn.dataset.subaction,
            ...(actBtn.dataset.guestName ? { guestName: actBtn.dataset.guestName } : {}),
          });
        } else {
          this.onAction?.('activity', { mode });
        }
      } else if (type === 'neoforce') {
        const nfMode = actBtn.dataset.nfMode;
        const nfId = actBtn.dataset.nfId;
        const payload = { mode: nfMode, id: nfId };
        if (nfId === 'gift_artifact') {
          const rowVal = this.contentEl.querySelector('#nf-artifact-select')?.value || this.nfArtifactRowId;
          if (rowVal) payload.itemRowId = Number(rowVal);
        }
        this.onAction?.('neoforce', payload);
      } else if (type === 'round') {
        this.onAction?.('round', { stance: actBtn.dataset.stance });
      }
    };
    this.contentEl.onclick = handleClick;
    this.contentEl.onchange = (e) => {
      if (e.target?.id === 'study-focus-select') this.studyFocusStat = e.target.value;
      if (e.target?.id === 'study-companion-select') this.studyCompanion = e.target.value;
      if (e.target?.id === 'nf-artifact-select') this.nfArtifactRowId = e.target.value;
    };
    this.contentEl.querySelectorAll('details[data-bldg-domain]').forEach((det) => {
      det.addEventListener('toggle', () => {
        this.domainBldgOpen.set(Number(det.dataset.bldgDomain), det.open);
      });
    });
    this.contentEl.querySelectorAll('details[data-domain-acc]').forEach((det) => {
      det.addEventListener('toggle', () => {
        this.domainCardOpen.set(Number(det.dataset.domainAcc), det.open);
      });
    });
    if (this.subdrawerEl) this.subdrawerEl.onclick = handleClick;
  }
}

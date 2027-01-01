// 左侧宣纸编年长卷控制器：正文阅读、行动回执、在场人物交互、流式正文生成、世界书选书与自动填表
// 严格遵守：opening 不是对白；玩家输入与模型正文视觉分离；不把模型输出当 HTML 执行

import { openPresets, selectedDisplay } from './presets.mjs?v=bf7a177f';
import { createPluginDock } from './plugin-dock.mjs?v=bf7a177f';
import { bindMessages } from './message-display.mjs?v=bf7a177f';
import { readProseBeautifyConfig, renderBeautifiedProse } from './prose-beautifier.mjs?v=bf7a177f';
import {
  isSilentNarrativeReceipt,
  isDefaultExcludedReceipt,
  getNarrativeActionStamp,
  formatNarrativeReceiptText,
} from './receipt-policy.mjs?v=bf7a177f';
import {
  escapeHtml,
  formatGameDate,
  renderSafeParagraphs,
  resolveCharacterPortraitUri,
  renderPortraitImage,
  getProtagonistInfo,
  ICONS,
} from './format.mjs?v=bf7a177f';

export {
  isSilentNarrativeReceipt,
  isDefaultExcludedReceipt,
  getNarrativeActionStamp,
  formatNarrativeReceiptText,
};

const TURN_STAGES = {
  prepare: ['准备', '正在整理本轮行动与叙事预设', ICONS.scroll],
  lore: ['选书', '正在从世界书中挑选相关人物与地点', ICONS.study],
  plan: ['推演', '正在结合本轮行动推演剧情', ICONS.council],
  write: ['正文', '正在生成正文', ICONS.scroll],
  extract: ['填表', '正在自动整理本回数据并填表', ICONS.lecture],
  recover: ['重读', '正在重读已保存的草稿', ICONS.scroll],
  world: ['场外推演', '正在推演各地政局并整理填表数据', ICONS.council],
  edit: ['修改', '正在保存修改后的正文', ICONS.scroll],
  accept: ['保存', '正在自动写入表格与存档', ICONS.check],
};

export function narrativeSteps({ lore, plan, draft }) {
  const steps = ['prepare'];
  if (!draft?.reroll && lore && !draft?.loreIds && !draft?.plan) steps.push('lore');
  if (!draft?.reroll && plan && !draft?.plan) steps.push('plan');
  return [...steps, 'write', 'extract', 'accept'];
}

function writtenCount(text) {
  return text ? `已写 ${[...text.replace(/\s/g, '')].length} 字` : '等待首段正文';
}

export function renderTurnProgress({ stage, steps, text }) {
  const [, message, icon] = TURN_STAGES[stage];
  const current = steps.indexOf(stage);
  const track = steps.length > 1 ? `<ol class="turn-track" aria-label="本轮步骤">${steps.map((key, index) =>
    `<li ${index === current ? 'aria-current="step"' : index < current ? 'class="is-done"' : ''}>${TURN_STAGES[key][0]}</li>`
  ).join('')}</ol>` : '';
  return `<div class="turn-progress" data-turn-stage="${stage}">
    <div class="turn-status">
      <span class="turn-symbol" aria-hidden="true">${icon}</span>
      <div class="turn-message">
        <strong role="status" aria-atomic="true">${message}</strong>
        <div class="turn-meta num"><span data-turn-time></span>${stage === 'write' || text ? `<span data-turn-count>${writtenCount(text)}</span>` : ''}</div>
      </div>
      ${stage === 'write' ? '<button type="button" class="action-pill-btn" id="btn-abort-stream">中止生成</button>' : ''}
    </div>${track}
  </div>`;
}

const PROPOSAL_LABELS = {
  meet: '初遇登记',
  favor: '好感变动',
  quest: '任务推进',
  contract: '委托履约',
  contract_new: '新增委托',
  transfer: '据点易主',
};

export const ACTION_STAMP_MAP = {
  draw: '抽卡回执',
  tax: '税账结算',
  advance: '时日推移',
  strategy: '战略月报',
  diplomacy: '外交文书',
  travel: '行旅启程',
  recruit: '整军募兵',
  deploy: '军令调度',
  govern: '抚民治理',
  upgrade: '城邑升阶',
  battle: '战阵开启',
  round: '战报结算',
  check: '检定结果',
  accept: '承接委托',
  collect: '委托结款',
  facility: '营地营造',
  court: '宫廷营造',
  reform: '政体改制',
  relocate: '驻地迁移',
  decision: '诏令决议',
  rhodes: '罗德岛营造',
  oath: '教堂誓约',
  law: '敕令颁法',
  defense: '守城军务',
  deepsea: '深海警报',
  activity: '行营雅集',
  story_action: '故事抉择',
  story_event: '事件回响',
  equip: '整备器物',
  contract_board: '委托布告',
  neoforce: '星海联络',
  city_building: '城邑营造',
};

export const RECEIPT_BLOCK_HEADER = '【本轮行动回执】';
export const DEFAULT_CHRONICLE_WINDOW = 20;
export const CHRONICLE_EXPAND_STEP = 20;

export function computeChronicleWindow(turns, visibleCount = DEFAULT_CHRONICLE_WINDOW, bodies = []) {
  const list = Array.isArray(turns) ? turns : [];
  const total = list.length;
  const limit = Number.isFinite(Number(visibleCount)) && Number(visibleCount) > 0
    ? Math.floor(Number(visibleCount))
    : DEFAULT_CHRONICLE_WINDOW;
  const start = Math.max(0, total - limit);
  let skippedBodies = 0;
  for (let i = 0; i < start; i += 1) {
    if (list[i].type === 'turn') {
      bodies.push(list[i].body);
      skippedBodies += 1;
    }
  }
  return {
    start,
    total,
    hiddenCount: start,
    visibleTurns: list.slice(start),
    skippedBodies,
  };
}

export function getActionStamp(entry) {
  if (!entry) return '敕令回执';
  if (entry.type === 'round' && entry.status === 'fighting') return '战阵回合';
  return ACTION_STAMP_MAP[entry.type] || '敕令回执';
}

export function formatActionReceiptText(entry) {
  if (!entry) return '';
  const base = String(entry.message || entry.record || '').trim();
  if (entry.type === 'check' && entry.command && base && !base.startsWith(entry.command)) {
    return entry.command + '：' + base;
  }
  return base;
}

export function getPendingActionReceipts(history, submitted) {
  const list = Array.isArray(history) ? history : [];
  let lastTurnIdx = -1;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i]?.type === 'turn') {
      lastTurnIdx = i;
      break;
    }
  }
  const slice = list.slice(lastTurnIdx + 1);
  const settledBattleIndices = new Set();
  for (let i = 0; i < slice.length; i += 1) {
    const e = slice[i];
    if (e?.type === 'round' && e.status && e.status !== 'fighting') {
      for (let j = i - 1; j >= 0; j -= 1) {
        if (slice[j]?.type === 'battle') {
          settledBattleIndices.add(j);
          break;
        }
        if (slice[j]?.type === 'round' && slice[j].status !== 'fighting') break;
      }
    }
  }
  return slice.filter((entry, idx) => {
    if (!entry || ['create', 'turn', 'world'].includes(entry.type) || submitted?.has(entry.revision)) return false;
    if (entry.type === 'round' && entry.status === 'fighting') return false;
    if (entry.type === 'battle' && settledBattleIndices.has(idx)) return false;
    if (isSilentNarrativeReceipt(entry)) return false;
    return Boolean(formatActionReceiptText(entry));
  });
}

// 草稿写成正文即视为已交；选书、规划、流式预览都不能消耗回执。
export function markDraftReceipts(submitted, history, draft, opening) {
  if (draft.kind !== 'turn' || draft.committed !== null || !(draft.hasBody || draft.body?.trim())) return;
  if (draft.receiptRevisions) {
    for (const rev of draft.receiptRevisions) submitted.add(rev);
    return;
  }
  // 旧稿没有编号。每份从同一段历史起点按顺序对齐，旧稿重复引用不会多扣同文行动。
  const { receipts } = parseStructuredTurnInput(draft.input, opening);
  if (!receipts.length) return;
  let i = 0;
  for (const entry of getPendingActionReceipts(history)) {
    if (entry.revision > draft.base || i === receipts.length) break;
    const uiStamp = getActionStamp(entry);
    const uiText = formatActionReceiptText(entry);
    const narStamp = getNarrativeActionStamp(entry, uiStamp);
    const narText = formatNarrativeReceiptText(entry);
    const matchesUi = uiStamp === receipts[i].stamp && uiText === receipts[i].text;
    const matchesNar = narStamp === receipts[i].stamp && narText === receipts[i].text;
    if (matchesUi || matchesNar) {
      submitted.add(entry.revision);
      i++;
    }
  }
}

export function buildTurnInput(selectedReceipts, typedText = '') {
  const receipts = (Array.isArray(selectedReceipts) ? selectedReceipts : [])
    .filter((entry) => entry && !isSilentNarrativeReceipt(entry))
    .map((entry) => ({
      stamp: getNarrativeActionStamp(entry, getActionStamp(entry)),
      text: formatNarrativeReceiptText(entry),
    }))
    .filter((item) => item.text);
  const text = String(typedText || '').trim();
  if (!receipts.length) return text;
  const lines = [
    RECEIPT_BLOCK_HEADER,
    ...receipts.map((item) => '- [' + item.stamp + '] ' + item.text),
  ];
  return text ? lines.join('\n') + '\n\n' + text : lines.join('\n');
}

export function parseStructuredTurnInput(rawInput, openingText = '') {
  let source = String(rawInput || '').trim();
  const opening = String(openingText || '').trim();
  if (opening) {
    if (source === opening) return { receipts: [], note: '', isOpeningOnly: true };
    if (source.startsWith(opening)) {
      source = source.slice(opening.length).trim();
    }
  }
  if (!source.startsWith(RECEIPT_BLOCK_HEADER)) {
    return { receipts: [], note: source, isOpeningOnly: false };
  }
  const lines = source.split(/\r?\n/);
  const receipts = [];
  let idx = 1;
  for (; idx < lines.length; idx += 1) {
    const line = lines[idx].trim();
    if (!line) {
      idx += 1;
      break;
    }
    const m = /^-\s*\[([^\]]+)\]\s*(.+)$/.exec(line);
    if (m) {
      receipts.push({ stamp: m[1].trim(), text: m[2].trim() });
    } else {
      break;
    }
  }
  const note = lines.slice(idx).join('\n').trim();
  return { receipts, note, isOpeningOnly: false };
}

export class ChronicleView {
  constructor({
    catalog,
    art,
    onOpenSettings,
    onSubmitTurn,
    onGenerateOpening,
    onRunWorldTurn,
    onDraftEdit,
    onResume,
    onReroll,
    notify,
    onDraftExtract,
    onDraftAccept,
    onDraftDiscard,
    onAbortStream,
    onToggleWide,
    onToggleCompact,
    onCloseWindow,
  }) {
    this.catalog = catalog;
    this.art = art;
    this.onOpenSettings = onOpenSettings;
    this.onSubmitTurn = onSubmitTurn;
    this.onGenerateOpening = onGenerateOpening;
    this.onRunWorldTurn = onRunWorldTurn;
    this.onDraftEdit = onDraftEdit;
    this.onResume = onResume;
    this.onReroll = onReroll;
    this.onDraftExtract = onDraftExtract;
    this.onDraftAccept = onDraftAccept;
    this.onDraftDiscard = onDraftDiscard;
    this.onAbortStream = onAbortStream;
    this.onToggleWide = onToggleWide;
    this.onToggleCompact = onToggleCompact;
    this.onCloseWindow = onCloseWindow;

    this.headEl = document.getElementById('folio-head');
    this.streamEl = document.getElementById('folio-stream');
    this.castEl = document.getElementById('scene-cast-bar');
    this.deskEl = document.getElementById('quill-desk');

    this.inputText = '';
    this.usePlan = true;
    this.useLore = true;
    this.editingBody = false;
    this.editBuffer = '';
    this.lastDraftId = null;
    this.lastSaveId = null;
    this.excludedReceiptRevs = new Set();
    this.seenPendingReceiptRevs = new Set();
    this.pendingReceipts = [];
    this.visibleTurnCount = DEFAULT_CHRONICLE_WINDOW;
    this.mobileReceiptsOpen = false;
    this.mobileOptionsOpen = false;
    this._lastRenderArgs = null;
    this.notify = notify;
    this._turnEntriesByRev = new Map();
    this._saveCgsByRev = new Map();
    this._cgBusyByRev = new Map();
    this._cgEditRev = null;
    this._cgLoadSeq = 0;
    this.helpers=createPluginDock(this.streamEl,settings=>openPresets('write',settings?'plugins':false,this.displayContext),notify);
    window.addEventListener('hmi:display',()=>this._displayBodies());
    window.addEventListener('hmi:cg-updated',()=>this._reloadSaveCgs());
  }

  _displayBodies() {
    this.stopDisplay?.();
    if(!this.bodies)return;
    const display=selectedDisplay();
    this.stopDisplay=bindMessages(this.streamEl,this.bodies,this.displayContext,display,{
      pages:this.wavePages,
      fillChoice:text=>{
        const input=this.deskEl.querySelector('#quill-input');
        if(!input || input.disabled)return '当前不能填写行止，请在本回完成后再试。';
        if(input.value.trim() && !confirm('用选中的行动替换已填写的行止？'))return '已保留原来的行止。';
        this.fillPrompt(text);
        return '已填入行止，确认后再落笔推进。';
      },
    });
    const {user, location}=this.displayContext;
    this.helpers.sync({saveKey:this.pluginSaveKey,bodies:this.pluginBodies,display,user,location});
  }

  render({ mode, save, history, submittedReceiptRevs, activeDraft, otherRoll, streamState, modelsConfigured, busy, isWide = false, isCompact = false }) {
    if (!save) return;
    this._lastRenderArgs = { mode, save, history, submittedReceiptRevs, activeDraft, otherRoll, streamState, modelsConfigured, busy, isWide, isCompact };
    const hero = getProtagonistInfo(save, this.catalog);
    const cast = (save.tables?.characters || []).map((c) => ({
      name: c.姓名,
      title: c.身份 || '',
    }));
    this.displayContext={user:hero.name, location:hero.location, cast, catalog:this.catalog, art:this.art};
    this.pluginSaveKey=mode+':'+save.id;
    const globalRow = save.tables?.global?.[0] || {};
    const sceneRow = save.tables?.scene?.find((s) => s.地点名称 === hero.sceneName) || save.tables?.scene?.[0] || {};
    const site = this.catalog.sites.concat(this.catalog.waypoints || []).find((s) => s.code === save.siteCode);
    const inBattle = Boolean(save.battle);

    if (save.id !== this.lastSaveId) {
      this.lastSaveId = save.id || null;
      this.excludedReceiptRevs = new Set();
      this.seenPendingReceiptRevs = new Set();
      this.inputText = '';
      this.visibleTurnCount = DEFAULT_CHRONICLE_WINDOW;
      this.mobileReceiptsOpen = false;
      this.mobileOptionsOpen = false;
      this._saveCgsByRev = new Map();
      this._cgEditRev = null;
    }

    if (activeDraft?.id !== this.lastDraftId) {
      this.lastDraftId = activeDraft?.id || null;
      this.editingBody = false;
      this.editBuffer = activeDraft?.body || '';
    }

    const pendingReceipts = getPendingActionReceipts(history, submittedReceiptRevs);
    const pendingRevSet = new Set(pendingReceipts.map((r) => r.revision));
    for (const rev of [...this.excludedReceiptRevs]) {
      if (!pendingRevSet.has(rev)) this.excludedReceiptRevs.delete(rev);
    }
    for (const rev of [...this.seenPendingReceiptRevs]) {
      if (!pendingRevSet.has(rev)) this.seenPendingReceiptRevs.delete(rev);
    }
    for (const entry of pendingReceipts) {
      if (!this.seenPendingReceiptRevs.has(entry.revision)) {
        this.seenPendingReceiptRevs.add(entry.revision);
        if (isDefaultExcludedReceipt(entry)) {
          this.excludedReceiptRevs.add(entry.revision);
        }
      }
    }
    this.pendingReceipts = pendingReceipts;

    // 1. 卷首题眉
    this.headEl.innerHTML = `
      <div class="folio-head-left">
        <h2>${escapeHtml(hero.location || site?.name || '行营')}</h2>
        <span class="folio-sub" title="${escapeHtml(`${globalRow.全局状态 || ''} · ${formatGameDate(globalRow.当前时间, { withTime: true })}`)}">${escapeHtml(globalRow.全局状态 || '')} · ${escapeHtml(formatGameDate(globalRow.当前时间, { withTime: true }))}</span>
      </div>
      <div class="folio-head-actions">
        <button type="button" class="action-pill-btn" id="btn-world-turn" ${busy || inBattle || activeDraft ? 'disabled' : ''} title="发起主动场外政局推演">场外推演</button>
        <button type="button" class="action-pill-btn" id="btn-display" title="酒馆助手、预设美化与试渲染">助手与美化</button>
        <div class="ck-win-controls">
          <button type="button" class="ck-win-btn ${isCompact ? 'is-active' : ''}" id="btn-chronicle-compact" title="${isCompact ? '展开为全高长卷' : '收束为左下角轻浮卡片'}" aria-label="${isCompact ? '展开为全高长卷' : '收束为左下角轻浮卡片'}">
            ${
              isCompact
                ? '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 13V3"/><path d="M4.5 6.5 8 3l3.5 3.5"/><path d="M3 13.5h10"/></svg>'
                : '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="7.5" width="7" height="6" rx="1.2"/><path d="M12.5 3.5 9.5 6.5"/><path d="M9.5 3.8v2.7h2.7"/></svg>'
            }
          </button>
          <button type="button" class="ck-win-btn ${isWide ? 'is-active' : ''}" id="btn-chronicle-wide" title="${isWide ? '恢复侧栏宽度' : '展宽编年长卷'}">⤢</button>
          <button type="button" class="ck-win-btn is-close" id="btn-chronicle-close" title="收起编年长卷，欣赏大地图" aria-label="收起编年长卷">✕</button>
        </div>
      </div>
    `;
    this.headEl.querySelector('#btn-display').onclick=()=>openPresets('write',true,this.displayContext);
    const worldBtn = this.headEl.querySelector('#btn-world-turn');
    if (worldBtn) worldBtn.onclick = () => this.onRunWorldTurn?.();
    const compactBtn = this.headEl.querySelector('#btn-chronicle-compact');
    if (compactBtn) compactBtn.onclick = () => this.onToggleCompact?.();
    const wideBtn = this.headEl.querySelector('#btn-chronicle-wide');
    if (wideBtn) wideBtn.onclick = () => this.onToggleWide?.();
    const closeBtn = this.headEl.querySelector('#btn-chronicle-close');
    if (closeBtn) closeBtn.onclick = () => this.onCloseWindow?.();

    // 2. 长卷内容流
    const itemsHtml = [];
    this.bodies=[];
    this.wavePages=[];
    this._turnEntriesByRev = new Map();

    // 卷首风物志引言（取自当前据点完整地志，避免被截断的场景描述）
    const gazetteerText = site?.note || sceneRow.场景描述 || '';
    if (gazetteerText) {
      itemsHtml.push(`
        <article class="gazetteer-epigraph">
          <div class="gazetteer-label">${escapeHtml(site?.majorRegion || sceneRow.主要地区 || '旧大陆')} · ${escapeHtml(site?.name || sceneRow.次要地区 || '')}风物志</div>
          <p>${escapeHtml(gazetteerText)}</p>
        </article>
      `);
    }

    // 历史回执与正式正文
    const turns = (history || []).filter((h) => h.type !== 'create');
    const win = computeChronicleWindow(turns, this.visibleTurnCount, this.bodies);
    if (win.hiddenCount > 0) {
      const step = Math.min(CHRONICLE_EXPAND_STEP, win.hiddenCount);
      itemsHtml.push(`
        <div class="chronicle-fold-bar" data-hidden-count="${win.hiddenCount}">
          <span class="chronicle-fold-info">已折叠更早的 ${win.hiddenCount} 条编年与回执</span>
          <div class="chronicle-fold-actions">
            <button type="button" class="action-pill-btn" data-chronicle-expand="step">展开更早 ${step} 条</button>
            ${win.hiddenCount > step ? `<button type="button" class="action-pill-btn" data-chronicle-expand="all">全部展开</button>` : ''}
          </div>
        </div>
      `);
    }
    const alternateButton = otherRoll && !this.editingBody
      ? `<button type="button" class="action-pill-btn" data-other-roll ${busy ? 'disabled' : ''}>${otherRoll.label}</button>` : '';
    const lastTurn = turns.findLast(entry => entry.type === 'turn');
    for (const entry of win.visibleTurns) {
      if (entry.type === 'turn') {
        const bodyIdx = this.bodies.length;
        this.bodies.push(entry.body);
        this.wavePages[bodyIdx]=entry.wavePages;
        this._turnEntriesByRev.set(entry.revision, entry);
        const directiveHtml = this._renderPlayerDirective(entry, hero, save.opening);
        if (directiveHtml) itemsHtml.push(directiveHtml);
        itemsHtml.push(`
          <article class="prose-chapter" data-turn-rev="${entry.revision}">
            <div class="prose-chapter-meta">
              <span>${escapeHtml(formatGameDate(entry.date, { withTime: true }))}</span>
${entry.summary ? `<span>${escapeHtml(entry.summary)}</span>` : ''}
            </div>
            <div class="prose-body" data-prose="${bodyIdx}"></div>
            <div class="chapter-cg-slot" data-cg-rev="${entry.revision}"></div>
${
              entry.events?.length
                ? `<div class="badge-row" style="margin-top:4px">
                    ${entry.events
                      .map(
                        (ev) =>
                          `<span class="hmi-badge gold">${escapeHtml(PROPOSAL_LABELS[ev.type] || ev.type)} · ${escapeHtml(ev.name || ev.code || ev.id || '')}${ev.type === 'contract' && ev.settled && ev.gold ? ` 已自动结清 +${ev.gold}金` : ''}</span>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
            ${entry === lastTurn && mode === 'live' && !activeDraft ? `
              <div class="reroll-actions">
                ${alternateButton}
                <button type="button" class="action-pill-btn" data-reroll="${entry.revision}"
                title="沿用本回行止，在新分支重新生成正文并填表" ${busy || inBattle || !modelsConfigured ? 'disabled' : ''}>重 Roll 正文</button></div>` : ''}
          </article>
        `);
      } else if (entry.type === 'world') {
        itemsHtml.push(`
          <div class="order-receipt">
            <span class="receipt-stamp">天下动向</span>
            <div class="receipt-content">
              <div>${escapeHtml(entry.summary || entry.message || '四方局势平稳，未有大变。')}</div>
              ${
                entry.events?.length
                  ? `<div style="margin-top:4px;font-size:12px;color:var(--accent-seal);font-weight:700">已填表易主：${entry.events.map((e) => `${escapeHtml(e.code)} →${escapeHtml(e.to)}`).join('；')}</div>`
                  : ''
              }
            </div>
          </div>
        `);
      } else {
        const isPending = pendingRevSet.has(entry.revision);
        const isSelected = isPending && !this.excludedReceiptRevs.has(entry.revision);
        const isSilent = isSilentNarrativeReceipt(entry);
        itemsHtml.push(this._renderActionReceipt(entry, { isPending, isSelected, isSilent }));
      }
    }

    // 尚无正文且无活跃草稿时：展示开篇起笔卡片（不把 opening 指令伪装为对白）
    const hasProse = this.bodies.length > 0;
    const selectedPendingCount = this._getSelectedPendingReceipts(pendingReceipts).length;
    if (!hasProse && !activeDraft && !streamState?.active) {
      itemsHtml.push(`
        <div class="opening-ready-card">
          <h3>${escapeHtml(formatGameDate(globalRow.当前时间))} · 卷首未启</h3>
          <p>${escapeHtml(hero.name)}已立于${escapeHtml(hero.location)}。${
            inBattle
              ? '当前正值战阵交锋，请先在司署完成本场战局回合结算。'
              : modelsConfigured
                ? selectedPendingCount > 0
                  ? `已勾选 ${selectedPendingCount} 项开局回执，可直接依局势启笔，或在下方点击「落笔推进」由正文 AI 承接演绎。`
                  : pendingReceipts.length > 0
                    ? `已记录 ${pendingReceipts.length} 项后台整备回执（默认不附入正文，可在下方按需勾选），现可直接依当前局势启笔。`
                    : '可即刻依当前局势生成开场正文，或直接在下方落笔写下你的首步行动。'
                : '可以先行军、治理领地或进行抽卡。在「更多 → API设置」配置模型后，即可生成正文。'
          }</p>
          ${
            !inBattle
              ? modelsConfigured
                ? `<button type="button" class="strat-btn is-seal" style="padding:7px 16px;font-size:13.5px" id="btn-write-opening" ${busy ? 'disabled' : ''}>启笔 · 生成开场正文</button>`
                : `<button type="button" class="strat-btn is-gold" style="padding:7px 16px;font-size:13.5px" id="btn-open-settings-opening">配置叙事模型（API设置）</button>`
              : ''
          }
        </div>
      `);
    }

    // 正文预览独立于底部进度条。长文滚动时仍可看到当前阶段和中止按钮。
    if (streamState?.active && ['write', 'extract', 'accept'].includes(streamState.stage)) {
      const previewMeta = streamState.stage === 'write'
        ? '流式预览'
        : streamState.stage === 'extract'
          ? '正在自动填表'
          : '正在保存存档';
      itemsHtml.push(`
        <article class="prose-chapter turn-preview" aria-live="off" ${streamState.text ? '' : 'hidden'}>
          <div class="prose-chapter-meta">本回正文 · ${previewMeta}</div>
          <div class="prose-body" data-stream-preview>${this._renderStreamHtml(streamState.text)}</div>
        </article>
      `);
    }

    // 未完成自动填表的草稿恢复托盘（仅异常中断或旧档遗留时展示）
    if (activeDraft && !streamState?.active) {
      let draftBodyIdx = null;
      if (activeDraft.body && !this.editingBody) {
        draftBodyIdx = this.bodies.length;
        this.bodies.push(activeDraft.body);
        this.wavePages[draftBodyIdx]=activeDraft.wavePages;
      }
      itemsHtml.push(this._renderActiveDraft(activeDraft, busy, save.opening, draftBodyIdx, alternateButton));
    }

    // The edit textarea replaces the visual card, not the last completed message.
    this.pluginBodies=activeDraft?.body && (this.editingBody || streamState?.active) ? [...this.bodies,activeDraft.body] : this.bodies;
    this.streamEl.innerHTML = `<div class="folio-measure">${itemsHtml.join('')}</div>`;
    this._displayBodies();
    this._bindStreamEvents(activeDraft, save);
    this._paintAllCgSlots();
    this._reloadSaveCgs();

    // 3. 在场人物交互带
    this._renderCastBar(save, inBattle || Boolean(streamState));

    // 4. 底部行止笔砚（含本轮行动回执托盘）
    this._renderQuillDesk({
      mode,
      save,
      activeDraft,
      streamState,
      modelsConfigured,
      busy,
      inBattle,
      pendingReceipts,
    });
  }

  _getSelectedPendingReceipts(pendingReceipts = this.pendingReceipts) {
    return (pendingReceipts || []).filter((entry) => !this.excludedReceiptRevs.has(entry.revision));
  }

  _buildOpeningInput(save, selected) {
    if (!save || !save.revision) return undefined;
    const baseOpening = String(save.opening || '').trim();
    const receiptBlock = buildTurnInput(selected, '');
    if (baseOpening && receiptBlock) return baseOpening + '\n\n' + receiptBlock;
    return receiptBlock || baseOpening || undefined;
  }

  _renderPlayerDirective(entry, hero, openingText) {
    if (!entry?.input) return '';
    const parsed = parseStructuredTurnInput(entry.input, openingText);
    if (parsed.isOpeningOnly || (!parsed.receipts.length && !parsed.note)) return '';
    const receiptsHtml = parsed.receipts.length
      ? '<div class="player-directive-receipts">' +
        parsed.receipts
          .map(
            (r) =>
              '<div class="player-directive-receipt"><span class="receipt-stamp is-compact">' +
              escapeHtml(r.stamp) +
              '</span><span class="player-directive-receipt-text">' +
              escapeHtml(r.text) +
              '</span></div>'
          )
          .join('') +
        '</div>'
      : '';
    const noteHtml = parsed.note
      ? '<div class="player-directive-note">' + renderSafeParagraphs(parsed.note) + '</div>'
      : '';
    return `
      <div class="player-directive">
        <div class="player-directive-head">
          <span>${escapeHtml(hero.name)} · 行止</span>
          <span class="num">第 ${entry.revision} 纪</span>
        </div>
        ${receiptsHtml}
        ${noteHtml}
      </div>
    `;
  }

  _renderActionReceipt(entry, { isPending = false, isSelected = false, isSilent = false } = {}) {
    const stamp = getActionStamp(entry);
    const text = formatActionReceiptText(entry);
    const quote = entry.picked?.quote ? `<div class="receipt-quote">「${escapeHtml(entry.picked.quote)}」</div>` : '';
    const statusTag = isPending
      ? `<span class="receipt-status-tag ${isSelected ? 'is-attached' : 'is-omitted'}">${isSelected ? '待交正文' : '暂不附入'}</span>`
      : isSilent
        ? '<span class="receipt-status-tag is-omitted" title="系统留档记录，不会送入正文或书信 AI">系统留档</span>'
      : '';
    return `
      <div class="order-receipt ${isPending ? 'is-pending' : ''} ${isPending && !isSelected ? 'is-omitted' : ''}" data-receipt-rev="${escapeHtml(entry.revision ?? '')}">
        <span class="receipt-stamp">${escapeHtml(stamp)}</span>
        <div class="receipt-content">
          <div class="receipt-main-row">
            <span>${escapeHtml(text)}</span>
            ${statusTag}
          </div>
          ${quote}
        </div>
      </div>
    `;
  }

  _renderDraftInputPreview(rawInput, openingText) {
    const parsed = parseStructuredTurnInput(rawInput, openingText);
    if (parsed.isOpeningOnly) return '';
    if (!parsed.receipts.length) {
      const brief = parsed.note.length > 140 ? parsed.note.slice(0, 140) + '…' : parsed.note;
      return brief ? '<div class="draft-input-preview">本轮行止：' + escapeHtml(brief) + '</div>' : '';
    }
    const chips = parsed.receipts
      .map(
        (r) =>
          '<span class="draft-receipt-pill"><span class="receipt-stamp is-compact">' +
          escapeHtml(r.stamp) +
          '</span><span>' +
          escapeHtml(r.text) +
          '</span></span>'
      )
      .join('');
    const noteBrief = parsed.note
      ? '<div class="draft-input-note">补充行止：' +
        escapeHtml(parsed.note.length > 120 ? parsed.note.slice(0, 120) + '…' : parsed.note) +
        '</div>'
      : '';
    return `
      <div class="draft-input-preview">
        <div class="draft-input-label">本轮递交回执（${parsed.receipts.length} 项）</div>
        <div class="draft-receipt-list">${chips}</div>
        ${noteBrief}
      </div>
    `;
  }

  _renderActiveDraft(draft, busy, openingText, draftBodyIdx, alternateButton) {
    const hasFacts = Boolean(draft.facts);
    const proposals = draft.facts?.proposals || [];

    return `
      <div class="review-tray">
        <div class="review-tray-head">
          <strong>${draft.kind === 'world' ? '场外推演草稿 · 待完成填表' : `正文草稿 v${draft.version} · 待完成填表`}</strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${
              draft.kind === 'turn' && !this.editingBody
                ? `<button type="button" class="action-pill-btn" data-draft-op="toggle-edit" ${busy ? 'disabled' : ''}>手改正文</button>`
                : ''
            }
            ${draft.kind === 'turn' && draft.body && !this.editingBody
              ? `<button type="button" class="action-pill-btn" data-draft-op="reroll" ${busy ? 'disabled' : ''}>重 Roll 正文</button>` : ''}
            ${draft.kind === 'turn' && !draft.body && !busy && !this.editingBody
              ? '<button type="button" class="strat-btn is-primary" data-draft-op="resume">继续生成</button>' : ''}
            <button type="button" class="action-pill-btn" data-draft-op="discard" ${busy ? 'disabled' : ''}>收起草稿</button>
          </div>
        </div>

        ${
          draft.plotPreset || draft.writePreset ? `<div class="card-muted-text">${escapeHtml([draft.plotPreset && '推进：'+draft.plotPreset,draft.writePreset && '正文：'+draft.writePreset].filter(Boolean).join(' · '))}</div>` : ''
        }
        ${
          draft.loreTitles ? `<div class="card-muted-text">世界书选书 · 常驻之外：${escapeHtml(draft.loreTitles.join('、') || '无')}</div>` : ''
        }
        ${
          draft.input && draft.kind === 'turn'
            ? this._renderDraftInputPreview(draft.input, openingText)
            : ''
        }

        ${
          this.editingBody
            ? `<div style="margin-bottom:10px">
                <textarea id="draft-edit-textarea" class="quill-textarea" style="min-height:160px">${escapeHtml(this.editBuffer)}</textarea>
                <div style="display:flex;gap:6px;margin-top:6px;justify-content:flex-end">
                  <button type="button" class="action-pill-btn" data-draft-op="cancel-edit">取消</button>
                  <button type="button" class="strat-btn is-seal" data-draft-op="save-edit" ${busy ? 'disabled' : ''}>保存修改并自动填表</button>
                </div>
              </div>`
              : draft.body
                ? `<div class="prose-body" data-prose="${draftBodyIdx ?? ''}" style="margin-bottom:12px;padding:10px 12px;background:var(--bg-card);border:1px solid var(--border-light);border-radius:var(--radius-sm)"></div>`
                : ''
        }

        ${
          hasFacts
            ? `<div>
                <div style="font-size:12.5px;color:var(--text-sub);margin-bottom:8px">
                  <strong style="color:var(--text-main)">本回概览：</strong>${escapeHtml(draft.facts.summary || '无')}
                  ${draft.facts.characters?.length ? ` · 涉及人物：${escapeHtml(draft.facts.characters.join('、'))}` : ''}
                </div>
                ${
                  proposals.length
                    ? `<div class="proposal-list">
                        ${proposals
                          .map((p) => {
                            const desc = this._describeProposal(p);
                            const change = p.type === 'transfer' && draft.facts.transfers?.find(t => t.code === p.code);
                            return `
                              <div class="proposal-item">
                                <div style="flex:1;min-width:0">
                                  <div>
                                    <strong style="color:var(--accent-seal)">${escapeHtml(PROPOSAL_LABELS[p.type] || p.type)}</strong>
                                    <span style="margin-left:6px;color:var(--text-main)">${escapeHtml(desc)}</span>
                                  </div>
                                  ${change ? `<div class="proposal-evidence">预计影响：${escapeHtml(change.name)} · ${escapeHtml(change.system || change.government)}${change.taxed ? " · 纳入税账" : ""} · ${change.links.length ? "直达 " + escapeHtml(change.links.join("、")) : "未通商"}</div>` : ""}
                                  ${p.evidence ? `<div class="proposal-evidence">原文依据：「${escapeHtml(p.evidence)}」</div>` : ''}
                                </div>
                              </div>
                            `;
                          })
                          .join('')}
                      </div>`
                    : '<div style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px">本回没有额外的数值或据点变动，保存后会直接写入正文与纪要表。</div>'
                }
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                  <span style="font-size:11.5px;color:var(--text-muted)">以上填表数据已整理完成，点击即可直接写入存档</span>
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="action-pill-btn" data-draft-op="extract" ${busy ? 'disabled' : ''}>重新填表</button>
                    <button type="button" class="strat-btn is-seal" data-draft-op="accept" ${busy ? 'disabled' : ''}>完成填表并保存${proposals.length ? `（${proposals.length} 项）` : ''}</button>
                  </div>
                </div>
              </div>`
            : draft.body || draft.kind === 'world'
              ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                  <span style="font-size:11.5px;color:var(--text-muted)">${draft.kind === 'world' ? '场外推演尚未完成自动填表，点击右侧按钮重试。' : '正文已保留，但自动填表尚未完成；可直接重试，或手改正文后重新自动填表。'}</span>
                  <button type="button" class="strat-btn is-seal" data-draft-op="extract" ${busy ? 'disabled' : ''}>重新填表</button>
                </div>`
              : ''
        }
        ${alternateButton ? `<div class="reroll-actions">${alternateButton}</div>` : ''}
      </div>
    `;
  }

  _describeProposal(p) {
    if (p.type === 'meet') return `${p.name}（${p.gender || '性别未详'}）— ${p.intro || ''}`;
    if (p.type === 'favor') return `${p.name} 好感 ${Number(p.delta) >= 0 ? '+' : ''}${p.delta}`;
    if (p.type === 'quest') return `${p.id} → ${p.phase || ''} 阶段${p.stage ?? ''} ${p.next || ''}`;
    if (p.type === 'contract') return p.settled && p.gold ? `委托 ${p.code} → 已自动结清（+${p.gold} 金）` : `委托 ${p.code} → ${p.phase}`;
    if (p.type === 'contract_new') {
      const codePrefix = p.code ? `${p.code} ` : '';
      const dl = p.deadline ? `，期限 ${p.deadline}` : '';
      return `${codePrefix}【${p.name}】（委托人：${p.patron}，报酬 ${p.reward}${dl}）`;
    }
    if (p.type === 'transfer') return `${p.code}：${p.from} → ${p.to}`;
    return JSON.stringify(p);
  }

  _bindStreamEvents(draft, save) {
    this.streamEl.querySelectorAll('[data-chronicle-expand]').forEach((btn) => {
      btn.onclick = () => {
        if (!this._lastRenderArgs) return;
        const distFromBottom = Math.max(0, this.streamEl.scrollHeight - this.streamEl.scrollTop);
        if (btn.dataset.chronicleExpand === 'all') {
          this.visibleTurnCount = Number.MAX_SAFE_INTEGER;
        } else {
          this.visibleTurnCount = (this.visibleTurnCount || DEFAULT_CHRONICLE_WINDOW) + CHRONICLE_EXPAND_STEP;
        }
        this.render(this._lastRenderArgs);
        this.streamEl.scrollTop = Math.max(0, this.streamEl.scrollHeight - distFromBottom);
      };
    });
    const alternate = this.streamEl.querySelector('[data-other-roll]');
    if (alternate) alternate.onclick = this._lastRenderArgs.otherRoll.open;
    const reroll = this.streamEl.querySelector('[data-reroll]');
    if (reroll) reroll.onclick = () => this.onReroll(Number(reroll.dataset.reroll));
    const openBtn = this.streamEl.querySelector('#btn-write-opening');
    if (openBtn) {
      openBtn.onclick = () => {
        const selected = this._getSelectedPendingReceipts();
        this.onGenerateOpening?.({
          plan: this.usePlan,
          lore: this.useLore,
          input: this._buildOpeningInput(save, selected),
          receiptRevisions: selected.map(r => r.revision),
        });
      };
    }
    const openSettingsBtn = this.streamEl.querySelector('#btn-open-settings-opening');
    if (openSettingsBtn) {
      openSettingsBtn.onclick = () => this.onOpenSettings?.();
    }
    if (!draft) return;
    const editor = this.streamEl.querySelector('#draft-edit-textarea');
    if (editor) editor.oninput = () => { this.editBuffer = editor.value; };

    this.streamEl.querySelectorAll('[data-draft-op]').forEach((btn) => {
      btn.onclick = () => {
        const op = btn.dataset.draftOp;
        if (op === 'toggle-edit') {
          this.editingBody = true;
          this.editBuffer = draft.body || '';
          this.onDraftEdit?.({ previewOnly: true });
        } else if (op === 'cancel-edit') {
          this.editingBody = false;
          this.onDraftEdit?.({ previewOnly: true });
        } else if (op === 'save-edit') {
          const ta = this.streamEl.querySelector('#draft-edit-textarea');
          this.editingBody = false;
          this.onDraftEdit?.({ body: ta ? ta.value : this.editBuffer, reExtract: true });
        } else if (op === 'reroll') {
          if (confirm('沿用本回行止、选书和剧情推进，重新生成正文？成功后将替换当前草稿并自动填表保存。'))
            this.onResume({draft, plan:false, lore:false, reroll:true});
        } else if (op === 'resume') {
          this.onResume({draft, plan:this.usePlan, lore:this.useLore});
        } else if (op === 'extract') {
          this.onDraftExtract?.();
        } else if (op === 'accept') {
          this.onDraftAccept?.();
        } else if (op === 'discard') {
          this.onDraftDiscard?.();
        }
      };
    });
  }

  _renderCastBar(save, disabled) {
    const present = (save.tables?.characters || []).filter((c) => c.在场状态 === '在场');
    if (!present.length) {
      this.castEl.innerHTML = `<span class="cast-label">在场人物</span><span class="fangsong" style="font-size:12.5px;color:var(--text-muted)">此刻行营四周清静，尚无登记在场的同行者。</span>`;
      return;
    }
    this.castEl.innerHTML = `
      <span class="cast-label">在场人物</span>
      ${present
        .map((c) => {
          const stat = (save.tables?.stats || []).find((s) => s.角色姓名 === c.姓名);
          const uri = resolveCharacterPortraitUri(c.姓名, this.catalog, this.art);
          const favorText = stat && stat.好感度 !== '' ? `好感 ${stat.好感度}` : '';
          return `
            <button type="button" class="cast-chip" data-cast-name="${escapeHtml(c.姓名)}" ${disabled ? 'disabled' : ''} title="点击向其致意或写入行止">
              ${renderPortraitImage(c.姓名, uri, { className: 'cast-portrait', decorative: true })}
              <strong>${escapeHtml(c.姓名)}</strong>
              ${favorText ? `<span class="num" style="color:var(--accent-seal);font-size:11px;font-weight:700">${escapeHtml(favorText)}</span>` : ''}
            </button>
          `;
        })
        .join('')}
    `;
    this.castEl.querySelectorAll('[data-cast-name]').forEach((btn) => {
      btn.onclick = () => {
        const name = btn.dataset.castName;
        this.fillPrompt(`我转向${name}，`, { append: true });
      };
    });
  }

  _getQuillPlaceholder({ inBattle, activeDraft, mode, modelsConfigured, selectedCount }) {
    if (inBattle) return '当前正处战阵之中，请先在司署完成战斗回合……';
    if (activeDraft) return '当前有一份未完成填表的草稿，请先在上方重新填表、保存或收起草稿……';
    if (!modelsConfigured) return '尚未配置模型，可先执行抽卡、治理、行军、演武等战略行动……';
    if (selectedCount > 0) {
      return `已附 ${selectedCount} 项行动回执，可直接点击「落笔推进」交给正文 AI，或补充你的言行指令（Ctrl+Enter）……`;
    }
    return '写下你的言行、见闻查访、与在场人物的对谈或军政谋划（Ctrl+Enter 落笔）……';
  }

  _syncStreamReceiptBadge(rev, isSelected) {
    const card = this.streamEl.querySelector(`.order-receipt[data-receipt-rev="${CSS.escape(String(rev))}"]`);
    if (!card) return;
    card.classList.toggle('is-omitted', !isSelected);
    const tag = card.querySelector('.receipt-status-tag');
    if (tag) {
      tag.classList.toggle('is-attached', isSelected);
      tag.classList.toggle('is-omitted', !isSelected);
      tag.textContent = isSelected ? '待交正文' : '暂不附入';
    }
  }

  showTurnProgress(streamState) {
    clearInterval(this.progressClock);
    this.deskEl.innerHTML = renderTurnProgress(streamState);
    this.deskEl.scrollTop = 0;
    const previewBody = this.streamEl.querySelector('[data-stream-preview]');
    if (previewBody?.previousElementSibling) {
      previewBody.previousElementSibling.textContent =
        streamState.stage === 'write'
          ? '本回正文 · 流式预览'
          : streamState.stage === 'extract'
            ? '本回正文 · 正在自动填表'
            : streamState.stage === 'accept'
              ? '本回正文 · 正在保存存档'
              : '本回正文';
    }
    const time = this.deskEl.querySelector('[data-turn-time]');
    const tick = () => {
      const seconds = Math.floor((performance.now() - streamState.startedAt) / 1000);
      time.textContent = `已用 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    };
    tick();
    this.progressClock = setInterval(tick, 1000);
    const abort = this.deskEl.querySelector('#btn-abort-stream');
    if (abort) abort.onclick = () => {
      abort.disabled = true;
      this.onAbortStream();
    };
  }

  _renderQuillDesk({ mode, activeDraft, streamState, modelsConfigured, busy, inBattle, pendingReceipts = [] }) {
    if (streamState) return this.showTurnProgress(streamState);
    clearInterval(this.progressClock);
    const disabled = busy || inBattle || Boolean(activeDraft) || Boolean(streamState?.active) || mode !== 'live';
    const selectedReceipts = this._getSelectedPendingReceipts(pendingReceipts);
    const selectedCount = selectedReceipts.length;
    const totalCount = pendingReceipts.length;
    const showTray = totalCount > 0 && !activeDraft && !streamState?.active;
    const placeholder = this._getQuillPlaceholder({ inBattle, activeDraft, mode, modelsConfigured, selectedCount });

    const receiptsTrayHtml = showTray
      ? `
        <div class="quill-receipts" id="quill-receipts" data-mobile-open="${this.mobileReceiptsOpen ? '1' : '0'}">
          <div class="quill-receipts-head">
            <div class="quill-receipts-title" title="后台决议、营造、抽卡与税账默认暂不附入正文，避免人物出戏；需要时可手动勾选，送入正文时将自动转为时代内事实">
              <span>本轮行动回执</span>
              <span class="quill-receipts-count num" id="quill-receipts-count">已附 ${selectedCount} / ${totalCount}</span>
            </div>
            <div class="quill-receipts-ops">
              <button type="button" class="quill-receipt-op quill-mobile-toggle" data-receipts-collapse aria-expanded="${this.mobileReceiptsOpen ? 'true' : 'false'}">${this.mobileReceiptsOpen ? '收起回执' : '展开回执'}</button>
              <button type="button" class="quill-receipt-op" data-receipt-toggle="all" ${disabled ? 'disabled' : ''}>${selectedCount === totalCount ? '全不附入' : '全部附入'}</button>
            </div>
          </div>
          <div class="quill-receipts-list">
            ${pendingReceipts
              .map((entry) => {
                const checked = !this.excludedReceiptRevs.has(entry.revision);
                const stamp = getActionStamp(entry);
                const text = formatActionReceiptText(entry);
                return `
                  <label class="quill-receipt-item ${checked ? '' : 'is-excluded'}" data-pending-rev="${escapeHtml(entry.revision)}" title="${escapeHtml(text)}">
                    <input type="checkbox" data-receipt-check="${escapeHtml(entry.revision)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
                    <span class="receipt-stamp is-compact">${escapeHtml(stamp)}</span>
                    <span class="quill-receipt-text">${escapeHtml(text)}</span>
                  </label>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : '';

    this.deskEl.innerHTML = `
      ${receiptsTrayHtml}
      <textarea id="quill-input" class="quill-textarea" placeholder="${escapeHtml(placeholder)}" ${disabled ? 'disabled' : ''}>${escapeHtml(this.inputText)}</textarea>
      <div class="quill-actions" data-options-open="${this.mobileOptionsOpen ? '1' : '0'}">
        <button type="button" class="action-pill-btn quill-mobile-toggle" id="btn-quill-options-toggle" aria-expanded="${this.mobileOptionsOpen ? 'true' : 'false'}">${this.mobileOptionsOpen ? '收起选项' : '推进选项'}</button>
        <div class="quill-options" id="quill-options">
          <label class="quill-check" title="启用剧情推进预设，先梳理人物见闻与场景方向">
            <input type="checkbox" id="chk-plan" ${this.usePlan ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
            <span>剧情推进</span>
          </label>
          <label class="quill-check" title="开局与每轮成文前增加一次选书调用；关闭后按关键词召回">
            <input type="checkbox" id="chk-lore" ${this.useLore ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
            <span>世界书选书</span>
          </label>
        </div>
        <button type="button" class="strat-btn is-seal" id="btn-submit-turn" style="padding:6px 16px;font-size:13px" ${disabled || !modelsConfigured ? 'disabled' : ''} title="${selectedCount > 0 ? `将附带 ${selectedCount} 项行动回执提交给正文 AI` : '提交本轮行止交给正文 AI'}">
          落笔推进
        </button>
      </div>
    `;

    const ta = this.deskEl.querySelector('#quill-input');
    const chkPlan = this.deskEl.querySelector('#chk-plan');
    const chkLore = this.deskEl.querySelector('#chk-lore');
    const submitBtn = this.deskEl.querySelector('#btn-submit-turn');
    const countEl = this.deskEl.querySelector('#quill-receipts-count');
    const toggleAllBtn = this.deskEl.querySelector('[data-receipt-toggle="all"]');
    const receiptsCollapseBtn = this.deskEl.querySelector('[data-receipts-collapse]');
    const optionsToggleBtn = this.deskEl.querySelector('#btn-quill-options-toggle');
    if (receiptsCollapseBtn) {
      receiptsCollapseBtn.onclick = () => {
        this.mobileReceiptsOpen = !this.mobileReceiptsOpen;
        const tray = this.deskEl.querySelector('#quill-receipts');
        if (tray) tray.dataset.mobileOpen = this.mobileReceiptsOpen ? '1' : '0';
        receiptsCollapseBtn.textContent = this.mobileReceiptsOpen ? '收起回执' : '展开回执';
        receiptsCollapseBtn.setAttribute('aria-expanded', String(this.mobileReceiptsOpen));
      };
    }
    if (optionsToggleBtn) {
      optionsToggleBtn.onclick = () => {
        this.mobileOptionsOpen = !this.mobileOptionsOpen;
        const actionsEl = this.deskEl.querySelector('.quill-actions');
        if (actionsEl) actionsEl.dataset.optionsOpen = this.mobileOptionsOpen ? '1' : '0';
        optionsToggleBtn.textContent = this.mobileOptionsOpen ? '收起选项' : '推进选项';
        optionsToggleBtn.setAttribute('aria-expanded', String(this.mobileOptionsOpen));
      };
    }

    const refreshReceiptSummary = () => {
      const nextSelected = this._getSelectedPendingReceipts(pendingReceipts);
      const n = nextSelected.length;
      if (countEl) countEl.textContent = `已附 ${n} / ${totalCount}`;
      if (toggleAllBtn) toggleAllBtn.textContent = n === totalCount ? '全不附入' : '全部附入';
      if (ta) {
        ta.placeholder = this._getQuillPlaceholder({
          inBattle,
          activeDraft,
          mode,
          modelsConfigured,
          selectedCount: n,
        });
      }
      if (submitBtn) {
        submitBtn.title = n > 0 ? `将附带 ${n} 项行动回执提交给正文 AI` : '提交本轮行止交给正文 AI';
      }
    };

    this.deskEl.querySelectorAll('[data-receipt-check]').forEach((chk) => {
      chk.onchange = () => {
        const rev = Number(chk.dataset.receiptCheck);
        if (chk.checked) this.excludedReceiptRevs.delete(rev);
        else this.excludedReceiptRevs.add(rev);
        chk.closest('.quill-receipt-item')?.classList.toggle('is-excluded', !chk.checked);
        this._syncStreamReceiptBadge(rev, chk.checked);
        refreshReceiptSummary();
      };
    });

    if (toggleAllBtn) {
      toggleAllBtn.onclick = () => {
        const allSelected = this._getSelectedPendingReceipts(pendingReceipts).length === totalCount;
        for (const entry of pendingReceipts) {
          if (allSelected) this.excludedReceiptRevs.add(entry.revision);
          else this.excludedReceiptRevs.delete(entry.revision);
          this._syncStreamReceiptBadge(entry.revision, !allSelected);
        }
        this.deskEl.querySelectorAll('[data-receipt-check]').forEach((chk) => {
          chk.checked = !allSelected;
          chk.closest('.quill-receipt-item')?.classList.toggle('is-excluded', allSelected);
        });
        refreshReceiptSummary();
      };
    }

    if (ta) {
      ta.oninput = () => {
        this.inputText = ta.value;
      };
      ta.onkeydown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !submitBtn.disabled) {
          e.preventDefault();
          submitBtn.click();
        }
      };
    }
    if (chkPlan) chkPlan.onchange = () => (this.usePlan = chkPlan.checked);
    if (chkLore) chkLore.onchange = () => (this.useLore = chkLore.checked);
    if (submitBtn) {
      submitBtn.onclick = () => {
        const selected = this._getSelectedPendingReceipts(pendingReceipts);
        const finalInput = buildTurnInput(selected, ta?.value || '');
        if (!finalInput) {
          ta?.focus();
          return;
        }
        this.onSubmitTurn?.({
          input: finalInput, receiptRevisions: selected.map(r => r.revision), plan: this.usePlan, lore: this.useLore,
        });
      };
    }
  }

  fillPrompt(text, { append = false } = {}) {
    const next = String(text || '').trim();
    if (!next) return;
    const ta = this.deskEl.querySelector('#quill-input');
    if (append && this.inputText.trim()) {
      this.inputText = `${this.inputText.trim()} ${next}`;
    } else {
      this.inputText = next;
    }
    if (ta) {
      ta.value = this.inputText;
      ta.focus();
    }
  }

  clearInput() {
    this.inputText = '';
    const ta = this.deskEl.querySelector('#quill-input');
    if (ta) ta.value = '';
  }

  updateStreamPreview(text, complete = false) {
    const body = this.streamEl.querySelector('[data-stream-preview]');
    if (!body) return;
    const follow = this.streamEl.scrollHeight - this.streamEl.clientHeight - this.streamEl.scrollTop < 48;
    body.parentElement.hidden = !text;
    body.innerHTML = this._renderStreamHtml(text);
    if (complete) body.previousElementSibling.textContent = '本回正文 · 正在自动填表';
    else {
      const countEl = this.deskEl.querySelector('[data-turn-count]');
      if (countEl) countEl.textContent = writtenCount(text);
    }
    if (follow) this.scrollToBottom();
  }

  _renderStreamHtml(text) {
    if (!text) return '';
    const display = selectedDisplay();
    const pb = readProseBeautifyConfig();
    if (display.enabled && pb.enabled) {
      return renderBeautifiedProse(text, this.displayContext || {}, { config: pb, streaming: true });
    }
    return renderSafeParagraphs(text);
  }

  scrollToBottom() {
    this.streamEl.scrollTop = this.streamEl.scrollHeight;
  }

  async _reloadSaveCgs() {
    const saveId = this.lastSaveId;
    if (!saveId) return;
    const seq = ++this._cgLoadSeq;
    try {
      const { listSaveCgs } = await import('./cg-service.mjs?v=bf7a177f');
      const list = await listSaveCgs(saveId);
      if (seq !== this._cgLoadSeq || this.lastSaveId !== saveId) return;
      const grouped = new Map();
      for (const item of list) {
        const rev = Number(item.revision) || 0;
        if (!grouped.has(rev)) grouped.set(rev, []);
        grouped.get(rev).push(item);
      }
      this._saveCgsByRev = grouped;
      this._paintAllCgSlots();
    } catch {
      // IndexedDB 不可用时静默降级
    }
  }

  _paintAllCgSlots() {
    if (!this.streamEl) return;
    this.streamEl.querySelectorAll('[data-cg-rev]').forEach((slot) => {
      const rev = Number(slot.dataset.cgRev);
      this._paintCgSlot(slot, rev);
    });
  }

  _paintCgSlot(slot, rev) {
    if (!slot?.isConnected) return;
    const busyStatus = this._cgBusyByRev.get(rev);
    const list = this._saveCgsByRev.get(rev) || [];
    const latest = list[0] || null;
    const isEditing = this._cgEditRev === rev;

    if (busyStatus) {
      slot.innerHTML = `
        <div class="chapter-cg-status">
          <span class="chapter-cg-spinner" aria-hidden="true"></span>
          <span>${escapeHtml(busyStatus.message || '正在绘制本回 CG…')}</span>
          <button type="button" class="action-pill-btn" data-cg-cancel="${rev}">取消</button>
        </div>
      `;
      slot.querySelector('[data-cg-cancel]').onclick = () => busyStatus.controller?.abort();
      return;
    }

    if (!latest) {
      slot.innerHTML = `
        <div class="chapter-cg-bar">
          <button type="button" class="action-pill-btn chapter-cg-btn" data-cg-gen="${rev}" title="使用 NovelAI 为本回正文生成剧情插画 CG">绘制本回 CG</button>
        </div>
      `;
      slot.querySelector('[data-cg-gen]').onclick = () => this._runChapterCg(rev, { priority: 'manual' });
      return;
    }

    slot.innerHTML = `
      <figure class="chapter-cg-card">
        <button type="button" class="chapter-cg-thumb" data-cg-open="${rev}" title="点击查看大图">
          <img src="${escapeHtml(latest.thumbUrl)}" alt="${escapeHtml(latest.title || '剧情 CG')}" loading="lazy">
        </button>
        <figcaption class="chapter-cg-cap">
          <div class="chapter-cg-meta">
            <strong>${escapeHtml(latest.title || `第 ${rev} 纪画卷`)}</strong>
            <span>${escapeHtml([latest.model, latest.width && latest.height ? `${latest.width}×${latest.height}` : '', list.length > 1 ? `共 ${list.length} 版` : ''].filter(Boolean).join(' · '))}</span>
          </div>
          <div class="chapter-cg-ops">
            <button type="button" class="action-pill-btn" data-cg-open="${rev}">放大</button>
            <button type="button" class="action-pill-btn" data-cg-regen="${rev}">重绘</button>
            <button type="button" class="action-pill-btn" data-cg-edit="${rev}">${isEditing ? '收起改词' : '改词再绘'}</button>
            <button type="button" class="action-pill-btn" data-cg-del="${escapeHtml(latest.id)}">删除</button>
          </div>
        </figcaption>
        ${
          isEditing
            ? `<div class="chapter-cg-editor">
                <label>场景提示词（英文 Danbooru 标签）
                  <textarea class="field-input" data-cg-scene rows="2">${escapeHtml(latest.scenePrompt || '')}</textarea>
                </label>
                <label>负向提示词（UC）
                  <textarea class="field-input" data-cg-neg rows="2">${escapeHtml(latest.negativePrompt || '')}</textarea>
                </label>
                <div class="chapter-cg-editor-actions">
                  <button type="button" class="action-pill-btn" data-cg-edit-cancel>取消</button>
                  <button type="button" class="strat-btn is-seal" data-cg-edit-submit>按修改重绘</button>
                </div>
              </div>`
            : ''
        }
      </figure>
    `;

    slot.querySelectorAll('[data-cg-open]').forEach((btn) => {
      btn.onclick = async () => {
        const [{ getCgFullImage }, { openCgLightbox }] = await Promise.all([
          import('./cg-service.mjs?v=bf7a177f'),
          import('./gallery.mjs?v=bf7a177f'),
        ]);
        const items = await Promise.all(list.map(async (item) => ({
          src: (await getCgFullImage(item.id)) || item.thumbUrl,
          title: item.title || `第 ${rev} 纪画卷`,
          subtitle: [item.location, item.model, `seed ${item.seed}`, item.scenePrompt].filter(Boolean).join(' · '),
        })));
        openCgLightbox({ items, startIndex: 0 });
      };
    });
    slot.querySelector('[data-cg-regen]').onclick = () => this._runChapterCg(rev, { priority: 'manual' });
    slot.querySelector('[data-cg-edit]').onclick = () => {
      this._cgEditRev = isEditing ? null : rev;
      this._paintCgSlot(slot, rev);
    };
    slot.querySelector('[data-cg-del]').onclick = async () => {
      if (!confirm('确定删除本回这张已生成的 CG？')) return;
      const { deleteCg } = await import('./cg-service.mjs?v=bf7a177f');
      await deleteCg(latest.id);
    };
    if (isEditing) {
      slot.querySelector('[data-cg-edit-cancel]').onclick = () => {
        this._cgEditRev = null;
        this._paintCgSlot(slot, rev);
      };
      slot.querySelector('[data-cg-edit-submit]').onclick = () => {
        const customScenePrompt = slot.querySelector('[data-cg-scene]')?.value || '';
        const customNegativePrompt = slot.querySelector('[data-cg-neg]')?.value || '';
        this._cgEditRev = null;
        this._runChapterCg(rev, {
          priority: 'manual',
          customScenePrompt,
          customNegativePrompt,
          customCharacters: latest.characters,
        });
      };
    }
  }

  async _runChapterCg(rev, { priority = 'manual', customScenePrompt = '', customNegativePrompt, customCharacters } = {}) {
    const saveId = this.lastSaveId;
    const entry = this._turnEntriesByRev.get(rev);
    if (!saveId || !entry || this._cgBusyByRev.has(rev)) return;
    const controller = new AbortController();
    const setStatus = (message) => {
      this._cgBusyByRev.set(rev, { controller, message });
      const slot = this.streamEl?.querySelector(`[data-cg-rev="${rev}"]`);
      if (slot) this._paintCgSlot(slot, rev);
    };
    setStatus('正在准备 NovelAI 生图…');
    try {
      const { generateChapterCg } = await import('./cg-service.mjs?v=bf7a177f');
      await generateChapterCg({
        saveId,
        revision: rev,
        entry,
        save: this._lastRenderArgs?.save || null,
        location: this.displayContext?.location || '',
        customScenePrompt,
        customNegativePrompt,
        customCharacters,
        priority,
        signal: controller.signal,
        onStatus: setStatus,
      });
      this.notify?.('本回 CG 已绘制完成并存入图鉴。');
    } catch (err) {
      if (priority === 'manual' || !/已取消/.test(err.message || '')) {
        this.notify?.(err.message || '绘制本回 CG 失败', { error: true });
      }
    } finally {
      this._cgBusyByRev.delete(rev);
      if (this.lastSaveId === saveId) {
        await this._reloadSaveCgs();
      }
    }
  }

  async triggerAutoChapterCg(saveId, revision) {
    if (!saveId || this.lastSaveId !== saveId) return;
    try {
      const { readNaiConfig } = await import('./nai-client.mjs?v=bf7a177f');
      const cfg = readNaiConfig();
      if (!cfg.autoGenerate || !cfg.apiKey) return;
      await this._runChapterCg(revision, { priority: 'auto' });
    } catch {
      // 自动生图失败不打断主流程
    }
  }
}

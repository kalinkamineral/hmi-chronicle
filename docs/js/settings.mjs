// 网页版通用：浏览器本地模型与 API Key 配置弹窗（仅存于本浏览器 localStorage）
// 支持一键拉取 /models 下拉选择、基址自动补全、直接测通与分阶段模型覆写

import { openPresets, readPresetSummary, selectActivePreset, importPresetFiles } from './presets.mjs?v=bf7a177f';
import { escapeHtml } from './format.mjs?v=bf7a177f';
import { probeModelList, requestModel } from './browser-model-request.mjs?v=bf7a177f';
import {
  MODEL_STAGES,
  readBrowserModelConfig,
  saveBrowserModelConfig,
  resolveModelsForEngine,
  maskKey, clearBrowserModelConfig, profileKey,
  normalizeChatEndpoint,
  deriveModelsUrl,
} from './api.mjs?v=bf7a177f';
import {
  DEFAULT_NAI_ENDPOINT,
  NAI_MODELS,
  NAI_SAMPLERS,
  NAI_NOISE_SCHEDULES,
  NAI_SIZE_PRESETS,
  isNaiV5Model,
  maskNaiKeyPreview,
  readNaiConfig,
  saveNaiConfig,
  clearNaiConfig,
} from './nai-client.mjs?v=bf7a177f';

const STAGE_DEFS = [
  { id: 'lore', label: '世界书选书', hint: '开局和每回合成文前，从目录选取相关人物与背景，留空沿用默认模型' },
  { id: 'plan', label: '剧情推进', hint: '开场与回合前梳理人物见闻与场景方向' },
  { id: 'write', label: '正文生成', hint: '流式生成主小说正文，最影响成文质感' },
  { id: 'extract', label: '填表', hint: '正文生成后自动整理好感、任务、据点易主等数据并填表，可选用更快更省的模型' },
  { id: 'world', label: '场外推演', hint: '主动触发四方政局推演时使用' },
  { id: 'mail', label: '星海书信', hint: '舰娘实时通信与主动来信，留空沿用默认模型' },
];

const stageLabel = (stage) =>
  stage === 'default' ? '默认模型' : STAGE_DEFS.find((s) => s.id === stage)?.label || stage;

const PROVIDER_PRESETS = [
  {
    id: 'deepseek',
    label: 'DeepSeek 官方',
    endpoint: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1',
    model: 'deepseek/deepseek-chat-v3-0324',
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    endpoint: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
  },
  {
    id: 'openai',
    label: 'OpenAI 兼容',
    endpoint: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
];

function validateBrowserEndpoint(raw) {
  const s = String(raw || '').trim();
  if (!s) throw new Error('请先填写接口地址');
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new Error('接口地址格式无效，请填写完整 URL（如 https://api.deepseek.com/v1）');
  }
  if (u.username || u.password) throw new Error('请将鉴权密钥填在 API Key 栏，不要写在 URL 内');
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocal)) {
    throw new Error('网页版远程接口须使用 HTTPS（仅本机回环调试允许 HTTP）');
  }
  return u.toString();
}

function buildConfigSnapshot() {
  const raw = readBrowserModelConfig();
  const resolved = resolveModelsForEngine(raw);
  const readyStages = MODEL_STAGES.filter((id) => Boolean(resolved[id] || resolved.default));
  const mapProfile = (p) => ({
    endpoint: p.endpoint || '',
    model: p.model || '',
    hasKey: Boolean(p.key),
    keyPreview: maskKey(p.key),
  });
  const stages = {};
  for (const id of MODEL_STAGES) stages[id] = mapProfile(raw.stages[id] || {});
  return {
    config: {
      default: mapProfile(raw.default),
      stages,
    },
    readyStages,
  };
}

function populateSelectOptions(selectEl, models, currentValue, { allowInherit = false, filterText = '' } = {}) {
  if (!selectEl) return;
  const kw = String(filterText || '').trim().toLowerCase();
  const filtered = kw ? models.filter((id) => id.toLowerCase().includes(kw)) : models;
  const list = [...filtered];
  if (currentValue && !list.includes(currentValue)) {
    list.unshift(currentValue);
  }

  const opts = [];
  if (allowInherit) {
    opts.push(`<option value="" ${!currentValue ? 'selected' : ''}>留空（继承默认模型）</option>`);
  } else if (!list.length) {
    opts.push('<option value="">点击右上角拉取模型，或切至手填</option>');
  }
  for (const id of list) {
    const isCustom = id === currentValue && models.length > 0 && !models.includes(id);
    const label = isCustom ? `${id}（当前已填）` : id;
    opts.push(`<option value="${escapeHtml(id)}" ${id === currentValue ? 'selected' : ''}>${escapeHtml(label)}</option>`);
  }
  selectEl.innerHTML = opts.join('');
  if (currentValue) {
    selectEl.value = currentValue;
  }
}

export async function openApiSettingsModal({ openModal, closeModal, toast, onSaved }) {
  openModal(
    '<div class="empty-state">正在读取浏览器本地配置…</div>',
    (sheet) => {
      sheet.classList.add('is-wide');
      renderSettingsSheet(sheet, buildConfigSnapshot(), { closeModal, toast, onSaved });
    }
  );
}

function renderSettingsSheet(sheet, snapshot, { closeModal, toast, onSaved }) {
  if (sheet._presetSyncHandler) {
    window.removeEventListener('hmi:presets', sheet._presetSyncHandler);
    sheet._presetSyncHandler = null;
  }
  const cfg = snapshot.config;
  const def = cfg.default;
  const nai = readNaiConfig();
  const naiHasKey = Boolean(nai.apiKey);
  const naiSizeId = NAI_SIZE_PRESETS.find((p) => p.width === nai.width && p.height === nai.height)?.id || 'custom';
  const modelsReady = snapshot.readyStages.length;
  const configuredStageCount = STAGE_DEFS.filter(
    (s) => cfg.stages?.[s.id]?.endpoint || cfg.stages?.[s.id]?.model || cfg.stages?.[s.id]?.hasKey
  ).length;

  const pulledModels = { default: [] };
  const manualMode = { default: false };
  for (const st of STAGE_DEFS) {
    pulledModels[st.id] = [];
    manualMode[st.id] = false;
  }

  sheet.innerHTML = `
    <div class="settings-head">
      <div>
        <h3>正文预设与模型设置（网页版）</h3>
        <p>密钥明文保存在此浏览器，同源网页也可读取，请勿在公用设备保存。生成时会将相关剧情和密钥直发至指定接口，换地址请重填密钥。</p>
      </div>
      <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
    </div>

    <section class="settings-preset-hero" aria-label="配置正文预设">
      <div class="settings-preset-hero-head">
        <div class="settings-preset-title-wrap">
          <span class="settings-step-tag">第一步 · 推荐必选</span>
          <strong>配置正文文风与剧情预设</strong>
        </div>
        <div class="settings-preset-actions">
          <button type="button" class="strat-btn is-seal" id="btn-import-preset-json" style="min-height:28px;padding:4px 12px;font-size:12px">导入酒馆预设文件</button>
          <input hidden type="file" id="cfg-preset-file" accept=".json,application/json" multiple>
          <button type="button" class="action-pill-btn" data-preset-stage="write" style="min-height:28px;padding:3px 10px;font-size:12px">细调条目与美化</button>
        </div>
      </div>
      <div class="settings-preset-desc">
        <span class="hmi-badge gold" id="cfg-preset-badge" style="margin-right:6px;vertical-align:1px"></span>
        <span>正文预设直接决定小说的叙事笔触、行文节奏与排版美化，也可同时选入剧情推进文件自动归类。</span>
      </div>
      <div class="settings-preset-grid">
        <div class="settings-preset-slot is-primary-slot">
          <div class="settings-preset-slot-head">
            <label for="cfg-active-write-preset">正文预设（决定主文风）</label>
            <div class="settings-preset-slot-links">
              <button type="button" class="settings-link-btn" data-preset-stage="write">打开控制台</button>
            </div>
          </div>
          <select id="cfg-active-write-preset" class="field-input"></select>
          <div class="settings-preset-slot-note" id="cfg-write-preset-note"></div>
        </div>
        <div class="settings-preset-slot">
          <div class="settings-preset-slot-head">
            <label for="cfg-active-plan-preset">剧情推进预设（可选）</label>
            <div class="settings-preset-slot-links">
              <button type="button" class="settings-link-btn" data-preset-stage="plan">管理预设</button>
              <button type="button" class="settings-link-btn" data-plan-api>独立配模型</button>
            </div>
          </div>
          <select id="cfg-active-plan-preset" class="field-input"></select>
          <div class="settings-preset-slot-note" id="cfg-plan-preset-note"></div>
        </div>
      </div>
      <div id="cfg-preset-feedback" class="settings-test-result settings-preset-feedback" style="display:none"></div>
    </section>

    <div class="settings-status-bar">
      <div>
        <span class="hmi-badge ${modelsReady ? 'good' : 'gold'}">
          ${modelsReady ? `浏览器引擎在线 · ${modelsReady} 阶段模型就绪` : '浏览器引擎在线 · 仅战略模式（未配置模型）'}
        </span>
        <span style="margin-left:8px;color:var(--text-sub)">
          全部战略、行军、演武、庄园与存档均已内置运行
        </span>
      </div>
      <button type="button" class="action-pill-btn" id="btn-clear-all-config">清空配置</button>
    </div>

    <div class="settings-presets">
      <span class="settings-preset-label">常用接口预设：</span>
      ${PROVIDER_PRESETS.map(
        (p) =>
          `<button type="button" class="action-pill-btn" data-preset-id="${escapeHtml(p.id)}" style="min-height:26px;padding:2px 9px;font-size:11.5px">${escapeHtml(p.label)}</button>`
      ).join('')}
    </div>

    <div class="settings-section">
      <div class="settings-section-head">
        <div class="settings-preset-title-wrap">
          <span class="settings-step-tag">第二步</span>
          <strong>默认模型接口（全流程通用）</strong>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="action-pill-btn" id="btn-fetch-default" style="min-height:26px;padding:2px 10px;font-size:11.5px">拉取模型</button>
          <button type="button" class="strat-btn is-primary" id="btn-test-default" style="min-height:26px;padding:3px 10px;font-size:11.5px">测试连接</button>
        </div>
      </div>

      <div class="field-group" style="margin-bottom:8px">
        <label for="cfg-def-endpoint">接口地址（填写服务商接口地址即可，请求路径会自动补全）</label>
        <input id="cfg-def-endpoint" class="field-input" placeholder="https://api.deepseek.com/v1" value="${escapeHtml(def.endpoint)}">
      </div>

      <div class="form-row" style="margin-bottom:8px">
        <div class="field-group">
          <div class="settings-label-row">
            <label for="cfg-def-model-select">模型选择</label>
            <button type="button" class="settings-link-btn" data-toggle-manual="default">手填</button>
          </div>
          <div class="settings-model-picker" data-picker="default">
            <select id="cfg-def-model-select" class="field-input"></select>
            <input id="cfg-def-model" class="field-input hidden" placeholder="输入模型名称，如 deepseek-chat" value="${escapeHtml(def.model)}">
          </div>
          <input id="cfg-def-model-filter" class="field-input settings-filter-input hidden" placeholder="筛选已拉取的模型…">
        </div>
        <div class="field-group">
          <label for="cfg-def-key">接口密钥（API Key）</label>
          <div class="settings-key-row">
            <input id="cfg-def-key" type="password" autocomplete="off" class="field-input" placeholder="${escapeHtml(def.hasKey ? `已保存：${def.keyPreview}（留空保持不变）` : 'sk-...')}">
            <button type="button" class="action-pill-btn" data-toggle-vis="cfg-def-key" style="min-height:28px;padding:2px 8px;font-size:11px">显隐</button>
          </div>
        </div>
      </div>

      ${
        def.hasKey
          ? `<label class="quill-check" style="font-size:11.5px;color:var(--text-sub)">
              <input type="checkbox" id="cfg-def-clearkey">
              <span>清除已保存的默认密钥</span>
            </label>`
          : ''
      }
      <div class="settings-hint">填好接口地址与密钥后点「拉取模型」即可下拉选择，也可切至「手填」。网页版由浏览器直接连接服务商，请使用支持网页直连的接口。</div>
      <div id="cfg-test-result" role="status" class="settings-test-result" style="display:none"></div>
    </div>

    <details class="settings-stages-details" ${configuredStageCount > 0 ? 'open' : ''}>
      <summary>
        <span>分阶段独立模型（按需选填 · 已单独指定 ${configuredStageCount} / ${STAGE_DEFS.length} 项）</span>
        <span style="font-size:11px;color:var(--text-muted);font-weight:400">展开可为选书、剧情推进、正文、填表等环节单独换模型 ▾</span>
      </summary>
      <div class="settings-stages-body">
        <div class="settings-hint" style="margin:0 0 2px">
          留空则继承上方默认配置；默认接口拉取到的模型列表会自动同步到各阶段下拉框中，也可为单个阶段填独立地址并单独拉取模型。
        </div>
        ${STAGE_DEFS.map((st) => {
          const item = cfg.stages?.[st.id] || { endpoint: '', model: '', hasKey: false, keyPreview: '' };
          return `
            <div class="settings-stage-card" data-stage-box="${st.id}">
              <div class="settings-stage-title">
                <div>${escapeHtml(st.label)} <span>· ${escapeHtml(st.hint)}</span></div>
                <div style="display:flex;gap:5px">
                  <button type="button" class="action-pill-btn" data-fetch-stage="${st.id}" style="min-height:24px;padding:1px 8px;font-size:11px">拉取模型</button>
                  <button type="button" class="action-pill-btn" data-test-stage="${st.id}" style="min-height:24px;padding:1px 8px;font-size:11px">测通</button>
                </div>
              </div>
              <div class="field-group" style="margin-bottom:6px">
                <label for="cfg-${st.id}-endpoint">接口地址（留空继承默认）</label>
                <input id="cfg-${st.id}-endpoint" class="field-input" placeholder="留空继承默认接口地址" value="${escapeHtml(item.endpoint)}">
              </div>
              <div class="form-row">
                <div class="field-group">
                  <div class="settings-label-row">
                    <label for="cfg-${st.id}-model-select">模型选择</label>
                    <button type="button" class="settings-link-btn" data-toggle-manual="${st.id}">手填</button>
                  </div>
                  <div class="settings-model-picker" data-picker="${st.id}">
                    <select id="cfg-${st.id}-model-select" class="field-input"></select>
                    <input id="cfg-${st.id}-model" class="field-input hidden" placeholder="留空继承默认模型" value="${escapeHtml(item.model)}">
                  </div>
                </div>
                <div class="field-group">
                  <label for="cfg-${st.id}-key">独立密钥</label>
                  <div class="settings-key-row">
                    <input id="cfg-${st.id}-key" type="password" autocomplete="off" class="field-input" placeholder="${escapeHtml(item.hasKey ? `已存：${item.keyPreview}` : '留空不修改')}">
                    <button type="button" class="action-pill-btn" data-toggle-vis="cfg-${st.id}-key" style="min-height:28px;padding:2px 7px;font-size:11px">显隐</button>
                  </div>
                </div>
              </div>
              ${
                item.hasKey
                  ? `<label class="quill-check" style="font-size:11px;color:var(--text-sub);margin-top:5px">
                      <input type="checkbox" id="cfg-${st.id}-clearkey">
                      <span>清除此阶段独立密钥</span>
                    </label>`
                  : ''
              }
              <div id="cfg-${st.id}-result" role="status" class="settings-test-result" style="display:none"></div>
            </div>`;
        }).join('')}
      </div>
    </details>

    <details class="settings-stages-details" id="settings-nai-details" ${naiHasKey ? 'open' : ''}>
      <summary>
        <span>NovelAI 生图 CG（V4 / V4.5 / V5 · ${naiHasKey ? '已配置密钥' : '未配置'}）</span>
        <span style="font-size:11px;color:var(--text-muted);font-weight:400">展开配置长卷生图、画风前缀与自动绘制 ▾</span>
      </summary>
      <div class="settings-stages-body">
        <div class="settings-hint" style="margin:0 0 4px">
          生图直接从浏览器发往 NovelAI 或中转接口，生成结果存于独立浏览器图库（不写入存档 JSON）。浏览器直连官方地址通常受跨域（CORS）限制，如遇连接失败请改填支持 CORS 的中转地址（自动补全 <code>/ai/generate-image</code> 并折叠角色词）。
        </div>
        <div class="settings-stage-card">
          <div class="field-group" style="margin-bottom:8px">
            <label for="cfg-nai-endpoint">NovelAI 接口地址（官方或支持 CORS 的中转地址）</label>
            <input id="cfg-nai-endpoint" class="field-input" placeholder="${escapeHtml(DEFAULT_NAI_ENDPOINT)}" value="${escapeHtml(nai.endpoint)}">
          </div>
          <div class="form-row" style="margin-bottom:8px">
            <div class="field-group">
              <label for="cfg-nai-key">NovelAI API Key（Persistent Token）</label>
              <div class="settings-key-row">
                <input id="cfg-nai-key" type="password" autocomplete="off" class="field-input" placeholder="${escapeHtml(naiHasKey ? `已保存：${maskNaiKeyPreview(nai.apiKey)}（留空保持不变）` : 'pst-...')}">
                <button type="button" class="action-pill-btn" data-toggle-vis="cfg-nai-key" style="min-height:28px;padding:2px 8px;font-size:11px">显隐</button>
              </div>
            </div>
            <div class="field-group">
              <label for="cfg-nai-model">生图模型</label>
              <select id="cfg-nai-model" class="field-input">
                ${NAI_MODELS.map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === nai.model ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}
                ${NAI_MODELS.some((m) => m.id === nai.model) ? '' : `<option value="${escapeHtml(nai.model)}" selected>${escapeHtml(nai.model)}（自定义）</option>`}
              </select>
            </div>
          </div>
          ${
            naiHasKey
              ? `<label class="quill-check" style="font-size:11.5px;color:var(--text-sub);margin-bottom:6px">
                  <input type="checkbox" id="cfg-nai-clearkey">
                  <span>清除已保存的 NovelAI 密钥</span>
                </label>`
              : ''
          }
          <div class="form-row" style="margin-bottom:8px">
            <div class="field-group">
              <label for="cfg-nai-size">画幅预设（自动对齐 64 倍数）</label>
              <select id="cfg-nai-size" class="field-input">
                ${NAI_SIZE_PRESETS.map((p) => `<option value="${p.id}" ${p.id === naiSizeId ? 'selected' : ''}>${escapeHtml(p.label)}</option>`).join('')}
                <option value="custom" ${naiSizeId === 'custom' ? 'selected' : ''}>自定义尺寸</option>
              </select>
            </div>
            <div class="field-group">
              <label>宽 × 高</label>
              <div style="display:flex;gap:6px;align-items:center">
                <input id="cfg-nai-width" type="number" min="64" max="2048" step="64" class="field-input" value="${nai.width}">
                <span>×</span>
                <input id="cfg-nai-height" type="number" min="64" max="2048" step="64" class="field-input" value="${nai.height}">
              </div>
            </div>
          </div>
          <div class="form-row" style="margin-bottom:8px">
            <div class="field-group">
              <label for="cfg-nai-sampler">采样器</label>
              <select id="cfg-nai-sampler" class="field-input">
                ${NAI_SAMPLERS.map((s) => `<option value="${s}" ${s === nai.sampler ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label for="cfg-nai-schedule">噪声计划 <small id="cfg-nai-v5-lock" style="color:var(--accent-seal)">${isNaiV5Model(nai.model) ? '（V5 已锁定 karras）' : ''}</small></label>
              <select id="cfg-nai-schedule" class="field-input" ${isNaiV5Model(nai.model) ? 'disabled' : ''}>
                ${NAI_NOISE_SCHEDULES.map((s) => `<option value="${s}" ${s === nai.noiseSchedule ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-row" style="margin-bottom:8px">
            <div class="field-group">
              <label for="cfg-nai-steps">采样步数（1–50）</label>
              <input id="cfg-nai-steps" type="number" min="1" max="50" class="field-input" value="${nai.steps}">
            </div>
            <div class="field-group">
              <label for="cfg-nai-scale">提示词引导 CFG（1–15）</label>
              <input id="cfg-nai-scale" type="number" min="1" max="15" step="0.5" class="field-input" value="${nai.scale}">
            </div>
          </div>
          <div class="field-group" style="margin-bottom:8px">
            <label for="cfg-nai-style">画风质量前缀（自动拼于场景词前）</label>
            <textarea id="cfg-nai-style" class="field-input" rows="2" style="min-height:54px;resize:vertical">${escapeHtml(nai.stylePrefix)}</textarea>
          </div>
          <div class="field-group" style="margin-bottom:8px">
            <label for="cfg-nai-negative">负向提示词（UC）</label>
            <textarea id="cfg-nai-negative" class="field-input" rows="2" style="min-height:54px;resize:vertical">${escapeHtml(nai.negativePrompt)}</textarea>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:8px">
            <label class="quill-check" style="font-size:12px;color:var(--text-main)">
              <input type="checkbox" id="cfg-nai-llm" ${nai.useLlmPrompt ? 'checked' : ''}>
              <span>优先用剧情/默认模型写分镜词（无配置或失败自动降级）</span>
            </label>
            <label class="quill-check" style="font-size:12px;color:var(--text-main)">
              <input type="checkbox" id="cfg-nai-auto" ${nai.autoGenerate ? 'checked' : ''}>
              <span>每回正文落档后自动后台绘制 CG</span>
            </label>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="action-pill-btn" id="btn-nai-preview" style="min-height:26px;padding:2px 10px;font-size:11.5px">拼词与协议预览（不扣费）</button>
            <button type="button" class="action-pill-btn" id="btn-nai-clear" style="min-height:26px;padding:2px 10px;font-size:11.5px">重置 NAI 配置</button>
          </div>
          <div id="cfg-nai-result" role="status" class="settings-test-result" style="display:none;white-space:pre-wrap"></div>
        </div>
      </div>
    </details>

    <div class="settings-footer">
      <span style="font-size:12px;color:var(--text-sub)">保存后立即生效，无需重启服务</span>
      <div style="display:flex;gap:8px">
        <button type="button" class="action-pill-btn" data-close-modal>取消</button>
        <button type="button" class="strat-btn is-seal" id="btn-save-config" style="padding:6px 16px">保存配置</button>
      </div>
    </div>
  `;

  sheet.querySelectorAll('[data-preset-stage]').forEach((btn) => {
    btn.onclick = () => openPresets(btn.dataset.presetStage);
  });
  sheet.querySelector('[data-plan-api]').onclick = () => {
    sheet.querySelector('.settings-stages-details').open = true;
    sheet.querySelector('[data-stage-box="plan"]').scrollIntoView({ block: 'center' });
    sheet.querySelector('#cfg-plan-endpoint').focus({ preventScroll: true });
  };

  const writePresetSelect = sheet.querySelector('#cfg-active-write-preset');
  const planPresetSelect = sheet.querySelector('#cfg-active-plan-preset');
  const presetBadgeEl = sheet.querySelector('#cfg-preset-badge');
  const writeNoteEl = sheet.querySelector('#cfg-write-preset-note');
  const planNoteEl = sheet.querySelector('#cfg-plan-preset-note');
  const presetFeedbackEl = sheet.querySelector('#cfg-preset-feedback');
  const showPresetFeedback = (msg, ok) => {
    if (!presetFeedbackEl) return;
    presetFeedbackEl.style.display = 'block';
    presetFeedbackEl.className = `settings-test-result settings-preset-feedback ${ok ? 'is-ok' : 'is-err'}`;
    presetFeedbackEl.textContent = msg;
  };
  const refreshPresetHero = () => {
    if (!sheet.isConnected) {
      if (sheet._presetSyncHandler) {
        window.removeEventListener('hmi:presets', sheet._presetSyncHandler);
        sheet._presetSyncHandler = null;
      }
      return;
    }
    const summary = readPresetSummary();
    if (presetBadgeEl) {
      presetBadgeEl.className = `hmi-badge ${summary.activeWrite ? 'good' : 'gold'}`;
      presetBadgeEl.textContent = summary.activeWrite
        ? `已启用预设：${summary.activeWrite}`
        : '当前为内置基础文风 · 建议选择预设';
    }
    if (writePresetSelect) {
      writePresetSelect.innerHTML = [
        `<option value="" ${!summary.activeWrite ? 'selected' : ''}>内置默认正文（建议导入自定义预设）</option>`,
        ...summary.writeList.map(
          (name) =>
            `<option value="${escapeHtml(name)}" ${name === summary.activeWrite ? 'selected' : ''}>${escapeHtml(name)}</option>`
        ),
      ].join('');
      writePresetSelect.value = summary.activeWrite;
    }
    if (planPresetSelect) {
      planPresetSelect.innerHTML = [
        `<option value="" ${!summary.activePlan ? 'selected' : ''}>内置剧情梳理</option>`,
        ...summary.planList.map(
          (name) =>
            `<option value="${escapeHtml(name)}" ${name === summary.activePlan ? 'selected' : ''}>${escapeHtml(name)}</option>`
        ),
      ].join('');
      planPresetSelect.value = summary.activePlan;
    }
    if (writeNoteEl) {
      writeNoteEl.textContent = summary.writeList.length
        ? `已导入 ${summary.writeList.length} 套正文预设，切换后无需额外保存即刻生效`
        : '尚未导入自定义正文预设，点击上方「导入酒馆预设文件」即可载入';
    }
    if (planNoteEl) {
      planNoteEl.textContent = summary.planList.length
        ? `已导入 ${summary.planList.length} 套剧情推进预设，开启长卷底部「剧情推进」后生效`
        : '未导入时使用内置梳理提示词，可按需导入推进预设';
    }
  };
  sheet._presetSyncHandler = refreshPresetHero;
  window.addEventListener('hmi:presets', refreshPresetHero);
  refreshPresetHero();

  if (writePresetSelect) {
    writePresetSelect.onchange = () => {
      selectActivePreset('write', writePresetSelect.value);
      showPresetFeedback(
        writePresetSelect.value ? `已切换正文预设为「${writePresetSelect.value}」` : '已切回内置默认正文',
        true
      );
    };
  }
  if (planPresetSelect) {
    planPresetSelect.onchange = () => {
      selectActivePreset('plan', planPresetSelect.value);
      showPresetFeedback(
        planPresetSelect.value ? `已切换剧情推进预设为「${planPresetSelect.value}」` : '已切回内置剧情梳理',
        true
      );
    };
  }
  const presetFileInput = sheet.querySelector('#cfg-preset-file');
  const importPresetBtn = sheet.querySelector('#btn-import-preset-json');
  if (importPresetBtn && presetFileInput) {
    importPresetBtn.onclick = () => presetFileInput.click();
    presetFileInput.onchange = async () => {
      try {
        const res = await importPresetFiles(presetFileInput.files);
        if (res) showPresetFeedback(res.message, true);
      } catch (err) {
        showPresetFeedback(`导入预设失败：${err.message || err}`, false);
      } finally {
        presetFileInput.value = '';
      }
    };
  }

  const resultFor = stage => sheet.querySelector(stage === 'default' ? '#cfg-test-result' : `#cfg-${stage}-result`);
  const showTestResult = (msg, ok, stage = 'default') => {
    const resultEl = resultFor(stage);
    resultEl.style.display = 'block';
    resultEl.className = `settings-test-result ${ok == null ? '' : ok ? 'is-ok' : 'is-err'}`;
    resultEl.textContent = msg;
  };

  const prefixOf = (stage) => (stage === 'default' ? 'def' : stage);

  const inheritsEndpoint = stage => !sheet.querySelector(`#cfg-${stage}-endpoint`).value.trim();
  const modelsFor = stage => pulledModels[stage].length || stage === 'default' || !inheritsEndpoint(stage)
    ? pulledModels[stage] : pulledModels.default;

  const getModelValue = (stage) => {
    const p = prefixOf(stage);
    const inp = sheet.querySelector(`#cfg-${p}-model`);
    const sel = sheet.querySelector(`#cfg-${p}-model-select`);
    const inpVal = String(inp?.value ?? '').trim();
    const selVal = String(sel?.value ?? '').trim();
    if (manualMode[stage]) return inpVal;
    return selVal || inpVal;
  };

  const setModelValue = (stage, value) => {
    const p = prefixOf(stage);
    const inp = sheet.querySelector(`#cfg-${p}-model`);
    const sel = sheet.querySelector(`#cfg-${p}-model-select`);
    if (inp) inp.value = value;
    if (sel) {
      const list = modelsFor(stage);
      const filterText = stage === 'default' ? sheet.querySelector('#cfg-def-model-filter')?.value || '' : '';
      populateSelectOptions(sel, list, value, {
        allowInherit: stage !== 'default',
        filterText,
      });
    }
  };

  const syncPickerMode = (stage) => {
    const p = prefixOf(stage);
    const sel = sheet.querySelector(`#cfg-${p}-model-select`);
    const inp = sheet.querySelector(`#cfg-${p}-model`);
    const btn = sheet.querySelector(`[data-toggle-manual="${stage}"]`);
    const filterEl = stage === 'default' ? sheet.querySelector('#cfg-def-model-filter') : null;
    const isManual = manualMode[stage];
    if (sel) sel.classList.toggle('hidden', isManual);
    if (inp) inp.classList.toggle('hidden', !isManual);
    if (btn) btn.textContent = isManual ? '切回下拉' : '手填';
    if (filterEl) {
      filterEl.classList.toggle('hidden', isManual || pulledModels.default.length <= 12);
    }
  };

  populateSelectOptions(sheet.querySelector('#cfg-def-model-select'), [], def.model, { allowInherit: false });
  for (const st of STAGE_DEFS) {
    const cur = cfg.stages?.[st.id]?.model || '';
    populateSelectOptions(sheet.querySelector(`#cfg-${st.id}-model-select`), [], cur, { allowInherit: true });
  }
  for (const stage of ['default', ...STAGE_DEFS.map((s) => s.id)]) {
    const p = prefixOf(stage);
    const sel = sheet.querySelector(`#cfg-${p}-model-select`);
    const inp = sheet.querySelector(`#cfg-${p}-model`);
    if (sel && inp) {
      sel.onchange = () => {
        inp.value = sel.value;
      };
      inp.oninput = () => {
        const list = modelsFor(stage);
        populateSelectOptions(sel, list, inp.value.trim(), { allowInherit: stage !== 'default' });
      };
    }
    syncPickerMode(stage);
  }

  const defFilterEl = sheet.querySelector('#cfg-def-model-filter');
  if (defFilterEl) {
    defFilterEl.oninput = () => {
      const cur = getModelValue('default');
      populateSelectOptions(sheet.querySelector('#cfg-def-model-select'), pulledModels.default, cur, {
        allowInherit: false,
        filterText: defFilterEl.value,
      });
    };
  }

  const resolveLiveCredentials = (stage) => {
    const p = prefixOf(stage);
    const rawCfg = readBrowserModelConfig();
    const epInput = (sheet.querySelector(`#cfg-${p}-endpoint`)?.value || '').trim();
    const defEpInput = (sheet.querySelector('#cfg-def-endpoint')?.value || '').trim();
    const keyInput = (sheet.querySelector(`#cfg-${p}-key`)?.value || '').trim();
    const defKeyInput = (sheet.querySelector('#cfg-def-key')?.value || '').trim();
    const clearDef = Boolean(sheet.querySelector('#cfg-def-clearkey')?.checked);
    const clearSt = stage !== 'default' && Boolean(sheet.querySelector(`#cfg-${p}-clearkey`)?.checked);

    const endpoint = stage === 'default' ? epInput : epInput || defEpInput;
    validateBrowserEndpoint(endpoint);
    const defKey = profileKey(rawCfg.default, defEpInput, defKeyInput, clearDef);
    const prev = rawCfg.stages[stage];
    const key = stage === 'default' ? defKey :
      profileKey({ ...prev, endpoint: prev.endpoint || rawCfg.default.endpoint }, endpoint, keyInput, clearSt) ||
      profileKey({ endpoint: defEpInput, key: defKey }, endpoint);
    const model = getModelValue(stage) || (stage !== 'default' ? getModelValue('default') : '');
    return { endpoint, key, model };
  };

  // 同一组设置一次只发出一个请求。更换地址、密钥或关闭窗口后，旧结果不能覆盖新配置。
  const pending = new Map();
  const observer = new MutationObserver(() => {
    if (sheet.contains(fetchDefBtn)) return;
    for (const controller of pending.values()) controller.abort();
    pending.clear();
    observer.disconnect();
  });
  const resetList = stage => {
    pending.get(stage)?.abort();
    pending.delete(stage);
    const current = getModelValue(stage);
    pulledModels[stage] = [];
    if (stage === 'default') defFilterEl.value = '';
    setModelValue(stage, current);
    syncPickerMode(stage);
    resultFor(stage).style.display = 'none';
  };
  for (const stage of ['default', ...MODEL_STAGES]) {
    const p = prefixOf(stage);
    const invalidate = () => {
      resetList(stage);
      if (stage === 'default') {
        for (const id of MODEL_STAGES) if (inheritsEndpoint(id)) resetList(id);
      }
    };
    for (const field of ['endpoint', 'key', 'clearkey']) {
      sheet.querySelector(`#cfg-${p}-${field}`)?.addEventListener('input', invalidate);
    }
  }

  const offerProbe = (stage, url) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action-pill-btn';
    button.textContent = '不带密钥检查连接';
    resultFor(stage).append(document.createElement('br'), button);
    button.onclick = async () => {
      const controller = new AbortController();
      pending.set(stage, controller);
      const timer = setTimeout(() => controller.abort(), 8000);
      showTestResult('正在检查不带密钥的请求…', null, stage);
      try {
        const message = await probeModelList(url, controller.signal);
        if (pending.get(stage) === controller) showTestResult(message, false, stage);
      } catch (err) {
        if (pending.get(stage) === controller) showTestResult(err.message, false, stage);
      } finally {
        clearTimeout(timer);
        if (pending.get(stage) === controller) pending.delete(stage);
      }
    };
  };

  const checkService = async (stage, list) => {
    const pull = stage === 'default' ? fetchDefBtn : sheet.querySelector(`[data-fetch-stage="${stage}"]`);
    const test = stage === 'default' ? testDefaultBtn : sheet.querySelector(`[data-test-stage="${stage}"]`);
    const controller = new AbortController();
    pending.get(stage)?.abort();
    pending.set(stage, controller);
    pull.disabled = test.disabled = true;
    const button = list ? pull : test;
    const oldLabel = button.textContent;
    button.textContent = list ? '拉取中…' : '测试中…';
    try {
      const { endpoint, key, model } = resolveLiveCredentials(stage);
      if (!list && !model) throw Error('请先选择或填写模型名称');
      const url = list ? deriveModelsUrl(endpoint) : normalizeChatEndpoint(endpoint);
      const label = list ? '拉取模型' : '连接测试';
      showTestResult(list ? '正在拉取可用模型列表…' : `正在测试「${stageLabel(stage)}」接口连通性…`, null, stage);
      const t0 = performance.now();
      const { data, status } = await requestModel(url, {
        label, key, timeoutMs: list ? 15000 : 25000, cancel: controller.signal,
        onRetry: () => showTestResult('未能读取模型列表，正在重试一次…', null, stage),
        body: list ? undefined : JSON.stringify({
          model, messages: [{ role: 'user', content: '请仅回复 OK' }], max_tokens: 16, temperature: 0,
        }),
      });
      if (controller.signal.aborted) return;
      const ms = Math.round(performance.now() - t0);
      if (!list) {
        const reply = String(data?.choices?.[0]?.message?.content || '').trim();
        if (!reply) throw Error('未收到模型正文');
        showTestResult(`测通成功（HTTP ${status} · ${ms}ms），模型回复「${reply.slice(0, 60)}」`, true, stage);
        return;
      }
      const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
      const models = [...new Set(rawList.map(m => typeof m === 'string' ? m : m?.id).filter(id => typeof id === 'string' && id))].sort();
      if (!models.length) throw Error('接口未返回模型列表，可点击「手填」手动输入模型名');
      const current = getModelValue(stage);
      pulledModels[stage] = models;
      manualMode[stage] = false;
      setModelValue(stage, current || (stage === 'default' ? models[0] : ''));
      syncPickerMode(stage);
      if (stage === 'default') {
        for (const id of MODEL_STAGES) {
          if (inheritsEndpoint(id) && !pulledModels[id].length) setModelValue(id, getModelValue(id));
        }
      }
      showTestResult(`已拉取 ${models.length} 个模型（${ms}ms）`, true, stage);
    } catch (err) {
      if (controller.signal.aborted) return;
      showTestResult(err.message, false, stage);
      if (err.probeUrl) offerProbe(stage, err.probeUrl);
    } finally {
      pending.delete(stage);
      pull.disabled = test.disabled = false;
      button.textContent = oldLabel;
    }
  };

  sheet.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.onclick = closeModal;
  });

  sheet.querySelectorAll('[data-toggle-vis]').forEach((btn) => {
    btn.onclick = () => {
      const inp = sheet.querySelector(`#${btn.dataset.toggleVis}`);
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
    };
  });

  sheet.querySelectorAll('[data-toggle-manual]').forEach((btn) => {
    btn.onclick = () => {
      const stage = btn.dataset.toggleManual;
      const cur = getModelValue(stage);
      manualMode[stage] = !manualMode[stage];
      setModelValue(stage, cur);
      syncPickerMode(stage);
    };
  });

  sheet.querySelectorAll('[data-preset-id]').forEach((btn) => {
    btn.onclick = () => {
      const preset = PROVIDER_PRESETS.find((p) => p.id === btn.dataset.presetId);
      if (!preset) return;
      const epEl = sheet.querySelector('#cfg-def-endpoint');
      if (epEl.value !== preset.endpoint) sheet.querySelector('#cfg-def-key').value = '';
      epEl.value = preset.endpoint;
      epEl.dispatchEvent(new Event('input'));
      if (preset.model) setModelValue('default', preset.model);
      toast(`已填入「${preset.label}」地址，填写 Key 后点「拉取模型」或「测试连接」。`);
    };
  });

  const fetchDefBtn = sheet.querySelector('#btn-fetch-default');
  observer.observe(sheet, { childList: true });
  fetchDefBtn.onclick = () => checkService('default', true);
  sheet.querySelectorAll('[data-fetch-stage]').forEach((btn) => {
    btn.onclick = () => checkService(btn.dataset.fetchStage, true);
  });

  const testDefaultBtn = sheet.querySelector('#btn-test-default');
  if (testDefaultBtn) testDefaultBtn.onclick = () => checkService('default', false);
  sheet.querySelectorAll('[data-test-stage]').forEach((btn) => {
    btn.onclick = () => checkService(btn.dataset.testStage, false);
  });

  const clearAllBtn = sheet.querySelector('#btn-clear-all-config');
  if (clearAllBtn) {
    clearAllBtn.onclick = async () => {
      try { clearBrowserModelConfig(); }
      catch (err) { showTestResult(err.message, false); return; }
      toast('已清空本浏览器保存的模型与 API Key 配置。');
      renderSettingsSheet(sheet, buildConfigSnapshot(), { closeModal, toast, onSaved });
      await onSaved?.();
    };
  }

  const naiResultEl = sheet.querySelector('#cfg-nai-result');
  const showNaiResult = (msg, ok) => {
    if (!naiResultEl) return;
    naiResultEl.style.display = 'block';
    naiResultEl.className = `settings-test-result ${ok == null ? '' : ok ? 'is-ok' : 'is-err'}`;
    naiResultEl.textContent = msg;
  };
  const naiModelEl = sheet.querySelector('#cfg-nai-model');
  const naiScheduleEl = sheet.querySelector('#cfg-nai-schedule');
  const naiV5LockEl = sheet.querySelector('#cfg-nai-v5-lock');
  const syncNaiV5Schedule = () => {
    const isV5 = isNaiV5Model(naiModelEl?.value);
    if (naiScheduleEl) {
      if (isV5) naiScheduleEl.value = 'karras';
      naiScheduleEl.disabled = isV5;
    }
    if (naiV5LockEl) naiV5LockEl.textContent = isV5 ? '（V5 已锁定 karras）' : '';
  };
  naiModelEl?.addEventListener('change', syncNaiV5Schedule);
  const naiSizeEl = sheet.querySelector('#cfg-nai-size');
  const naiWidthEl = sheet.querySelector('#cfg-nai-width');
  const naiHeightEl = sheet.querySelector('#cfg-nai-height');
  naiSizeEl?.addEventListener('change', () => {
    const found = NAI_SIZE_PRESETS.find((p) => p.id === naiSizeEl.value);
    if (found && naiWidthEl && naiHeightEl) {
      naiWidthEl.value = String(found.width);
      naiHeightEl.value = String(found.height);
    }
  });
  const collectNaiForm = () => ({
    endpoint: (sheet.querySelector('#cfg-nai-endpoint')?.value || '').trim() || DEFAULT_NAI_ENDPOINT,
    apiKey: (sheet.querySelector('#cfg-nai-key')?.value || '').trim(),
    clearKey: Boolean(sheet.querySelector('#cfg-nai-clearkey')?.checked),
    model: naiModelEl?.value || 'nai-diffusion-4-5-full',
    width: Number(naiWidthEl?.value || 1216),
    height: Number(naiHeightEl?.value || 832),
    steps: Number(sheet.querySelector('#cfg-nai-steps')?.value || 28),
    scale: Number(sheet.querySelector('#cfg-nai-scale')?.value || 5.5),
    sampler: sheet.querySelector('#cfg-nai-sampler')?.value || 'k_euler_ancestral',
    noiseSchedule: naiScheduleEl?.value || 'karras',
    stylePrefix: sheet.querySelector('#cfg-nai-style')?.value ?? '',
    negativePrompt: sheet.querySelector('#cfg-nai-negative')?.value ?? '',
    useLlmPrompt: Boolean(sheet.querySelector('#cfg-nai-llm')?.checked),
    autoGenerate: Boolean(sheet.querySelector('#cfg-nai-auto')?.checked),
  });
  sheet.querySelector('#btn-nai-preview')?.addEventListener('click', async () => {
    try {
      const draftCfg = collectNaiForm();
      const { previewNaiPrompt } = await import('./cg-service.mjs?v=bf7a177f');
      const preview = previewNaiPrompt({
        body: '暮色沉入瓜州城垛，张长春按刀立于灯火通明的议事堂，曹海圻在案前展开新绘海图。',
        location: '瓜州',
        config: draftCfg,
      });
      showNaiResult(
        [
          `目标地址：${preview.endpoint}（${preview.relay ? '中转模式 · 已自动折叠角色词' : '官方直连模式'}）`,
          `模型与调度：${preview.model} / noise_schedule=${preview.noiseSchedule}`,
          `识别人物：${preview.characters.map((c) => c.name).join('、') || '无'}`,
          `正向提示词：${preview.baseCaption}`,
          ...preview.characters.map((c, i) => `角色 ${i + 1}（${c.name}）：${c.prompt}`),
        ].join('\n'),
        true
      );
    } catch (err) {
      showNaiResult(err.message || '预览失败', false);
    }
  });
  sheet.querySelector('#btn-nai-clear')?.addEventListener('click', () => {
    clearNaiConfig();
    toast('已重置 NovelAI 生图配置。');
    renderSettingsSheet(sheet, buildConfigSnapshot(), { closeModal, toast, onSaved });
  });

  const saveBtn = sheet.querySelector('#btn-save-config');
  if (saveBtn) {
    saveBtn.onclick = async () => {
      const defEndpoint = (sheet.querySelector('#cfg-def-endpoint')?.value || '').trim();
      const stages = {};
      try {
        if (defEndpoint) validateBrowserEndpoint(defEndpoint);
        for (const st of STAGE_DEFS) {
          const ep = (sheet.querySelector(`#cfg-${st.id}-endpoint`)?.value || '').trim();
          if (ep) validateBrowserEndpoint(ep);
          stages[st.id] = {
            endpoint: ep,
            model: getModelValue(st.id),
            key: (sheet.querySelector(`#cfg-${st.id}-key`)?.value || '').trim(),
            clearKey: Boolean(sheet.querySelector(`#cfg-${st.id}-clearkey`)?.checked),
          };
        }
        saveBrowserModelConfig({
          default: { endpoint: defEndpoint, model: getModelValue('default'),
            key: sheet.querySelector('#cfg-def-key').value.trim(),
            clearKey: sheet.querySelector('#cfg-def-clearkey')?.checked },
          stages,
        });
        saveNaiConfig(collectNaiForm());
      } catch (err) {
        if (/NovelAI/i.test(err.message || '')) {
          sheet.querySelector('#settings-nai-details').open = true;
          showNaiResult(err.message, false);
        } else {
          showTestResult(err.message, false);
        }
        return;
      }
      const snap = buildConfigSnapshot();
      toast(
        snap.readyStages.length
          ? `配置已保存至浏览器本地存储（${snap.readyStages.length} 阶段模型就绪）。`
          : '配置已保存至浏览器本地存储。'
      );
      await onSaved?.();
      closeModal();
    };
  }
}

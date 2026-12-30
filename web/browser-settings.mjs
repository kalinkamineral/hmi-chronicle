// 网页版通用：浏览器本地模型与 API Key 配置弹窗（仅存于本浏览器 localStorage）
// 支持一键拉取 /models 下拉选择、基址自动补全、直接测通与分阶段模型覆写

import { openPresets } from './presets.mjs';
import { escapeHtml } from './format.mjs';
import {
  MODEL_STAGES,
  readBrowserModelConfig,
  saveBrowserModelConfig,
  resolveModelsForEngine,
  maskKey, clearBrowserModelConfig, profileKey,
  normalizeChatEndpoint,
  deriveModelsUrl,
} from './api.mjs';

const STAGE_DEFS = [
  { id: 'lore', label: '世界书 Agent（lore）', hint: '开局和每回合成文前，从目录选取相关人物与背景。留空沿用默认模型。' },
  { id: 'plan', label: '剧情推进（plan）', hint: '开场与回合前梳理人物见闻与场景方向' },
  { id: 'write', label: '正文执笔（write）', hint: '流式生成主小说正文（最影响文风）' },
  { id: 'extract', label: '事实提取（extract）', hint: '从正文提取好感、任务、易主等结构化提案，可用更快更省模型' },
  { id: 'world', label: '场外推演（world）', hint: '玩家主动触发四方政局推演时使用' },
  { id: 'mail', label: '星海书信（mail）', hint: 'NEOFORCE 舰娘实时通信与主动来信；留空沿用默认模型。' },
];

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

function formatFetchError(err, actionLabel) {
  if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
    return `${actionLabel}超时，请检查网络或上游接口响应速度。`;
  }
  if (err?.name === 'TypeError') {
    return `${actionLabel}被浏览器拦截（常见原因：上游接口未开放 CORS 跨域响应头，或网络不可达）。请使用支持浏览器直连的接口。`;
  }
  return err?.message || `${actionLabel}失败`;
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
    opts.push('<option value="">拉取模型或手填模型 ID</option>');
  }
  for (const id of list) {
    const isCustom = !models.includes(id) && models.length > 0;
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
  const cfg = snapshot.config;
  const def = cfg.default;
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
        <h3>模型与 API Key 设置（网页版）</h3>
        <p>密钥明文保存在此浏览器，同源网页也可读取，请勿在公用设备保存。生成时会将相关剧情和密钥直发至指定接口，换地址请重填密钥。</p>
      </div>
      <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
    </div>

    <div class="preset-links">
      <button class="action-pill-btn" data-preset-stage="write">正文预设 · 酒馆 JSON</button>
      <button class="action-pill-btn" data-preset-stage="plan">剧情推进预设</button>
      <button class="action-pill-btn" data-plan-api>配置剧情推进 API</button>
    </div>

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
        <strong>默认模型接口（全阶段通用）</strong>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="action-pill-btn" id="btn-fetch-default" style="min-height:26px;padding:2px 10px;font-size:11.5px">拉取模型</button>
          <button type="button" class="strat-btn is-primary" id="btn-test-default" style="min-height:26px;padding:3px 10px;font-size:11.5px">测试连接</button>
        </div>
      </div>

      <div class="field-group" style="margin-bottom:8px">
        <label for="cfg-def-endpoint">接口地址（支持 <code>.../v1</code> 基址或完整 <code>/chat/completions</code>，调用时自动补全）</label>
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
            <input id="cfg-def-model" class="field-input hidden" placeholder="输入模型 ID，如 deepseek-chat" value="${escapeHtml(def.model)}">
          </div>
          <input id="cfg-def-model-filter" class="field-input settings-filter-input hidden" placeholder="筛选已拉取的模型…">
          <div class="settings-model-meta" id="cfg-def-model-meta"></div>
        </div>
        <div class="field-group">
          <label for="cfg-def-key">API Key</label>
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
              <span>清除已保存的默认 API Key</span>
            </label>`
          : ''
      }
      <div class="settings-hint">填好接口地址与 API Key 后点「拉取模型」或切至「手填」；网页版由浏览器直连，上游接口需允许 CORS 跨域响应头。</div>
      <div id="cfg-test-result" class="settings-test-result" style="display:none"></div>
    </div>

    <details class="settings-stages-details" ${configuredStageCount > 0 ? 'open' : ''}>
      <summary>
        <span>分阶段模型覆写（可选 · 已配置 ${configuredStageCount} / ${STAGE_DEFS.length} 项）</span>
        <span style="font-size:11px;color:var(--text-muted);font-weight:400">展开为选书/剧情推进/正文/提取/场外/书信单独选模型或换接口 ▾</span>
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
                  <label for="cfg-${st.id}-key">独立 API Key</label>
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
                      <span>清除此阶段独立 Key</span>
                    </label>`
                  : ''
              }
            </div>`;
        }).join('')}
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

  const resultEl = sheet.querySelector('#cfg-test-result');
  const showTestResult = (msg, ok) => {
    if (!resultEl) return;
    resultEl.style.display = 'block';
    resultEl.className = `settings-test-result ${ok ? 'is-ok' : 'is-err'}`;
    resultEl.textContent = msg;
  };

  const prefixOf = (stage) => (stage === 'default' ? 'def' : stage);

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
      const list = pulledModels[stage].length ? pulledModels[stage] : pulledModels.default;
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
        const list = pulledModels[stage].length ? pulledModels[stage] : pulledModels.default;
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
    const defKey = profileKey(rawCfg.default, defEpInput, defKeyInput, clearDef);
    const prev = rawCfg.stages[stage];
    const key = stage === 'default' ? defKey :
      profileKey({ ...prev, endpoint: prev.endpoint || rawCfg.default.endpoint }, endpoint, keyInput, clearSt) ||
      profileKey({ endpoint: defEpInput, key: defKey }, endpoint);
    const model = getModelValue(stage) || (stage !== 'default' ? getModelValue('default') : '');
    return { endpoint, key, model };
  };

  const defMetaEl = sheet.querySelector('#cfg-def-model-meta');
  const fetchModelsForStage = async (stage, { silent = false } = {}) => {
    const btn =
      stage === 'default'
        ? sheet.querySelector('#btn-fetch-default')
        : sheet.querySelector(`[data-fetch-stage="${stage}"]`);
    const oldLabel = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = '拉取中…';
    }
    if (stage === 'default' && defMetaEl) {
      defMetaEl.textContent = '正在从 /models 拉取可用模型…';
    }
    try {
      const { endpoint, key } = resolveLiveCredentials(stage);
      const safeEndpoint = validateBrowserEndpoint(endpoint);
      const modelsUrl = deriveModelsUrl(safeEndpoint);
      if (!modelsUrl) throw new Error('无法推导 /models 地址');
      const headers = {};
      if (key) headers.authorization = `Bearer ${key}`;
      const t0 = performance.now();
      const res = await fetch(modelsUrl, {
        redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', method: 'GET',
        headers,
        signal: AbortSignal.timeout(15000),
      });
      const ms = Math.round(performance.now() - t0);
      if (!res.ok) throw new Error(`拉取模型失败：HTTP ${res.status}`);
      const json = await res.json();
      const rawList = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : [];
      const models = [...new Set(rawList.map((m) => (typeof m === 'string' ? m : m?.id)).filter(id => typeof id === 'string' && id))].sort();
      if (!models.length) throw new Error('接口未返回模型列表，可点击「手填」手动输入模型名');

      pulledModels[stage] = models;
      manualMode[stage] = false;
      const curVal = getModelValue(stage) || (stage === 'default' ? models[0] || '' : '');
      setModelValue(stage, curVal);
      syncPickerMode(stage);

      if (stage === 'default') {
        if (defMetaEl) {
          defMetaEl.textContent = `已拉取 ${models.length} 个可用模型（${ms}ms），已同步至各阶段下拉框`;
        }
        for (const st of STAGE_DEFS) {
          const stEp = (sheet.querySelector(`#cfg-${st.id}-endpoint`)?.value || '').trim();
          if (!stEp && !pulledModels[st.id].length) {
            const stCur = getModelValue(st.id);
            populateSelectOptions(sheet.querySelector(`#cfg-${st.id}-model-select`), models, stCur, {
              allowInherit: true,
            });
          }
        }
      }
      if (!silent) {
        showTestResult(`已拉取 ${models.length} 个模型（${ms}ms），来源：${modelsUrl}`, true);
      }
      return true;
    } catch (err) {
      const msg = formatFetchError(err, '拉取模型');
      if (stage === 'default' && defMetaEl) defMetaEl.textContent = msg;
      if (!silent) showTestResult(msg, false);
      return false;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = oldLabel || '拉取模型';
      }
    }
  };

  const runTest = async (stage) => {
    showTestResult(`正在测试 ${stage === 'default' ? '默认模型' : stage} 接口连通性…`, true);
    try {
      const { endpoint, key, model } = resolveLiveCredentials(stage);
      const safeEndpoint = validateBrowserEndpoint(endpoint);
      if (!model) throw new Error('请先选择或填写模型 ID');
      const chatUrl = normalizeChatEndpoint(safeEndpoint);
      const headers = { 'content-type': 'application/json' };
      if (key) headers.authorization = `Bearer ${key}`;
      const t0 = performance.now();
      const res = await fetch(chatUrl, {
        redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: '请仅回复 OK' }],
          max_tokens: 16,
          temperature: 0,
        }),
        signal: AbortSignal.timeout(25000),
      });
      const ms = Math.round(performance.now() - t0);
      if (!res.ok) {
        let detail = '';
        try {
          const errJson = await res.json();
          detail = errJson?.error?.message || errJson?.message || '';
        } catch {
          detail = '';
        }
        throw new Error(`HTTP ${res.status}${detail ? `：${detail}` : ''}`);
      }
      const data = await res.json();
      const reply = String(data?.choices?.[0]?.message?.content || '').trim();
      if (!reply) throw Error('未收到模型正文');
      showTestResult(`测通成功（HTTP ${res.status} · ${ms}ms）：模型回复「${reply.slice(0, 60)}」`, true);
    } catch (err) {
      showTestResult(formatFetchError(err, '连接测试'), false);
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
      if (preset.model) setModelValue('default', preset.model);
      toast(`已填入「${preset.label}」地址，填写 Key 后点「拉取模型」或「测试连接」。`);
    };
  });

  const fetchDefBtn = sheet.querySelector('#btn-fetch-default');
  if (fetchDefBtn) fetchDefBtn.onclick = () => fetchModelsForStage('default', { silent: false });
  sheet.querySelectorAll('[data-fetch-stage]').forEach((btn) => {
    btn.onclick = () => fetchModelsForStage(btn.dataset.fetchStage, { silent: false });
  });

  const testDefaultBtn = sheet.querySelector('#btn-test-default');
  if (testDefaultBtn) testDefaultBtn.onclick = () => runTest('default');
  sheet.querySelectorAll('[data-test-stage]').forEach((btn) => {
    btn.onclick = () => runTest(btn.dataset.testStage);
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
      } catch (err) {
        showTestResult(err.message, false);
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

// 主菜单与全局通用：本地模型与 API Key 配置弹窗
// 支持一键拉取 /models 列表下拉选择、打开自动预拉取、基址自动补全 /chat/completions 与一键测通热重载

import { openPresets, readPresetSummary, selectActivePreset, importPresetFiles } from './presets.mjs';
import { escapeHtml } from './format.mjs';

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
  {
    id: 'local',
    label: '本机反代 / Ollama',
    endpoint: 'http://127.0.0.1:11434/v1',
    model: '',
  },
];

async function localApi(path, body) {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-HMI': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = { ok: false, error: `接口响应异常 (${res.status})` };
  }
  if (!res.ok) {
    throw new Error(data?.error ? data.error : `请求失败 (${res.status})`);
  }
  return data;
}

export async function openApiSettingsModal({ openModal, closeModal, toast, onSaved }) {
  openModal(
    `
    <div class="settings-head">
      <div>
        <h3>正文预设与模型设置</h3>
        <p>正在读取本机配置与本地后端状态…</p>
      </div>
      <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
    </div>
    <div class="empty-state">读取本地配置中…</div>
    `,
    async (sheet) => {
      sheet.classList.add('is-wide');
      const closeBtn = sheet.querySelector('[data-close-modal]');
      if (closeBtn) closeBtn.onclick = closeModal;

      let payload;
      try {
        payload = await localApi('/local-api/config');
      } catch (err) {
        sheet.innerHTML = `
          <div class="settings-head">
            <div>
              <h3>正文预设与模型设置</h3>
              <p>无法访问本地配置接口</p>
            </div>
            <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
          </div>
          <div class="settings-test-result is-err">${escapeHtml(err.message ? err.message : '请确认通过新版启动脚本运行本前端。')}</div>
        `;
        const btn = sheet.querySelector('[data-close-modal]');
        if (btn) btn.onclick = closeModal;
        return;
      }

      renderSettingsSheet(sheet, payload, { closeModal, toast, onSaved });
    }
  );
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
    opts.push('<option value="">请先点击右侧「拉取模型」获取列表</option>');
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

function renderSettingsSheet(sheet, payload, { closeModal, toast, onSaved }) {
  if (sheet._presetSyncHandler) {
    window.removeEventListener('hmi:presets', sheet._presetSyncHandler);
    sheet._presetSyncHandler = null;
  }
  const cfg = payload.config;
  const backend = payload.backend;
  const def = cfg.default;
  const configuredStageCount = STAGE_DEFS.filter(
    (s) => cfg.stages?.[s.id]?.endpoint || cfg.stages?.[s.id]?.model || cfg.stages?.[s.id]?.hasKey
  ).length;

  const backendOnline = Boolean(backend?.online);
  const modelsReady = backend?.models?.length ? backend.models.length : 0;

  // 记录默认与各阶段已拉取的模型列表及手填模式
  const pulledModels = { default: [] };
  const manualMode = { default: false };
  for (const st of STAGE_DEFS) {
    pulledModels[st.id] = [];
    manualMode[st.id] = false;
  }

  sheet.innerHTML = `
    <div class="settings-head">
      <div>
        <h3>正文预设与模型设置</h3>
        <p>配置仅保存在本机，不会外泄，支持一键拉取模型列表并自动重载本地后端。</p>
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
        <span class="hmi-badge ${backendOnline ? (modelsReady ? 'good' : 'gold') : 'dang'}">
          ${backendOnline ? (modelsReady ? `后端在线 · ${modelsReady} 阶段模型就绪` : '后端在线 · 未配置模型') : '本地后端未启动'}
        </span>
        <span style="margin-left:8px;color:var(--text-sub)">
          ${cfg.envExists ? '已保存本机模型配置' : '尚未保存本机模型配置'}
        </span>
      </div>
      <button type="button" class="action-pill-btn" id="btn-restart-backend">
        ${backendOnline ? '重启并重载本地后端' : '一键启动本地后端'}
      </button>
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
        <input id="cfg-def-endpoint" class="field-input" placeholder="https://api.deepseek.com/v1 或 http://127.0.0.1:8787/v1" value="${escapeHtml(def.endpoint)}">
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
          <div class="settings-model-meta" id="cfg-def-model-meta"></div>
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
      <div class="settings-hint">填好接口地址与密钥后点「拉取模型」即可直接下拉挑选模型，无需手打模型名。远程接口须使用加密连接，本机反代可使用本地回环地址。</div>
      <div id="cfg-test-result" class="settings-test-result" style="display:none"></div>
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
            </div>`;
        }).join('')}

        <div class="settings-stage-card">
          <div class="field-group">
            <label for="cfg-saves-dir">自定义存档目录（可选，留空使用默认存档目录）</label>
            <input id="cfg-saves-dir" class="field-input" placeholder="例如：D:\HMI\saves" value="${escapeHtml(cfg.savesDir)}">
          </div>
        </div>
      </div>
    </details>

    <div class="settings-footer">
      <label class="quill-check" style="font-size:12px;color:var(--text-sub)">
        <input type="checkbox" id="cfg-auto-restart" checked>
        <span>保存后自动重载本地后端使新密钥立即生效</span>
      </label>
      <div style="display:flex;gap:8px">
        <button type="button" class="action-pill-btn" data-close-modal>取消</button>
        <button type="button" class="strat-btn is-seal" id="btn-save-config" style="padding:6px 16px">保存配置</button>
      </div>
    </div>
  `;

  sheet.querySelectorAll('[data-preset-stage]').forEach(btn => btn.onclick = () => openPresets(btn.dataset.presetStage));
  sheet.querySelector('[data-plan-api]').onclick = () => {
    sheet.querySelector('.settings-stages-details').open = true;
    sheet.querySelector('[data-stage-box="plan"]').scrollIntoView({block:'center'});
    sheet.querySelector('#cfg-plan-endpoint').focus({preventScroll:true});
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
    return selVal ? selVal : inpVal;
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

  // 初始化默认与各阶段下拉框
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

  const defMetaEl = sheet.querySelector('#cfg-def-model-meta');
  const fetchModelsForStage = async (stage, { silent = false } = {}) => {
    const p = prefixOf(stage);
    const endpoint = (sheet.querySelector(`#cfg-${p}-endpoint`)?.value || '').trim();
    const key = (sheet.querySelector(`#cfg-${p}-key`)?.value || '').trim();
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
      defMetaEl.textContent = '正在拉取可用模型列表…';
    }
    try {
      const res = await localApi('/local-api/list-models', { stage, endpoint, key });
      if (!res.ok) {
        if (stage === 'default' && defMetaEl) {
          defMetaEl.textContent = res.error ? res.error : '未能拉取模型列表，可点击「手填」手动输入。';
        }
        if (!silent) showTestResult(res.error ? res.error : '拉取模型失败', false);
        return false;
      }
      pulledModels[stage] = res.models || [];
      manualMode[stage] = false;
      const curVal = getModelValue(stage) || (stage === 'default' ? pulledModels[stage][0] || '' : '');
      setModelValue(stage, curVal);
      syncPickerMode(stage);

      // 默认接口拉取成功后，同步给尚未填写独立地址的分阶段下拉框，方便直接点选不同模型
      if (stage === 'default') {
        if (defMetaEl) {
          defMetaEl.textContent = `已拉取 ${pulledModels.default.length} 个可用模型（${res.ms}ms），已同步至各阶段下拉框`;
        }
        for (const st of STAGE_DEFS) {
          const stEp = (sheet.querySelector(`#cfg-${st.id}-endpoint`)?.value || '').trim();
          if (!stEp && !pulledModels[st.id].length) {
            const stCur = getModelValue(st.id);
            populateSelectOptions(sheet.querySelector(`#cfg-${st.id}-model-select`), pulledModels.default, stCur, {
              allowInherit: true,
            });
          }
        }
      }
      if (!silent) {
        showTestResult(`已拉取 ${res.models.length} 个模型（${res.ms}ms），来源：${res.modelsUrl}`, true);
      }
      return true;
    } catch (err) {
      const msg = err.message ? err.message : '拉取模型请求失败';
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
      if (epEl) epEl.value = preset.endpoint;
      if (preset.model) setModelValue('default', preset.model);
      toast(`已填入「${preset.label}」地址，填写 Key 后点「拉取模型」即可直接选择。`);
    };
  });

  const fetchDefBtn = sheet.querySelector('#btn-fetch-default');
  if (fetchDefBtn) fetchDefBtn.onclick = () => fetchModelsForStage('default', { silent: false });

  sheet.querySelectorAll('[data-fetch-stage]').forEach((btn) => {
    btn.onclick = () => fetchModelsForStage(btn.dataset.fetchStage, { silent: false });
  });

  const runTest = async (stage) => {
    const p = prefixOf(stage);
    const endpoint = (sheet.querySelector(`#cfg-${p}-endpoint`)?.value || '').trim();
    const model = getModelValue(stage);
    const key = (sheet.querySelector(`#cfg-${p}-key`)?.value || '').trim();
    showTestResult(`正在测试「${stageLabel(stage)}」接口连通性…`, true);
    try {
      const res = await localApi('/local-api/test-model', { stage, endpoint, model, key });
      if (res.ok) {
        showTestResult(`测通成功（HTTP ${res.httpStatus} · ${res.ms}ms）：模型回复「${res.reply}」`, true);
      } else {
        showTestResult(res.error ? res.error : '连接测试失败', false);
      }
    } catch (err) {
      showTestResult(err.message ? err.message : '测通请求失败', false);
    }
  };

  const testDefaultBtn = sheet.querySelector('#btn-test-default');
  if (testDefaultBtn) testDefaultBtn.onclick = () => runTest('default');

  sheet.querySelectorAll('[data-test-stage]').forEach((btn) => {
    btn.onclick = () => runTest(btn.dataset.testStage);
  });

  const restartBtn = sheet.querySelector('#btn-restart-backend');
  if (restartBtn) {
    restartBtn.onclick = async () => {
      restartBtn.disabled = true;
      restartBtn.textContent = '正在重启后端…';
      try {
        const res = await localApi('/local-api/backend/restart', {});
        if (res.ok) {
          toast('18670 独立后端已重载上线。');
        } else {
          toast('已发出启动请求，但未在超时内收到健康响应，请检查端口或 .env。', { error: true });
        }
        const latest = await localApi('/local-api/config');
        renderSettingsSheet(sheet, latest, { closeModal, toast, onSaved });
        await onSaved?.();
      } catch (err) {
        toast(err.message ? err.message : '重启后端失败', { error: true });
        restartBtn.disabled = false;
        restartBtn.textContent = '重试启动 18670 后端';
      }
    };
  }

  const saveBtn = sheet.querySelector('#btn-save-config');
  if (saveBtn) {
    saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = '正在保存…';
      const stages = {};
      for (const st of STAGE_DEFS) {
        stages[st.id] = {
          endpoint: (sheet.querySelector(`#cfg-${st.id}-endpoint`)?.value || '').trim(),
          model: getModelValue(st.id),
          key: (sheet.querySelector(`#cfg-${st.id}-key`)?.value || '').trim(),
          clearKey: Boolean(sheet.querySelector(`#cfg-${st.id}-clearkey`)?.checked),
        };
      }
      const body = {
        savesDir: (sheet.querySelector('#cfg-saves-dir')?.value || '').trim(),
        restartBackend: Boolean(sheet.querySelector('#cfg-auto-restart')?.checked),
        default: {
          endpoint: (sheet.querySelector('#cfg-def-endpoint')?.value || '').trim(),
          model: getModelValue('default'),
          key: (sheet.querySelector('#cfg-def-key')?.value || '').trim(),
          clearKey: Boolean(sheet.querySelector('#cfg-def-clearkey')?.checked),
        },
        stages,
      };

      try {
        const res = await localApi('/local-api/config', body);
        const readyCount = res.backend?.models?.length ? res.backend.models.length : 0;
        toast(
          res.restarted
            ? `配置已写入 standalone/.env，后端已热重载（${readyCount} 阶段模型就绪）。`
            : '配置已写入 standalone/.env。'
        );
        await onSaved?.();
        closeModal();
      } catch (err) {
        toast(err.message ? err.message : '保存配置失败', { error: true });
        saveBtn.disabled = false;
        saveBtn.textContent = '保存配置';
      }
    };
  }

  // 如果已配置接口地址，打开弹窗后静默自动预拉取一次模型列表，打开即可直接下拉选模型
  if (def.endpoint) {
    fetchModelsForStage('default', { silent: true });
  }
}

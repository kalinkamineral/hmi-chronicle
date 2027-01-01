import { escapeHtml as esc } from './format.mjs?v=bf7a177f';
import { displaySettings } from './display-settings.mjs?v=bf7a177f';
import { readPlugins } from './plugin-runtime.mjs?v=bf7a177f';
import { pluginSettings, mergePlugins } from './plugin-settings.mjs?v=bf7a177f';
import { parsePresets } from './preset-import.mjs?v=bf7a177f';
import { waveKind } from './wave-panels.mjs?v=bf7a177f';
const KEY = 'hmi.prompt-library';
const labels = { write: '正文预设', plan: '剧情推进' };
const roleLabels = { system: '系统', user: '用户', assistant: '助手' };
const paramLabels = {
  temperature: '随机度（温度）',
  top_p: '核采样范围',
  frequency_penalty: '重复词惩罚',
  presence_penalty: '新话题倾向',
  max_tokens: '单次最大长度',
};
const library = () => JSON.parse(localStorage.getItem(KEY) || '{"list":[],"active":{}}');
export function readPresetSummary() {
  const lib = library();
  const writeList = lib.list.filter((x) => x.kind === 'write').map((x) => x.name);
  const planList = lib.list.filter((x) => x.kind === 'plan').map((x) => x.name);
  return {
    writeList,
    planList,
    activeWrite: writeList.includes(lib.active?.write) ? lib.active.write : '',
    activePlan: planList.includes(lib.active?.plan) ? lib.active.plan : '',
  };
}
export function selectActivePreset(kind, name) {
  if (!labels[kind]) return;
  const lib = library();
  if (name) lib.active[kind] = name;
  else delete lib.active[kind];
  localStorage.setItem(KEY, JSON.stringify(lib));
  window.dispatchEvent(new Event('hmi:display'));
  window.dispatchEvent(new Event('hmi:presets'));
}
export async function importPresetFiles(files) {
  const incoming = [], scripts = [];
  for (const f of files || []) {
    if (f.size > 8 * 1024 * 1024) throw Error('单个文件超过 8 MiB');
    const data = JSON.parse((await f.text()).replace(/^\uFEFF/, ''));
    const rows = Array.isArray(data) ? data : [data];
    if (rows.length && rows.every(row => ['script','folder'].includes(row?.type))) {
      const plugins = readPlugins(rows);
      if (!plugins.length) throw Error(`${f.name} 没有酒馆助手脚本`);
      scripts.push(...plugins);
    } else incoming.push(...parsePresets(data, f.name));
  }
  if (!incoming.length && !scripts.length) throw Error('文件中没有可识别的预设或助手');
  const next = library();
  for (const x of incoming) {
    const i = next.list.findIndex((y) => y.kind === x.kind && y.name === x.name);
    if (i >= 0 && !confirm(`覆盖同名预设「${x.name}」及本地调整？`)) return null;
    if (i < 0) next.list.push(x);
    else next.list[i] = x;
    next.active[x.kind] = x.name;
  }
  const pluginCount = scripts.length + incoming.reduce((n, x) => n + (x.plugins?.length || 0), 0);
  const target = next.list.find(p => p.kind === 'write' && p.name === next.active.write) || next;
  if (scripts.length && !mergePlugins(target, scripts)) return null;
  localStorage.setItem(KEY, JSON.stringify(next));
  const message = [
    incoming.length && '已启用：' + incoming.map(x => labels[x.kind] + ' · ' + x.name).join(' / '),
    scripts.length && `已为「${target.name || '内置正文'}」导入 ${scripts.length} 个助手`,
    pluginCount && '导入的助手默认关闭，请在「酒馆助手」中勾选启用',
  ].filter(Boolean).join('。');
  window.dispatchEvent(new Event('hmi:display'));
  window.dispatchEvent(new Event('hmi:presets'));
  return { incoming, pluginCount, message, hasScripts: scripts.length > 0 };
}
export function selectedPresets() {
  const lib = library();
  return Object.fromEntries(
    Object.keys(labels).map((k) => {
      const p = lib.list.find((x) => x.kind === k && x.name === lib.active[k]);
      if (!p) return [k, undefined];
      const { groups, exclusive, descriptions, displayRules, plugins, ...payload } = p;
      return [k, payload];
    }),
  );
}
export function selectedDisplay() {
  const lib=library();
  const preset=lib.list.find(x=>x.kind==='write' && x.name===lib.active.write);
  const target=preset||lib;
  return {enabled:!lib.displayOff, contentOnly:preset?.contentOnly, rules:target.displayRules||[],
    presetName:preset?.name, reader:!lib.readerOff, plugins:(target.plugins||[]).filter(p=>p.enabled)};
}
let panel;
export function openPresets(kind = 'write', showDisplay=false, context={user:'旅人',location:'瓜州'}) {
  if (panel?.isConnected) {
    panel.querySelector(`[data-kind="${kind}"]`).click();
    if(showDisplay){
      const settings=panel.querySelector(showDisplay==='plugins'?'.plugin-settings':'.display-settings');
      settings.open=true;settings.scrollIntoView({block:'nearest'});
    }
    return;
  }
  const box = (panel = document.createElement('section'));
  box.className = 'prompt-panel';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', '预设控制台');
  box.innerHTML = `<header><strong>预设控制台</strong><button class="action-pill-btn" data-fold>收起</button><button class="action-pill-btn" data-close>关闭</button></header>
    <div class="prompt-inside"><nav class="preset-links"><button class="action-pill-btn" data-kind="write">正文预设</button><button class="action-pill-btn" data-kind="plan">剧情推进</button>
    <button class="strat-btn is-primary" data-import>导入 JSON</button><input hidden type="file" accept=".json,application/json" multiple></nav>
    <div class="prompt-status" role="status"></div><div class="prompt-options"></div><div class="prompt-list"></div></div>`;
  document.getElementById('app-root').append(box);
  const $ = (s) => box.querySelector(s),
    list = $('.prompt-list'),
    status = $('.prompt-status');
  let lib = library(),
    p;
  function save(msg, displayChanged=false) {
    try {
      localStorage.setItem(KEY, JSON.stringify(lib));
      status.textContent = msg;
      if(displayChanged)window.dispatchEvent(new Event('hmi:display'));
      // Saving a local toggle must not replace its own preview and textarea.
      window.dispatchEvent(new CustomEvent('hmi:presets',{detail:box}));
      return true;
    } catch (e) {
      lib = library();
      draw();
      status.textContent = '未保存：' + e.message;
    }
  }
  const close = () => {
    box.remove();
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('resize', reset);
    window.removeEventListener('hmi:presets', syncExternal);
  };
  const key = (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      e.stopPropagation();
      close();
    }
  };
  const reset = () => {
    box.style.left = box.style.top = '';
  };
  let syncingInternal = false;
  const syncExternal = (event) => {
    if (syncingInternal || event.detail===box || !box.isConnected) return;
    lib = library();
    draw();
  };
  window.addEventListener('keydown', key, true);
  window.addEventListener('resize', reset);
  window.addEventListener('hmi:presets', syncExternal);
  $('[data-close]').onclick = close;
  $('[data-fold]').onclick = () => {
    const hide = ($('.prompt-inside').hidden = !$('.prompt-inside').hidden);
    $('[data-fold]').textContent = hide ? '展开' : '收起';
    if (!hide) reset();
  };
  const head = $('header');
  head.onpointerdown = (e) => {
    if (e.target.closest('button')) return;
    const dx = e.clientX - box.offsetLeft,
      dy = e.clientY - box.offsetTop;
    head.setPointerCapture(e.pointerId);
    head.onpointermove = (ev) => {
      box.style.left = Math.max(0, Math.min(innerWidth - box.offsetWidth, ev.clientX - dx)) + 'px';
      box.style.top = Math.max(0, Math.min(innerHeight - box.offsetHeight, ev.clientY - dy)) + 'px';
    };
    head.onlostpointercapture = () => (head.onpointermove = null);
  };
  for (const b of box.querySelectorAll('[data-kind]'))
    b.onclick = () => {
      kind = b.dataset.kind;
      if ($('.prompt-inside').hidden) $('[data-fold]').click();
      status.textContent = '';
      draw();
    };
  const file = $('input[type=file]');
  $('[data-import]').onclick = () => file.click();
  file.onchange = async () => {
    try {
      syncingInternal = true;
      const res = await importPresetFiles(file.files);
      syncingInternal = false;
      if (!res) return;
      lib = library();
      kind = res.hasScripts ? 'write' : res.incoming[0].kind;
      if (res.hasScripts) showDisplay = 'plugins';
      else if (res.incoming[0].displayRules?.some(r=>waveKind(r.replaceString))) showDisplay=true;
      else if (res.pluginCount) showDisplay = 'plugins';
      status.textContent = res.message;
      draw();
    } catch (e) {
      syncingInternal = false;
      status.textContent = '导入失败：' + e.message;
    } finally {
      file.value = '';
    }
  };
  function draw() {
    reset();
    for (const b of box.querySelectorAll('[data-kind]'))
      b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
    const pool = lib.list.filter((x) => x.kind === kind);
    p = pool.find((x) => x.name === lib.active[kind]);
    $('.prompt-options').innerHTML =
      `<div class="preset-links"><select class="field-input" aria-label="当前预设"><option value="">内置 · ${labels[kind]}</option>${pool.map((x) => `<option ${x === p ? 'selected' : ''} value="${esc(x.name)}">${esc(x.name)}</option>`).join('')}</select>${p ? '<button class="action-pill-btn" data-delete>移除</button>' : ''}</div>`;
    $('select').onchange = (e) => {
      lib.active[kind] = e.target.value;
      syncingInternal = true;
      save('已切换，正文美化即时生效',true);
      syncingInternal = false;
      draw();
    };
    list.scrollTop = 0;
    function addDisplay() {
      if(kind!=='write')return;
      const area=document.createElement('div');
      list.prepend(area);
      const updateExtras=displaySettings(area,{preset:p,lib,save,open:showDisplay===true,context});
      const tools=document.createElement('div');
      list.prepend(tools);
      pluginSettings(tools,{preset:p,lib,save,open:showDisplay==='plugins'});
      return updateExtras;
    }
    if (!p) {
      list.textContent =
        kind === 'write'
          ? '导入酒馆正文预设文件（JSON），也可同时选入剧情推进预设文件自动分类。预设仅保存在当前浏览器，附带脚本默认关闭。'
          : '导入剧情推进预设文件（JSON）。使用设置中的「剧情推进」模型，勾选长卷下方的「剧情推进」后生效。';
      addDisplay();
      return;
    }
    $('[data-delete]').onclick = () => {
      if (confirm(`移除本地预设「${p.name}」？`)) {
        lib.list = lib.list.filter((x) => x !== p);
        delete lib.active[kind];
        syncingInternal = true;
        save('已恢复内置',true);
        syncingInternal = false;
        draw();
      }
    };
    const byId = new Map(p.items.map((x, i) => [x.id, i]));
    function control(i) {
      const x = p.items[i];
      if (x.marker && x.id !== 'chatHistory')
        return `<div class="prompt-item">${esc(x.name)}<small>${['worldInfoBefore', 'worldInfoAfter', 'personaDescription', 'charDescription', 'scenario', 'agentResults'].includes(x.id) ? '游戏资料 · 固定保留' : '无对应资料'}</small></div>`;
      return `<div class="prompt-item"><label><input type="checkbox" data-item="${i}" ${x.enabled ? 'checked' : ''}>${esc(x.name)}</label>${x.marker ? '<small>动态资料</small>' : `<button class="action-pill-btn" data-edit="${i}">${esc(roleLabels[x.role] || x.role)} · 编辑</button>`}</div>`;
    }
    const used = new Set();
    const groups = (p.groups || [])
      .map((g) => {
        const ids = g.ids.filter((id) => byId.has(id));
        ids.forEach((id) => used.add(id));
        return `<details><summary>${esc(g.name)} · ${ids.length}</summary>${ids.map((id) => control(byId.get(id))).join('')}</details>`;
      })
      .join('');
    const rest = p.items.map((x, i) => (used.has(x.id) ? '' : control(i))).join('');
    list.innerHTML = `<p>${kind === 'plan' ? `${esc(p.task)} · ${p.items.length} 条消息 · 最近 ${p.turns} 轮<br>提取：${esc(p.tags.join(' / ') || '完整回复')}。开启长卷的「剧情推进」后生效。` : `${p.groups ? '潮汐控制台 · ' : ''}${p.items.length} 条 · <span data-count></span> 启用。提示词按原顺序发送，美化规则只在本地显示。`}</p>
      ${kind === 'write' ? `<details><summary>生成参数与正文提取</summary><label><input type="checkbox" data-content ${p.contentOnly ? 'checked' : ''}>只提取正文标签内容（无标签时保留全文）</label>${['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'max_tokens'].map((k) => `<label class="prompt-item">${esc(paramLabels[k] || k)}<input class="field-input" type="number" step="any" data-param="${k}" value="${esc(p.sampling[k])}" placeholder="${k === 'max_tokens' && p.suggestedMax ? '预设建议 ' + esc(p.suggestedMax) : '沿用接口默认'}"></label>`).join('')}<small>单次最大长度默认交给接口控制，避免超过服务商上限。</small></details>` : ''}
      ${groups}<details ${groups ? '' : 'open'}><summary>${groups ? '其他条目与资料占位' : '消息顺序'}</summary>${rest}</details>`;
    const updateExtras=addDisplay();
    const update = () => {
      if ($('[data-count]')) $('[data-count]').textContent = p.items.filter((x) => x.enabled).length;
    };
    update();
    for (const el of list.querySelectorAll('[data-item]'))
      el.onchange = () => {
        const x = p.items[el.dataset.item];
        x.enabled = el.checked;
        if (el.checked)
          for (const g of p.exclusive || [])
            if (g.ids.includes(x.id))
              for (const id of g.ids) if (id !== x.id && byId.has(id)) p.items[byId.get(id)].enabled = false;
        for (const other of list.querySelectorAll('[data-item]'))
          other.checked = p.items[other.dataset.item].enabled;
        updateExtras?.();
        update();
        syncingInternal = true;
        save('已保存 · 下次生成生效');
        syncingInternal = false;
      };
    for (const el of list.querySelectorAll('[data-edit]'))
      el.onclick = () => {
        const x = p.items[el.dataset.edit],
          parent = el.parentElement;
        if (parent.nextElementSibling?.classList.contains('prompt-editor')) {
          parent.nextElementSibling.remove();
          return;
        }
        const editor = document.createElement('div');
        editor.className = 'prompt-editor';
        editor.innerHTML = `<small>${esc(p.descriptions?.[x.id])}</small><textarea class="field-input" aria-label="提示词"></textarea><button class="action-pill-btn">保存条目</button>`;
        const ta = editor.querySelector('textarea');
        ta.value = x.content;
        editor.querySelector('button').onclick = () => {
          x.content = ta.value;
          editor.remove();
          syncingInternal = true;
          save('条目已保存');
          syncingInternal = false;
        };
        parent.after(editor);
        ta.focus();
      };
    if ($('[data-content]'))
      $('[data-content]').onchange = (e) => {
        p.contentOnly = e.target.checked;
        syncingInternal = true;
        save('正文提取方式已保存',true);
        syncingInternal = false;
      };
    for (const el of list.querySelectorAll('[data-param]'))
      el.onchange = () => {
        const k = el.dataset.param;
        if (el.value === '') delete p.sampling[k];
        else p.sampling[k] = Number(el.value);
        syncingInternal = true;
        save('参数已保存');
        syncingInternal = false;
      };
  }
  draw();
  $('[data-close]').focus();
}

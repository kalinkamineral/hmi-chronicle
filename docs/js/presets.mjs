import { escapeHtml as esc } from './format.mjs';
import { displaySettings } from './display-settings.mjs';
import { pluginSettings } from './plugin-settings.mjs';
import { parsePresets } from './preset-import.mjs';
const KEY = 'hmi.prompt-library';
const labels = { write: '正文预设', plan: '剧情推进' };
const library = () => JSON.parse(localStorage.getItem(KEY) || '{"list":[],"active":{}}');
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
  window.addEventListener('keydown', key, true);
  window.addEventListener('resize', reset);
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
      const incoming = [];
      for (const f of file.files) {
        if (f.size > 8 * 1024 * 1024) throw Error('单个文件超过 8 MiB');
        incoming.push(...parsePresets(JSON.parse((await f.text()).replace(/^\uFEFF/, '')), f.name));
      }
      if (!incoming.length) throw Error('文件中没有预设');
      const next = library();
      for (const x of incoming) {
        const i = next.list.findIndex((y) => y.kind === x.kind && y.name === x.name);
        if (i >= 0 && !confirm(`覆盖同名预设「${x.name}」及本地调整？`)) return;
        if (i < 0) next.list.push(x);
        else next.list[i] = x;
        next.active[x.kind] = x.name;
      }
      lib = next;
      kind = incoming[0].kind;
      const count=incoming.reduce((n,x)=>n+(x.plugins?.length||0),0);
      if(count)showDisplay='plugins';
      save('已启用：' + incoming.map((x) => labels[x.kind] + ' · ' + x.name).join(' / ')+
        (count?`；${count} 个附带脚本默认关闭，可在正文助手中启用`:''),true);
      draw();
    } catch (e) {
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
      save('已切换，正文美化即时生效',true);
      draw();
    };
    list.scrollTop = 0;
    function addDisplay() {
      if(kind!=='write')return;
      const area=document.createElement('div');
      list.prepend(area);
      displaySettings(area,{preset:p,lib,save,open:showDisplay===true,context});
      const tools=document.createElement('div');
      list.prepend(tools);
      pluginSettings(tools,{preset:p,lib,save,open:showDisplay==='plugins'});
    }
    if (!p) {
      list.textContent =
        kind === 'write'
          ? '导入酒馆 Chat Completion JSON。可同时选择剧情推进文件，自动分类。仅保存在当前浏览器，附带脚本默认关闭。'
          : '导入数据库剧情推进 JSON。使用 API 设置中的「剧情推进」模型，需勾选长卷下方的「剧情推进」。';
      addDisplay();
      return;
    }
    $('[data-delete]').onclick = () => {
      if (confirm(`移除本地预设「${p.name}」？`)) {
        lib.list = lib.list.filter((x) => x !== p);
        delete lib.active[kind];
        save('已恢复内置',true);
        draw();
      }
    };
    const byId = new Map(p.items.map((x, i) => [x.id, i]));
    function control(i) {
      const x = p.items[i];
      if (x.marker && x.id !== 'chatHistory')
        return `<div class="prompt-item">${esc(x.name)}<small>${['worldInfoBefore', 'worldInfoAfter', 'personaDescription', 'charDescription', 'scenario', 'agentResults'].includes(x.id) ? '游戏资料 · 固定保留' : '无对应资料'}</small></div>`;
      return `<div class="prompt-item"><label><input type="checkbox" data-item="${i}" ${x.enabled ? 'checked' : ''}>${esc(x.name)}</label>${x.marker ? '<small>动态资料</small>' : `<button class="action-pill-btn" data-edit="${i}">${esc(x.role)} · 编辑</button>`}</div>`;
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
      ${kind === 'write' ? `<details><summary>生成参数与正文提取</summary><label><input type="checkbox" data-content ${p.contentOnly ? 'checked' : ''}>只取 &lt;content&gt; 正文（无标签时用纯文本）</label>${['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'max_tokens'].map((k) => `<label class="prompt-item">${k}<input class="field-input" type="number" step="any" data-param="${k}" value="${esc(p.sampling[k])}" placeholder="${k === 'max_tokens' && p.suggestedMax ? '原值 ' + esc(p.suggestedMax) : '接口默认'}"></label>`).join('')}<small>输出上限默认交给模型，避免超过接口限制。</small></details>` : ''}
      ${groups}<details ${groups ? '' : 'open'}><summary>${groups ? '其他条目与资料占位' : '消息顺序'}</summary>${rest}</details>`;
    addDisplay();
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
        update();
        save('已保存 · 下次生成生效');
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
          save('条目已保存');
        };
        parent.after(editor);
        ta.focus();
      };
    if ($('[data-content]'))
      $('[data-content]').onchange = (e) => {
        p.contentOnly = e.target.checked;
        save('正文提取方式已保存',true);
      };
    for (const el of list.querySelectorAll('[data-param]'))
      el.onchange = () => {
        const k = el.dataset.param;
        if (el.value === '') delete p.sampling[k];
        else p.sampling[k] = Number(el.value);
        save('参数已保存');
      };
  }
  draw();
  $('[data-close]').focus();
}

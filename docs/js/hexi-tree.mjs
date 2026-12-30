import { cities, hexi, routes, suye, nodes, cityState } from './hexi-story.mjs';

const STORAGE_PREFIX = 'hmi_hexi_confirmed_v1:';

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function loadConfirmed(saveKey) {
  const validIds = new Set(nodes.map((n) => n.id));
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + (saveKey || 'offline'));
    const arr = raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr)) return new Set(arr.filter((id) => validIds.has(id)));
  } catch {
    // 忽略受限存储环境
  }
  return new Set();
}

function saveConfirmed(saveKey, set) {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + (saveKey || 'offline'), JSON.stringify([...set]));
  } catch {
    // 忽略受限存储环境
  }
}

function buildCgUrl(cg, art) {
  if (!cg?.mod || !cg?.path) return '';
  if (!art?.modArt?.available) return '';
  const params = new URLSearchParams({ mod: cg.mod, path: cg.path, mode: 'cg', w: '1280' });
  return '/mod-art/img?' + params.toString();
}

function buildEventHtml(node, art) {
  const ev = node.event || {};
  const cgUrl = buildCgUrl(ev.cg, art);
  const siteNames = node.sites.map((id) => cities[id]).join(' · ');
  return `<article class="hx-event" data-event-node="${esc(node.id)}">
    <header class="hx-ev-head">
      <div class="hx-ev-titles">
        <div class="hx-ev-kicker">${esc(ev.kicker || '西北有孤忠')}</div>
        <h3>${esc(ev.title || node.title)}</h3>
      </div>
      <button type="button" class="action-pill-btn hx-ev-close" data-hx-close aria-label="关闭事件弹窗">关闭</button>
    </header>
    ${
      cgUrl
        ? `<figure class="hx-ev-banner">
            <img src="${esc(cgUrl)}" alt="${esc(ev.title || node.title)}" loading="eager">
            <figcaption>${esc(node.title)} · ${esc(siteNames)}</figcaption>
          </figure>`
        : `<div class="hx-ev-ribbon"><span>${esc(node.title)}</span><span>${esc(siteNames)}</span></div>`
    }
    <div class="hx-ev-body">
      ${ev.quote ? `<blockquote class="hx-ev-quote">${esc(ev.quote)}</blockquote>` : ''}
      <div class="hx-ev-text">
        ${(ev.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('')}
      </div>
    </div>
    <footer class="hx-ev-foot">
      <button type="button" class="hx-ev-choice" data-hx-close>${esc(ev.confirmLabel || '收阅')}</button>
    </footer>
  </article>`;
}

function openFallbackDialog(html) {
  let dlg = document.getElementById('hx-fallback-dialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'hx-fallback-dialog';
    dlg.className = 'hx-fallback-dialog';
    document.body.append(dlg);
  }
  dlg.innerHTML = html;
  const img = dlg.querySelector('.hx-ev-banner img');
  if (img) img.onerror = () => img.closest('.hx-ev-banner')?.remove();
  dlg.onclick = (e) => {
    if (e.target === dlg || e.target.closest('[data-hx-close]')) dlg.close();
  };
  if (!dlg.open) dlg.showModal();
  dlg.querySelector('.hx-ev-choice')?.focus({ preventScroll: true });
}

export function mountHexi(el, strongholds, view = {}, ctx = {}) {
  if (!el) return;
  const { held, result } = cityState(strongholds, ctx.vassals);
  const saveKey = ctx.saveKey || 'offline';
  const confirmed = loadConfirmed(saveKey);

  function showEventModal(node) {
    const html = buildEventHtml(node, ctx.art);
    if (typeof ctx.openModal === 'function' && typeof ctx.closeModal === 'function') {
      ctx.openModal(html, (sheet) => {
        sheet.scrollTop = 0;
        const root = sheet.querySelector('.hx-event');
        if (!root) return;
        const img = root.querySelector('.hx-ev-banner img');
        if (img) {
          img.onerror = () => {
            img.closest('.hx-ev-banner')?.remove();
          };
        }
        root.querySelectorAll('[data-hx-close]').forEach((btn) => {
          btn.onclick = () => ctx.closeModal();
        });
        root.querySelector('.hx-ev-choice')?.focus({ preventScroll: true });
      });
    } else {
      openFallbackDialog(html);
    }
  }

  const city = (id) => `<span class="${held.has(id) ? 'hx-owned' : ''}">${held.has(id) ? '✓ ' : ''}${cities[id]}</span>`;

  function nodeState(node) {
    const st = result.get(node.id);
    const isConfirmed = confirmed.has(node.id);
    if (isConfirmed && st.done) return { ...st, confirmed: true, state: 'confirmed', label: '已确认' };
    if (isConfirmed && !st.done) return { ...st, confirmed: true, state: 'confirmed-lost', label: '已确认 · 失守' };
    if (st.done) return { ...st, confirmed: false, state: 'claimable', label: '可确认' };
    if (!st.ready) return { ...st, confirmed: false, state: 'locked', label: '待前置' };
    const label = node.sites.length > 1 ? `${st.count}/${node.sites.length}` : '未达成';
    return { ...st, confirmed: false, state: 'pending', label };
  }

  function tile(node) {
    const st = nodeState(node);
    return `<button type="button" class="hx-node" data-site="${node.id}" data-done="${st.done}" data-state="${st.state}">
      <b>${esc(node.title)}</b><div>${node.sites.map(city).join(' · ')}</div><small>${esc(st.label)}</small></button>`;
  }

  const line = (done) => `<i class="hx-line ${done ? 'hx-ink' : ''}"></i>`;

  function renderAll() {
    const confirmedCount = nodes.filter((n) => confirmed.has(n.id)).length;
    const doneCount = nodes.filter((n) => result.get(n.id).done).length;
    const progressText = confirmedCount
      ? `已确认 ${confirmedCount}/${nodes.length}`
      : `已达成 ${doneCount}/${nodes.length}`;

    el.innerHTML = `<header>
      <div class="hx-head-left">
        <h2>张长春　西北有孤忠</h2>
        <span class="hx-progress">${progressText}</span>
      </div>
      <button type="button" class="hx-fold"></button>
    </header>
    <div class="hx-body"><div class="hx-map">
      <div class="hx-stem">${tile(hexi)}</div>
      <svg class="hx-fork" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true"><path d="M150 0V24 M50 24V12H250V24"/></svg>
      <div class="hx-routes">${routes.map((route) => `<div>${route.map((n, i) => (i ? line(result.get(route[i - 1].id).done) : '') + tile(n)).join('')}</div>`).join('')}</div>
      <svg class="hx-fork" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true"><path d="M150 0V12H250V0 M200 12V24"/></svg>
      <div class="hx-end">${tile(suye)}</div>
    </div><section class="hx-detail" aria-live="polite"></section></div>`;

    const map = el.querySelector('.hx-body');
    const fold = el.querySelector('.hx-fold');

    function collapse(value) {
      view.folded = map.hidden = value;
      fold.textContent = value ? '展开任务树' : '收起任务树';
      fold.setAttribute('aria-expanded', String(!value));
    }

    function select(n) {
      view.selected = n.id;
      el.querySelectorAll('[data-site]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.site === n.id)));
      const st = nodeState(n);
      const need = st.parents.length
        ? '已达成' + st.parents.map((p) => '「' + p.title + '」（' + p.sites.map((id) => cities[id]).join('、') + '）').join('及')
        : '无前置';
      const target = '张长春控制' + n.sites.map((id) => cities[id]).join('、');

      let actionHtml = '';
      if (st.done && !st.confirmed) {
        actionHtml = `<div class="hx-actions">
          <span class="hx-state-note is-ready">条件已达成，点击确认以展开事件回响</span>
          <button type="button" class="hx-confirm-btn is-claimable" data-hx-confirm>确认完成</button>
        </div>`;
      } else if (st.confirmed) {
        const note = st.done ? '已确认完成（本地记录）' : '曾确认完成，当前据点控制已变化';
        actionHtml = `<div class="hx-actions">
          <span class="hx-state-note is-confirmed">${note}</span>
          <button type="button" class="hx-confirm-btn is-replay" data-hx-replay>重温事件</button>
        </div>`;
      } else {
        const tip = !st.ready ? '请先完成前置节点' : `尚缺 ${n.sites.filter((id) => !held.has(id)).map((id) => cities[id]).join('、')}`;
        actionHtml = `<div class="hx-actions">
          <span class="hx-state-note">${esc(tip)}</span>
          <button type="button" class="hx-confirm-btn" disabled>确认完成</button>
        </div>`;
      }

      const detail = el.querySelector('.hx-detail');
      detail.innerHTML = `<div class="hx-detail-rows">
          <div><b>任务条件</b>${esc(need)}</div>
          <div><b>达成条件</b>${esc(target)}</div>
        </div>
        ${actionHtml}`;

      const confirmBtn = detail.querySelector('[data-hx-confirm]');
      if (confirmBtn) {
        confirmBtn.onclick = () => {
          confirmed.add(n.id);
          saveConfirmed(saveKey, confirmed);
          renderAll();
          showEventModal(n);
        };
      }
      const replayBtn = detail.querySelector('[data-hx-replay]');
      if (replayBtn) {
        replayBtn.onclick = () => showEventModal(n);
      }
    }

    fold.onclick = () => collapse(!view.folded);
    map.onclick = (e) => {
      const btn = e.target.closest('[data-site]');
      if (btn) select(nodes.find((n) => n.id === btn.dataset.site));
    };
    collapse(Boolean(view.folded));
    select(nodes.find((n) => n.id === view.selected) || hexi);
  }

  renderAll();
}

import {
  STORY_CITIES,
  STORY_TREES,
  getTreeNodes,
  getStoryTree,
  resolveDefaultTreeId,
  isPlayerOwnedTree,
  evaluateStoryTree,
} from './story-trees.mjs?v=bf7a177f';

import { buildModImgUrl } from './format.mjs?v=bf7a177f';

const STORAGE_PREFIX = 'hmi_story_confirmed_v1:';

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function storageKey(tree, saveKey) {
  const key = saveKey || 'offline';
  if (tree.storageLegacyPrefix) return tree.storageLegacyPrefix + key;
  return `${STORAGE_PREFIX}${tree.id}:${key}`;
}

function loadConfirmed(tree, saveKey, serverList) {
  const validIds = new Set(getTreeNodes(tree).map((n) => n.id));
  const out = new Set();
  if (Array.isArray(serverList)) {
    for (const id of serverList) {
      if (validIds.has(id)) out.add(id);
    }
  }
  try {
    const raw = window.localStorage.getItem(storageKey(tree, saveKey));
    const arr = raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr)) {
      for (const id of arr) {
        if (validIds.has(id)) out.add(id);
      }
    }
  } catch {
    // 忽略受限存储环境
  }
  return out;
}

function saveConfirmed(tree, saveKey, set) {
  try {
    window.localStorage.setItem(storageKey(tree, saveKey), JSON.stringify([...set]));
  } catch {
    // 忽略受限存储环境
  }
}

function buildCgUrl(cg, art) {
  if (!cg?.mod || !cg?.path) return '';
  if (!art?.modArt?.available) return '';
  return buildModImgUrl(cg.mod, cg.path, 'cg', 1280);
}

function cityName(id) {
  return STORY_CITIES[id] || id;
}

function buildEventHtml(tree, node, art) {
  const ev = node.event || {};
  const cgUrl = buildCgUrl(ev.cg, art);
  const sites = node.sites || [];
  const metaLine = sites.length
    ? sites.map(cityName).join(' · ')
    : (node.badge || tree.lordName);
  return `<article class="hx-event" data-event-node="${esc(node.id)}" data-event-tree="${esc(tree.id)}">
    <header class="hx-ev-head">
      <div class="hx-ev-titles">
        <div class="hx-ev-kicker">${esc(ev.kicker || tree.title)}</div>
        <h3>${esc(ev.title || node.title)}</h3>
      </div>
      <button type="button" class="action-pill-btn hx-ev-close" data-hx-close aria-label="关闭事件弹窗">关闭</button>
    </header>
    ${
      cgUrl
        ? `<figure class="hx-ev-banner">
            <img src="${esc(cgUrl)}" alt="${esc(ev.title || node.title)}" loading="eager">
            <figcaption>${esc(node.title)} · ${esc(metaLine)}</figcaption>
          </figure>`
        : `<div class="hx-ev-ribbon"><span>${esc(node.title)}</span><span>${esc(metaLine)}</span></div>`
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

function topForkPath(layout) {
  if (layout === 'fork3-right2' || layout === 'fork3-left2') return 'M150 0V24 M50 24V12H250V24';
  if (layout === 'fork2-both2') return 'M150 0V12 M75 24V12H225V24';
  return '';
}

function bottomJoinPath(layout) {
  if (layout === 'fork3-right2') return 'M150 0V12H250V0 M200 12V24';
  if (layout === 'fork3-left2') return 'M50 0V12H150V0 M100 12V24';
  if (layout === 'fork2-both2') return 'M75 0V12H225V0 M150 12V24';
  return '';
}

function endAlignClass(layout) {
  if (layout === 'fork3-left2') return 'is-left';
  if (layout === 'fork2-both2' || layout === 'linear') return 'is-center';
  return 'is-right';
}

export function mountStoryTree(el, strongholds, view = {}, ctx = {}) {
  if (!el) return;
  const saveKey = ctx.saveKey || 'offline';
  const ownTreeId = resolveDefaultTreeId(ctx.save, ctx.catalog);
  const ownTree = ownTreeId ? getStoryTree(ownTreeId) : null;

  if (!view.treeId || !STORY_TREES.some((t) => t.id === view.treeId)) {
    view.treeId = ownTreeId || 'changchun';
  }

  const majorTrees = STORY_TREES.filter((t) => t.group === 'major');
  const minorTrees = STORY_TREES.filter((t) => t.group !== 'major');

  function showEventModal(tree, node) {
    const html = buildEventHtml(tree, node, ctx.art);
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

  function renderAll() {
    const tree = getStoryTree(view.treeId);
    const nodes = getTreeNodes(tree);
    const isSelf = isPlayerOwnedTree(tree, ctx.save, ctx.catalog);
    const { held, result } = evaluateStoryTree(tree, strongholds, {
      save: ctx.save,
      vassals: isSelf ? (ctx.vassals || []) : [],
      isSelf,
    });
    const confirmed = loadConfirmed(tree, saveKey, ctx.save?.storyTreeConfirmed?.[tree.id]);

    const isSiteHeld = (node, id) => {
      const st = result.get(node.id);
      if (st?.heldSites) return st.heldSites.has(id);
      return held.has(id);
    };

    const citySpan = (node, id) => {
      const ok = isSiteHeld(node, id);
      return `<span class="${ok ? 'hx-owned' : ''}">${ok ? '✓ ' : ''}${esc(cityName(id))}</span>`;
    };

    function nodeState(node) {
      const st = result.get(node.id);
      const isConfirmed = confirmed.has(node.id);
      const sites = node.sites || [];
      if (isConfirmed && st.done) return { ...st, confirmed: true, state: 'confirmed', label: '已确认' };
      if (isConfirmed && !st.done) {
        return {
          ...st,
          confirmed: true,
          state: 'confirmed-lost',
          label: sites.length ? '已确认 · 失守' : '已确认 · 条件变更',
        };
      }
      if (st.done) return { ...st, confirmed: false, state: 'claimable', label: '可确认' };
      if (!st.ready) return { ...st, confirmed: false, state: 'locked', label: '待前置' };
      if (typeof node.check === 'function') return { ...st, confirmed: false, state: 'pending', label: '未达成' };
      const label = sites.length > 1 ? `${st.count}/${sites.length}` : '未达成';
      return { ...st, confirmed: false, state: 'pending', label };
    }

    function nodeSubHtml(node) {
      const parts = [];
      if ((node.sites || []).length) {
        parts.push(node.sites.map((id) => citySpan(node, id)).join(' · '));
      }
      if (node.badge) {
        parts.push(`<span class="hx-node-badge">${esc(node.badge)}</span>`);
      }
      return parts.join(' · ');
    }

    function tile(node) {
      const st = nodeState(node);
      return `<button type="button" class="hx-node" data-site="${esc(node.id)}" data-done="${st.done}" data-state="${st.state}">
        <b>${esc(node.title)}</b><div>${nodeSubHtml(node)}</div><small>${esc(st.label)}</small></button>`;
    }

    const line = (done) => `<i class="hx-line ${done ? 'hx-ink' : ''}"></i>`;
    const confirmedCount = nodes.filter((n) => confirmed.has(n.id)).length;
    const doneCount = nodes.filter((n) => result.get(n.id)?.done).length;
    const progressText = confirmedCount
      ? `已确认 ${confirmedCount}/${nodes.length}`
      : `已达成 ${doneCount}/${nodes.length}`;

    const optionHtml = (t) => {
      const mark = ownTreeId === t.id ? '（当前主角）' : '';
      return `<option value="${esc(t.id)}"${t.id === tree.id ? ' selected' : ''}>${esc(t.lordName)} · ${esc(t.title)}${mark}</option>`;
    };

    const routes = tree.routes || [];
    const colsClass = tree.layout === 'linear' ? 'is-cols-1' : routes.length === 2 ? 'is-cols-2' : 'is-cols-3';
    const topSvg = topForkPath(tree.layout);
    const bottomSvg = tree.end ? bottomJoinPath(tree.layout) : '';
    const rootDone = Boolean(result.get(tree.root.id)?.done);

    const routesHtml = routes.length
      ? `<div class="hx-routes ${colsClass}">${routes
          .map(
            (route) =>
              `<div>${route
                .map((n, i) => (i ? line(Boolean(result.get(route[i - 1].id)?.done)) : '') + tile(n))
                .join('')}</div>`
          )
          .join('')}</div>`
      : '';

    const endHtml = tree.end
      ? `${
          bottomSvg
            ? `<svg class="hx-fork" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true"><path d="${bottomSvg}"/></svg>`
            : line(Boolean(routes[0]?.length ? result.get(routes[0].at(-1).id)?.done : rootDone))
        }<div class="hx-end ${endAlignClass(tree.layout)}">${tile(tree.end)}</div>`
      : '';

    const sideNodes = Array.isArray(tree.sideNodes) ? tree.sideNodes : [];
    const sideHtml = sideNodes.length
      ? `<div class="hx-side-wrap" data-hx-side-wrap>${sideNodes
          .map((sn) => {
            const actionState = ctx.storyActions?.[sn.id] || null;
            const isDone = Boolean(actionState?.done);
            const canExec = Boolean(actionState?.canExecute) && ctx.mode === 'live' && !ctx.busy && !ctx.inBattle;
            const stateCls = isDone ? 'is-done' : actionState?.canExecute ? 'is-ready' : '';
            const statusText = isDone
              ? `已于 ${actionState.doneDate || '先前'} 缔结 · 朱邪鞍山已携灵武归附为封臣`
              : actionState?.canExecute
                ? '河西五城已定，条件满足，可立即缔结「长鞍之缘」'
                : actionState?.reason || '须先实控河西五城（瓜州、敦煌、酒泉、张掖、武威）';
            return `<div class="hx-side-card ${stateCls}" data-side-action-card="${esc(sn.id)}">
              <div class="hx-side-head">
                <strong>${esc(sn.title)}</strong>
                <span class="hmi-badge ${isDone ? 'good' : actionState?.canExecute ? 'seal' : 'gold'}">${esc(isDone ? '已归附 · 封臣' : sn.badge || '专属支线')}</span>
              </div>
              <p class="hx-side-desc">${esc(sn.summary || '')}</p>
              <div class="hx-side-foot">
                <span class="hx-state-note ${isDone ? 'is-confirmed' : actionState?.canExecute ? 'is-ready' : ''}">${esc(statusText)}</span>
                <div class="badge-row">
                  ${
                    isDone
                      ? `<button type="button" class="hx-confirm-btn is-replay" data-hx-side-replay="${esc(sn.id)}">重温事件</button>`
                      : `<button type="button" class="hx-confirm-btn ${canExec ? 'is-claimable' : ''}" data-hx-side-exec="${esc(sn.id)}" ${canExec ? '' : 'disabled'}>触发长鞍之缘</button>`
                  }
                </div>
              </div>
            </div>`;
          })
          .join('')}</div>`
      : '';

    el.dataset.storyTree = tree.id;
    el.setAttribute('aria-label', `${tree.lordName}任务树：${tree.title}`);
    el.innerHTML = `<header>
      <div class="hx-head-left">
        <h2>${esc(tree.lordName)}　${esc(tree.title)}</h2>
        <span class="hx-progress">${progressText}</span>
        ${isSelf ? '<span class="hx-owner-tag">当前主角</span>' : ''}
      </div>
      <button type="button" class="hx-fold"></button>
    </header>
    <div class="hx-switcher">
      <div class="hx-switcher-left">
        <label class="hx-switch-label" for="hx-tree-select">867 特殊舰娘</label>
        <select id="hx-tree-select" class="hx-select" data-hx-tree-select aria-label="切换 867 特殊舰娘任务树">
          <optgroup label="主力大工程与故事循环（${majorTrees.length} 位）">
            ${majorTrees.map(optionHtml).join('')}
          </optgroup>
          <optgroup label="867 特殊舰娘支线（${minorTrees.length} 位）">
            ${minorTrees.map(optionHtml).join('')}
          </optgroup>
        </select>
        ${
          ownTree && ownTree.id !== tree.id
            ? `<button type="button" class="hx-back-own" data-hx-back-own>回到${esc(ownTree.lordName)}</button>`
            : ''
        }
      </div>
      ${tree.subtitle ? `<span class="hx-tree-sub">${esc(tree.subtitle)}</span>` : ''}
    </div>
    <div class="hx-body"><div class="hx-map" data-layout="${esc(tree.layout)}">
      <div class="hx-stem">${tile(tree.root)}</div>
      ${
        routes.length
          ? topSvg
            ? `<svg class="hx-fork" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true"><path d="${topSvg}"/></svg>`
            : `<div class="hx-stem-link">${line(rootDone)}</div>`
          : ''
      }
      ${routesHtml}
      ${endHtml}
    </div><section class="hx-detail" aria-live="polite"></section>${sideHtml}</div>`;

    const body = el.querySelector('.hx-body');
    const fold = el.querySelector('.hx-fold');
    const selectEl = el.querySelector('[data-hx-tree-select]');
    const backBtn = el.querySelector('[data-hx-back-own]');

    function collapse(value) {
      view.folded = body.hidden = value;
      fold.textContent = value ? '展开任务树' : '收起任务树';
      fold.setAttribute('aria-expanded', String(!value));
    }

    function selectNode(n) {
      if (!n) return;
      view.selected = n.id;
      el.querySelectorAll('[data-site]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.site === n.id)));
      const st = nodeState(n);
      const need = st.parents.length
        ? '已达成' +
          st.parents
            .map((p) => {
              const pSites = (p.sites || []).map(cityName).join('、');
              return '「' + p.title + '」' + (pSites ? '（' + pSites + '）' : '');
            })
            .join('及')
        : '无前置';
      const sites = n.sites || [];
      const target =
        n.targetHint ||
        (sites.length ? `${tree.lordName}控制${sites.map(cityName).join('、')}` : n.badge || '达成对应剧情条件');

      let actionHtml = '';
      if (st.done && !st.confirmed) {
        actionHtml = `<div class="hx-actions">
          <span class="hx-state-note is-ready">条件已达成，点击确认以展开事件回响</span>
          <button type="button" class="hx-confirm-btn is-claimable" data-hx-confirm>确认完成</button>
        </div>`;
      } else if (st.confirmed) {
        const note = st.done
          ? '已确认完成（本地记录）'
          : sites.length
            ? '曾确认完成，当前据点控制已变化'
            : '曾确认完成，当前判定条件已变化';
        actionHtml = `<div class="hx-actions">
          <span class="hx-state-note is-confirmed">${note}</span>
          <button type="button" class="hx-confirm-btn is-replay" data-hx-replay>重温事件</button>
        </div>`;
      } else {
        let tip = '';
        if (!st.ready) {
          tip = '请先完成前置节点';
        } else if (typeof n.check === 'function') {
          const missing = sites.filter((id) => !isSiteHeld(n, id)).map(cityName);
          tip = missing.length ? `尚缺 ${missing.join('、')}` : `尚待满足：${n.targetHint || n.badge || '节点条件'}`;
        } else {
          const missing = sites.filter((id) => !isSiteHeld(n, id)).map(cityName);
          tip = missing.length ? `尚缺 ${missing.join('、')}` : '尚未达成';
        }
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
        confirmBtn.onclick = async () => {
          if (ctx.mode === 'live' && typeof ctx.onAction === 'function') {
            if (ctx.busy) return;
            const ev = n.event || {};
            const sites = n.sites || [];
            const metaLine = sites.length ? sites.map(cityName).join(' · ') : (n.badge || tree.lordName);
            confirmBtn.disabled = true;
            try {
              const res = await ctx.onAction('story_event', {
                treeId: tree.id,
                treeTitle: tree.title,
                nodeId: n.id,
                nodeTitle: n.title,
                event: {
                  id: `${tree.id}:${n.id}`,
                  kind: 'story_tree',
                  kicker: ev.kicker || tree.title,
                  title: ev.title || n.title,
                  badge: `${n.title} · ${metaLine}`,
                  quote: ev.quote || '',
                  paragraphs: Array.isArray(ev.paragraphs) ? ev.paragraphs : [],
                  cg: ev.cg || null,
                  confirmLabel: ev.confirmLabel || '收阅',
                },
              });
              if (res) {
                confirmed.add(n.id);
                saveConfirmed(tree, saveKey, confirmed);
                renderAll();
              }
            } finally {
              if (confirmBtn.isConnected) confirmBtn.disabled = false;
            }
            return;
          }
          confirmed.add(n.id);
          saveConfirmed(tree, saveKey, confirmed);
          renderAll();
          showEventModal(tree, n);
        };
      }
      const replayBtn = detail.querySelector('[data-hx-replay]');
      if (replayBtn) {
        replayBtn.onclick = () => showEventModal(tree, n);
      }
    }

    if (selectEl) {
      selectEl.onchange = () => {
        view.treeId = selectEl.value;
        view.selected = null;
        renderAll();
      };
    }
    if (backBtn && ownTree) {
      backBtn.onclick = () => {
        view.treeId = ownTree.id;
        view.selected = null;
        renderAll();
      };
    }
    fold.onclick = () => collapse(!view.folded);
    body.onclick = (e) => {
      const sideExec = e.target.closest('[data-hx-side-exec]');
      if (sideExec && !sideExec.disabled) {
        ctx.onAction?.('story_action', { id: sideExec.dataset.hxSideExec });
        return;
      }
      const sideReplay = e.target.closest('[data-hx-side-replay]');
      if (sideReplay) {
        const sn = sideNodes.find((x) => x.id === sideReplay.dataset.hxSideReplay);
        if (sn) showEventModal(tree, sn);
        return;
      }
      const btn = e.target.closest('[data-site]');
      if (btn) selectNode(nodes.find((n) => n.id === btn.dataset.site));
    };
    collapse(Boolean(view.folded));
    selectNode(nodes.find((n) => n.id === view.selected) || tree.root);
  }

  renderAll();
}

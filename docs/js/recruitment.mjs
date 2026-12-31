import { escapeHtml as esc, getProtagonistInfo, resolveCharacterPortraitUri, renderPortraitImage, ICONS } from './format.mjs?v=cb62723f';

const pools = { ship: '舰娘抽卡', griffin: '格里芬支援', arknights: '罗德岛寻访' };
const poolIcons = { ship: ICONS.anchor, griffin: ICONS.griffin, arknights: ICONS.arknights };
const pageSize = 12;

function portrait(person, store, full = false) {
  const options = { id: person.id, mode: full ? 'full' : 'avatar', w: full ? 640 : 128 };
  const src = resolveCharacterPortraitUri(person.name, store.catalog, store.art, options);
  const mark = `<span class="muster-mark" aria-hidden="true">${esc(person.name[0])}</span>`;
  return `<span class="muster-image">${mark}${renderPortraitImage(person.name, src, { ...options, className: 'muster-portrait', decorative: true })}</span>`;
}

function bindImages(root) {
  for (const img of root.querySelectorAll('.muster-image img')) {
    img.onerror = () => img.remove();
    if (!img.hidden && img.complete && !img.naturalWidth) img.remove();
  }
}

export function showArrival({ picked, message }, store, openModal, closeModal) {
  openModal(`<section class="muster-arrival">${portrait(picked, store, true)}
    <h3>${esc(picked.name)}</h3><p>${esc(message)}</p>
    ${picked.quote ? `<p class="fangsong">${esc(picked.quote)}</p>` : ''}
    <button class="strat-btn is-primary">返回行营</button></section>`, sheet => {
    bindImages(sheet);
    const close = sheet.querySelector('button');
    close.onclick = closeModal;
    close.focus();
  });
}

export function openRecruitment({ pool, store, openModal, closeModal, executeAction }) {
  const save = store.save;
  const live = Boolean(store.activeSaveId && store.mode === 'live');
  const gold = getProtagonistInfo(save, store.catalog).gold;
  openModal(`<section class="muster">
    <header class="settings-head"><h3>${ICONS.spark} 抽卡与支援</h3><button class="action-pill-btn" data-close>关闭</button></header>
    <nav aria-label="抽卡方式">${Object.entries(pools).map(([id,label]) => {
      const lockedTag = store.options?.drawPools?.[id]?.unlocked === false ? '（未解锁）' : '';
      return `<button class="action-pill-btn" data-pool="${id}">${poolIcons[id] || ''}<span>${label}${lockedTag}</span></button>`;
    }).join('')}</nav>
    <div class="muster-tools"><input type="search" class="field-input" aria-label="搜索人选" placeholder="姓名、编号、国别或舰种">
      <button class="strat-btn is-gold" data-random>${ICONS.dice}<span>随机抽卡</span></button></div>
    <p role="status"></p><div class="muster-list"></div>
    <footer><button class="action-pill-btn" data-prev>上一页</button><span class="num"></span><button class="action-pill-btn" data-next>下一页</button></footer>
  </section>`, sheet => {
    sheet.classList.add('is-wide');
    const root = sheet.querySelector('.muster');
    const get = selector => root.querySelector(selector);
    const list = get('.muster-list'), search = get('input'), random = get('[data-random]');
    const status = get('[role=status]'), prev = get('[data-prev]'), next = get('[data-next]');
    get('[data-close]').onclick = closeModal;
    let rows = [], page = 0, request = 0, cost;
    function poolGate() {
      const info = store.options?.drawPools?.[pool];
      return {
        locked: Boolean(info && info.unlocked === false),
        reason: info?.reason || '',
        cost: info?.cost ?? (pool === 'ship' ? (store.options?.effects?.holyBuildCost ?? 100) : 100),
      };
    }
    function draw(id) {
      const gate = poolGate();
      if (store.save !== save || !live || store.busy || save.battle || gate.locked || gold < cost || !rows.length) return;
      closeModal();
      executeAction('draw', id ? { pool, id } : { pool });
    }
    function render() {
      const gate = poolGate();
      cost = gate.cost;
      const term = search.value.trim().toLowerCase();
      const matches = rows.filter(c => [c.name,c.id,c.nation,c.hull].join(' ').toLowerCase().includes(term));
      const reason = !live
        ? '样例仅供浏览，建档后可抽卡'
        : save.battle
          ? '交战中不可抽卡'
          : store.busy
            ? '正在处理行动'
            : gate.locked
              ? (gate.reason || '该卡池尚未解锁')
              : gold < cost
                ? '金币不足'
                : '';
      random.disabled = !!reason || !rows.length;
      random.innerHTML = gate.locked ? `${ICONS.lock}<span>未解锁</span>` : `${ICONS.dice}<span>全池随机 · ${cost} 金</span>`;
      status.textContent = `${reason || `持有 ${gold} 金`} · 每次 ${cost} 金 · ${matches.length} / ${rows.length} 人`;
      list.innerHTML = matches.slice(page*pageSize,(page+1)*pageSize).map(c => `
        <button class="muster-pick" data-pick-id="${esc(c.id)}" ${random.disabled ? 'disabled' : ''}>
          ${portrait(c,store)}<span><strong>${esc(c.name)}</strong><small>${esc([c.nation,c.hull].filter(Boolean).join(' · ') || c.id)}</small></span>
          <span>指名</span></button>`).join('') || `<p>${rows.length ? '没有匹配的人选' : '本池暂无可召集人选'}</p>`;
      bindImages(list);
      prev.disabled = page === 0;
      next.disabled = (page+1)*pageSize >= matches.length;
      get('footer span').textContent = `${matches.length ? page+1 : 0} / ${Math.ceil(matches.length/pageSize)}`;
    }
    async function load(key) {
      pool = key;
      const token = ++request;
      cost = poolGate().cost;
      for (const btn of root.querySelectorAll('[data-pool]')) {
        btn.setAttribute('aria-pressed', btn.dataset.pool === key);
        btn.classList.toggle('is-active', btn.dataset.pool === key);
      }
      page = 0;
      rows = [];
      search.value = list.innerHTML = get('footer span').textContent = '';
      search.disabled = random.disabled = prev.disabled = next.disabled = true;
      status.textContent = '正在读取名单…';
      try {
        const data = live ? await store.api.get(`/saves/${save.id}/pools/${key}`)
          : await previewPool(key);
        if (token !== request || !root.isConnected) return;
        rows = data;
        search.disabled = false;
        render();
      } catch (error) {
        if (token === request) status.textContent = `读取失败：${error.message}。点击分类重试。`;
      }
    }
    for (const btn of root.querySelectorAll('[data-pool]')) btn.onclick = () => load(btn.dataset.pool);
    search.oninput = () => { page = 0; render(); };
    prev.onclick = () => { page--; render(); };
    next.onclick = () => { page++; render(); };
    random.onclick = () => draw();
    list.onclick = e => {
      const button = e.target.closest('[data-pick-id]');
      if (button && !button.disabled) draw(button.dataset.pickId);
    };
    root.onkeydown = e => {
      if (e.key !== 'Tab') return;
      const controls = [...root.querySelectorAll('button:enabled,input:enabled')];
      if (e.target === (e.shiftKey ? controls[0] : controls.at(-1))) {
        e.preventDefault();
        (e.shiftKey ? controls.at(-1) : controls[0]).focus();
      }
    };
    load(pool);
    get(`[data-pool="${pool}"]`).focus();
  });
}

async function previewPool(key) {
  const response = await fetch(`/preview-api/pools/${key}`);
  if (!response.ok) throw Error(`名单接口 HTTP ${response.status}`);
  return response.json();
}

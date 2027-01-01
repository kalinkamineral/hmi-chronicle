// CK3《幻萌入侵》模组立绘换装鉴赏、CG 灯箱与全量原画图鉴弹窗

import {
  escapeHtml,
  getCharSkinPref,
  setCharSkinPref,
  buildModImgUrl,
  resolveEventCg,
} from './format.mjs?v=bf7a177f';

const POOL_LABELS = {
  wsg: '战舰少女',
  gf: '格里芬人形',
  ark: '罗德岛干员',
  misc: '异闻杂项',
  deepsea: '深海栖舰',
  ct: '异界来客',
};

const GALLERY_CATEGORIES = [
  { id: 'generated_cg', label: '生图 CG' },
  { id: 'loading_screens', label: '加载原画' },
  { id: 'event_story', label: '故事与超事件' },
  { id: 'great_projects', label: '大型工程' },
  { id: 'districts', label: '地标风物' },
  { id: 'event_scenes', label: '事件场景' },
  { id: 'thronerooms', label: '宫廷王座' },
  { id: 'oath_scenes', label: '誓约 CG' },
  { id: 'letter_scenes', label: '情书约会' },
  { id: 'portraits_wsg', label: '舰娘立绘' },
  { id: 'portraits_gf', label: '少前立绘' },
  { id: 'portraits_ark', label: '方舟立绘' },
  { id: 'portraits_misc', label: '杂项立绘' },
  { id: 'portraits_deepsea', label: '深海栖舰' },
  { id: 'portraits_ct', label: '异界来客' },
];

const BACKDROP_KEYS = [
  { id: 'backdrop_port', label: '港区王座' },
  { id: 'backdrop_sakura', label: '樱庭茶轩' },
  { id: 'backdrop_beach', label: '碧海晴滩' },
  { id: 'backdrop_dating', label: '黄昏回廊' },
  { id: 'backdrop_night', label: '夜灯内室' },
  { id: 'none', label: '暗底原图' },
];

export function openCgLightbox({ src, title = '', subtitle = '', items = null, startIndex = 0 }) {
  if (!src && !(items && items.length)) return;
  const list = items && items.length ? items : [{ src, title, subtitle }];
  let idx = Math.max(0, Math.min(list.length - 1, startIndex));

  const existing = document.getElementById('hmi-cg-lightbox');
  if (existing) existing.querySelector('[data-lb-close]').click();

  const el = document.createElement('dialog');
  el.id = 'hmi-cg-lightbox';
  el.className = 'cg-lightbox';
  el.setAttribute('aria-label', '查看大图');
  el.setAttribute('aria-modal', 'true');

  const render = () => {
    const cur = list[idx];
    el.innerHTML = `
      <div class="cg-lightbox-inner">
        <div class="cg-lightbox-head">
          <div class="cg-lightbox-meta">
            <strong>${escapeHtml(cur.title || '模组 CG 鉴赏')}</strong>
            ${cur.subtitle ? `<span>${escapeHtml(cur.subtitle)}</span>` : ''}
          </div>
          <div class="cg-lightbox-actions">
            ${
              list.length > 1
                ? `<span class="num cg-lightbox-count">${idx + 1} /${list.length}</span>
                   <button type="button" class="action-pill-btn" data-lb-nav="-1">上一张</button>
                   <button type="button" class="action-pill-btn" data-lb-nav="1">下一张</button>`
                : ''
            }
            <button type="button" class="action-pill-btn" data-lb-close>关闭（Esc）</button>
          </div>
        </div>
        <div class="cg-lightbox-stage">
          <img src="${escapeHtml(cur.src)}" alt="${escapeHtml(cur.title || '')}" draggable="false">
        </div>
      </div>
    `;
    el.querySelector('[data-lb-close]').onclick = close;
    el.querySelectorAll('[data-lb-nav]').forEach((btn) => {
      btn.onclick = () => {
        idx = (idx + Number(btn.dataset.lbNav) + list.length) % list.length;
        render();
      };
    });
  };

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (list.length > 1 && e.key === 'ArrowRight') {
      idx = (idx + 1) % list.length;
      render();
    } else if (list.length > 1 && e.key === 'ArrowLeft') {
      idx = (idx - 1 + list.length) % list.length;
      render();
    }
  };

  const close = () => {
    window.removeEventListener('keydown', onKey, true);
    el.close();
    el.remove();
  };

  el.addEventListener('click', (e) => {
    if (e.target === el) close();
  });
  window.addEventListener('keydown', onKey, true);
  document.body.appendChild(el);
  render();
  el.showModal();
}

export async function openCharacterGalleryModal({
  id = '',
  name = '',
  art,
  openModal,
  closeModal,
  toast,
  onSkinChanged,
}) {
  if (!art?.modArt?.available) {
    toast?.(art?.modArt?.error || '尚未挂载模组美术库，仅显示基础立绘。', { error: true });
    return;
  }
  openModal(
    `
    <div class="settings-head">
      <div>
        <h3>${escapeHtml(name || id || '角色立绘')} · CK3 模组图鉴</h3>
        <p>正在读取全套立绘、换装与誓约 CG…</p>
      </div>
      <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
    </div>
    <div class="empty-state">正在加载立绘…</div>
    `,
    async (sheet) => {
      sheet.classList.add('is-wide', 'is-gallery-sheet');
      const loadingClose = sheet.querySelector('[data-close-modal]');
      loadingClose.onclick = closeModal;
      try {
        const qs = new URLSearchParams();
        if (id) qs.set('id', id);
        if (name) qs.set('name', name);
        const res = await fetch(`https://hmi-chronicle-art.fnv-workshop.workers.dev/mod-art/character?${qs.toString()}`);
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || '未在模组中找到该角色立绘');
        }
        const detail = await res.json();
        if (!loadingClose.isConnected) return;
        renderCharacterDetailSheet(sheet, detail, { art, closeModal, toast, onSkinChanged, displayName: name || detail.name });
      } catch (err) {
        if (!loadingClose.isConnected) return;
        sheet.innerHTML = `
          <div class="settings-head">
            <div><h3>${escapeHtml(name || '角色立绘')}</h3><p>未能读取模组立绘</p></div>
            <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
          </div>
          <div class="empty-state">${escapeHtml(err.message || '读取失败')}</div>
        `;
        sheet.querySelector('[data-close-modal]').onclick = closeModal;
      }
    }
  );
}

function renderCharacterDetailSheet(sheet, detail, { art, closeModal, toast, onSkinChanged, displayName = detail.name }) {
  const savedPref = getCharSkinPref(detail.id);
  let skinIdx = 0;
  let showDamaged = false;
  if (savedPref) {
    const found = detail.skins.findIndex((s) => s.code === savedPref.code || s.normal === savedPref.path || s.damaged === savedPref.path);
    if (found >= 0) {
      skinIdx = found;
      showDamaged = Boolean(savedPref.damaged && detail.skins[found].damaged);
    }
  }
  let activeSubTab = 'skins'; // 'skins' | 'oath' | 'letter'
  let backdropId = 'none';

  const draw = () => {
    const skin = detail.skins[skinIdx] || detail.skins[0];
    const canDamaged = Boolean(skin?.damaged);
    const useDamaged = showDamaged && canDamaged;
    const activeRel = useDamaged ? skin.damaged : skin.normal || skin.damaged;
    const activeUrl = useDamaged ? skin.damagedUrl : skin.normalUrl || skin.damagedUrl;
    const backdropCg = backdropId !== 'none' ? resolveEventCg(backdropId, art) : null;
    const curPref = getCharSkinPref(detail.id);
    const isPinned = Boolean(curPref && curPref.path === activeRel);
    const metaLine = [POOL_LABELS[detail.pool] || detail.pool, detail.nation, detail.hull, detail.id].filter(Boolean).join(' · ');

    sheet.innerHTML = `
      <div class="settings-head" style="margin-bottom:10px">
        <div>
          <h3>${escapeHtml(displayName)}</h3>
          <p>${escapeHtml(metaLine)}</p>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button type="button" class="action-pill-btn ${activeSubTab === 'skins' ? 'is-active' : ''}" data-subtab="skins">立绘换装 (${detail.skins.length})</button>
          ${
            detail.oathCgs.length
              ? `<button type="button" class="action-pill-btn ${activeSubTab === 'oath' ? 'is-active' : ''}" data-subtab="oath">誓约 CG (${detail.oathCgs.length})</button>`
              : ''
          }
          ${
            detail.letterCgs.length
              ? `<button type="button" class="action-pill-btn ${activeSubTab === 'letter' ? 'is-active' : ''}" data-subtab="letter">情书约会 (${detail.letterCgs.length})</button>`
              : ''
          }
          <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
        </div>
      </div>

      ${
        activeSubTab === 'skins'
          ? `
        <div class="char-art-layout">
          <div class="char-art-stage" ${backdropCg ? `style="background-image:url('${escapeHtml(backdropCg.url)}')"` : ''}>
            <div class="char-art-stage-scrim"></div>
            <img class="char-art-stand" src="${escapeHtml(buildModImgUrl(skin.mod, activeRel, 'full', 640))}" alt="${escapeHtml(displayName)}" data-open-stand-lb>
            <div class="char-art-stage-bar">
              <span class="hmi-badge gold">${escapeHtml(skin.label)}${useDamaged ? ' · 大破' : ''}</span>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${
                  canDamaged
                    ? `<button type="button" class="action-pill-btn ${useDamaged ? 'is-active' : ''}" id="btn-toggle-damaged">${useDamaged ? '切回常态' : '大破立绘'}</button>`
                    : ''
                }
                <button type="button" class="strat-btn ${isPinned ? 'is-gold' : 'is-seal'}" id="btn-pin-skin">
                  ${isPinned ? '已设为当前立绘 ✓' : '设为游戏内立绘'}
                </button>
              </div>
            </div>
          </div>

          <div class="char-art-sidebar">
            ${
              detail.quote
                ? `<div class="char-art-quote fangsong">「${escapeHtml(detail.quote)}」</div>`
                : ''
            }
            <div class="char-art-block">
              <div class="char-art-block-hd">全部装扮（${detail.skins.length}）</div>
              <div class="char-skin-grid">
                ${detail.skins
                  .map(
                    (sk, i) => `
                  <button type="button" class="char-skin-card ${i === skinIdx ? 'is-active' : ''}" data-skin-idx="${i}">
                    <img src="${escapeHtml(buildModImgUrl(sk.mod, sk.normal || sk.damaged, 'full', 224))}" alt="${escapeHtml(sk.label)}" loading="lazy">
                    <span>${escapeHtml(sk.label)}</span>
                  </button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="char-art-block">
              <div class="char-art-block-hd">鉴赏背景（CK3 宫廷原画）</div>
              <div class="badge-row">
                ${BACKDROP_KEYS.map(
                  (b) => `
                  <button type="button" class="action-pill-btn ${backdropId === b.id ? 'is-active' : ''}" data-backdrop="${b.id}" style="min-height:24px;padding:2px 8px;font-size:11.5px">${escapeHtml(b.label)}</button>`
                ).join('')}
              </div>
            </div>
          </div>
        </div>`
          : renderCharCgGrid(activeSubTab === 'oath' ? detail.oathCgs : detail.letterCgs, displayName)
      }
    `;

    sheet.querySelector('[data-close-modal]').onclick = closeModal;
    sheet.querySelectorAll('[data-subtab]').forEach((b) => {
      b.onclick = () => {
        activeSubTab = b.dataset.subtab;
        draw();
      };
    });
    sheet.querySelectorAll('[data-skin-idx]').forEach((b) => {
      b.onclick = () => {
        skinIdx = Number(b.dataset.skinIdx);
        if (!detail.skins[skinIdx]?.damaged) showDamaged = false;
        draw();
      };
    });
    sheet.querySelectorAll('[data-backdrop]').forEach((b) => {
      b.onclick = () => {
        backdropId = b.dataset.backdrop;
        draw();
      };
    });
    const dmgBtn = sheet.querySelector('#btn-toggle-damaged');
    if (dmgBtn) {
      dmgBtn.onclick = () => {
        showDamaged = !showDamaged;
        draw();
      };
    }
    const pinBtn = sheet.querySelector('#btn-pin-skin');
    if (pinBtn) {
      pinBtn.onclick = () => {
        try {
          setCharSkinPref(detail.id, {
            mod: skin.mod, path: activeRel, code: skin.code, damaged: useDamaged,
          });
        } catch (err) {
          toast(`无法保存换装：${err.message}`, { error: true });
          return;
        }
        toast?.(`已将「${displayName}」的立绘切换为：${skin.label}${useDamaged ? '（大破）' : ''}`);
        onSkinChanged?.();
        draw();
      };
    }
    const standImg = sheet.querySelector('[data-open-stand-lb]');
    if (standImg) {
      standImg.onclick = () => {
        openCgLightbox({
          src: activeUrl,
          title: `${displayName} · ${skin.label}${useDamaged ? '（大破）' : ''}`,
          subtitle: metaLine,
        });
      };
    }
    const cgList = activeSubTab === 'oath' ? detail.oathCgs : detail.letterCgs;
    sheet.querySelectorAll('[data-cg-idx]').forEach((card) => {
      card.onclick = () => {
        const idx = Number(card.dataset.cgIdx);
        openCgLightbox({
          items: cgList.map((c) => ({
            src: c.fullUrl,
            title: `${detail.name} · ${c.label}`,
            subtitle: activeSubTab === 'oath' ? '誓约 CG' : '情书约会',
          })),
          startIndex: idx,
        });
      };
    });
  };

  draw();
}

function renderCharCgGrid(list, charName) {
  if (!list.length) {
    return '<div class="empty-state">暂无对应 CG。</div>';
  }
  return `
    <div class="cg-grid">
      ${list
        .map(
          (cg, i) => `
        <button type="button" class="cg-card" data-cg-idx="${i}">
          <img src="${escapeHtml(cg.thumbUrl)}" alt="${escapeHtml(cg.label)}" loading="lazy">
          <div class="cg-card-cap">
            <strong>${escapeHtml(charName)}</strong>
            <span>${escapeHtml(cg.label)}</span>
          </div>
        </button>`
        )
        .join('')}
    </div>
  `;
}

export async function openModGalleryModal({
  art,
  openModal,
  closeModal,
  toast,
  onSkinChanged,
  initialCategory = 'loading_screens',
}) {
  const modArt = art?.modArt;
  const modAvailable = Boolean(modArt?.available);
  let activeCat = modAvailable ? initialCategory : 'generated_cg';
  let queryText = '';
  let offset = 0;
  const limit = 24;
  let pageRequest = 0;
  let generatedCgs = [];

  const refreshGeneratedCgs = async () => {
    try {
      const { listAllCgs } = await import('./cg-service.mjs?v=bf7a177f');
      generatedCgs = await listAllCgs();
    } catch {
      generatedCgs = [];
    }
  };
  await refreshGeneratedCgs();

  openModal(
    `
    <div class="settings-head">
      <div>
        <h3>立绘与 CG 鉴赏阁</h3>
        <p>正在读取图鉴…</p>
      </div>
      <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
    </div>
    <div class="empty-state">加载中…</div>
    `,
    async (sheet) => {
      sheet.classList.add('is-wide', 'is-gallery-sheet');
      sheet.querySelector('[data-close-modal]').onclick = closeModal;

      const renderShell = () => {
        const counts = modAvailable ? (modArt.counts || {}) : {};
        const gCounts = counts.gallery || {};
        const pCounts = counts.pools || {};
        const catCount = (id) => {
          if (id === 'generated_cg') return generatedCgs.length;
          if (!modAvailable) return 0;
          if (id.startsWith('portraits_')) return pCounts[id.slice('portraits_'.length)] || 0;
          return gCounts[id] || 0;
        };
        const mountedMods = modAvailable ? (modArt.mods || []).filter((m) => m.exists) : [];
        const subtitle = modAvailable
          ? `已收录 ${mountedMods.length}/${(modArt.mods || []).length} 个模组 · ${counts.characters || 0} 位角色立绘 · ${counts.cgs || 0} 张原画 · ${generatedCgs.length} 张生图 CG`
          : `在线模组图库当前离线 · 本机已收录 ${generatedCgs.length} 张 NovelAI 生图 CG`;

        sheet.innerHTML = `
          <div class="settings-head" style="margin-bottom:8px">
            <div>
              <h3>立绘与 CG 鉴赏阁</h3>
              <p>${escapeHtml(subtitle)}</p>
            </div>
            <button type="button" class="action-pill-btn" data-close-modal>关闭</button>
          </div>

          ${
            modAvailable
              ? `<div class="gallery-mod-pills">
                  ${(modArt.mods || [])
                    .map(
                      (m) => `
                    <span class="hmi-badge ${m.exists ? 'good' : ''}" title="${escapeHtml(m.id)}">${m.exists ? '✓' : '×'} ${escapeHtml(m.label.split('（')[0])}</span>`
                    )
                    .join('')}
                </div>`
              : ''
          }

          <div class="gallery-toolbar">
            <div class="gallery-cats">
              ${GALLERY_CATEGORIES.map((cat) => {
                const n = catCount(cat.id);
                if (cat.id !== 'generated_cg' && !n) return '';
                return `<button type="button" class="action-pill-btn ${cat.id === activeCat ? 'is-active' : ''}" data-gcat="${cat.id}">${escapeHtml(cat.label)} <span class="num">${n}</span></button>`;
              }).join('')}
            </div>
            <div class="gallery-search-row">
              <input id="gallery-search-input" class="field-input" placeholder="按角色名、舰种、地标或文件名检索…">
              <button type="button" class="strat-btn is-primary" id="btn-gallery-search">检索</button>
            </div>
          </div>

          <div id="gallery-body" class="gallery-body"><div class="empty-state">正在加载预览图…</div></div>
          <div id="gallery-pager" class="gallery-pager"></div>
        `;

        sheet.querySelector('[data-close-modal]').onclick = closeModal;
        sheet.querySelectorAll('[data-gcat]').forEach((btn) => {
          btn.onclick = () => {
            activeCat = btn.dataset.gcat;
            offset = 0;
            renderShell();
            loadPage();
          };
        });
        const searchInp = sheet.querySelector('#gallery-search-input');
        searchInp.value = queryText;
        const doSearch = () => {
          queryText = (searchInp?.value || '').trim();
          offset = 0;
          loadPage();
        };
        sheet.querySelector('#btn-gallery-search').onclick = doSearch;
        searchInp.onkeydown = (e) => {
          if (e.key === 'Enter') doSearch();
        };
      };

      const loadPage = async () => {
        const request = ++pageRequest;
        const bodyEl = sheet.querySelector('#gallery-body');
        const pagerEl = sheet.querySelector('#gallery-pager');
        if (!bodyEl) return;
        if (activeCat === 'generated_cg') {
          await refreshGeneratedCgs();
          if (pageRequest !== request || !bodyEl.isConnected) return;
          const kw = queryText.toLowerCase();
          const filtered = kw
            ? generatedCgs.filter((cg) =>
              `${cg.title || ''} ${cg.location || ''} ${cg.model || ''} ${cg.scenePrompt || ''} ${cg.baseCaption || ''}`.toLowerCase().includes(kw)
            )
            : generatedCgs;
          const total = filtered.length;
          const slice = filtered.slice(offset, offset + limit);
          if (!slice.length) {
            bodyEl.innerHTML = `<div class="empty-state">${kw ? '未找到匹配的生图 CG。' : '尚未生成 NovelAI CG。在「API设置 → NovelAI 生图 CG」配置密钥后，可在长卷任意回合点击「绘制本回 CG」。'}</div>`;
            pagerEl.innerHTML = '';
            return;
          }
          bodyEl.innerHTML = `
            <div class="cg-grid">
              ${slice.map((cg, idx) => `
                <div class="cg-card is-generated-cg" data-gencg-idx="${idx}">
                  <button type="button" class="cg-card-open" data-gencg-open="${idx}">
                    <img src="${escapeHtml(cg.thumbUrl)}" alt="${escapeHtml(cg.title || '生图 CG')}" loading="lazy">
                    <div class="cg-card-cap">
                      <strong>${escapeHtml(cg.title || `第 ${cg.revision} 纪画卷`)}</strong>
                      <span>${escapeHtml([cg.location, cg.model, cg.width && cg.height ? `${cg.width}×${cg.height}` : ''].filter(Boolean).join(' · '))}</span>
                    </div>
                  </button>
                  <button type="button" class="action-pill-btn cg-card-del" data-gencg-del="${escapeHtml(cg.id)}" title="删除此张生图 CG">删除</button>
                </div>
              `).join('')}
            </div>
          `;
          bodyEl.querySelectorAll('[data-gencg-open]').forEach((btn) => {
            btn.onclick = async () => {
              const idx = Number(btn.dataset.gencgOpen);
              const { getCgFullImage } = await import('./cg-service.mjs?v=bf7a177f');
              const resolved = await Promise.all(slice.map(async (item) => ({
                src: (await getCgFullImage(item.id)) || item.thumbUrl,
                title: item.title || `第 ${item.revision} 纪画卷`,
                subtitle: [item.location, item.model, `seed ${item.seed}`, item.scenePrompt].filter(Boolean).join(' · '),
              })));
              openCgLightbox({ items: resolved, startIndex: idx });
            };
          });
          bodyEl.querySelectorAll('[data-gencg-del]').forEach((btn) => {
            btn.onclick = async (e) => {
              e.stopPropagation();
              if (!confirm('确定删除这张已生成的 CG？')) return;
              const { deleteCg } = await import('./cg-service.mjs?v=bf7a177f');
              await deleteCg(btn.dataset.gencgDel);
              await refreshGeneratedCgs();
              renderShell();
              loadPage();
            };
          });
          const page = Math.floor(offset / limit) + 1;
          const totalPages = Math.max(1, Math.ceil(total / limit));
          pagerEl.innerHTML = `
            <span class="num" style="font-size:12px;color:var(--text-sub)">共 ${total} 张生图 CG · 第 ${page} /${totalPages} 页</span>
            <div style="display:flex;gap:6px">
              <button type="button" class="action-pill-btn" id="btn-gal-prev" ${offset <= 0 ? 'disabled' : ''}>上一页</button>
              <button type="button" class="action-pill-btn" id="btn-gal-next" ${offset + limit >= total ? 'disabled' : ''}>下一页</button>
            </div>
          `;
          pagerEl.querySelector('#btn-gal-prev').onclick = () => { offset = Math.max(0, offset - limit); loadPage(); };
          pagerEl.querySelector('#btn-gal-next').onclick = () => { if (offset + limit < total) { offset += limit; loadPage(); } };
          return;
        }
        bodyEl.innerHTML = '<div class="empty-state">正在读取图像…</div>';
        try {
          const qs = new URLSearchParams({ category: activeCat, q: queryText, offset: String(offset), limit: String(limit) });
          const res = await fetch(`https://hmi-chronicle-art.fnv-workshop.workers.dev/mod-art/gallery?${qs.toString()}`);
          if (!res.ok) throw new Error('读取图鉴失败');
          const lastData = await res.json();
          if (pageRequest !== request || !bodyEl.isConnected) return;
          const items = lastData.items || [];
          if (!items.length) {
            bodyEl.innerHTML = '<div class="empty-state">当前分类或检索词下未找到匹配图像。</div>';
            pagerEl.innerHTML = '';
            return;
          }

          const isPortraitCat = activeCat.startsWith('portraits_');
          bodyEl.innerHTML = `
            <div class="${isPortraitCat ? 'portrait-gallery-grid' : 'cg-grid'}">
              ${items
                .map((it, idx) =>
                  it.type === 'character'
                    ? `
                  <button type="button" class="portrait-gallery-card" data-gitem-idx="${idx}">
                    <img src="${escapeHtml(it.thumbUrl)}" alt="${escapeHtml(it.name)}" loading="lazy">
                    <div class="portrait-gallery-cap">
                      <strong>${escapeHtml(it.name)}</strong>
                      <span>${escapeHtml([it.nation, it.hull, `${it.skinCount}装`].filter(Boolean).join(' · '))}</span>
                      ${it.oathCount ? `<small>含 ${it.oathCount} 誓约CG</small>` : ''}
                    </div>
                  </button>`
                    : `
                  <button type="button" class="cg-card" data-gitem-idx="${idx}">
                    <img src="${escapeHtml(it.thumbUrl)}" alt="${escapeHtml(it.title)}" loading="lazy">
                    <div class="cg-card-cap">
                      <strong>${escapeHtml(it.title)}</strong>
                      <span>Mod ${escapeHtml(it.mod)}</span>
                    </div>
                  </button>`
                )
                .join('')}
            </div>
          `;

          bodyEl.querySelectorAll('[data-gitem-idx]').forEach((card) => {
            card.onclick = () => {
              const idx = Number(card.dataset.gitemIdx);
              const it = items[idx];
              if (!it) return;
              if (it.type === 'character') {
                openCharacterGalleryModal({
                  id: it.id,
                  name: it.name,
                  art,
                  openModal,
                  closeModal,
                  toast,
                  onSkinChanged,
                });
              } else {
                openCgLightbox({
                  items: items.map((x) => ({
                    src: x.fullUrl,
                    title: x.title,
                    subtitle: `CK3 Mod ${x.mod} · ${x.path}`,
                  })),
                  startIndex: idx,
                });
              }
            };
          });

          const total = lastData.total || 0;
          const page = Math.floor(offset / limit) + 1;
          const totalPages = Math.max(1, Math.ceil(total / limit));
          pagerEl.innerHTML = `
            <span class="num" style="font-size:12px;color:var(--text-sub)">共 ${total} 项 · 第 ${page} /${totalPages} 页</span>
            <div style="display:flex;gap:6px">
              <button type="button" class="action-pill-btn" id="btn-gal-prev" ${offset <= 0 ? 'disabled' : ''}>上一页</button>
              <button type="button" class="action-pill-btn" id="btn-gal-next" ${offset + limit >= total ? 'disabled' : ''}>下一页</button>
            </div>
          `;
          pagerEl.querySelector('#btn-gal-prev').onclick = () => {
            offset = Math.max(0, offset - limit);
            loadPage();
          };
          pagerEl.querySelector('#btn-gal-next').onclick = () => {
            if (offset + limit < total) {
              offset += limit;
              loadPage();
            }
          };
        } catch (err) {
          if (pageRequest !== request || !bodyEl.isConnected) return;
          bodyEl.innerHTML = `<div class="empty-state">${escapeHtml(err.message || '加载失败')}</div>`;
        }
      };

      renderShell();
      loadPage();
    }
  );
}

export function getModArtPreviewUrl(mod, relPath, mode = 'cg', w = 1280) {
  return buildModImgUrl(mod, relPath, mode, w);
}

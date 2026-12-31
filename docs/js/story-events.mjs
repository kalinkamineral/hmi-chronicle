import { escapeHtml as esc, buildModImgUrl } from './format.mjs?v=48ba2c5d';

const FALLBACK_OATH_CG = {
  mod: '3009113176',
  path: 'gfx/interface/illustrations/event_scenes/oath.dds',
};

function resolveCgUrl(cg, art) {
  if (!cg?.mod || !cg?.path) return '';
  if (!art?.modArt?.available) return '';
  return buildModImgUrl(cg.mod, cg.path, 'cg', 1280);
}

function buildStoryEventHtml(ev, index, total, art) {
  const cgUrl = resolveCgUrl(ev.cg, art);
  const stepTag = total > 1 ? ` · 第 ${index + 1} / ${total} 幕` : '';
  const kicker = `${ev.kicker || '大事记'}${stepTag}`;
  const nextText = index + 1 < total
    ? `${ev.confirmLabel || '继续'}（${index + 1}/${total}）`
    : (ev.confirmLabel || '收阅');
  const paragraphs = Array.isArray(ev.paragraphs)
    ? ev.paragraphs.filter(Boolean)
    : String(ev.desc || '').split(/\n\n+/).filter(Boolean);

  return `<article class="hx-event" data-story-event="${esc(ev.id || '')}" data-story-kind="${esc(ev.kind || 'story')}">
    <header class="hx-ev-head">
      <div class="hx-ev-titles">
        <div class="hx-ev-kicker">${esc(kicker)}</div>
        <h3>${esc(ev.title || '事件')}</h3>
      </div>
      <button type="button" class="action-pill-btn hx-ev-close" data-story-close aria-label="关闭事件弹窗">关闭</button>
    </header>
    ${
      cgUrl
        ? `<figure class="hx-ev-banner">
            <img src="${esc(cgUrl)}" alt="${esc(ev.title || '事件插画')}" loading="eager">
            ${ev.badge ? `<figcaption>${esc(ev.badge)}</figcaption>` : ''}
          </figure>`
        : ev.badge
          ? `<div class="hx-ev-ribbon"><span>${esc(ev.badge)}</span><span>${total > 1 ? `${index + 1}/${total}` : ''}</span></div>`
          : ''
    }
    <div class="hx-ev-body">
      ${ev.quote ? `<blockquote class="hx-ev-quote">${esc(ev.quote)}</blockquote>` : ''}
      <div class="hx-ev-text">
        ${paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
      </div>
    </div>
    <footer class="hx-ev-foot">
      <button type="button" class="hx-ev-choice" data-story-next>${esc(nextText)}</button>
    </footer>
  </article>`;
}

export function showStoryEventQueue(events, { art, openModal, closeModal, onDone } = {}) {
  const queue = (Array.isArray(events) ? events : [events]).filter(Boolean);
  if (!queue.length || typeof openModal !== 'function' || typeof closeModal !== 'function') {
    onDone?.();
    return;
  }

  let idx = 0;

  function finish() {
    closeModal();
    onDone?.();
  }

  function showCurrent() {
    const ev = queue[idx];
    if (!ev) return finish();
    openModal(buildStoryEventHtml(ev, idx, queue.length, art), (sheet) => {
      sheet.scrollTop = 0;
      const root = sheet.querySelector('.hx-event');
      if (!root) return;
      const img = root.querySelector('.hx-ev-banner img');
      if (img) {
        let triedFallback = false;
        img.onerror = () => {
          if (!triedFallback && ev.kind === 'oath') {
            const fb = resolveCgUrl(FALLBACK_OATH_CG, art);
            if (fb && img.src !== fb) {
              triedFallback = true;
              img.src = fb;
              return;
            }
          }
          img.closest('.hx-ev-banner')?.remove();
        };
      }
      const closeBtn = root.querySelector('[data-story-close]');
      if (closeBtn) closeBtn.onclick = () => finish();
      const nextBtn = root.querySelector('[data-story-next]');
      if (nextBtn) {
        nextBtn.onclick = () => {
          if (idx + 1 < queue.length) {
            idx += 1;
            showCurrent();
          } else {
            finish();
          }
        };
        nextBtn.focus({ preventScroll: true });
      }
    });
  }

  showCurrent();
}

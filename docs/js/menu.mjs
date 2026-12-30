// 全屏原画轮播主菜单控制器：展示像素庄园，联动存档续玩、主题与模型状态

import { escapeHtml, ICONS, THEME_META } from './format.mjs';

import { drawEstate } from './inland-estate.mjs';

export const ESTATE_SLIDES = [
  {landscape:'coast',title:'巴里 · 海湾提督府'},
  {landscape:'market',title:'长安 · 月下提督府'},
  {landscape:'desert',title:'瓜州 · 大漠落日'},
  {landscape:'heian',title:'平安京 · 庭院春色'},
  {landscape:'valley',title:'大理 · 湖畔晴岚'},
];
export const MENU_SLIDES = [...ESTATE_SLIDES];

const INTERVAL_MS = 7500;

export class MenuController {
  constructor({
    visible,
    initialSlide,
    onNewGame,
    onContinue,
    onOpenSaves,
    onOpenSettings,
    onCycleTheme,
  }) {
    this.onNewGame = onNewGame;
    this.onContinue = onContinue;
    this.onOpenSaves = onOpenSaves;
    this.onOpenSettings = onOpenSettings;
    this.onCycleTheme = onCycleTheme;

    this.screenEl = document.getElementById('screen-menu');
    this.backdropEl = document.getElementById('menu-backdrop');
    this.continueBtn = document.getElementById('btn-menu-continue');
    this.themeIconEl = document.getElementById('menu-theme-icon');
    this.themeLabelEl = document.getElementById('menu-theme-label');
    this.galleryExitBtn = document.getElementById('btn-menu-gallery-exit');

    this.slideIndexEl = document.getElementById('menu-slide-index');
    this.slideDotsEl = document.getElementById('menu-slide-dots');
    this.toggleBtn = document.getElementById('btn-slide-toggle');

    this.index = 0;
    this.paused = false;
    this.gallery = false;
    this.visible = visible;
    this.timer = null;
    this.slideEls = [];
    this.latestSaveId = null;

    this._buildSlides();
    this._bindEvents();
    this.goTo(initialSlide);
    this._resetTimer();
  }

  setCovers(slides) {
    if(!slides.length && MENU_SLIDES.length===ESTATE_SLIDES.length)return;
    MENU_SLIDES.splice(0,MENU_SLIDES.length,...slides,...ESTATE_SLIDES);
    this._buildSlides();this.goTo(0);this._resetTimer();
  }
  _buildSlides() {
    this.backdropEl.innerHTML = MENU_SLIDES.map(
      (s, i) => `
        <div class="menu-slide ${i === 0 ? 'is-active' : ''}" data-slide-idx="${i}">
          <img alt="${escapeHtml(s.title)}" style="object-position:${escapeHtml(s.pos || 'center 25%')}" draggable="false">
        </div>`
    ).join('');
    this.slideEls = [...this.backdropEl.querySelectorAll('.menu-slide')];

    this.slideDotsEl.innerHTML = MENU_SLIDES.map(
      (s, i) => `
        <button type="button" class="menu-slide-dot ${i === 0 ? 'is-active' : ''}" data-dot-idx="${i}" title="${escapeHtml(s.title)}" aria-label="切换至第 ${i + 1} 幅：${escapeHtml(s.title)}"></button>`
    ).join('');
  }

  _bindEvents() {
    const btnNew = document.getElementById('btn-menu-new');
    if (btnNew) btnNew.onclick = () => this.onNewGame?.();

    if (this.continueBtn) {
      this.continueBtn.onclick = () => {
        if (this.latestSaveId) this.onContinue?.(this.latestSaveId);
      };
    }

    const btnSaves = document.getElementById('btn-menu-saves');
    if (btnSaves) btnSaves.onclick = () => this.onOpenSaves?.();

    const btnSettings = document.getElementById('btn-menu-settings');
    if (btnSettings) btnSettings.onclick = () => this.onOpenSettings?.();

    const btnTheme = document.getElementById('btn-menu-theme');
    if (btnTheme) btnTheme.onclick = () => this.onCycleTheme?.();

    const btnGallery = document.getElementById('btn-menu-gallery');
    if (btnGallery) btnGallery.onclick = () => this.setGallery(true);

    if (this.galleryExitBtn) {
      this.galleryExitBtn.onclick = () => this.setGallery(false);
    }

    const prevBtn = document.getElementById('btn-slide-prev');
    const nextBtn = document.getElementById('btn-slide-next');
    if (prevBtn) prevBtn.onclick = () => this.step(-1);
    if (nextBtn) nextBtn.onclick = () => this.step(1);
    if (this.toggleBtn) this.toggleBtn.onclick = () => this.togglePause();

    this.slideDotsEl.onclick = (e) => {
      const dot = e.target.closest('[data-dot-idx]');
      if (!dot) return;
      this.goTo(Number(dot.dataset.dotIdx));
      this._resetTimer();
    };

    window.addEventListener('keydown', (e) => {
      if (!this.visible) return;
      if (e.key === 'Escape' && this.gallery) {
        this.setGallery(false);
      } else if (e.key === 'ArrowRight' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        this.step(1);
      } else if (e.key === 'ArrowLeft' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        this.step(-1);
      }
    });
  }

  goTo(nextIndex) {
    const total = MENU_SLIDES.length;
    this.index = ((nextIndex % total) + total) % total;

    if (this.visible) {
      for (const i of [this.index, (this.index + 1) % total]) {
        const img = this.slideEls[i].querySelector('img');
        const slide = MENU_SLIDES[i];
        if (slide.landscape && !img.estateReady) {
          const canvas = document.createElement('canvas');
          canvas.width = 560; canvas.height = 350;
          img.className = 'estate-cover';
          img.estateReady = drawEstate(canvas,slide.landscape,true).then(()=>{img.src=canvas.toDataURL();});
        } else if (slide.src && !img.hasAttribute('src')) img.src = slide.src;
      }
    }
    this.slideEls.forEach((el, i) => {
      el.classList.toggle('is-active', i === this.index);
    });
    this.slideDotsEl.querySelectorAll('.menu-slide-dot').forEach((el, i) => {
      el.classList.toggle('is-active', i === this.index);
    });

    if (this.slideIndexEl) {
      this.slideIndexEl.textContent = `${String(this.index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    }
  }

  step(delta) {
    this.goTo(this.index + delta);
    this._resetTimer();
  }

  togglePause() {
    this.paused = !this.paused;
    this.screenEl.classList.toggle('is-paused', this.paused);
    if (this.toggleBtn) {
      this.toggleBtn.textContent = this.paused ? '▶' : '❚❚';
      this.toggleBtn.title = this.paused ? '继续自动轮播' : '暂停轮播';
      this.toggleBtn.setAttribute('aria-label', this.paused ? '继续轮播' : '暂停轮播');
    }
    this._resetTimer();
  }

  setGallery(flag) {
    this.gallery = Boolean(flag);
    this.screenEl.classList.toggle('is-gallery', this.gallery);
    this.screenEl.querySelector('.menu-chrome').inert = this.gallery;
    if (this.galleryExitBtn) {
      this.galleryExitBtn.classList.toggle('hidden', !this.gallery);
    }
  }

  setVisible(flag) {
    this.visible = Boolean(flag);
    if (!this.visible) {
      this.setGallery(false);
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    } else {
      this.goTo(this.index);
      this._resetTimer();
    }
  }

  _resetTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.paused || !this.visible) return;
    this.timer = setInterval(() => {
      this.goTo(this.index + 1);
    }, INTERVAL_MS);
  }

  updateTheme(theme) {
    const meta = THEME_META[theme] || THEME_META.light;
    if (this.themeIconEl) this.themeIconEl.innerHTML = ICONS[meta.iconKey] || ICONS.themeLight;
    if (this.themeLabelEl) this.themeLabelEl.textContent = meta.label;
  }

  updateStatus({ mode, saves = [] }) {
    if(!this.continueBtn)return;
    const latest = mode === 'live' ? saves[0] : null;
    this.latestSaveId = latest?.id;
    this.continueBtn.disabled = !this.latestSaveId;
    this.continueBtn.title = latest ? `继续最近的存档 · ${latest.hero || '无名旅人'}`
      : '暂无存档，请先开始游戏';
  }
}

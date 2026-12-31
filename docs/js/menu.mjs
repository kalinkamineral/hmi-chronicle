// 全屏原画轮播主菜单控制器：展示《幻萌入侵》模组精选原画，联动存档续玩、主题与模型状态

import { escapeHtml, ICONS, THEME_META } from './format.mjs?v=cb62723f';

export const ESTATE_SLIDES = [
  {landscape:'market',title:'长安 · 月下提督府'},
  {landscape:'desert',title:'瓜州 · 大漠落日'},
  {landscape:'heian',title:'平安京 · 庭院春色'},
  {landscape:'valley',title:'大理 · 湖畔晴岚'},
];
export const MENU_SLIDES = [
  {
    src: '/hmi-chronicle/assets/menu/01-guiyi.webp',
    title: '归义授卷 · 河西长风',
    pos: 'center 22%',
  },
  {
    src: '/hmi-chronicle/assets/menu/05-bari-z1.webp',
    title: '亚得里亚 · 巴里扬帆',
    pos: 'center 20%',
  },
  {
    src: '/hmi-chronicle/assets/menu/oath-changchun.webp',
    title: '长春 · 月夜凭栏',
    pos: 'center 20%',
  },
  {
    src: '/hmi-chronicle/assets/menu/oath-akagi.webp',
    title: '赤城 · 心正弓直',
    pos: 'center 18%',
  },
  {
    src: '/hmi-chronicle/assets/menu/oath-anshan.webp',
    title: '鞍山 · 夜市灯火',
    pos: 'center 20%',
  },
  {
    src: '/hmi-chronicle/assets/menu/pick-100.webp',
    title: '逸仙 · 登极',
    pos: 'center 26%',
  },
  {
    src: '/hmi-chronicle/assets/menu/pick-091.webp',
    title: '长春 · 故土重归',
    pos: 'center 26%',
  },
  {
    src: '/hmi-chronicle/assets/menu/pick-092.webp',
    title: '河西 · 西域阅兵',
    pos: 'center 26%',
  },
  {
    src: '/hmi-chronicle/assets/menu/pick-094.webp',
    title: '罗马 · 王冠之争',
    pos: 'center 26%',
  },
  {
    src: '/hmi-chronicle/assets/menu/pick-095.webp',
    title: '英格兰 · 海峡彼岸',
    pos: 'center 26%',
  },
  {
    src: '/hmi-chronicle/assets/menu/pick-096.webp',
    title: '罗马 · 舰队之誓',
    pos: 'center 26%',
  },
  {
    src: '/hmi-chronicle/assets/menu/pick-098.webp',
    title: '黎凡特 · 抵抗之弧',
    pos: 'center 26%',
  },
  {
    src: '/hmi-chronicle/assets/menu/pick-071.webp',
    title: 'Z1 · 亚得里亚的航迹',
    pos: 'center 26%',
  },
  {
    src: '/hmi-chronicle/assets/menu/oath-z1.webp',
    title: 'Z1 · 圣堂烛祷',
    pos: 'center 24%',
  },
  {
    src: '/hmi-chronicle/assets/menu/oath-lexington.webp',
    title: '列克星敦 · 夜绽花火',
    pos: 'center 18%',
  },
  {
    src: '/hmi-chronicle/assets/menu/oath-hatsunatsu.webp',
    title: '初夏 · 圣火流纱',
    pos: 'center 16%',
  },
  {
    src: '/hmi-chronicle/assets/menu/oath-vulcan.webp',
    title: '青霞 · 广府晴昼',
    pos: 'center 18%',
  },
  {
    src: '/hmi-chronicle/assets/menu/oath-sanfrancisco.webp',
    title: '三藩 · 市舶观澜',
    pos: 'center 18%',
  },
];

const INTERVAL_MS = 7500;

export class MenuController {
  constructor({
    visible,
    initialSlide,
    onLoadError,
    onNewGame,
    onContinue,
    onOpenSaves,
    onOpenSettings,
    onCycleTheme,
    onCycleUiMode,
    onOpenAbout,
  }) {
    this.onLoadError = onLoadError;
    this.onNewGame = onNewGame;
    this.onContinue = onContinue;
    this.onOpenSaves = onOpenSaves;
    this.onOpenSettings = onOpenSettings;
    this.onCycleTheme = onCycleTheme;
    this.onCycleUiMode = onCycleUiMode;
    this.onOpenAbout = onOpenAbout;

    this.screenEl = document.getElementById('screen-menu');
    this.backdropEl = document.getElementById('menu-backdrop');
    this.continueBtn = document.getElementById('btn-menu-continue');
    this.themeIconEl = document.getElementById('menu-theme-icon');
    this.themeLabelEl = document.getElementById('menu-theme-label');
    this.uiModeBtn = document.getElementById('btn-menu-ui-mode');
    this.uiModeLabelEl = document.getElementById('menu-ui-mode-label');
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

    this.music = document.getElementById('menu-music');
    if(this.music)this._bindMusic();
    this._buildSlides();
    this._bindEvents();
    document.addEventListener('visibilitychange', () => this._resetTimer());
    this.goTo(initialSlide);
    this._resetTimer();
  }

  _bindMusic() {
    this.music.volume = 0.35;
    this.musicEnabled = true;
    const musicBtn = document.getElementById('btn-menu-music');
    this.music.onplaying = () => { musicBtn.textContent = '暂停音乐'; };
    this.music.onpause = () => { musicBtn.textContent = '播放音乐'; };
    this.music.onerror = () => {
      this.musicEnabled = false;
      musicBtn.textContent = '音乐不可用';
      musicBtn.disabled = true;
    };
    musicBtn.onclick = () => {
      this.musicEnabled = this.music.paused;
      if (this.musicEnabled) this._playMusic();
      else this.music.pause();
    };
    // 浏览器拦截有声自动播放时，在菜单首次交互中重试。
    const unlock = (event) => {
      if (this.visible && this.musicEnabled && this.music.paused && !musicBtn.contains(event.target)) this._playMusic();
    };
    this.screenEl.addEventListener('click', unlock, true);
    this.screenEl.addEventListener('keydown', unlock, true);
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
    const enter = async (button, action) => {
      const label = button.textContent;
      button.textContent = '载入中…';
      this.screenEl.inert = true;
      try {
        await action();
      } catch (error) {
        this.onLoadError(error);
      } finally {
        this.screenEl.inert = false;
        button.textContent = label;
        if (this.visible) button.focus();
      }
    };
    btnNew.onclick = () => enter(btnNew, this.onNewGame);
    this.continueBtn.onclick = () => enter(this.continueBtn, () => this.onContinue(this.latestSaveId));

    const btnSaves = document.getElementById('btn-menu-saves');
    if (btnSaves) btnSaves.onclick = () => this.onOpenSaves?.();

    const btnSettings = document.getElementById('btn-menu-settings');
    if (btnSettings) btnSettings.onclick = () => this.onOpenSettings?.();

    const btnTheme = document.getElementById('btn-menu-theme');
    if (btnTheme) btnTheme.onclick = () => this.onCycleTheme?.();

    if (this.uiModeBtn) this.uiModeBtn.onclick = () => this.onCycleUiMode?.();

    const btnGallery = document.getElementById('btn-menu-gallery');
    if (btnGallery) btnGallery.onclick = () => this.setGallery(true);

    const btnAbout = document.getElementById('btn-menu-about');
    if (btnAbout) btnAbout.onclick = () => this.onOpenAbout?.();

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
      if (!this.visible || this.screenEl.inert) return;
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
          img.estateReady = import('./inland-estate.mjs?v=cb62723f')
            .then(({ drawEstate }) => drawEstate(canvas, slide.landscape, true))
            .then(() => { img.src = canvas.toDataURL(); }, this.onLoadError);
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

  async _playMusic() {
    try {
      await this.music.play();
    } catch (error) {
      if (!['NotAllowedError', 'AbortError'].includes(error.name)) console.error('主菜单音乐播放失败', error);
    }
  }

  setVisible(flag) {
    this.visible = Boolean(flag);
    if (!this.visible) {
      this.music?.pause();
      this.setGallery(false);
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    } else {
      this.goTo(this.index);
      if (this.musicEnabled) this._playMusic();
      this._resetTimer();
    }
  }

  _resetTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.paused || !this.visible || document.hidden) return;
    this.timer = setInterval(() => {
      this.goTo(this.index + 1);
    }, INTERVAL_MS);
  }

  updateTheme(theme) {
    const meta = THEME_META[theme] || THEME_META.light;
    if (this.themeIconEl) this.themeIconEl.innerHTML = ICONS[meta.iconKey] || ICONS.themeLight;
    if (this.themeLabelEl) this.themeLabelEl.textContent = meta.label;
  }

  updateUiMode({ label, title }) {
    if (this.uiModeLabelEl && label) this.uiModeLabelEl.textContent = label;
    if (this.uiModeBtn && title) this.uiModeBtn.title = title;
  }

  updateStatus({ mode, saves = [] }) {
    if(!this.continueBtn)return;
    const latest = mode === 'live' ? saves[0] : null;
    this.latestSaveId = latest?.id;
    this.continueBtn.disabled = !this.latestSaveId;
    this.continueBtn.title = latest ? `继续最近的存档 · ${latest.hero || '无名旅人'}`
      : mode === 'live' ? '暂无存档，请先开始游戏' : '未连接后端，可从存档打开样例';
  }
}

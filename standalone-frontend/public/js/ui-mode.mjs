// 自动/手动界面模式控制器（auto / mobile / desktop）
// 桌面端与手机端共享同一套引擎、存档与状态，仅在壳层布局与交互密度上切换。

export const UI_MODE_STORAGE_KEY = 'hmi_standalone_ui_pref_v1';
export const UI_PREF_ORDER = ['auto', 'mobile', 'desktop'];
export const MOBILE_BREAKPOINT_PX = 760;
export const TOUCH_TABLET_BREAKPOINT_PX = 900;

export function normalizeUiPref(raw) {
  return UI_PREF_ORDER.includes(raw) ? raw : 'auto';
}

export function resolveUiMode(pref, { width = 1280, height = 800, coarsePointer = false } = {}) {
  const cleanPref = normalizeUiPref(pref);
  if (cleanPref === 'mobile') return 'mobile';
  if (cleanPref === 'desktop') return 'desktop';
  const w = Number(width) || 1280;
  const h = Number(height) || 800;
  if (w <= MOBILE_BREAKPOINT_PX) return 'mobile';
  if (coarsePointer && w <= TOUCH_TABLET_BREAKPOINT_PX && h >= w) return 'mobile';
  return 'desktop';
}

export function nextUiPref(pref) {
  const idx = UI_PREF_ORDER.indexOf(normalizeUiPref(pref));
  return UI_PREF_ORDER[(idx + 1) % UI_PREF_ORDER.length];
}

export function describeUiMode(pref, mode) {
  const cleanPref = normalizeUiPref(pref);
  const modeText = mode === 'mobile' ? '手机版' : '桌面版';
  if (cleanPref === 'auto') {
    return {
      shortLabel: `界面 · 自动(${mode === 'mobile' ? '手机' : '桌面'})`,
      badgeLabel: `自动 · ${modeText}`,
      title: `当前按视口自动切换为${modeText}，点击可在自动 / 手机 / 桌面间循环切换`,
    };
  }
  if (cleanPref === 'mobile') {
    return {
      shortLabel: '界面 · 手机',
      badgeLabel: '强制手机版',
      title: '当前已手动锁定为手机专属界面，点击可切换至桌面版或自动模式',
    };
  }
  return {
    shortLabel: '界面 · 桌面',
    badgeLabel: '强制桌面版',
    title: '当前已手动锁定为桌面浮窗界面，点击可切回自动模式',
  };
}

export function readSavedUiPref(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  try {
    return normalizeUiPref(storage?.getItem?.(UI_MODE_STORAGE_KEY));
  } catch {
    return 'auto';
  }
}

export function saveUiPref(pref, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  const clean = normalizeUiPref(pref);
  try {
    storage?.setItem?.(UI_MODE_STORAGE_KEY, clean);
  } catch {
    // 忽略无痕模式或存储受限
  }
  return clean;
}

export function createUiModeController({ rootEl, initialPref = null, onChange } = {}) {
  let pref = normalizeUiPref(initialPref || readSavedUiPref());
  let mode = 'desktop';

  const readEnv = () => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
    coarsePointer: Boolean(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches),
  });

  function apply(notify = false) {
    const nextMode = resolveUiMode(pref, readEnv());
    const changed = nextMode !== mode;
    mode = nextMode;
    if (rootEl) {
      rootEl.setAttribute('data-ui-mode', mode);
      rootEl.setAttribute('data-ui-pref', pref);
    }
    if (notify) onChange?.({ pref, mode, changed });
    return { pref, mode, changed };
  }

  function setPref(next) {
    const clean = saveUiPref(next);
    const prefChanged = clean !== pref;
    pref = clean;
    const res = apply(false);
    if (prefChanged || res.changed) onChange?.({ pref, mode, changed: res.changed, prefChanged });
    return res;
  }

  function cyclePref() {
    return setPref(nextUiPref(pref));
  }

  let timer = null;
  const handleViewportChange = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const prev = mode;
      const res = apply(false);
      if (res.mode !== prev) onChange?.({ pref, mode: res.mode, changed: true, prefChanged: false });
    }, 40);
  };

  apply(false);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
  }

  return {
    get pref() {
      return pref;
    },
    get mode() {
      return mode;
    },
    isMobile() {
      return mode === 'mobile';
    },
    describe() {
      return describeUiMode(pref, mode);
    },
    setPref,
    cyclePref,
    sync() {
      return apply(false);
    },
    destroy() {
      if (timer) clearTimeout(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', handleViewportChange);
        window.removeEventListener('orientationchange', handleViewportChange);
      }
    },
  };
}

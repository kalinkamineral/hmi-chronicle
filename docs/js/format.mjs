// 纯格式化、原卡状态栏图标集与领域派生辅助函数（只读后端契约，不改规则）

export const NEUTRAL_REALM_COLOR = '#6c675d';

export const THEME_ORDER = ['light', 'dark', 'milk-tea', 'sea-salt'];
export const THEME_META = {
  light: { label: '羊皮史志', iconKey: 'themeLight' },
  dark: { label: '暗夜玄金', iconKey: 'themeDark' },
  'milk-tea': { label: '羊脂奶茶', iconKey: 'themeMilkTea' },
  'sea-salt': { label: '海盐青瓷', iconKey: 'themeSeaSalt' },
};

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 将数据库日期 "0867-01-01 08:00" 转为 "867年1月1日"，不显示前导零
 */
export function formatGameDate(raw, { withTime = false } = {}) {
  if (!raw) return '867年1月1日';
  const m = /^0*(\d+)-0*(\d+)-0*(\d+)(?:\s+(\d{2}:\d{2}))?/.exec(String(raw).trim());
  if (!m) return String(raw);
  const dateText = `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日`;
  return withTime && m[4] ? `${dateText} ${m[4]}` : dateText;
}

export function formatClock(raw) {
  if (!raw) return '08:00';
  const m = /(\d{2}:\d{2})/.exec(String(raw));
  return m ? m[1] : '';
}

export function formatRealTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function renderSafeParagraphs(text) {
  const lines = String(text ?? '')
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!lines.length) return '';
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
}

export function getProtagonistInfo(save, catalog) {
  const tables = save?.tables || {};
  const hero = (tables.protagonist || [])[0] || {};
  const sceneName = hero.所在地点 || tables.global?.[0]?.当前位置 || '';
  const camp = tables.camp?.[0];
  const manorScene = camp && sceneName === camp.营地位置 + '行营' && camp.主建筑 === '大帐' &&
    (tables.domains.some(d => d.领地名 === camp.营地位置) || save?.role === 'lord' || save?.role === 'admiral');
  const heroName = hero.姓名 || '';
  const statRow = (tables.stats || []).find((r) => r.角色姓名 === heroName) || {};
  const sixNames = catalog?.stats || ['外交', '军事', '管理', '谋略', '学识', '勇武'];
  const heroSkills = (tables.skills || []).filter((r) => r.角色姓名 === heroName);
  const sixStats = Object.fromEntries(
    sixNames.map((name) => {
      const found = heroSkills.find((s) => s.技能 === name);
      return [name, found ? Number(found.数值) : 0];
    })
  );
  const specialties = heroSkills
    .filter((s) => !sixNames.includes(s.技能))
    .map((s) => ({ name: s.技能, value: Number(s.数值) }));

  return {
    hero,
    name: heroName || '无名旅人',
    gender: hero.性别 || '',
    age: save?.role === 'lord' && !save.founding ? '' : hero.年龄 ?? '',
    identity: hero.身份 || '',
    appearance: hero.外貌特征 || '',
    situation: hero.近况 || '',
    sceneName,
    location: manorScene ? camp.营地位置 + '庄园' : sceneName,
    gold: Number(statRow.金钱 ?? 0),
    stamina: Number(statRow.体力 ?? 100),
    stress: Number(statRow.压力 ?? 0),
    sixStats,
    specialties,
  };
}

const SKIN_PREFS_STORAGE_KEY = 'hmi_mod_skin_prefs_v1';
let skinPrefsCache = null;

function loadSkinPrefs() {
  if (skinPrefsCache) return skinPrefsCache;
  try {
    const raw = window.localStorage.getItem(SKIN_PREFS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    skinPrefsCache = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    skinPrefsCache = {};
  }
  return skinPrefsCache;
}

export function getCharSkinPref(charId) {
  if (!charId) return null;
  const prefs = loadSkinPrefs();
  return prefs[String(charId).toLowerCase()] || null;
}

export function setCharSkinPref(charId, pref) {
  if (!charId) return;
  const prefs = loadSkinPrefs();
  const key = String(charId).toLowerCase();
  if (!pref) {
    delete prefs[key];
  } else {
    prefs[key] = { mod: pref.mod, path: pref.path, code: pref.code || '', damaged: Boolean(pref.damaged) };
  }
  window.localStorage.setItem(SKIN_PREFS_STORAGE_KEY, JSON.stringify(prefs));
}

export function buildModImgUrl(mod, relPath, mode = 'portrait', w = 360) {
  if (!mod || !relPath) return '';
  const params = new URLSearchParams({ mod, path: relPath, mode });
  if (w) params.set('w', String(w));
  return `https://hmi-chronicle-art.fnv-workshop.workers.dev/mod-art/img?${params.toString()}`;
}

function normalizeCharLookup(name) {
  return String(name || '')
    .trim()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[·•\s]/g, '')
    .toLowerCase();
}

export function lookupModCharacter(nameOrId, art, { id = '' } = {}) {
  const modArt = art?.modArt;
  if (!modArt?.available) return null;
  if (id) {
    const byId = modArt.lookupById?.[String(id).trim().toLowerCase()];
    if (byId) return byId;
  }
  const raw = String(nameOrId || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (modArt.lookupById?.[lower]) return modArt.lookupById[lower];
  if (modArt.lookupByName?.[lower]) return modArt.lookupByName[lower];
  const norm = normalizeCharLookup(raw);
  if (norm && modArt.lookupByName?.[norm]) return modArt.lookupByName[norm];
  // 处理类似「安条克大公·声望」「张长春（归义）」等带前缀/后缀称谓
  const parts = raw.split(/[·•\s（()）—-]+/).filter((p) => p.length >= 2);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const hit = modArt.lookupByName?.[parts[i].toLowerCase()];
    if (hit) return hit;
  }
  return null;
}

export function resolveModCharPortraitUri(rec, { mode = 'portrait', w = 360 } = {}) {
  if (!rec) return '';
  const pref = getCharSkinPref(rec.id);
  const mod = pref?.mod || rec.m;
  const relPath = pref?.path || rec.f;
  return buildModImgUrl(mod, relPath, mode, w);
}

export function resolveHeroPortraitKey(save, catalog, art) {
  if (!save || !catalog || !art?.portraits) return '';
  const heroName = save.tables?.protagonist?.[0]?.姓名;
  if (!heroName) return '';
  if (save.role === 'lord' && !save.founding) {
    const lordEntry = Object.entries(catalog.lords || {}).find(([, l]) => l.name === heroName);
    const targetCode = lordEntry ? lordEntry[0] : save.siteCode;
    const site = catalog.sites.find((s) => s.code === targetCode && s.portrait);
    if (site && art.portraits[site.portrait]) return site.portrait;
  }
  return '';
}

export function resolveHeroPortraitUri(save, catalog, art, { mode = 'portrait', w = 360 } = {}) {
  if (!save || !catalog) return '';
  const heroName = save.tables?.protagonist?.[0]?.姓名 || '';
  const modRec = lookupModCharacter(heroName, art);
  if (modRec) {
    return resolveModCharPortraitUri(modRec, { mode, w });
  }
  const key = resolveHeroPortraitKey(save, catalog, art);
  if (key && art?.portraits?.[key]) return art.portraits[key];
  return '';
}

export function resolveCharacterPortraitUri(name, catalog, art, { mode = 'portrait', w = 320, id = '' } = {}) {
  if (!name && !id) return '';
  const modRec = lookupModCharacter(name, art, { id });
  if (modRec) {
    return resolveModCharPortraitUri(modRec, { mode, w });
  }
  if (!name || !catalog || !art?.portraits) return '';
  const lordEntry = Object.entries(catalog.lords || {}).find(([, l]) => l.name === name);
  if (!lordEntry) return '';
  const site = catalog.sites.find((s) => s.code === lordEntry[0] && s.portrait);
  if (site && art.portraits[site.portrait]) return art.portraits[site.portrait];
  return '';
}

// 保存与首次解析相同的查找条件。离线时可用本地立绘、字印，或保留无图布局。
export function renderPortraitImage(name, uri, { className, fallbackClass, id = '', mode = 'portrait', w = 320, decorative = false }) {
  const label = escapeHtml(name);
  const fallback = !uri && fallbackClass
    ? `<span class="portrait-fallback ${fallbackClass}" aria-hidden="true">${escapeHtml(name.slice(0, 1))}</span>` : '';
  return `<img class="${className}" data-portrait-name="${label}" data-portrait-id="${escapeHtml(id)}" data-portrait-mode="${mode}" data-portrait-width="${w}" alt="${decorative ? '' : label}" draggable="false" ${uri ? `src="${escapeHtml(uri)}"` : 'hidden'}>${fallback}`;
}

export function resolveLordPortraitUri(site, lord, art, { mode = 'portrait', w = 380 } = {}) {
  const modRec = lookupModCharacter(lord?.name, art);
  if (modRec) {
    return resolveModCharPortraitUri(modRec, { mode, w });
  }
  if (site?.portrait && art?.portraits?.[site.portrait]) {
    return art.portraits[site.portrait];
  }
  return '';
}

export function resolveSiteCg(site, art) {
  const modArt = art?.modArt;
  if (!modArt?.available || !site) return null;
  return modArt.siteCgs?.[site.code] || modArt.regionCgs?.[site.majorRegion] || null;
}

export function resolveEventCg(key, art) {
  const modArt = art?.modArt;
  if (!modArt?.available || !key) return null;
  return modArt.eventCgs?.[key] || null;
}

export function resolveLiveSiteStatus(site, save, catalog) {
  const stronghold = save?.tables?.strongholds?.find((r) => r.据点编号 === site.code);
  const domain = save?.tables?.domains?.find((r) => r.据点编号 === site.code);
  const vassal = (save?.vassals || []).find((v) => v.code === site.code) || null;
  const liveLord = stronghold?.直属领主 || site.rawLord || '待核';
  const rawChanged = Boolean(stronghold && site.rawLord && liveLord !== site.rawLord && liveLord !== site.shipOrigin?.rawLord);

  let realm = site.realm || '未定';
  let color = site.color || NEUTRAL_REALM_COLOR;
  let isUnknownFaction = false;
  let changed = rawChanged;

  if (vassal) {
    // 己方封臣/自治领归属宗主势力与色标；同势力内自治/分封不计作跨势力易主
    const firstDomainCode = save?.tables?.domains?.[0]?.据点编号;
    const heroSite = (firstDomainCode && catalog?.sites?.find((s) => s.code === firstDomainCode))
      || (save?.siteCode && catalog?.sites?.find((s) => s.code === save.siteCode))
      || null;
    const bracket = /〔([^〕]+)〕/.exec(liveLord);
    const hintRealm = bracket ? bracket[1] : '';
    const hintSite = hintRealm ? catalog?.sites?.find((s) => s.realm === hintRealm) : null;
    const suzerainSite = hintSite || heroSite;
    if (suzerainSite?.realm) {
      realm = suzerainSite.realm;
      color = suzerainSite.color || NEUTRAL_REALM_COLOR;
    }
    changed = Boolean(site.realm && realm !== site.realm);
  } else if (rawChanged) {
    const sameLordSite = catalog?.sites?.find((s) => s.rawLord === liveLord || s.shipOrigin?.rawLord === liveLord);
    if (sameLordSite) {
      realm = sameLordSite.realm;
      color = sameLordSite.color || NEUTRAL_REALM_COLOR;
      if (site.realm && realm === site.realm) changed = false;
    } else {
      const bracket = /〔([^〕]+)〕/.exec(liveLord);
      const factionHint = bracket ? bracket[1] : '';
      const sameRealmSite = factionHint
        ? catalog?.sites?.find((s) => s.realm === factionHint)
        : null;
      if (sameRealmSite) {
        realm = sameRealmSite.realm;
        color = sameRealmSite.color || NEUTRAL_REALM_COLOR;
        if (liveLord.startsWith('当地自治〔') && sameRealmSite.realm === site.realm) {
          changed = false;
        }
      } else {
        realm = factionHint || liveLord.replace(/〔.*〕/, '').trim() || '新势力';
        color = NEUTRAL_REALM_COLOR;
        isUnknownFaction = true;
      }
    }
  }

  const cleanLord = liveLord.replace(/〔[^〕]+〕/g, '').trim() || liveLord;

  return {
    stronghold,
    domain,
    vassal,
    isDomain: Boolean(domain),
    isVassal: Boolean(vassal),
    isCurrent: save?.siteCode === site.code,
    liveLord,
    cleanLord,
    changed,
    realm,
    color,
    isUnknownFaction,
    gov: stronghold?.实行政体 || (site.shipOrigin ? '港区制' : site.gov) || '未核',
    culture: stronghold?.文化 || site.culture || '未核',
    faith: stronghold?.宗教 || site.faith || '未核',
    pros: stronghold?.繁荣度 ?? site.pros ?? 0,
    reform: stronghold?.地产改建 || '未核',
    building: stronghold?.特殊建筑 || '未核',
  };
}

export function sumTotalSquads(save) {
  const regs = save?.tables?.regiments || [];
  return regs.reduce((acc, r) => acc + (Number(r.队数) || 0), 0);
}

export const signedGold = n => `${n > 0 ? '+' : ''}${n} 金`;
export function monthlySummary(f) {
  const income = f.vassalTax || f.specialTax
    ? [
        `直辖 +${f.directTax} 金`,
        f.vassalTax ? `纳贡 +${f.vassalTax} 金` : '',
        f.specialTax ? `圣地/罗德岛/星海 +${f.specialTax} 金` : '',
      ].filter(Boolean).join(' · ')
    : `月税 +${f.tax} 金`;
  return `${income} · 军费 ${f.expenses} 金 · 结余 ${signedGold(f.net)}`;
}

export function outerSlotCapacity(mainType, mainLevel) {
  const lv = Number(mainLevel) || 1;
  if (String(mainType || '').includes('汉尼拔')) return lv >= 2 ? 10 : 8;
  if (lv <= 1) return 4;
  if (lv === 2) return 5;
  return 6;
}

export function findRegimentDef(catalog, nameOrKey) {
  if (!nameOrKey) return null;
  return (
    (catalog?.regiments || []).find((r) => r.name === nameOrKey || r.key === nameOrKey) ||
    (catalog?.deepseaUnits || []).find((r) => r.name === nameOrKey || r.key === nameOrKey) ||
    null
  );
}

export function findFacilityDef(catalog, idOrName) {
  return (catalog?.facilities || []).find((f) => f.id === idOrName || f.name === idOrName) || null;
}

export function getRegimentFallbackArtUri(catalog, art, nameOrKey) {
  const def = findRegimentDef(catalog, nameOrKey);
  if (!def || !def.art || !art?.images) return '';
  return art.images[def.art] || '';
}

export function getRegimentArtUri(catalog, art, regimentName, { w = 640 } = {}) {
  const def = findRegimentDef(catalog, regimentName);
  if (!def) return '';
  if (art?.modArt?.available && def.modArt?.mod && def.modArt?.path) {
    return buildModImgUrl(def.modArt.mod, def.modArt.path, 'cg', w);
  }
  return getRegimentFallbackArtUri(catalog, art, regimentName);
}

export function renderRegimentArtImg(catalog, art, nameOrKey, { className = '', alt = '', w = 640, draggable = false } = {}) {
  const def = findRegimentDef(catalog, nameOrKey);
  const uri = getRegimentArtUri(catalog, art, nameOrKey, { w });
  const fallback = getRegimentFallbackArtUri(catalog, art, nameOrKey);
  if (!uri && !def?.modArt?.path) return '';
  const attrs = [];
  if (className) attrs.push(`class="${escapeHtml(className)}"`);
  attrs.push(`data-unit-art-name="${escapeHtml(def?.name || nameOrKey)}"`);
  attrs.push(`data-unit-art-w="${Number(w) || 640}"`);
  if (fallback && fallback !== uri) attrs.push(`data-fallback-src="${escapeHtml(fallback)}"`);
  attrs.push(`alt="${escapeHtml(alt)}"`);
  if (!draggable) attrs.push('draggable="false"');
  if (uri) attrs.push(`src="${escapeHtml(uri)}"`);
  else attrs.push('hidden');
  return `<img ${attrs.join(' ')}>`;
}

export function getFacilityArtUri(art, sprite) {
  if (!sprite || !art?.images) return '';
  return art.images[`assets/manor/${sprite}.webp`] || '';
}

export function shortFacilityLabel(name) {
  const s = String(name || '').trim();
  if (!s) return '设施';
  const map = {
    港区澡堂浴场: '港区浴场',
    假日俱乐部食堂: '俱乐部食堂',
    港区商贸公所: '商贸公所',
    环状炮兵工事: '炮兵工事',
    兰开斯特庄园: '兰开斯特',
    反潜自走战车: '自走战车',
    长期租赁雨云号: '雨云号',
    氨纶种植园: '氨纶园',
  };
  if (map[s]) return map[s];
  return s.length > 6 ? s.slice(0, 6) + '…' : s;
}

export function formatSixStatEffect(statName, val, effects = {}) {
  const v = Number(val) || 0;
  const diff = v - 10;
  if (statName === '外交') return `抽卡初见好感 ${effects.holyBuildInitFavor ?? Math.max(5, 20 + diff)}`;
  if (statName === '军事') return `常备战力 ${diff >= 0 ? '+' : ''}${effects.armyModPct ?? diff * 2}%`;
  if (statName === '管理') return `月税 ${diff >= 0 ? '+' : ''}${effects.taxModPct ?? diff * 2}%`;
  if (statName === '谋略') return `情报 ${effects.intrigueTier || (v >= 14 ? '敏锐' : '寻常')}`;
  if (statName === '学识') return `营造减免 ${effects.facilityDiscountPct ?? Math.max(0, diff * 2)}%`;
  if (statName === '勇武') return `临阵加攻 +${effects.prowessBonusAtk ?? Math.max(0, diff * 4)}`;
  return '';
}

/* ===== 原卡状态栏完整 SVG 图标库 ===== */
export const ICONS = {
  sword: '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/></svg>',
  shield: '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  siege: '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"/><path d="M6 20V8l3-3 3 3 3-3 3 3v12"/><path d="M10 20v-5h4v5"/></svg>',
  counter: '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>',
  lock: '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  coin: '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M9 10h6"/><path d="M9 14h6"/></svg>',
  anchor: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.5"/><line x1="12" y1="7.5" x2="12" y2="21"/><line x1="8" y1="11" x2="16" y2="11"/><path d="M5 13a7 7 0 0 0 14 0"/></svg>',
  spark: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 6.2L20.5 12l-6.3 2.8L12 21l-2.2-6.2L3.5 12l6.3-2.8L12 3z"/></svg>',
  griffin: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>',
  arknights: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 20 7 20 17 12 22 4 17 4 7 12 2"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>',
  dice: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="15" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/></svg>',
  feast: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10l-1 6a4 4 0 0 1-8 0L7 3z"/><line x1="12" y1="13" x2="12" y2="20"/><line x1="8" y1="20" x2="16" y2="20"/></svg>',
  study: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9l10-5 10 5-10 5-10-5z"/><path d="M6 11.5V16c0 1.8 2.7 3 6 3s6-1.2 6-3v-4.5"/><path d="M22 9v6"/></svg>',
  hourglass: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12"/><path d="M6 21h12"/><path d="M7 3v3a5 5 0 0 0 5 5 5 5 0 0 0 5-5V3"/><path d="M7 21v-3a5 5 0 0 1 5-5 5 5 0 0 1 5 5v3"/></svg>',
  toast: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h6l-.8 5a2.6 2.6 0 0 1-4.4 0L6 4z"/><path d="M9 11.5V19"/><path d="M6.5 19h5"/><path d="M14 5h5l-.7 4.2a2.2 2.2 0 0 1-3.6 0L14 5z"/><path d="M16.5 11.5V19"/><path d="M14.5 19h4"/></svg>',
  chat: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H6l-3 2 1.2-3.6A8 8 0 1 1 21 12z"/><line x1="8.5" y1="10.5" x2="15.5" y2="10.5"/><line x1="8.5" y1="14" x2="13" y2="14"/></svg>',
  council: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18"/><path d="M5 10V7l7-4 7 4v3"/><path d="M6 10v8"/><path d="M12 10v8"/><path d="M18 10v8"/><path d="M3 20h18"/></svg>',
  lecture: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a2 2 0 0 0-2 2 2 2 0 0 0-2-2H4V4z"/><line x1="12" y1="5" x2="12" y2="20"/></svg>',
  explore: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/></svg>',
  seminar: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5z"/><path d="M16 4v3"/><path d="M14.5 5.5h3"/></svg>',
  check: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  lawCentral: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17l2-9 6 4 6-4 2 9H4z"/><line x1="4" y1="20" x2="20" y2="20"/></svg>',
  lawTax: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><path d="M5 7h14"/><path d="M5 7l-2.5 5.5h5L5 7z"/><path d="M19 7l-2.5 5.5h5L19 7z"/><line x1="8" y1="21" x2="16" y2="21"/></svg>',
  lawMilitary: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19L19 5"/><path d="M14 5h5v5"/><path d="M19 19L5 5"/><path d="M10 5H5v5"/></svg>',
  lawPort: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><line x1="4.9" y1="4.9" x2="7.8" y2="7.8"/><line x1="16.2" y1="16.2" x2="19.1" y2="19.1"/><line x1="19.1" y1="4.9" x2="16.2" y2="7.8"/><line x1="7.8" y1="16.2" x2="4.9" y2="19.1"/></svg>',
  scroll: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h10a3 3 0 0 1 3 3v11a2 2 0 0 1-2 2H7a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2z"/><line x1="8" y1="9" x2="15" y2="9"/><line x1="8" y1="13" x2="15" y2="13"/><line x1="8" y1="17" x2="12" y2="17"/></svg>',
  fortify: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><path d="M5 20V8h3v3h3V8h2v3h3V8h3v12"/><path d="M10 20v-4h4v4"/></svg>',
  artillery: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14l11-6 2 3-11 6-2-3z"/><circle cx="9" cy="17" r="3"/><path d="M18 5l2-1"/><path d="M19 8l3 .5"/><path d="M17 3l.5-1.5"/></svg>',
  sally: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 5l7 7-7 7"/><path d="M5 7v10"/></svg>',
  parley: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 5h12l-2 4 2 4H5"/></svg>',
  blockade: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="6" y1="6" x2="18" y2="18"/><path d="M9 12h6"/></svg>',
  sap: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5l5 5"/><path d="M4 20l10-10"/><path d="M12 4a8 8 0 0 1 8 8"/></svg>',
  deepsea: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 16c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0"/><path d="M5 12c1.5-5 4.5-8 7-8s5.5 3 7 8"/><circle cx="12" cy="9.5" r="1.8"/></svg>',
  assist: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5"/><path d="M12 12v9"/><path d="M12 12L4 7.5"/></svg>',
  oath: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="14" r="6"/><polygon points="12 3 15 6 12 8.5 9 6 12 3"/></svg>',
  nfSignal: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 0 0 0 7"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M5.5 5.5a9.2 9.2 0 0 0 0 13"/><path d="M18.5 5.5a9.2 9.2 0 0 1 0 13"/></svg>',
  nfCrystal: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 19 9 12 22 5 9 12 2"/><polyline points="5 9 12 12 19 9"/><line x1="12" y1="2" x2="12" y2="22"/></svg>',
  nfFleet: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 19 19 12 15.5 5 19 12 2"/><line x1="12" y1="8" x2="12" y2="15.5"/></svg>',
  nfMedical: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M7 12h10"/></svg>',
  nfRail: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="13" rx="2"/><line x1="6" y1="10" x2="18" y2="10"/><circle cx="9" cy="13" r="1" fill="currentColor"/><circle cx="15" cy="13" r="1" fill="currentColor"/><path d="M8 16l-2 5"/><path d="M16 16l2 5"/><line x1="7" y1="19" x2="17" y2="19"/></svg>',
  nfDoctrine: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14"/><path d="M4 19h16"/><path d="M8 8h8"/><path d="M8 12h5"/><path d="M14 15l2 2 3-4"/></svg>',
  nfBase: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><path d="M5 20V9l7-5 7 5v11"/><path d="M9 20v-6h6v6"/><path d="M12 4V2"/></svg>',
  cityBuilding: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l4-2v16"/><path d="M9 21V4l6 2v15"/><path d="M15 21V9l4 2v10"/><path d="M12 9h.01"/><path d="M12 13h.01"/></svg>',
  wonder: '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M6 21V11l6-7 6 7v10"/><path d="M10 21v-5h4v5"/><path d="M12 2v2"/><path d="M9 11h6"/></svg>',
  manorPlus: '<svg class="manor-node-svg" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  manorLock: '<svg class="manor-node-svg" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  manorAnchor: '<svg class="manor-node-svg" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.4"/><line x1="12" y1="7.4" x2="12" y2="20"/><line x1="8" y1="11" x2="16" y2="11"/><path d="M5.5 13.5a6.5 6.5 0 0 0 13 0"/></svg>',
  manorHammer: '<svg class="manor-node-svg" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5l5 5-9.5 9.5a2 2 0 0 1-2.8 0l-2.2-2.2a2 2 0 0 1 0-2.8L14 5z"/><path d="M12 7l5 5"/></svg>',
  navHero: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/></svg>',
  navDomain: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>',
  navArmy: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/></svg>',
  navCamp: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 20h18L12 4 3 20z"/><path d="M12 12v8"/></svg>',
  navQuests: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
  navMail: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  navChronicle: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><line x1="8" y1="7" x2="16" y2="7"/><line x1="8" y1="11" x2="14" y2="11"/></svg>',
  navMap: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>',
  themeLight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  themeDark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  themeMilkTea: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/></svg>',
  themeSeaSalt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M2 7c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/></svg>',
};

export const SIX_STAT_ICONS = {
  外交: '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8"/><path d="M8 11h6"/></svg>',
  军事: '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/><path d="M16 16l4 4"/><path d="M8 16l-4 4"/></svg>',
  管理: '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><path d="M5 7h14"/><path d="M5 7l-2.5 6h5L5 7z"/><path d="M19 7l-2.5 6h5L19 7z"/><line x1="8" y1="21" x2="16" y2="21"/></svg>',
  谋略: '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.6"/></svg>',
  学识: '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h7a4 4 0 0 1 3 1.4A4 4 0 0 1 15 4h7v15h-7a3 3 0 0 0-3 2.5A3 3 0 0 0 9 19H2V4z"/><line x1="12" y1="5.4" x2="12" y2="21.5"/></svg>',
  勇武: '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/><path d="M12 7v8"/><path d="M8.5 11h7"/></svg>',
};

export function parseUnitProfile(defOrStr) {
  if (defOrStr && typeof defOrStr === 'object') {
    return {
      atk: Number(defOrStr.atk) || 0,
      def: Number(defOrStr.def) || 0,
      siege: Number(defOrStr.siege) || 0,
      counters: Array.isArray(defOrStr.counters) ? defOrStr.counters : [],
    };
  }
  const s = String(defOrStr || '');
  const atkM = s.match(/攻(\d+)/);
  const defM = s.match(/韧(\d+)/);
  const siegeM = s.match(/攻城([\d.]+)/);
  const ctrM = s.match(/克([^\s·]+)/);
  return {
    atk: atkM ? parseInt(atkM[1], 10) : 0,
    def: defM ? parseInt(defM[1], 10) : 0,
    siege: siegeM ? parseFloat(siegeM[1]) : 0,
    counters: ctrM ? ctrM[1].split(/[/、,]/).map((x) => x.trim()).filter(Boolean) : [],
  };
}

/**
 * 原卡状态栏同款纯图标攻防克制条（不重复输出「攻110/韧40·克重步」文字）
 */
export function renderUnitProfileBadges(defOrStr) {
  const p = parseUnitProfile(defOrStr);
  let out = '<div class="unit-stat-bar">';
  if (p.atk > 0) {
    out += `<span class="u-stat is-atk num" title="攻击力 ${p.atk}">${ICONS.sword}<b>${p.atk}</b></span>`;
  }
  if (p.def > 0) {
    out += `<span class="u-stat is-def num" title="韧性 ${p.def}">${ICONS.shield}<b>${p.def}</b></span>`;
  }
  if (p.siege > 0) {
    out += `<span class="u-stat is-siege num" title="攻城效率 ${p.siege}">${ICONS.siege}<b>${p.siege}</b></span>`;
  }
  if (p.counters.length) {
    const tags = p.counters.map((c) => `<span class="u-ctr-tag">${escapeHtml(c)}</span>`).join('');
    out += `<span class="u-stat is-ctr" title="克制：${escapeHtml(p.counters.join('、'))}">${ICONS.counter}${tags}</span>`;
  }
  out += '</div>';
  return out;
}

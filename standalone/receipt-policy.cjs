'use strict';

// 行动回执防出戏分流与转译规则（与 standalone-frontend/public/js/receipt-policy.mjs 保持同构一致）
const DEFAULT_EXCLUDED_RECEIPT_TYPES = new Set([
  'decision',
  'law',
  'city_building',
  'facility',
  'court',
  'upgrade',
  'neoforce',
  'draw',
  'tax',
]);

const NARRATIVE_STAMP_OVERRIDES = {
  draw: '幕僚延揽',
  decision: '政令施措',
  neoforce: '远道商讯',
  city_building: '营造工务',
  facility: '营造工务',
  court: '营造工务',
  upgrade: '营造工务',
  law: '法令施行',
  tax: '钱粮度支',
  story_event: '事件回响',
  equip: '整备器物',
  contract_board: '委托布告',
};

function entryType(entry) {
  if (!entry || typeof entry !== 'object') return '';
  return String(entry.type || entry.kind || '').trim();
}

function collapseInline(raw) {
  return String(raw || '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractPopupEvents(entry) {
  if (!entry || typeof entry !== 'object') return [];
  const list = [];
  if (Array.isArray(entry.storyEvents)) list.push(...entry.storyEvents);
  if (entry.conquestEvent && typeof entry.conquestEvent === 'object') list.push(entry.conquestEvent);
  return list.filter((ev) => {
    if (!ev || typeof ev !== 'object') return false;
    const title = collapseInline(ev.title);
    const quote = collapseInline(ev.quote);
    const paras = Array.isArray(ev.paragraphs)
      ? ev.paragraphs.map(collapseInline).filter(Boolean)
      : collapseInline(ev.desc)
        ? [collapseInline(ev.desc)]
        : [];
    return Boolean(title || quote || paras.length);
  });
}

function hasPopupEvents(entry) {
  return extractPopupEvents(entry).length > 0;
}

function formatPopupEventsInline(entry) {
  const events = extractPopupEvents(entry);
  if (!events.length) return '';
  return events
    .map((ev) => {
      const title = collapseInline(ev.title);
      const kicker = collapseInline(ev.kicker);
      const quote = collapseInline(ev.quote);
      const paras = Array.isArray(ev.paragraphs)
        ? ev.paragraphs.map(collapseInline).filter(Boolean)
        : String(ev.desc || '')
            .split(/\r?\n+/)
            .map(collapseInline)
            .filter(Boolean);
      const head = title
        ? kicker && kicker !== title
          ? `《${title}》（${kicker}）`
          : `《${title}》`
        : kicker
          ? `《${kicker}》`
          : '《事件回响》';
      const parts = [head];
      if (quote) parts.push(`引言：「${quote}」`);
      if (paras.length) parts.push(paras.join(' '));
      return parts.join(' ');
    })
    .join(' ｜ ');
}

function entryRawText(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const base = String(entry.message || entry.record || '').trim();
  if (entryType(entry) === 'check' && entry.command && base && !base.startsWith(entry.command)) {
    return entry.command + '：' + base;
  }
  return base;
}

// 纯元事件 / 跨界系统开关：仅在长卷留档与弹窗展示，不进回执托盘、不进正文与书信上下文
function isSilentNarrativeReceipt(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (hasPopupEvents(entry)) return false;
  const type = entryType(entry);
  const msg = String(entry.message || '');
  if (type === 'rhodes') return true;
  if (type === 'decision') {
    if (entry.decisionId === 'ark_origin' || entry.id === 'ark_origin') return true;
    if (/开启「?明日方舟起源」?|播送《黑暗时代》|庄园已单开「罗德岛」/.test(msg)) return true;
  }
  if (type === 'deepsea') {
    if (typeof entry.enabled === 'boolean' || entry.mode === 'toggle') return true;
    if (/^已(?:开启|关闭)深海入侵/.test(msg)) return true;
  }
  return false;
}

// 后台战略、基建、决议、抽卡、税账：保留在回执托盘供按需勾选，但默认取消勾选（暂不附入）
function isDefaultExcludedReceipt(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (isSilentNarrativeReceipt(entry)) return true;
  if (hasPopupEvents(entry)) return false;
  return DEFAULT_EXCLUDED_RECEIPT_TYPES.has(entryType(entry));
}

function getNarrativeActionStamp(entry, fallbackStamp = '敕令回执') {
  const type = entryType(entry);
  return NARRATIVE_STAMP_OVERRIDES[type] || fallbackStamp;
}

function sanitizeNarrativeReceiptText(raw) {
  let text = String(raw || '').trim();
  if (!text) return '';

  // 去掉括号内的游戏账目/数值/机制注记（保留地理、政体等世界内括号，如「（港区制）」「（灵武）」）
  text = text.replace(
    /（[^（）]*(?:[+-]\s*\d+\s*(?:金|结晶|%)|\d+\s*金|余额|结晶|基建许可|抽卡|寻访|Lv\.\d+|控制力|民众好感|民心|好感度?|信任度?|婚舰·誓约之戒|严核商税附加耗费)[^（）]*）/g,
    ''
  );
  // 去掉句中纯数值与游戏等级词
  text = text
    .replace(/，?\s*(?:支付|花费|实付|旅费|报酬)\s*\d+\s*金(?:\/月)?/g, '')
    .replace(/，?\s*(?:月收|新月税|月红利|罗德岛月收|港区控制合计|全直辖领地控制力|当地民心|民众好感|控制力|好感|信任)\s*[+-]?\d+(?:\s*金(?:\/月)?)?/g, '')
    .replace(/，?\s*未再扣费/g, '')
    .replace(/\s*(?:升至|至)?\s*Lv\.\d+/gi, '')
    .replace(/已占外位\s*\d+/g, '已开工营造')
    .replace(/（\s*）/g, '')
    .replace(/[，、；;]+([。！？])/g, '$1')
    .replace(/([，、；;：:。！？])\s+/g, '$1')
    .replace(/([：:])\s*([，；;。])/g, '$2')
    .replace(/，{2,}/g, '，')
    .replace(/；{2,}/g, '；')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[，；;、]+/, '')
    .trim();

  return text;
}

// 将行动回执转译为 867 世界内客观事实，避免把系统决议名、玩梗标题、抽卡术语与数值灌入 AI
function formatNarrativeReceiptText(entry) {
  if (!entry || typeof entry !== 'object') return '';
  if (isSilentNarrativeReceipt(entry)) return '';
  const type = entryType(entry);
  const raw = entryRawText(entry);
  const popupText = formatPopupEventsInline(entry);
  if (!raw && !popupText) return '';

  const withPopup = (base) => {
    const cleanBase = collapseInline(base);
    if (!popupText) return cleanBase;
    return cleanBase ? `${cleanBase} 事件全文：${popupText}` : `事件全文：${popupText}`;
  };

  if (type === 'story_event') {
    return withPopup(raw || '已完成任务树节点事件。');
  }

  if (type === 'check') {
    return withPopup(raw);
  }

  if (type === 'decision') {
    const did = String(entry.decisionId || entry.id || '');
    if (did === 'ark_origin' || entry.id === 'ark_origin') {
      return withPopup('夜访来客与罗德岛契约已定，阿米娅已加入同行。');
    }
    if (did === 'hm_activate_holysite_decision' || raw.includes('建立强大的海军')) {
      return withPopup('领地已下令整饬船政、筹建水师基干。');
    }
    if (did.startsWith('restore_ruin:') || raw.includes('重建废墟地产')) {
      const siteName = entry.siteName || /已在([^「」\s]+)执行「重建废墟地产」/.exec(raw)?.[1] || '';
      return withPopup(
        siteName
          ? `已在${siteName}召募流民与工匠，修葺战后残垣并恢复地方官署。`
          : '已召募流民与工匠，修葺战后残垣并恢复地方官署。'
      );
    }
    const holySiteName = entry.siteName || /颁行决议「[^」]+」（([^）]+)）/.exec(raw)?.[1] || '';
    if (entry.siteCode || holySiteName || raw.includes('圣地落成')) {
      return withPopup(
        holySiteName
          ? `已在${holySiteName}拨款修缮礼仪据点与地方设施，安抚市井人心。`
          : '已拨款修缮地方礼仪据点与城邑设施，安抚市井人心。'
      );
    }
    const cleaned = sanitizeNarrativeReceiptText(raw.replace(/^颁行决议「[^」]+」[，：:]?/, '领地已颁行新政：'));
    return withPopup(cleaned || '领地已颁行一项新政措施。');
  }

  if (type === 'draw') {
    const name =
      entry.picked?.name ||
      /^[^：:]+[：:]\s*([^\s，。]+)\s*已抵达/.exec(raw)?.[1] ||
      '';
    if (name) {
      const loc = String(entry.location || '').trim();
      return withPopup(loc ? `新近延揽${name}抵达${loc}入幕效力。` : `新近延揽${name}入幕效力。`);
    }
    return withPopup(sanitizeNarrativeReceiptText(raw));
  }

  if (type === 'neoforce') {
    if (entry.mode === 'rail_expand' || raw.includes('萌铁扩轨')) {
      const pair =
        entry.edge?.aName && entry.edge?.bName
          ? `${entry.edge.aName}至${entry.edge.bName}`
          : /贯通「([^」]+)」/.exec(raw)?.[1]?.replace(/[—-]/g, '至') || '';
      return withPopup(pair ? `已修筑并贯通${pair}之间的商路干线。` : '已修筑并贯通一段新的陆路商道干线。');
    }
    if (entry.mode === 'gift' || raw.startsWith('NEOFORCE 业务往来')) {
      return withPopup('已通过远道商路与外埠通商联络，交割往来物资。');
    }
    if (entry.mode === 'boon' || raw.startsWith('NEOFORCE 援助')) {
      return withPopup('已收到外埠调拨的物资与军政支援。');
    }
    return withPopup(sanitizeNarrativeReceiptText(raw.replace(/NEOFORCE\s*/gi, '外埠')));
  }

  if (type === 'law') {
    const groupName = entry.groupName || /颁行([^「]+)「([^」]+)」/.exec(raw)?.[1] || '';
    const label = entry.label || /颁行([^「]+)「([^」]+)」/.exec(raw)?.[2] || '';
    if (label) {
      return withPopup(`领地已颁行${groupName}新制「${label}」。`);
    }
    return withPopup(sanitizeNarrativeReceiptText(raw));
  }

  if (type === 'city_building') {
    const siteName = entry.siteName || /^([^「」\s]+?)(?:兴建|扩建|奇观落成)「/.exec(raw)?.[1] || '';
    const name = entry.name || /(?:兴建|扩建|奇观落成)「([^」]+)」/.exec(raw)?.[1] || '';
    if (siteName && name) {
      if (entry.kind === 'special' || raw.includes('奇观落成')) {
        return withPopup(`${siteName}的「${name}」已营造落成。`);
      }
      return withPopup(`${siteName}已完成「${name}」的修缮与扩建。`);
    }
    return withPopup(sanitizeNarrativeReceiptText(raw));
  }

  if (type === 'upgrade') {
    const m = /将【([^】]+)】扩建为([^，。]+)/.exec(raw);
    if (m) return withPopup(`${m[1]}已完成城邑扩建，规模升为${m[2]}。`);
    return withPopup(sanitizeNarrativeReceiptText(raw));
  }

  if (type === 'oath') {
    const name = entry.name || /^与([^在]+)在教堂缔结誓约/.exec(raw)?.[1] || '';
    if (name) return withPopup(`与${name}在教堂郑重缔结誓约。`);
    return withPopup(sanitizeNarrativeReceiptText(raw));
  }

  return withPopup(sanitizeNarrativeReceiptText(raw));
}

module.exports = {
  DEFAULT_EXCLUDED_RECEIPT_TYPES,
  NARRATIVE_STAMP_OVERRIDES,
  extractPopupEvents,
  hasPopupEvents,
  formatPopupEventsInline,
  isSilentNarrativeReceipt,
  isDefaultExcludedReceipt,
  getNarrativeActionStamp,
  sanitizeNarrativeReceiptText,
  formatNarrativeReceiptText,
};

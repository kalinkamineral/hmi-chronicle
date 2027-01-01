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
};

function entryType(entry) {
  if (!entry || typeof entry !== 'object') return '';
  return String(entry.type || entry.kind || '').trim();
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
  if (!raw) return '';

  if (type === 'check') {
    return raw;
  }

  if (type === 'decision') {
    const did = String(entry.decisionId || entry.id || '');
    if (did === 'hm_activate_holysite_decision' || raw.includes('建立强大的海军')) {
      return '领地已下令整饬船政、筹建水师基干。';
    }
    if (did.startsWith('restore_ruin:') || raw.includes('重建废墟地产')) {
      const siteName = entry.siteName || /已在([^「」\s]+)执行「重建废墟地产」/.exec(raw)?.[1] || '';
      return siteName
        ? `已在${siteName}召募流民与工匠，修葺战后残垣并恢复地方官署。`
        : '已召募流民与工匠，修葺战后残垣并恢复地方官署。';
    }
    const holySiteName = entry.siteName || /颁行决议「[^」]+」（([^）]+)）/.exec(raw)?.[1] || '';
    if (entry.siteCode || holySiteName || raw.includes('圣地落成')) {
      return holySiteName
        ? `已在${holySiteName}拨款修缮礼仪据点与地方设施，安抚市井人心。`
        : '已拨款修缮地方礼仪据点与城邑设施，安抚市井人心。';
    }
    const cleaned = sanitizeNarrativeReceiptText(raw.replace(/^颁行决议「[^」]+」[，：:]?/, '领地已颁行新政：'));
    return cleaned || '领地已颁行一项新政措施。';
  }

  if (type === 'draw') {
    const name =
      entry.picked?.name ||
      /^[^：:]+[：:]\s*([^\s，。]+)\s*已抵达/.exec(raw)?.[1] ||
      '';
    if (name) {
      const loc = String(entry.location || '').trim();
      return loc ? `新近延揽${name}抵达${loc}入幕效力。` : `新近延揽${name}入幕效力。`;
    }
    return sanitizeNarrativeReceiptText(raw);
  }

  if (type === 'neoforce') {
    if (entry.mode === 'rail_expand' || raw.includes('萌铁扩轨')) {
      const pair =
        entry.edge?.aName && entry.edge?.bName
          ? `${entry.edge.aName}至${entry.edge.bName}`
          : /贯通「([^」]+)」/.exec(raw)?.[1]?.replace(/[—-]/g, '至') || '';
      return pair ? `已修筑并贯通${pair}之间的商路干线。` : '已修筑并贯通一段新的陆路商道干线。';
    }
    if (entry.mode === 'gift' || raw.startsWith('NEOFORCE 业务往来')) {
      return '已通过远道商路与外埠通商联络，交割往来物资。';
    }
    if (entry.mode === 'boon' || raw.startsWith('NEOFORCE 援助')) {
      return '已收到外埠调拨的物资与军政支援。';
    }
    return sanitizeNarrativeReceiptText(raw.replace(/NEOFORCE\s*/gi, '外埠'));
  }

  if (type === 'law') {
    const groupName = entry.groupName || /颁行([^「]+)「([^」]+)」/.exec(raw)?.[1] || '';
    const label = entry.label || /颁行([^「]+)「([^」]+)」/.exec(raw)?.[2] || '';
    if (label) {
      return `领地已颁行${groupName}新制「${label}」。`;
    }
    return sanitizeNarrativeReceiptText(raw);
  }

  if (type === 'city_building') {
    const siteName = entry.siteName || /^([^「」\s]+?)(?:兴建|扩建|奇观落成)「/.exec(raw)?.[1] || '';
    const name = entry.name || /(?:兴建|扩建|奇观落成)「([^」]+)」/.exec(raw)?.[1] || '';
    if (siteName && name) {
      if (entry.kind === 'special' || raw.includes('奇观落成')) {
        return `${siteName}的「${name}」已营造落成。`;
      }
      return `${siteName}已完成「${name}」的修缮与扩建。`;
    }
    return sanitizeNarrativeReceiptText(raw);
  }

  if (type === 'upgrade') {
    const m = /将【([^】]+)】扩建为([^，。]+)/.exec(raw);
    if (m) return `${m[1]}已完成城邑扩建，规模升为${m[2]}。`;
    return sanitizeNarrativeReceiptText(raw);
  }

  if (type === 'oath') {
    const name = entry.name || /^与([^在]+)在教堂缔结誓约/.exec(raw)?.[1] || '';
    if (name) return `与${name}在教堂郑重缔结誓约。`;
    return sanitizeNarrativeReceiptText(raw);
  }

  return sanitizeNarrativeReceiptText(raw);
}

module.exports = {
  DEFAULT_EXCLUDED_RECEIPT_TYPES,
  NARRATIVE_STAMP_OVERRIDES,
  isSilentNarrativeReceipt,
  isDefaultExcludedReceipt,
  getNarrativeActionStamp,
  sanitizeNarrativeReceiptText,
  formatNarrativeReceiptText,
};

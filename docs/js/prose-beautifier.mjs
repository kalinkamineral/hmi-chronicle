// 纯前端无侵入长卷对话格式美化：四层语义块、说话人头像、9 种行内字效与 3 套皮肤
import { escapeHtml, resolveCharacterPortraitUri, renderPortraitImage } from './format.mjs?v=bf7a177f';

export const PROSE_BEAUTIFY_KEY = 'hmi.prose-beautify.v1';

export const PROSE_BEAUTIFY_SKINS = [
  { id: 'chronicle', label: '史志典雅', desc: '朱印边框与宣纸分层，贴合编年史卷' },
  { id: 'xuanpaper', label: '宣纸清笺', desc: '留白疏朗，淡墨细线分隔对白与独白' },
  { id: 'starprism', label: '星海棱光', desc: '港区青金折角与轻盈对白条' },
];

export const PROSE_INLINE_EFFECTS = [
  { tag: '抖', id: 'shake', label: '震颤' },
  { tag: '闪', id: 'flash', label: '微闪' },
  { tag: '浮', id: 'float', label: '浮游' },
  { tag: '霓', id: 'neon', label: '霓光' },
  { tag: '燃', id: 'flame', label: '炽燃' },
  { tag: '冰', id: 'frost', label: '寒霜' },
  { tag: '金', id: 'gold', label: '鎏金' },
  { tag: '暗', id: 'shadow', label: '幽语' },
  { tag: '渐', id: 'gradient', label: '流彩' },
];

const EFFECT_LOOKUP = new Map();
for (const eff of PROSE_INLINE_EFFECTS) {
  EFFECT_LOOKUP.set(eff.tag, eff.id);
  EFFECT_LOOKUP.set(eff.id, eff.id);
}

const VALID_SKINS = new Set(PROSE_BEAUTIFY_SKINS.map((s) => s.id));
const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  avatars: true,
  effects: true,
  skin: 'chronicle',
});

export const PROSE_BEAUTIFY_SAMPLE = [
  '暮色沉入瓜州城垛，风里夹着戈壁的冷砂与炭火香气。',
  '张长春按住腰间百辟刀柄，抬眼望向灯火未熄的议事堂：「河西诸镇初定，今夜这笔粮饷账，{金:须得一笔一笔核清}。」',
  '（若此时能与酒泉、敦煌稳住商路，秋后便不必再看外藩脸色。）',
  '———',
  '曹海圻将一卷新绘海图摊在案上，朱红眼眸映着烛火：“{抖:斥候刚回报}，北道马队已出阳关。{霓:港区航标}的信号也已点亮。”',
  '夜风穿廊而过，檐下铜铃轻轻一响。',
].join('\n\n');

export function readProseBeautifyConfig() {
  try {
    const raw = globalThis.localStorage?.getItem(PROSE_BEAUTIFY_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      enabled: parsed?.enabled !== false,
      avatars: parsed?.avatars !== false,
      effects: parsed?.effects !== false,
      skin: VALID_SKINS.has(parsed?.skin) ? parsed.skin : DEFAULT_CONFIG.skin,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveProseBeautifyConfig(patch = {}, { notify = true } = {}) {
  const cur = readProseBeautifyConfig();
  const next = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : cur.enabled,
    avatars: patch.avatars !== undefined ? Boolean(patch.avatars) : cur.avatars,
    effects: patch.effects !== undefined ? Boolean(patch.effects) : cur.effects,
    skin: VALID_SKINS.has(patch.skin) ? patch.skin : cur.skin,
  };
  globalThis.localStorage?.setItem(PROSE_BEAUTIFY_KEY, JSON.stringify(next));
  if (notify && typeof globalThis.window !== 'undefined') {
    globalThis.window.dispatchEvent(new Event('hmi:display'));
  }
  return next;
}

const graphemeSegmenter = typeof Intl !== 'undefined' && Intl.Segmenter
  ? new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })
  : null;

const ATTACH_PUNCT = /^[，。！？、；：…—,.!?;:」』”’）\)\]》】]+$/;
export const MAX_EFFECT_GRAPHEMES = 40;

export function splitGraphemeClusters(text) {
  const raw = graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(String(text || '')), (s) => s.segment)
    : Array.from(String(text || ''));
  const merged = [];
  for (const unit of raw) {
    if (merged.length > 0 && ATTACH_PUNCT.test(unit)) {
      merged[merged.length - 1] += unit;
    } else {
      merged.push(unit);
    }
  }
  return merged;
}

const EFFECT_TAG_RE = /\{(抖|闪|浮|霓|燃|冰|金|暗|渐|shake|flash|float|neon|flame|frost|gold|shadow|gradient)[:：]([^{}\n]*)\}/gi;
const UNCLOSED_EFFECT_RE = /\{(抖|闪|浮|霓|燃|冰|金|暗|渐|shake|flash|float|neon|flame|frost|gold|shadow|gradient)[:：]([^{}\n]*)$/i;

export function stripInlineEffects(text) {
  return String(text ?? '')
    .replace(EFFECT_TAG_RE, '$2')
    .replace(UNCLOSED_EFFECT_RE, '$2');
}

function renderBoldSafe(text) {
  const escaped = escapeHtml(text);
  return escaped.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
}

function renderInlineText(text, { effects = true, streaming = false } = {}) {
  let src = String(text ?? '');
  if (streaming) {
    src = src.replace(UNCLOSED_EFFECT_RE, '$2');
  }
  if (!effects) {
    return renderBoldSafe(stripInlineEffects(src));
  }
  let out = '';
  let lastIdx = 0;
  EFFECT_TAG_RE.lastIndex = 0;
  let m;
  while ((m = EFFECT_TAG_RE.exec(src)) !== null) {
    if (m.index > lastIdx) {
      out += renderBoldSafe(src.slice(lastIdx, m.index));
    }
    const effectId = EFFECT_LOOKUP.get(m[1].toLowerCase()) || 'gold';
    const inner = m[2];
    if (!inner) {
      lastIdx = m.index + m[0].length;
      continue;
    }
    const clusters = splitGraphemeClusters(inner);
    const animated = clusters.slice(0, MAX_EFFECT_GRAPHEMES);
    const overflow = clusters.slice(MAX_EFFECT_GRAPHEMES).join('');
    const spans = animated
      .map((ch, idx) => `<span class="pb-ch" style="--pb-i:${idx}">${escapeHtml(ch)}</span>`)
      .join('');
    const tail = overflow ? `<span class="pb-ch-rest">${escapeHtml(overflow)}</span>` : '';
    out += `<span class="pb-fx pb-fx-${effectId}" data-fx="${effectId}">${spans}${tail}</span>`;
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < src.length) {
    out += renderBoldSafe(src.slice(lastIdx));
  }
  return out;
}

const DIVIDER_RE = /^(?:[-—─═*·•~～]{3,}|[◆◇✦✧❖■□★☆●○\s]{3,})$/;
const SCENE_HEADER_RE = /^(?:[—─═-]{2,}\s*([^—─═-]{1,28}?)\s*[—─═-]{2,}|【([^】]{1,24})】)$/;
const THOUGHT_WRAP_RE = /^(?:（([^）]+)）|\(([^)]+)\)|\*([^*\n]{2,})\*)$/;
const THOUGHT_PREFIX_RE = /^(?:内心|心想|暗想|心道|暗道|默念|心理)[:：]\s*(.+)$/;

const SPEECH_VERBS = '(?:说道|笑道|问道|答道|回道|叹道|喝道|冷笑道|轻声道|沉声道|低声道|低语|开口道|开口|接道|续道|叫道|喊道|哼道|喃喃道|喃喃|道|说|问|答|笑|叹|喝|唤|应|哼|嘱咐|吩咐|提醒|插话|打断|补了一句|补充道)';
const EXCLUDE_SPEAKERS = new Set([
  '此时', '此刻', '这时', '忽然', '突然', '随即', '接着', '随后', '然而', '但是', '不过',
  '只见', '却见', '远处', '门外', '堂内', '帐内', '帐外', '城上', '城下', '夜色', '风声',
  '众人', '旁白', '系统', '提示', '场景', '地点', '时间', '气候', '天气', '回执', '纪要',
  '第一', '第二', '第三', '一旁', '片刻', '半晌', '良久', '许久', '刚才', '方才', '如今',
]);

function buildCastDirectory(context = {}) {
  const map = new Map();
  const list = [];
  const add = (entry) => {
    if (!entry) return;
    const name = typeof entry === 'string' ? entry.trim() : String(entry.name || entry.姓名 || '').trim();
    if (!name || name.length > 18 || map.has(name)) return;
    const item = {
      name,
      id: typeof entry === 'object' ? (entry.id || '') : '',
      title: typeof entry === 'object' ? (entry.title || entry.身份 || '') : '',
      portraitUri: typeof entry === 'object' ? (entry.portraitUri || '') : '',
    };
    map.set(name, item);
    list.push(item);
  };
  if (context.user) add({ name: context.user, title: '主公' });
  for (const c of context.cast || []) add(c);
  for (const lord of Object.values(context.catalog?.lords || {})) {
    if (lord?.name) add({ name: lord.name, title: lord.title || '' });
  }
  list.sort((a, b) => b.name.length - a.name.length);
  return { map, list };
}

function extractQuoteSegments(line, streaming = false) {
  const segments = [];
  const openToClose = { '「': '」', '“': '”', '『': '』' };
  let i = 0;
  let buf = '';
  while (i < line.length) {
    const ch = line[i];
    const closeCh = openToClose[ch];
    if (closeCh) {
      const endIdx = line.indexOf(closeCh, i + 1);
      if (endIdx > i + 1) {
        if (buf) { segments.push({ type: 'text', value: buf }); buf = ''; }
        segments.push({ type: 'quote', open: ch, close: closeCh, value: line.slice(i + 1, endIdx), closed: true });
        i = endIdx + 1;
        continue;
      }
      if (streaming && endIdx === -1 && i + 1 < line.length) {
        if (buf) { segments.push({ type: 'text', value: buf }); buf = ''; }
        segments.push({ type: 'quote', open: ch, close: closeCh, value: line.slice(i + 1), closed: false });
        i = line.length;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }
  if (buf) segments.push({ type: 'text', value: buf });
  return segments;
}

function matchKnownSpeaker(text, castDir) {
  if (!text) return '';
  let best = '';
  let bestIdx = -1;
  for (const item of castDir.list) {
    const idx = text.lastIndexOf(item.name);
    if (idx > bestIdx || (idx === bestIdx && item.name.length > best.length)) {
      bestIdx = idx;
      best = item.name;
    }
  }
  return best;
}

function cleanSpeakerCandidate(raw) {
  const s = String(raw || '')
    .trim()
    .replace(/^[【\[\(（]|[】\]\)）]$/g, '')
    .replace(/[，。！？、；：\s]+$/g, '');
  if (!s || s.length > 10 || EXCLUDE_SPEAKERS.has(s)) return '';
  if (/[「」“”『』{}<>《》]/.test(s)) return '';
  return s;
}

function inferSpeaker(leadText, tailText, castDir) {
  const lead = String(leadText || '').trim();
  const tail = String(tailText || '').trim();

  // 1. 方括号显式前置说话人：如「【曹海圻】：」
  const bracketLead = lead.match(/^【([^】]{1,12})】[:：]?$/);
  if (bracketLead) {
    const cand = cleanSpeakerCandidate(bracketLead[1]);
    if (cand) return cand;
  }

  // 2. 在引语前的叙述中优先匹配已知角色
  const knownLead = matchKnownSpeaker(lead, castDir);
  if (knownLead) return knownLead;

  // 3. 引语前「姓名 + 说话动词 + 冒号/逗号」，如「驿卒笑道：」
  const directVerbRe = new RegExp(`^([\\u4e00-\\u9fa5A-Za-z0-9·]{1,6})${SPEECH_VERBS}[:：，,]?$`);
  const dvm = lead.match(directVerbRe);
  if (dvm) {
    const cand = cleanSpeakerCandidate(dvm[1]);
    if (cand) return cand;
  }

  // 4. 显式短姓名 + 冒号：如「驿卒：」
  const directColon = lead.match(/^([\u4e00-\u9fa5A-Za-z0-9·]{1,6})[:：]$/);
  if (directColon) {
    const cand = cleanSpeakerCandidate(directColon[1]);
    if (cand) return cand;
  }

  // 5. 引语后附带说话人：如「“……”张长春道。」
  const knownTail = matchKnownSpeaker(tail, castDir);
  if (knownTail) return knownTail;

  const tailVerbRe = new RegExp(`^[，,\\s]*([\\u4e00-\\u9fa5A-Za-z0-9·]{1,6})${SPEECH_VERBS}`);
  const tm = tail.match(tailVerbRe);
  if (tm) {
    const cand = cleanSpeakerCandidate(tm[1]);
    if (cand) return cand;
  }

  return '';
}

function trimAttributionColon(text, speaker) {
  const t = String(text || '').trim();
  if (!t) return '';
  if (speaker && (t === `${speaker}：` || t === `${speaker}:` || t === `【${speaker}】` || t === `【${speaker}】：` || t === `【${speaker}】:`)) {
    return '';
  }
  return t;
}

export function parseProseBlocks(text, context = {}, { streaming = false } = {}) {
  const castDir = buildCastDirectory(context);
  const lines = String(text ?? '')
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const blocks = [];
  for (const line of lines) {
    if (DIVIDER_RE.test(line)) {
      blocks.push({ type: 'divider', label: '' });
      continue;
    }
    const sceneMatch = line.match(SCENE_HEADER_RE);
    if (sceneMatch && !/[「“『]/.test(line)) {
      blocks.push({ type: 'divider', label: (sceneMatch[1] || sceneMatch[2] || '').trim() });
      continue;
    }

    const thoughtPrefix = line.match(THOUGHT_PREFIX_RE);
    if (thoughtPrefix) {
      blocks.push({ type: 'thought', text: thoughtPrefix[1].trim() });
      continue;
    }
    const thoughtWrap = line.match(THOUGHT_WRAP_RE);
    if (thoughtWrap && !/[「“]/.test(line)) {
      const inner = (thoughtWrap[1] || thoughtWrap[2] || thoughtWrap[3] || '').trim();
      if (inner) {
        blocks.push({ type: 'thought', text: inner });
        continue;
      }
    }

    const segments = extractQuoteSegments(line, streaming);
    const quotes = segments.filter((s) => s.type === 'quote');
    if (quotes.length > 0) {
      const firstQuoteIdx = segments.findIndex((s) => s.type === 'quote');
      const leadRaw = segments.slice(0, firstQuoteIdx).map((s) => s.value).join('').trim();
      const tailRaw = segments.slice(firstQuoteIdx + 1).filter((s) => s.type === 'text').map((s) => s.value).join('').trim();
      const speaker = inferSpeaker(leadRaw, tailRaw, castDir);
      const lead = trimAttributionColon(leadRaw, speaker);
      const isSelf = Boolean(speaker && context.user && speaker === context.user);
      blocks.push({
        type: 'dialogue',
        speaker,
        isSelf,
        lead,
        segments: firstQuoteIdx > 0 && !lead ? segments.slice(firstQuoteIdx) : segments,
      });
      continue;
    }

    // 无引号但显式「已知角色：话语」形式
    const colonLine = line.match(/^(?:【([^】]{1,12})】|([\u4e00-\u9fa5A-Za-z0-9·]{1,10}))[:：]\s*(.+)$/);
    if (colonLine) {
      const cand = cleanSpeakerCandidate(colonLine[1] || colonLine[2]);
      if (cand && castDir.map.has(cand)) {
        blocks.push({
          type: 'dialogue',
          speaker: cand,
          isSelf: Boolean(context.user && cand === context.user),
          lead: '',
          segments: [{ type: 'quote', open: '「', close: '」', value: colonLine[3].trim(), closed: true }],
        });
        continue;
      }
    }

    blocks.push({ type: 'narration', text: line });
  }
  return blocks;
}

function resolveSpeakerAvatar(speaker, context, castDir) {
  if (!speaker) return '';
  const entry = castDir.map.get(speaker);
  if (entry?.portraitUri) return entry.portraitUri;
  return resolveCharacterPortraitUri(speaker, context.catalog, context.art, { id: entry?.id || '', w: 120 });
}

export function renderBeautifiedProse(text, context = {}, options = {}) {
  const config = options.config || readProseBeautifyConfig();
  const streaming = Boolean(options.streaming);
  const blocks = parseProseBlocks(text, context, { streaming });
  if (!blocks.length) return '';
  const castDir = buildCastDirectory(context);
  const fxOpts = { effects: config.effects !== false, streaming };

  const html = blocks.map((block) => {
    if (block.type === 'divider') {
      return block.label
        ? `<div class="pb-divider" role="separator"><span>${escapeHtml(block.label)}</span></div>`
        : '<div class="pb-divider is-bare" role="separator" aria-hidden="true"><span>✦</span></div>';
    }
    if (block.type === 'thought') {
      return `<blockquote class="pb-thought"><span class="pb-thought-mark" aria-hidden="true">心念</span><p>${renderInlineText(block.text, fxOpts)}</p></blockquote>`;
    }
    if (block.type === 'dialogue') {
      const speaker = block.speaker;
      const avatarHtml = config.avatars && speaker
        ? (() => {
          const uri = resolveSpeakerAvatar(speaker, context, castDir);
          return `<span class="pb-avatar">${renderPortraitImage(speaker, uri, { className: 'pb-avatar-img', fallbackClass: 'pb-avatar-fallback', w: 120, decorative: true })}</span>`;
        })()
        : '';
      const title = speaker ? castDir.map.get(speaker)?.title || '' : '';
      const headerHtml = speaker
        ? `<div class="pb-speaker">${avatarHtml}<span class="pb-speaker-name">${escapeHtml(speaker)}</span>${title ? `<span class="pb-speaker-title">${escapeHtml(title)}</span>` : ''}</div>`
        : '';

      const leadHtml = block.lead
        ? `<div class="pb-beat">${renderInlineText(block.lead, fxOpts)}</div>`
        : '';

      const contentParts = [];
      const startIdx = block.lead ? block.segments.findIndex((s) => s.type === 'quote') : 0;
      for (let i = Math.max(0, startIdx); i < block.segments.length; i += 1) {
        const seg = block.segments[i];
        if (seg.type === 'quote') {
          const openQ = escapeHtml(seg.open || '「');
          const closeQ = seg.closed ? escapeHtml(seg.close || '」') : '';
          contentParts.push(
            `<span class="pb-quote${seg.closed ? '' : ' is-streaming'}"><span class="pb-qmark" aria-hidden="true">${openQ}</span>${renderInlineText(seg.value, fxOpts)}${closeQ ? `<span class="pb-qmark" aria-hidden="true">${closeQ}</span>` : ''}</span>`
          );
        } else if (seg.value.trim()) {
          contentParts.push(`<span class="pb-inline-beat">${renderInlineText(seg.value, fxOpts)}</span>`);
        }
      }

      return `<div class="pb-dialogue${block.isSelf ? ' is-self' : ''}${speaker ? ' has-speaker' : ''}">${headerHtml}${leadHtml}<div class="pb-speech">${contentParts.join('')}</div></div>`;
    }
    return `<p class="pb-narration">${renderInlineText(block.text, fxOpts)}</p>`;
  }).join('');

  return `<div class="prose-beautified" data-prose-skin="${escapeHtml(config.skin)}" data-prose-avatars="${config.avatars ? '1' : '0'}" data-prose-effects="${config.effects ? '1' : '0'}">${html}</div>`;
}

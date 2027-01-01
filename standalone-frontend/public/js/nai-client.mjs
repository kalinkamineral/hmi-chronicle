// 纯浏览器端 NovelAI V4 / V4.5 / V5 客户端：配置存储、协议构造、中转并词、纯前端 ZIP 解码与防重复扣费队列

export const NAI_CONFIG_STORAGE_KEY = 'hmi.web.nai-config.v1';
export const DEFAULT_NAI_ENDPOINT = 'https://image.novelai.net/ai/generate-image';

export const NAI_MODELS = [
  { id: 'nai-diffusion-5-full', label: 'NAI Diffusion V5 Full（强制 karras）' },
  { id: 'nai-diffusion-5-curated', label: 'NAI Diffusion V5 Curated（强制 karras）' },
  { id: 'nai-diffusion-4-5-full', label: 'NAI Diffusion V4.5 Full（推荐）' },
  { id: 'nai-diffusion-4-5-curated', label: 'NAI Diffusion V4.5 Curated' },
  { id: 'nai-diffusion-4-full', label: 'NAI Diffusion V4 Full' },
  { id: 'nai-diffusion-4-curated-preview', label: 'NAI Diffusion V4 Curated' },
];

export const NAI_SAMPLERS = [
  'k_euler_ancestral',
  'k_euler',
  'k_dpmpp_2s_ancestral',
  'k_dpmpp_2m',
  'k_dpmpp_sde',
  'ddim_v3',
];

export const NAI_NOISE_SCHEDULES = [
  'karras',
  'native',
  'exponential',
  'polyexponential',
];

export const NAI_SIZE_PRESETS = [
  { id: 'landscape', label: '横幅画卷 1216×832', width: 1216, height: 832 },
  { id: 'portrait', label: '竖幅立绘 832×1216', width: 832, height: 1216 },
  { id: 'square', label: '方幅插画 1024×1024', width: 1024, height: 1024 },
];

export const DEFAULT_NAI_STYLE_PREFIX = 'masterpiece, best quality, very aesthetic, absurdres, painterly anime illustration, cinematic lighting';
export const DEFAULT_NAI_NEGATIVE = 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page';

const DEFAULT_CONFIG = Object.freeze({
  endpoint: DEFAULT_NAI_ENDPOINT,
  apiKey: '',
  model: 'nai-diffusion-4-5-full',
  width: 1216,
  height: 832,
  steps: 28,
  scale: 5.5,
  sampler: 'k_euler_ancestral',
  noiseSchedule: 'karras',
  stylePrefix: DEFAULT_NAI_STYLE_PREFIX,
  negativePrompt: DEFAULT_NAI_NEGATIVE,
  useLlmPrompt: true,
  autoGenerate: false,
});

const COORD_GRID = [0.1, 0.3, 0.5, 0.7, 0.9];

export function isNaiV5Model(model) {
  const m = String(model || '').toLowerCase();
  const cleaned = m.replace(/4[._-]5/g, '');
  return /diffusion[._-]?5/.test(cleaned);
}

export function alignDim64(value, fallback = 1024) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  const clamped = Math.max(64, Math.min(2048, n));
  return Math.max(64, Math.round(clamped / 64) * 64);
}

export function snapCoord(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.5;
  let best = COORD_GRID[0];
  let minDiff = Math.abs(n - best);
  for (const g of COORD_GRID) {
    const d = Math.abs(n - g);
    if (d < minDiff) {
      minDiff = d;
      best = g;
    }
  }
  return best;
}

export function normalizeNaiEndpoint(raw) {
  const s = String(raw || '').trim();
  if (!s) return DEFAULT_NAI_ENDPOINT;
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new Error('NovelAI 接口地址格式无效，请填写完整 URL（如 https://image.novelai.net/ai/generate-image）');
  }
  if (u.username || u.password) {
    throw new Error('请将鉴权密钥填在 API Key 栏，不要写在 URL 内');
  }
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocal)) {
    throw new Error('远程 NovelAI 接口须使用 HTTPS（仅本机回环调试允许 HTTP）');
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname.replace(/\/+$/, '');
  if (host === 'novelai.net' || host.endsWith('.novelai.net')) {
    if (!path || path === '/ai') {
      u.pathname = '/ai/generate-image';
    }
    return u.href;
  }
  if (!path) {
    u.pathname = '/ai/generate-image';
  } else if (/^\/(?:v1|api)$/i.test(path)) {
    u.pathname = `${path}/ai/generate-image`;
  } else if (/\/ai$/i.test(path)) {
    u.pathname = `${path}/generate-image`;
  }
  return u.href;
}

export function isRelayEndpoint(rawUrl) {
  try {
    const host = new URL(normalizeNaiEndpoint(rawUrl)).hostname.toLowerCase();
    return host !== 'novelai.net' && !host.endsWith('.novelai.net');
  } catch {
    return false;
  }
}

export function maskNaiSecret(message, apiKey) {
  let out = String(message ?? '');
  const key = String(apiKey || '').trim();
  if (key && key.length >= 6) {
    out = out.split(key).join('***');
    const tail = key.slice(-6);
    if (tail.length >= 6) out = out.split(tail).join('***');
  }
  out = out.replace(/pst-[A-Za-z0-9_-]{8,}/g, 'pst-***');
  out = out.replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer ***');
  return out;
}

export function maskNaiKeyPreview(key) {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

export function readNaiConfig() {
  try {
    const raw = globalThis.localStorage?.getItem(NAI_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const p = JSON.parse(raw);
    const model = String(p?.model || DEFAULT_CONFIG.model).trim() || DEFAULT_CONFIG.model;
    const sampler = NAI_SAMPLERS.includes(p?.sampler) ? p.sampler : DEFAULT_CONFIG.sampler;
    const rawSchedule = NAI_NOISE_SCHEDULES.includes(p?.noiseSchedule) ? p.noiseSchedule : DEFAULT_CONFIG.noiseSchedule;
    return {
      endpoint: String(p?.endpoint || DEFAULT_NAI_ENDPOINT).trim() || DEFAULT_NAI_ENDPOINT,
      apiKey: String(p?.apiKey || '').trim(),
      model,
      width: alignDim64(p?.width, DEFAULT_CONFIG.width),
      height: alignDim64(p?.height, DEFAULT_CONFIG.height),
      steps: Math.max(1, Math.min(50, Math.round(Number(p?.steps) || DEFAULT_CONFIG.steps))),
      scale: Math.max(1, Math.min(15, Number(p?.scale) || DEFAULT_CONFIG.scale)),
      sampler,
      noiseSchedule: isNaiV5Model(model) ? 'karras' : rawSchedule,
      stylePrefix: typeof p?.stylePrefix === 'string' ? p.stylePrefix.trim() : DEFAULT_NAI_STYLE_PREFIX,
      negativePrompt: typeof p?.negativePrompt === 'string' ? p.negativePrompt.trim() : DEFAULT_NAI_NEGATIVE,
      useLlmPrompt: p?.useLlmPrompt !== false,
      autoGenerate: Boolean(p?.autoGenerate),
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveNaiConfig(next = {}) {
  const prev = readNaiConfig();
  const endpoint = normalizeNaiEndpoint(next.endpoint ?? prev.endpoint);
  let apiKey = prev.apiKey;
  if (next.clearKey) {
    apiKey = '';
  } else if (typeof next.apiKey === 'string' && next.apiKey.trim()) {
    apiKey = next.apiKey.trim();
  } else if (normalizeNaiEndpoint(prev.endpoint) !== endpoint && next.endpoint !== undefined) {
    // 更换接口地址且未填新密钥时清空旧密钥，避免误把密钥发往新域名
    apiKey = '';
  }
  if (apiKey && /[^\x20-\x7e]/.test(apiKey)) {
    throw new Error('NovelAI API Key 包含换行或非 ASCII 字符，请重新复制');
  }
  const model = String(next.model || prev.model || DEFAULT_CONFIG.model).trim();
  const sampler = NAI_SAMPLERS.includes(next.sampler) ? next.sampler : prev.sampler;
  const reqSchedule = NAI_NOISE_SCHEDULES.includes(next.noiseSchedule) ? next.noiseSchedule : prev.noiseSchedule;
  const saved = {
    endpoint,
    apiKey,
    model,
    width: alignDim64(next.width ?? prev.width, DEFAULT_CONFIG.width),
    height: alignDim64(next.height ?? prev.height, DEFAULT_CONFIG.height),
    steps: Math.max(1, Math.min(50, Math.round(Number(next.steps ?? prev.steps) || DEFAULT_CONFIG.steps))),
    scale: Math.max(1, Math.min(15, Number(next.scale ?? prev.scale) || DEFAULT_CONFIG.scale)),
    sampler,
    noiseSchedule: isNaiV5Model(model) ? 'karras' : reqSchedule,
    stylePrefix: typeof next.stylePrefix === 'string' ? next.stylePrefix.trim() : prev.stylePrefix,
    negativePrompt: typeof next.negativePrompt === 'string' ? next.negativePrompt.trim() : prev.negativePrompt,
    useLlmPrompt: next.useLlmPrompt !== undefined ? Boolean(next.useLlmPrompt) : prev.useLlmPrompt,
    autoGenerate: next.autoGenerate !== undefined ? Boolean(next.autoGenerate) : prev.autoGenerate,
  };
  globalThis.localStorage?.setItem(NAI_CONFIG_STORAGE_KEY, JSON.stringify(saved));
  return saved;
}

export function clearNaiConfig() {
  globalThis.localStorage?.removeItem(NAI_CONFIG_STORAGE_KEY);
}

function cleanCommaList(str) {
  return String(str || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .join(', ');
}

export function foldCharsForRelay(baseCaption, charCaptions = [], stylePrefix = '') {
  const charBits = (charCaptions || [])
    .map((c) => cleanCommaList(c?.char_caption || c?.prompt || ''))
    .filter(Boolean);
  if (!charBits.length) return cleanCommaList(baseCaption);
  const folded = charBits.join(', ');
  const base = cleanCommaList(baseCaption);
  const prefix = cleanCommaList(stylePrefix);
  if (prefix && base.toLowerCase().startsWith(prefix.toLowerCase())) {
    const rest = base.slice(prefix.length).replace(/^,\s*/, '').trim();
    return [prefix, folded, rest].filter(Boolean).join(', ');
  }
  return [folded, base].filter(Boolean).join(', ');
}

function defaultCharCenters(count) {
  if (count <= 1) return [{ x: 0.5, y: 0.5 }];
  if (count === 2) return [{ x: 0.3, y: 0.5 }, { x: 0.7, y: 0.5 }];
  return [{ x: 0.1, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.9, y: 0.5 }];
}

export function buildNaiRequestPayload({
  scenePrompt = '',
  negativePrompt,
  characters = [],
  config = readNaiConfig(),
  seed,
} = {}) {
  const endpoint = normalizeNaiEndpoint(config.endpoint);
  const model = String(config.model || DEFAULT_CONFIG.model).trim();
  const width = alignDim64(config.width, DEFAULT_CONFIG.width);
  const height = alignDim64(config.height, DEFAULT_CONFIG.height);
  const steps = Math.max(1, Math.min(50, Math.round(Number(config.steps) || DEFAULT_CONFIG.steps)));
  const scale = Math.max(1, Math.min(15, Number(config.scale) || DEFAULT_CONFIG.scale));
  const sampler = NAI_SAMPLERS.includes(config.sampler) ? config.sampler : DEFAULT_CONFIG.sampler;
  const noiseSchedule = isNaiV5Model(model)
    ? 'karras'
    : NAI_NOISE_SCHEDULES.includes(config.noiseSchedule)
      ? config.noiseSchedule
      : 'karras';

  const stylePrefix = cleanCommaList(config.stylePrefix ?? DEFAULT_NAI_STYLE_PREFIX);
  const scene = cleanCommaList(scenePrompt);
  const neg = cleanCommaList(negativePrompt ?? config.negativePrompt ?? DEFAULT_NAI_NEGATIVE);

  const validChars = (characters || []).filter((c) => cleanCommaList(c?.prompt || c?.char_caption || ''));
  const defaults = defaultCharCenters(validChars.length);
  const charCaptions = validChars.slice(0, 6).map((c, idx) => {
    const fallbackCenter = defaults[idx] || { x: 0.5, y: 0.5 };
    const center = {
      x: snapCoord(c.center?.x ?? fallbackCenter.x),
      y: snapCoord(c.center?.y ?? fallbackCenter.y),
    };
    return {
      char_caption: cleanCommaList(c.prompt || c.char_caption),
      centers: [center],
    };
  });
  const negCharCaptions = charCaptions.map((c) => ({
    char_caption: '',
    centers: c.centers,
  }));

  let baseCaption = [stylePrefix, scene].filter(Boolean).join(', ');
  const relay = isRelayEndpoint(endpoint);
  if (relay && charCaptions.length) {
    baseCaption = foldCharsForRelay(baseCaption, charCaptions, stylePrefix);
  }

  const resolvedSeed = Number.isInteger(seed) && seed >= 0
    ? seed
    : Math.floor(Math.random() * 4294967295);

  const useCoords = charCaptions.length > 1;

  return {
    endpoint,
    relay,
    seed: resolvedSeed,
    payload: {
      input: baseCaption,
      model,
      action: 'generate',
      parameters: {
        params_version: 4,
        width,
        height,
        scale,
        sampler,
        steps,
        n_samples: 1,
        ucPreset: 0,
        qualityToggle: false,
        cfg_rescale: 0,
        noise_schedule: noiseSchedule,
        seed: resolvedSeed,
        negative_prompt: neg,
        image_format: 'png',
        v4_prompt: {
          caption: {
            base_caption: baseCaption,
            char_captions: charCaptions,
          },
          use_coords: useCoords,
          use_order: true,
        },
        v4_negative_prompt: {
          caption: {
            base_caption: neg,
            char_captions: negCharCaptions,
          },
          legacy_uc: false,
        },
      },
    },
  };
}

function detectImageMime(bytes) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'image/webp';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  return '';
}

async function inflateRawBytes(compressed) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前环境不支持 DecompressionStream(deflate-raw)，无法解压 NovelAI ZIP 响应');
  }
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

export async function extractImageFromZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw new Error('ZIP 数据不完整');

  // 1. 逆向查找 End of Central Directory (0x06054b50)
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  const entries = [];
  if (eocdOffset >= 0) {
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    let cursor = cdOffset;
    for (let idx = 0; idx < totalEntries && cursor + 46 <= bytes.length; idx += 1) {
      if (view.getUint32(cursor, true) !== 0x02014b50) break;
      const method = view.getUint16(cursor + 10, true);
      const compSize = view.getUint32(cursor + 20, true);
      const nameLen = view.getUint16(cursor + 28, true);
      const extraLen = view.getUint16(cursor + 30, true);
      const commentLen = view.getUint16(cursor + 32, true);
      const localHeaderOffset = view.getUint32(cursor + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
      entries.push({ name, method, compSize, localHeaderOffset });
      cursor += 46 + nameLen + extraLen + commentLen;
    }
  } else if (view.getUint32(0, true) === 0x04034b50) {
    // 无中央目录时的局部头回退
    const method = view.getUint16(8, true);
    const compSize = view.getUint32(18, true);
    const nameLen = view.getUint16(26, true);
    const name = new TextDecoder().decode(bytes.subarray(30, 30 + nameLen));
    entries.push({ name, method, compSize, localHeaderOffset: 0 });
  }

  if (!entries.length) throw new Error('ZIP 压缩包中未发现任何文件条目');
  const chosen = entries.find((e) => /\.(png|webp|jpe?g)$/i.test(e.name)) || entries[0];
  const loc = chosen.localHeaderOffset;
  if (loc + 30 > bytes.length || view.getUint32(loc, true) !== 0x04034b50) {
    throw new Error('ZIP 本地文件头损坏');
  }
  const localNameLen = view.getUint16(loc + 26, true);
  const localExtraLen = view.getUint16(loc + 28, true);
  const dataStart = loc + 30 + localNameLen + localExtraLen;
  const compSize = chosen.compSize || view.getUint32(loc + 18, true);
  const compressed = bytes.subarray(dataStart, dataStart + compSize);

  let raw;
  if (chosen.method === 0) {
    raw = new Uint8Array(compressed);
  } else if (chosen.method === 8) {
    raw = await inflateRawBytes(compressed);
  } else {
    throw new Error(`不支持的 ZIP 压缩方式（method=${chosen.method}）`);
  }
  const mime = detectImageMime(raw) || (/\.webp$/i.test(chosen.name) ? 'image/webp' : 'image/png');
  return { bytes: raw, mime };
}

function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToDataUrl(bytes, mime = 'image/png') {
  if (typeof Buffer !== 'undefined') {
    return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

export async function decodeNaiResponse(res, { fetchImpl = globalThis.fetch } = {}) {
  const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
  if (ct.includes('application/json')) {
    const json = await res.json();
    const b64 = json?.b64_json || json?.image || json?.data?.[0]?.b64_json || json?.images?.[0];
    if (b64) {
      const bytes = base64ToBytes(b64);
      const mime = detectImageMime(bytes) || 'image/png';
      return { bytes, mime };
    }
    const imgUrl = json?.url || json?.data?.[0]?.url;
    if (imgUrl && typeof imgUrl === 'string') {
      const imgRes = await fetchImpl(imgUrl, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!imgRes.ok) throw new Error(`拉取返回图片地址失败（HTTP ${imgRes.status}）`);
      const arr = new Uint8Array(await imgRes.arrayBuffer());
      const mime = detectImageMime(arr) || imgRes.headers?.get?.('content-type') || 'image/png';
      return { bytes: arr, mime };
    }
    throw new Error('JSON 响应中未找到 b64_json 或图片 URL');
  }

  const buf = new Uint8Array(await res.arrayBuffer());
  if (!buf.length) throw new Error('生图响应为空');
  // 检查 ZIP 魔数 PK\x03\x04
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    return extractImageFromZip(buf);
  }
  const mime = detectImageMime(buf);
  if (mime) return { bytes: buf, mime };
  if (ct.includes('image/')) return { bytes: buf, mime: ct.split(';')[0].trim() };
  throw new Error('无法识别生图响应格式（既非 ZIP 也非 PNG/WebP/JPEG/JSON）');
}

// 按 API Key 串行防重复扣费队列：手动优先于自动
const queuesByKey = new Map();

export function enqueueNaiTask(keyTag, taskFn, { priority = 'manual' } = {}) {
  const bucketKey = String(keyTag || '__default__');
  let q = queuesByKey.get(bucketKey);
  if (!q) {
    q = { running: false, items: [] };
    queuesByKey.set(bucketKey, q);
  }
  return new Promise((resolve, reject) => {
    const item = { taskFn, priority: priority === 'manual' ? 0 : 1, resolve, reject };
    if (item.priority === 0) {
      const idx = q.items.findIndex((x) => x.priority > 0);
      if (idx === -1) q.items.push(item);
      else q.items.splice(idx, 0, item);
    } else {
      q.items.push(item);
    }
    pumpQueue(bucketKey);
  });
}

async function pumpQueue(bucketKey) {
  const q = queuesByKey.get(bucketKey);
  if (!q || q.running) return;
  const next = q.items.shift();
  if (!next) {
    queuesByKey.delete(bucketKey);
    return;
  }
  q.running = true;
  try {
    const res = await next.taskFn();
    next.resolve(res);
  } catch (err) {
    next.reject(err);
  } finally {
    q.running = false;
    pumpQueue(bucketKey);
  }
}

function sleepWithAbort(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('生图已取消'));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('生图已取消'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseRetryAfterMs(headerVal, attempt) {
  const sec = Number(headerVal);
  if (Number.isFinite(sec) && sec > 0) {
    return Math.min(30000, Math.round(sec * 1000));
  }
  return Math.min(30000, 1500 * Math.pow(2, attempt));
}

export async function generateNaiImage({
  scenePrompt,
  negativePrompt,
  characters = [],
  config = readNaiConfig(),
  seed,
  priority = 'manual',
  timeoutMs = 90000,
  signal,
  onStatus,
  fetchImpl = globalThis.fetch,
  sleepImpl = sleepWithAbort,
} = {}) {
  const apiKey = String(config?.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('尚未填写 NovelAI API Key，请在「更多 → API设置 → NovelAI 生图 CG」中配置。');
  }
  const built = buildNaiRequestPayload({ scenePrompt, negativePrompt, characters, config, seed });

  return enqueueNaiTask(apiKey, async () => {
    const maxRetries429 = 3;
    for (let attempt = 0; ; attempt += 1) {
      if (signal?.aborted) throw new Error('生图已取消');
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      signal?.addEventListener('abort', onExternalAbort, { once: true });
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        onStatus?.(attempt === 0 ? '正在向 NovelAI 请求绘制 CG…' : `遭遇限流，正在进行第 ${attempt} 次重试…`);
        const res = await fetchImpl(built.endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/x-zip-compressed, application/zip, image/png, application/json',
          },
          body: JSON.stringify(built.payload),
          redirect: 'manual',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        });

        if (res.type === 'opaqueredirect' || [301, 302, 303, 307, 308].includes(res.status)) {
          throw new Error('NovelAI 接口发生跳转，请核对最终接口地址（密钥不会跟随跳转）。');
        }

        if (res.status === 429) {
          const retryHeader = res.headers?.get?.('retry-after');
          await res.body?.cancel?.();
          if (attempt < maxRetries429) {
            const waitMs = parseRetryAfterMs(retryHeader, attempt);
            onStatus?.(`接口限流（HTTP 429），${Math.ceil(waitMs / 1000)} 秒后重试（${attempt + 1}/${maxRetries429}）…`);
            await sleepImpl(waitMs, signal);
            continue;
          }
          throw new Error('NovelAI 触发频率限制（HTTP 429），多次重试仍未通过，请稍后再试。');
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const safeBody = maskNaiSecret(errText.slice(0, 180), apiKey);
          const hints = {
            401: 'API Key 无效或已过期，请核对密钥。',
            402: '账号 Anlas 额度不足或订阅未生效。',
            403: '接口拒绝访问，请检查权限。',
            404: '接口路径不存在，请检查中转路径是否为 /ai/generate-image。',
          };
          const hint = hints[res.status] || (res.status >= 500 ? '上游服务端错误（已停止重试以防重复扣费）。' : '');
          throw new Error(`NovelAI 生图失败（HTTP ${res.status}）。${hint}${safeBody ? ` 详情：${safeBody}` : ''}`);
        }

        const decoded = await decodeNaiResponse(res, { fetchImpl });
        return {
          bytes: decoded.bytes,
          mime: decoded.mime,
          seed: built.seed,
          width: built.payload.parameters.width,
          height: built.payload.parameters.height,
          model: built.payload.model,
          baseCaption: built.payload.parameters.v4_prompt.caption.base_caption,
          negativePrompt: built.payload.parameters.negative_prompt,
          charCaptions: built.payload.parameters.v4_prompt.caption.char_captions,
        };
      } catch (err) {
        if (signal?.aborted) throw new Error('生图已取消');
        if (controller.signal.aborted) {
          throw new Error(`NovelAI 生图超时（${Math.round(timeoutMs / 1000)} 秒），为防止重复扣费已停止重试。`);
        }
        if (err.name === 'TypeError') {
          const corsHint = built.relay
            ? '请检查中转站网络连接、HTTPS 证书及跨域（CORS）设置。'
            : '浏览器直连 NovelAI 官方接口通常受跨域（CORS）限制，请在「API设置 → NovelAI 生图 CG」改填支持 CORS 的中转地址。';
          throw new Error(`未能连接到生图接口：${corsHint}`);
        }
        throw new Error(maskNaiSecret(err.message || String(err), apiKey));
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onExternalAbort);
      }
    }
  }, { priority });
}

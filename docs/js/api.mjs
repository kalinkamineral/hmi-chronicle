import { openBrowserSaves, listBrowserSaves } from './browser-save-index.mjs?v=b1e91f93';
// 浏览器独立运行引擎客户端适配器：零 HTTP 后端依赖，直接调度 browser-engine.mjs 与浏览器 localStorage 模型配置

const CONFIG_STORAGE_KEY = 'hmi.web.model-config.v1';
export const MODEL_STAGES = ['lore', 'plan', 'write', 'extract', 'world', 'mail'];

export function maskKey(key) {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

function endpointUrl(raw, suffix) {
  if (!raw) return '';
  const url = new URL(raw);
  const base = url.pathname.replace(/\/+$/, '').replace(/\/(?:models|chat\/completions)$/i, '');
  url.pathname = (base || '/v1') + suffix;
  return url.href;
}
export const normalizeChatEndpoint = raw => endpointUrl(raw, '/chat/completions');
export const deriveModelsUrl = raw => endpointUrl(raw, '/models');

// 只在同一个服务地址上复用已保存的密钥；切换服务须重新填写。
export function profileKey(previous, endpoint, typed, clear) {
  if (clear) return '';
  if (typed) return typed;
  if (!previous?.key || !previous.endpoint || !endpoint) return '';
  return normalizeChatEndpoint(previous.endpoint) === normalizeChatEndpoint(endpoint) ? previous.key : '';
}

function emptyProfile() {
  return { endpoint: '', model: '', key: '' };
}

function emptyConfig() {
  const stages = {};
  for (const id of MODEL_STAGES) stages[id] = emptyProfile();
  return { default: emptyProfile(), stages };
}

function cleanProfile(src) {
  return {
    endpoint: String(src?.endpoint || '').trim(),
    model: String(src?.model || '').trim(),
    key: String(src?.key || '').trim(),
  };
}

export function readBrowserModelConfig() {
  const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
  if (!raw) return emptyConfig();
  const parsed = JSON.parse(raw);
  const cfg = emptyConfig();
  cfg.default = cleanProfile(parsed.default);
  for (const id of MODEL_STAGES) cfg.stages[id] = cleanProfile(parsed.stages[id]);
  return cfg;
}

export function clearBrowserModelConfig() {
  localStorage.removeItem(CONFIG_STORAGE_KEY);
}

export function saveBrowserModelConfig(next) {
  const prev = readBrowserModelConfig();
  const cfg = emptyConfig();
  const merge = (old, value, oldDefault, newDefault) => {
    const p = cleanProfile(value);
    p.key = profileKey({ ...old, endpoint: old.endpoint || oldDefault }, p.endpoint || newDefault, p.key, value.clearKey);
    if (p.key && !(p.endpoint || newDefault)) throw Error('保存密钥前请填写接口地址');
    return p;
  };
  cfg.default = merge(prev.default, next.default);
  for (const id of MODEL_STAGES) {
    cfg.stages[id] = merge(prev.stages[id], next.stages[id], prev.default.endpoint, cfg.default.endpoint);
  }
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
}

export function resolveModelsForEngine(cfg = readBrowserModelConfig()) {
  const out = {};
  const defEp = normalizeChatEndpoint(cfg.default.endpoint);
  if (defEp && cfg.default.model) {
    out.default = {
      endpoint: defEp,
      model: cfg.default.model,
      key: cfg.default.key || '',
    };
  }
  for (const id of MODEL_STAGES) {
    const st = cfg.stages[id] || emptyProfile();
    const rawEp = st.endpoint || cfg.default.endpoint;
    const model = st.model || cfg.default.model;
    const key = st.key || profileKey(cfg.default, rawEp);
    const ep = normalizeChatEndpoint(rawEp);
    if (ep && model && (st.endpoint || st.model || st.key)) {
      out[id] = { endpoint: ep, model, key };
    }
  }
  return out;
}

let savesPromise, enginePromise;
const getSaves = () => savesPromise ??= openBrowserSaves();

export function getBrowserEngine() {
  return enginePromise ??= Promise.all([import('./browser-engine.mjs?v=b1e91f93'), getSaves()]).then(
    ([{ createBrowserEngine }, browserSaves]) => createBrowserEngine({ getModels: resolveModelsForEngine, browserSaves })
  );
}

export { loadHistory } from './history.mjs?v=b1e91f93';

async function showSaveBook(options) {
  const { showSaveBook: openBook } = await import('./save-book.mjs?v=b1e91f93');
  return openBook(options);
}

export function connect() {
  async function request(path, data, { signal, onDelta } = {}) {
    const engine = await getBrowserEngine();
    const method = data === undefined ? 'GET' : 'POST';
    return engine.dispatch(method, path, data, { signal, onDelta });
  }

  return {
    showSaveBook,
    get: (path) => request(path),
    post: (path, body, options) => request(path, body, options),
    order: (save, type, fields = {}) => ({
      ...fields,
      type,
      base: save.revision,
      key: crypto.randomUUID(),
    }),
    stream: (saveId, draft, stage, onDelta, signal, preset) =>
      request(
        `/saves/${saveId}/drafts/${draft.id}/stage`,
        { version: draft.version, stage, stream: true, preset },
        { signal, onDelta }
      ),
  };
}

async function loadGallery() {
  try {
    const response = await fetch('https://hmi-chronicle-art.fnv-workshop.workers.dev/mod-art/bootstrap', { signal: AbortSignal.timeout(6000), credentials: 'omit' });
    if (!response.ok) throw Error('HTTP ' + response.status);
    const data = await response.json();
    if (!data.available || !data.lookupByName || !data.lookupById || !data.counts?.characters) throw Error('图库索引不完整');
    return data;
  } catch (error) {
    console.warn('在线图库连接失败', error);
    return { available: false, error: '在线图库暂不可用，已使用基础头像。请刷新重试。' };
  }
}

export async function bootstrapDataSources() {
  const api = connect();
  const galleryReady = loadGallery();
  const { saves } = await getSaves();
  return {
    mode: 'live',
    api,
    galleryReady,
    saves: listBrowserSaves(saves),
    async loadGameData() {
      const [health, catalog, art] = await Promise.all([
        api.get('/health'), api.get('/catalog'), api.get('/art'),
      ]);
      return { health, catalog, art };
    },
  };
}

export function readWorldbook() {
  return connect().get('/worldbook');
}

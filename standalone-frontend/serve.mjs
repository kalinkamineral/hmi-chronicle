import { travelAtlas } from './travel-atlas.mjs';
import { renderIndexHtml } from './index-html.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createModArtService } from './mod-art.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(__dirname, 'public');
const STANDALONE_DIR = path.join(PROJECT_DIR, 'standalone');
const ENV_PATH = path.join(STANDALONE_DIR, '.env');
const EXAMPLES_DIR = path.join(STANDALONE_DIR, 'handoff', 'examples');
const CONTENT_DIR = path.join(STANDALONE_DIR, 'content');
const MAP_ONLY_DIR = path.join(PROJECT_DIR, 'output', 'map-only');

const hehuang = process.argv[2] === '--hehuang' ? await (await import('./hehuang.mjs')).preview() : null;
const PORT = hehuang ? Number(process.env.HMI_FRONT_PORT || 19933) : Number(process.env.HMI_FRONT_PORT || process.argv[2] || 18671);
const BACKEND_HOST = '127.0.0.1';
const BACKEND_PORT = hehuang ? hehuang.port : Number(process.env.HMI_BACKEND_PORT || 18670);

const STAGES = ['lore', 'plan', 'write', 'extract', 'world', 'mail'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
};

let cachedArtPayload = null;
let cachedExamples = null;
let cachedExamplesStamp = '';
let cachedLordLore = null;
const modArt = createModArtService({ contentDir: CONTENT_DIR });
let cachedModArtBootstrap = null;

async function handleModArt(req, res, url, expectedHost) {
  if (!isLocalOriginValid(req, expectedHost)) {
    sendJson(res, 403, { status: 403, error: '仅允许本机同源页面读取 CK3 模组美术资源' });
    return;
  }
  const pathname = url.pathname;
  if (req.method === 'GET' && pathname === '/mod-art/bootstrap') {
    try {
      if (!cachedModArtBootstrap) {
        cachedModArtBootstrap = JSON.stringify(modArt.getBootstrapPayload());
      }
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'private, max-age=120',
        'x-content-type-options': 'nosniff',
      });
      res.end(cachedModArtBootstrap);
    } catch (err) {
      sendJson(res, 500, { status: 500, error: err.message || '读取 CK3 模组索引失败' });
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/mod-art/character') {
    const id = url.searchParams.get('id') || '';
    const name = url.searchParams.get('name') || '';
    const detail = modArt.getCharacterDetail({ id, name });
    if (!detail) {
      sendJson(res, 404, { status: 404, error: '未在本地 CK3 模组中找到该角色立绘' });
      return;
    }
    sendJson(res, 200, detail);
    return;
  }

  if (req.method === 'GET' && pathname === '/mod-art/gallery') {
    const category = url.searchParams.get('category') || 'loading_screens';
    const q = url.searchParams.get('q') || '';
    const offset = Number(url.searchParams.get('offset') || 0);
    const limit = Number(url.searchParams.get('limit') || 36);
    sendJson(res, 200, modArt.queryGallery({ category, q, offset, limit }));
    return;
  }

  if (req.method === 'GET' && pathname === '/mod-art/img') {
    const mod = url.searchParams.get('mod') || '';
    const relPath = url.searchParams.get('path') || '';
    const mode = url.searchParams.get('mode') || 'cg';
    const w = Number(url.searchParams.get('w') || 0);
    try {
      const cachedWebp = await modArt.resolveImageFile({ mod, relPath, mode, w });
      res.writeHead(200, {
        'content-type': 'image/webp',
        'cache-control': 'private, max-age=86400',
        'x-content-type-options': 'nosniff',
      });
      fs.createReadStream(cachedWebp).pipe(res);
    } catch (err) {
      sendJson(res, err.status || 500, { status: err.status || 500, error: err.message || '解码模组图像失败' });
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/mod-art/rescan') {
    if (req.headers['x-hmi'] !== '1') {
      sendJson(res, 403, { status: 403, error: '刷新模组索引须携带 X-HMI: 1 请求头' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      modArt.scan(typeof body.steamApps === 'string' && body.steamApps.trim() ? body.steamApps.trim() : undefined);
      cachedModArtBootstrap = JSON.stringify(modArt.getBootstrapPayload());
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(cachedModArtBootstrap);
    } catch (err) {
      sendJson(res, err.status || 500, { status: err.status || 500, error: err.message || '重扫模组目录失败' });
    }
    return;
  }

  sendJson(res, 404, { status: 404, error: '未知模组美术接口' });
}

function loadArtPayload() {
  if (cachedArtPayload) return cachedArtPayload;
  const assetsPath = path.join(CONTENT_DIR, 'assets.json');
  const artPath = path.join(CONTENT_DIR, 'art.json');
  const assets = JSON.parse(fs.readFileSync(assetsPath, 'utf8'));
  const images = JSON.parse(fs.readFileSync(artPath, 'utf8'));
  cachedArtPayload = JSON.stringify({
    terrain: assets.terrain,
    portraits: assets.portraits,
    images,
  });
  return cachedArtPayload;
}

function loadSampleBundle() {
  const files = ['catalog.json', 'options.json', 'lord.json', 'admiral.json', 'adventurer.json', 'battle.json'];
  const stamp = files
    .map((name) => {
      const st = fs.statSync(path.join(EXAMPLES_DIR, name));
      return `${name}:${st.mtimeMs}:${st.size}`;
    })
    .join('|');
  if (cachedExamples && cachedExamplesStamp === stamp) return cachedExamples;
  const readEx = (name) => JSON.parse(fs.readFileSync(path.join(EXAMPLES_DIR, name), 'utf8'));
  cachedExamples = JSON.stringify({
    catalog: readEx('catalog.json'),
    options: readEx('options.json'),
    saves: {
      lord: readEx('lord.json'),
      admiral: readEx('admiral.json'),
      adventurer: readEx('adventurer.json'),
      battle: readEx('battle.json'),
    },
  });
  cachedExamplesStamp = stamp;
  return cachedExamples;
}

function loadLordLore() {
  if (cachedLordLore) return cachedLordLore;
  const assetsPath = path.join(CONTENT_DIR, 'assets.json');
  const assets = JSON.parse(fs.readFileSync(assetsPath, 'utf8'));
  cachedLordLore = JSON.stringify({
    bookmarks: assets.bookmarks || {},
  });
  return cachedLordLore;
}

function normalizeChatEndpoint(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return trimmed;
  }
  const cleanPath = u.pathname.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(cleanPath)) {
    u.pathname = cleanPath;
    return u.toString();
  }
  if (/\/models$/i.test(cleanPath)) {
    u.pathname = cleanPath.replace(/\/models$/i, '/chat/completions');
    return u.toString();
  }
  if (!cleanPath || cleanPath === '') {
    u.pathname = '/v1/chat/completions';
    return u.toString();
  }
  const basePatterns = [/\/v\d+(?:beta\d*)?$/i, /\/api\/v\d+$/i, /\/openai$/i];
  if (basePatterns.some((re) => re.test(cleanPath))) {
    u.pathname = `${cleanPath}/chat/completions`;
    return u.toString();
  }
  if (!/\/completions$/i.test(cleanPath)) {
    u.pathname = `${cleanPath}/chat/completions`;
    return u.toString();
  }
  u.pathname = cleanPath;
  return u.toString();
}

function deriveModelsUrls(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return [];
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return [];
  }
  const cleanPath = u.pathname.replace(/\/+$/, '');
  const candidates = [];
  const pushPath = (p) => {
    const copy = new URL(u.toString());
    copy.pathname = p;
    copy.search = '';
    const s = copy.toString();
    if (!candidates.includes(s)) candidates.push(s);
  };
  if (/\/models$/i.test(cleanPath)) {
    pushPath(cleanPath);
  } else if (/\/chat\/completions$/i.test(cleanPath)) {
    pushPath(cleanPath.replace(/\/chat\/completions$/i, '/models'));
  } else if (/\/completions$/i.test(cleanPath)) {
    pushPath(cleanPath.replace(/\/completions$/i, '/models'));
  } else if (!cleanPath) {
    pushPath('/v1/models');
    pushPath('/models');
  } else {
    pushPath(`${cleanPath}/models`);
    if (!/\/v\d+(?:beta\d*)?$/i.test(cleanPath)) {
      pushPath(`${cleanPath}/v1/models`);
    }
  }
  return candidates;
}

function validateModelUrl(raw) {
  let parsedUrl;
  try {
    parsedUrl = new URL(raw);
  } catch {
    return { ok: false, error: '接口地址格式无效，须为完整 URL（例如 https://api.deepseek.com/v1 或 http://127.0.0.1:8787/v1）' };
  }
  if (parsedUrl.username || parsedUrl.password) {
    return { ok: false, error: '请勿将账号密码写入 URL，改用 API Key 栏填写' };
  }
  const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(parsedUrl.hostname);
  if (parsedUrl.protocol !== 'https:' && !(parsedUrl.protocol === 'http:' && isLocal)) {
    return { ok: false, error: '非本机接口必须使用 HTTPS 协议（与独立后端安全策略一致）' };
  }
  return { ok: true, url: parsedUrl };
}

function resolveStageCredentials(body, envObj) {
  const stage = STAGES.includes(body.stage) ? body.stage : 'default';
  const prefix = stage === 'default' ? 'HMI_' : `HMI_${stage.toUpperCase()}_`;
  const rawEndpoint = String(body.endpoint ?? '').trim() || envObj[`${prefix}ENDPOINT`] || envObj.HMI_ENDPOINT || '';
  const endpoint = normalizeChatEndpoint(rawEndpoint);
  const model = String(body.model ?? '').trim() || envObj[`${prefix}MODEL`] || envObj.HMI_MODEL || '';
  let key = String(body.key ?? '').trim();
  if (!key) {
    if (envObj[`${prefix}KEY`]) {
      key = envObj[`${prefix}KEY`];
    } else if (
      endpoint &&
      (endpoint === normalizeChatEndpoint(envObj.HMI_ENDPOINT) || rawEndpoint === envObj.HMI_ENDPOINT) &&
      envObj.HMI_KEY
    ) {
      key = envObj.HMI_KEY;
    }
  }
  return { stage, prefix, rawEndpoint, endpoint, model, key };
}

function isLocalOriginValid(req, expectedHost) {
  const host = req.headers.host;
  if (host !== expectedHost) return false;
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = req.headers.origin;
  if (origin && origin !== `http://${expectedHost}`) return false;
  return true;
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(obj));
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1024 * 1024) {
      throw Object.assign(new Error('请求体过大'), { status: 413 });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('bad');
    }
    return data;
  } catch {
    throw Object.assign(new Error('JSON 格式错误'), { status: 400 });
  }
}

function maskKey(k) {
  const s = String(k || '').trim();
  if (!s) return '';
  if (s.length <= 8) return `${s.slice(0, 2)}••••`;
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const text = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function formatEnvValue(val) {
  const s = String(val ?? '').replace(/[\r\n]+/g, '').trim();
  if (!s) return '';
  if (/[\s#"']/.test(s)) {
    return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return s;
}

function serializeEnvConfig(envObj) {
  const lines = [
    '# 十字军之王 · 幻萌入侵 867 独立后端配置文件（由本地主菜单自动生成，请勿公开分享）',
    `HMI_PORT=${formatEnvValue(envObj.HMI_PORT || BACKEND_PORT)}`,
  ];
  if (envObj.HMI_SAVES) lines.push(`HMI_SAVES=${formatEnvValue(envObj.HMI_SAVES)}`);
  lines.push('');
  lines.push('# 默认模型配置（支持任意 OpenAI Chat Completions 兼容接口）');
  if (envObj.HMI_ENDPOINT) lines.push(`HMI_ENDPOINT=${formatEnvValue(envObj.HMI_ENDPOINT)}`);
  if (envObj.HMI_MODEL) lines.push(`HMI_MODEL=${formatEnvValue(envObj.HMI_MODEL)}`);
  if (envObj.HMI_KEY) lines.push(`HMI_KEY=${formatEnvValue(envObj.HMI_KEY)}`);

  const stageLines = [];
  for (const st of STAGES) {
    const p = `HMI_${st.toUpperCase()}_`;
    const ep = envObj[`${p}ENDPOINT`];
    const md = envObj[`${p}MODEL`];
    const ky = envObj[`${p}KEY`];
    if (ep || md || ky) {
      stageLines.push('');
      stageLines.push(`# 分阶段覆写：${st}`);
      if (ep) stageLines.push(`${p}ENDPOINT=${formatEnvValue(ep)}`);
      if (md) stageLines.push(`${p}MODEL=${formatEnvValue(md)}`);
      if (ky) stageLines.push(`${p}KEY=${formatEnvValue(ky)}`);
    }
  }
  if (stageLines.length) lines.push(...stageLines);
  lines.push('');
  return lines.join('\n');
}

function buildPublicConfigView(envObj) {
  const stages = {};
  for (const st of STAGES) {
    const p = `HMI_${st.toUpperCase()}_`;
    stages[st] = {
      endpoint: envObj[`${p}ENDPOINT`] || '',
      model: envObj[`${p}MODEL`] || '',
      hasKey: Boolean(envObj[`${p}KEY`]),
      keyPreview: maskKey(envObj[`${p}KEY`]),
    };
  }
  return {
    envExists: fs.existsSync(ENV_PATH),
    port: Number(envObj.HMI_PORT || BACKEND_PORT),
    savesDir: envObj.HMI_SAVES || '',
    default: {
      endpoint: envObj.HMI_ENDPOINT || '',
      model: envObj.HMI_MODEL || '',
      hasKey: Boolean(envObj.HMI_KEY),
      keyPreview: maskKey(envObj.HMI_KEY),
    },
    stages,
  };
}

async function probeBackendHealth(timeoutMs = 1500) {
  try {
    const res = await fetch(`http://${BACKEND_HOST}:${BACKEND_PORT}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { online: false, status: res.status };
    const data = await res.json();
    return { online: true, ...data };
  } catch {
    return { online: false };
  }
}

function findBackendPids() {
  try {
    if (process.platform === 'win32') {
      const psCmd = [
        `$conns = Get-NetTCPConnection -LocalPort ${BACKEND_PORT} -State Listen -ErrorAction SilentlyContinue;`,
        'foreach ($c in $conns) {', 
        '$pidVal = $c.OwningProcess;',
        '$proc = Get-CimInstance Win32_Process -Filter "ProcessId = $pidVal" -ErrorAction SilentlyContinue;',
        '  if ($proc -and $proc.CommandLine -match "server\\.cjs") { Write-Output $pidVal }',
        '}',
      ].join(' ');
      const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', psCmd], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000,
      });
      return out
        .split(/\r?\n/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
    }
  } catch {
    // 忽略查询失败
  }
  return [];
}

async function restartStandaloneBackend() {
  const pids = findBackendPids();
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // 忽略已退出进程
    }
  }
  if (pids.length) {
    await new Promise((r) => setTimeout(r, 450));
  }

  const child = spawn(process.execPath, ['--env-file-if-exists=.env', 'server.cjs'], {
    cwd: STANDALONE_DIR,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  for (let i = 0; i < 16; i += 1) {
    await new Promise((r) => setTimeout(r, 250));
    const health = await probeBackendHealth(1200);
    if (health.online) {
      return { restarted: true, pid: child.pid, health };
    }
  }
  return { restarted: false, pid: child.pid, health: await probeBackendHealth(1200) };
}

async function handleLocalApi(req, res, pathname, expectedHost) {
  if (!isLocalOriginValid(req, expectedHost)) {
    sendJson(res, 403, { status: 403, error: '仅允许本机同源页面访问配置接口' });
    return;
  }
  if (req.method !== 'GET' && req.headers['x-hmi'] !== '1') {
    sendJson(res, 403, { status: 403, error: '写入配置须携带 X-HMI: 1 请求头' });
    return;
  }

  if (req.method === 'GET' && pathname === '/local-api/config') {
    const envObj = parseEnvFile(ENV_PATH);
    const health = await probeBackendHealth(1200);
    sendJson(res, 200, {
      config: buildPublicConfigView(envObj),
      backend: health,
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/local-api/lord-lore') {
    try {
      const payload = loadLordLore();
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      });
      res.end(payload);
    } catch {
      sendJson(res, 500, { status: 500, error: '读取领主简介文案失败' });
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/local-api/config') {
    try {
      const body = await readJsonBody(req);
      const prev = parseEnvFile(ENV_PATH);
      const next = { ...prev };
      next.HMI_PORT = String(BACKEND_PORT);
      if (typeof body.savesDir === 'string') {
        const trimmed = body.savesDir.trim();
        if (trimmed) next.HMI_SAVES = trimmed;
        else delete next.HMI_SAVES;
      }

      const applyProfile = (prefix, incoming) => {
        if (!incoming || typeof incoming !== 'object') return;
        const ep = normalizeChatEndpoint(incoming.endpoint);
        const md = String(incoming.model ?? '').trim();
        if (ep) next[`${prefix}ENDPOINT`] = ep;
        else delete next[`${prefix}ENDPOINT`];
        if (md) next[`${prefix}MODEL`] = md;
        else delete next[`${prefix}MODEL`];

        if (incoming.clearKey) {
          delete next[`${prefix}KEY`];
        } else if (typeof incoming.key === 'string' && incoming.key.trim()) {
          next[`${prefix}KEY`] = incoming.key.trim();
        }
      };

      applyProfile('HMI_', body.default);
      if (body.stages && typeof body.stages === 'object') {
        for (const st of STAGES) {
          applyProfile(`HMI_${st.toUpperCase()}_`, body.stages[st]);
        }
      }

      fs.writeFileSync(ENV_PATH, serializeEnvConfig(next), 'utf8');
      let restartResult = null;
      if (body.restartBackend !== false) {
        restartResult = await restartStandaloneBackend();
      }
      const backend = restartResult?.health || (await probeBackendHealth(1500));
      sendJson(res, 200, {
        ok: true,
        config: buildPublicConfigView(next),
        backend,
        restarted: Boolean(restartResult?.restarted),
      });
    } catch (err) {
      sendJson(res, err.status || 500, { status: err.status || 500, error: err.message || '保存配置失败' });
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/local-api/backend/restart') {
    try {
      const result = await restartStandaloneBackend();
      sendJson(res, 200, { ok: result.restarted, backend: result.health });
    } catch (err) {
      sendJson(res, 500, { status: 500, error: err.message || '重启独立后端失败' });
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/local-api/list-models') {
    try {
      const body = await readJsonBody(req);
      const envObj = parseEnvFile(ENV_PATH);
      const { rawEndpoint, endpoint, key } = resolveStageCredentials(body, envObj);
      if (!rawEndpoint) {
        sendJson(res, 400, { ok: false, error: '请先填写接口地址（例如 http://127.0.0.1:8787/v1 或 https://api.deepseek.com/v1）' });
        return;
      }
      const check = validateModelUrl(endpoint);
      if (!check.ok) {
        sendJson(res, 400, { ok: false, error: check.error });
        return;
      }
      const candidates = deriveModelsUrls(rawEndpoint);
      const headers = { accept: 'application/json' };
      if (key) headers.authorization = `Bearer ${key}`;

      const t0 = Date.now();
      let lastError = '未获取到模型列表';
      let lastStatus = 0;
      for (const modelsUrl of candidates) {
        const mCheck = validateModelUrl(modelsUrl);
        if (!mCheck.ok) continue;
        try {
          const upstream = await fetch(mCheck.url, {
            method: 'GET',
            redirect: 'error',
            headers,
            signal: AbortSignal.timeout(15000),
          });
          lastStatus = upstream.status;
          const rawText = await upstream.text();
          if (!upstream.ok) {
            lastError = `HTTP ${upstream.status}：${rawText.slice(0, 160)}`;
            continue;
          }
          let parsed;
          try {
            parsed = JSON.parse(rawText);
          } catch {
            lastError = '接口返回的不是有效 JSON 模型列表';
            continue;
          }
          const arr = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.data)
              ? parsed.data
              : Array.isArray(parsed?.models)
                ? parsed.models
                : [];
          const ids = [
            ...new Set(
              arr
                .map((item) => {
                  if (typeof item === 'string') return item.trim();
                  if (item && typeof item === 'object') {
                    return String(item.id || item.name || item.model || '').trim();
                  }
                  return '';
                })
                .filter(Boolean)
            ),
          ].sort((a, b) => a.localeCompare(b));
          if (!ids.length) {
            lastError = '接口连通成功，但返回的模型列表为空';
            continue;
          }
          sendJson(res, 200, {
            ok: true,
            models: ids,
            modelsUrl,
            normalizedEndpoint: endpoint,
            ms: Date.now() - t0,
          });
          return;
        } catch (err) {
          lastError = err.message || err.name || '网络异常';
        }
      }
      sendJson(res, 200, {
        ok: false,
        httpStatus: lastStatus,
        ms: Date.now() - t0,
        error: `拉取模型失败：${lastError}`,
      });
    } catch (err) {
      sendJson(res, 200, {
        ok: false,
        error: `拉取模型异常：${err.message || err.name || '网络异常'}`,
      });
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/local-api/test-model') {
    try {
      const body = await readJsonBody(req);
      const envObj = parseEnvFile(ENV_PATH);
      const { endpoint, model, key } = resolveStageCredentials(body, envObj);

      if (!endpoint || !model) {
        sendJson(res, 400, { ok: false, error: '请先填写完整的接口地址（Endpoint）与模型名（Model）' });
        return;
      }

      const check = validateModelUrl(endpoint);
      if (!check.ok) {
        sendJson(res, 400, { ok: false, error: check.error });
        return;
      }
      const parsedUrl = check.url;

      const headers = { 'content-type': 'application/json' };
      if (key) headers.authorization = `Bearer ${key}`;

      const t0 = Date.now();
      const upstream = await fetch(parsedUrl, {
        method: 'POST',
        redirect: 'error',
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: '请只回复两个字：就绪' }],
          max_tokens: 16,
          stream: false,
        }),
        signal: AbortSignal.timeout(25000),
      });
      const ms = Date.now() - t0;
      const rawText = await upstream.text();
      if (!upstream.ok) {
        sendJson(res, 200, {
          ok: false,
          httpStatus: upstream.status,
          ms,
          error: `上游返回 HTTP ${upstream.status}：${rawText.slice(0, 180)}`,
        });
        return;
      }
      let reply = '';
      try {
        const parsed = JSON.parse(rawText);
        reply = String(parsed?.choices?.[0]?.message?.content || '').trim();
      } catch {
        reply = rawText.slice(0, 120);
      }
      if (!reply) {
        sendJson(res, 200, {
          ok: false,
          httpStatus: upstream.status,
          ms,
          error: '接口已连通，但未返回 OpenAI Chat Completions 格式的 choices[0].message.content',
        });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        httpStatus: upstream.status,
        ms,
        normalizedEndpoint: endpoint,
        reply: reply.slice(0, 80),
      });
    } catch (err) {
      sendJson(res, 200, {
        ok: false,
        error: `连接失败：${err.message || err.name || '网络异常'}`,
      });
    }
    return;
  }

  sendJson(res, 404, { status: 404, error: '未知本地配置接口' });
}

function proxyToBackend(req, res, expectedHost) {
  if (!isLocalOriginValid(req, expectedHost)) {
    sendJson(res, 403, { status: 403, error: '仅允许本开发页同源代理访问本地后端' });
    return;
  }
  const targetHost = `${BACKEND_HOST}:${BACKEND_PORT}`;
  const headers = { ...req.headers, host: targetHost };
  if (headers.origin) headers.origin = `http://${targetHost}`;
  delete headers['sec-fetch-site'];

  const upstream = http.request(
    {
      hostname: BACKEND_HOST,
      port: BACKEND_PORT,
      path: req.url,
      method: req.method,
      headers,
    },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res);
    }
  );

  upstream.on('error', () => {
    if (!res.headersSent) {
      sendJson(res, 503, {
        status: 503,
        error: `无法连接本地独立后端（http://${targetHost}），可在主菜单启动后端或进入样例预览。`,
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableEnded) upstream.destroy();
  });

  req.pipe(upstream);
}

function serveFromRoot(req, res, baseDir, relPath, { mediaCache = 'no-store' } = {}) {
  let decoded = '/';
  try {
    decoded = decodeURIComponent(relPath || '/');
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  const safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(baseDir, safePath);
  if (!filePath.startsWith(baseDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const isMedia = ['.webp', '.png', '.jpg', '.jpeg', '.svg', '.woff2', '.mp3'].includes(ext);
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': isMedia ? mediaCache : 'no-store',
    'x-content-type-options': 'nosniff',
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const expectedHost = `127.0.0.1:${server.address().port}`;
  const url = new URL(req.url, `http://${expectedHost}`);
  const pathname = url.pathname;

  if (pathname.startsWith('/api/')) {
    proxyToBackend(req, res, expectedHost);
    return;
  }

  if (hehuang && pathname === '/hehuang') {
    res.writeHead(200, {'content-type':MIME['.html'], 'cache-control':'no-store'});
    res.end(hehuang.html);
    return;
  }
  if (pathname.startsWith('/local-api/')) {
    if (hehuang && pathname !== '/local-api/lord-lore') {
      sendJson(res,403,{error:'隔离战役不连接正式配置'});
      return;
    }
    handleLocalApi(req, res, pathname, expectedHost);
    return;
  }

  if (pathname.startsWith('/mod-art/')) {
    handleModArt(req, res, url, expectedHost);
    return;
  }

  if (req.method === 'GET' && pathname === '/preview-api/worldbook') {
    if (!isLocalOriginValid(req, expectedHost)) return sendJson(res, 403, {error:'仅供本机预览'});
    try {
      const { lore } = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'world.json'), 'utf8'));
      return sendJson(res, 200, lore.map(({uid,comment,keys,constant,content}) => ({uid,comment,keys,constant,content})));
    } catch (error) {
      return sendJson(res, 500, {error:`无法读取独立版世界书：${error.message}`});
    }
  }

  if (req.method === 'GET' && pathname.startsWith('/preview-api/pools/')) {
    if (!isLocalOriginValid(req, expectedHost)) return sendJson(res, 403, {error:'仅供本机预览'});
    const pool = pathname.slice('/preview-api/pools/'.length);
    const files = {ship:'warshipgirls', griffin:'griffin', arknights:'arknights'};
    if (!Object.hasOwn(files, pool)) return sendJson(res, 404, {error:'招募池不存在'});
    try {
      const rows = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, files[pool]+'.json'), 'utf8'));
      return sendJson(res, 200, rows.map(({id,name,nation,hull}) => ({id,name,nation,hull})));
    } catch (error) {
      return sendJson(res, 500, {error:`无法读取 ${pool} 预览名单：${error.message}`});
    }
  }

  if (req.method === 'GET' && pathname === '/preview-api/art') {
    if (!isLocalOriginValid(req, expectedHost)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    try {
      const payload = loadArtPayload();
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      });
      res.end(payload);
    } catch {
      sendJson(res, 500, { status: 500, error: '读取本地美术数据包失败' });
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/preview-api/examples') {
    if (!isLocalOriginValid(req, expectedHost)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    try {
      const payload = loadSampleBundle();
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(payload);
    } catch {
      sendJson(res, 500, { status: 500, error: '读取交接包接口样例失败' });
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/map-only/showcase.html' && url.searchParams.get('travel') === '1') {
    try {
      const html = travelAtlas();
      res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store' });
      res.end(html);
    } catch (error) {
      console.error('行旅图组装失败', error);
      sendJson(res, 500, { error: '行旅图组装失败，请检查地图数据。' });
    }
    return;
  }

  // 原卡 867 旧大陆地图系统（只读托管 output/map-only/，不修改原文件）
  if (req.method === 'GET' && (pathname === '/map-only' || pathname.startsWith('/map-only/'))) {
    const rel = pathname.slice('/map-only'.length) || '/showcase.html';
    serveFromRoot(req, res, MAP_ONLY_DIR, rel === '/' ? '/showcase.html' : rel, {
      mediaCache: 'private, max-age=600',
    });
    return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    const menuMusic = fs.existsSync(path.join(PUBLIC_DIR, 'assets/menu/the-dynasty.mp3'));
    res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(renderIndexHtml({ menuMusic }));
    return;
  }
  serveFromRoot(req, res, PUBLIC_DIR, pathname, { mediaCache: 'private, max-age=600' });
});

server.listen(PORT, '127.0.0.1', () => {
  if (hehuang) console.log(`河湟战役 · 隔离推演 http://127.0.0.1:${server.address().port}/hehuang`);
  console.log(`幻萌入侵 · 独立游戏前端 http://127.0.0.1:${server.address().port}/`);
  console.log(`原卡地图托管路径 http://127.0.0.1:${server.address().port}/map-only/showcase.html`);
  console.log(`本地后端代理目标 http://${BACKEND_HOST}:${BACKEND_PORT}/api`);
  try {
    const info = modArt.getBootstrapPayload();
    const hitMods = info.mods.filter((m) => m.exists).length;
    console.log(
      `CK3 模组美术桥接 ${info.available ? '已就绪' : '未检测到'}（已挂载 ${hitMods}/${info.mods.length} 个模组 · ${info.counts.characters} 位角色立绘 · ${info.counts.cgs} 张 CG/原画）`
    );
  } catch {
    // 忽略扫描异常
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    modArt.dispose();
    process.exit(0);
  });
}

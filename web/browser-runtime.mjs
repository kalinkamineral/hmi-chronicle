// 浏览器端引擎运行时与 API 路由层（由 build-engine.mjs 拼接生成 browser-engine.mjs）

function makeRandomUUID() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
}

function isDeepStrictEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!isDeepStrictEqual(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!isDeepStrictEqual(a[k], b[k])) return false;
  }
  return true;
}

const STAGES = ['lore', 'plan', 'write', 'extract', 'world', 'mail'];

function upstreamError(message) {
  throw Object.assign(Error(message), { status: 502 });
}

function validChoice(choice) {
  if (!choice) upstreamError('模型接口没有返回候选正文');
  if (choice.finish_reason && choice.finish_reason !== 'stop') {
    upstreamError('模型未正常结束，请检查生成长度或上游限制');
  }
}

async function readBrowserSseStream(response, emit) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    upstreamError('当前浏览器不支持流式响应读取');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let body = '';
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      if (pending.length > 2_000_000) upstreamError('模型数据帧过大');
      const lines = pending.split(/\r?\n/);
      pending = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') return body;
        const data = JSON.parse(payload);
        if (data.usage && data.choices?.length === 0) continue;
        const choice = data.choices?.[0];
        validChoice(choice);
        const chunk = choice.delta?.content;
        if (typeof chunk === 'string' && chunk) {
          body += chunk;
          if (body.length > 40000) upstreamError('生成超出 40000 字');
          emit(chunk);
        }
      }
    }
  } finally {
    reader.releaseLock?.();
  }
  pending += decoder.decode();
  if (pending.trim() === 'data: [DONE]') return body;
  upstreamError('模型连接中断，未收到完整结束标记，未写入草稿');
}

function browserProvider(getModels, emit) {
  return async (stage, messages, cancel, sampling) => {
    const models = typeof getModels === 'function' ? getModels() : getModels || {};
    const profile = models[stage] ?? models.default;
    if (!profile || !profile.endpoint || !profile.model) {
      throw Object.assign(Error(`尚未配置 ${stage} 模型，请点击「设置」填写接口地址与模型名`), { status: 503 });
    }
    const { endpoint, key, model } = profile;
    let url;
    try {
      url = new URL(endpoint);
    } catch {
      upstreamError('模型接口地址格式无效');
    }
    if (url.username || url.password) upstreamError('请使用单独的 API Key 栏填写鉴权');
    const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost)) {
      upstreamError('网页版远程模型须使用 HTTPS 接口（仅本机 localhost 允许 HTTP）');
    }
    const headers = { 'content-type': 'application/json' };
    if (key) headers.authorization = 'Bearer ' + key;
    const stream = !!emit && stage === 'write';
    const signals = [AbortSignal.timeout(180000)];
    if (cancel) signals.unshift(cancel);
    const signal = typeof AbortSignal.any === 'function' ? AbortSignal.any(signals) : signals[0];
    try {
      const res = await fetch(url.toString(), {
        redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', method: 'POST',
        headers,
        body: JSON.stringify({ ...sampling, model, messages, stream }),
        signal,
      });
      if (!res.ok) {
        await res.body?.cancel?.();
        upstreamError(`模型 ${stage} 请求失败：HTTP ${res.status}`);
      }
      if (stream && res.headers.get('content-type')?.includes('text/event-stream')) {
        return await readBrowserSseStream(res, emit);
      }
      const choice = (await res.json()).choices?.[0];
      validChoice(choice);
      const content = choice.message?.content;
      if (typeof content !== 'string' || !content.trim()) upstreamError('模型未返回有效文本');
      return content;
    } catch (error) {
      if (error.status) throw error;
      if (signal.aborted) upstreamError('请求已取消或超过 180 秒');
      if (error.name === 'TypeError') {
        upstreamError(
          `模型 ${stage} 浏览器直连被拦截（常见原因：上游接口未开放 CORS 跨域头，或网络不可达）。请改用支持浏览器直连的接口。`
        );
      }
      upstreamError(`模型 ${stage} 通信失败：${error.message || error.name}`);
    }
  };
}

function normalizeModuleId(fromDir, req, FACTORIES, DATA_JSON) {
  if (req === 'node:crypto' || req === 'node:util') return req;
  if (!req.startsWith('./') && !req.startsWith('../')) return req;
  const base = fromDir ? fromDir.split('/').filter(Boolean) : [];
  for (const seg of req.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') base.pop();
    else base.push(seg);
  }
  const joined = './' + base.join('/');
  if (Object.hasOwn(FACTORIES, joined) || Object.hasOwn(DATA_JSON, joined) || joined === './storage.cjs') return joined;
  if (Object.hasOwn(FACTORIES, joined + '.js')) return joined + '.js';
  if (Object.hasOwn(FACTORIES, joined + '.cjs')) return joined + '.cjs';
  if (Object.hasOwn(FACTORIES, joined + '.mjs')) return joined + '.mjs';
  if (Object.hasOwn(DATA_JSON, joined + '.json')) return joined + '.json';
  return joined;
}

export async function createBrowserEngine({ getModels, storageMode, browserSaves } = {}) {
  const cache = new Map();
  cache.set('node:crypto', { exports: { randomUUID: makeRandomUUID } });
  cache.set('node:util', { exports: { isDeepStrictEqual } });

  function makeRequire(fromDir) {
    return function localRequire(req) {
      const id = normalizeModuleId(fromDir, req, FACTORIES, DATA_JSON);
      if (cache.has(id)) return cache.get(id).exports;
      if (Object.hasOwn(DATA_JSON, id)) {
        cache.set(id, { exports: DATA_JSON[id] });
        return DATA_JSON[id];
      }
      if (id === './storage.cjs') {
        const { specs, need } = localRequire('./rules.cjs');
        const { portNames } = localRequire('./ports.cjs');
        const mod = createBrowserStorageModule({ specs, need, portNames, randomUUID: makeRandomUUID });
        cache.set(id, { exports: mod });
        return mod;
      }
      const factory = FACTORIES[id];
      if (!factory) throw Error(`浏览器引擎缺少模块：${id}（自 ${fromDir || '.'} 引用 ${req}）`);
      const mod = { exports: {} };
      cache.set(id, mod);
      const nextDir = id.includes('/') ? id.slice(2, id.lastIndexOf('/')) : '';
      factory(makeRequire(nextDir), mod, mod.exports);
      return mod.exports;
    };
  }

  const req = makeRequire('');
  const { Game, catalog } = req('./game.cjs');
  const { options, candidates, travelQuote } = req('./actions.cjs');
  const { Narrator } = req('./narrative.cjs');
  const { MailService } = req('./mail.cjs');
  const worldData = req('./content/world.json');
  const assetsData = req('./content/assets.json');

  if (catalog?.lords && assetsData?.bookmarks) {
    for (const lord of Object.values(catalog.lords)) {
      if (!lord || !lord.key) continue;
      const bioKey = `bookmark_hm${lord.key === 'Musashi' ? '' : '_'}${lord.key}_desc`;
      const projKey = `game_concept_story_content_${lord.key}_desc`;
      if (!lord.bio && assetsData.bookmarks[bioKey]) lord.bio = assetsData.bookmarks[bioKey];
      if (!lord.projectDesc && assetsData.bookmarks[projKey]) lord.projectDesc = assetsData.bookmarks[projKey];
    }
  }

  const game = new Game(storageMode === 'memory' ? 'memory' : { browserSaves });
  await game.ready();
  const narrator = new Narrator(game);
  const mail = new MailService(game);

  const readyModels = () => {
    const m = typeof getModels === 'function' ? getModels() : {};
    return STAGES.filter((s) => (m[s]?.endpoint && m[s]?.model) || (m.default?.endpoint && m.default?.model));
  };

  const artPayload = {
    terrain: assetsData.terrain,
    portraits: assetsData.portraits,
    images: req('./content/art.json'),
  };

  const worldbookEntries = (worldData.lore || []).map(({ uid, comment, keys, constant, content }) => ({
    uid,
    comment,
    keys,
    constant,
    content,
  }));

  async function dispatch(method, rawPath, body, { signal, onDelta } = {}) {
    await game.flush();
    const url = new URL(rawPath, 'https://hmi.local');
    const p = url.pathname;
    const read = method === 'GET';
    const post = method === 'POST';

    if (read && p === '/health') {
      return {
        name: catalog.name,
        storage: storageMode === 'memory' ? 'memory' : 'indexeddb',
        runtime: 'browser',
        promptPresets: true,
        models: readyModels(),
      };
    }
    if (read && p === '/catalog') return structuredClone(catalog);
    if (read && p === '/art') return structuredClone(artPayload);
    if (read && p === '/worldbook') return structuredClone(worldbookEntries);
    if (read && p === '/saves') return game.list();
    if (post && p === '/saves') {
      const created = game.create(body);
      await game.flush();
      return created;
    }
    if (post && p === '/saves/import') {
      const imported = game.importSave(body, options);
      await game.flush();
      return imported;
    }

    const match = /^\/saves\/([a-f0-9-]+)(.*)$/.exec(p);
    if (match) {
      const [, id, sub] = match;
      if (read && sub === '') return game.read(id);
      if (read && sub === '/export') return game.exportSave(id);
      if (post && sub === '/delete') {
        const deleted = game.deleteSave(id);
        await game.flush();
        return deleted;
      }
      if (read && sub === '/journey') return travelQuote(game.read(id), url.searchParams.get('to'));
      if (read && sub === '/options') return options(game.read(id));
      if (read && sub.startsWith('/pools/')) return candidates(game.read(id), sub.slice(7));
      if (read && sub === '/history') {
        return game.history(
          id,
          Number(url.searchParams.get('after') ?? -1),
          Number(url.searchParams.get('limit') ?? 100)
        );
      }
      if (post && sub === '/fork') {
        const forked = game.fork(id, body?.revision);
        await game.flush();
        return forked;
      }
      if (post && sub === '/actions') {
        const out = await game.action(id, body);
        await game.flush();
        return out;
      }
      if (read && sub === '/mail') {
        const out = mail.list(id);
        await game.flush();
        return out;
      }
      if (post && sub === '/mail/send') {
        const out = await mail.send(id, body, browserProvider(getModels), signal);
        await game.flush();
        return out;
      }
      if (post && sub === '/mail/pull') {
        const out = await mail.pull(id, body, browserProvider(getModels), signal);
        await game.flush();
        return out;
      }
      if (post && sub === '/mail/read') {
        const out = mail.markRead(id, body);
        await game.flush();
        return out;
      }
      if (post && sub === '/drafts') {
        const out = narrator.begin(id, body);
        await game.flush();
        return out;
      }
      if (read && sub === '/drafts') return narrator.list(id);

      const draft = /^\/drafts\/([a-f0-9-]+)(.*)$/.exec(sub);
      if (draft) {
        const [, did, op] = draft;
        if (read && op === '') return narrator.get(id, did);
        if (read && op === '/context') return narrator.context(id, did);
        if (post && op === '/edit') {
          const out = narrator.edit(id, did, body);
          await game.flush();
          return out;
        }
        if (post && op === '/accept') {
          const out = narrator.accept(id, did, body);
          await game.flush();
          return out;
        }
        if (post && op === '/run') {
          const out = await narrator.run(id, did, body, browserProvider(getModels), signal);
          await game.flush();
          return out;
        }
        if (post && op === '/stage') {
          const emit = body?.stream === true ? (chunk) => onDelta?.(chunk) : undefined;
          const out = await narrator.stage(id, did, body, browserProvider(getModels, emit), signal);
          await game.flush();
          return out;
        }
      }
    }
    throw Object.assign(Error(`没有该接口：${method} ${p}`), { status: 404 });
  }

  return {
    game,
    narrator,
    mail,
    catalog,
    worldbookEntries,
    dispatch,
    flush: () => game.flush(),
  };
}

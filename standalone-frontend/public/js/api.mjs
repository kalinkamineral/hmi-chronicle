// 独立后端 HTTP / SSE 客户端封装 + 交接包样例引导适配器
// 严格遵守 API.md：写操作带 X-HMI: 1；SSE 无 done 丢弃片段不提交；不将样例 UUID 发往真实后端

// 同一存档的日志只追加。读到本次快照的 revision 为止，不混入别处刚下的新指令。
export async function loadHistory(api, save, previous) {
  const history = previous.slice();
  let after = history.at(-1)?.revision ?? -1;
  while (after < save.revision) {
    const limit = Math.min(200, save.revision - after);
    const page = await api.get(`/saves/${save.id}/history?after=${after}&limit=${limit}`);
    if (page.length !== limit || page.some((row, i) => row.revision !== after + i + 1)) {
      throw Error(`编年长卷缺少记录，请重新读取存档（版本 ${after + 1}–${after + limit}）`);
    }
    history.push(...page);
    after += limit;
  }
  return history;
}

export function connect(base = '/api') {
  const failure = ({ error, status }) =>
    Object.assign(new Error(error || '请求失败'), { status: status || 500 });

  async function request(path, data, { signal, onDelta } = {}) {
    const response = await fetch(base + path, {
      signal,
      method: data === undefined ? 'GET' : 'POST',
      headers: data === undefined ? {} : { 'Content-Type': 'application/json', 'X-HMI': '1' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    if (!response.ok) {
      let payload;
      try {
        payload = await response.json();
      } catch {
        payload = { status: response.status, error: `服务响应异常 (${response.status})` };
      }
      throw failure(payload);
    }
    if (!response.headers.get('content-type')?.includes('text/event-stream')) {
      return response.json();
    }
    let buffer = '';
    for await (const part of response.body.pipeThrough(new TextDecoderStream())) {
      buffer += part;
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop();
      for (const frame of frames) {
        const lines = frame.split(/\r?\n/);
        const event = lines[0];
        const payload = lines.slice(1).join('\n');
        const value = JSON.parse(payload.slice('data: '.length));
        if (event === 'event: delta') onDelta?.(value);
        else if (event === 'event: done') return value;
        else if (event === 'event: error') throw failure(value);
      }
    }
    throw new Error('未收到 done，请重新获取草稿，不要提交屏幕上的片段');
  }

  return {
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

async function attachLordLore(catalog) {
  if (!catalog || !catalog.lords) return catalog;
  try {
    const res = await fetch('/local-api/lord-lore');
    if (!res.ok) return catalog;
    const data = await res.json();
    const bookmarks = data?.bookmarks || {};
    for (const lord of Object.values(catalog.lords)) {
      if (!lord || !lord.key) continue;
      const bioKey = `bookmark_hm${lord.key === 'Musashi' ? '' : '_'}${lord.key}_desc`;
      const projKey = `game_concept_story_content_${lord.key}_desc`;
      if (!lord.bio && bookmarks[bioKey]) lord.bio = bookmarks[bioKey];
      if (!lord.projectDesc && bookmarks[projKey]) lord.projectDesc = bookmarks[projKey];
    }
  } catch {
    // 静态缺失时保持兼容降级
  }
  return catalog;
}

export async function fetchModArtBootstrap() {
  try {
    const res = await fetch('/mod-art/bootstrap');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * 启动探测：优先尝试连接本机 /api，若未启动则载入交接包真实接口样例
 */
export async function bootstrapDataSources() {
  const api = connect('/api');
  const modArtPromise = fetchModArtBootstrap();
  try {
    const health = await api.get('/health');
    const [catalog, art, saves, modArt] = await Promise.all([
      api.get('/catalog'),
      api.get('/art'),
      api.get('/saves'),
      modArtPromise,
    ]);
    if (art && modArt) art.modArt = modArt;
    await attachLordLore(catalog);
    let examples = null;
    try {
      const exRes = await fetch('/preview-api/examples');
      if (exRes.ok) examples = await exRes.json();
    } catch {
      examples = null;
    }
    return {
      mode: 'live',
      api,
      health,
      catalog,
      art,
      modArt,
      saves,
      examples,
    };
  } catch {
    const [exRes, artRes, modArt] = await Promise.all([
      fetch('/preview-api/examples'),
      fetch('/preview-api/art'),
      modArtPromise,
    ]);
    if (!exRes.ok || !artRes.ok) {
      throw new Error('无法读取本地交接包样例与美术资源，请通过 serve.mjs 启动预览');
    }
    const [examples, art] = await Promise.all([exRes.json(), artRes.json()]);
    if (art && modArt) art.modArt = modArt;
    await attachLordLore(examples.catalog);
    return {
      mode: 'preview',
      api,
      health: { name: examples.catalog.name, storage: 'handoff-sample', models: [] },
      catalog: examples.catalog,
      art,
      modArt,
      saves: [],
      examples,
    };
  }
}

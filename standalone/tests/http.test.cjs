const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
async function listen(t, server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}
test('从 HTTP 客户端建档，用本地模型替身测试 SSE、断流、分阶段配置、审核与故障恢复', async (t) => {
  const { createServer } = require('../server.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-http-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let truncate = true;
  const upstream = await listen(
    t,
    http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { model, stream, messages } = JSON.parse(Buffer.concat(chunks).toString());
      if (
        req.url !== '/v1/chat/completions' ||
        req.headers.authorization !== 'Bearer test-secret' ||
        !messages[1].content.includes('张长春')
      )
        return res.writeHead(400).end();
      if (stream && model === 'author') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        for (const token of ['瓜州', '晨光。'])
          res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: token } }] }) + '\r\n\r\n');
        return res.end(truncate ? '' : 'data: [DONE]\n\n');
      }
      if (model !== 'clerk') return res.writeHead(400).end();
      res.end(JSON.stringify({ choices: [{ message: { content: '{"summary":"瓜州晨光"}' } }] }));
    })
  );
  const endpoint = upstream + '/v1/chat/completions';
  const url = await listen(
    t,
    createServer({
      dir,
      models: {
        default: { endpoint, model: 'author', key: 'test-secret' },
        extract: { endpoint, model: 'clerk', key: 'test-secret' },
      },
    })
  );
  async function request(route, data, headers = {}) {
    return fetch(url + '/api' + route, {
      method: data ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-hmi': '1', ...headers },
      body: data && JSON.stringify(data),
    });
  }
  async function json(route, data) {
    const res = await request(route, data);
    const value = await res.json();
    assert.equal(res.status, 200, JSON.stringify(value.error));
    return value;
  }
  assert.equal((await request('/saves', {}, { origin: 'https://remote.invalid' })).status, 403);
  assert(!(await request('/health').then((r) => r.text())).includes('test-secret'));
  const { id } = await json('/saves', {}),
    base = '/saves/' + id;
  const q = await json(base + '/journey?to=s_changan');
  assert.equal(q.revision,0);
  assert.equal(q.modes[0].arrival,'0867-02-15 08:00');
  assert.equal((await request(base+'/journey?to=unknown')).status,422);
  const d = await json(base + '/drafts', { base: 0 });
  const draft = base + '/drafts/' + d.id;
  const run = () =>
    request(draft + '/stage', { version: 0, stage: 'write', stream: true }).then((r) => r.text());
  assert.match(await run(), /error/);
  assert.equal((await json(draft)).version, 0);
  truncate = false;
  const output = await run();
  assert.match(output, /delta/);
  assert.match(output, /瓜州晨光。/);
  const ready = await json(draft + '/stage', { version: 1, stage: 'extract' });
  assert.equal(ready.facts.summary, '瓜州晨光');
  await json(draft + '/accept', { version: 2 });
  assert.equal((await json(base)).revision, 1);
  assert.equal((await request(base + '/actions', { type: 'advance', days:1, key: 'old', base: 0 })).status, 409);
  assert(!(await json(base + '/history')).some((x) => JSON.stringify(x).includes('test-secret')));
});
test('离线 API：读取地图、兵种图、报价、人选，手填正文；未配模型可重试', async (t) => {
  const { createServer } = require('../server.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-options-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const url = await listen(t, createServer({ dir, models: {} }));
  async function api(route, data, status = 200) {
    const r = await fetch(url + '/api' + route, {
      method: data ? 'POST' : 'GET',
      headers: { 'x-hmi': '1', 'content-type': 'application/json' },
      body: data && JSON.stringify(data),
    });
    const body = await r.json();
    assert.equal(r.status, status, body.error);
    return body;
  }
  const { id } = await api('/saves', {}),
    base = '/saves/' + id;
  const catalog = await api('/catalog'),
    art = await api('/art');
  assert.deepEqual(catalog.mapSize, [2210, 1020]);
  assert.equal(Object.keys(art.portraits).length, 9);
  for (const r of catalog.regiments) assert.match(art.images[r.art], /^data:image\/webp/);
  for (const f of catalog.facilities)
    assert.match(art.images[`assets/manor/${f.sprite}.webp`], /^data:image\/webp/);
  const view = await api(base + '/options');
  assert.deepEqual(view.finance, {tax:54,directTax:38,vassalTax:16,overLimitLoss:0,maintenance:15,expedition:0,march:0,supplies:0,siege:0,expenses:15,net:39});
  assert.equal(view.strategy.costs.muster.expenses,35);
  assert(!('dailyIncome' in view) && view.domains.every(d=>!('due' in d)));
  assert.equal(view.effects.holyBuildCost, 98);
  assert.equal(view.domains[0].upgradeCost, 570);
  assert.equal(view.domains[0].tax.total, 19);
  assert.deepEqual(view.domains.map(d => d.tax.tradeIncome), [1, 1, 0]);
  assert.equal(view.regiments.find((r) => r.name === '御林军').ok, false);
  assert.equal(view.regiments.find((r) => r.name === '轻步兵').cost, 45);
  const pathPool = base + '/pools/arknights';
  assert((await api(pathPool)).some((r) => r.id === 'ark_Amiya'));
  await api(base + '/actions', { type: 'draw', pool: 'arknights', id: 'ark_Amiya', key: 'amiya-locked', base: 0 }, 422);
  await api(base + '/actions', { type: 'decision', id: 'ark_origin', key: 'ark-origin', base: 0 });
  await api(base + '/actions', { type: 'rhodes', roomId: 'office', key: 'rhodes-office', base: 1 });
  await api(base + '/actions', { type: 'draw', pool: 'arknights', id: 'ark_Amiya', key: 'amiya', base: 2 });
  assert(!(await api(pathPool)).some((r) => r.id === 'ark_Amiya'));
  const d = await api(base + '/drafts', { base: 3, input: '相见' }),
    pathDraft = base + '/drafts/' + d.id;
  await api(pathDraft + '/edit', { version: 0, body: '阿米娅抵达。' });
  await api(pathDraft + '/run', { version: 1 }, 503);
  assert.equal((await api(pathDraft)).body, '阿米娅抵达。');
});

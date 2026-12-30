'use strict';
const http = require('node:http'),
  path = require('node:path');
const { Game, catalog } = require('./game.cjs');
const { options, candidates, travelQuote } = require('./actions.cjs');
const { Narrator } = require('./narrative.cjs');
const { MailService } = require('./mail.cjs');
const { configuration, provider, stages } = require('./models.cjs');
const { need } = require('./rules.cjs');
async function jsonBody(req) {
  need(req.headers['content-type']?.split(';')[0] === 'application/json', '请求须为 application/json');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    need(size <= 8 * 1024 * 1024, '请求超过 8 MiB');
    chunks.push(chunk);
  }
  let obj;
  try {
    obj = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(Error('JSON 格式错误'), { status: 400 });
  }
  need(obj && typeof obj === 'object' && !Array.isArray(obj), '请求体应是对象');
  return obj;
}
function createServer({ dir, models = configuration(process.env) }) {
  const g = new Game(dir),
    n = new Narrator(g),
    m = new MailService(g);
  async function route(req, res, signal) {
    const host = `127.0.0.1:${req.socket.localPort}`;
    const read = req.method === 'GET';
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== `http://${host}`) ||
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (!read && req.headers['x-hmi'] !== '1')
    ) {
      throw Object.assign(Error('仅允许本机同源客户端，写入时请带 X-HMI: 1'), { status: 403 });
    }
    const url = new URL(req.url, 'http://' + host),
      p = url.pathname;
    const post = req.method === 'POST';
    if (read && p === '/api/health')
      return {
        name: catalog.name,
        storage: 'sqlite',
        promptPresets: true,
        models: stages.filter((s) => models[s] || models.default),
      };
    if (read && p === '/api/catalog') return catalog;
    if (read && p === '/api/art') {
      const { terrain, portraits } = require('./content/assets.json');
      return { terrain, portraits, images: require('./content/art.json') };
    }
    const body = post ? await jsonBody(req) : null;
    if (p === '/api/saves' && read) return g.list();
    if (p === '/api/saves' && post) return g.create(body);
    const match = /^\/api\/saves\/([a-f0-9-]+)(.*)$/.exec(p);
    if (match) {
      const [, id, sub] = match;
      if (read && sub === '') return g.read(id);
      if (read && sub === '/journey') return travelQuote(g.read(id), url.searchParams.get('to'));
      if (read && sub === '/options') return options(g.read(id));
      if (read && sub.startsWith('/pools/')) return candidates(g.read(id), sub.slice(7));
      if (read && sub === '/history')
        return g.history(
          id,
          Number(url.searchParams.get('after') ?? -1),
          Number(url.searchParams.get('limit') ?? 100)
        );
      if (post && sub === '/fork') return g.fork(id, body.revision);
      if (post && sub === '/actions') return g.action(id, body);
      if (read && sub === '/mail') return m.list(id);
      if (post && sub === '/mail/send') return m.send(id, body, provider(models), signal);
      if (post && sub === '/mail/pull') return m.pull(id, body, provider(models), signal);
      if (post && sub === '/mail/read') return m.markRead(id, body);
      if (sub === '/drafts' && post) return n.begin(id, body);
      if (sub === '/drafts' && read) return n.list(id);
      const draft = /^\/drafts\/([a-f0-9-]+)(.*)$/.exec(sub);
      if (draft) {
        const [, did, op] = draft;
        if (read && op === '') return n.get(id, did);
        if (read && op === '/context') return n.context(id, did);
        if (post && op === '/edit') return n.edit(id, did, body);
        if (post && op === '/accept') return n.accept(id, did, body);
        if (post && op === '/run') return n.run(id, did, body, provider(models), signal);
        if (post && op === '/stage') {
          let emit;
          if (body.stream === true) {
            need(body.stage === 'write', '流式仅支持正文');
            res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
            res.flushHeaders();
            emit = (chunk) => res.write('event: delta\ndata: ' + JSON.stringify(chunk) + '\n\n');
          }
          const result = await n.stage(id, did, body, provider(models, emit), signal);
          if (emit) res.end('event: done\ndata: ' + JSON.stringify(result) + '\n\n');
          else return result;
          return;
        }
      }
    }
    throw Object.assign(Error('没有该接口'), { status: 404 });
  }
  return http.createServer(async (req, res) => {
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('content-type', 'application/json; charset=utf-8');
    const cancel = new AbortController();
    res.once('close', () => cancel.abort());
    try {
      const value = await route(req, res, cancel.signal);
      if (!res.writableEnded) res.end(JSON.stringify(value));
    } catch (e) {
      if (res.destroyed) return;
      const status = e.status ?? (e.errcode && (e.errcode & 255) === 19 ? 422 : 500);
      if (status === 500) console.error(e);
      const body = JSON.stringify({
        error: status === 500 ? '本地处理失败，请查看服务日志' : e.message,
        status,
      });
      if (res.headersSent) res.end('event: error\ndata: ' + body + '\n\n');
      else {
        res.statusCode = status;
        res.end(body);
      }
    }
  });
}
if (require.main === module) {
  const dir = process.env.HMI_SAVES || path.join(__dirname, 'saves');
  const app = createServer({ dir });
  app.listen(Number(process.env.HMI_PORT || 18670), '127.0.0.1', () =>
    console.log(
      `${catalog.name} 独立后端 http://127.0.0.1:${app.address().port}/api/health\n存档：${path.resolve(dir)}`
    )
  );
}
module.exports = { createServer };

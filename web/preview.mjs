// 与 Pages 使用相同的子路径；仅提供构建后的静态文件，没有本机 API。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const dir = resolve(import.meta.dirname, '../docs');
const base = '/hmi-chronicle/';
const types = {
  '.mjs':'text/javascript', '.html':'text/html; charset=utf-8', '.css':'text/css',
  '.json':'application/json', '.webp':'image/webp', '.png':'image/png',
  '.jpg':'image/jpeg', '.svg':'image/svg+xml',
};
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/' || path === base.slice(0, -1)) return res.writeHead(302,{ location:base }).end();
  let name;
  try { name = decodeURIComponent(path.slice(base.length)); }
  catch { return res.writeHead(400).end(); }
  const file = resolve(dir, name || 'index.html');
  const mime = types[extname(file)];
  if (!path.startsWith(base) || !file.startsWith(dir + sep) || !mime) return res.writeHead(404).end();
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type':mime, 'Cache-Control':'no-store' }).end(data);
  } catch (error) {
    if (error.code === 'ENOENT') return res.writeHead(404).end();
    console.error(error);
    res.writeHead(500).end();
  }
});
server.listen(19682,'127.0.0.1',() => console.log(`http://127.0.0.1:19682${base}`));

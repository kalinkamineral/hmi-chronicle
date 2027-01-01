// GitHub Pages 从 main/docs 发布。不启动本地服务，不扫描玩家目录或 Steam。
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { travelAtlas } from '../standalone-frontend/travel-atlas.mjs';
import { renderIndexHtml } from '../standalone-frontend/index-html.mjs';
import { buildBrowserEngineSource } from './build-engine.mjs';

const root = resolve(import.meta.dirname, '..');
const frontend = 'standalone-frontend/public';
const out = join(root, 'docs');
const check = process.argv.includes('--check');
const published = new Set();
const read = file => readFileSync(join(root, file), 'utf8');
function emit(name, data) {
  const file = join(out, name);
  if (published.has(file)) throw Error('发布路径重复：' + name);
  published.add(file);
  if (check) {
    if (!readFileSync(file).equals(Buffer.from(data))) throw Error('请重新构建：' + name);
  } else {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
}

// 只改站点根路径。舆图的 CSS 和行旅精灵是在 iframe 中加载的，不能相对宿主页定位。
const artOrigin = 'https://hmi-chronicle-art.fnv-workshop.workers.dev';
const atSite = text => text.replace(/\/mod-art\/(?=bootstrap|character|gallery|img)/g, artOrigin + '/mod-art/').replace(/(["'`])\/(css|js|assets|map-only)\//g, '$1/hmi-chronicle/$2/');
const jsEntries = new Map();
const cssEntries = new Map();
for (const name of readdirSync(join(root, frontend, 'css')).sort()) {
  if (!name.endsWith('.css')) continue;
  cssEntries.set(`css/${name}`, atSite(read(`${frontend}/css/${name}`)));
}
cssEntries.set('css/save-book.css', read('web/save-book.css'));
for (const name of readdirSync(join(root, frontend, 'js')).sort()) {
  if (!name.endsWith('.mjs') || ['api.mjs', 'settings.mjs'].includes(name)) continue;
  jsEntries.set(`js/${name}`, atSite(read(`${frontend}/js/${name}`)));
}
jsEntries.set('js/browser-engine.mjs', buildBrowserEngineSource());
jsEntries.set('js/browser-save-index.mjs', read('web/browser-save-index.mjs'));
jsEntries.set('js/browser-storage.mjs', read('web/browser-storage.mjs'));
jsEntries.set('js/browser-model-request.mjs', read('web/browser-model-request.mjs'));
jsEntries.set('js/api.mjs', atSite(read('web/browser-api.mjs')));
jsEntries.set('js/settings.mjs', read('web/browser-settings.mjs'));
jsEntries.set('js/save-book.mjs', read('web/save-book.mjs'));

// 为所有静态样式与脚本生成确定性内容指纹，避免 Pages 10 分钟缓存导致新旧模块混用。
const hash = createHash('sha256');
const atlas = travelAtlas();
hash.update(atlas);
for (const [name, content] of [...cssEntries.entries(), ...jsEntries.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  hash.update(name).update('\0').update(content).update('\0');
}
const assetTag = hash.digest('hex').slice(0, 8);
const stampHtml = text => text.replace(/((?:href|src)=["'])((?:\/hmi-chronicle|\.)\/(?:css|js)\/[^"'?#]+\.(?:css|mjs))(["'])/g, `$1$2?v=${assetTag}$3`);
const stampJs = text => text
  .replace(/(\b(?:from|import)\s*)(["'])(\.\/[^"'?#]+\.mjs)\2/g, `$1$2$3?v=${assetTag}$2`)
  .replace(/(\bimport\s*\(\s*)(["'])(\.\/[^"'?#]+\.mjs)\2/g, `$1$2$3?v=${assetTag}$2`)
  .replace(/(new\s+URL\(\s*)(["'])(\.\/[^"'?#]+\.mjs)\2/g, `$1$2$3?v=${assetTag}$2`)
  .replace(/(["'])(\/hmi-chronicle\/css\/[^"'?#]+\.css)\1/g, `$1$2?v=${assetTag}$1`);

const index = renderIndexHtml({ menuMusic: false })
  .replace('<body>', '<body data-save-backup="./backup.html">')
  .replace('</head>', '  <link rel="stylesheet" href="./css/save-book.css">\n</head>')
  .replace('管理存档与样例预览', '管理存档和备份')
  .replace('正在探测后端', '正在读取浏览器存档');
emit('index.html', stampHtml(atSite(index)));
emit('.nojekyll', '');
emit('version.json', read(`${frontend}/version.json`));
emit('backup.html', read('web/backup.html'));
emit('export.mjs', read('web/export.mjs'));
emit('map-only/showcase.html', atlas);
for (const [source, target] of [[`${frontend}/assets`, 'assets'], ['output/map-only/assets', 'map-only/assets']]) {
  const dir = join(root, source);
  for (const item of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!item.isFile() || !/\.(png|webp|svg|jpg|json)$/i.test(item.name)) continue;
    const file = join(item.parentPath, item.name);
    emit(join(target, relative(dir, file)), readFileSync(file));
  }
}
for (const [name, content] of cssEntries) emit(name, content);
for (const [name, content] of jsEntries) emit(name, stampJs(content));
for (const file of readdirSync(out, { recursive: true, withFileTypes: true })) {
  const path = join(file.parentPath, file.name);
  if (!file.isDirectory() && !published.has(path)) throw Error('请核对未列入构建的文件：' + path);
}
console.log(`Pages ${check ? '校验' : '构建'}完成：${published.size} 个文件（资源指纹 ${assetTag}）`);

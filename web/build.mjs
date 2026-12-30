// GitHub Pages 从 main/docs 发布。不启动本地服务，不扫描玩家目录或 Steam。
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { travelAtlas } from '../standalone-frontend/travel-atlas.mjs';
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
const index = read(`${frontend}/index.html`)
  .replace(/^.*id="(?:menu-music|btn-menu-music)".*\r?\n/gm, '')
  .replace('<body>', '<body data-save-backup="./backup.html">')
  .replace('</head>', '  <link rel="stylesheet" href="./css/save-book.css">\n</head>')
  .replace('管理存档与样例预览', '管理存档和备份')
  .replace('正在探测后端', '正在读取浏览器存档');
emit('index.html', atSite(index));
emit('.nojekyll', '');
emit('version.json', read(`${frontend}/version.json`));
emit('backup.html', read('web/backup.html'));
emit('export.mjs', read('web/export.mjs'));
emit('map-only/showcase.html', travelAtlas());
for (const [source, target] of [[`${frontend}/assets`, 'assets'], ['output/map-only/assets', 'map-only/assets']]) {
  const dir = join(root, source);
  for (const item of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!item.isFile() || !/\.(png|webp|svg|jpg|json)$/i.test(item.name)) continue;
    const file = join(item.parentPath, item.name);
    emit(join(target, relative(dir, file)), readFileSync(file));
  }
}
for (const dir of ['js', 'css']) {
  for (const name of readdirSync(join(root, frontend, dir))) {
    if (!/\.(css|mjs)$/.test(name) || ['api.mjs', 'settings.mjs'].includes(name)) continue;
    emit(`${dir}/${name}`, atSite(read(`${frontend}/${dir}/${name}`)));
  }
}
emit('js/browser-engine.mjs', buildBrowserEngineSource());
emit('js/browser-storage.mjs', read('web/browser-storage.mjs'));
emit('js/api.mjs', atSite(read('web/browser-api.mjs')));
emit('js/settings.mjs', read('web/browser-settings.mjs'));
emit('js/save-book.mjs', read('web/save-book.mjs'));
emit('css/save-book.css', read('web/save-book.css'));
for (const file of readdirSync(out, { recursive: true, withFileTypes: true })) {
  const path = join(file.parentPath, file.name);
  if (!file.isDirectory() && !published.has(path)) throw Error('请核对未列入构建的文件：' + path);
}
console.log(`Pages ${check ? '校验' : '构建'}完成：${published.size} 个文件`);

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { listBrowserSaves } from './browser-save-index.mjs';

const docs = new URL('../docs/', import.meta.url);
const read = path => readFileSync(new URL(path, docs), 'utf8');

test('Pages 首屏引用和按需加载的模块均存在，并与入口使用同一构建指纹', () => {
  const html = read('index.html');
  const tag = html.match(/\/js\/main\.mjs\?v=([a-f0-9]{8})/)[1];
  assert.ok(html.includes(`/css/mobile.css?v=${tag}`));
  assert.ok(!html.includes('fontsapi.zeoseven.com'), '首屏静态页面不应无条件预加载外部字体');
  for (const [, path, query] of html.matchAll(/(?:href|src)="(?:\/hmi-chronicle|\.)\/((?:css|js)\/[^"?]+)([^"]*)"/g)) {
    assert.equal(query, `?v=${tag}`, path);
    assert.ok(existsSync(new URL(path, docs)), path);
  }
  for (const file of ['api', 'main', 'ledger', 'menu']) {
    const imports = [...read(`js/${file}.mjs`).matchAll(/\bimport\(\s*['"]\.\/([^?'"\s]+\.mjs)([^'"]*)['"]/g)];
    assert.ok(imports.length > 0, file);
    for (const [, path, query] of imports) {
      assert.equal(query, `?v=${tag}`, `${file} -> ${path}`);
      assert.ok(existsSync(new URL(`js/${path}`, docs)), path);
    }
  }
});

test('菜单静态依赖只读存档索引，完整数据库、引擎和游戏窗口留到局内加载', () => {
  const tag = read('index.html').match(/\/js\/main\.mjs\?v=([a-f0-9]{8})/)[1];
  const modules = new Set(['main.mjs']);
  for (const file of modules) {
    const source = read(`js/${file}`);
    for (const [, path, query] of source.matchAll(/\b(?:from|import)\s*['"]\.\/([^?'"\s]+\.mjs)([^'"]*)['"]/g)) {
      assert.equal(query, `?v=${tag}`, `${file} -> ${path}`);
      modules.add(path);
    }
  }
  assert.ok(modules.has('browser-save-index.mjs'));
  for (const name of ['browser-storage', 'browser-engine', 'save-book', 'map', 'opening', 'ledger', 'chronicle', 'mail', 'gallery', 'settings']) {
    assert.ok(!modules.has(`${name}.mjs`), `菜单提前载入 ${name}`);
  }
});

test('存档簿与继续游戏共享列表，按最新版本取时间并按存档时间倒序', () => {
  const tables = { protagonist:[{ row_id:1, 姓名:'沈砚' }], global:[{ row_id:1, 当前时间:'867-01-01' }] };
  const records = new Map([
    ['A',{tables,log:[{revision:0,created:'2026-01-01'}]}],
    ['B',{tables,log:[{revision:4,created:'2026-02-02'},{revision:0,created:'2025-12-01'}]}],
  ]);
  assert.deepEqual(listBrowserSaves(records), [
    {id:'B', hero:'沈砚', date:'867-01-01', revision:4, updated:'2026-02-02'},
    {id:'A', hero:'沈砚', date:'867-01-01', revision:0, updated:'2026-01-01'},
  ]);
});

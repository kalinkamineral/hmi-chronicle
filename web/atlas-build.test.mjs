import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { travelAtlas } from '../standalone-frontend/travel-atlas.mjs';
import { roadGraph } from '../standalone-frontend/public/js/route.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const asset = name => JSON.parse(read(`docs/assets/duchies/${name}.json`));
const pages = read('docs/map-only/showcase.html');
const raw = read('output/map-only/showcase.html');
const local = travelAtlas();
function data(html, name) {
  const block = html.match(new RegExp(`<script id="data-${name}" type="application/json">([\\s\\S]*?)</script>`));
  assert.ok(block, name);
  return JSON.parse(block[1]);
}

test('三级地形在原图、本机行旅图和 Pages 使用同一坐标系及完整瓦片集', () => {
  const files = ['overview.webp'];
  for (const [level, cols, rows] of [[1, 5, 2], [2, 9, 4]]) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) files.push(`${level}-${x}-${y}.webp`);
    }
  }
  for (const dir of ['output', 'docs']) {
    assert.deepEqual(readdirSync(new URL(`${dir}/map-only/assets/map/tiles/`, root)).sort(), files.sort());
  }
  for (const html of [raw, local, pages]) {
    const atlas = data(html, 'atlas');
    assert.deepEqual(atlas.terrainSize, { w: 2210, h: 1020 });
    assert.equal(atlas.terrainImage, 'assets/map/tiles/overview.webp');
  }
  assert.ok(raw.includes('<script src="./terrain.js"></script>'));
  const tag = pages.match(/data-version="\?v=([a-f0-9]{8})"/)[1];
  assert.ok(pages.includes(`<script data-version="?v=${tag}">${read('output/map-only/terrain.js')}</script>`));
  for (const path of ['js/travel-map.mjs', 'css/travel-map.css']) {
    assert.ok(pages.includes(`../${path}?v=${tag}`), path);
    assert.ok(existsSync(new URL('docs/' + path, root)), path);
  }
  const hostTag = read('docs/index.html').match(/main\.mjs\?v=([a-f0-9]{8})/)[1];
  assert.ok(read('docs/js/map.mjs').includes(`./travel-map.mjs?v=${hostTag}`));
});

test('移除旧版图层后，行旅图与世界书共享聚落，路网保留接近线、河西支线和铁路端点', () => {
  for (const path of ['duchies.html', 'js/realm-layer.mjs', 'js/duchies.mjs', 'css/duchies.css']) {
    for (const dir of ['standalone-frontend/public', 'docs']) {
      assert.equal(existsSync(new URL(`${dir}/${path}`, root)), false, path);
    }
  }
  assert.deepEqual(readdirSync(new URL('docs/assets/duchies/', root)).sort(),
    ['road-details.json', 'roads.json', 'settlements.json', 'trails.json']);
  for (const html of [raw, local, pages]) {
    assert.doesNotMatch(html, /chkKingdom|chkRealms|chkRegions|chkDuchies|kingdom-base\.webp/);
  }
  assert.ok(read('docs/js/worldbook.mjs').includes('duchies/settlements.json'));
  const { cities } = data(pages, 'layers');
  assert.deepEqual(cities, data(local, 'layers').cities);
  const ids = new Set(cities.map(c => c.siteId));
  assert.equal(ids.size, cities.length);
  assert.equal(asset('settlements').cities.length, 123);
  for (const { siteId } of [...data(raw, 'layers').cities, ...asset('settlements').cities]) {
    assert.ok(ids.has(siteId), siteId);
  }
  assert.ok(ids.has('s_mogao'));
  const roads = asset('roads'), details = asset('road-details'), trails = asset('trails');
  assert.equal(roads.length, details.lengths.length);
  assert.equal(roads.length, details.biomes.length);
  const { computeRoute } = roadGraph(cities, roads, details);
  for (const [i, [a, b]] of roads.entries()) {
    if (details.biomes[i] === 'wild') assert.ok(trails[`${a}/${b}`], `${a}/${b}`);
  }
  for (const target of ['s_mogao', 's_dunhuang_2', 's_jiuquan', 's_changan']) {
    assert.ok(computeRoute('s_jinchang', target)?.edges.length, target);
  }
});

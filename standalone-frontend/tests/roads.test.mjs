import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roadGraph } from '../public/js/route.mjs';
import { resolveRailwayEdges, roadSegment, visibleRoadPath } from '../public/js/roads.mjs';
import { travelAtlas } from '../travel-atlas.mjs';

function loadFrontGraph() {
  const html = travelAtlas();
  const start = html.indexOf('id="data-layers"');
  const gt = html.indexOf('>', start);
  const end = html.indexOf('</script>', gt);
  const layers = JSON.parse(html.slice(gt + 1, end));
  const roads = JSON.parse(
    readFileSync(new URL('../public/assets/duchies/roads.json', import.meta.url), 'utf8')
  );
  const details = JSON.parse(
    readFileSync(new URL('../public/assets/duchies/road-details.json', import.meta.url), 'utf8')
  );
  const plottedIds = new Set(layers.cities.map((c) => c.siteId));
  const { cityById, computeRoute } = roadGraph(
    layers.cities.map((c) => ({ ...c, xy: [...c.xy] })),
    roads,
    details
  );
  const edgeIndexByKey = new Map();
  for (let i = 0; i < roads.length; i++) {
    const [a, b, type] = roads[i];
    const biome = details?.biomes?.[i] || '';
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!edgeIndexByKey.has(key) || (type !== 'sea' && biome !== 'wild')) {
      if (type !== 'sea' && biome !== 'wild') edgeIndexByKey.set(key, i);
      else if (!edgeIndexByKey.has(key)) edgeIndexByKey.set(key, i);
    }
  }
  return { roads, details, edgeIndexByKey, cityById, computeRoute, plottedIds };
}

test('路网按整段裁剪，保留穿过视口的曲线、贴边路段和复合航道的虚线起点', () => {
  const view = { left: 40, right: 60, top: 40, bottom: 60 };
  const curve = 'M0,0Q50,100 100,0';
  const sea = 'M5,5L10,10M55,35L55,80';
  const edge = 'M60,40L80,20';
  const far = 'M10,70Q50,65 90,70';
  const parts = [curve, far, sea, edge].map(roadSegment);
  assert.equal(visibleRoadPath(parts, view), curve + sea + edge);
  assert.equal(visibleRoadPath(parts, { ...view, left: 110, right: 125 }), '');
  assert.equal(visibleRoadPath(parts, view), curve + sea + edge);
});

test('全图路网及接近线使用绝对坐标，河西近景只提交附近路段且不改动寻路', () => {
  const { roads, details, computeRoute } = loadFrontGraph();
  const trails = JSON.parse(readFileSync(new URL('../public/assets/duchies/trails.json', import.meta.url), 'utf8'));
  const paths = roads.map(([a, b, , d], i) => details.biomes[i] === 'wild' ? trails[`${a}/${b}`] : d);
  const route = computeRoute('s_jinchang', 's_changan');
  for (const d of paths) assert.match(d, /^M[\d.]+,[\d.]+(?:(?:M|L|Q[\d.]+,[\d.]+ )[\d.]+,[\d.]+)*$/);
  const parts = paths.map(roadSegment);
  const world = { left: 0, right: 2210, top: 0, bottom: 1020 };
  assert.equal(visibleRoadPath(parts, world), paths.join(''));
  const hexi = visibleRoadPath(parts, { left: 1450, right: 1560, top: 350, bottom: 430 });
  assert.ok(hexi.length < paths.join('').length / 4);
  assert.ok(hexi.includes(paths[route.edges[0]]));
  assert.deepEqual(computeRoute('s_jinchang', 's_changan'), route);
});

test('萌铁边键解析兼容新版地图拆分路段、替换干线节点、裁剪节点桥接与隐藏河西支线', () => {
  const ctx = loadFrontGraph();

  // 1. 华南/巴蜀被新版次级城拆分的直连边应完整解析为多段陆路子边
  const splitChecks = [
    ['s_changsha|s_nanhai', 2],
    ['s_jinjiang|s_nanhai', 2],
    ['s_chengdu|s_fengjie', 2],
    ['s_jiangning|s_nanchang', 3],
    ['s_jinjiang|s_nanchang', 2],
    ['b_bo_chinh|s_thang_long', 2],
    ['s_dali_1|s_thang_long', 3],
  ];
  for (const [key, expectedHops] of splitChecks) {
    const resolved = resolveRailwayEdges([key], ctx);
    assert.equal(resolved.length, expectedHops, `${key} 应解析为 ${expectedHops} 段子路`);
    for (const idx of resolved) {
      assert.notEqual(ctx.roads[idx][2], 'sea');
      assert.notEqual(ctx.details.biomes[idx], 'wild');
    }
  }

  // 2. 后端保留的旧干线节点 b_yanting / b_tianchang 应平滑衔接至前端替换节点 b_langzhong / b_shouchun
  assert.equal(resolveRailwayEdges(['b_yanting|s_nanzheng'], ctx).length, 1);
  assert.equal(resolveRailwayEdges(['b_yanting|s_chengdu'], ctx).length, 1);
  assert.equal(resolveRailwayEdges(['b_tianchang|s_kaifeng'], ctx).length, 1);
  assert.equal(resolveRailwayEdges(['b_tianchang|s_jiangning'], ctx).length, 1);

  // 3. 裁剪节点两侧路段齐备时应桥接前端直连走廊，单侧在建时也能按 contextKeys 桥接
  assert.equal(resolveRailwayEdges(['b_rijeka|s_piran', 'b_rijeka|b_zemun'], ctx).length, 1);
  assert.equal(resolveRailwayEdges(['b_rijeka|b_zemun'], { ...ctx, contextKeys: ['b_rijeka|s_piran'] }).length, 1);

  // 4. 河西隐藏标点支线不绘制悬空铁轨，莫高正常绘制
  assert.equal(resolveRailwayEdges(['s_changle|s_jinchang', 's_jinchang|s_yonggui'], ctx).length, 0);
  assert.equal(resolveRailwayEdges(['s_dunhuang_2|s_mogao'], ctx).length, 1);
});

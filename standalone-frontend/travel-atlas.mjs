import { portNames } from '../standalone/ports.cjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const PUBLIC_DIR=fileURLToPath(new URL('./public/',import.meta.url));
const MAP_ONLY_DIR=fileURLToPath(new URL('../output/map-only/',import.meta.url));

// Among Hexi spurs, only sites with special buildings (currently s_mogao) are
// plotted as secondary markers; full Hexi routing remains in the shared road graph.
const VISIBLE_HEXI_SPURS = new Set(['s_mogao']);
function secondaryCities(layers) {
  const extra = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'assets/duchies/settlements.json'), 'utf8'));
  const { sites } = JSON.parse(fs.readFileSync(new URL('../standalone/content/assets.json', import.meta.url), 'utf8'));
  const plotted = new Set(layers.cities.map(c => c.siteId));
  for (const site of sites) {
    const { code, name, xy, realm, color, kind, gov, culture, note, rawLord, shipgirl, pros } = site;
    if (!VISIBLE_HEXI_SPURS.has(code) || !Object.hasOwn(layers.chartPositions, code) || plotted.has(code)) continue;
    extra.cities.push({ siteId: code, key: code, city: name, xy, realm, flagColor: color, sprite: 'east_town' });
    extra.info[code] = {
      kind, gov, culture, note, rawOwner: rawLord, owner: shipgirl, prosperity: pros,
      art: 'assets/holdings/tgp_city_china.webp',
    };
  }
  for (const city of extra.cities) city.secondary = true;
  return extra;
}

// The chart can be opened without a host. Give its own dependencies a stable
// cache key so unrelated changes to the game do not evict decoded terrain.
function chartVersion({ w, h }) {
  const hash = createHash('sha256');
  const dir = path.join(MAP_ONLY_DIR, 'assets/map/tiles');
  const tiles = ['overview.webp'];
  for (const level of [1, 2]) {
    for (let y = 0; y * 512 < h * level; y++) {
      for (let x = 0; x * 512 < w * level; x++) tiles.push(`${level}-${x}-${y}.webp`);
    }
  }
  if (fs.readdirSync(dir).sort().join() !== tiles.sort().join()) throw Error('请重新生成行旅图瓦片');
  for (const name of tiles) hash.update(name).update(fs.readFileSync(path.join(dir, name)));
  for (const name of ['css/travel-map.css', 'js/travel-map.mjs', 'js/roads.mjs', 'js/route.mjs', 'js/travel-life.mjs']) {
    hash.update(name).update(fs.readFileSync(path.join(PUBLIC_DIR, name)));
  }
  return hash.digest('hex').slice(0, 8);
}

// Compose the same travel chart for the standalone server and Pages.
export function travelAtlas() {
  const source = fs.readFileSync(path.join(MAP_ONLY_DIR, 'showcase.html'), 'utf8');
  const block = /(<script id="data-(layers|site-info|atlas)" type="application\/json">)([\s\S]*?)<\/script>/g;
  const data = Object.fromEntries([...source.matchAll(block)].map(([, , key, json]) => [key, JSON.parse(json)]));
  for (const key of ['layers', 'site-info', 'atlas']) {
    if (!data[key]) throw Error(`行旅图缺少数据段：${key}`);
  }
  // Travel roads use the shared graph. Only the original hub keys set pin priority.
  const { points, terrainImage, terrainSize } = data.atlas;
  const version = chartVersion(terrainSize);
  const terrain = fs.readFileSync(path.join(MAP_ONLY_DIR, 'terrain.js'), 'utf8');
  data.atlas = { hubs: Object.keys(points), terrainImage, terrainSize };
  const extra = secondaryCities(data.layers);
  data.layers.cities.push(...extra.cities);
  Object.assign(data['site-info'], extra.info);
  const html = source.replace(block, (_, tag, key) =>
    tag + portNames(JSON.stringify(data[key])).replaceAll('<', '\\u003c') + '</script>');
  // The host mounts these layers for its iframe. The directly opened chart
  // has no host, but should display the very same routes, inns and traffic.
  return html.replace('<script src="./terrain.js"></script>', () => `<script data-version="?v=${version}">${terrain}</script>`)
    .replace('</head>', `<link rel="stylesheet" href="../css/travel-map.css?v=${version}">\n</head>`)
    .replace('</body>', `<script type="module">
if (window === window.top) {
  const { installTravelMap } = await import('../js/travel-map.mjs?v=${version}');
  installTravelMap(window, 'chart');
}
</script></body>`);
}

import { portNames } from '../standalone/ports.cjs';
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

// Compose the standalone edition in memory.
export function travelAtlas() {
  const source = fs.readFileSync(path.join(MAP_ONLY_DIR, 'showcase.html'), 'utf8');
  const block = /(<script id="data-(layers|site-info)" type="application\/json">)([\s\S]*?)<\/script>/g;
  const data = Object.fromEntries([...source.matchAll(block)].map(([, , key, json]) => [key, JSON.parse(json)]));
  for (const key of ['layers', 'site-info']) {
    if (!data[key]) throw Error(`行旅图缺少数据段：${key}`);
  }
  const extra = secondaryCities(data.layers);
  data.layers.cities.push(...extra.cities);
  Object.assign(data['site-info'], extra.info);
  const html = source.replace(block, (_, tag, key) =>
    tag + portNames(JSON.stringify(data[key])).replaceAll('<', '\\u003c') + '</script>');
  // The host mounts these layers for its iframe. The directly opened chart
  // has no host, but should display the very same routes, inns and traffic.
  return html.replace('</body>', `<script type="module">
if (window === window.top) {
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '../css/duchies.css';
  document.head.append(css);
  const { loadTravelMap } = await import('../js/duchies.mjs');
  try {
    await loadTravelMap(window, () => ({ surface: 'chart' }));
  } catch (error) {
    const message = document.createElement('div');
    message.id = 'dLoading';
    message.textContent = '地图图层加载失败　' + error.message;
    document.getElementById('root').append(message);
    throw error;
  }
}
</script></body>`);
}


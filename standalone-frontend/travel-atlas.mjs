import { portNames } from '../standalone/ports.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const PUBLIC_DIR=fileURLToPath(new URL('./public/',import.meta.url));
const MAP_ONLY_DIR=fileURLToPath(new URL('../output/map-only/',import.meta.url));

// Only adapt boolean visibility writes inside the standalone layout pass. Unlike
// .hidden = true, toggleAttribute(name, force) skips an already matching DOM state.
// Leave the original file, camera, collision decisions and pointer handling intact.
function optimizeTravelLayout(html) {
  const start = html.indexOf('function layoutDecor(rects){');
  const end = html.indexOf('function updateScale(){', start);
  if (start < 0 || end < 0) throw Error('行旅图缺少 layoutDecor / updateScale 布局边界');
  const layout = html.slice(start, end)
    .replace(/\b(el|pin\.root|pin\.label|pin\.leader|lbl|dot)\.hidden = (true|false|!vis);/g,
      "$1.toggleAttribute('hidden', $2);")
    .replace(/dot\.hidden = (u < 6 [^;]+);/, "dot.toggleAttribute('hidden', $1);");
  return html.slice(0, start) + layout + html.slice(end);
}

// Compose the standalone edition in memory.
export function travelAtlas() {
  const source = fs.readFileSync(path.join(MAP_ONLY_DIR, 'showcase.html'), 'utf8');
  const extra = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'assets/duchies/settlements.json'), 'utf8'));
  const pending = new Set(['layers', 'site-info']);
  const html = source.replace(/(<script id="data-(layers|site-info)" type="application\/json">)([\s\S]*?)<\/script>/g,
    (_, tag, name, json) => {
      const data = JSON.parse(json);
      if (name === 'layers') data.cities.push(...extra.cities);
      else Object.assign(data, extra.info);
      pending.delete(name);
      return tag + portNames(JSON.stringify(data)).replaceAll('<', '\\u003c') + '</script>';
    });
  if (pending.size) throw Error(`行旅图缺少数据段：${[...pending].join('、')}`);
  return optimizeTravelLayout(html);
}


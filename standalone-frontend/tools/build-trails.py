"""Draw only the approaches already chosen by the game's route graph."""
import json
from pathlib import Path
import subprocess

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from road_geometry import coasts, curve, fmt, land, land_cost, on_surface, simplify, trace

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'standalone-frontend/public/assets/duchies/trails.json'
# Endpoints follow the hand-adjusted chart, while costs and the ordering of the
# edges stay with roadGraph. In particular, keep the same 6 short crossings.
query = """
import { roadGraph } from './standalone-frontend/public/js/route.mjs';
import { readFileSync } from 'node:fs';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const { cities: mainCities, chartPositions } = read('output/map-only/data/map-layers.json');
const { cities: secCities } = read('standalone-frontend/public/assets/duchies/settlements.json');
const roads = read('standalone-frontend/public/assets/duchies/roads.json');
const details = read('standalone-frontend/public/assets/duchies/road-details.json');
const { cityById } = roadGraph([...mainCities, ...secCities], roads, details);
const point = id => chartPositions[id] ?? cityById.get(id).xy;
console.log(JSON.stringify(roads.filter((_, i) => details.biomes[i] === 'wild')
  .map(([a, b, mode]) => [a + '/' + b, mode, point(a), point(b)])));
"""
edges = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', query], cwd=ROOT))
image = ROOT / 'output/map-only/assets/map/terrain-original-simplified.webp'
r, g, b = np.asarray(Image.open(image), int).transpose(2, 0, 1)
water = land & (b-r > 34) & (g >= 105)
dry = land & (r > 204) & (r-g >= 15) & (g-b >= 42)
rock = land & ~dry & (g <= r+8) & (r >= 95)
fee = land_cost + (.8*water + 1.25*rock + 2.1*ndi.gaussian_filter(rock.astype(float), 3) + 3*(rock & (r >= 210)))
paths = {}
for key, mode, start, end in edges:
    sea = mode == 'sea'
    guide = [tuple(start), tuple(end)]
    if sea:
        _, index = min(coasts, key=lambda coast: sum(coast[0][p[::-1]] for p in guide))
        guide = [tuple(index[:, y, x][::-1].tolist()) for x, y in guide]
    line = trace(guide, sea, fee)
    assert on_surface(line, sea, dense=True), key
    path = curve(simplify(line, sea, dense=True), sea, dense=True)
    if sea:
        path = 'M' + fmt(start) + 'L' + path[1:] + 'L' + fmt(end)
    else:
        # Let later approaches share the local track where possible.
        x, y = line.astype(int).T
        fee[y, x] = np.maximum(1., .72*fee[y, x])
    paths[key] = path
assert len(paths) == len(edges) == 61 and sum(e[1] == 'sea' for e in edges) == 6
OUT.write_text(json.dumps(paths, separators=(',', ':')), encoding='utf8')
print('Travel approaches:', len(paths))

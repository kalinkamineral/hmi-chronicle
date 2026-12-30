"""Build road biome tags, river bridges, and roadside waystations for the travel map overlay.
Visual layer only; does not modify roads.json, game movement, or saves.
"""
from collections import Counter
import json
import math
from pathlib import Path
import re

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

TOOLS = Path(__file__).resolve().parent
OUT = TOOLS.parent / 'public/assets/duchies'
MAP = TOOLS.parents[1] / 'output/map-only'


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def sample_svg_path(d, step=0.6):
    tokens = re.findall(r'[MLQ]|-?\d+(?:\.\d+)?', d)
    pts = []
    i = 0
    cx = cy = 0.0
    while i < len(tokens):
        cmd = tokens[i]
        i += 1
        if cmd == 'M':
            cx, cy = float(tokens[i]), float(tokens[i + 1])
            i += 2
            pts.append((cx, cy))
        elif cmd == 'L':
            nx, ny = float(tokens[i]), float(tokens[i + 1])
            i += 2
            n = max(1, int(math.hypot(nx - cx, ny - cy) / step))
            for k in range(1, n + 1):
                t = k / n
                pts.append((cx + (nx - cx) * t, cy + (ny - cy) * t))
            cx, cy = nx, ny
        elif cmd == 'Q':
            qx, qy, nx, ny = (
                float(tokens[i]),
                float(tokens[i + 1]),
                float(tokens[i + 2]),
                float(tokens[i + 3]),
            )
            i += 4
            approx = math.hypot(qx - cx, qy - cy) + math.hypot(nx - qx, ny - qy)
            n = max(2, int(approx / step))
            for k in range(1, n + 1):
                t = k / n
                u = 1.0 - t
                pts.append((
                    u * u * cx + 2 * u * t * qx + t * t * nx,
                    u * u * cy + 2 * u * t * qy + t * t * ny,
                ))
            cx, cy = nx, ny
    return pts


land = np.asarray(Image.open(TOOLS / 'land.png'), dtype=bool)
terrain = np.asarray(Image.open(MAP / 'assets/map/terrain-original-simplified.webp').convert('RGB'))
roads = load(OUT / 'roads.json')
layers = load(MAP / 'data/map-layers.json')
settle = load(OUT / 'settlements.json')
cities = {c['siteId']: c for c in layers['cities'] + settle['cities']}
city_pts = np.array([c['xy'] for c in cities.values()], dtype=float)

h, w = land.shape
r = terrain[:, :, 0].astype(int)
g = terrain[:, :, 1].astype(int)
b = terrain[:, :, 2].astype(int)
shore = ndi.distance_transform_edt(land)

# Calibrated terrain masks from terrain-original-simplified.webp
sand_mask = land & (r >= 205) & ((r - g) >= 15) & ((g - b) >= 42)
river_raw = land & ((b - r) >= 35) & (b >= 115) & (g >= 105) & (shore >= 3.0)
sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
mtn_mask = land & (~river_raw) & (~sand_mask) & (
    ((sat <= 38) & (r >= 95) & (g <= r + 10))
    | ((r >= 175) & (g >= 162) & (b >= 135) & ((r - b) <= 55) & (g <= r + 8))
)
river_dt = ndi.distance_transform_edt(river_raw)
labeled, _ = ndi.label(river_raw)
comp_sizes = np.bincount(labeled.ravel())
river_thin = river_raw & (river_dt <= 4.2) & (comp_sizes[labeled] >= 18)

biomes = []
lengths = []
bridge_candidates = []
post_candidates = []

for idx, (a, b_id, rtype, d) in enumerate(roads):
    pts = sample_svg_path(d, 0.6)
    cum = [0.0]
    for k in range(1, len(pts)):
        cum.append(cum[-1] + math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]))
    total_len = cum[-1]
    lengths.append(round(total_len, 1))

    if rtype == 'sea':
        biomes.append('sea')
        continue

    core = pts[5:-5] if len(pts) > 12 else pts
    sand_r = sum(1 for x, y in core if sand_mask[int(round(y)), int(round(x))]) / max(1, len(core))
    mtn_r = sum(1 for x, y in core if mtn_mask[int(round(y)), int(round(x))]) / max(1, len(core))
    if sand_r >= 0.40:
        biome = 'desert'
    elif mtn_r >= 0.45:
        biome = 'mountain'
    else:
        biome = 'normal'
    biomes.append(biome)

    # River crossings -> pixel bridge markers
    run = []
    for k, (px, py) in enumerate(pts):
        ix, iy = int(round(px)), int(round(py))
        if 0 <= ix < w and 0 <= iy < h and river_thin[iy, ix]:
            run.append((k, px, py))
        else:
            if 2 <= len(run) <= 13:
                mid = run[len(run) // 2]
                mi = mid[0]
                p0 = pts[max(0, mi - 5)]
                p1 = pts[min(len(pts) - 1, mi + 5)]
                ang = math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
                if ang > 90:
                    ang -= 180
                elif ang < -90:
                    ang += 180
                mx, my = round(mid[1], 1), round(mid[2], 1)
                imx, imy = int(round(mx)), int(round(my))
                d_city = float(np.hypot(city_pts[:, 0] - mx, city_pts[:, 1] - my).min())
                b_idx = max(0, run[0][0] - 4)
                a_idx = min(len(pts) - 1, run[-1][0] + 4)
                bx, by = int(round(pts[b_idx][0])), int(round(pts[b_idx][1]))
                ax, ay = int(round(pts[a_idx][0])), int(round(pts[a_idx][1]))
                sides_ok = (
                    (land[by, bx] and not river_raw[by, bx])
                    and (land[ay, ax] and not river_raw[ay, ax])
                    and land[imy, imx]
                )
                if d_city >= 14.0 and sides_ok:
                    bridge_candidates.append((mx, my, round(ang, 1), rtype, len(run), idx))
            run = []

    # Roadside waystations / inns along long corridors
    if total_len >= 76:
        n_posts = 2 if total_len >= 205 else 1
        fracs = [0.34, 0.66] if n_posts == 2 else [0.5]
        for frac in fracs:
            target = total_len * frac
            k = int(np.searchsorted(cum, target))
            k = max(2, min(len(pts) - 3, k))
            px, py = pts[k]
            dx = pts[k + 2][0] - pts[k - 2][0]
            dy = pts[k + 2][1] - pts[k - 2][1]
            norm = max(1e-6, math.hypot(dx, dy))
            nx, ny = -dy / norm, dx / norm
            chosen = None
            for sign in (1, -1):
                cx = round(px + nx * 4.5 * sign, 1)
                cy = round(py + ny * 4.5 * sign, 1)
                ix, iy = int(round(cx)), int(round(cy))
                if 0 <= ix < w and 0 <= iy < h and shore[iy, ix] >= 2.2 and not river_raw[iy, ix]:
                    if float(np.hypot(city_pts[:, 0] - cx, city_pts[:, 1] - cy).min()) >= 26.0:
                        chosen = (cx, cy)
                        break
            if chosen:
                cx, cy = chosen
                if biome == 'desert':
                    style = 'desert'
                elif cx >= 1380:
                    style = 'east'
                elif cx < 685 and cy < 530:
                    style = 'west'
                else:
                    style = 'desert'
                post_candidates.append((cx, cy, style, rtype, idx))

# Deduplicate bridges (>= 18 world px apart)
bridges = []
for br in sorted(bridge_candidates, key=lambda x: (0 if x[3] == 'main' else 1, -x[4])):
    if all(math.hypot(br[0] - k[0], br[1] - k[1]) >= 18.0 for k in bridges):
        bridges.append([br[0], br[1], br[2], br[3], br[5]])

# Deduplicate waystations (>= 34 world px apart and >= 16 px from bridges)
posts = []
for ws in sorted(post_candidates, key=lambda x: (0 if x[3] == 'main' else 1, x[4])):
    if all(math.hypot(ws[0] - br[0], ws[1] - br[1]) >= 16.0 for br in bridges):
        if all(math.hypot(ws[0] - k[0], ws[1] - k[1]) >= 34.0 for k in posts):
            posts.append([ws[0], ws[1], ws[2], ws[3], ws[4]])

assert len(biomes) == len(roads) == len(lengths)

for x, y, *_ in bridges:
    assert land[int(round(y)), int(round(x))], f'Bridge off land: {(x, y)}'
for x, y, *_ in posts:
    assert land[int(round(y)), int(round(x))], f'Waystation off land: {(x, y)}'

payload = {
    'biomes': biomes,
    'lengths': lengths,
    'bridges': bridges,
    'posts': posts,
}
(OUT / 'road-details.json').write_text(
    json.dumps(payload, ensure_ascii=False, separators=(',', ':')),
    encoding='utf8',
)
print(
    'road-details built:',
    Counter(biomes),
    f'bridges={len(bridges)}',
    f'posts={len(posts)}',
    Counter(p[2] for p in posts),
)

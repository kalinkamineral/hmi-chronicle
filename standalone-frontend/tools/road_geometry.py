"""Shared coastline, land costs and SVG geometry for the two travel overlays."""
import heapq
from math import ceil, dist, hypot
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

TOOLS = Path(__file__).resolve().parent
land = np.asarray(Image.open(TOOLS / 'land.png'), dtype=bool)
h, w = land.shape
shore = ndi.distance_transform_edt(land)
# A light, low-frequency travel cost avoids ruler-straight roads in wide plains.
noise = ndi.zoom(np.random.default_rng(867).random((86, 186)), (h / 86, w / 186), order=3)
land_cost = 1.0 + .38 * np.clip(noise, 0, 1) + .65 * np.maximum(0, 1 - shore / 4)
land_cost[~land] = np.inf
basins, _ = ndi.label(~land)
# This crop separates the open oceans and enclosed seas. Ignore tiny lakes.
coasts = [ndi.distance_transform_edt(basins != k, return_indices=True)
          for k, size in enumerate(np.bincount(basins.ravel())) if k and size > 1000]
sea_cost = np.where(land, np.inf, 1. + .32 * np.maximum(0, 1 - ndi.distance_transform_edt(~land) / 5))
steps = [(dx, dy, hypot(dx, dy)) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy]


def trace(guide, sea, cost_map=land_cost):
    """Follow the original corridor, finding gentle detours around coastlines."""
    (sx, sy), (tx, ty) = guide[0], guide[-1]
    pad = 48
    left = max(0, min(p[0] for p in guide) - pad)
    top = max(0, min(p[1] for p in guide) - pad)
    right = min(w, max(p[0] for p in guide) + pad)
    bottom = min(h, max(p[1] for p in guide) + pad)
    cost = (sea_cost if sea else cost_map)[top:bottom, left:right].copy()
    line = Image.new('L', (right-left, bottom-top), 1)
    ImageDraw.Draw(line).line([(x-left,y-top) for x,y in guide],fill=0)
    cost += ndi.distance_transform_edt(line) * (.022 if sea else .013)
    cost = cost.tolist()
    queue = [(0, 0, sx, sy)]
    best = {(sx, sy): 0}
    prev = {}
    while queue:
        _, g, x, y = heapq.heappop(queue)
        if g > best[x, y]:
            continue
        if (x, y) == (tx, ty):
            path = [(x, y)]
            while path[-1] != (sx, sy):
                path.append(prev[path[-1]])
            return np.array(path[::-1], dtype=float)
        for dx, dy, length in steps:
            u, v = x + dx, y + dy
            if not (left <= u < right and top <= v < bottom):
                continue
            if dx and dy and (land[y,u] == sea or land[v,x] == sea):
                continue
            ng = g + length * cost[v-top][u-left]
            if ng < best.get((u,v), float('inf')):
                best[u,v] = ng
                prev[u,v] = (x,y)
                heapq.heappush(queue, (ng + hypot(tx-u, ty-v), ng, u, v))
    raise ValueError(f'No path along {guide}')


def on_surface(points, sea, dense=False):
    # The small ferries graze diagonal corners. Test a narrow margin round the
    # water line as well as its centre before rounding the control points.
    offsets = [(0, 0)]
    if dense and sea:
        offsets += [(.04, .04), (.04, -.04), (-.04, .04), (-.04, -.04)]
    for offset in offsets:
        x, y = np.rint(points + offset).astype(int).T
        if (land[y, x] == sea).any():
            return False
    return True


def simplify(p, sea, dense=False):
    if len(p) <= 2:
        return [p[0], p[-1]]
    dx, dy = p[-1] - p[0]
    error = abs((p-p[0]) @ np.array([-dy,dx])) / hypot(dx,dy)
    i = int(error.argmax())
    if error[i] <= (3.4 if sea else 1.85):
        if on_surface(np.linspace(p[0], p[-1], (180 if dense else 6)*len(p)), sea, dense):
            return [p[0], p[-1]]
        i = len(p)//2
    return simplify(p[:i+1], sea, dense)[:-1] + simplify(p[i:], sea, dense)


def fmt(pt):
    return ','.join(f'{v:g}' for v in pt)


def curve(points, sea, dense=False):
    # Give long open stretches a slight bow, unless it would cut the coast.
    bowed = len(points) == 2 and dist(*points) > 24
    if bowed:
        a, b = points
        dx, dy = b-a
        amount = min(9 if sea else 5, dist(a,b)*.095)
        control = (a+b)/2 + np.array([-dy,dx])*amount/dist(a,b)
        points = [a, control.round(2), b]
    parts = ['M'+fmt(points[0])]
    start = points[0]
    for i, control in enumerate(points[1:-1], 1):
        end = (control + points[i+1]) / 2 if i < len(points)-2 else points[-1]
        # Reduce the rounding radius at tight turns instead of cutting bays.
        t = np.linspace(0,1,ceil((180 if dense else 10)*(dist(start,control)+dist(control,end)))+1)[:,None]
        for radius in ([1] if bowed else [1, .5, .25, .125]):
            u = control + (start-control)*radius
            v = control + (end-control)*radius
            if on_surface((1-t)**2*u + 2*t*(1-t)*control + t*t*v, sea, dense):
                if radius != 1:
                    parts.append('L'+fmt(u))
                parts.append('Q'+fmt(control)+' '+fmt(v))
                if radius != 1:
                    parts.append('L'+fmt(end))
                break
        else:
            if not bowed:
                parts.append('L'+fmt(control))
            parts.append('L'+fmt(end))
        start = end
    if len(points)==2:
        parts.append('L'+fmt(points[-1]))
    return ''.join(parts)

"""Build the independent travel overlay. Routes here do not modify game movement."""
from collections import Counter, defaultdict
import heapq
import json
from math import ceil, dist, hypot
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

TOOLS = Path(__file__).resolve().parent
OUT = TOOLS.parent / 'public/assets/duchies'
MAP = TOOLS.parents[1] / 'output/map-only/data'


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


atlas = load(MAP / 'atlas-bundle.json')
all_old = load(MAP / 'map-layers.json')['cities']
site_info = load(MAP / 'site-info.json')
# A camp sprite alone isn't proof of a camp: Kyiv and Novgorod are cities.
original = [c for c in all_old if site_info[c['siteId']]['kind'] not in ('游牧营地', '部落寨堡')]
extra = load(OUT / 'settlements.json')
new = [c for c in extra['cities'] if extra['info'][c['siteId']]['kind'] in ('城市', '城堡')]
nodes = {c['city']: c for c in original + new}
assert len(nodes) == len(original) + len(new)
old_names = {c['key']: c['city'] for c in all_old}
xy = {name: tuple(c['xy']) for name, c in nodes.items()}

# Pass through towns already close to the route instead of drawing parallel spurs.
# These are visual junctions; the original connections still exist in the game.
via = {
    ('太原', '沈阳'): ['蓟'], ('长安', '成都'): ['南郑', '盐亭'], ('彭城', '江都'): ['天长'],
    ('开封', '魔都·华亭'): ['天长', '江宁'],
    ('广州', '升龙'): ['如和'], ('开城', '河东'): ['报令'], ('升龙', '禄兀'): ['布政'],
    ('曲女城', '大光'): ['须乔那', '霜底补罗'], ('安卡拉', '安条克'): ['摩基苏斯'],
    ('基辅', '君士坦丁堡'): ['曼加利亚'], ('亚历山大', '阿克苏姆'): ['图姆布斯'],
    ('巴塞罗那', '科尔多瓦'): ['瓦伦西亚'], ('布拉格', '维也纳'): ['克罗梅日什'],
    ('皮兰', '塞萨洛尼基'): ['里耶卡', '泽蒙'], ('木尔坦', '邬阇衍那'): ['颇罗伐地迦'],
    ('拉合尔', '曲女城'): ['婆雷利'],
    ('里昂', '威尼斯'): ['米兰'],
}
# Already covered by the same trunk through a stop. Do not ink a second line.
overlaps = {('金城', '长安'), ('米兰', '威尼斯'), ('大不里士', '安卡拉'),
            ('巴勒莫', '巴里'), ('博多', '平安京'), ('南郑', '长安'), ('南郑', '成都')}
# Hand-picked corridors by visible atlas names. Not claims of historical roads.
branches = [
    '灵武 天德 太原', '蓟 元城 开封', '元城 即墨', '江陵 辰溪 长沙',
    '由理 平安京', '布政 阇耶浮弥 禄兀', '阇耶浮弥 占森 梅纳拉',
    '拉合尔 阿摩丽湿伐罗 列城', '婆雷利 阿利母罗', '须乔那 东光城 霜底补罗',
    '霜底补罗 羯陵伽那揭罗 尼罗耆厘 朱罗', '木尔坦 尼轮 须门那', '尼轮 赛恩德格',
    '邬阇衍那 乔伊利伽剌诃 门德拉 须乔那', '乔伊利伽剌诃 毗陀罗 瞿罗军荼 尼罗耆厘',
    '塞巴斯托波利斯 摩基苏斯', '大不里士 贝尔克里 奥尔蒂西 塞巴斯托波利斯',
    '奥尔蒂西 巴兰贾尔', '阿克苏姆 阿巴萨', '突尼斯 阿斯克达尔',
    '维也纳 米什科尔茨 肯普隆格 曼加利亚', '米什科尔茨 泽蒙', '泽蒙 肯普隆格',
    '塞萨洛尼基 沃尼察 雅典', '布里斯托尔 马汉莱斯', '鲁昂 罗昂', '科隆 阿平厄丹 汉堡',
    '科尔多瓦 圣塔伦 奥比杜什 帕伦西亚 阿拉瓦 巴塞罗那', '帕伦西亚 比利亚维西奥萨',
    '帕伦西亚 瓦伦西亚',
]
ferries = [
    '晋江 马尼拉 帕帕', '梅纳拉 八剌惕', '雅典 耶拉派特拉 亚历山大',
    '安条克 利弥索尔', '热那亚 卡尔维 罗马', '曼加利亚 海尔索尼索斯',
]
# Ports with coasts on opposite sides of an island need directional landings.
landings = {('平安京', '佐渡'): (2033,475), ('八剌惕', '梅纳拉'): (1609,1000),
            ('汉堡', '卑尔根'): (369,162)}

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


def trace(guide, sea):
    """Follow the original corridor, finding gentle detours around coastlines."""
    (sx, sy), (tx, ty) = guide[0], guide[-1]
    pad = 48
    left = max(0, min(p[0] for p in guide) - pad)
    top = max(0, min(p[1] for p in guide) - pad)
    right = min(w, max(p[0] for p in guide) + pad)
    bottom = min(h, max(p[1] for p in guide) + pad)
    cost = (sea_cost if sea else land_cost)[top:bottom, left:right].copy()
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


def on_surface(points, sea):
    x, y = np.rint(points).astype(int).T
    return (land[y,x] != sea).all()


def simplify(p, sea):
    if len(p) <= 2:
        return [p[0], p[-1]]
    dx, dy = p[-1] - p[0]
    error = abs((p-p[0]) @ np.array([-dy,dx])) / hypot(dx,dy)
    i = int(error.argmax())
    if error[i] <= (3.4 if sea else 1.85):
        if on_surface(np.linspace(p[0], p[-1], 6*len(p)), sea):
            return [p[0], p[-1]]
        i = len(p)//2
    return simplify(p[:i+1], sea)[:-1] + simplify(p[i:], sea)


def fmt(pt):
    return ','.join(f'{v:g}' for v in pt)


def curve(points, sea):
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
        t = np.linspace(0,1,ceil(10*(dist(start,control)+dist(control,end)))+1)[:,None]
        for radius in ([1] if bowed else [1, .5, .25, .125]):
            u = control + (start-control)*radius
            v = control + (end-control)*radius
            if on_surface((1-t)**2*u + 2*t*(1-t)*control + t*t*v, sea):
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


roads = []
seen = set()
neighbors = defaultdict(set)


def connect(a, b, mode, tier, guide=None):
    edge = frozenset((a,b))
    assert edge not in seen and a != b, (a,b)
    seen.add(edge)
    neighbors[a].add(b)
    neighbors[b].add(a)
    sea = mode == 'sea'
    guide = guide or [xy[a],xy[b]]
    if sea:
        # Connect inland pins to the nearest shared sea, not the opposite side
        # of an island. Only the two short port approaches may touch land.
        ends = [xy[a][::-1], xy[b][::-1]]
        _, index = min(coasts, key=lambda coast: sum(coast[0][p] for p in ends))
        start, end = [tuple(index[:, y, x][::-1].tolist()) for y,x in ends]
        start, end = landings.get((a,b), start), landings.get((b,a), end)
        guide = [start, *guide[1:-1], end]
    line = curve(simplify(trace(guide, sea), sea), sea)
    if sea:
        # The raster closes the Dardanelles. Leave a small gap in the dashes
        # across the land bridge and resume in the Sea of Marmara.
        if (a,b) == ('雅典','君士坦丁堡'):
            line += 'M607,390Q618,386 624,384L632,382'
        line = 'M'+fmt(xy[a])+'L'+line[1:]+'L'+fmt(xy[b])
    roads.append([nodes[a]['siteId'], nodes[b]['siteId'], 'sea' if sea else tier, line])


def corridor(names, mode, tier):
    for a,b in zip(names,names[1:]):
        connect(a,b,mode,tier)


for tier, links in [('main',atlas['links']), ('branch',atlas['byways']['links'])]:
    for start, end, mode, guide in links:
        a, b = old_names[start], old_names[end]
        if a not in nodes or b not in nodes or (a,b) in overlaps:
            continue
        if (a,b) in via:
            corridor([a, *via.pop((a,b)), b], mode, tier)
        else:
            connect(a,b,mode,tier,guide)
assert not via, via
connect('大不里士', '摩基苏斯', 'land', 'main')
for chain in branches:
    corridor(chain.split(), 'land','branch')
for chain in ferries:
    corridor(chain.split(), 'sea','branch')
visited = set()
stack = ['瓜州']
while stack:
    node = stack.pop()
    if node not in visited:
        visited.add(node)
        stack.extend(neighbors[node]-visited)
assert visited == set(nodes), set(nodes)-visited
print(len(visited),'connected cities;',len(new),'added;',len(extra['cities'])-len(new),'excluded;',Counter(r[2] for r in roads))
(OUT / 'roads.json').write_text(json.dumps(roads, separators=(',',':')),encoding='utf8')

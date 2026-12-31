"""Build the independent travel overlay. Routes here do not modify game movement."""
from collections import Counter, defaultdict
import json
from pathlib import Path

from road_geometry import coasts, curve, fmt, simplify, trace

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
    ('太原', '沈阳'): ['蓟'], ('长安', '成都'): ['南郑', '阆中'],
    ('开封', '魔都·华亭'): ['寿春', '江宁'], ('江宁', '南昌'): ['宣城', '鄱阳'],
    ('南昌', '晋江'): ['建安'], ('晋江', '广州'): ['海阳'], ('长沙', '广州'): ['衡阳'],
    ('成都', '奉节'): ['渝州'], ('升龙', '大理'): ['通海', '拓东'],
    ('广州', '升龙'): ['如和'], ('开城', '河东'): ['报令'], ('升龙', '禄兀'): ['乂安', '布政'],
    ('曲女城', '大光'): ['须乔那', '霜底补罗'], ('安卡拉', '安条克'): ['摩基苏斯'],
    ('基辅', '君士坦丁堡'): ['曼加利亚'], ('亚历山大', '阿克苏姆'): ['图姆布斯'],
    ('巴塞罗那', '科尔多瓦'): ['瓦伦西亚'],
    ('皮兰', '塞萨洛尼基'): ['泽蒙'], ('木尔坦', '邬阇衍那'): ['颇罗伐地迦'],
    ('拉合尔', '曲女城'): ['婆雷利'],
    ('里昂', '威尼斯'): ['米兰'],
}
# Already covered by the same trunk through a stop. Do not ink a second line.
overlaps = {('金城', '长安'), ('米兰', '威尼斯'), ('大不里士', '安卡拉'),
            ('巴勒莫', '巴里'), ('博多', '平安京'), ('南郑', '长安'), ('南郑', '成都')}
# Hand-picked corridors by visible atlas names. Not claims of historical roads.
branches = [
    '灵武 天德 太原', '蓟 元城 开封', '元城 即墨', '江陵 辰溪 长沙',
    '钱塘 会稽 临海 福州', '建安 福州', '南昌 虔州 广州',
    '江夏 巴陵 长沙', '衡阳 零陵 临桂 苍梧 广州',
    '阆中 渝州', '成都 龙游 拓东',
    '由理 平安京', '布政 阇耶浮弥 禄兀', '阇耶浮弥 占森 梅纳拉',
    '拉合尔 阿摩丽湿伐罗 列城', '须乔那 东光城 霜底补罗',
    '霜底补罗 羯陵伽那揭罗 尼罗耆厘 朱罗', '木尔坦 尼轮 须门那', '尼轮 赛恩德格',
    '邬阇衍那 乔伊利伽剌诃 门德拉 须乔那', '乔伊利伽剌诃 瞿罗军荼 尼罗耆厘',
    '大不里士 贝尔克里 奥尔蒂西',
    '奥尔蒂西 巴兰贾尔', '阿克苏姆 阿巴萨', '突尼斯 阿斯克达尔',
    '维也纳 米什科尔茨 肯普隆格 曼加利亚', '米什科尔茨 泽蒙', '泽蒙 肯普隆格',
    '塞萨洛尼基 沃尼察 雅典', '鲁昂 罗昂', '科隆 阿平厄丹 汉堡',
    '科尔多瓦 圣塔伦 帕伦西亚 巴塞罗那',
    '帕伦西亚 瓦伦西亚',
]
ferries = [
    '湛江 舍城', '晋江 马尼拉 帕帕', '梅纳拉 八剌惕', '雅典 耶拉派特拉 亚历山大',
    '安条克 利弥索尔', '热那亚 卡尔维 罗马', '曼加利亚 海尔索尼索斯',
]
# Ports with coasts on opposite sides of an island need directional landings.
landings = {('平安京', '佐渡'): (2033,475), ('八剌惕', '梅纳拉'): (1609,1000),
            ('汉堡', '卑尔根'): (369,162)}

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

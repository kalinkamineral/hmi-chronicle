"""Join projected town markers to the travel atlas without creating save sites."""
import csv
import json
from collections import Counter
from pathlib import Path


TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[1]
OUT = ROOT / 'standalone-frontend/public/assets/duchies'
MAP = ROOT / 'output/map-only'


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def rows(filename):
    with (TOOLS / filename).open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def write(name, data):
    (OUT / name).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf8')


# Visual bands select existing artwork only, never a government or owner.
def artwork(kind, x, y):
    east = x >= 1520 or (x >= 1380 and y < 530)
    west = x < 685 and y < 530
    style = 'east' if east else 'west' if west else 'middle'
    # One map symbol for a regional centre. Keep the actual holding in its card.
    if kind == 'tribal_holding':
        return style + '_town', 'tribe_grass'
    if kind in ('nomad_holding', 'herder_holding'):
        return style + '_town', 'mpo_nomad_holding'
    fort = kind == 'castle_holding'
    sprite = style + ('_fort' if fort else '_town')
    prefix = 'castle_' if fort else 'city_'
    if east:
        art = 'tgp_' + prefix + ('japan' if x > 2000 else 'china')
        if y > 750 and not fort:
            art = 'tgp_tgp_city_se_asia'
    else:
        art = prefix + ('western' if west else 'india' if x > 1090 and y > 530 else 'mena')
    return sprite, art


types = {
    'city_holding': '城市', 'castle_holding': '城堡', 'tribal_holding': '部落聚落',
    'herder_holding': '牧民聚落', 'nomad_holding': '游牧营地',
}
layers = load(MAP / 'data/map-layers.json')
secondary_cfg = load(TOOLS / 'secondary-towns.json')
pruned = set(secondary_cfg['prune'])
gazetteer = secondary_cfg['gazetteer']
# The distributed repository has no private county tables. Keep their verified
# attribution and evidence separate from the projected coordinates and prose.
origins = {r['地产ID']: r for r in rows('settlement-origins.csv')}
towns = [(r['地产ID'], r['地名'], int(r['x']), int(r['y']), r['地产类型'])
         for r in rows('kingdom-towns.csv') if r['地产类型'] != 'none' and r['地产ID'] not in pruned]
for item in secondary_cfg['additions']:
    towns.append((item['id'], item['name'], *item['xy'], item['kind']))
markers, info = [], {}
for code, name, x, y, kind in towns:
    source = origins[code]
    area = source['地区']
    group = source['推定归属']
    sprite, art = artwork(kind, x, y)
    image = 'assets/holdings/' + art + '.webp'
    assert (MAP / image).is_file() and (MAP / layers['sprites'][sprite]).is_file()
    gaz = gazetteer[code]
    # Inferred groups are not the map's authoritative 'realm' field.
    markers.append(dict(siteId=code, key=code, city=name, xy=[x, y], atlasGroup=area,
                        sprite=sprite, flagColor=source['旗色']))
    info[code] = dict(art=image, style=types[kind], kind=types[kind], area=area, inferred=group,
                      macro=gaz['macro'], note=gaz['note'])
    if source['依据']:
        info[code]['record'] = [source['依据'], source['记录']]

assert len(info) == len(markers) == 123
assert set(info) == set(gazetteer) == set(origins)
assert not set(info).intersection(c['siteId'] for c in layers['cities'])
write('settlements.json', dict(cities=markers, info=info))

print('Travel:', len(info), Counter(v['kind'] for v in info.values()))

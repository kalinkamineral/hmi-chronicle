"""Join kingdom markers to the travel atlas without creating save sites."""
import csv
import json
from collections import Counter
from pathlib import Path
from realm_map import ALIASES, COLORS, local_branch

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'standalone-frontend/public/assets/duchies'
MAP = ROOT / 'output/map-only'


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def rows(filename):
    with (ROOT / 'notes/867图册' / filename).open(encoding='utf-8-sig', newline='') as f:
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
kingdoms = load(OUT / 'kingdoms.json')
places = {r['地产ID']: r for r in rows('全部地点.csv')}
counties = {r['伯爵领ID']: r for r in rows('伯爵领总表.csv')}
secondary_cfg = load(Path(__file__).resolve().parent / 'secondary-towns.json')
pruned = set(secondary_cfg['prune'])
gazetteer = secondary_cfg['gazetteer']
towns = [k['town'] for k in kingdoms.values() if 'town' in k and k['town'][5] != 'none' and k['town'][0] not in pruned]
for item in secondary_cfg['additions']:
    towns.append([item['id'], item['name'], item['xy'][0], item['xy'][1], item['county'], item['kind']])
colors = {**COLORS, **{c['realm']: c['flagColor'] for c in layers['cities']}}
# Regional evidence for split links, without asserting a specific local officer.
# 元和郡县图志 4, 30 and 韩国民族文化大百科事典 中原京 (E0053884).
regional = {
    'b_cirlxj_shanyu': '唐', 'b_chenxi': '唐', 'b_Goryeo_Gyeongsang_Boryeong': '新罗',
    'b_hengyang_1': '唐', 'b_longyou': '唐',
}
markers, info = [], {}
for code, name, x, y, county, kind in towns:
    r = places[code]
    assert (county, kind) == (r['伯爵领ID'], r['地产类型'])
    assert name in (r['地名'], r['伯爵领'].split('〔')[0])
    area = ' · '.join(dict.fromkeys(r[k].split('〔')[0] for k in ('法理王国', '法理公爵领', '伯爵领')))
    title = r['推定上层组']
    group = ALIASES.get(counties[county]['组ID'], '')
    if not group and not title.startswith('待核') and ' / ' not in title:
        group = title.split('〔')[0]
    evidence = ''
    if not group:
        group = local_branch(counties[county])
        if code in regional:
            group = regional[code]
            evidence = '地域推定'
        elif group:
            evidence = '兼领支系'
        else:
            # Keep the county's local link even when there is no verified superior.
            local = counties[county]['原始liege'].split('〔')[0]
            evidence = '旧上级记录'
            record = local + '（待考）'
    sprite, art = artwork(kind, x, y)
    image = 'assets/holdings/' + art + '.webp'
    assert (MAP / image).is_file() and (MAP / layers['sprites'][sprite]).is_file()
    gaz = gazetteer[code]
    # Inferred groups are not the map's authoritative 'realm' field.
    markers.append(dict(siteId=code, key=code, city=name, xy=[x, y], atlasGroup=area,
                        sprite=sprite, flagColor=colors.get(group, '#a18c67')))
    info[code] = dict(art=image, style=types[kind], kind=types[kind], area=area, inferred=group,
                      macro=gaz['macro'], note=gaz['note'])
    if evidence: info[code]['record'] = [evidence, group or record]

assert len(info) == len(markers) == 123
assert set(info) == set(gazetteer)
assert not set(info).intersection(c['siteId'] for c in layers['cities'])
write('settlements.json', dict(cities=markers, info=info))

print('Travel:', len(info), Counter(v['kind'] for v in info.values()))

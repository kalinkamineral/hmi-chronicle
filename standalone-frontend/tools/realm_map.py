"""An 867 influence overview, not a save editor. Reuse the two existing map scales."""
from collections import Counter, defaultdict
import json
import numpy as np
from scipy import ndimage as ndi
from PIL import ImageColor

# Multi-title groups with an established in-scenario name. Do not select the
# first title in an unresolved joint holding or treat a holder's name as a realm.
ALIASES = {'han_3641':'唐', '90104':'西法兰克', '90107':'东法兰克', '247131':'后藏', '40605':'诺夫哥罗德'}
COLORS = {'唐':'#ce6254', '归义军':'#efbd4c', '鄯州':'#b98964', '日本':'#698bc9', '渤海':'#81ad70',
          '新罗':'#55b6af', '契丹':'#d39b66', '大理':'#8caa57', '吐谷浑':'#67b6ae', '安多':'#76a6cc',
          '黠戛斯汗国':'#8caf8e','准噶尔':'#62bbba', '西法兰克':'#618ac4', '东法兰克':'#9478b9',
          '意大利':'#69a0bd', '拜占庭帝国':'#a575b2', '阿拉伯帝国':'#579f82', '可萨利亚':'#d59b72',
          '埃及':'#dfad4e','威塞克斯':'#c96b58','洛塔林吉亚':'#d59063','保加利亚':'#aabb76'}


def majority(items):
    if not items:return ''
    name,count=Counter(items).most_common(1)[0]
    return name if count*2>len(items) else ''


def paint_realms(out, rows, regions, duchies, kingdom_ids, full, polygons, pole, palette):
    counties={r['伯爵领ID']:r for r in rows('伯爵领总表.csv')}
    # Use only already identified factions for a chain ending at a pending title.
    chain={'新罗〔k_silla〕':'新罗','威塞克斯〔d_somerset〕':'威塞克斯'}
    city_colors={p[4]:p[5] for r in regions.values() for _,_,ss in r['counties'] for p in ss if len(p)>2}
    claims={};reason={}
    for i,rec in regions.items():
        sites=[];known=[];linked=[]
        for _,code,points in rec['counties']:
            sites += [p[4] for p in points if len(p)>2]
            row=counties[code]; title=row['推定上层组'];gid=row['组ID']
            if gid.startswith('待核:'):
                end=row['持有人归并链'].split(' → ')[-1]
                if end in chain:linked.append(chain[end])
            elif gid in ALIASES:known.append(ALIASES[gid])
            elif ' / ' not in title:known.append(title.split('〔')[0])
            else:
                # Joint title: use the local branch only if it is in the recorded chain.
                match=[t for t in title.split(' / ') if t in row['持有人归并链'].split(' → ')]
                if len(match)==1:known.append(match[0].split('〔')[0])
        # A divided city vote never transfers the whole district to one party.
        if sites:
            name=majority(sites);source='城市' if name else '多方'
        elif known:
            name=majority(known+linked);source='图册推定' if name else '多方'
        else:
            name=majority(linked);source='归并链推定' if name else '待核'
        claims[i]=name;reason[i]=source
    assert {claims[i] for i,r in regions.items() if r['id'] in ('d_guasha','d_gansu')}=={'归义军'}
    assert claims[duchies[498,1694]]=='唐'
    # Extend colors through empty pixels only within the SAME kingdom. This
    # includes isolated offshore pixels already assigned by the wide lens.
    grid=duchies.copy()
    for k,box in enumerate(ndi.find_objects(full),1):
        if box is None:continue
        mask=full[box]==k;blank=mask&(duchies[box]==0)
        idx=ndi.distance_transform_edt(~mask|(duchies[box]==0),return_distances=False,return_indices=True)
        grid[box][blank]=duchies[box][tuple(idx[:,blank])]
    assert np.array_equal(kingdom_ids[grid],full)
    # One dynamic zone for each duchy with cities; static districts with the
    # same attribution may be merged. Kingdom selection remains independent.
    keys={};zones={};mapping=np.zeros(len(kingdom_ids),dtype=int)
    for i,r in regions.items():
        ids=[p[0] for _,_,ss in r['counties'] for p in ss]
        key=('city',i) if ids else ('static',claims[i],kingdom_ids[i])
        z=keys.setdefault(key,len(keys)+1);mapping[i]=z
        zone=zones.setdefault(z,dict(name=claims[i],members=[],sites=ids))
        zone['members'].append(str(i))
    canvas=mapping[grid]
    # Store shared border arcs once. The viewer redraws only borders whose two
    # owners differ, even after an in-session realm override.
    arcs=[];shapes=polygons(canvas,arcs)
    for z,item in zones.items():
        item['path']=shapes[z]
        if item['sites']:item['pole']=regions[int(item['members'][0])]['center']
    names=sorted(set(claims.values())-{''});keys={n:i+1 for i,n in enumerate(names)}
    lut=np.zeros(len(zones)+1,dtype=int)
    for z,r in zones.items():lut[z]=keys.get(r['name'],0)
    field=lut[canvas];neighbors=defaultdict(set)
    for l,r,_ in arcs:
        a,b=int(lut[l]),int(lut[r])
        if a*b and a!=b:neighbors[a].add(b);neighbors[b].add(a)
    def tint(color):
        return '#'+''.join(f'{round(x*.64+paper*.36):02x}' for x,paper in zip(ImageColor.getrgb(color),(255,241,207)))
    colors={n:tint(c) for n,c in city_colors.items()};colors.update(COLORS)
    def rgb(hex):return np.array(ImageColor.getrgb(hex))
    for i in sorted(neighbors,key=lambda j:(-len(neighbors[j]),j)) + list(range(1,len(names)+1)):
        name=names[i-1]
        if name in colors:continue
        used=[rgb(colors[names[v-1]]) for v in neighbors[i] if names[v-1] in colors]
        offset=i*5%len(palette)
        colors[name]=max(palette[offset:]+palette[:offset],key=lambda c:min([min(85,np.linalg.norm(rgb(c)-v)) for v in used],default=85))
    anchors={names[i-1]:pole(field,i,box) for i,box in enumerate(ndi.find_objects(field),1) if box}
    assert all(anchors[n] and colors[n] for n in names)
    print('Political overview:',len(names),'named groups;',dict(Counter(reason.values())), 'neutral land %',round(100*np.sum((field==0)&(grid>0))/np.sum(grid>0),1))
    (out/'realms.json').write_text(json.dumps(dict(colors=colors,anchors=anchors,zones=zones,borders=arcs,source=reason),ensure_ascii=False,separators=(',',':')),encoding='utf8')

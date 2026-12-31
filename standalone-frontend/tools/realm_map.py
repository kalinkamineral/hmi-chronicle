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


# Influence at the opening date only. Cross-check the low-level lieges against
# 新唐书 219 (拂涅 / 东平府) and the Aghlabid frontier at Ṭubna, not de jure maps.
REVIEW = {
    'd_BAL_dongpyeong': ('渤海', '《新唐书》卷二一九记渤海东平府领伊州。图册中伊州、鸡西的旧上级均为渤海，鸡西的归属沿用图册。'),
    'd_zab': ('阿非利加', '图卜纳是阿格拉布王朝在扎卜的防务重镇。图册中霍德纳、比斯克拉、比利兹马的旧上级均为阿非利加。'),
    'd_showa': ('', '图册四地同由尤斯图斯持有，旧上级拉瑟塔缺在位记录。肖瓦政权的起始年代约为896或897年，晚于开局。'),
    'd_fezzan': ('', '图册三地同由哈塔卜持有。哈塔卜家族在宰维莱建立独立政权始于918或919年，不能据此推断867年的上级。'),
    'd_air': ('', '图册两地同由依斯里持有。阿加德兹在十五至十六世纪兴盛，不能用后来的阿伊尔苏丹国推定九世纪的上级。'),
}


# The Tang history lists these prefectures, but the campaign's title chains
# stop locally. Keep those claims and show the discrepancy in the gazetteer.
PREFECTURES = {
    'd_BAL_anwon': '安远府领宁州', 'd_BAL_hoewon': '怀远府领达州',
    'd_BAL_yeojintang': '率宾、定理、安边三府', 'd_BAL_cheolli': '铁利府',
}


def local_branch(row):
    # A joint holding identifies a local title only along this county's own chain.
    chain = row['持有人归并链'].split(' → ')
    matches = [t for t in row['推定上层组'].split(' / ') if t in chain]
    return matches[0].split('〔')[0] if len(matches) == 1 else ''


def majority(items):
    if not items:return ''
    name,count=Counter(items).most_common(1)[0]
    return name if count*2>len(items) else ''


def paint_realms(out, rows, regions, duchies, kingdom_ids, full, polygons, pole, palette):
    counties={r['伯爵领ID']:r for r in rows('伯爵领总表.csv')}
    # Use only already identified factions for a chain ending at a pending title.
    chain={'新罗〔k_silla〕':'新罗','威塞克斯〔d_somerset〕':'威塞克斯'}
    city_colors={p[4]:p[5] for r in regions.values() for _,_,ss in r['counties'] for p in ss if len(p)>2}
    claims={};reason={};notes={}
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
                branch=local_branch(row)
                if branch:known.append(branch)
        # A divided city vote never transfers the whole district to one party.
        if sites:
            name=majority(sites);source='城市' if name else '多方'
        elif known:
            name=majority(known+linked);source='图册推定' if name else '多方'
        else:
            name=majority(linked);source='归并链推定' if name else '待核'
        district=[counties[code] for _,code,_ in rec['counties']]
        if source=='待核' and rec['id'] in REVIEW:
            name,notes[i]=REVIEW[rec['id']]
            source='史料互证' if name else '上级待考'
        elif source=='多方':
            holders={r['持有人ID'] for r in district}
            groups={r['组ID'] for r in district}
            if not sites and len(holders)==len(groups)==1 and all(local_branch(r) for r in district):
                # These are labels for personal unions, not invented independent states.
                name=('巴什基尔' if groups=={'302285'} else rec['name'])+'兼领'
                source='同人兼领'
                notes[i]='图册中'+'、'.join(r['伯爵领'] for r in district)+'同由'+district[0]['持有人'].split('〔')[0]+'持有。'
            elif sites:
                notes[i]='　'.join(p[1]+'属'+p[4] for _,_,ss in rec['counties'] for p in ss if len(p)>2)
            else:
                branches=defaultdict(list)
                for r in district:
                    branch=ALIASES.get(r['组ID']) or local_branch(r)
                    if not branch and not r['组ID'].startswith('待核') and ' / ' not in r['推定上层组']:
                        branch=r['推定上层组'].split('〔')[0]
                    branches[branch or '上级待考'].append(r['伯爵领'])
                notes[i]='　'.join('、'.join(parts)+('' if parts==[label] else '（'+label+'）') for label,parts in branches.items())
        if rec['id'] in PREFECTURES:
            notes[i]='《新唐书》卷二一九记渤海有'+PREFECTURES[rec['id']]+'。开局图册的多数归并链止于地方头衔，图上沿用当地称谓。'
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
        key=('city',i) if ids or not claims[i] else ('static',claims[i],kingdom_ids[i])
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
    (out/'realms.json').write_text(json.dumps(dict(colors=colors,anchors=anchors,zones=zones,borders=arcs,source=reason,notes=notes),ensure_ascii=False,separators=(',',':')),encoding='utf8')

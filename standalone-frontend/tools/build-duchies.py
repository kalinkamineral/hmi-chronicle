"""Build the independent viewer's de jure layer from the project atlas only.
Run with Python, Pillow, numpy, scipy. No game installation or save files needed.
"""
from pathlib import Path
import csv
import json
import re
from collections import defaultdict
import numpy as np
from scipy import ndimage as ndi
from PIL import Image, ImageColor

ROOT = Path(__file__).resolve().parents[2]
PLATE = ROOT / 'notes/867旧大陆'
ATLAS = ROOT / 'notes/867图册'
MAP = ROOT / 'output/map-only'
OUT = ROOT / 'standalone-frontend/public/assets/duchies'
OUT.mkdir(exist_ok=True, parents=True)


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def rows(name):
    with (ATLAS / name).open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


cities = read(MAP / 'data/map-layers.json')['cities']
points = read(MAP / 'data/atlas-bundle.json')
points = {**points['points'], **points['byways']['points']}
anchors = read(PLATE / '行旅图·地标.json')
# Recover the old-world crop, rather than stretching the full 2624x2016 sheet.
offsets = {tuple(np.subtract(anchors[c['key']]['xy'], c['xy'])) for c in cities if c['key'] in anchors}
assert offsets == {(190, 250)}
x0, y0 = map(int, offsets.pop())
# Coast mask from scripts/atlas/old_world.crop()[250:1270,190:2400] >= 128. No relief.
land=Image.open(Path(__file__).with_name('land.png'))
w,h=land.size
assert (w, h) == (2210, 1020)
a = np.array(Image.open(PLATE / '分区编号.png').crop((x0, y0, x0+w, y0+h)))
labels = read(PLATE / '分区索引.json')
law = {r['伯爵领ID']: r['法理公爵领'] for r in rows('全部地点.csv')}
titles = {r['公爵领ID']:r for r in rows('按法理公爵领.csv')}
assert len(labels) == len(titles)+1 == 923 and len(law) == 3549
ids = {title:i for i,title in enumerate(labels)}
site_law = {s['id']:s['county'] for s in read(ROOT / 'notes/867据点底册.json')}
by_county = defaultdict(list)
misplaced = []
for city in cities:
    sid = city['siteId']
    county = points[city['key']]['county']
    assert site_law.get(sid, county) == county, sid
    i = ids[law[county]]
    x,y = city['xy']
    if i != a[y,x]:
        misplaced.append(city['city'])
    by_county[county].append([sid, city['city'], x, y, city['realm'], city['flagColor']])
for s in read(ROOT / 'notes/867据点底册.json'):
    if s['id'] not in {c['siteId'] for c in cities}:
        by_county[s['county']].append([s['id'], s['city']])

regions = {}
kingdoms = np.zeros(len(labels),np.int32)
king_names = sorted(set(r['王国'] for r in titles.values()))
for i,box in enumerate(ndi.find_objects(a),1):
    if not box:
        continue
    sy,sx = box
    mask = a[box]==i
    title_id = labels[i].split('〔')[-1].rstrip('〕')
    r = titles[title_id]
    kingdoms[i] = 1+king_names.index(r['王国'])
    # Interior pole of the largest connected component. Never label the sea between islands.
    cc,n = ndi.label(mask,np.ones((3,3)))
    largest = cc==np.argmax(np.bincount(cc.ravel())[1:])+1
    dist = ndi.distance_transform_edt(np.pad(largest,1))[1:-1,1:-1]
    cy,cx = ndi.center_of_mass(largest)
    yy,xx = np.indices(mask.shape)
    order = dist - .17*np.hypot(xx-cx,yy-cy)
    iy,ix = np.unravel_index(order.argmax(),mask.shape)
    assert largest[iy,ix]
    counties = []
    for name,key in re.findall(r'([^、〔]+)〔([^〕]+)〕',r['伯爵领']):
        assert law[key]==labels[i]
        counties.append([name,key,by_county[key]])
    assert len(counties)==int(r['县数']), title_id
    regions[i] = dict(id=title_id,name=r['公爵领'],kingdom=r['王国'].split('〔')[0],
        center=[int(ix)+sx.start,int(iy)+sy.start],area=int(largest.sum()),
        box=[sx.start,sy.start,sx.stop,sy.stop],counties=counties)

assert len(regions)==896
all_sites = [s for d in regions.values() for _,_,sites in d['counties'] for s in sites]
assert len(all_sites)==151 and sum(len(s)>2 for s in all_sites)==146
assert {s[0] for s in all_sites} >= site_law.keys()
assert regions[a[390,1489]]['id']=='d_guasha' and regions[a[498,1694]]['id']=='d_yongxing'
# Adjacent duchies use different mineral inks; no political ownership is inferred.
near=defaultdict(set)
for left,right in [(a[:,:-1],a[:,1:]),(a[:-1],a[1:])]:
    both=(left!=right)&(left>0)&(right>0)
    for pair in np.unique(left[both].astype(int)*1024+right[both]):
        i,j=divmod(int(pair),1024)
        near[i].add(j);near[j].add(i)
inks=['#80b7ad','#d89975','#b5bb83','#ab95b0','#d3b975','#8faac3','#c38182','#87ac82','#c4a790','#91bfbd']
colors=np.array([ImageColor.getrgb(c) for c in inks],dtype=np.float32)
choice={}
for i in sorted(regions,key=lambda i:(-len(near[i]),i)):
    used=[choice[k] for k in near[i] if k in choice]
    choices=[(i*7+j)%len(inks) for j in range(len(inks))]
    choice[i]=max(choices,key=lambda k:min([min(58,np.linalg.norm(colors[k]-colors[v])) for v in used],default=58))
# Trace both sides of each edge in the same integer lattice. Junctions are fixed;
# smoothing each shared vertex only once keeps adjacent borders coincident.
def polygons(labels,borders=None):
    gr = np.pad(labels,1)
    graph=defaultdict(set)
    sides=defaultdict(lambda:defaultdict(list))
    links=defaultdict(lambda:defaultdict(set))
    def add(u,v,left,right):
        if borders is not None and left and right:
            pair=tuple(sorted((int(left),int(right))))
            links[pair][u].add(v);links[pair][v].add(u)
        graph[u].add(v);graph[v].add(u)
        if left: sides[int(left)][u].append(v)
        if right: sides[int(right)][v].append(u)
    for y,x in zip(*np.where(gr[1:-1,:-1]!=gr[1:-1,1:])):
        y,x=int(y),int(x)
        add((x,y),(x,y+1),gr[y+1,x],gr[y+1,x+1])
    for y,x in zip(*np.where(gr[:-1,1:-1]!=gr[1:,1:-1])):
        y,x=int(y),int(x)
        add((x,y),(x+1,y),gr[y+1,x+1],gr[y,x+1])
    pos={p:p for p in graph}
    for _ in range(3):
        updated=pos.copy()
        for p,ns in graph.items():
            if len(ns)!=2 or p[0] in (0,w) or p[1] in (0,h):continue
            v,u=ns
            updated[p]=tuple(.5*pos[p][k]+.25*(pos[v][k]+pos[u][k]) for k in (0,1))
        pos=updated
    def fmt(x):return f'{x:.1f}'.removesuffix('.0')
    if borders is not None:
        for (i,j),edges in links.items():
            starts=[p for p,ns in edges.items() if len(ns)!=2]
            lines=[]
            while edges:
                start=starts.pop() if starts else next(iter(edges))
                if start not in edges:continue
                chain=[start];p=start
                while p in edges:
                    q=min(edges[p]); edges[p].remove(q); edges[q].remove(p)
                    if not edges[p]:del edges[p]
                    if not edges[q]:del edges[q]
                    chain.append(q);p=q
                lines.append('M'+' '.join(fmt(pos[p][0])+','+fmt(pos[p][1]) for p in chain))
            borders.append([i,j,''.join(lines)])
    def outline(edges):
        path=[]
        while edges:
            start=point=next(iter(edges));loop=[]
            while True:
                x,y=pos[point]
                loop.append((round(x,1),round(y,1)))
                ns=edges[point];prev=point;point=ns.pop()
                if not ns: del edges[prev]
                if point==start:break
            pts=[]
            for i,(x,y) in enumerate(loop):
                ax,ay=loop[i-1];bx,by=loop[(i+1)%len(loop)]
                if abs((x-ax)*(by-y)-(y-ay)*(bx-x))>.001:pts.append(fmt(x)+','+fmt(y))
            if len(pts)>=3:path.append('M'+' '.join(pts)+'Z')
        return ''.join(path)
    return {i:outline(edges) for i,edges in sides.items()}

paths=polygons(a)
assert all(paths[i] for i in regions)
# Build one compound silhouette for neutral land, then flat duchies and kingdom outlines.
shore=polygons(np.asarray(land,dtype='uint8'))[1]
upper=polygons(kingdoms[a])
svg=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" fill-rule="evenodd" stroke-linejoin="round">',
     '<rect width="100%" height="100%" fill="#35586a"/>',
     f'<path fill="#d5c9b0" stroke="#233744" stroke-width="1" d="{shore}"/>',
     '<g stroke="#574742" stroke-width="0.34">']
for i in regions:
    svg.append(f'<path data-n="{i}" fill="{inks[choice[i]]}" d="{paths[i]}"/>')
svg.append('</g>')
# The kingdom overview fills only the blank land of the original projection. Its
# expanded silhouettes are display geometry, never ownership or settlement data.
base=kingdoms[a]
land=np.asarray(land,dtype=bool)
assert not np.any(base[~land])
missing=land & (base==0)
# Preserve the actual coast and original cells. Smooth only in the blank belt;
# prioritise continuous land over a closer neighbour across open water.
parts,nparts=ndi.label(land,np.ones((3,3)))
full=base.copy()
for part,box in enumerate(ndi.find_objects(parts),1):
    domain=parts[box]==part
    needs=domain & missing[box]
    if not needs.any() or not (domain & (base[box]!=0)).any():continue
    indices=ndi.distance_transform_edt(~domain | (base[box]==0),return_distances=False,return_indices=True)
    full[box][needs]=base[box][tuple(indices[:,needs])]
# Offshore islets without a single administrative pixel use the nearest coast ink.
empty=land & (full==0)
indices=ndi.distance_transform_edt(full==0,return_distances=False,return_indices=True)
full[empty]=full[tuple(indices[:,empty])]
# Round the ragged bisectors in deserts; do not touch known borders or seas.
weight=np.zeros_like(full,dtype=float)
for i,box in enumerate(ndi.find_objects(full),1):
    if not box:continue
    window=tuple(slice(max(0,b.start-14),b.stop+14) for b in box)
    votes=ndi.gaussian_filter((full[window]==i).astype(float),3.5)
    wins=missing[window] & (votes>weight[window]);weight[window][wins]=votes[wins]
    base[window][wins]=i
assert np.array_equal(base!=0,land) and np.array_equal(base[a!=0],kingdoms[a[a!=0]])
full=base
base=kingdoms[a]
wide=polygons(full)
assert set(upper)==set(wide) and len(upper)==207
# Distinct neighbouring colors, with names keyed to the legal regions, not rulers.
palette=['#70b5ad','#d89a74','#a8be78','#b49ac1','#dfbc72','#82aed0','#d98983','#7fb78b','#c999ac','#8dbdc7','#c6ad8c','#9eabd0','#d4ce86','#7eae9d']
fixed={'河西':'#e5b253','关内':'#d57f69','河南':'#dcab79','渤海':'#81af80','大和':'#869fd1','新罗':'#77b9b1','卫':'#a395c9','法兰西':'#86abc9','英格兰':'#cf8380','埃及':'#dfbb75','美索不达米亚':'#7ab798'}
nearby=defaultdict(set)
for left,right in [(full[:,:-1],full[:,1:]),(full[:-1],full[1:])]:
    valid=(left!=right)&(left>0)&(right>0)
    for key in np.unique(left[valid]*1024+right[valid]):
        i,j=divmod(int(key),1024);nearby[i].add(j);nearby[j].add(i)
def name_of(i):return king_names[i-1].split('〔')[0]
paints={i:fixed[name_of(i)] for i in wide if name_of(i) in fixed}
rgb={c:np.array(ImageColor.getrgb(c)) for c in set(palette+list(fixed.values()))}
for i in sorted(wide,key=lambda i:(-len(nearby[i]),i)):
    if i in paints:continue
    inks_near=[rgb[paints[k]] for k in nearby[i] if k in paints]
    offset=(7*i+3)%len(palette)
    paints[i]=max(palette[offset:]+palette[:offset],key=lambda c:min([min(85,np.linalg.norm(rgb[c]-v)) for v in inks_near],default=85))

def pole(canvas,i,box):
    sy,sx=box
    comps,_=ndi.label(canvas[box]==i,np.ones((3,3)))
    main=comps==1+np.bincount(comps.ravel())[1:].argmax()
    cy,cx=ndi.center_of_mass(main)
    yy,xx=np.indices(main.shape)
    score=ndi.distance_transform_edt(np.pad(main,1))[1:-1,1:-1]-.23*np.hypot(xx-cx,yy-cy)
    iy,ix=np.unravel_index(score.argmax(),main.shape)
    assert main[iy,ix]
    return [int(ix)+sx.start,int(iy)+sy.start,int(main.sum())]

places={t['地产ID']:t for t in rows('全部地点.csv')}
with Path(__file__).with_name('kingdom-towns.csv').open(encoding='utf8') as f:
    towns={r['王国']:r for r in csv.DictReader(f)}
blocks={};full_boxes=ndi.find_objects(full)
for i,box in enumerate(ndi.find_objects(base),1):
    if not box:continue
    sy,sx=box
    name=name_of(i); key=king_names[i-1].split('〔')[1][:-1]
    members=[str(d) for d in regions if kingdoms[d]==i]
    pinlist=[p for d in members for _,_,ss in regions[int(d)]['counties'] for p in ss if len(p)>2]
    rec=dict(name=name,members=members,color=paints[i],box=[sx.start,sy.start,sx.stop,sy.stop],
             local=pole(base,i,box),wide=pole(full,i,full_boxes[i-1]))
    covered=any(base[p[3],p[2]]==i for p in pinlist)
    if not covered:
        t=towns.pop(name); code=t['地产ID']; place=places[code]
        x,y=int(t['x']),int(t['y'])
        assert base[y,x]==i and full[y,x]==i and labels[a[y,x]]==place['法理公爵领']
        assert place['法理王国']==king_names[i-1] and t['地名']==place['地名'] and t['地产类型']==place['地产类型']
        rec['town']=[code,t['地名'],x,y,place['伯爵领ID'],place['地产类型']]
    # Only the kingdom lens re-registers pins across a projection seam. Keep
    # the source marker, the duchy lens and all action coordinates untouched.
    for code,_,x,y,*_ in pinlist:
        if base[y,x]==i: continue
        yy,xx=np.where(base[box]==i);xx+=sx.start;yy+=sy.start
        j=np.argmin((xx-x)**2+(yy-y)**2)
        assert np.hypot(xx[j]-x,yy[j]-y)<=4.1
        rec.setdefault('align',{})[code]=[float(xx[j])+.5,float(yy[j])+.5]
    plotted=[rec.get('align',{}).get(p[0],p[2:4]) for p in pinlist]
    if 'town' in rec:plotted.append(rec['town'][2:4])
    assert plotted and all(base[int(y),int(x)]==full[int(y),int(x)]==i for x,y in plotted)
    blocks[key]=rec
assert not towns and len(blocks)==207 and sum('town' in t for t in blocks.values())==126
assert sum(len(t['members']) for t in blocks.values())==len(regions)
for view,outlines in [('local',upper),('wide',wide)]:
    svg.append(f'<g class="king-{view}">')
    for i,d in outlines.items():
        key=king_names[i-1].split('〔')[1][:-1]
        svg.append(f'<path data-k="{key}" fill="{paints[i]}" d="{d}"/>')
    svg.append('</g>')
svg.append('</svg>')
(OUT/'kingdoms.json').write_text(json.dumps(blocks,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print('Kingdoms:',len(blocks),'extra markers:',sum('town' in t for t in blocks.values()),'filled:',missing.sum(),'land:',land.sum())

(OUT/'plate.svg').write_text('\n'.join(svg),encoding='utf8')
(OUT/'regions.json').write_text(json.dumps(regions,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print('Duchies:',len(regions),'markers:',len(cities),'off-pixel (county records preferred):',misplaced)

from realm_map import paint_realms
paint_realms(OUT,rows,regions,a,kingdoms,full,polygons,pole,palette)

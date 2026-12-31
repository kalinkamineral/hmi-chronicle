"""Optional refresh of numeric gazetteer locations via this project's original atlas projection.
Normal builds read the small CSV only. No images from the source installation are exported.
"""
from pathlib import Path
import sys, csv, json, re
from collections import defaultdict
import numpy as np
from scipy import ndimage as ndi
from PIL import Image

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
sys.path.insert(0,str(ROOT/'scripts/atlas'))
from duchy_warp import controls, transform, coast_adjust, remap, hydro, load
from old_world import crop

# Same projection and coast correction as scripts/atlas/duchy_warp.build.
z=crop()
ids,group,names,places=load()
_,anchors=controls(ids,places)
initial=transform(anchors,z.shape)
coarse=remap(ids,initial)
new=coast_adjust((hydro()[coarse]!=1)&(coarse!=0),(z>=128)&(z!=152)&(z!=153))
coords=np.array([ndi.map_coordinates(v,new,order=1,mode='nearest') for v in initial])
locations=remap(ids,coords)[250:1270,190:2400]
plate=np.array(Image.open(ROOT/'notes/867旧大陆/分区编号.png'))[250:1270,190:2400]
# Refresh the districts represented in our travel gazetteer. The coverage
# list and the original city names no longer require a generated map overlay.
with (HERE/'kingdom-towns.csv').open(encoding='utf8') as f:
    missing={row['王国'] for row in csv.DictReader(f)}
layers=json.loads((ROOT/'output/map-only/data/map-layers.json').read_text(encoding='utf8'))
recorded={c['city'] for c in layers['cities']}
with (ROOT/'notes/867图册/按法理公爵领.csv').open(encoding='utf-8-sig') as f:
    capitals=set(re.findall(r'〔(c_[^〕]+)〕', ' '.join(t['偏好首都参考'] for t in csv.DictReader(f))))
seats=defaultdict(list)
boxes=ndi.find_objects(locations)
for i,t in places.items():
    k=t['法理王国'].split('〔')[0]
    if k not in missing or not boxes[i-1] or t['地名'] in recorded: continue
    # The only land in the Sulawesi crop is Sangihe. This is a gazetteer name, not a built holding.
    if t['地产ID']!='b_SUL_Sangihe' and t['地产类型'] not in ('castle_holding','tribal_holding','herder_holding','nomad_holding','temple_citadel_holding','city_holding'):continue
    sy,sx=boxes[i-1];mask=(locations[sy,sx]==i)&(plate[sy,sx]==group[i]);
    if not mask.any():continue
    dist=ndi.distance_transform_edt(np.pad(mask,1))[1:-1,1:-1]
    y,x=np.unravel_index(dist.argmax(),dist.shape)
    x=int(x+sx.start);y=int(y+sy.start)
    assert names[group[i]]==t['法理公爵领']
    # Prefer a named urban holding in a ducal seat county, then other towns,
    # then a recorded chief settlement for steppe, tribal and pastoral areas.
    score=(t['地名'] in ('蓟','真定','元城','临潢','德里','马尼拉','瓦伦西亚','保加尔','图尔库','波兹南','帕伦西亚','格但斯克','卡诺','岛尻','朝阳'), t['地产类型']=='city_holding', t['伯爵领ID'] in capitals, min(5,dist.max()),mask.sum())
    seats[k].append((score,t['地产ID'],x,y,t['地名'],t['地产类型']))
assert missing==seats.keys(), missing-seats.keys()
with (HERE/'kingdom-towns.csv').open('w',encoding='utf8',newline='') as f:
    writer=csv.writer(f);writer.writerow(['王国','地产ID','x','y','地名','地产类型'])
    for k in sorted(seats):
        _,*point=max(seats[k]);writer.writerow([k,*point]);print(k,*point)

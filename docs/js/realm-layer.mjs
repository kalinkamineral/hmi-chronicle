// A read-only political overlay. The interactive unit stays the kingdom; its
// differently governed districts are colored separately rather than annexed.
export function mountRealms(vector, data, regions, blocks) {
  const doc = vector.ownerDocument;
  const svg = tag => doc.createElementNS('http://www.w3.org/2000/svg',tag);
  const layer=svg('g');layer.classList.add('realm-plate');
  const district = new Map(), kingdom = new Map();
  // The regional index omits ownership for the five Hexi spurs. Use the
  // composed chart's original owners, before any changes from a running game.
  const { cities } = JSON.parse(doc.getElementById('data-layers').textContent);
  const initialSites = new Map(cities.map(c => [c.siteId, c.realm]));
  for(const [code,block] of Object.entries(blocks))for(const d of block.members)kingdom.set(d,code);
  const zones=new Map();
  for(const [id,z] of Object.entries(data.zones)){
    const path=svg('path');path.setAttribute('d',z.path);path.dataset.zone=id;
    const k=kingdom.get(z.members[0]);path.dataset.parent=k;
    layer.append(path);
    const entry={...z,path,k};zones.set(Number(id),entry);
    for(const d of z.members)district.set(d,entry);
  }
  const border=svg('path');border.classList.add('realm-frontier');layer.append(border);
  vector.querySelector('.king-wide').before(layer);
  let labels=[];
  function update(live){
    const customColors=new Map(), holdings=new Map();
    for(const z of zones.values()){
      const votes=new Map();let total=0;z.current=z.name;z.changed=false;
      for(const id of z.sites){
        const site={...live?.sites?.[id],...live?.realmOverrides?.[id]};
        const realm=site.realm||initialSites.get(id);
        if(!realm)continue;
        if(site.realm && site.realm!==initialSites.get(id))z.changed=true;
        if(/^#[0-9a-f]{6}$/i.test(site.color))customColors.set(realm,site.color);
        votes.set(realm,(votes.get(realm)||0)+1);total++;
      }
      if(z.changed)z.current=[...votes].find(([,v])=>v*2>total)?.[0]||'';
      if(!z.current)continue;
      if(!holdings.has(z.current)) holdings.set(z.current,[]);
      holdings.get(z.current).push(z);
    }
    labels=[];
    for(const z of zones.values()){
      const id=z.members[0];
      const status=z.changed?'多方':data.source[id];
      const neutral=status==='上级待考'?'#b9b6a7':'#cfac80';
      z.path.dataset.caption=z.current||`${regions[id].name} · ${status}`;
      const color=z.current?(Object.hasOwn(data.colors,z.current)?data.colors[z.current]:customColors.get(z.current)||'#857c73'):neutral;
      z.color=color;z.path.dataset.realm=z.current;z.path.setAttribute('fill',color);z.path.setAttribute('stroke',color);
    }
    border.setAttribute('d',data.borders.filter(([a,b])=>!zones.get(a).current || zones.get(a).current!==zones.get(b).current).map(e=>e[2]).join(''));
    for(const [name,owned] of holdings){
      const anchor=Object.hasOwn(data.anchors,name)?data.anchors[name]:null;
      const members=owned.flatMap(z=>z.members).map(id=>regions[id]).sort((a,b)=>b.area-a.area);
      let pole=anchor;
      if(!anchor||!owned.some(z=>z.path.isPointInFill(new DOMPoint(anchor[0],anchor[1]))))pole=[...members[0].center,members.reduce((n,r)=>n+r.area,0)];
      labels.push({name,wide:pole,alternates:members.map(r=>r.center)});
    }
    labels.sort((a,b)=>b.wide[2]-a.wide[2]);
  }
  function describe(id){
    const z=district.get(id);
    return {name:z.current||(z.changed?'多方':data.source[id]),color:z.color,note:z.changed?'':data.notes[id],source:z.changed?'当前城市':data.source[id]};
  }
  return {update, describe, get labels(){return labels}};
}

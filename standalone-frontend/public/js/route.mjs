// 前端地图与规则引擎共用。原图未接入的六处据点按坐标接到最近的驿路节点。
const spurs = [
  ['s_suyab','碎叶',[1212,351],'s_kashgar','mountain'],
  ['s_changle','常乐',[1495,392],'s_jinchang','desert'],
  ['s_yonggui','雍归',[1484,395],'s_jinchang','desert'],
  ['s_mogao','莫高',[1479,398],'s_dunhuang_2','desert'],
  ['s_shouchang','寿昌',[1470,401],'s_yangguan','desert'],
  ['s_longle','龙勒',[1473,403],'s_yangguan','desert'],
];
export function roadGraph(cities, roads, details) {
  const cityById = new Map(cities.map(c => [c.siteId, c]));
  const network = new Map();
  for (const [siteId, city, xy, other, biome] of spurs) {
    cityById.set(siteId, {siteId, city, xy});
    const end = cityById.get(other).xy;
    roads.push([siteId, other, 'branch', `M${xy}L${end}`]);
    details.lengths.push(Math.hypot(end[0]-xy[0], end[1]-xy[1]));
    details.biomes.push(biome);
  }
  // 非商路只接入起终点，不用偏远村寨抄近路改变原有驿路。
  const linked = new Set(roads.flatMap(r => r.slice(0,2)));
  const docks = new Set(['b_PHI_Irong_Irong','b_taiwan_changhua','b_amami','b_kusuri','b_lodose','b_ras_hafun']);
  const approaches = new Map([
    ['s_derlenka',['s_jinchang','s_xining','s_jiuquan','s_zhangye']], // 柴达木北缘与青海湖北岸
    ['b_sinkat',['b_tumbus']], // 避免向东跨红海接麦加
    ['b_turku',['s_novgorod']],
  ]);
  const hubs = [...linked].map(id => cityById.get(id));
  for (const {siteId,xy} of cityById.values()) {
    if (linked.has(siteId)) continue;
    const distance = c => Math.hypot(xy[0]-c.xy[0], xy[1]-c.xy[1]);
    const targets = approaches.get(siteId) ?? [hubs.reduce((a,b) => distance(a)<distance(b) ? a : b).siteId];
    for (const id of targets) {
      const end = cityById.get(id);
      roads.push([siteId,id,docks.has(siteId) ? 'sea' : 'trail',`M${xy}L${end.xy}`]);
      details.lengths.push(distance(end));
      details.biomes.push('wild');
    }
  }
  for (let i = 0; i < roads.length; i++) {
    const [a, b, type, path] = roads[i];
    const biome = details?.biomes?.[i] || (type === 'sea' ? 'sea' : 'normal');
    const length = details?.lengths?.[i] || 0;
    for (const [id, other] of [[a, b], [b, a]]) {
      if (!network.has(id)) network.set(id, []);
      network.get(id).push({ index: i, other, type, biome, length, path });
    }
  }

  return {network, cityById, computeRoute};
  // 按耗时寻路，所有路段合计后才取整。
  function computeRoute(fromId, toId, blocked = []) {
    if (!fromId || !toId || fromId === toId) return null;
    if (!network.has(fromId) || !network.has(toId)) return null;
    const dist = new Map([[fromId, 0]]);
    const prev = new Map();
    const visited = new Set();
    const queue = [[0, fromId]];
    while (queue.length) {
      queue.sort((a, b) => a[0] - b[0]);
      const [d, cur] = queue.shift();
      if (visited.has(cur)) continue;
      visited.add(cur);
      if (cur === toId) break;
      const curCity = cityById.get(cur);
      for (const edge of network.get(cur) || []) {
        if (visited.has(edge.other)) continue;
        if (edge.other !== toId && (!linked.has(edge.other) || blocked.includes(edge.other))) continue;
        const nextCity = cityById.get(edge.other);
        if (!curCity || !nextCity) continue;
        const lenPx = edge.length || Math.hypot(curCity.xy[0] - nextCity.xy[0], curCity.xy[1] - nextCity.xy[1]);
        const midY = (curCity.xy[1] + nextCity.xy[1]) / 2;
        const km = edgeKm(lenPx, midY);
        const days = edgeDays(km, edge.type, edge.biome);
        const nd = d + days;
        if (nd < (dist.get(edge.other) ?? Infinity)) {
          dist.set(edge.other, nd);
          prev.set(edge.other, { from: cur, edge, km, days });
          queue.push([nd, edge.other]);
        }
      }
    }
    if (!prev.has(toId)) return null;
    const edges = [];
    const edgeKeys = [];
    const edgeDaysList = [];
    const stops = [toId];
    let totalKm = 0;
    let totalDays = 0;
    let wildDays = 0;
    let hasSea = false;
    let hasMountain = false;
    let hasDesert = false;
    let cur = toId;
    while (cur !== fromId) {
      const step = prev.get(cur);
      edges.push(step.edge.index);
      edgeKeys.push(step.from < cur ? `${step.from}|${cur}` : `${cur}|${step.from}`);
      edgeDaysList.push(step.days);
      totalKm += step.km;
      totalDays += step.days;
      if (step.edge.biome === 'wild') wildDays += step.days;
      if (step.edge.type === 'sea') hasSea = true;
      if (step.edge.biome === 'mountain') hasMountain = true;
      if (step.edge.biome === 'desert') hasDesert = true;
      cur = step.from;
      stops.push(cur);
    }
    edges.reverse();
    edgeKeys.reverse();
    edgeDaysList.reverse();
    stops.reverse();
    return {
      edges,
      edgeKeys,
      edgeDays: edgeDaysList,
      stops,
      duration: totalDays, wildDays,
      totalKm: Math.max(10, Math.round(totalKm / 10) * 10),
      totalDays: Math.max(1, Math.ceil(totalDays)),
      hasSea,
      hasMountain,
      hasDesert,
    };
  }

}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function edgeKm(lengthPx, midY) {
  const lat = clamp((1087.28 - midY) / 17.1698, 3, 62);
  const kmPerPx = (111.32 * Math.cos((lat * Math.PI) / 180)) / 13.2159;
  return lengthPx * kmPerPx;
}

function edgeDays(km, type, biome) {
  if (biome === 'wild') return 2 * km / (type === 'sea' ? 135 : 38);
  if (type === 'sea') return km / 135;
  if (type === 'main') {
    if (biome === 'desert' || biome === 'mountain') return km / 34;
    return km / 48;
  }
  if (biome === 'desert' || biome === 'mountain') return km / 28;
  return km / 38;
}


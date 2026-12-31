import { roadGraph } from './route.mjs?v=48ba2c5d';

// 后端 roads.json 保留旧档兼容节点；前端新版路网将两处干线节点替换为沿线大邑，
// 其余被拆分或裁剪的陆路段按前端路网多段子路或相邻已知端点平滑桥接。
const PRUNED_RAIL_NODE_ALIAS = new Map([
  ['b_yanting', 'b_langzhong'],
  ['b_tianchang', 'b_shouchun'],
]);

export function resolveRailwayEdges(
  edgeKeys,
  { roads, details, edgeIndexByKey, cityById, computeRoute, plottedIds = null, contextKeys = [] } = {}
) {
  const list = Array.isArray(edgeKeys) ? edgeKeys : [];
  if (!list.length || !roads || !edgeIndexByKey) return [];
  const isUsableEdge = (idx) => {
    const r = roads[idx];
    if (!r || r[2] === 'sea') return false;
    const biome = details?.biomes?.[idx] || '';
    if (biome === 'wild') return false;
    if (plottedIds && (!plottedIds.has(r[0]) || !plottedIds.has(r[1]))) return false;
    return true;
  };
  const out = [];
  const seen = new Set();
  const pushIdx = (idx) => {
    if (idx === undefined || seen.has(idx) || !isUsableEdge(idx)) return;
    seen.add(idx);
    out.push(idx);
  };
  const addSpan = (a, b) => {
    if (!a || !b || a === b) return false;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    const direct = edgeIndexByKey.get(k);
    if (direct !== undefined && isUsableEdge(direct)) {
      pushIdx(direct);
      return true;
    }
    if (!computeRoute || !cityById?.has(a) || !cityById?.has(b)) return false;
    const route = computeRoute(a, b);
    if (!route || route.hasSea || route.wildDays || !route.edges?.length || route.edges.length > 4) return false;
    let added = false;
    for (const idx of route.edges) {
      if (isUsableEdge(idx)) {
        pushIdx(idx);
        added = true;
      }
    }
    return added;
  };

  const missingTarget = new Map();
  const missingContext = new Map();
  const recordMissing = (bucket, missingId, knownId) => {
    if (!bucket.has(missingId)) bucket.set(missingId, new Set());
    bucket.get(missingId).add(knownId);
  };
  const mapNode = (id) => (cityById?.has(id) ? id : PRUNED_RAIL_NODE_ALIAS.get(id) || id);

  for (const key of contextKeys || []) {
    if (typeof key !== 'string' || !key.includes('|')) continue;
    const [rawA, rawB] = key.split('|');
    const a = mapNode(rawA);
    const b = mapNode(rawB);
    const ha = Boolean(cityById?.has(a));
    const hb = Boolean(cityById?.has(b));
    if (ha && !hb) recordMissing(missingContext, b, a);
    else if (hb && !ha) recordMissing(missingContext, a, b);
  }

  for (const key of list) {
    if (typeof key !== 'string' || !key.includes('|')) continue;
    const direct = edgeIndexByKey.get(key);
    if (direct !== undefined && isUsableEdge(direct)) {
      pushIdx(direct);
      continue;
    }
    const [rawA, rawB] = key.split('|');
    const a = mapNode(rawA);
    const b = mapNode(rawB);
    const ha = Boolean(cityById?.has(a));
    const hb = Boolean(cityById?.has(b));
    if (ha && hb) {
      addSpan(a, b);
    } else if (ha && !hb) {
      recordMissing(missingTarget, b, a);
    } else if (hb && !ha) {
      recordMissing(missingTarget, a, b);
    }
  }

  for (const [missingId, targetNodes] of missingTarget) {
    const targets = [...targetNodes];
    for (let i = 0; i < targets.length; i++) {
      for (let j = i + 1; j < targets.length; j++) {
        addSpan(targets[i], targets[j]);
      }
      const ctxNodes = missingContext.get(missingId);
      if (ctxNodes) {
        for (const cn of ctxNodes) {
          if (cn !== targets[i]) addSpan(targets[i], cn);
        }
      }
    }
  }

  return out;
}

// Reuse the atlas camera transform and the existing road visibility switch.
export function installRoads(win, roads, details, trails) {
  const doc = win.document;
  const group = doc.getElementById('roadG');
  const svg = (tag) => doc.createElementNS('http://www.w3.org/2000/svg', tag);
  const ink = svg('g');
  ink.id = 'travelRoads';
  // Build the same cost graph as the engine before projecting any geometry.
  // In particular, the five small Hexi branches are added by roadGraph itself.
  const cities = JSON.parse(doc.getElementById('data-layers').textContent).cities;
  const { network, cityById: survey, computeRoute } = roadGraph(cities, roads, details);
  const { chartPositions, chartPath } = win.__atlas;
  const cityById = new Map(survey);
  for (const [id, xy] of Object.entries(chartPositions)) cityById.set(id, { ...survey.get(id), xy });
  // Keep the original edge IDs, costs and allowed stops for trade and travel.
  const approaches = { trail: [], sea: [] };
  for (const [i, road] of roads.entries()) {
    const [a, b, type, path] = road;
    if (details.biomes[i] === 'wild') {
      road[3] = trails[a + '/' + b];
      if (!road[3]) throw Error(`接近线缺失　${a} / ${b}`);
      approaches[type].push(road[3]);
    } else road[3] = chartPath(a, b, path);
  }
  const edgeIndexByKey = new Map();
  for (let i = 0; i < roads.length; i++) {
    const [a, b, type] = roads[i];
    const biome = details?.biomes?.[i] || '';
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!edgeIndexByKey.has(key) || (type !== 'sea' && biome !== 'wild')) {
      if (type !== 'sea' && biome !== 'wild') edgeIndexByKey.set(key, i);
      else if (!edgeIndexByKey.has(key)) edgeIndexByKey.set(key, i);
    }
  }
  const markers = new Map();
  for (const el of doc.querySelectorAll('#pinLayer [data-city]')) {
    const id = el.dataset.city;
    if (!markers.has(id)) markers.set(id, []);
    markers.get(id).push(el);
  }
  function pass(style, d = '', parent = ink) {
    const path = svg('path');
    path.setAttribute('class', style);
    path.setAttribute('d', d);
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    parent.append(path);
    return path;
  }

  // Keep approaches separate so the browser can cull offscreen tracks.
  for (const [type, paths] of Object.entries(approaches)) {
    for (const ink of ['rim', 'line']) {
      for (const d of paths) pass(`track approach ${type} ${ink}`, d);
    }
  }
  const { biomes } = details;
  const plotted = (r) => markers.has(r[0]) && markers.has(r[1]);
  const sea = roads.filter((r,i) => r[2] === 'sea' && biomes[i] !== 'wild' && plotted(r));
  const seaD = sea.map(r => r[3]).join('');
  for (const style of ['edge', 'core', 'beads']) pass(`track sea ${style}`, seaD);
  for (const tier of ['branch', 'main']) {
    for (const biome of ['normal', 'desert', 'mountain']) {
      const d = roads.filter((r, i) => r[2] === tier && biomes[i] === biome && plotted(r)).map(r => r[3]).join('');
      if (!d) continue;
      for (const style of (tier === 'main' ? ['edge', 'core', 'grain'] : ['edge', 'core'])) pass(`track ${tier} biome-${biome} ${style}`, d);
    }
  }

  // The cut-glass waymarks are on the curves themselves, never on a chord
  // spanning a bay. Keep them out of the landing approaches at either end.
  const probe = svg('path');
  let beacons = '';
  for (const [,,,d] of sea) {
    probe.setAttribute('d', d);
    const length = probe.getTotalLength();
    const count = Math.floor(length/46);
    for (let i=1; i<=count; i++) {
      const pt = probe.getPointAtLength(length*i/(count+1));
      beacons += `M${pt.x.toFixed(2)},${pt.y.toFixed(2)}m0,-1.1l.85,1.1 -.85,1.1 -.85,-1.1Z`;
    }
  }
  pass('track beacon', beacons);

  // Subtle stone/timber bridges at verified inland river crossings.
  if (details?.bridges?.length) {
    const bridgeGroup = svg('g');
    bridgeGroup.id = 'roadBridges';
    bridgeGroup.setAttribute('class', 'road-bridges');
    for (const [x, y, ang, tier] of details.bridges) {
      const g = svg('g');
      g.setAttribute('class', `road-bridge is-${tier}`);
      g.setAttribute('transform', `translate(${x} ${y}) rotate(${ang})`);
      const half = tier === 'main' ? 2.1 : 1.6;
      const w = tier === 'main' ? 0.9 : 0.7;
      const deck = svg('rect');
      deck.setAttribute('class', 'br-deck');
      deck.setAttribute('vector-effect', 'non-scaling-stroke');
      deck.setAttribute('x', String(-half));
      deck.setAttribute('y', String(-w));
      deck.setAttribute('width', String(half * 2));
      deck.setAttribute('height', String(w * 2));
      deck.setAttribute('rx', '0.3');
      const rail = svg('path');
      rail.setAttribute('class', 'br-rail');
      rail.setAttribute('vector-effect', 'non-scaling-stroke');
      rail.setAttribute('d', `M${-half},${-w}L${half},${-w}M${-half},${w}L${half},${w}`);
      const posts = svg('path');
      posts.setAttribute('class', 'br-abut');
      posts.setAttribute('vector-effect', 'non-scaling-stroke');
      posts.setAttribute('d', `M${-half},${-w - 0.35}L${-half},${w + 0.35}M${half},${-w - 0.35}L${half},${w + 0.35}`);
      const planks = svg('path');
      planks.setAttribute('class', 'br-planks');
      planks.setAttribute('vector-effect', 'non-scaling-stroke');
      planks.setAttribute('d', [-.66, -.33, 0, .33, .66].map(t => `M${half*t},${-w}v${2*w}`).join(''));
      g.append(deck, planks, rail, posts);
      bridgeGroup.append(g);
    }
    ink.append(bridgeGroup);
  }

  const tradeLayer = svg('g');
  tradeLayer.id = 'tradeRoutes';
  ink.append(tradeLayer);
  const railLayer = svg('g');
  railLayer.id = 'railRoutes';
  ink.append(railLayer);
  const tradingPosts = [];
  let trade, tradeSwitch, railways = null, railSwitch = null;
  function showTrade() {
    const enabled = tradeSwitch.checked && toggle.checked;
    ink.classList.toggle('has-trade', enabled);
    doc.getElementById('legendBox').classList.toggle('show-trade', enabled);
    tradeLayer.replaceChildren();
    for (const el of tradingPosts) delete el.dataset.trade;
    tradingPosts.length = 0;
    if (!enabled) return;
    // The register records partners, not itineraries. Trace each unique pair
    // along the existing network and ink shared segments once per system.
    const byName = new Map(trade.map(t => [t.name, t.code]));
    const lines = [];
    for (const [system, style] of [['港区制', 'port'], ['共和制', 'republic']]) {
      const edges = new Set();
      for (const node of trade) {
        if (node.system !== system || !node.links.length) continue;
        for (const el of markers.get(node.code) || []) {
          el.dataset.trade = style;
          tradingPosts.push(el);
        }
        for (const partner of node.links) {
          const to = byName.get(partner);
          if (node.code >= to) continue;
          for (const i of computeRoute(node.code, to).edges) edges.add(i);
        }
      }
      if (edges.size) lines.push([style, [...edges].map(i => roads[i][3]).join('')]);
    }
    // Both inks remain legible on a shared stretch of road.
    for (const paint of ['edge', 'core']) {
      for (const [style, d] of lines) pass(`trade ${style} ${paint}`, d, tradeLayer);
    }
  }
  function setTrade(rows) {
    trade = rows;
    if (!tradeSwitch) {
      toggle.closest('label').insertAdjacentHTML('afterend',
        '<label class="lm-item" title="菱形标出通商城镇，沿现有驿路与航道示意伙伴间的连线"><input type="checkbox" id="chkTrade" /> 商路簿 · 通商线路</label>');
      tradeSwitch = doc.getElementById('chkTrade');
      tradeSwitch.addEventListener('change', () => {
        if (tradeSwitch.checked && !toggle.checked) toggle.click();
        else showTrade();
      });
      toggle.addEventListener('change', () => {
        if (!toggle.checked) tradeSwitch.checked = false;
        showTrade();
      });
      doc.querySelector('.lg-pot-row').insertAdjacentHTML('beforebegin',
        '<li class="trade-key"><span class="lg lg-port"></span>港区商路</li><li class="trade-key"><span class="lg lg-republic"></span>共和商路</li>');
    }
    if (tradeSwitch.checked) showTrade();
  }
  function resolveRailEdges(edgeKeys, contextKeys = []) {
    return resolveRailwayEdges(edgeKeys, {
      roads,
      details,
      edgeIndexByKey,
      cityById,
      computeRoute,
      plottedIds: markers,
      contextKeys,
    });
  }
  function showRailways() {
    const hasRail = Boolean(railways?.unlocked && ((railways.edgeKeys && railways.edgeKeys.length) || railways.nextEdge));
    const enabled = hasRail && (!railSwitch || railSwitch.checked) && toggle.checked;
    ink.classList.toggle('has-rail', enabled);
    doc.getElementById('legendBox')?.classList.toggle('show-rail', enabled);
    railLayer.replaceChildren();
    if (!enabled) return;
    const builtIndices = resolveRailEdges(railways.edgeKeys || []);
    const builtD = builtIndices
      .filter((idx) => roads[idx]?.[3])
      .map((idx) => roads[idx][3])
      .join('');
    if (builtD) {
      for (const style of ['bed', 'ties', 'track']) pass(`rail ${style}`, builtD, railLayer);
    }
    const nextKey = railways.nextEdge?.key;
    if (nextKey) {
      const builtSet = new Set(builtIndices);
      const nextD = resolveRailEdges([nextKey], railways.edgeKeys || [])
        .filter((idx) => !builtSet.has(idx) && roads[idx]?.[3])
        .map((idx) => roads[idx][3])
        .join('');
      if (nextD) pass('rail building', nextD, railLayer);
    }
  }
  function setRailways(rw) {
    railways = rw || null;
    if (!railSwitch) {
      const anchor = doc.getElementById('chkTrade')?.closest('label') || toggle.closest('label');
      if (anchor) {
        anchor.insertAdjacentHTML(
          'afterend',
          '<label class="lm-item" title="显示 NEOFORCE 萌铁沿陆路商道已通车路段与在建延伸段"><input type="checkbox" id="chkRail" checked /> 萌铁 · 轻载铁路</label>'
        );
        railSwitch = doc.getElementById('chkRail');
        railSwitch.addEventListener('change', () => {
          if (railSwitch.checked && !toggle.checked) toggle.click();
          else showRailways();
        });
        toggle.addEventListener('change', () => {
          showRailways();
        });
      }
      const potRow = doc.querySelector('.lg-pot-row');
      if (potRow && !doc.querySelector('#legendBox .lg-rail')) {
        potRow.insertAdjacentHTML(
          'beforebegin',
          '<li class="rail-key"><span class="lg lg-rail"></span>萌铁通车</li><li class="rail-key"><span class="lg lg-rail-build"></span>在建铺轨</li>'
        );
      }
    }
    showRailways();
  }

  const active = ['land', 'sea'].map((type) => ({
    water: type === 'sea',
    strokes: ['edge', 'core'].map((paint) => pass(`traced ${type} ${paint}`)),
  }));

  // Optional multi-hop visual march route preview (only populated when current site != selected).
  const march = ['land', 'sea'].flatMap(type => [false, true].map(reverse => ({
    water: type === 'sea', reverse,
    strokes: ['edge', 'core'].map(paint => pass(`march ${type} ${paint}${reverse ? ' reverse' : ''}`)),
  })));

  function applyMarch(marchEdges = [], stops = []) {
    ink.classList.toggle('has-march', marchEdges.length > 0);
    for (const { water, strokes, reverse } of march) {
      const d = marchEdges
        .filter((idx, i) => (roads[idx][2] === 'sea') === water && (roads[idx][0] !== stops[i]) === reverse)
        .map((idx) => roads[idx][3])
        .join('');
      for (const stroke of strokes) stroke.setAttribute('d', d);
    }
  }

  let previous = [];
  const selectionListeners = new Set();
  function paint() {
    // The atlas rebuilds its stock paths on selection, but not during pan or zoom.
    if (ink.parentNode === group) return;
    group.replaceChildren(ink);
    const selected = win.__atlas.selected;
    const links = (network.get(selected) || []).filter((r) => markers.has(r.other));
    ink.classList.toggle('has-route', links.length > 0);
    for (const { water, strokes } of active) {
      const d = links.filter((r) => (r.type === 'sea') === water).map((r) => roads[r.index][3]).join('');
      for (const stroke of strokes) stroke.setAttribute('d', d);
    }
    for (const el of previous) el.classList.remove('road-neighbor');
    previous = links.flatMap((r) => markers.get(r.other) || []);
    for (const el of previous) el.classList.add('road-neighbor');
    for (const fn of selectionListeners) fn(selected);
  }
  paint();
  new win.MutationObserver(paint).observe(group, { childList: true });

  const highway = doc.querySelector('.lg-road')?.parentElement;
  if (highway) {
    highway.lastChild.textContent = '干线驿道';
    const branch = doc.createElement('li');
    branch.innerHTML = '<span class="lg lg-branch"></span>地方支路';
    highway.after(branch);
    branch.insertAdjacentHTML('afterend', '<li class="lg-approach"><span class="lg"></span>小道与短渡</li>');
  }
  const toggle = doc.getElementById('chkRoads');
  const update = () => doc.getElementById('vp').classList.toggle('show-routes', toggle.checked);
  toggle.addEventListener('change', update);
  update();

  return {
    network, cityById, computeRoute,
    roads,
    details,
    edgeIndexByKey,
    resolveRailEdges,
    setMarchPath: applyMarch,
    setTrade,
    setRailways,
    onSelect(fn) {
      selectionListeners.add(fn);
      return () => selectionListeners.delete(fn);
    },
  };
}

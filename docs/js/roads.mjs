import { roadGraph } from './route.mjs?v=f9ec0a55';
// Reuse the atlas camera transform and the existing road visibility switch.
export function installRoads(win, roads, details = null) {
  const doc = win.document;
  const group = doc.getElementById('roadG');
  const svg = (tag) => doc.createElementNS('http://www.w3.org/2000/svg', tag);
  const ink = svg('g');
  ink.id = 'travelRoads';
  const {network, cityById, computeRoute} = roadGraph(JSON.parse(doc.getElementById('data-layers').textContent).cities, roads, details);
  const markers = new Map();
  for (const el of doc.querySelectorAll('#pinLayer [data-city]')) {
    const id = el.dataset.city;
    if (!markers.has(id)) markers.set(id, []);
    markers.get(id).push(el);
  }
  function pass(style, d = '') {
    const path = svg('path');
    path.setAttribute('class', style);
    path.setAttribute('d', d);
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    ink.append(path);
    return path;
  }

  const biomes = details?.biomes || null;
  const seaD = roads.filter((r,i) => r[2] === 'sea' && biomes[i] !== 'wild').map((r) => r[3]).join('');
  pass('track sea edge', seaD);
  pass('track sea core', seaD);

  for (const tier of ['branch', 'main']) {
    if (biomes) {
      for (const biome of ['normal', 'desert', 'mountain']) {
        const d = roads
          .filter((r, i) => r[2] === tier && biomes[i] === biome)
          .map((r) => r[3])
          .join('');
        if (!d && biome !== 'normal') continue;
        pass(`track ${tier} biome-${biome} edge`, d);
        pass(`track ${tier} biome-${biome} core`, d);
      }
    } else {
      const d = roads.filter((r) => r[2] === tier).map((r) => r[3]).join('');
      pass(`track ${tier} edge`, d);
      pass(`track ${tier} core`, d);
    }
  }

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
      g.append(deck, rail, posts);
      bridgeGroup.append(g);
    }
    ink.append(bridgeGroup);
  }

  const active = ['land', 'sea'].map((type) => ({
    water: type === 'sea',
    strokes: ['edge', 'core'].map((paint) => pass(`traced ${type} ${paint}`)),
  }));

  // Optional multi-hop visual march route preview (only populated when current site != selected).
  const march = ['land', 'sea'].map((type) => ({
    water: type === 'sea',
    strokes: ['edge', 'core'].map((paint) => pass(`march ${type} ${paint}`)),
  }));
  let marchEdges = [];

  function applyMarch() {
    ink.classList.toggle('has-march', marchEdges.length > 0);
    for (const { water, strokes } of march) {
      const d = marchEdges
        .filter((idx) => (roads[idx]?.[2] === 'sea') === water)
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
    const links = network.get(selected) || [];
    ink.classList.toggle('has-route', links.length > 0);
    for (const { water, strokes } of active) {
      const d = links.filter((r) => (r.type === 'sea') === water).map((r) => r.path).join('');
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
  }
  const toggle = doc.getElementById('chkRoads');
  const update = () => doc.getElementById('vp').classList.toggle('show-routes', toggle.checked);
  toggle.addEventListener('change', update);
  update();

  return {
    network, cityById, computeRoute,
    roads,
    details,
    setMarchPath(indices = []) {
      marchEdges = Array.isArray(indices) ? indices : [];
      applyMarch();
    },
    onSelect(fn) {
      selectionListeners.add(fn);
      return () => selectionListeners.delete(fn);
    },
  };
}

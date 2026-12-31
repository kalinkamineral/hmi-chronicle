// Visual-only Mount & Blade style travel life overlay:
// roadside waystations, moving pixel caravans & merchant ships, player party marker,
// and multi-hop march route preview with approximate travel days.
// Does not modify saves, game movement, or backend settlement rules.

const SPRITES = {
  caravanEast: '/hmi-chronicle/assets/travel/caravan_east.png',
  caravanWest: '/hmi-chronicle/assets/travel/caravan_west.png',
  caravanDesert: '/hmi-chronicle/assets/travel/caravan_desert.png',
  playerParty: '/hmi-chronicle/assets/travel/player_party.png',
  postEast: '/hmi-chronicle/assets/travel/post_east.png',
  postWest: '/hmi-chronicle/assets/travel/post_west.png',
  postDesert: '/hmi-chronicle/assets/travel/post_desert.png',
  shipEast: 'assets/sprites/ship_east.png',
  shipWest: 'assets/sprites/ship_west.png',
  trainMoe: '/hmi-chronicle/assets/travel/train_moe.png',
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function samplePathPoints(doc, d, count) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  const total = path.getTotalLength();
  if (!Number.isFinite(total) || total <= 0) return null;
  const pts = [];
  const steps = Math.max(8, count);
  for (let i = 0; i <= steps; i++) {
    const p = path.getPointAtLength((total * i) / steps);
    pts.push([p.x, p.y]);
  }
  return { total, pts };
}

function lerpPolyline(pts, u) {
  const n = pts.length - 1;
  if (n <= 0) return { x: pts[0][0], y: pts[0][1], dx: 1, dy: 0 };
  const f = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const t = f - i;
  const a = pts[i];
  const b = pts[i + 1];
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    dx: b[0] - a[0],
    dy: b[1] - a[1],
  };
}

function selectDistributedRoutes(candidates, maxCount, minSpacing) {
  const picked = [];
  for (const item of candidates) {
    if (picked.length >= maxCount) break;
    const ok = picked.every((p) => Math.hypot(p.mx - item.mx, p.my - item.my) >= minSpacing);
    if (ok) picked.push(item);
  }
  return picked;
}

export function installTravelLife(win, { roadCtrl, preview = false, surface = 'preview', currentSite, blocked = [], railways = null } = {}) {
  if (!roadCtrl) return null;
  const doc = win.document;
  const root = doc.getElementById('root');
  const vp = doc.getElementById('vp');
  const relief = doc.getElementById('relief');
  const decorLayer = doc.getElementById('decorLayer');
  const pinLayer = doc.getElementById('pinLayer');
  const chkRoads = doc.getElementById('chkRoads');
  if (!root || !vp || !relief || !decorLayer || !pinLayer) return null;

  const { roads, details, cityById, computeRoute } = roadCtrl;

  // Layer toggle for caravans & waystations
  let showTraffic = true;
  const chkRoadsRow = chkRoads?.closest('label');
  if (chkRoadsRow && !doc.getElementById('chkTraffic')) {
    chkRoadsRow.insertAdjacentHTML(
      'afterend',
      '<label class="lm-item"><input type="checkbox" id="chkTraffic" checked /> 商队与驿站</label>'
    );
  }
  const chkTraffic = doc.getElementById('chkTraffic');

  // Create visual layers (all pointer-events: none so map dragging & city clicks stay untouched)
  const postLayer = doc.createElement('div');
  postLayer.id = 'travelPosts';
  postLayer.className = 'travel-posts';
  postLayer.setAttribute('aria-hidden', 'true');
  decorLayer.after(postLayer);

  const trafficLayer = doc.createElement('div');
  trafficLayer.id = 'travelTraffic';
  trafficLayer.className = 'travel-traffic';
  trafficLayer.setAttribute('aria-hidden', 'true');
  postLayer.after(trafficLayer);

  const partyLayer = doc.createElement('div');
  partyLayer.id = 'playerParty';
  partyLayer.className = 'player-party-layer';
  partyLayer.setAttribute('aria-hidden', 'true');
  pinLayer.after(partyLayer);

  const partyEl = doc.createElement('div');
  partyEl.className = 'party-token';
  partyEl.toggleAttribute('hidden', true);
  partyEl.innerHTML = `<span class="party-aura"></span><img src="${SPRITES.playerParty}" alt="" draggable="false" /><span class="party-tag"></span>`;
  partyLayer.append(partyEl);

  // Compact visual march summary inside siteCard
  const scDetail = doc.getElementById('scDetail');
  let marchSummary = doc.getElementById('marchSummary');
  if (!marchSummary && scDetail) {
    marchSummary = doc.createElement('div');
    marchSummary.id = 'marchSummary';
    marchSummary.className = 'march-summary';
    marchSummary.hidden = true;
    scDetail.before(marchSummary);
  }

  // Build roadside waystations
  const postItems = [];
  const postImgMap = {
    east: SPRITES.postEast,
    west: SPRITES.postWest,
    desert: SPRITES.postDesert,
  };
  for (const [x, y, style, tier] of details?.posts || []) {
    const el = doc.createElement('div');
    el.className = `travel-post is-${tier} is-${style}`;
    el.hidden = true;
    const img = doc.createElement('img');
    img.src = postImgMap[style] || SPRITES.postEast;
    img.alt = '';
    img.draggable = false;
    el.append(img);
    postLayer.append(el);
    postItems.push({ el, x, y, tier });
  }

  // Build distributed moving caravans & merchant ships
  const landCands = [];
  const seaCands = [];
  for (let i = 0; i < roads.length; i++) {
    const [a, b, type, d] = roads[i];
    if (details.biomes[i] === 'wild') continue;
    // Skip multi-subpath routes (e.g. Dardanelles) for continuous animation
    if ((d.match(/M/g) || []).length > 1) continue;
    const ca = cityById.get(a);
    const cb = cityById.get(b);
    if (!ca || !cb) continue;
    const len = details?.lengths?.[i] || Math.hypot(ca.xy[0] - cb.xy[0], ca.xy[1] - cb.xy[1]);
    const mx = (ca.xy[0] + cb.xy[0]) / 2;
    const my = (ca.xy[1] + cb.xy[1]) / 2;
    const biome = details?.biomes?.[i] || 'normal';
    if (type === 'sea') {
      if (len >= 42) seaCands.push({ i, type, biome, d, len, mx, my });
    } else if (len >= 32) {
      landCands.push({ i, type, biome, d, len, mx, my });
    }
  }

  // Give the short oasis stage a caravan before spacing out longer trunk roads.
  function priority(c) {
    const [a, b] = roads[c.i];
    if (a === 's_jinchang' && b === 's_jiuquan') return 0;
    return c.type === 'main' ? 1 : 2;
  }
  landCands.sort((u, v) => priority(u) - priority(v) || v.len - u.len);
  seaCands.sort((u, v) => v.len - u.len);

  const pickedLand = selectDistributedRoutes(landCands, 28, 86);
  const pickedSea = selectDistributedRoutes(seaCands, 12, 125);

  const movers = [];
  const addMover = (cand, kind, idx) => {
    const sampled = samplePathPoints(doc, cand.d, Math.max(20, Math.ceil(cand.len / 1.4)));
    if (!sampled) return;
    let src;
    if (kind === 'ship') {
      src = cand.mx >= 1150 ? SPRITES.shipEast : SPRITES.shipWest;
    } else if (cand.biome === 'desert') {
      src = SPRITES.caravanDesert;
    } else if (cand.mx >= 1380) {
      src = SPRITES.caravanEast;
    } else if (cand.mx < 685 && cand.my < 530) {
      src = SPRITES.caravanWest;
    } else {
      src = SPRITES.caravanDesert;
    }
    const el = doc.createElement('div');
    el.className = `travel-mover is-${kind} is-${cand.type}`;
    el.dataset.road = cand.i;
    el.hidden = true;
    const img = doc.createElement('img');
    img.src = src;
    img.alt = '';
    img.draggable = false;
    el.append(img);
    trafficLayer.append(el);
    // Gentle Mount & Blade map travel pace (world px per second)
    const speedPx = kind === 'ship' ? 6.2 + (idx % 3) * 1.1 : (cand.type === 'main' ? 4.4 : 3.5) + (idx % 3) * 0.45;
    const travelSec = Math.max(9, sampled.total / speedPx);
    const pauseSec = 1.3;
    const cycleSec = (travelSec + pauseSec) * 2;
    movers.push({
      el,
      img,
      kind,
      tier: cand.type,
      pts: sampled.pts,
      travelSec,
      pauseSec,
      cycleSec,
      phase: ((idx * 0.371) % 1) * cycleSec,
      bobPhase: idx * 1.7,
      flipped: false,
    });
  };

  pickedLand.forEach((c, idx) => addMover(c, 'caravan', idx));
  pickedSea.forEach((c, idx) => addMover(c, 'ship', idx + 31));

  let railState = null;
  let lastRailSig = '';
  function addTrainMover(cand, idx) {
    const sampled = samplePathPoints(doc, cand.d, Math.max(18, Math.ceil(cand.len / 1.4)));
    if (!sampled) return;
    const el = doc.createElement('div');
    el.className = `travel-mover is-train is-${cand.type}`;
    el.dataset.road = cand.i;
    el.hidden = true;
    const img = doc.createElement('img');
    img.src = SPRITES.trainMoe;
    img.alt = '';
    img.draggable = false;
    el.append(img);
    trafficLayer.append(el);
    const speedPx = 7.4 + (idx % 3) * 0.65;
    const travelSec = Math.max(5.5, sampled.total / speedPx);
    const pauseSec = 0.85;
    const cycleSec = (travelSec + pauseSec) * 2;
    movers.push({
      el,
      img,
      kind: 'train',
      tier: cand.type,
      pts: sampled.pts,
      travelSec,
      pauseSec,
      cycleSec,
      phase: ((idx * 0.293) % 1) * cycleSec,
      bobPhase: 0,
      flipped: false,
    });
  }
  function setRailways(rw) {
    railState = rw || null;
    const keys = railState?.unlocked && Array.isArray(railState.edgeKeys) ? railState.edgeKeys : [];
    const sig = keys.join(',');
    if (sig !== lastRailSig) {
      lastRailSig = sig;
      for (let i = movers.length - 1; i >= 0; i--) {
        if (movers[i].kind === 'train') {
          movers[i].el.remove();
          movers.splice(i, 1);
        }
      }
      if (keys.length && (roadCtrl.resolveRailEdges || roadCtrl.edgeIndexByKey)) {
        const cands = [];
        const railIndices = roadCtrl.resolveRailEdges
          ? roadCtrl.resolveRailEdges(keys)
          : keys.map((k) => roadCtrl.edgeIndexByKey.get(k)).filter((idx) => idx !== undefined);
        for (const idx of railIndices) {
          if (idx === undefined || !roads[idx]) continue;
          const [a, b, type, d] = roads[idx];
          if (type === 'sea' || (d.match(/M/g) || []).length > 1) continue;
          const ca = cityById.get(a);
          const cb = cityById.get(b);
          if (!ca || !cb) continue;
          const len = details?.lengths?.[idx] || Math.hypot(ca.xy[0] - cb.xy[0], ca.xy[1] - cb.xy[1]);
          cands.push({
            i: idx,
            type,
            d,
            len,
            mx: (ca.xy[0] + cb.xy[0]) / 2,
            my: (ca.xy[1] + cb.xy[1]) / 2,
          });
        }
        let picked = cands.length <= 12 ? cands : selectDistributedRoutes(cands, 12, 42);
        if (picked.length < Math.min(12, cands.length)) {
          const used = new Set(picked.map((p) => p.i));
          for (const c of cands) {
            if (picked.length >= 12) break;
            if (!used.has(c.i)) {
              picked.push(c);
              used.add(c.i);
            }
          }
        }
        picked.forEach((c, idx) => addTrainMover(c, idx));
      }
    }
    refreshMarchRoute(win.__atlas.selected);
    ensureLoop();
  }

  // Update legend with concise caravan entry
  const lgShip = doc.querySelector('#legendBox .lg-ship')?.parentElement;
  if (lgShip && !doc.querySelector('#legendBox .lg-caravan')) {
    const li = doc.createElement('li');
    li.innerHTML = '<span class="lg lg-caravan"></span>行旅商队';
    lgShip.after(li);
  }

  // Player party state (strictly real save site in game surfaces; Chang'an demo in standalone preview)
  let currentSiteId = '';
  let partyPos = null;
  let partyAnim = null;
  const partyTagEl = partyEl.querySelector('.party-tag');
  if (partyTagEl) partyTagEl.textContent = preview ? '旅团示意' : '当前旅团';

  const reducedMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  let rafId = 0;
  let lastTrafficFrame = -Infinity;
  const startTs = win.performance.now();

  function setPartySite(siteId, animate = false) {
    const nextId = siteId && cityById.has(siteId) ? siteId : '';
    if (nextId === currentSiteId && (partyPos || !nextId)) return;
    const oldId = currentSiteId;
    currentSiteId = nextId;
    if (!currentSiteId) {
      partyPos = null;
      partyAnim = null;
      partyEl.toggleAttribute('hidden', true);
      refreshMarchRoute(win.__atlas.selected);
      return;
    }
    const target = cityById.get(currentSiteId).xy;
    if (animate && oldId && oldId !== currentSiteId && !reducedMotion) {
      const route = computeRoute(oldId, currentSiteId, blocked);
      if (route && route.edges.length <= 6) {
        const merged = [];
        for (let i = 0; i < route.edges.length; i++) {
          const edgeIdx = route.edges[i];
          const [a, , , d] = roads[edgeIdx];
          if ((d.match(/M/g) || []).length > 1) continue;
          const s = samplePathPoints(doc, d, Math.max(18, Math.ceil(details.lengths[edgeIdx] / 1.4)));
          if (!s) continue;
          const pts = a === route.stops[i] ? s.pts : s.pts.slice().reverse();
          merged.push(...(merged.length ? pts.slice(1) : pts));
        }
        if (merged.length >= 2) {
          partyAnim = { pts: merged, t0: win.performance.now(), duration: 1450 };
          partyPos = [merged[0][0], merged[0][1]];
          refreshMarchRoute(win.__atlas.selected);
          ensureLoop();
          return;
        }
      }
    }
    partyAnim = null;
    partyPos = [target[0], target[1]];
    refreshMarchRoute(win.__atlas.selected);
    syncStatic();
  }

  let hostSite = currentSite;
  function detectDomCurrentSite() {
    if (preview || hostSite !== undefined) return;
    const curPin = doc.querySelector('.city-pin.is-hmi-current[data-city]');
    setPartySite(curPin ? curPin.dataset.city : '', Boolean(currentSiteId && curPin));
  }

  function refreshMarchRoute(selectedId) {
    const routesEnabled = chkRoads ? chkRoads.checked : true;
    if (!routesEnabled || !currentSiteId || !selectedId || selectedId === currentSiteId) {
      roadCtrl.setMarchPath([]);
      if (marchSummary) marchSummary.hidden = true;
      return;
    }
    const route = computeRoute(currentSiteId, selectedId, blocked);
    if (!route) {
      roadCtrl.setMarchPath([]);
      if (marchSummary) marchSummary.hidden = true;
      return;
    }
    roadCtrl.setMarchPath(route.edges, route.stops);
    if (!marchSummary) return;
    const fromName = cityById.get(currentSiteId)?.city || currentSiteId;
    const viaNames = route.stops.slice(1, -1).map((id) => cityById.get(id)?.city || id);
    const chips = [];
    if (railState?.unlocked && railState.edgeKeys?.length && route.edgeKeys?.length) {
      const railSet = new Set(railState.edgeKeys);
      const railEdgeIdxSet = roadCtrl.resolveRailEdges
        ? new Set(roadCtrl.resolveRailEdges(railState.edgeKeys))
        : null;
      let railHits = 0;
      let railDur = 0;
      for (let i = 0; i < route.edgeKeys.length; i++) {
        const d = route.edgeDays?.[i] ?? 0;
        if (railSet.has(route.edgeKeys[i]) || (railEdgeIdxSet && railEdgeIdxSet.has(route.edges[i]))) {
          railHits += 1;
          railDur += d / 2.2;
        } else {
          railDur += d;
        }
      }
      if (railHits > 0) {
        const railTotalDays = Math.max(1, Math.ceil(railDur));
        chips.push(`萌铁 ${railHits}/${route.edgeKeys.length} 段 · 约 ${railTotalDays} 日`);
      }
    }
    if (route.wildDays) chips.push('无驿路段耗时 ×2');
    if (route.hasSea) chips.push('含渡海');
    if (route.hasMountain) chips.push('越山道');
    if (route.hasDesert) chips.push('经沙道');
    const viaText =
      viaNames.length === 0
        ? (route.wildDays ? '离开商路' : '直达相邻驿路')
        : viaNames.length <= 4
          ? `途经 ${viaNames.join(' → ')}`
          : `途经 ${viaNames.slice(0, 2).join(' → ')} … 共 ${viaNames.length} 站`;
    const badgeLabel = preview ? '行军示意' : '常速行程';
    marchSummary.innerHTML =
      `<div class="ms-top"><span class="ms-badge">${badgeLabel}</span><strong>自 ${fromName} 约 ${route.totalDays} 日</strong><span class="ms-km">约 ${route.totalKm} 公里</span></div>` +
      `<div class="ms-sub"><span>${viaText}</span>${chips.length ? `<span class="ms-chips">${chips.map((c) => `<i>${c}</i>`).join('')}</span>` : ''}</div>`;
    marchSummary.hidden = false;
  }

  roadCtrl.onSelect(refreshMarchRoute);

  // 由宿主同步暂停状态，避免旧 iframe 的观察器挂在宿主的 screen 节点上。
  let vpW = vp.clientWidth;
  let vpH = vp.clientHeight;
  function isActiveTerrain() {
    return (
      !root.classList.contains('duchies') &&
      !doc.hidden &&
      !doc.documentElement.hasAttribute('data-hmi-paused')
    );
  }

  function syncStatic() {
    const cam = win.__atlas?.cam;
    if (!cam) return;
    const { x, y, s } = cam;
    const level = vp.dataset.level || 'world';
    const roadsOn = chkRoads ? chkRoads.checked : true;
    const postsVisible = isActiveTerrain() && showTraffic && roadsOn && level !== 'world';

    for (const p of postItems) {
      if (!postsVisible || (level === 'region' && p.tier !== 'main')) {
        p.el.toggleAttribute('hidden', true);
        continue;
      }
      const u = x + p.x * s;
      const v = y + p.y * s;
      const inside = u > -24 && v > -24 && u < vpW + 24 && v < vpH + 24;
      p.el.toggleAttribute('hidden', !inside);
      if (inside) {
        p.el.style.transform = `translate3d(${Math.round(u)}px,${Math.round(v)}px,0)`;
      }
    }

    // Player party token
    if (!isActiveTerrain() || !partyPos || vp.dataset.showCities === '0') {
      partyEl.toggleAttribute('hidden', true);
    } else {
      const ox = partyAnim ? 0 : s >= 8 ? 48 : level === 'local' ? 34 : level === 'region' ? 20 : 12;
      const oy = partyAnim ? 0 : level === 'local' ? -14 : level === 'region' ? -4 : -2;
      const u = x + partyPos[0] * s + ox;
      const v = y + partyPos[1] * s + oy;
      const inside = u > -36 && v > -36 && u < vpW + 36 && v < vpH + 36;
      partyEl.toggleAttribute('hidden', !inside);
      if (inside) {
        partyEl.style.transform = `translate3d(${Math.round(u)}px,${Math.round(v)}px,0)`;
      }
    }
  }

  function renderMovers(now) {
    const cam = win.__atlas?.cam;
    if (!cam) return;
    const { x, y, s } = cam;
    const level = vp.dataset.level || 'world';
    const roadsOn = chkRoads ? chkRoads.checked : true;
    const trafficOn = isActiveTerrain() && showTraffic && roadsOn && level !== 'world';
    const chkRail = doc.getElementById('chkRail');
    const railOn = !chkRail || chkRail.checked;
    const elapsed = (now - startTs) / 1000;

    if (partyAnim) {
      const t = clamp((now - partyAnim.t0) / partyAnim.duration, 0, 1);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const pt = lerpPolyline(partyAnim.pts, eased);
      partyPos = [pt.x, pt.y];
      partyEl.classList.toggle('is-flipped', pt.dx < -0.05);
      if (t >= 1) {
        const target = cityById.get(currentSiteId)?.xy;
        if (target) partyPos = [target[0], target[1]];
        partyAnim = null;
      }
      syncStatic();
    }

    for (let i = 0; i < movers.length; i++) {
      const m = movers[i];
      if (
        !trafficOn ||
        (m.kind === 'train' && !railOn) ||
        (level === 'region' && m.kind === 'caravan' && m.tier !== 'main')
      ) {
        m.el.toggleAttribute('hidden', true);
        continue;
      }
      const tCycle = (reducedMotion ? m.phase : elapsed + m.phase) % m.cycleSec;
      const half = m.travelSec + m.pauseSec;
      let u;
      let forward = true;
      if (tCycle < m.travelSec) {
        u = tCycle / m.travelSec;
      } else if (tCycle < half) {
        u = 1;
      } else if (tCycle < half + m.travelSec) {
        u = 1 - (tCycle - half) / m.travelSec;
        forward = false;
      } else {
        u = 0;
      }
      const pt = lerpPolyline(m.pts, u);
      const sx = x + pt.x * s;
      const sy = y + pt.y * s;
      const inside = sx > -28 && sy > -28 && sx < vpW + 28 && sy < vpH + 28;
      m.el.toggleAttribute('hidden', !inside);
      if (!inside) continue;
      const dirX = forward ? pt.dx : -pt.dx;
      const flip = dirX < -0.04;
      if (flip !== m.flipped) {
        m.flipped = flip;
        m.el.classList.toggle('is-flipped', flip);
      }
      // Fade gently at city gates so caravans enter/leave smoothly
      const edgeFade = Math.min(u / 0.08, (1 - u) / 0.08, 1);
      const bob =
        reducedMotion || m.kind === 'train'
          ? 0
          : Math.sin(elapsed * (m.kind === 'ship' ? 2.4 : 4.8) + m.bobPhase) * (m.kind === 'ship' ? 1.1 : 0.75);
      const opacity = edgeFade.toFixed(2);
      const transform = `translate3d(${sx.toFixed(1)}px,${(sy + bob).toFixed(1)}px,0)`;
      if (m.opacity !== opacity) m.el.style.opacity = m.opacity = opacity;
      if (m.transform !== transform) m.el.style.transform = m.transform = transform;
    }
  }

  function shouldAnimate() {
    if (!vp.isConnected || !isActiveTerrain()) return false;
    if (partyAnim) return true;
    const roadsOn = chkRoads ? chkRoads.checked : true;
    const level = vp.dataset.level || 'world';
    return showTraffic && roadsOn && level !== 'world' && !reducedMotion;
  }

  function tick(now) {
    rafId = 0;
    if (!vp.isConnected) return;
    // 静止镜头下商船、商队移动很慢，按时间采样；镜头变化或旅团行军仍逐帧跟随。
    if (partyAnim || now - lastTrafficFrame >= 1000 / 60 - 0.5) {
      lastTrafficFrame = now;
      renderMovers(now);
    }
    if (shouldAnimate()) {
      rafId = win.requestAnimationFrame(tick);
    }
  }

  function ensureLoop() {
    lastTrafficFrame = -Infinity;
    if (doc.documentElement.hasAttribute('data-hmi-paused')) {
      if (rafId) {
        win.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    syncStatic();
    if (!vp.isConnected) return;
    if (!rafId) {
      if (shouldAnimate()) {
        rafId = win.requestAnimationFrame(tick);
      } else {
        renderMovers(win.performance.now());
      }
    }
  }

  // Observe camera, layers, duchy mode, and host current-site updates
  const camObserver = new win.MutationObserver(() => {
    ensureLoop();
  });
  camObserver.observe(relief, { attributes: true, attributeFilter: ['style'] });
  camObserver.observe(vp, { attributes: true, attributeFilter: ['data-level', 'data-show-cities'] });
  camObserver.observe(root, { attributes: true, attributeFilter: ['class'] });
  camObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-hmi-paused'] });
  new win.ResizeObserver(() => {
    vpW = vp.clientWidth;
    vpH = vp.clientHeight;
    ensureLoop();
  }).observe(vp);

  if (!preview) {
    const pinObserver = new win.MutationObserver(detectDomCurrentSite);
    pinObserver.observe(pinLayer, { attributes: true, subtree: true, attributeFilter: ['class'] });
    win.addEventListener('message', (e) => {
      if (e.source !== win.parent || e.data?.type !== 'hmi:atlas') return;
      if (surface === 'main' && 'railways' in e.data) {
        roadCtrl.setRailways?.(e.data.railways);
        setRailways(e.data.railways);
      }
      if (typeof e.data.currentSite === 'string') {
        blocked = e.data.blocked || [];
        if (surface === 'main') roadCtrl.setTrade(e.data.trade);
        hostSite = e.data.currentSite;
        setPartySite(hostSite, Boolean(currentSiteId));
        refreshMarchRoute(win.__atlas.selected);
      }
    });
  }
  doc.getElementById('layerMenu')?.addEventListener('change', (e) => {
    if (e.target?.id === 'chkRail') {
      ensureLoop();
      renderMovers(win.performance.now());
    }
  });

  if (chkTraffic) {
    chkTraffic.addEventListener('change', () => {
      showTraffic = chkTraffic.checked;
      ensureLoop();
      if (!showTraffic) renderMovers(win.performance.now());
    });
  }
  if (chkRoads) {
    chkRoads.addEventListener('change', () => {
      refreshMarchRoute(win.__atlas.selected);
      ensureLoop();
    });
  }
  doc.addEventListener('visibilitychange', () => {
    if (!doc.hidden) ensureLoop();
  });

  if (preview) {
    setPartySite('s_changan', false);
  } else if (hostSite) {
    setPartySite(hostSite, false);
  } else {
    detectDomCurrentSite();
  }
  if (railways) setRailways(railways);
  ensureLoop();

  return {
    setCurrentSite: setPartySite,
    setRailways,
    computeRoute,
    getCounts: () => ({
      posts: postItems.length,
      caravans: movers.filter((m) => m.kind === 'caravan').length,
      ships: movers.filter((m) => m.kind === 'ship').length,
      trains: movers.filter((m) => m.kind === 'train').length,
    }),
  };
}

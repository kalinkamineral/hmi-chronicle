// A read-only map lens. All camera, city selection and live realm events remain with the atlas.
import { mountRealms } from './realm-layer.mjs?v=48ba2c5d';
import { installRoads } from './roads.mjs?v=48ba2c5d';
import { installTravelLife } from './travel-life.mjs?v=48ba2c5d';
let dataset,realmData;
async function readAsset(name) {
  const response = await fetch('/hmi-chronicle/assets/duchies/' + name, { cache: 'no-cache' });
  if (!response.ok) throw Error(`${name}: HTTP ${response.status}`);
  return name.endsWith('.json') ? response.json() : response.text();
}
export async function loadTravelMap(win, options) {
  const frame = win.frameElement;
  const [roads, details, trails] = await Promise.all([readAsset('roads.json'), readAsset('road-details.json'), readAsset('trails.json')]);
  if (frame && !frame.isConnected) return;
  const roadCtrl = installRoads(win, roads, details, trails);
  const state = options();
  installTravelLife(win, { roadCtrl, ...state });
  if (state.surface === 'main') {
    roadCtrl.setTrade(state.trade);
    if (state.railways) roadCtrl.setRailways(state.railways);
  }
}
export function installDuchies(frame, { preview = false, surface = 'preview' } = {}) {
  const win = frame.contentWindow,
    doc = frame.contentDocument,
    atlas = win.__atlas;
  const $ = (id) => doc.getElementById(id);
  const root = $('root'),
    vp = $('vp'),
    relief = $('relief'),
    king = $('chkKingdom');
  const css = doc.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/hmi-chronicle/css/duchies.css?v=48ba2c5d';
  doc.head.append(css);
  root.dataset.surface = surface;
  let live;
  const scTroop = $('scTroop');
  let scBuildings = $('scBuildings');
  if (!scBuildings && scTroop) {
    scBuildings = doc.createElement('div');
    scBuildings.id = 'scBuildings';
    scBuildings.className = 'sc-buildings';
    scBuildings.hidden = true;
    scTroop.after(scBuildings);
  }
  const updateSiteBuildings = () => {
    if (!scBuildings) return;
    const code = atlas.selected;
    const bInfo = code ? live?.siteBuildings?.[code] : null;
    if (!bInfo || (!bInfo.specials?.length && !bInfo.generic?.length)) {
      scBuildings.replaceChildren();
      scBuildings.hidden = true;
      return;
    }
    scBuildings.replaceChildren();
    const head = doc.createElement('div');
    head.className = 'sc-bldg-head';
    const title = doc.createElement('strong');
    title.textContent = '城邑建筑与奇观';
    head.append(title);
    if (bInfo.coastal) {
      const tag = doc.createElement('span');
      tag.className = 'sc-bldg-tag is-coastal';
      tag.textContent = '沿海港埠';
      head.append(tag);
    }
    scBuildings.append(head);
    if (bInfo.specials?.length) {
      const list = doc.createElement('div');
      list.className = 'sc-bldg-specials';
      for (const sp of bInfo.specials) {
        const row = doc.createElement('div');
        row.className = `sc-bldg-special ${sp.built ? 'is-built' : 'is-slot'}`;
        const top = doc.createElement('div');
        top.className = 'sc-bldg-sp-top';
        const name = doc.createElement('strong');
        name.textContent = sp.name;
        top.append(name);
        const badges = doc.createElement('span');
        badges.className = 'sc-bldg-badges';
        const isHm = sp.source === 'hm_mod' || sp.source === '幻萌';
        const srcTag = doc.createElement('em');
        srcTag.className = `sc-bldg-tag ${isHm ? 'is-hm' : 'is-vanilla'}`;
        srcTag.textContent = isHm ? '幻萌' : '原版';
        const stTag = doc.createElement('em');
        stTag.className = `sc-bldg-tag ${sp.built ? 'is-built' : 'is-slot'}`;
        stTag.textContent = sp.playerBuilt ? '已落成' : sp.built ? '867 既有' : '可兴建';
        badges.append(srcTag, stTag);
        top.append(badges);
        row.append(top);
        if (sp.effectSummary) {
          const eff = doc.createElement('div');
          eff.className = 'sc-bldg-eff';
          eff.textContent = sp.effectSummary;
          row.append(eff);
        }
        if (sp.desc) {
          const desc = doc.createElement('div');
          desc.className = 'sc-bldg-desc';
          desc.textContent = sp.desc;
          row.append(desc);
        }
        list.append(row);
      }
      scBuildings.append(list);
    }
    if (bInfo.generic?.length) {
      const glist = doc.createElement('div');
      glist.className = 'sc-bldg-generics';
      for (const g of bInfo.generic) {
        const item = doc.createElement('div');
        item.className = 'sc-bldg-generic';
        const n = doc.createElement('span');
        n.className = 'sc-bldg-g-name';
        n.textContent = g.name;
        const lv = doc.createElement('b');
        lv.className = 'sc-bldg-g-lv';
        lv.textContent = `Lv.${g.level}/${g.maxLevel}`;
        item.append(n, lv);
        glist.append(item);
      }
      scBuildings.append(glist);
    }
    scBuildings.hidden = false;
  };
  new win.MutationObserver(updateSiteBuildings).observe($('scName'), { childList: true });
  new win.MutationObserver(updateSiteBuildings).observe($('siteCard'), { attributes: true, attributeFilter: ['hidden'] });
  root.classList.add('ink-only');
  king.parentElement.insertAdjacentHTML(
    'beforebegin',
    `<label class="lm-item"><input id="chkRealms" type="checkbox"> 势力版图</label>
    <label class="lm-item"><input id="chkRegions" type="checkbox"> 867 王国分区</label>
    <label class="lm-item"><input id="chkDuchies" type="checkbox"> 867 法理公爵领</label>
    <label class="lm-item" id="dInkRow" hidden><input id="dInk" type="checkbox" checked> 仅画界线</label>`
  );
  const toggle = $('chkDuchies'),
    kingdom = $('chkRegions'),politics=$('chkRealms');
  let realmMode=false,realms;
  win.addEventListener('message',e=>{
    if(e.source!==win.parent||e.data?.type!=='hmi:atlas')return;
    live=e.data;
    updateSiteBuildings();
    if(pins)syncPins();
    if(!realmMode)return;
    realms.update(live);clearHover();
    if(selected)choose(selected);else draw();
  });
  king.nextSibling.textContent = ' 行旅图叠加王国界';
  const types = {
    city_holding: '城市',
    castle_holding: '城堡',
    tribal_holding: '部落聚落',
    nomad_holding: '游牧营地',
    herder_holding: '牧民聚落',
    none: '岛屿地名',
  };
  let blocks,
    kingOrder,
    kingMode = false;
  const owner = new Map();
  root.insertAdjacentHTML(
    'beforeend',
    `<section id="duchyCard" aria-label="法理分区详情" hidden></section><div id="dTip" hidden></div><div id="dLoading" hidden></div>`
  );
  const card = $('duchyCard'),
    tip = $('dTip'),
    loading = $('dLoading');
  let regions,
    paths,
    selected,
    hovered,
    vector,
    labels,
    pins,
    sorted,
    active = false,
    loadingMap = false,
    drawRaf = 0;
  const bySite = new Map();
  function scheduleDraw() {
    if (drawRaf || !active || !vp.isConnected || doc.documentElement.hasAttribute('data-hmi-paused')) return;
    drawRaf = win.requestAnimationFrame(() => {
      drawRaf = 0;
      draw();
    });
  }
  const showError = (error) => {
    loading.hidden = false;
    loading.textContent = '地图图层加载失败：' + error.message;
    console.error(error);
  };
  loadTravelMap(win, () => ({ preview, surface, currentSite: live?.currentSite, blocked: live?.blocked, trade: live?.trade || [], railways: live?.railways || null })).catch(showError);
  function clearHover() {
    hovered?.classList.remove('over');
    hovered = null;
    tip.hidden = true;
  }
  function choose(n) {
    if (selected) for (const path of paths.get(selected)) path.classList.remove('chosen');
    selected = n;
    card.hidden = !n;
    root.classList.toggle('duchy-detail', !!n);
    draw();
    if (!n) return;
    const region = kingMode ? blocks[n] : regions[n];
    for (const path of paths.get(n)) path.classList.add('chosen');
    const group = kingMode
      ? region.members.map((d) => [regions[d].name, d, regions[d].counties.flatMap((c) => c[2])])
      : region.counties;
    const count = kingMode ? `${group.length} 个公爵领` : `${group.length} 个伯爵领`;
    const kicker = realmMode?'势力版图　／　王国分区':kingMode ? '867 年　／　法理王国' : region.kingdom + '　／　法理公爵领';
    card.innerHTML = `<button id="dClose" aria-label="关闭领地详情">×</button>
      <div class="dk-kicker">${kicker}</div>
      <div class="dk-title"><strong>${region.name}</strong><button id="dLocate" title="聚焦本领" aria-label="聚焦本领">⌖</button><small>${count}</small></div>
      <div class="dk-list"></div>`;
    if (kingMode && region.town) {
      const [code, label, x, y, countyId, kind] = region.town;
      const county = region.members.flatMap((d) => regions[d].counties).find((c) => c[1] === countyId);
      const town = doc.createElement('button');
      town.className = 'dk-town';
      town.innerHTML = `<strong>${label}</strong><span>${county[0]} · ${types[kind]}</span><b>⌖</b>`;
      town.title = (kind === 'none' ? '定位岛屿 · ' : '定位次级城 · ') + label;
      town.onclick = () => atlas.flyTo(x, y, Math.max(4.5, atlas.cam.s), 420);
      card.querySelector('.dk-list').before(town);
      if (kind !== 'none' && doc.querySelector(`.city-pin[data-city="${code}"]`)) {
        const visit = doc.createElement('button');
        visit.className = 'dk-visit';
        visit.textContent = '在行旅图查看' + label + ' ›';
        visit.onclick = () => {
          modes[realmMode ? 'realms' : 'kingdom'].click();
          atlas.select(code);
        };
        town.after(visit);
      }
    }
    for (const [name, id, sites] of group) {
      const line = doc.createElement('div');
      line.className = 'dk-county';
      const county = doc.createElement(kingMode ? 'button' : 'span');
      county.textContent = name;
      if (kingMode) {
        county.className = 'dk-member';
        county.title = '查看' + name + '公爵领';
        county.onclick = () => {
          toggle.click();
          choose(id);
          $('dLocate').click();
        };
      }
      line.append(county);
      const cities = doc.createElement('div');
      line.append(cities);
      if(realmMode){
        const info=realms.describe(id); const badge=doc.createElement('span');
        badge.className='dk-allegiance';badge.style.setProperty('--swatch',info.color);
        badge.textContent=info.name;badge.title=info.source;cities.append(badge);
        if (info.note) {
          const more = doc.createElement('details');
          more.className = 'dk-evidence';
          const summary = doc.createElement('summary');
          summary.textContent = info.source === '多方' ? '分治明细' : '归属依据';
          more.append(summary, info.source === '多方' ? '开局图册所载　' + info.note : info.note);
          cities.append(more);
        }
      }else if (kingMode && !sites.length) cities.textContent = regions[id].counties.length + ' 个伯爵领';
      for (const [code, label] of sites) {
        const pin = pins.find((p) => p.code === code);
        const node = doc.createElement(pin ? 'button' : 'span');
        node.textContent = label;
        if (pin) {
          node.style.setProperty('--swatch', pin.el.style.getPropertyValue('--fc') || pin.color);
          node.dataset.marker = code;
          node.onclick = () => atlas.select(code);
        } else node.title = '仅有底册记录，暂无独立地图坐标';
        cities.append(node);
      }
      card.querySelector('.dk-list').append(line);
    }
    $('dClose').onclick = () => choose(null);
    $('dLocate').onclick = () => {
      const [x, y, r, b] = region.box;
      atlas.flyTo(
        (x + r) / 2,
        (y + b) / 2,
        Math.min((win.innerWidth * 0.55) / (r - x), (win.innerHeight * 0.55) / (b - y)),
        460
      );
    };
  }
  function draw() {
    if (!active || !atlas.cam || doc.documentElement.hasAttribute('data-hmi-paused')) return;
    const { x, y, s } = atlas.cam,
      w = vp.clientWidth,
      h = vp.clientHeight,
      isCompact = doc.documentElement.getAttribute('data-hmi-ui') === 'mobile' || win.innerWidth <= 760 || Boolean(win.matchMedia?.('(pointer: coarse)').matches),
      dpr = Math.min(isCompact ? 1.5 : 2, win.devicePixelRatio || 1);
    if (!w || !h) return;
    // Change the vector viewport rather than magnifying the atlas texture as a bitmap.
    vector.setAttribute('viewBox', `${-x / s} ${-y / s} ${w / s} ${h / s}`);
    vector.style.setProperty('--border', Math.min(1.9, 0.65 + s * 0.35));
    const distant = realmMode || (kingMode && s <= 2.65);
    if (root.classList.contains('dk-wide') !== distant) clearHover();
    root.classList.toggle('dk-wide', distant);
    const ctx = labels.getContext('2d');
    if (labels.width !== Math.round(w * dpr) || labels.height !== Math.round(h * dpr)) {
      labels.width = Math.round(w * dpr);
      labels.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const occupied = [];
    const collision = (cx, cy, rx, ry) =>
      occupied.some(([a, b, c, d]) => Math.abs(a - cx) < c + rx + 3 && Math.abs(b - cy) < d + ry + 2);
    const showCities = vp.dataset.showCities === '1';
    const visiblePins = [];
    for (const pin of pins) {
      const [wx, wy] = kingMode ? pin.kingXY : pin.xy;
      const px = x + s * wx,
        py = y + s * wy;
      const localPin = selected && selected === (kingMode ? owner.get(pin.code) : bySite.get(pin.code));
      const focused = pin.code === atlas.selected || localPin;
      const hide =
        !showCities ||
        (pin.town && !kingMode) ||
        (pin.secondary && !focused && (s < (realmMode ? 2.8 : 1.85) || collision(px, py, 5, 5))) ||
        px < 0 ||
        py < 0 ||
        px > w ||
        py > h ||
        (s < 1.38 && !pin.capital && !localPin && pin.code !== atlas.selected);
      pin.el.toggleAttribute('hidden', hide);
      if (hide) continue;
      pin.el.style.transform = `translate(${px}px,${py}px)`;
      pin.el.classList.toggle('picked', pin.code === atlas.selected);
      occupied.push([px, py, 6, 6]);
      visiblePins.push({pin, px, py, focused});
    }
    // Place names after reserving the points. A capital's name may change
    // sides when zooming, but should never swallow an adjacent selectable town.
    for (const {pin, px, py, focused} of visiblePins) {
      const big = s >= (pin.secondary ? 4 : kingMode ? 3.25 : 3.7) || focused;
      const labelW = pin.secondary ? pin.name.length * 11 + 12 : pin.name.length * 12 + 16;
      const right = big && px + labelW + 10 < w && !collision(px + labelW / 2 + 10, py, labelW / 2, 10);
      const left = big && !right && px > labelW + 10 && !collision(px - labelW / 2 - 10, py, labelW / 2, 10);
      const titled = left || right;
      pin.el.classList.toggle('left', left);
      pin.el.classList.toggle('titled', titled);
      if (titled) occupied.push([px + (left ? -1 : 1) * (labelW / 2 + 10), py, labelW / 2, 10]);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if(realmMode) {
      for(const r of realms.labels){
        const [ax,ay,area]=r.wide, size=Math.sqrt(area)*s;
        if(size<Math.max(52,r.name.length*12))continue;
        const font=Math.min(36,Math.round(11+size*.064));
        ctx.font=`bold ${font}px KingHwaOldSong, SimSun, serif`;
        ctx.letterSpacing=Math.min(9,Math.floor(size/41))+'px';
        const half=ctx.measureText(r.name).width/2;
        const candidates=[[ax,ay],...r.alternates];
        find:for(const [wx,wy] of candidates){
          const px=Math.round(x+wx*s),py=Math.round(y+wy*s);
          if(px-half<4||px+half>w-4||py<font||py>h-font)continue;
          for(const [dx,dy] of [[0,0],[0,-1],[0,1],[1,0],[-1,0],[0,-2],[0,2]]){
            const cx=px+dx*font,cy=py+dy*(font+3);
            if(cx-half<4||cx+half>w-4||cy<font||cy>h-font||Math.hypot(cx-px,cy-py)>.31*size||collision(cx,cy,half+5,font*.6))continue;
            ctx.lineWidth=Math.min(4,font*.155);ctx.strokeStyle='rgba(255,244,216,.83)';ctx.fillStyle='#25201d';
            ctx.strokeText(r.name,cx,cy);ctx.fillText(r.name,cx,cy);
            occupied.push([cx,cy,half+5,font*.65]);break find;
          }
        }
      }
      if(s<1.6)return;
    }
    const view = distant ? 'wide' : 'local';
    for (const r of kingMode ? kingOrder[view] : sorted) {
      const [ax, ay, area] = kingMode ? r[view] : [...r.center, r.area];
      if(realmMode && r.members.some(d=>realms.describe(d).name===r.name))continue;
      const size = Math.sqrt(area) * s;
      if (size < (kingMode ? Math.max(29, r.name.length * 9) : Math.max(46, r.name.length * 13))) continue;
      const px = x + ax * s,
        py = y + ay * s;
      if (px < 12 || py < 14 || px > w - 12 || py > h - 14) continue;
      const fontSize = realmMode ? Math.min(16,Math.round(10+size*.023)) : kingMode
        ? Math.min(28, Math.round(11 + size * 0.063))
        : Math.max(12, Math.min(22, Math.round(11 + size * 0.043)));
      const space = realmMode?1:kingMode ? Math.max(1, Math.min(7, Math.floor(size / 39))) : size > 130 ? 3 : 1;
      ctx.font = `bold ${fontSize}px KingHwaOldSong, SimSun, serif`;
      ctx.letterSpacing = space + 'px';
      const half = ctx.measureText(r.name).width / 2;
      if (px - half < 0 || px + half > w) continue;
      for (const dy of [0, -fontSize - 3, fontSize + 4]) {
        if (dy && size < (kingMode ? 43 : 78)) break;
        if(py+dy<fontSize*.6||py+dy>h-fontSize*.6)continue;
        if (collision(px, py + dy, half + 3, fontSize * 0.58)) continue;
        const cx = Math.round(px),
          cy = Math.round(py + dy);
        ctx.lineWidth = kingMode ? Math.min(3.2, fontSize * 0.15) : 2.8;
        ctx.strokeStyle = kingMode ? 'rgba(255,245,219,.75)' : 'rgba(255,244,211,.62)';
        ctx.fillStyle = realmMode?'#524136':'#322922';
        ctx.strokeText(r.name, cx, cy);
        ctx.fillText(r.name, cx, cy);
        occupied.push([cx, cy, half, fontSize * 0.58]);
        break;
      }
    }
  }
  function syncPins() {
    for (const p of pins) {
      if (p.town) continue;
      const fc = p.source.style.getPropertyValue('--fc');
      p.el.style.setProperty('--fc', fc || p.color);
      p.el.classList.toggle(
        'current',
        p.source.classList.contains('is-hmi-current') || p.source.classList.contains('is-hmi-preview')
      );
      p.el.classList.toggle('dimmed', p.source.classList.contains('is-hmi-dimmed'));
      p.el.title = p.source.querySelector('.city-hit').title || p.name;
    }
    if (selected)
      for (const button of card.querySelectorAll('[data-marker]')) {
        button.style.setProperty(
          '--swatch',
          pins.find((p) => p.code === button.dataset.marker).el.style.getPropertyValue('--fc')
        );
      }
  }
  function mount(data, svg, kingdoms) {
    blocks = kingdoms;
    kingOrder = Object.fromEntries(
      ['local', 'wide'].map((v) => [v, Object.values(blocks).sort((a, b) => b[v][2] - a[v][2])])
    );
    regions = data;
    sorted = Object.values(data).sort((a, b) => b.area - a.area);
    // The local SVG is generated exclusively from numeric coordinates and palette constants.
    const plate = doc.createElement('div');
    plate.id = 'dkPlate';
    plate.innerHTML = svg;
    vp.append(plate);
    vector = plate.firstElementChild;
    vector.querySelector('rect').remove();
    paths = new Map();
    for (const shape of plate.querySelectorAll('path[data-n],path[data-k]')) {
      const key = shape.dataset.n || shape.dataset.k;
      if (!paths.has(key)) paths.set(key, []);
      paths.get(key).push(shape);
    }
    labels = doc.createElement('canvas');
    labels.id = 'dkLabels';
    vp.append(labels);
    const markers = doc.createElement('div');
    markers.id = 'dkPins';
    vp.append(markers);
    pins = [];
    for (const [i, r] of Object.entries(data))
      for (const [, , sites] of r.counties) {
        for (const [code, name, x, y, , color] of sites) {
          bySite.set(code, i);
          if (x === undefined && !atlas.chartPositions[code]) continue;
          const source = doc.querySelector(`.city-pin[data-city="${code}"]`);
          if (!source) continue;
          const el = doc.createElement('button');
          el.dataset.city = code;
          el.setAttribute('aria-label', name);
          el.innerHTML = '<i></i><span></span>';
          el.lastChild.textContent = name;
          const capital = source.classList.contains('is-capital');
          const secondary = source.classList.contains('secondary');
          el.classList.toggle('capital', capital);
          el.classList.toggle('secondary', secondary);
          el.addEventListener('click', (e) => {
            if (e.detail === 0) atlas.select(code);
          });
          markers.append(el);
          pins.push({ el, code, name, x, y, color, source, capital, secondary });
        }
      }
    for (const [k, r] of Object.entries(blocks)) {
      for (const d of r.members)
        for (const [, , sites] of data[d].counties) for (const [code] of sites) owner.set(code, k);
      if (!r.town) continue;
      const [code, name, x, y, , kind] = r.town;
      owner.set(code, k);
      const el = doc.createElement('button');
      el.className = 'town secondary';
      el.dataset.town = k;
      el.title = `${name} · ${r.name}${kind === 'none' ? '' : '次级城'} · ${types[kind]}`;
      el.setAttribute('aria-label', el.title);
      el.innerHTML = '<i></i><span></span>';
      el.lastChild.textContent = name;
      el.onclick = (e) => {
        if (e.detail === 0) {
          atlas.clear();
          choose(k);
        }
      };
      markers.append(el);
      pins.push({ el, code, name, x, y, town: true, capital: false, secondary: true });
    }
    for (const pin of pins) {
      pin.xy = atlas.chartPositions[pin.code] || [pin.x, pin.y];
      pin.kingXY = atlas.chartPositions[pin.code] || blocks[owner.get(pin.code)].align?.[pin.code] || [pin.x + 0.5, pin.y + 0.5];
    }
    pins.sort((p, q) => Number(p.secondary) - Number(q.secondary) || Number(q.capital) - Number(p.capital));
    syncPins();
    const highlights = new win.MutationObserver(syncPins);
    for (const p of pins)
      if (!p.town) highlights.observe(p.source, { attributes: true, attributeFilter: ['class'] });
    const watch = new win.MutationObserver(scheduleDraw);
    watch.observe(relief, { attributes: true, attributeFilter: ['style'] });
    watch.observe(vp, { attributes: true, attributeFilter: ['data-show-cities'] });
    watch.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-hmi-paused', 'data-hmi-ui'] });
    new win.ResizeObserver(scheduleDraw).observe(vp);
    const onSelection = () => {
      if (!active) return;
      if (atlas.selected) {
        choose(null);
        clearHover();
      }
      scheduleDraw();
    };
    new win.MutationObserver(onSelection).observe($('siteCard'), {
      attributes: true,
      attributeFilter: ['hidden'],
    });

    vp.addEventListener('pointermove', (e) => {
      if (!active || e.buttons || e.pointerType === 'touch') return;
      const region = e.target.closest('path[data-n], path[data-k], path[data-zone]');
      if (hovered !== region) {
        clearHover();
        if (!region) return;
        hovered = region;
        region.classList.add('over');
        const d = kingMode ? blocks[region.dataset.k||region.dataset.parent] : data[region.dataset.n];
        tip.textContent = realmMode ? `${region.dataset.caption}　／　${d.name}地区` :kingMode
          ? `${d.name}　·　${d.members.length} 个公爵领`
          : `${d.name}　·　${d.kingdom}　/　${d.counties.length} 个伯爵领`;
        tip.hidden = false;
      }
      if (region) {
        tip.style.left = Math.max(4, Math.min(e.clientX + 15, win.innerWidth - tip.offsetWidth - 8)) + 'px';
        tip.style.top = (e.clientY > win.innerHeight - 64 ? e.clientY - 45 : e.clientY + 18) + 'px';
      }
    });
    vp.addEventListener('pointerleave', clearHover);
    let down;
    vp.addEventListener('pointerdown', (e) => {
      clearHover();
      down =
        active && e.isPrimary && e.button === 0 && !e.target.closest('[data-city]')
          ? {
              distance: 0,
              n: e.target.closest('[data-town]')?.dataset.town || e.target.dataset.parent || e.target.dataset.k || e.target.dataset.n,
              x: e.clientX,
              y: e.clientY,
            }
          : null;
    });
    vp.addEventListener('pointermove', (e) => {
      if (!down) return;
      down.distance += Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y);
      down.x = e.clientX;
      down.y = e.clientY;
      if (down.distance >= 6) down = null;
    });
    vp.addEventListener('pointercancel', () => (down = null));
    vp.addEventListener('pointerup', () => {
      if (down && active) choose(down.n);
      down = null;
    });
    win.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') choose(null);
    });
    $('presetBar').addEventListener('click', () => choose(null));
    vp.addEventListener('wheel', clearHover, { passive: true });
  }
  const modes={duchy:toggle,kingdom,realms:politics};
  function syncTabs() {
    const mode=Object.keys(modes).find(k=>modes[k].checked)||'terrain';
    doc.querySelectorAll('[data-dmode]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.dmode===mode)));
  }
  async function change() {
    syncTabs();
    if(loadingMap)return;
    const needsMap=toggle.checked||kingdom.checked||politics.checked;
    if((needsMap&&!regions)||(politics.checked&&!realms)){
      loadingMap=true;loading.hidden=false;loading.textContent='正在展卷…';
      try{
        if(!regions){
          dataset??=Promise.all([readAsset('regions.json'),readAsset('plate.svg'),readAsset('kingdoms.json')]);
          const data = await dataset;
          if (!frame.isConnected) return;
          mount(...data);
        }
        if(politics.checked&&!realms){
          realmData??=readAsset('realms.json');
          const realm = await realmData;
          if (!frame.isConnected) return;
          realms=mountRealms(vector,realm,regions,blocks);
        }
        loading.hidden=true;
      }catch(err){
        if(!regions)dataset=null;
        realmData=null;
        politics.checked=kingdom.checked=toggle.checked=false;
        syncTabs();showError(err);
      }finally{loadingMap=false}
    }
    clearHover();choose(null);
    realmMode=politics.checked;kingMode=kingdom.checked||realmMode;
    active=toggle.checked||kingMode;
    root.classList.toggle('dk-kingdom',kingMode);
    root.classList.toggle('dk-realms',realmMode);
    if(realmMode)realms.update(live);
    if(preview)$('dkKey').innerHTML=realmMode?'<b></b>势力界　<i></i>地区界　<span class="dk-unresolved divided"></span>分治　<span class="dk-unresolved"></span>上级待考':(kingMode?'<b></b>王国界':'<i></i>公爵领界　<b></b>王国界')+'　<em></em>主城　<span class="key-town"></span>次级城';
    $('chkCities').nextSibling.textContent=active?' 城市标记':' 像素城池';
    root.classList.toggle('duchies',active);$('dInkRow').hidden=!toggle.checked;
    if(active)draw();
  }
  for(const input of Object.values(modes))input.addEventListener('change',()=>{
    if(input.checked){
      if(king.checked)king.click();
      for(const other of Object.values(modes))if(input!==other)other.checked=false;
    }
    change();
  });
  $('dInk').addEventListener('change',e=>root.classList.toggle('ink-only',e.target.checked));
  king.addEventListener('change',()=>{
    if(king.checked)for(const input of Object.values(modes))if(input.checked)input.click();
    syncTabs();
  });
  if (preview) {
    root.classList.add('dk-demo');
    $('brand').innerHTML =
      '<div class="dk-seal">圖</div><div><h1>旧大陆舆图</h1><p>公元 867 年 · 正月</p></div>';
    root.insertAdjacentHTML(
      'beforeend',
      `<nav id="dkModes" aria-label="地图模式"><button data-dmode="terrain">行旅</button><button data-dmode="duchy">公爵领</button><button data-dmode="kingdom">王国</button><button data-dmode="realms">势力</button></nav>
    <div id="dkKey"><i></i>公爵领界　<b></b>王国界　<em></em>城市</div>`
    );
    $('dkModes').onclick = (e) => {
      const m = e.target.dataset.dmode;
      if (!m) return;
      if (modes[m] && !modes[m].checked) modes[m].click();
      if (m === 'terrain') {
        for(const input of Object.values(modes))if(input.checked)input.click();
        if (king.checked) king.click();
      }
    };
    const initial = location.hash === '#realms' ? politics : location.hash === '#travel' ? null : kingdom;
    if (initial) initial.checked = true;
    change().then(() => {
      if (!initial) {
        atlas.flyTo(1754, 442, 3.85, 1);
        doc.querySelector('#presetBar .active')?.classList.remove('active');
        return;
      }
      if (!kingMode) return;
      const wide = win.innerWidth >= 760;
      if(realmMode)atlas.flyTo(wide?1719:1670,wide?472:487,wide?Math.min(win.innerWidth/845,1.98):1.24,1);
      else atlas.flyTo(wide ? 1782 : 1692, wide ? 470 : 467, wide ? Math.min(win.innerWidth / 684, 2.4) : 1.6, 1);
      doc
        .querySelectorAll('#presetBar button')
        .forEach((b) => b.classList.toggle('active', b.dataset.preset === 'east'));
    });
  }
}

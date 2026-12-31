import { getCharSkinPref, lookupModCharacter, resolveModCharPortraitUri } from './format.mjs?v=48ba2c5d';
import { mapPeople } from './map-people.mjs?v=48ba2c5d';

// 头像与城市是两个独立的点击目标。原图仍负责城市、镜头和图层开关。
export function installShipgirlMarkers(view, inspect) {
  const { frame, catalog, art } = view;
  const installedDocs = new WeakSet();

  function install() {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win || installedDocs.has(doc)) return;
    const atlas = win.__atlas;
    const layer = doc.getElementById('pinLayer');
    const dataEl = doc.getElementById('data-layers');
    if (!atlas || !layer || !dataEl) return;
    installedDocs.add(doc);

    const $ = (id) => doc.getElementById(id);
    if (!doc.querySelector('link[href="/hmi-chronicle/css/shipgirl-markers.css?v=48ba2c5d"]')) {
      const css = doc.createElement('link');
      css.rel = 'stylesheet';
      css.href = '/hmi-chronicle/css/shipgirl-markers.css?v=48ba2c5d';
      doc.head.append(css);
    }
    const cities = JSON.parse(dataEl.textContent).cities;
    layer.querySelectorAll('.city-hit .medallion').forEach((el) => el.remove());
    const chkRulers = $('chkRulers');
    if (chkRulers?.nextSibling) chkRulers.nextSibling.textContent = ' 舰娘与同行';
    if (chkRulers?.parentElement) {
      chkRulers.parentElement.title = '金框为领主，银框为无直辖记录的人物。点击头像查看同地人物，+数字表示其余人数。';
    }
    const pins = new Map([...layer.querySelectorAll('.city-pin')].map((el) => [el.dataset.city, el]));
    const badges = [];
    let posRaf = 0;

    function position() {
      posRaf = 0;
      if (doc.documentElement?.hasAttribute('data-hmi-paused')) return;
      const cam = atlas.cam;
      if (!cam) return;
      for (const { place, badge } of badges) {
        const [x, y] = badge.mapPoint;
        badge.style.translate = `${Math.round(cam.x + x * cam.s)}px ${Math.round(cam.y + y * cam.s)}px`;
        const pin = pins.get(place.code);
        badge.classList.toggle('is-anchored', !!pin && !pin.hidden && !pin.classList.contains('compact'));
      }
    }

    function schedulePosition() {
      if (posRaf || doc.documentElement?.hasAttribute('data-hmi-paused')) return;
      posRaf = win.requestAnimationFrame(position);
    }

    // 图库或换装只会改变头像与图鉴入口，不会改变人物分组和徽章位置。
    function refreshPortraits() {
      const data = view.peopleMap;
      for (const p of data.people) {
        const mod = lookupModCharacter(p.name, art, { id: p.id });
        p.gallery = mod?.id;
        const skinPref = mod ? getCharSkinPref(mod.id) : null;
        p.avatar = skinPref
          ? resolveModCharPortraitUri(mod, { mode: 'avatar', w: 112 })
          : p.img
            ? new URL(p.img, doc.baseURI).href
            : resolveModCharPortraitUri(mod, { mode: 'avatar', w: 112 });
      }
      for (const { first, crop } of badges) {
        const img = crop.querySelector('img');
        if (!first.avatar) {
          img?.remove();
          continue;
        }
        if (img?.getAttribute('src') === first.avatar) continue;
        const next = doc.createElement('img');
        next.alt = first.name;
        next.draggable = false;
        next.onerror = () => {
          console.warn('地图头像读取失败', first.name, next.src);
          next.remove();
        };
        next.src = first.avatar;
        if (img) img.replaceWith(next);
        else crop.prepend(next);
      }
    }

    function render() {
      for (const { badge } of badges) badge.remove();
      badges.length = 0;
      const data = mapPeople(catalog, cities, view.save);
      view.peopleMap = data;
      $('vp')?.classList.toggle('has-party-people', data.groups.has(view.save?.siteCode));
      for (const group of data.groups.values()) {
        const { place, members } = group;
        const first = members[0];
        const badge = doc.createElement('button');
        badge.type = 'button';
        badge.className = 'medallion ship-badge' + (first.lands.length ? '' : ' is-silver');
        badge.dataset.shipSeat = place.code;
        badge.mapPoint = atlas.chartPositions[place.code] || place.xy;
        badge.dataset.shipName = first.name;
        if (place.historical) badge.dataset.shipLabel = first.name;
        badge.title = `${place.name} · ${members.map((p) => p.name).join('、')}（${first.seat ? '领地或宫廷' : '人物所在'}）`;
        badge.setAttribute('aria-label', badge.title);
        const crop = doc.createElement('span');
        crop.className = 'ship-crop';
        crop.textContent = first.name.slice(0, 1);
        badge.append(crop);
        if (members.length > 1) {
          const count = doc.createElement('b');
          count.className = 'ship-count';
          count.textContent = '+' + (members.length - 1);
          badge.append(count);
        }
        badge.onpointerdown = (e) => e.stopPropagation();
        badge.onclick = (e) => {
          e.stopPropagation();
          inspect(group);
        };
        layer.append(badge);
        badges.push({ place, badge, first, crop });
      }
      refreshPortraits();
      position();
    }

    const layout = new win.MutationObserver(schedulePosition);
    const relief = $('relief');
    if (relief) layout.observe(relief, { attributes: true, attributeFilter: ['style'] });
    for (const pin of pins.values()) layout.observe(pin, { attributes: true, attributeFilter: ['hidden', 'class'] });
    if (doc.documentElement) {
      layout.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-hmi-paused'] });
    }
    let ro = null;
    if (typeof win.ResizeObserver === 'function' && $('vp')) {
      ro = new win.ResizeObserver(schedulePosition);
      ro.observe($('vp'));
    }
    view._cleanupFns.push(() => {
      if (posRaf) {
        win.cancelAnimationFrame(posRaf);
        posRaf = 0;
      }
      layout.disconnect();
      ro?.disconnect();
    });
    view.refreshPeople = render;
    view.refreshPortraits = refreshPortraits;
    render();
  }

  frame.addEventListener('load', install);
  view._cleanupFns.push(() => frame.removeEventListener('load', install));
  if (frame.contentDocument?.readyState === 'complete') install();
}

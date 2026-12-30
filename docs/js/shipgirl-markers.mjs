import { getCharSkinPref, lookupModCharacter, resolveModCharPortraitUri } from './format.mjs';
import { mapPeople } from './map-people.mjs';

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
    if (!doc.querySelector('link[href="/hmi-chronicle/css/shipgirl-markers.css"]')) {
      const css = doc.createElement('link');
      css.rel = 'stylesheet';
      css.href = '/hmi-chronicle/css/shipgirl-markers.css';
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

    function position() {
      const cam = atlas.cam;
      if (!cam) return;
      for (const [place, badge] of badges) {
        const [x, y] = place.xy;
        badge.style.translate = `${Math.round(cam.x + x * cam.s)}px ${Math.round(cam.y + y * cam.s)}px`;
        const pin = pins.get(place.code);
        badge.classList.toggle('is-anchored', !!pin && !pin.hidden && !pin.classList.contains('compact'));
      }
    }

    function render() {
      for (const [, badge] of badges) badge.remove();
      badges.length = 0;
      const data = mapPeople(catalog, cities, view.save);
      view.peopleMap = data;
      $('vp')?.classList.toggle('has-party-people', data.groups.has(view.save?.siteCode));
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
      for (const group of data.groups.values()) {
        const { place, members } = group;
        const first = members[0];
        const badge = doc.createElement('button');
        badge.type = 'button';
        badge.className = 'medallion ship-badge' + (first.lands.length ? '' : ' is-silver');
        badge.dataset.shipSeat = place.code;
        badge.dataset.shipName = first.name;
        if (place.historical) badge.dataset.shipLabel = first.name;
        badge.title = `${place.name} · ${members.map((p) => p.name).join('、')}（${first.seat ? '领地或宫廷' : '人物所在'}）`;
        badge.setAttribute('aria-label', badge.title);
        const crop = doc.createElement('span');
        crop.className = 'ship-crop';
        crop.textContent = first.name.slice(0, 1);
        if (first.avatar) {
          const img = doc.createElement('img');
          img.alt = first.name;
          img.draggable = false;
          img.onerror = () => {
            console.warn('地图头像读取失败', first.name, img.src);
            img.remove();
          };
          img.src = first.avatar;
          crop.prepend(img);
        }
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
        badges.push([place, badge]);
      }
      // 白山等没有行旅城点的直持县：领主离开后只留地名，不复制人像。
      for (const place of data.places.values()) {
        if (!place.historical || place.holder.location === place) continue;
        const badge = doc.createElement('button');
        badge.type = 'button';
        badge.className = 'ship-estate';
        badge.dataset.estate = place.code;
        badge.textContent = place.name;
        badge.title = `${place.name} · 领主：${place.holder.name}`;
        badge.onpointerdown = (e) => e.stopPropagation();
        badge.onclick = () => inspect({ place, members: [place.holder] });
        layer.append(badge);
        badge.classList.toggle('has-visitors', data.groups.has(place.code));
        badges.push([place, badge]);
      }
      position();
    }

    const layout = new win.MutationObserver(position);
    const relief = $('relief');
    if (relief) layout.observe(relief, { attributes: true, attributeFilter: ['style'] });
    for (const pin of pins.values()) layout.observe(pin, { attributes: true, attributeFilter: ['hidden', 'class'] });
    if (typeof win.ResizeObserver === 'function' && $('vp')) {
      new win.ResizeObserver(position).observe($('vp'));
    }
    view.refreshPeople = render;
    render();
  }

  frame.addEventListener('load', install);
  if (frame.contentDocument?.readyState === 'complete') install();
}

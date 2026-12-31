import { installRoads } from './roads.mjs?v=7fb4d5fa';
import { installTravelLife } from './travel-life.mjs?v=7fb4d5fa';

let routes;
async function readAsset(name) {
  const response = await fetch('/hmi-chronicle/assets/duchies/' + name, { cache: 'no-cache' });
  if (!response.ok) throw Error(`${name}: HTTP ${response.status}`);
  return response.json();
}

// The two surfaces share the survey, never their DOM or live game state.
function survey() {
  return routes ??= Promise.all(['roads.json', 'road-details.json', 'trails.json'].map(readAsset))
    .catch(error => { routes = undefined; throw error; });
}

async function loadTravelMap(win, options) {
  const frame = win.frameElement;
  const [roads, details, trails] = await survey();
  if (frame && !frame.isConnected) return;
  // roadGraph appends spurs, then installRoads projects the display paths in place.
  const roadCtrl = installRoads(win, structuredClone(roads), structuredClone(details), trails);
  const state = options();
  installTravelLife(win, { roadCtrl, ...state });
  if (state.surface === 'main') {
    roadCtrl.setTrade(state.trade);
    if (state.railways) roadCtrl.setRailways(state.railways);
  }
}

export function installTravelMap(win, surface) {
  const doc = win.document;
  const atlas = win.__atlas;
  const $ = id => doc.getElementById(id);
  const root = $('root');
  root.dataset.surface = surface;
  let live;
  const scBuildings = $('scBuildings');
  const updateSiteBuildings = () => {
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
  win.addEventListener('message', e => {
    if (e.source !== win.parent || e.data?.type !== 'hmi:atlas') return;
    live = e.data;
    updateSiteBuildings();
  });
  function start() {
    if (doc.documentElement.hasAttribute('data-hmi-paused') || doc.hidden) return;
    visibility.disconnect();
    doc.removeEventListener('visibilitychange', start);
    loadTravelMap(win, () => ({ surface: root.dataset.surface, currentSite: live?.currentSite, blocked: live?.blocked,
      trade: live?.trade || [], railways: live?.railways })).catch(error => {
      const message = doc.createElement('div');
      message.className = 'travel-error';
      message.setAttribute('role', 'alert');
      message.textContent = '行旅路网加载失败　' + error.message;
      root.append(message);
      console.error(error);
    });
  }
  const visibility = new win.MutationObserver(start);
  visibility.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-hmi-paused'] });
  doc.addEventListener('visibilitychange', start);
  start();
}

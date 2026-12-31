import {escapeHtml as esc, formatGameDate as date, getProtagonistInfo, monthlySummary, ICONS} from './format.mjs?v=48ba2c5d';

const SIEGE_TACTIC_ICONS = {
  blockade: ICONS.blockade,
  bombard: ICONS.artillery,
  sap: ICONS.sap,
  parley: ICONS.parley,
};

const cancel = '<button type="button" class="action-pill-btn" data-close>关闭</button>';
function routeText(q) {
  const terrain = [q.mountain && '山道',q.desert && '沙道',q.sea && '渡海'].filter(Boolean);
  return `<b>${q.km} 公里${terrain.length ? ' · '+terrain.join(' / ') : ''}</b>
    ${q.wildDays ? `<p>无驿路段耗时 ×2，常速约 ${q.wildDays.toFixed(1)} 日（已计入全程）。</p>` : ''}
    <div class="exp-stops">${q.stops.map(esc).join(' → ')}</div>`;
}
async function quote(store, code) {
  const save = store.save;
  const q = await store.api.get(`/saves/${save.id}/journey?to=${encodeURIComponent(code)}`);
  if (save.id !== store.save.id || store.save.revision !== q.revision) throw Error('存档已变化，请重新打开行程');
  return q;
}
export function showTravel(ui, code) {
  const {store, openModal, closeModal, executeAction} = ui;
  const {save} = store;
  if (!store.options.finance) return ui.toast('请先重启独立后端以启用月度财政',{error:true});
  const people = save.tables.characters.filter(c => c.在场状态 === '在场');
  const money = getProtagonistInfo(save,store.catalog).gold;
  openModal('<section class="expedition"><div role="status">正在核对驿路…</div>'+cancel+'</section>', async sheet => {
    const body = sheet.querySelector('.expedition');
    body.querySelector('[data-close]').onclick = closeModal;
    let q;
    try { q = await quote(store,code); }
    catch (e) { body.querySelector('[role=status]').textContent = e.message; return; }
    if (!body.isConnected) return;
    body.innerHTML = `<header><h3>前往${esc(q.stops.at(-1))}</h3><span>${money} 金</span></header>
      <div class="exp-section">${routeText(q)}</div>
      <div class="exp-modes">${q.modes.map(m => `<label>
        <input type="radio" name="travel-mode" value="${m.id}" ${m.id==='normal'?'checked':''} ${m.cost && money<m.cost?'disabled':''}>
        <span>${m.id==='railway' ? `${ICONS.nfRail} ` : ''}${esc(m.label)}<small>${date(m.arrival)}抵达</small></span>
        <b>${m.days} 日 · ${m.cost ? m.cost+' 金' : '免费'}</b></label>`).join('')}</div>
      <p>${q.carry?'行营和在建工程随行':'驻地留在原处'}，常备军留防。调兵请用「军事」。</p>
      ${people.length ? `<div class="exp-line">同行${people.map(c=>`<label class="quill-check"><input type="checkbox" data-person value="${esc(c.姓名)}" checked>${esc(c.姓名)}</label>`).join('')}</div>` : ''}
      <p>途中每逢 1 日自动月结。当前估算：${monthlySummary(store.options.finance)}</p><footer>${cancel}<button type="button" class="strat-btn is-seal" id="btn-confirm-trv">${q.carry?'拔营启程':'启程'}</button></footer>`;
    body.querySelector('[data-close]').onclick = closeModal;
    body.querySelector('#btn-confirm-trv').onclick = () => {
      const mode = body.querySelector('[name=travel-mode]:checked').value;
      const companions = [...body.querySelectorAll('[data-person]:checked')].map(el => el.value);
      closeModal();
      executeAction('travel',{siteCode:code,mode,companions});
    };
  });
}

const disabled = test => test ? 'disabled' : '';
const orderBtn = (order,label,style='',off=false) =>
  `<button type="button" class="strat-btn ${style}" data-order="${order}" ${disabled(off)}>${label}</button>`;
function brief(t) {
  return `<p>${esc(t.terrain)}野战 ${t.field} 队 · 守军 ${t.guard} 队 · ${t.active?'在途':'待援'} ${t.reserve} 队${t.active && t.reserve ? `（${date(t.arrival)}到）` : ''}</p>`;
}
function proclamation(info,canProclaim) {
  if (!info.changchun) return '';
  if (info.proclaimed) return `<p>唐蕃再战 · ${date(info.proclaimed)}已颁檄，可分别向德令哈、西宁宣战。</p>`;
  if (info.missing.length) return `<p>唐蕃再战 · 颁檄还需控制${info.missing.map(esc).join('、')}。其他战线不受影响。</p>`;
  return `<button type="button" class="strat-btn is-seal" data-mode="proclaim" ${disabled(!canProclaim)}>颁檄 · 重开唐蕃战争</button>`;
}
function envoyRow(t,locked) {
  const distance = t.routeIssue || (t.km ? `${t.km} 公里 · 行军 ${t.marchDays} 日` : '当前驻地');
  return `<article data-front="${t.code}" class="envoy-row ${t.active?'at-war':''}">
    <div><div class="exp-line"><strong>${esc(t.name)}</strong><span>${esc(t.realm)} · ${esc(t.owner.split('〔')[0])}</span>${t.active?'<b>交战中</b>':''}</div>
      ${brief(t)}<small>${esc(distance)} · ${t.special?'底册推算':'聚落估算'}</small>
      <details><summary>动员依据</summary><p>${esc(t.kind)} · 繁荣度 ${t.pros}。直属：${t.direct.map(esc).join('、')}。${t.allies.length ? `${esc(t.support)}：${t.allies.map(esc).join('、')}。` : '无邻镇支援。'}</p></details>
    </div>
    <div class="envoy-orders">
      <button type="button" class="action-pill-btn" data-locate>定位</button>
      <button type="button" class="strat-btn ${t.active?'':'is-seal'}" data-mode="${t.active?'peace':'declare'}" ${disabled(locked || (!t.canDeclare && !t.active))}>${t.active?'停战议和':t.needsProclaim?'待颁檄':'宣战'}</button>
      <button type="button" class="strat-btn is-primary" data-send ${disabled(locked || t.routeIssue || t.needsProclaim)}>${t.active?'进军':'出征'}</button>
    </div></article>`;
}
function prepareDialog(root) {
  root.setAttribute('role','dialog');
  root.setAttribute('aria-modal','true');
  root.setAttribute('aria-labelledby','orders-title');
  root.parentElement.scrollTop = 0;
  root.querySelector('[data-close]').focus({preventScroll:true});
  root.onkeydown = e => {
    if (e.key !== 'Tab') return;
    const nodes = [...root.querySelectorAll('button:enabled,input:enabled,select:enabled,summary')].filter(el=>el.getClientRects().length);
    if (e.target === (e.shiftKey ? nodes[0] : nodes.at(-1))) {
      e.preventDefault();
      (e.shiftKey ? nodes.at(-1) : nodes[0]).focus();
    }
  };
}
export function showDiplomacy(ui,focusCode='',last='') {
  const {store,openModal,closeModal,executeAction} = ui;
  const {save,options} = store, info = options.diplomacy;
  if (!info) return ui.toast('当前后端尚未加载外交功能，请重启独立后端。',{error:true});
  const {neighbors,lockedReason,canProclaim} = info;
  const fronts = options.strategy.fronts;
  const focus = neighbors.find(t=>t.code===focusCode);
  openModal(`<section class="expedition envoy">
    <header><h3 id="orders-title">外交 · ${fronts.activeWars.length ? `${fronts.activeWars.length} 线交战` : '暂无战事'}</h3>${cancel}</header>
    ${last ? `<p role="status" class="exp-last">${esc(last)}</p>` : ''}
    ${proclamation(fronts,canProclaim)}
    <p>${esc(lockedReason || '战书只针对该据点，即时生效。援军下月会合，议和不改变归属。')}</p>
    <div class="exp-line envoy-find"><input type="search" class="field-input" aria-label="搜索据点、势力或领主" placeholder="查找据点、势力或领主">
    <select aria-label="战线筛选" class="field-input"><option value="">距离优先</option><option value="war">交战中</option><option value="special">河湟两镇</option></select></div>
    <div class="envoy-list"></div></section>`,sheet=>{
    const root=sheet.querySelector('.envoy'), list=root.querySelector('.envoy-list');
    const input=root.querySelector('input'), filter=root.querySelector('select');
    input.value=focus?.name || '';
    function update() {
      const query=input.value.trim().toLowerCase();
      const rows=neighbors.filter(t=>(!filter.value || (filter.value==='war'?t.active:t.special)) &&
        `${t.name} ${t.realm} ${t.owner}`.toLowerCase().includes(query));
      list.innerHTML=rows.map(t=>envoyRow(t,lockedReason)).join('') || '<p role="status">没有符合条件的外部据点。</p>';
      list.scrollTop=0;
    }
    input.oninput=filter.onchange=update;
    update();
    prepareDialog(root);
    root.onclick=async e=>{
      const btn=e.target.closest('button');
      if (!btn) return;
      const code=btn.closest('[data-front]')?.dataset.front;
      if (btn.hasAttribute('data-close')) return closeModal();
      if (btn.hasAttribute('data-locate')) { closeModal(); return ui.focusSite(code); }
      if (btn.hasAttribute('data-send')) return showStrategy(ui,code);
      const mode=btn.dataset.mode;
      closeModal();
      const result=await executeAction('diplomacy',{mode,siteCode:code});
      if (store.save.id===save.id && store.screen==='main') showDiplomacy(ui,code,result?.message);
    };
  });
}
function localOrders(c,p) {
  const t=p.here.front;
  if (p.issue) return `<div class="exp-section"><p>${esc(p.issue)}</p>${t.active && t.field ? orderBtn('field',`${ICONS.sword}出阵迎敌 · ${p.costs.field.expenses} 金`,'is-seal') : ''}</div>`;
  const left=Math.ceil((100-(c.progress||0))/p.rate);
  const ss=p.siegeState;
  const tactics=Array.isArray(p.siegeTactics)?p.siegeTactics:[];
  const siegeCost=p.costs.siege?.expenses || 0;
  const siegeDetailHtml=ss?`
    <div class="exp-siege-meta" data-siege-state>
      <div><span>当前阶段</span><b>${esc(ss.stage)}${ss.breachLevel?` · 破壁${ss.breachLevel}阶`:''}</b></div>
      <div><span>城防 / 守军士气</span><b class="num">${ss.wallIntegrity}% / ${ss.defenderMorale}%</b></div>
      <div><span>城内存粮</span><b class="num">${ss.supplyDays} / ${ss.maxSupplyDays} 日</b></div>
    </div>
    ${ss.log?.length?`<div class="siege-log-box">${ss.log.slice(-3).map(line=>`<div>${esc(line)}</div>`).join('')}</div>`:''}`:'';
  const tacticsHtml=tactics.length?`
    <div class="exp-tactic-list" data-siege-tactics>
      ${tactics.map(tc=>{ const ico = SIEGE_TACTIC_ICONS[tc.id] || ICONS.siege; return `<div class="exp-tactic-row">
        <div class="exp-tactic-copy"><strong class="ico-heading">${ico}<span>${esc(tc.label)}${tc.extraCost?`（+${tc.extraCost} 金工程费）`:''}</span></strong><small>${esc(tc.desc)}</small></div>
        <button type="button" class="strat-btn" data-order="siege_tactic" data-tactic="${esc(tc.id)}">${ico}执行 · ${siegeCost + (tc.extraCost||0)} 金</button>
      </div>`; }).join('')}
    </div>`:'';
  return `<div class="exp-section"><b>${esc(p.name)} · ${esc(p.defender)}</b>
    <progress aria-label="围城进度" value="${c.progress||0}" max="100"></progress>
    <p>围城 ${c.progress||0}% · 每月 +${p.rate}% · 还需 ${left} 月，军费约 ${left*p.costs.siege.expenses} 金</p>
    ${siegeDetailHtml}
    <div class="exp-line">${orderBtn('siege_all',`${ICONS.siege}围至投降`,'is-gold')}${orderBtn('siege',`${ICONS.hourglass}围城一月 · ${p.costs.siege.expenses} 金`)}
      ${c.phase==='siege'?orderBtn('assault',`${ICONS.sword}强攻 · 进入战阵`,'is-seal'):''}</div>
    ${tacticsHtml}
    ${c.phase==='siege'?`<small>强攻有实际战损。${p.wall>1?`残墙防御 ×${p.wall.toFixed(2)}，继续围城或炮击/掘道破壁可削弱城防。`:''}</small>`:''}</div>`;
}
function destinationPicker(save,catalog,target) {
  return `<div class="exp-section"><div class="exp-line"><label for="exp-destination">目标</label>
    <select class="field-input" id="exp-destination"><option value="">选择据点或从外交选城</option>
    ${catalog.sites.concat(catalog.waypoints || []).filter(s=>!save.campaign || s.code!==save.siteCode).map(s=>
      `<option value="${esc(s.code)}" ${target===s.code?'selected':''}>${esc(s.name)} · ${esc(s.kind)} · ${esc(s.majorRegion)}</option>`).join('')}</select>
    ${save.campaign?'':'<button type="button" class="action-pill-btn" data-trip disabled>个人旅行</button>'}</div>
    <div data-route aria-live="polite"></div></div>`;
}
function renderTarget(root,q,save) {
  const box=root.querySelector('[data-route]'), t=q.front, here=save.siteCode===t.code;
  const enemy=t.conquerable && !t.isOwned && !t.isVassal && save.role!=='admiral';
  const mandatory=enemy && t.special && !t.active;
  const hasField=t.active && t.field>0;
  const canAttack=enemy && !t.needsProclaim;
  box.innerHTML=`${q.route ? routeText(q.route) : '<b>当前驻地</b>'}
    ${enemy?`<div><b>${esc(t.realm)} · ${esc(t.owner)} · ${t.active?'交战中':'宣战后预计'}</b>${brief(t)}</div>`:`<p>${esc(q.issue)}</p>`}
    ${t.needsProclaim?`<p>${esc(t.declareIssue)}</p>`:''}
    ${canAttack && !t.active ? `<label><input type="checkbox" data-declare ${mandatory?'checked disabled':''}>先宣战，抵达时迎战野战军</label>`:''}
    ${canAttack && !hasField?`<label><input type="checkbox" data-siege ${here?'checked':''}>抵城后自动围至投降</label>`:''}
    <p data-estimate></p><div class="exp-line">${orderBtn('expedition','一键出征','is-gold',true)}${save.campaign ? orderBtn('march','只行军一月') : ''}</div>`;
  const declare=box.querySelector('[data-declare]'), siege=box.querySelector('[data-siege]');
  const send=box.querySelector('[data-order=expedition]');
  function update() {
    const army=root.querySelector('[data-all]')?.checked ? q.all : q;
    const battle=hasField || declare?.checked;
    const tooFew=army.squads<army.minimum;
    if (siege) {
      siege.disabled=!!battle || tooFew;
      if (siege.disabled) siege.checked=false;
    }
    const months=siege?.checked ? Math.ceil(100/army.rate) : 0;
    const cost=q.marchMonths*army.march + months*army.siege + (here && battle ? army.field : 0);
    const march=q.route ? `行军 ${q.route.marchDays} 日，按 ${q.marchMonths} 个月结算，每月 ${army.march} 金。` : '';
    const stop=battle ? (here?'用一个月出阵，由你指挥。':'遭遇野战时暂停，由你指挥。') : months ? `围城约 ${months} 月，每月 ${army.siege} 金。` : here?'请选择围城或宣战。':'抵达后待命。';
    box.querySelector('[data-estimate]').textContent=`${army.squads} 队 · ${march}${stop}${canAttack && tooFew?`围城至少需 ${army.minimum} 队。`:''}${cost?`预计军费 ${cost} 金。`:''}${q.marchMonths+months>12?'本次先推进 12 个月。':''}`;
    send.textContent=here ? (battle?'集结迎战':'集结围城') : declare?.checked?'宣战并出征':'一键出征';
    send.disabled=!army.squads || (here && !battle && !months) || t.needsProclaim;
  }
  box.onchange=update;
  update();
}
export function showStrategy(ui,target='',last='') {
  const {store,openModal,closeModal,executeAction}=ui;
  const {save,options,catalog}=store, p=options.strategy, c=save.campaign;
  if (!options.diplomacy) return ui.toast('当前后端尚未加载新军令，请重启独立后端。',{error:true});
  const marching=c?.phase==='march', siege=c?.phase==='siege', ready=c?.phase==='ready';
  const invasion=save.role==='adventurer' && !save.tables.domains.length;
  const auto=c ? p.autoReturn : true;
  const nearby=options.diplomacy.neighbors.find(t=>t.code===save.siteCode);
  const selected=target || (!c && !last && nearby ? save.siteCode : '');
  const roster=`${p.squads} 队 · ${esc(p.units.join('、')) || '当地无可用兵团'}`;
  openModal(`<section class="expedition command">
    <header><h3 id="orders-title">${esc(p.name)} · ${marching?'行军中':siege?'围城中':ready?'已集结':'军事'}</h3>${cancel}</header>
    ${last?`<p class="exp-last" role="status">${esc(last)}</p>`:''}
    <div class="exp-line"><b>${roster}</b>${!c?'<button type="button" class="action-pill-btn" data-army>军籍与募兵</button>':''}
      <button type="button" class="strat-btn is-primary" data-envoy>外交 · ${p.fronts.activeWars.length} 线交战</button></div>
    ${!c && p.allReadySquads>p.squads?`<label><input type="checkbox" data-all ${!p.squads?'checked':''}>全境集结，共 ${p.allReadySquads} 队（含异地驻军）</label>`:''}
    ${!c && !p.allReadySquads?'<p>请先募兵，或在领地页征召封臣军。</p>':''}
    ${invasion?'<p>首夺地产后，行营设施按实付金额折款，在新庄园就地驻守。</p>':''}
    ${!c || p.originSiteName ? `<label><input type="checkbox" data-return ${auto?'checked':''}>战后自动解散归位<small>${invasion?'首夺地产除外。':''}主角随军返回${esc(p.originSiteName || p.name)}，常备军回原驻地，封臣军归建。取消则驻守前线。</small></label>` : '<p>旧军令未记录出发地，收兵时就地驻守。</p>'}
    ${marching ? `<div class="exp-section">${routeText(c)}<progress aria-label="行军进度" value="${c.marchDays-c.remaining}" max="${c.marchDays}"></progress>
      <p>还需 ${c.remaining} 日，每月军费 ${p.costs.march.expenses} 金。</p><div class="exp-line">${orderBtn('expedition','行军至抵达','is-gold')}${orderBtn('march','续行一月')}</div></div>`:''}
    ${ready || siege ? localOrders(c,p):''}
    ${!c || ready?destinationPicker(save,catalog,selected):''}
    <details class="exp-front"><summary>财政与分步军令 · ${date(p.month.date)} 进入下月</summary>
      <p>库银 ${getProtagonistInfo(save,catalog).gold} 金 · ${monthlySummary(options.finance)}</p>
      <p>每月 1 日结算，直辖港区控制 +${p.portGain}。军费含常备维护 ${options.finance.maintenance} 金。自动军令一次最多推进 12 个月。</p>
      ${!c?`<div class="exp-line">${orderBtn('muster','单独集结')}${orderBtn('wait','休整一月')}</div>`:''}
    </details>
    ${c?`<footer>${!marching?orderBtn('disband','就地驻守 · 一月'):''}${orderBtn('return_home',p.originSiteName?'撤军并归位':'结束出征')}</footer>`:''}
  </section>`,sheet=>{
    const root=sheet.querySelector('.command'), $=sel=>root.querySelector(sel);
    prepareDialog(root);
    const pick=$('#exp-destination');
    const all=$('[data-all]');
    if (!c) {
      const muster=$('[data-order=muster]');
      const updateMuster=()=>{
        const army=all?.checked ? p.here.all : p.here;
        muster.disabled=!army.squads;
        muster.textContent=`单独集结 · ${army.field} 金`;
        $('[data-route]').onchange?.();
      };
      if (all) all.onchange=updateMuster;
      updateMuster();
    }
    if (pick) {
      pick.onchange=async()=>{
        const code=pick.value, box=$('[data-route]');
        if (!c) $('[data-trip]').disabled=!code || code===save.siteCode;
        box.onchange=null;
        box.textContent=code?'核对军情与行程…':'';
        if (!code) return;
        if (code===save.siteCode) return renderTarget(root,p.here,save);
        try {
          const q=await quote(store,code);
          if (!root.isConnected || pick.value!==code) return;
          if (q.marchIssue) box.textContent=q.marchIssue;
          else renderTarget(root,q.target,save);
        } catch(e) { if (pick.value===code) box.textContent=e.message; }
      };
      pick.onchange();
    }
    root.onclick=async e=>{
      const btn=e.target.closest('button');
      if (!btn) return;
      if (btn.hasAttribute('data-close')) return closeModal();
      if (btn.hasAttribute('data-army')) { closeModal(); return ui.openLedgerWindow('army'); }
      if (btn.hasAttribute('data-trip')) return showTravel(ui,pick.value);
      if (btn.hasAttribute('data-envoy')) return showDiplomacy(ui);
      const {order}=btn.dataset;
      const fields={order};
      if (order==='siege_tactic' && btn.dataset.tactic) fields.tactic=btn.dataset.tactic;
      if (['march','expedition'].includes(order) && pick) fields.siteCode=pick.value;
      if (order==='expedition') {
        fields.declareFirst=!!$('[data-declare]')?.checked;
        fields.autoSiege=!!$('[data-siege]')?.checked;
      }
      if (all && ['muster','expedition'].includes(order)) fields.musterAll=all.checked;
      if ($('[data-return]')) fields.autoReturn=$('[data-return]').checked;
      closeModal();
      const result=await executeAction('strategy',fields);
      const hasStoryEvent=Boolean(result?.conquestEvent || result?.storyEvents?.length);
      if (!hasStoryEvent && store.save.id===save.id && !store.save.battle && store.screen==='main') {
        showStrategy(ui,order==='muster'?pick.value:'',result?.message);
      }
    };
  });
}

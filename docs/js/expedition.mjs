import {escapeHtml as esc, formatGameDate as date, getProtagonistInfo, monthlySummary} from './format.mjs';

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
        <span>${esc(m.label)}<small>${date(m.arrival)}抵达</small></span>
        <b>${m.days} 日 · ${m.cost ? m.cost+' 金' : '免费'}</b></label>`).join('')}</div>
      <p>${q.carry?'行营和在建工程随行':'驻地留在原处'}，常备军留防。调兵请用战略回合。</p>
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

function warCouncil(info, ready, current, button, declareCost) {
  if (!info?.targets.length) return '';
  const {changchun,missing,proclaimed,targets,canDeclare} = info;
  const active = targets.filter(t => t.active).length;
  const title = changchun ? '唐蕃再战' : '河湟军情';
  return `<details class="exp-front" ${active || (changchun && !missing.length) ? 'open' : ''}>
    <summary>${title} · ${active ? `${active} 线交战` : '动员推算'}</summary>
    ${changchun ? proclaimed ? `<p>${date(proclaimed)}已颁檄文，两镇分别下战书。</p>` : missing.length ?
      `<p>颁檄前还需控制：${missing.map(esc).join('、')}。</p>` : button('proclaim','颁檄 · 重开唐蕃战争') : ''}
    ${targets.map(t => `<section data-front="${t.code}">
      <div class="exp-line"><strong>${t.name} · ${esc(t.owner.split('〔')[0])}</strong><span>${t.active?'现存':'预计可动员'} ${t.total} 队</span></div>
      <p>直属：${t.direct.join('、')}。${t.support}：${t.allies.join('、')}，出援 ${t.aid} 队。</p>
      <div class="exp-line"><b>${t.terrain}野战 ${t.field}　留守 ${t.guard}${t.reserve ? `　${t.active?'在途':'待援'} ${t.reserve}` : ''}</b>
        ${!t.active && canDeclare ? `<button type="button" class="strat-btn is-seal" data-order="declare" data-code="${t.code}">向${t.name}宣战 · ${declareCost} 金</button>` : ''}
        ${ready && current !== t.code && t.active ? `<button class="action-pill-btn" data-target="${t.code}">查看路线</button>` : ''}
      </div>${t.active && t.reserve ? `<p>援军预计 ${date(t.arrival)} 抵达</p>` : ''}
    </section>`).join('')}
    <small>按 867 持有关系推算：直属每县 1 队，留 1 队守城，堡垒另驻 1 队。友军每两县出 1 队，不足两县按 1 队计，宣战后下月会合。</small>
  </details>`;
}

export function showStrategy(ui, target = '', last = '') {
  const {store, openModal, closeModal, openLedgerWindow, executeAction, toast} = ui;
  const {save, options, catalog} = store, plan = options.strategy, c = save.campaign;
  if (!plan?.costs) return toast('请先重启独立后端以启用月度财政',{error:true});
  const {name,month,squads,rate,issue} = plan;
  const ready = c?.phase === 'ready', marching = c?.phase === 'march', siege = c?.phase === 'siege';
  const localFront = plan.fronts?.targets.find(t => t.code === save.siteCode && t.active);
  const title = marching ? `行军 · ${esc(c.stops.at(-1))}` : `${esc(name)} · ${siege?'围城':ready?'已集结':'战略回合'}`;
  const button = (order,label,disabled=false,style='is-primary') => `<button type="button" class="strat-btn ${style}" data-order="${order}" ${disabled?'disabled':''}>${label} · ${plan.costs[order].expenses} 金</button>`;
  const routePicker = `<div class="exp-section"><label for="exp-destination">${ready?'行军目标':'个人旅行'}</label>
    <div class="exp-line"><select class="field-input" id="exp-destination"><option value="">选择据点</option>
    ${catalog.sites.concat(catalog.waypoints || []).filter(s=>s.code!==save.siteCode).map(s=>`<option value="${esc(s.code)}" ${target===s.code?'selected':''}>${esc(s.name)} · ${esc(s.kind)} · ${esc(s.majorRegion)}</option>`).join('')}</select>
    ${ready ? button('march','行军',true) : '<button type="button" class="strat-btn" data-trip disabled>查看行程</button>'}</div>
    <div data-route aria-live="polite"></div></div>`;
  const invasion = save.role === 'adventurer' && !save.tables.domains.length;
  openModal(`<section class="expedition">
    <header><h3>${title}</h3><span>一令一月 · ${month.days} 日</span></header>
    <div class="exp-line"><b>${date(save.tables.global[0].当前时间)} → ${date(month.date)}</b></div>
    <div class="exp-section" data-budget>
      <div class="exp-line"><b>库银 ${getProtagonistInfo(save,catalog).gold} 金</b><span>${monthlySummary(options.finance)}</span></div>
      <p>每月 1 日自动结算。军令所列为本月军费总额，含常备军维护 ${options.finance.maintenance} 金。${c && !siege ? `行军每月耗粮 ${plan.costs.march.supplies} 份，合 ${plan.costs.march.march} 金。` : ''}${(ready || siege) && !issue ? `围城、强攻另计工料 ${plan.costs.siege.siege} 金。` : ''}</p>
    </div>
    ${last ? `<p class="exp-last" role="status">${esc(last)}</p>` : ''}
    <div class="exp-section"><div class="exp-line"><b>${c?'出征':'可集结'} ${squads} 队</b>${esc(plan.units.join('、')) || '当地暂无驻守或参战兵团'}
    ${!c ? '<button type="button" class="action-pill-btn" data-army>军籍与募兵</button>' : ''}</div>
    ${!c ? `<p>集结当地兵团后，主角与在场同伴随军出征。收兵前只按月行动。</p>${button('muster','集结军队',!squads)}` : ''}
    ${marching ? `${routeText(c)}<progress value="${c.marchDays-c.remaining}" max="${c.marchDays}"></progress><div class="exp-line">还需 ${c.remaining} 日，抵达后余日扎营。${button('march','继续行军')}</div>` : ''}</div>
    ${ready || siege ? `<div class="exp-section"><b>${esc(name)} · ${esc(plan.defender)}</b>
      ${localFront ? `<span>${localFront.terrain}野战 ${localFront.field} 队 · 留守 ${localFront.guard} 队</span>` : ''}
      ${issue ? `<p>${esc(issue)}</p>${ready && localFront?.field ? button('field','出阵迎敌') : ''}` : `<progress value="${c.progress || 0}" max="100"></progress>
        <p>围城 ${c.progress || 0}% · 每月 +${rate}%，再围 ${Math.ceil((100-(c.progress||0))/rate)} 月降城。</p>
        <div class="exp-line">${button('siege',siege?'继续围城':invasion?'入侵地产':'围攻此地')}
        ${siege ? button('assault','强攻 · 进入战斗',false,'is-seal') : ''}</div>
        ${plan.wall > 1 ? `<p>残墙防御 ×${plan.wall.toFixed(2)}，继续围城可削弱城防。</p>` : ''}
        ${siege?'<p>强攻会产生真实战损，败退则解除围城。</p>':''}`}</div>` : ''}
    ${!c || ready ? routePicker : ''}
    ${!c || ready ? warCouncil(plan.fronts,ready,save.siteCode,button,plan.costs.declare.expenses) : ''}
    ${invasion ? '<p>首夺地产后，营地设施按实付金额折回金币，在当地设立一级庄园。</p>' : `<p>每月初，直辖港区控制 +${plan.portGain}，最高 100。</p>`}
    <footer>${cancel}${!c?button('wait','休整一月',false,''):!marching?button('disband',siege?'撤围收兵':'收兵驻守',false,''):''}</footer>
  </section>`, sheet => {
    sheet.scrollTop = 0;
    const root = sheet.querySelector('.expedition'), $ = sel => root.querySelector(sel);
    $('[data-close]').onclick = closeModal;
    if (!c) $('[data-army]').onclick = () => { closeModal(); openLedgerWindow('army'); };
    const pick = $('#exp-destination');
    if (pick) {
      if (!c) $('[data-trip]').onclick = () => showTravel(ui,pick.value);
      pick.onchange = async () => {
        const code = pick.value;
        if (!c) { $('[data-trip]').disabled = !code; return; }
        const march = $('[data-order=march]'), summary = $('[data-route]');
        march.disabled = true;
        summary.textContent = code ? '核对行军路线…' : '';
        if (!code) return;
        try {
          const q = await quote(store,code);
          if (!root.isConnected || pick.value !== code) return;
          const {defender,issue,rate,front} = q.target;
          summary.innerHTML = `${routeText(q)}全军行程 ${q.marchDays} 日，${q.marchDays>month.days?'需要跨月续行':'本回合可抵达'}。
            <p>守方：${esc(defender)} · ${front?.active && front.field ? `抵达即接战：${front.terrain} ${front.field+front.reserve} 队，另有守军 ${front.guard} 队` : issue ? esc(issue) : `预计围城 ${Math.ceil(100/rate)} 月`}</p>`;
          march.disabled = false;
        } catch(e) { if (pick.value===code) summary.textContent=e.message; }
      };
      pick.onchange();
      for (const jump of root.querySelectorAll('[data-target]')) jump.onclick = () => {
        pick.value = jump.dataset.target;
        pick.onchange();
        pick.scrollIntoView({block:'center'});
      };
    }
    for (const btn of root.querySelectorAll('[data-order]')) btn.onclick = async () => {
      const order = btn.dataset.order, siteCode = btn.dataset.code || pick?.value;
      closeModal();
      const result = await executeAction('strategy',{order,...((order==='march' || order==='declare') && siteCode ? {siteCode} : {})});
      if (result && store.save.id===save.id && !store.save.battle && store.screen==='main') {
        showStrategy(ui,order==='muster' || (ready && order==='declare') ? siteCode : '',result.message);
      }
    };
  });
}

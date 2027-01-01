import { escapeHtml as esc, resolveLiveSiteStatus, resolveCharacterPortraitUri, renderPortraitImage } from './format.mjs?v=cc48c517';
import { interactionOptions } from './map-people.mjs?v=cc48c517';

export function showAudience(view, group, ui, selected = group.members[0]) {
  const {members,place} = group, p = selected;
  const {store,openModal,closeModal} = ui;
  const save = view.save, tables = save?.tables;
  const contact = save && store.mailbox?.contacts.find(c => c.name === p.name || c.name === p.row?.姓名 || (p.id && c.poolId === p.id));
  const stat = tables?.stats.find(s => s.角色姓名 === p.row?.姓名 || s.角色姓名 === p.name);
  const hero = tables?.protagonist[0];
  const options = save ? interactionOptions(p,contact) : [];
  const live = Boolean(store.activeSaveId && store.mode === 'live');
  const locked = Boolean(save?.battle || store.activeDraft || store.busy);
  const who = m => m.self ? '本人' : m.present ? '在场' : m.row ? '离场' : m.lands.length ? '领主' : m.retinue ? '随员' : m.seat ? '宫廷' : '旅人';
  const placeText = p.self ? hero.所在地点 : p.row?.所在地点 || p.location?.name || '未明';
  const title = p.row?.一句话介绍 || p.title || (p.lands.length ? p.lands[0].name+'领主' : '舰娘');
  const portrait = resolveCharacterPortraitUri(p.name,view.catalog,view.art,{id:p.id,w:300}) || p.avatar;
  const tab = m => `<button type="button" data-member="${members.indexOf(m)}" ${m.lands.length?'data-landed':' '} aria-pressed="${p===m}">
    ${renderPortraitImage(m.name, m.avatar, {className:'aud-avatar', id:m.id, mode:'avatar', w:112, decorative:true})}<span>${esc(m.name)}<small>${who(m)}</small></span></button>`;
  const pair = (key,value) => value != null && value !== '' ? `<dt>${key}</dt><dd>${value}</dd>` : '';
  const lands = p.lands.map((s,i)=>`<button type="button" class="aud-land" data-land="${i}">${esc(s.name)}</button>`).join('');
  const relationship = p.row?.人际关系?.split(/[;；]/).map(s=>s.trim()).find(s=>s.split(/[:：]/)[0]===hero.姓名);
  const relation = relationship ? `${esc(p.name)}称你为${esc(relationship.slice(hero.姓名.length+1))}` : contact ? '已结识' : p.row ? '已建档' : '尚未结识';
  const realms = [...new Set(p.lands.filter(s=>s.realm).map(s=>resolveLiveSiteStatus(s,save,view.catalog)).filter(s=>!s.isUnknownFaction).map(s=>s.realm))];
  const details = [p.row?.外貌特征 || contact?.profile?.appearance || p.lore?.appearance,p.row?.穿着打扮,p.row?.过往经历?.replace(/【原型：[^】]+】/g,''),!p.row && p.lore?.bio].filter(Boolean);
  const lead = p.lands.includes(place) && p.location !== place ? `${place.name} · 领主` : `${place.name} · ${members.length>1?'同地人物':'人物档案'}`;
  const status = !save ? '开局图仅供查阅，进入行旅后可交涉。' : p.self ? '' : locked ? '战斗、生成或未完成填表的草稿处理完后，可拟写行动。' : !live ? '样例预览可试拟行动和查看书信，不会发送或修改存档。' : '交谈、派使与邀请将填入长卷，待你确认后再推进剧情。';
  openModal(`<section class="audience">
    <header><strong>${esc(lead)}</strong><button class="action-pill-btn" data-dismiss>关闭</button></header>
    ${members.length>1?`<nav aria-label="同地人物">${members.map(tab).join('')}</nav>`:''}
    <div class="aud-profile">
      <div class="aud-portrait">${renderPortraitImage(p.name, portrait, {className:'aud-image', fallbackClass:'aud-initial', id:p.id, w:300})}</div>
      <div><h2>${esc(p.name)} <small>${who(p)}</small></h2><p>${esc(title)}</p>
      <dl>${pair(p.seat?'领地／宫廷':'所在地',esc(placeText))}
        ${pair('领地势力',esc(realms.join('、')))}
        ${pair('直辖',lands || (p.row?'未见直辖记录':''))}
        ${save && !p.self ? pair('关系',relation) : ''}
        ${pair('好感',esc(stat?.好感度 ?? contact?.favor))}${pair('信任',esc(stat?.信任度 ?? contact?.trust))}
      </dl></div>
    </div>
    ${p.seat?'<p class="aud-note">此标记表示领地或宫廷，未确认本人在场。</p>':''}
    ${details.length?`<details><summary>人物档案</summary>${details.map(s=>`<p>${esc(s)}</p>`).join('')}</details>`:''}
    <footer>
      ${p.self?'<button class="strat-btn is-seal" data-self>我的档案</button>':''}
      ${options.map(([label,action],i)=>`<button type="button" class="strat-btn ${i===0?'is-seal':''}" data-act="${i}" ${action!=='mail' && locked?'disabled':''}>${label}</button>`).join('')}
      <button class="action-pill-btn" data-art hidden>查看立绘</button>
      ${p.location && (p.row || p.self) ? '<button class="action-pill-btn" data-locate>定位人物</button>':''}
      ${!save && view.siteByCode.has(place.code)?'<button class="strat-btn is-seal" data-locate>查看据点</button>':''}
    </footer>
    ${status?`<p class="aud-note">${status}</p>`:''}
    <div class="aud-preview" hidden><label>行动草拟 · 仅预览<textarea class="field-input" rows="3"></textarea></label></div>
  </section>`, sheet => {
    sheet.scrollTop = 0;
    const root = sheet.querySelector('.audience');
    root.querySelector('[data-dismiss]').focus({preventScroll:true});
    ui.galleryReady.then(() => {
      if (p.gallery) root.querySelector('[data-art]').hidden = false;
    });
    root.onclick = e => {
      const button = e.target.closest('button');
      if (!button) return;
      const d = button.dataset;
      if ('dismiss' in d) return closeModal();
      if (save && save !== store.save) { closeModal(); return ui.toast('存档已更新，请重新点选人物。'); }
      if ('member' in d) return showAudience(view,group,ui,members[d.member]);
      if ('art' in d) return ui.gallery(p);
      if ('self' in d) { closeModal(); return ui.profile(); }
      if ('land' in d || 'locate' in d) {
        const target = 'land' in d ? p.lands[d.land] : p.location;
        closeModal();
        if (save) ui.clearWindows();
        if (view.siteByCode.has(target.code)) view.focusSite(target.code);
        else {
          view.frame.contentWindow.__atlas.flyTo(...target.xy, 3.2, 420);
          ui.toast(`${target.name} · ${'land' in d ? p.name+'的历史领地' : '人物所在'}，不是行旅据点`);
        }
        return;
      }
      const action = options[d.act][1];
      if (action === 'mail') { closeModal(); return ui.mail(contact.id); }
      if (!live) {
        const preview = root.querySelector('.aud-preview');
        preview.hidden = false;
        const ta = preview.querySelector('textarea');
        ta.value = action;
        ta.focus();
        return;
      }
      closeModal();
      ui.write(action);
    };
  });
}

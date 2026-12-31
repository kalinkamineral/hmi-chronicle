// NEOFORCE 星海书信浮窗控制器：舰娘实时通信、主动角色简档来信与已读管理
// 严格遵守：模型正文纯文本安全渲染（renderSafeParagraphs），不执行 HTML

import {
  escapeHtml,
  formatGameDate,
  formatRealTime,
  renderSafeParagraphs,
  resolveCharacterPortraitUri,
  renderPortraitImage,
  getProtagonistInfo,
} from './format.mjs?v=cb62723f';

/**
 * 免后端预览模式：基于样例存档构造本地只读星海信箱
 */
// 与后端 standalone/mail.cjs 保持一致：仅包含按 867 设定初始即认识的远方舰娘领主
const INITIAL_KNOWN_LORDS = {
  张长春: ['朱邪鞍山'],
  朱邪鞍山: ['张长春'],
  伦道夫: ['初夏'],
  初夏: ['伦道夫', '海达人'],
  海达人: ['初夏'],
  Z1: ['声望'],
  声望: ['Z1'],
};

function getPreviewKnownLordNames(save, heroName, catalog) {
  const known = new Set();
  for (const name of INITIAL_KNOWN_LORDS[heroName] || []) known.add(name);
  if (save?.role === 'admiral') {
    const summoner = catalog?.lords?.[save.siteCode]?.name;
    if (summoner) {
      for (const name of INITIAL_KNOWN_LORDS[summoner] || []) known.add(name);
    }
  }
  known.delete(heroName);
  return known;
}

export function buildPreviewMailbox(save, catalog) {
  if (!save) return null;
  const tables = save.tables || {};
  const hero = getProtagonistInfo(save, catalog);
  const gameDate = tables.global?.[0]?.当前时间 || '0867-01-01 08:00';
  const siteByCode = new Map((catalog?.sites || []).map((s) => [s.code, s]));
  const statsByName = new Map((tables.stats || []).map((s) => [s.角色姓名, s]));
  const contacts = [];
  const seen = new Set();

  const resolveHoldings = (lordName, siteMeta) => {
    const shortName = String(siteMeta?.rawLord || lordName || '').replace(/〔[^〕]*〕/g, '').trim();
    return (tables.strongholds || [])
      .filter((sh) => {
        const raw = String(sh.直属领主 || '');
        if (!raw.includes('〔hm_')) return false;
        const clean = raw.replace(/〔[^〕]*〕/g, '').trim();
        return clean === lordName || (shortName && clean === shortName);
      })
      .map((sh) => ({
        code: sh.据点编号,
        name: sh.据点名称,
        kind: sh.据点类型,
        gov: sh.实行政体,
        estate: sh.地产改建 || '未核',
        system: sh.地产改建 === '港区' ? '港区制' : sh.实行政体,
      }));
  };

  for (const ch of tables.characters || []) {
    const name = String(ch.姓名 || '').trim();
    if (!name || name === hero.name || seen.has(name)) continue;
    seen.add(name);
    const protoMatch = /【原型：([^】]+)】/.exec(String(ch.过往经历 || ''));
    const poolId = protoMatch ? protoMatch[1] : '';
    const lordEntry = Object.entries(catalog?.lords || {}).find(([, l]) => l.name === name);
    const siteCode = lordEntry ? lordEntry[0] : '';
    const siteMeta = siteCode ? siteByCode.get(siteCode) : null;
    const holdings = lordEntry ? resolveHoldings(lordEntry[1].name, siteMeta) : [];
    const portCities = holdings.filter((h) => h.system === '港区制').map((h) => h.name);
    const st = statsByName.get(name) || {};
    const id = lordEntry ? 'lord:' + lordEntry[1].key : poolId ? 'pool:' + poolId : 'char:' + name;
    contacts.push({
      id,
      name,
      group: 'companion',
      badge: lordEntry ? lordEntry[1].title : ch.角色类型 || '同行者',
      title: lordEntry ? lordEntry[1].title : ch.一句话介绍 || ch.角色类型 || '同行者',
      location: ch.所在地点 || tables.global?.[0]?.当前位置 || '行营',
      present: ch.在场状态 === '在场',
      favor: st.好感度 !== '' && st.好感度 !== undefined ? Number(st.好感度) : null,
      trust: st.信任度 !== '' && st.信任度 !== undefined ? Number(st.信任度) : null,
      hull: '',
      nation: '',
      poolId,
      siteCode,
      portraitKey: siteMeta?.portrait || '',
      realm: siteMeta?.realm || '',
      holdings,
      estateSummary: holdings.map((h) => h.name + '(' + h.system + ')').join('、'),
      profile: {
        name,
        title: lordEntry ? lordEntry[1].title : ch.一句话介绍 || ch.角色类型 || '同行者',
        badge: lordEntry ? lordEntry[1].title : ch.角色类型 || '同行者',
        realm: siteMeta?.realm || '',
        location: ch.所在地点 || tables.global?.[0]?.当前位置 || '行营',
        present: ch.在场状态 === '在场',
        favor: st.好感度 !== '' && st.好感度 !== undefined ? Number(st.好感度) : null,
        trust: st.信任度 !== '' && st.信任度 !== undefined ? Number(st.信任度) : null,
        hull: '',
        nation: '',
        appearance: ch.外貌特征 || '',
        purpose: lordEntry?.[1]?.purpose || '',
        portCities,
        statusNote: ch.在场状态 === '在场' ? '正随行在侧' : 'NEOFORCE 信道在线',
      },
      messageCount: 0,
      unreadCount: 0,
      lastMessageAt: null,
      lastPreview: '',
    });
  }

  const knownLords = getPreviewKnownLordNames(save, hero.name, catalog);
  for (const [code, lord] of Object.entries(catalog?.lords || {})) {
    if (!knownLords.has(lord.name) || lord.name === hero.name || seen.has(lord.name)) continue;
    seen.add(lord.name);
    const siteMeta = siteByCode.get(code);
    const holdings = resolveHoldings(lord.name, siteMeta);
    const portCities = holdings.filter((h) => h.system === '港区制').map((h) => h.name);
    contacts.push({
      id: 'lord:' + lord.key,
      name: lord.name,
      group: 'lord',
      badge: siteMeta?.realm ? siteMeta.realm + ' · 舰娘领主' : '舰娘领主',
      title: lord.title,
      location: siteMeta?.name || '',
      present: false,
      favor: null,
      trust: null,
      hull: '',
      nation: '',
      poolId: '',
      siteCode: code,
      portraitKey: siteMeta?.portrait || '',
      realm: siteMeta?.realm || '',
      holdings,
      estateSummary: holdings.map((h) => h.name + '(' + h.system + ')').join('、'),
      profile: {
        name: lord.name,
        title: lord.title,
        badge: siteMeta?.realm ? siteMeta.realm + ' · 舰娘领主' : '舰娘领主',
        realm: siteMeta?.realm || '',
        location: siteMeta?.name || '',
        present: false,
        favor: null,
        trust: null,
        hull: '',
        nation: '',
        appearance: lord.appearance || '',
        purpose: lord.purpose || '',
        portCities,
        statusNote: siteMeta?.name ? '驻于' + siteMeta.name + '，港区信道畅通' : 'NEOFORCE 信道在线',
      },
      messageCount: 0,
      unreadCount: 0,
      lastMessageAt: null,
      lastPreview: '',
    });
  }

  const first = contacts[0];
  const messages = [];
  if (first) {
    const portHint = first.profile?.portCities?.length
      ? '治下' + first.profile.portCities.join('、') + '皆已改行港区制，军港与商账运转如常。'
      : '眼下周边防务与账目皆在照看之中。';
    const body = [
      hero.name + '，见字如晤。',
      'NEOFORCE 残留在旧大陆上空的神秘信道刚刚接通了你的频率。我先将自己的角色简档与近况寄来，往后你随时可借这层电波直接与我通话，不必苦等驿马。',
      first.present
        ? '我此刻就在你身侧不远，日后无论分头行军还是隔城调度都能即时传信。'
        : '我现正驻守在' + (first.location || '远方港区') + '，' + portHint,
    ].join('\n\n');
    messages.push({
      id: 'preview-welcome',
      contactId: first.id,
      contactName: first.name,
      direction: 'in',
      subject: first.name + '的 NEOFORCE 初通简报',
      body,
      profile: first.profile,
      gameDate,
      proactive: true,
      read: false,
      saveRevision: save.revision || 0,
      created: new Date().toISOString(),
    });
    first.messageCount = 1;
    first.unreadCount = 1;
    first.lastMessageAt = messages[0].created;
    first.lastPreview = messages[0].subject;
  }

  return {
    revision: save.revision || 0,
    gameDate,
    unreadTotal: messages.length,
    contacts,
    messages,
  };
}

export class MailView {
  constructor({
    catalog,
    art,
    onSend,
    onPull,
    onMarkRead,
    onReferenceToChronicle,
    onOpenSettings,
  }) {
    this.catalog = catalog;
    this.art = art;
    this.onSend = onSend;
    this.onPull = onPull;
    this.onMarkRead = onMarkRead;
    this.onReferenceToChronicle = onReferenceToChronicle;
    this.onOpenSettings = onOpenSettings;

    this.workspaceEl = document.getElementById('mail-workspace');
    this.headMetaEl = document.getElementById('mail-head-meta');
    this.selectedContactId = null;
    this.draftsByContact = new Map();
    this.profileExpanded = null;
    this.mobilePane = 'list'; // 'list' | 'thread'
    this.lastProps = null;
    this._lastRenderedMsgCount = 0;
  }

  _isMobileUi() {
    return document.getElementById('app-root')?.getAttribute('data-ui-mode') === 'mobile';
  }

  reset() {
    this.selectContact(null);
    this.draftsByContact.clear();
    this.profileExpanded = null;
  }

  selectContact(contactId) {
    this.selectedContactId = contactId || null;
    this.mobilePane = contactId ? 'thread' : 'list';
  }

  setMobilePane(pane) {
    this.mobilePane = pane === 'thread' ? 'thread' : 'list';
  }

  _resolveAvatar(contact) {
    if (!contact) return '';
    const uri = resolveCharacterPortraitUri(contact.name, this.catalog, this.art, {
      id: contact.poolId || '',
      w: 160,
    });
    if (uri) return uri;
    if (contact.portraitKey && this.art?.portraits?.[contact.portraitKey]) {
      return this.art.portraits[contact.portraitKey];
    }
    return '';
  }

  _pickActiveContact(mailbox) {
    const contacts = mailbox?.contacts || [];
    if (!contacts.length) return null;
    if (this.selectedContactId && contacts.some((c) => c.id === this.selectedContactId)) {
      return contacts.find((c) => c.id === this.selectedContactId);
    }
    const unread = contacts.find((c) => c.unreadCount > 0);
    const withMsg = contacts.find((c) => c.messageCount > 0);
    const chosen = unread || withMsg || contacts[0];
    this.selectedContactId = chosen.id;
    return chosen;
  }

  render(props) {
    this.lastProps = props;
    const {
      mode,
      mailbox,
      modelsConfigured,
      busy,
      mailBusy,
      backendUnavailable,
      isOpen,
    } = props;

    // 输入时按联系人保存。重绘时旧文本框可能仍属于上一位联系人。
    if (this.headMetaEl) {
      if (backendUnavailable) {
        this.headMetaEl.textContent = '后端待重启';
      } else if (!mailbox) {
        this.headMetaEl.textContent = '信道待接入';
      } else {
        const u = mailbox.unreadTotal || 0;
        this.headMetaEl.textContent = u > 0 ? `${u} 封未读来信` : (mailbox.contacts?.length ? `已接通 ${mailbox.contacts.length} 条频段` : '暂无已结识频段');
      }
    }

    if (!this.workspaceEl) return;

    if (backendUnavailable) {
      this.workspaceEl.innerHTML = `
        <div class="mail-unavailable">
          <div class="data-card accent-left">
            <div class="card-title">NEOFORCE 书信接口尚未在当前后端生效</div>
            <p class="card-muted-text fangsong" style="margin:8px 0 0;line-height:1.75">
              检测到本机 18670 独立后端仍在运行旧版进程，暂未挂载 <code>/mail</code> 实时书信路由。
              请在无生成任务时重启独立后端并刷新页面，即可启用与舰娘们的实时通信与主动简报。
            </p>
          </div>
        </div>
      `;
      return;
    }

    if (!mailbox || !(mailbox.contacts || []).length) {
      this.workspaceEl.innerHTML = `
        <div class="mail-unavailable">
          <div class="data-card accent-left">
            <div class="card-title">尚未收录可联络的 NEOFORCE 频段</div>
            <p class="card-muted-text fangsong" style="margin:8px 0 0;line-height:1.75">
              星海书信仅显示你已结识的同行者、招募舰娘与熟识的远方领主；尚未谋面的舰娘不会提前出现在列表中。
              前往「司署 → 人物与抽卡」进行抽卡或寻访，或在编年长卷中结识新人物后，她们的频段会自动接入此处。
            </p>
          </div>
        </div>
      `;
      return;
    }

    const active = this._pickActiveContact(mailbox);
    const companions = mailbox.contacts.filter((c) => c.group === 'companion');
    const lords = mailbox.contacts.filter((c) => c.group !== 'companion');
    const threadMsgs = (mailbox.messages || []).filter((m) => m.contactId === active.id);
    const latestProfile = [...threadMsgs].reverse().find((m) => m.direction === 'in' && m.profile)?.profile || active.profile || {};
    const draftText = this.draftsByContact.get(active.id) || '';
    const canSend = mode === 'live' && !busy && !mailBusy;
    const canPull = mode === 'live' && !busy && !mailBusy;
    const isMobile = this._isMobileUi();
    const showProfile = this.profileExpanded === null ? !isMobile : Boolean(this.profileExpanded);
    this.workspaceEl.dataset.mobilePane = this.mobilePane;

    const renderContactRow = (c) => {
      const avatar = this._resolveAvatar(c);
      const isSel = c.id === active.id;
      const subText = c.lastPreview || c.location || c.title || '频段在线';
      return `
        <button type="button" class="mail-contact-item ${isSel ? 'is-active' : ''} ${c.unreadCount > 0 ? 'has-unread' : ''}" data-mail-contact="${escapeHtml(c.id)}">
          <div class="mail-avatar-wrap">
            ${renderPortraitImage(c.name, avatar, { className: 'mail-avatar', fallbackClass: 'mail-avatar-mono', id: c.poolId, w: 160 })}
            ${c.present ? '<span class="mail-present-dot" title="在场随行"></span>' : ''}
          </div>
          <div class="mail-contact-meta">
            <div class="mail-contact-top">
              <strong class="mail-contact-name">${escapeHtml(c.name)}</strong>
              ${c.unreadCount > 0 ? `<span class="mail-unread-pill num">${c.unreadCount}</span>` : ''}
            </div>
            <div class="mail-contact-sub">${escapeHtml(subText)}</div>
          </div>
        </button>
      `;
    };

    const activeAvatar = this._resolveAvatar(active);
    const hullTag = [latestProfile.nation || active.nation, latestProfile.hull || active.hull].filter(Boolean).join(' · ');
    const portCities = Array.isArray(latestProfile.portCities) ? latestProfile.portCities : [];
    const favorVal = latestProfile.favor ?? active.favor;
    const trustVal = latestProfile.trust ?? active.trust;

    const msgHtml = threadMsgs.length
      ? threadMsgs
          .map((m) => {
            const isIn = m.direction === 'in';
            const stamp = isIn ? (m.proactive ? '主动简报' : '实时回信') : '我方去笺';
            const p = isIn ? m.profile : null;
            const pPills = [];
            if (p?.location) pPills.push(`驻地：${p.location}${p.present ? '（在场）' : ''}`);
            if (p?.portCities?.length) pPills.push(`港区：${p.portCities.join('、')}`);
            if (p?.favor !== null && p?.favor !== undefined) pPills.push(`好感 ${p.favor}`);
            if (p?.trust !== null && p?.trust !== undefined) pPills.push(`信任 ${p.trust}`);
            return `
              <article class="mail-msg ${isIn ? 'is-in' : 'is-out'} ${m.proactive ? 'is-proactive' : ''}">
                <header class="mail-msg-head">
                  <div class="mail-msg-head-left">
                    <span class="mail-stamp ${isIn ? (m.proactive ? 'is-proactive' : 'is-in') : 'is-out'}">${stamp}</span>
                    <strong class="mail-msg-subject">${escapeHtml(m.subject || (isIn ? '星海来笺' : '去笺'))}</strong>
                  </div>
                  <span class="mail-msg-date num">${escapeHtml(formatGameDate(m.gameDate))}</span>
                </header>
                <div class="mail-msg-body fangsong">${renderSafeParagraphs(m.body)}</div>
                ${p && (p.statusNote || pPills.length) ? `
                  <div class="mail-msg-dossier">
                    ${p.statusNote ? `<div class="mail-dossier-note">近况：${escapeHtml(p.statusNote)}</div>` : ''}
                    ${pPills.length ? `<div class="mail-dossier-pills">${pPills.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>` : ''}
                  </div>
                ` : ''}
                ${isIn ? `
                  <footer class="mail-msg-foot">
                    <span class="mail-msg-time">${escapeHtml(formatRealTime(m.created))}</span>
                    <button type="button" class="action-pill-btn mail-ref-btn" data-mail-ref="${escapeHtml(m.id)}" title="将此信要点填入编年长卷笔砚">转入笔砚</button>
                  </footer>
                ` : `
                  <footer class="mail-msg-foot">
                    <span class="mail-msg-time">${escapeHtml(formatRealTime(m.created))}</span>
                  </footer>
                `}
              </article>
            `;
          })
          .join('')
      : `
        <div class="mail-empty-thread">
          <div class="mail-empty-title">NEOFORCE 频段已校准 · ${escapeHtml(active.name)}</div>
          <p class="fangsong">尚未有往来书信。你可以直接从下方发送实时讯息，或点击上方「索取近况来笺」接收她的角色简报。</p>
        </div>
      `;

    this.workspaceEl.innerHTML = `
      <aside class="mail-sidebar" aria-label="舰娘通信频段">
        ${companions.length ? `
          <div class="mail-group-hd">同行与已结识 <span class="num">${companions.length}</span></div>
          <div class="mail-contact-list">${companions.map(renderContactRow).join('')}</div>
        ` : ''}
        ${lords.length ? `
          <div class="mail-group-hd">已知远方舰娘 <span class="num">${lords.length}</span></div>
          <div class="mail-contact-list">${lords.map(renderContactRow).join('')}</div>
        ` : ''}
      </aside>

      <section class="mail-thread-pane">
        <div class="mail-mobile-thread-bar">
          <button type="button" class="action-pill-btn mail-mobile-back-btn" id="btn-mail-back-list">‹ 返回频段</button>
          <div class="mail-mobile-thread-title">
            <strong>${escapeHtml(active.name)}</strong>
            <span>${escapeHtml(active.present ? '随行在侧' : active.location || '频段在线')}</span>
          </div>
        </div>
        <div class="mail-profile-card">
          <div class="mail-profile-head">
            <div class="mail-profile-id">
              ${renderPortraitImage(active.name, activeAvatar, { className: 'mail-profile-avatar', fallbackClass: 'mail-profile-mono', id: active.poolId, w: 160 })}
              <div class="mail-profile-titles">
                <div class="mail-profile-name-row">
                  <strong>${escapeHtml(active.name)}</strong>
                  <span class="hmi-badge ${active.present ? 'good' : 'port'}">${escapeHtml(active.present ? '随行在侧' : active.badge || 'NEOFORCE 频段')}</span>
                </div>
                <div class="mail-profile-sub">${escapeHtml(latestProfile.title || active.title || '')}</div>
              </div>
            </div>
            <div class="mail-profile-actions">
              <button type="button" class="strat-btn" id="btn-mail-pull-current" ${canPull ? '' : 'disabled'} title="让该舰娘通过 NEOFORCE 主动寄来一份近况与角色简报">
                ${mailBusy ? '接收中…' : '索取近况来笺'}
              </button>
              <button type="button" class="action-pill-btn" id="btn-mail-toggle-profile">${showProfile ? '收起简档' : '展开简档'}</button>
            </div>
          </div>
          ${showProfile ? `
            <div class="mail-profile-body">
              <div class="mail-profile-tags">
                ${latestProfile.location ? `<span class="stat-chip">驻地 <b>${escapeHtml(latestProfile.location)}</b></span>` : ''}
                ${hullTag ? `<span class="stat-chip">${escapeHtml(hullTag)}</span>` : ''}
                ${latestProfile.realm && !hullTag ? `<span class="stat-chip">势力 <b>${escapeHtml(latestProfile.realm)}</b></span>` : ''}
                ${favorVal !== null && favorVal !== undefined ? `<span class="stat-chip num">好感 <b>${favorVal}</b></span>` : ''}
                ${trustVal !== null && trustVal !== undefined ? `<span class="stat-chip num">信任 <b>${trustVal}</b></span>` : ''}
                ${portCities.length ? `<span class="stat-chip is-port">港区 <b>${escapeHtml(portCities.join('、'))}</b></span>` : ''}
              </div>
              ${latestProfile.statusNote ? `<div class="mail-profile-status fangsong">近况：${escapeHtml(latestProfile.statusNote)}</div>` : ''}
              ${latestProfile.purpose ? `<div class="mail-profile-purpose">志向：${escapeHtml(latestProfile.purpose)}</div>` : ''}
            </div>
          ` : ''}
        </div>

        <div class="mail-messages-stream" id="mail-messages-stream">
          ${msgHtml}
        </div>

        <div class="mail-composer">
          ${mode !== 'live'
            ? '<div class="mail-composer-hint">当前为预览模式，仅展示样例书信；启动本地后端并配置模型后可实时往来通信。</div>'
            : !modelsConfigured
              ? `<div class="mail-composer-hint is-warn"><span>尚未配置 AI 模型，实时回信需先配置接口（主动简报仍可离线接收）。</span><button type="button" class="action-pill-btn" id="btn-mail-open-settings">API设置</button></div>`
              : ''}
          <div class="mail-composer-row">
            <textarea
              id="mail-input"
              class="field-input mail-input"
              rows="2"
              placeholder="${mode !== 'live' ? '预览模式暂不可发送……' : `经 NEOFORCE 向${escapeHtml(active.name)}发送实时讯息（Ctrl+Enter 发送）……`}"
              ${canSend ? '' : 'disabled'}
            >${escapeHtml(draftText)}</textarea>
            <button type="button" class="strat-btn is-gold mail-send-btn" id="btn-mail-send" ${canSend ? '' : 'disabled'}>
              ${mailBusy ? '传输中…' : '实时发送'}
            </button>
          </div>
        </div>
      </section>
    `;

    this._bindEvents(active, threadMsgs, mailbox);

    // 桌面双栏模式打开即标已读；手机双页模式仅在进入具体会话详情页时标已读
    if (isOpen && active.unreadCount > 0 && (!isMobile || this.mobilePane === 'thread')) {
      this.onMarkRead?.(active.id);
    }

    // 新消息到达时滚动至底部
    const stream = this.workspaceEl.querySelector('#mail-messages-stream');
    if (stream) {
      stream.scrollTop = stream.scrollHeight;
    }
    this._lastRenderedMsgCount = threadMsgs.length;
  }

  _bindEvents(active, threadMsgs) {
    const backBtn = this.workspaceEl.querySelector('#btn-mail-back-list');
    if (backBtn) {
      backBtn.onclick = () => {
        this.mobilePane = 'list';
        this.render(this.lastProps);
        this.workspaceEl.querySelector('.mail-contact-item.is-active').focus();
      };
    }

    this.workspaceEl.querySelectorAll('[data-mail-contact]').forEach((btn) => {
      btn.onclick = () => {
        const cid = btn.dataset.mailContact;
        if (!cid) return;
        this.selectContact(cid);
        this.render(this.lastProps);
        if (this._isMobileUi()) this.workspaceEl.querySelector('#btn-mail-back-list').focus();
      };
    });

    const toggleProf = this.workspaceEl.querySelector('#btn-mail-toggle-profile');
    if (toggleProf) {
      toggleProf.onclick = () => {
        const cur = this.profileExpanded === null ? !this._isMobileUi() : Boolean(this.profileExpanded);
        this.profileExpanded = !cur;
        if (this.lastProps) this.render(this.lastProps);
      };
    }

    const pullBtn = this.workspaceEl.querySelector('#btn-mail-pull-current');
    if (pullBtn) {
      pullBtn.onclick = () => this.onPull?.({ contactId: active.id, force: true });
    }

    const openSetBtn = this.workspaceEl.querySelector('#btn-mail-open-settings');
    if (openSetBtn) {
      openSetBtn.onclick = () => this.onOpenSettings?.();
    }

    this.workspaceEl.querySelectorAll('[data-mail-ref]').forEach((btn) => {
      btn.onclick = () => {
        const msg = threadMsgs.find((m) => m.id === btn.dataset.mailRef);
        if (msg) this.onReferenceToChronicle?.(msg);
      };
    });

    const inputEl = this.workspaceEl.querySelector('#mail-input');
    const sendBtn = this.workspaceEl.querySelector('#btn-mail-send');
    const triggerSend = async () => {
      if (!inputEl || sendBtn?.disabled) return;
      const text = inputEl.value.trim();
      if (!text) return;
      this.draftsByContact.set(active.id, text);
      const ok = await this.onSend?.(active.id, text);
      if (ok) {
        this.draftsByContact.set(active.id, '');
        const cur = this.workspaceEl.querySelector('#mail-input');
        if (cur && this.selectedContactId === active.id) cur.value = '';
      }
    };
    if (sendBtn) sendBtn.onclick = triggerSend;
    if (inputEl) {
      inputEl.oninput = () => {
        this.draftsByContact.set(active.id, inputEl.value);
      };
      inputEl.onkeydown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          triggerSend();
        }
      };
    }
  }
}

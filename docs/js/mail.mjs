// NEOFORCE 星海书信浮窗控制器：舰娘实时通信、主动角色简档来信与已读管理
// 严格遵守：模型正文纯文本安全渲染（renderSafeParagraphs），不执行 HTML

import {
  escapeHtml,
  formatGameDate,
  formatRealTime,
  renderSafeParagraphs,
  resolveCharacterPortraitUri,
  renderPortraitImage,
} from './format.mjs?v=bf7a177f';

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
      mailbox,
      modelsConfigured,
      busy,
      mailBusy,
      isOpen,
    } = props;

    // 输入时按联系人保存。重绘时旧文本框可能仍属于上一位联系人。
    if (this.headMetaEl) {
      if (!mailbox) {
        this.headMetaEl.textContent = '信道待接入';
      } else {
        const u = mailbox.unreadTotal || 0;
        this.headMetaEl.textContent = u > 0 ? `${u} 封未读来信` : (mailbox.contacts?.length ? `已接通 ${mailbox.contacts.length} 条频段` : '暂无已结识频段');
      }
    }

    if (!this.workspaceEl) return;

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
    const canSend = !busy && !mailBusy;
    const canPull = !busy && !mailBusy;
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
          ${!modelsConfigured
            ? `<div class="mail-composer-hint is-warn"><span>尚未配置 AI 模型，实时回信需先配置接口（主动简报仍可离线接收）。</span><button type="button" class="action-pill-btn" id="btn-mail-open-settings">API设置</button></div>`
            : ''}
          <div class="mail-composer-row">
            <textarea
              id="mail-input"
              class="field-input mail-input"
              rows="2"
              placeholder="经 NEOFORCE 向${escapeHtml(active.name)}发送实时讯息（Ctrl+Enter 发送）……"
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

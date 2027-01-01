'use strict';
const { randomUUID } = require('node:crypto');
const { locations, locationRow, catalog, strategy, world, need, text } = require('./rules.cjs');
const { ensureMailTable, transaction } = require('./storage.cjs');
const { visible } = require('./context.cjs');
const commerce = require('./commerce.cjs');
const { isSilentNarrativeReceipt, formatNarrativeReceiptText } = require('./receipt-policy.cjs');

const EXTRA_LORDS = {
  s_alexandria: { key: 's_alexandria', name: '标枪', title: '亚历山大与非斯 · 舰娘领主', purpose: '经略地中海与马格里布商港' },
  s_tabriz: { key: 's_tabriz', name: '不惧', title: '大不里士 · 阿塞拜疆领主', purpose: '守望里海西岸与两河关津' },
};

// 各开局主角按 867 设定初始即认识的远方舰娘领主（未谋面的远方领主不提前出现）
const INITIAL_KNOWN_LORDS = {
  张长春: ['朱邪鞍山'],
  朱邪鞍山: ['张长春'],
  伦道夫: ['初夏'],
  初夏: ['伦道夫', '海达人'],
  海达人: ['初夏'],
  Z1: ['声望'],
  声望: ['Z1'],
};

const POOL_BY_ID = new Map();
const POOL_BY_NAME = new Map();
for (const [poolName, list] of [
  ['ship', strategy.HOLY_BUILD_POOL || []],
  ['griffin', strategy.GRIFFIN_POOL || []],
  ['arknights', strategy.ARKNIGHTS_POOL || []],
]) {
  for (const item of list) {
    const rec = { ...item, pool: poolName };
    if (item.id && !POOL_BY_ID.has(item.id)) POOL_BY_ID.set(item.id, rec);
    if (item.name && !POOL_BY_NAME.has(item.name)) POOL_BY_NAME.set(item.name, rec);
  }
}

function cleanLordName(raw) {
  return String(raw || '').replace(/〔[^〕]*〕/g, '').trim();
}

function findPoolRecord(charRow) {
  const exp = String(charRow?.过往经历 || '');
  const m = /【原型：([^】]+)】/.exec(exp);
  if (m && POOL_BY_ID.has(m[1])) return POOL_BY_ID.get(m[1]);
  return POOL_BY_NAME.get(charRow?.姓名) || null;
}

function findLoreForContact(name, quests) {
  const hits = (world.lore || []).filter((e) => {
    if (!e || !(e.comment || '').startsWith('人物｜')) return false;
    if ((e.comment || '').includes(name)) return true;
    return (e.keys || []).some((k) => !k.startsWith('/') && (k === name || name.includes(k)));
  });
  if (!hits.length) return '';
  const raw = visible(hits[0].content || '', quests || [], name)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return raw.slice(0, 1400);
}

function buildLordInfoLookup() {
  const byName = new Map();
  const byId = new Map();
  for (const [code, lord] of Object.entries(catalog.lords)) {
    const rec = { code, id: 'lord:' + lord.key, lord, extra: false };
    byName.set(lord.name, rec);
    byId.set(rec.id, rec);
  }
  for (const [code, extra] of Object.entries(EXTRA_LORDS)) {
    const rec = { code, id: 'lord:' + code, lord: extra, extra: true };
    if (!byName.has(extra.name)) byName.set(extra.name, rec);
    byId.set(rec.id, rec);
  }
  return { byName, byId };
}

const LORD_LOOKUP = buildLordInfoLookup();

function getInitialKnownLordNames(state, heroName) {
  const known = new Set();
  for (const name of INITIAL_KNOWN_LORDS[heroName] || []) known.add(name);
  if (state.role === 'admiral') {
    const summoner = catalog.lords[state.siteCode]?.name;
    if (summoner) {
      for (const name of INITIAL_KNOWN_LORDS[summoner] || []) known.add(name);
    }
  }
  known.delete(heroName);
  return known;
}

function buildContacts(state, historyRows = []) {
  const b = state.tables;
  const hero = b.protagonist[0] || {};
  const heroName = String(hero.姓名 || '').trim();
  const statsByName = new Map((b.stats || []).map((s) => [s.角色姓名, s]));
  const siteByCode = locations;
  const shByCode = new Map((b.strongholds || []).map((s) => [s.据点编号, s]));
  const contacts = new Map();

  const holdingsByOwner = new Map();
  for (const sh of b.strongholds || []) {
    const raw = String(sh.直属领主 || '');
    if (!raw.includes('〔hm_')) continue;
    const clean = cleanLordName(raw);
    if (!holdingsByOwner.has(clean)) holdingsByOwner.set(clean, []);
    holdingsByOwner.get(clean).push({
      code: sh.据点编号,
      name: sh.据点名称,
      kind: sh.据点类型,
      gov: sh.实行政体,
      estate: sh.地产改建 || '未核',
      system: commerce.system(sh),
    });
  }

  function resolveLordHoldings(lordRec) {
    if (!lordRec) return { list: [], estateSummary: '', siteMeta: null };
    const siteMeta = siteByCode.get(lordRec.code) || null;
    const sh = shByCode.get(lordRec.code);
    const shortName = cleanLordName(siteMeta?.rawLord || lordRec.lord.name);
    const list = holdingsByOwner.get(shortName) || holdingsByOwner.get(lordRec.lord.name) || [];
    const estateSummary = list.length
      ? list.map((h) => h.name + '(' + (h.system || h.gov) + ')').join('、')
      : sh
        ? sh.据点名称 + '(' + (commerce.system(sh) || sh.实行政体) + ')'
        : '';
    return { list, estateSummary, siteMeta };
  }

  function addOrMerge(c) {
    if (!c || !c.id || !c.name || c.name === heroName) return;
    const prev = contacts.get(c.id);
    if (!prev) {
      contacts.set(c.id, c);
    } else {
      contacts.set(c.id, {
        ...prev,
        ...c,
        group: prev.group === 'companion' || c.group === 'companion' ? 'companion' : c.group,
        holdings: c.holdings?.length ? c.holdings : prev.holdings,
        estateSummary: c.estateSummary || prev.estateSummary,
        quote: c.quote || prev.quote,
        bio: c.bio || prev.bio,
        portraitKey: c.portraitKey || prev.portraitKey,
      });
    }
  }

  // 1) 当前已结识 / 同行 / 开局角色团 / 圣建招募人物
  for (const ch of b.characters || []) {
    const name = String(ch.姓名 || '').trim();
    if (!name || name === heroName) continue;
    const poolRec = findPoolRecord(ch);
    const lordRec = LORD_LOOKUP.byName.get(name) || null;
    const { list, estateSummary, siteMeta } = resolveLordHoldings(lordRec);
    const st = statsByName.get(name) || {};
    const id = lordRec
      ? lordRec.id
      : poolRec?.id
        ? 'pool:' + poolRec.id
        : 'char:' + name;
    addOrMerge({
      id,
      name,
      group: 'companion',
      badge: poolRec
        ? poolRec.pool === 'ship'
          ? [poolRec.nation, poolRec.hull].filter(Boolean).join('·') || '抽卡舰娘'
          : poolRec.pool === 'griffin'
            ? '格里芬人形'
            : '罗德岛干员'
        : lordRec
          ? lordRec.lord.title
          : ch.角色类型 || '同行者',
      title: lordRec ? lordRec.lord.title : ch.一句话介绍 || ch.角色类型 || '同行者',
      location: ch.所在地点 || b.global[0]?.当前位置 || '行营',
      present: ch.在场状态 === '在场',
      favor: st.好感度 !== '' && st.好感度 !== undefined ? Number(st.好感度) : null,
      trust: st.信任度 !== '' && st.信任度 !== undefined ? Number(st.信任度) : null,
      relation: ch.人际关系 || '',
      appearance: ch.外貌特征 || lordRec?.lord?.appearance || '',
      purpose: lordRec?.lord?.purpose || '',
      bio: ch.一句话介绍 || '',
      quote: poolRec?.quote || '',
      hull: poolRec?.hull || '',
      nation: poolRec?.nation || '',
      poolId: poolRec?.id || '',
      siteCode: lordRec ? lordRec.code : '',
      portraitKey: siteMeta?.portrait || '',
      realm: siteMeta?.realm || '',
      holdings: list,
      estateSummary,
    });
  }

  function addKnownLord(lordRec) {
    if (!lordRec || lordRec.lord.name === heroName) return;
    const lord = lordRec.lord;
    const { list, estateSummary, siteMeta } = resolveLordHoldings(lordRec);
    const existing = [...contacts.values()].find((x) => x.name === lord.name);
    const st = statsByName.get(lord.name) || {};
    addOrMerge({
      id: lordRec.id,
      name: lord.name,
      group: existing?.group || 'lord',
      badge: siteMeta?.realm ? siteMeta.realm + ' · 舰娘领主' : '舰娘领主',
      title: lord.title,
      location: existing?.location || (siteMeta ? siteMeta.name : ''),
      present: Boolean(existing?.present),
      favor: st.好感度 !== '' && st.好感度 !== undefined ? Number(st.好感度) : null,
      trust: st.信任度 !== '' && st.信任度 !== undefined ? Number(st.信任度) : null,
      relation: existing?.relation || '',
      appearance: lord.appearance || '',
      purpose: lord.purpose || '',
      bio: siteMeta?.note ? siteMeta.note.slice(0, 120) : lord.title,
      quote: existing?.quote || '',
      hull: existing?.hull || '',
      nation: existing?.nation || '',
      poolId: existing?.poolId || '',
      siteCode: lordRec.code,
      portraitKey: siteMeta?.portrait || '',
      realm: siteMeta?.realm || '',
      holdings: list,
      estateSummary,
    });
  }

  // 2) 主角按 867 设定初始即认识的远方舰娘领主
  for (const knownName of getInitialKnownLordNames(state, heroName)) {
    const lordRec = LORD_LOOKUP.byName.get(knownName);
    if (lordRec) addKnownLord(lordRec);
  }

  // 3) 兼容既有存档中已经产生往来书信的对象
  for (const row of historyRows || []) {
    const cid = String(row.contact_id || '').trim();
    if (!cid || contacts.has(cid)) continue;
    const lordRec = LORD_LOOKUP.byId.get(cid) || LORD_LOOKUP.byName.get(String(row.contact_name || '').trim());
    if (lordRec) {
      addKnownLord(lordRec);
      continue;
    }
    const cname = String(row.contact_name || '').trim();
    if (!cname || cname === heroName) continue;
    let prof = null;
    if (row.profile_json) {
      try { prof = JSON.parse(row.profile_json); } catch { prof = null; }
    }
    addOrMerge({
      id: cid,
      name: cname,
      group: 'lord',
      badge: prof?.badge || '旧通笺对象',
      title: prof?.title || '星海通笺旧识',
      location: prof?.location || '',
      present: false,
      favor: prof?.favor ?? null,
      trust: prof?.trust ?? null,
      relation: '',
      appearance: prof?.appearance || '',
      purpose: prof?.purpose || '',
      bio: prof?.title || '',
      quote: '',
      hull: prof?.hull || '',
      nation: prof?.nation || '',
      poolId: cid.startsWith('pool:') ? cid.slice(5) : '',
      siteCode: '',
      portraitKey: '',
      realm: prof?.realm || '',
      holdings: [],
      estateSummary: '',
    });
  }

  return [...contacts.values()];
}

function buildProfileCard(contact, statusNote = '') {
  const portCities = (contact.holdings || []).filter((h) => h.system === '港区制').map((h) => h.name);
  return {
    name: contact.name,
    title: contact.title,
    badge: contact.badge,
    realm: contact.realm || '',
    location: contact.location || '',
    present: Boolean(contact.present),
    favor: contact.favor,
    trust: contact.trust,
    hull: contact.hull || '',
    nation: contact.nation || '',
    appearance: contact.appearance || '',
    purpose: contact.purpose || '',
    portCities,
    statusNote: statusNote || (contact.present ? '正随行在侧' : contact.location ? '驻于' + contact.location : 'NEOFORCE 信道在线'),
  };
}

function formatRow(row) {
  let profile = null;
  if (row.profile_json) {
    try { profile = JSON.parse(row.profile_json); } catch { profile = null; }
  }
  return {
    id: row.id,
    contactId: row.contact_id,
    contactName: row.contact_name,
    direction: row.direction,
    subject: row.subject,
    body: row.body,
    profile,
    gameDate: row.game_date,
    proactive: Boolean(row.proactive),
    read: Boolean(row.read),
    saveRevision: Number(row.save_revision || 0),
    created: row.created,
  };
}

function pickWelcomeContact(state, contacts) {
  if (!contacts.length) return null;
  const companion = contacts.find((c) => c.group === 'companion');
  if (companion) return companion;
  const site = locations.get(state.siteCode);
  if (site?.xy) {
    let best = null;
    let bestDist = Infinity;
    for (const c of contacts) {
      const cs = locations.get(c.siteCode);
      if (!cs?.xy) continue;
      const d = (cs.xy[0] - site.xy[0]) ** 2 + (cs.xy[1] - site.xy[1]) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (best) return best;
  }
  return contacts[0];
}

function buildOfflineProactiveLetter(contact, state, reason) {
  const hero = state.tables.protagonist[0] || {};
  const site = locationRow(state.tables,state.siteCode);
  const portList = (contact.holdings || []).filter((h) => h.system === '港区制').map((h) => h.name);
  const locLine = contact.present
    ? '我此刻就在你身侧不远，顺手把自己的 NEOFORCE 频段与个人简档同步给你，日后无论分头行军还是隔城联络都更方便。'
    : contact.location
      ? '我现正驻守在' + contact.location + (portList.length ? '，治下' + portList.join('、') + '均已行港区制，码头与账房运转如常。' : '，周边风声与防务仍在照看之中。')
      : 'NEOFORCE 的神秘信道已为你校准完毕。';
  const quoteLine = contact.quote ? '\n\n「' + contact.quote + '」' : '';
  const purposeLine = contact.purpose ? '\n眼下我最惦记的事，仍是「' + contact.purpose + '」。' : '';
  const reasonLine =
    reason === 'draw'
      ? '刚循着召集波段抵达' + (site?.据点名称 || '此处') + '，先把我的舰籍与随行简报发到你的信匣里。'
      : reason === 'reform'
        ? '方才星海信道里传来你重整地产、改制城邑的回执，特致短笺相贺。'
        : reason === 'welcome'
          ? 'NEOFORCE 残留在旧大陆上空的神秘信道刚刚接通了你的频率。我先将自己的角色简档与近况寄来，往后你随时可借此频段与我实时通笺。'
          : '趁今日军务稍歇，借 NEOFORCE 信道给你捎去一份近况简报；若' + (site?.据点名称 || '你那边') + '有新动向，回信便是。';
  return {
    subject: reason === 'welcome' ? 'NEOFORCE 信道初通 · 角色简档' : reason === 'draw' ? '报到短笺 · 舰籍简档' : '来自' + (contact.location || '远方') + '的星海短笺',
    body: (hero.姓名 ? hero.姓名 + '：\n\n' : '') + reasonLine + '\n\n' + locLine + purposeLine + quoteLine,
    statusNote: contact.purpose || (contact.location ? '驻于' + contact.location : '信道保持连通'),
  };
}

function parseMailModelOutput(raw, fallbackSubject) {
  const cleaned = String(raw || '').trim();
  const fence = new RegExp('\x60{3}(?:json)?\s*([\s\S]*?)\x60{3}', 'i').exec(cleaned);
  const candidate = fence ? fence[1].trim() : cleaned;
  if (candidate.startsWith('{') && candidate.endsWith('}')) {
    try {
      const obj = JSON.parse(candidate);
      if (typeof obj.body === 'string' && obj.body.trim()) {
        return {
          subject: typeof obj.subject === 'string' && obj.subject.trim() ? obj.subject.trim().slice(0, 32) : fallbackSubject,
          body: obj.body.trim().slice(0, 2000),
          statusNote: typeof obj.statusNote === 'string' ? obj.statusNote.trim().slice(0, 60) : '',
        };
      }
    } catch {
      // fall through to plain text
    }
  }
  return {
    subject: fallbackSubject,
    body: cleaned.slice(0, 2000),
    statusNote: '',
  };
}

class MailService {
  constructor(game) {
    this.game = game;
  }

  _ensureWelcome(id, state, contacts) {
    this.game.withSave(id, (db) => {
      ensureMailTable(db);
      const count = db.prepare('SELECT COUNT(*) AS n FROM mail').get().n;
      if (count > 0) return;
      const sender = pickWelcomeContact(state, contacts);
      if (!sender) return;
      const letter = buildOfflineProactiveLetter(sender, state, 'welcome');
      const profile = buildProfileCard(sender, letter.statusNote);
      db.prepare(
        'INSERT OR IGNORE INTO mail(id,contact_id,contact_name,direction,subject,body,profile_json,game_date,proactive,read,save_revision,trigger_key,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).run(
        randomUUID(),
        sender.id,
        sender.name,
        'in',
        letter.subject,
        letter.body,
        JSON.stringify(profile),
        state.tables.global[0]?.当前时间 || '0867-01-01 08:00',
        1,
        0,
        state.revision,
        'welcome:0',
        new Date().toISOString()
      );
    });
  }

  _readHistory(id) {
    return this.game.withSave(id, (db) => {
      ensureMailTable(db);
      return db.prepare('SELECT * FROM mail ORDER BY created ASC, rowid ASC').all();
    });
  }

  list(id) {
    const state = this.game.read(id);
    let rows = this._readHistory(id);
    const contacts = buildContacts(state, rows);
    if (!rows.length && contacts.length) {
      this._ensureWelcome(id, state, contacts);
      rows = this._readHistory(id);
    }
    const messages = rows.map(formatRow);
    const byContact = new Map();
    let unreadTotal = 0;
    for (const m of messages) {
      if (!byContact.has(m.contactId)) byContact.set(m.contactId, { count: 0, unread: 0, last: null });
      const stat = byContact.get(m.contactId);
      stat.count += 1;
      if (m.direction === 'in' && !m.read) {
        stat.unread += 1;
        unreadTotal += 1;
      }
      stat.last = m;
    }
    const enriched = contacts
      .map((c) => {
        const st = byContact.get(c.id) || { count: 0, unread: 0, last: null };
        return {
          ...c,
          profile: buildProfileCard(c, st.last?.profile?.statusNote || ''),
          messageCount: st.count,
          unreadCount: st.unread,
          lastMessageAt: st.last?.created || '',
          lastPreview: st.last ? st.last.body.replace(/\s+/g, ' ').slice(0, 48) : '',
        };
      })
      .sort((a, b) => {
        if (b.unreadCount !== a.unreadCount) return b.unreadCount - a.unreadCount;
        if (a.lastMessageAt !== b.lastMessageAt) return b.lastMessageAt.localeCompare(a.lastMessageAt);
        if (a.group !== b.group) return a.group === 'companion' ? -1 : 1;
        return a.name.localeCompare(b.name, 'zh-CN');
      });
    return {
      revision: state.revision,
      gameDate: state.tables.global[0]?.当前时间 || '',
      unreadTotal,
      contacts: enriched,
      messages,
    };
  }

  markRead(id, { contactId, messageIds } = {}) {
    this.game.read(id);
    return this.game.withSave(id, (db) => {
      ensureMailTable(db);
      if (Array.isArray(messageIds) && messageIds.length) {
        const stmt = db.prepare("UPDATE mail SET read=1 WHERE id=? AND direction='in'");
        for (const mid of messageIds) stmt.run(String(mid));
      } else if (contactId) {
        db.prepare("UPDATE mail SET read=1 WHERE contact_id=? AND direction='in'").run(String(contactId));
      } else {
        db.prepare("UPDATE mail SET read=1 WHERE direction='in'").run();
      }
      const unreadTotal = db.prepare("SELECT COUNT(*) AS n FROM mail WHERE direction='in' AND read=0").get().n;
      return { ok: true, unreadTotal };
    });
  }

  _buildPromptContext(id, state, contact, historyRows) {
    const b = state.tables;
    const hero = b.protagonist[0] || {};
    const site = locationRow(b,state.siteCode);
    const recentChronicle = this.game.withSave(id, (db) =>
      db
        .prepare("SELECT receipt FROM log WHERE json_extract(receipt,'$.type') IN ('turn','world','draw','reform','travel','strategy') ORDER BY revision DESC LIMIT 5")
        .all()
        .reverse()
        .map((r) => {
          const p = JSON.parse(r.receipt);
          if (p.type === 'turn' || p.type === 'world') return p.summary || p.message || '';
          if (isSilentNarrativeReceipt(p)) return '';
          return formatNarrativeReceiptText(p);
        })
        .filter(Boolean)
    );
    return {
      gameDate: b.global[0]?.当前时间 || '',
      hero: { name: hero.姓名, identity: hero.身份, location: site?.据点名称 || b.global[0]?.当前位置, situation: hero.近况 },
      contact: buildProfileCard(contact),
      personaLore: findLoreForContact(contact.name, b.quests),
      contactQuote: contact.quote || '',
      recentEvents: recentChronicle,
      threadHistory: historyRows.slice(-8).map((r) => ({
        from: r.direction === 'out' ? hero.姓名 : contact.name,
        date: r.game_date,
        body: r.body.slice(0, 400),
      })),
    };
  }

  async send(id, { contactId, body }, generate, signal) {
    const cleanId = text(contactId, '收信对象', 120);
    const cleanBody = text(body, '书信内容', 2000);
    const state = this.game.read(id);
    const historyRows = this._readHistory(id);
    const contacts = buildContacts(state, historyRows);
    const contact = contacts.find((c) => c.id === cleanId);
    need(contact, '未找到该舰娘通信频段');

    const prevRows = this.game.withSave(id, (db) => {
      ensureMailTable(db);
      return db.prepare('SELECT * FROM mail WHERE contact_id=? ORDER BY created ASC, rowid ASC').all(cleanId);
    });
    const ctx = this._buildPromptContext(id, state, contact, prevRows);
    const messages = [
      {
        role: 'system',
        content:
          '你是《十字军之王·幻萌入侵》公元867年旧大陆中的舰娘「' +
          contact.name +
          '」。玩家正通过 NEOFORCE 残留的神秘量子书信频段与你实时通信。请以第一人称贴合人设、身份、所在地与867年时代语境自然回信，不得代替玩家发言，不得凭空改变金币、兵力或领地归属，严禁说出系统决议名、抽卡寻访、数值变动或跨作品彩蛋等游戏术语。只返回 JSON 对象：{"subject":"简短笺题（不超过18字）","body":"回信正文（80到280字）","statusNote":"一句你当下的角色近况或心境（不超过36字）"}。',
      },
      { role: 'user', content: JSON.stringify({ ...ctx, incomingFromPlayer: cleanBody }) },
    ];

    const raw = text(await generate('mail', messages, signal, { temperature: 0.85 }), '回信内容', 6000);
    signal?.throwIfAborted();
    const parsed = parseMailModelOutput(raw, 'NEOFORCE 实时回笺');
    const now = new Date();
    const outTime = now.toISOString();
    const inTime = new Date(now.getTime() + 1).toISOString();
    const gameDate = state.tables.global[0]?.当前时间 || '0867-01-01 08:00';
    const profile = buildProfileCard(contact, parsed.statusNote);

    const outbound = {
      id: randomUUID(),
      contact_id: contact.id,
      contact_name: contact.name,
      direction: 'out',
      subject: '致 ' + contact.name,
      body: cleanBody,
      profile_json: null,
      game_date: gameDate,
      proactive: 0,
      read: 1,
      save_revision: state.revision,
      trigger_key: null,
      created: outTime,
    };
    const inbound = {
      id: randomUUID(),
      contact_id: contact.id,
      contact_name: contact.name,
      direction: 'in',
      subject: parsed.subject,
      body: parsed.body,
      profile_json: JSON.stringify(profile),
      game_date: gameDate,
      proactive: 0,
      read: 1,
      save_revision: state.revision,
      trigger_key: null,
      created: inTime,
    };

    this.game.withSave(id, (db) => {
      ensureMailTable(db);
      transaction(db, () => {
        db.prepare("UPDATE mail SET read=1 WHERE contact_id=? AND direction='in'").run(contact.id);
        const ins = db.prepare(
          'INSERT INTO mail(id,contact_id,contact_name,direction,subject,body,profile_json,game_date,proactive,read,save_revision,trigger_key,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
        );
        for (const row of [outbound, inbound]) {
          ins.run(
            row.id, row.contact_id, row.contact_name, row.direction, row.subject, row.body,
            row.profile_json, row.game_date, row.proactive, row.read, row.save_revision, row.trigger_key, row.created
          );
        }
      });
    });

    return {
      sent: formatRow(outbound),
      reply: formatRow(inbound),
      mailbox: this.list(id),
    };
  }

  async pull(id, { reason = 'auto', contactId = '', force = false } = {}, generate, signal) {
    const state = this.game.read(id);
    const historyRows = this._readHistory(id);
    const contacts = buildContacts(state, historyRows);
    if (!contacts.length) return { created: false, letter: null, mailbox: this.list(id) };

    const gameDate = state.tables.global[0]?.当前时间 || '0867-01-01 08:00';
    const dateDay = gameDate.slice(0, 10);

    const existingInfo = this.game.withSave(id, (db) => {
      ensureMailTable(db);
      return db.prepare('SELECT contact_id, proactive, game_date, save_revision, trigger_key FROM mail ORDER BY created DESC, rowid DESC').all();
    });

    const counts = new Map();
    for (const r of existingInfo) {
      if (r.proactive) counts.set(r.contact_id, (counts.get(r.contact_id) || 0) + 1);
    }

    if (!force && reason !== 'draw') {
      const sameRev = existingInfo.find((r) => r.proactive && r.save_revision === state.revision);
      if (sameRev) return { created: false, letter: null, mailbox: this.list(id) };
      if (reason === 'auto' || reason === 'advance' || reason === 'travel' || reason === 'reform') {
        const sameDay = existingInfo.find((r) => r.proactive && String(r.game_date || '').slice(0, 10) === dateDay);
        if (sameDay) return { created: false, letter: null, mailbox: this.list(id) };
      }
    }

    let target = null;
    if (contactId) {
      target = contacts.find((c) => c.id === contactId);
      need(target, '未找到该舰娘通信频段');
    } else if (reason === 'draw') {
      target = [...contacts].reverse().find((c) => c.group === 'companion' && !existingInfo.some((r) => r.contact_id === c.id));
      if (!target) return { created: false, letter: null, mailbox: this.list(id) };
    } else {
      const sorted = [...contacts].sort((a, b) => {
        const ca = counts.get(a.id) || 0;
        const cb = counts.get(b.id) || 0;
        if (ca !== cb) return ca - cb;
        if (a.group !== b.group) return a.group === 'companion' ? -1 : 1;
        return a.name.localeCompare(b.name, 'zh-CN');
      });
      target = sorted[0];
    }

    const triggerKey = force
      ? 'manual:' + randomUUID()
      : reason === 'draw'
        ? 'draw:' + target.id
        : reason + ':' + dateDay + ':' + state.revision;

    if (!force && existingInfo.some((r) => r.trigger_key === triggerKey)) {
      return { created: false, letter: null, mailbox: this.list(id) };
    }

    const prevRows = this.game.withSave(id, (db) =>
      db.prepare('SELECT * FROM mail WHERE contact_id=? ORDER BY created ASC, rowid ASC').all(target.id)
    );

    let parsed;
    let aiGenerated = false;
    try {
      const ctx = this._buildPromptContext(id, state, target, prevRows);
      const messages = [
        {
          role: 'system',
          content:
            '你是《十字军之王·幻萌入侵》公元867年旧大陆中的舰娘「' +
            target.name +
            '」。你正借 NEOFORCE 神秘信道主动给玩家寄送一封短笺，顺带附上自己的近况与角色信息（驻地、港区风声、备战或日常所见）。请以第一人称贴合人设与当前局势写作，不代替玩家决策，严禁说出系统决议名、抽卡寻访、数值变动或跨作品彩蛋等游戏术语。只返回 JSON 对象：{"subject":"简短笺题（不超过18字）","body":"来信正文（80到240字）","statusNote":"一句你当下的角色近况或心境（不超过36字）"}。',
        },
        { role: 'user', content: JSON.stringify({ ...ctx, triggerReason: reason }) },
      ];
      const raw = text(await generate('mail', messages, signal, { temperature: 0.85 }), '来信内容', 6000);
      signal?.throwIfAborted();
      parsed = parseMailModelOutput(raw, target.name + '的星海来笺');
      aiGenerated = true;
    } catch (err) {
      if (err.status === 503 || !force) {
        parsed = buildOfflineProactiveLetter(target, state, reason);
        aiGenerated = false;
      } else {
        throw err;
      }
    }

    const profile = buildProfileCard(target, parsed.statusNote);
    const row = {
      id: randomUUID(),
      contact_id: target.id,
      contact_name: target.name,
      direction: 'in',
      subject: parsed.subject,
      body: parsed.body,
      profile_json: JSON.stringify(profile),
      game_date: gameDate,
      proactive: 1,
      read: 0,
      save_revision: state.revision,
      trigger_key: triggerKey,
      created: new Date().toISOString(),
    };

    const inserted = this.game.withSave(id, (db) => {
      ensureMailTable(db);
      const r = db
        .prepare(
          'INSERT OR IGNORE INTO mail(id,contact_id,contact_name,direction,subject,body,profile_json,game_date,proactive,read,save_revision,trigger_key,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
        )
        .run(
          row.id, row.contact_id, row.contact_name, row.direction, row.subject, row.body,
          row.profile_json, row.game_date, row.proactive, row.read, row.save_revision, row.trigger_key, row.created
        );
      return r.changes === 1;
    });

    return {
      created: inserted,
      aiGenerated,
      letter: inserted ? formatRow(row) : null,
      mailbox: this.list(id),
    };
  }
}

module.exports = { MailService, buildContacts, INITIAL_KNOWN_LORDS, getInitialKnownLordNames };

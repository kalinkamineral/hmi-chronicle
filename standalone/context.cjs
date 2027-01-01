'use strict';
const { briefing } = require('./fronts.cjs');
const vassals = require('./vassals.cjs');
const { world, need, locationRow } = require('./rules.cjs');
const laws = require('./laws.cjs');
const deepsea = require('./deepsea.cjs');
const neoforce = require('./neoforce.cjs');
const buildings = require('./buildings.cjs');
const equipment = require('./equipment.cjs');
const { isSilentNarrativeReceipt, formatNarrativeReceiptText } = require('./receipt-policy.cjs');
// v0.3 uses conjunctions of task cells and parenthesised seed alternatives. Never eval card text.
function gate(cond, quests, seed) {
  if (cond.includes(' & ')) return cond.split(' & ').every((x) => gate(x, quests, seed));
  if (cond.startsWith('!(') && cond.endsWith(')')) return !gate(cond.slice(2, -1), quests, seed);
  if (cond.startsWith('(') && cond.endsWith(')')) return gate(cond.slice(1, -1), quests, seed);
  if (cond.includes(',')) return cond.split(',').some((x) => gate(x.trim(), quests, seed));
  if (cond.startsWith('seed:')) return seed.includes(cond.slice(5));
  const match = /^cell:人物任务表\/(hm-[a-z0-9]+)\/(阶段|状态|分支) (==|>=) (\S+)$/.exec(cond);
  if (!match) throw Error('世界书条件不受支持：' + cond);
  const [, id, key, op, value] = match,
    row = quests.find((q) => q.任务ID === id);
  return !!row && (op === '==' ? String(row[key]) === value : Number(row[key]) >= Number(value));
}
function visible(content, quests, seed) {
  const active = [true];
  let output = '',
    at = 0;
  for (const tag of content.matchAll(/<if cond="([^"]+)">|<\/if>/g)) {
    if (active.at(-1)) output += content.slice(at, tag.index);
    if (tag[1]) active.push(active.at(-1) && gate(tag[1], quests, seed));
    else if (active.length > 1) active.pop();
    else throw Error('多余的条件结束标签');
    at = tag.index + tag[0].length;
  }
  if (active.length !== 1) throw Error('世界书条件未闭合');
  return output + content.slice(at);
}
function eligible(seed) {
  // 旧存档的地名、制度检索词仍能命中统一后的条目。
  seed = seed.replace(/靖海军|舰队制/g,'港区制');
  const matches = (k) =>
    k.startsWith('/') && k.endsWith('/') ? new RegExp(k.slice(1, -1), 'iu').test(seed) : seed.includes(k);
  // Quest entry points still require the original scenario trigger.
  return world.lore.map(e => ({ ...e, hit: e.keys.some(matches) }))
    .filter(e => e.hit || !/^(人物任务|联动任务)｜/.test(e.comment));
}
function recall(tables, seed, ids, gateSeed = seed) {
  const entries = eligible(seed);
  const ranked = ids === undefined
    ? entries.filter(e => e.constant || e.hit).sort((a,b) => rank(b) - rank(a))
    : [...entries.filter(e => e.constant), ...ids.filter(id => !world.retiredLoreIds.includes(id)).map(id => entries.find(e => e.uid === id))];
  function rank(e) {
    return e.constant ? 3 : e.comment.includes('任务｜') ? 2 : e.comment.startsWith('人物｜') ? 1 : 0;
  }
  const selected = [];
  let remaining = 13000;
  for (const entry of ranked) {
    need(entry, '草稿选中的世界书条目已不可用');
    const condSeed = /^(人物任务|联动任务)｜/.test(entry.comment) ? gateSeed : seed;
    const body = visible(entry.content, tables.quests, condSeed)
      .replaceAll('{{user}}', () => tables.protagonist[0].姓名)
      .replaceAll('{{char}}', '叙事者')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (/<\/?if\b|<else>/.test(body)) throw Error(`世界书条件未解析：${entry.comment}`);
    if (body && body.length <= remaining) {
      selected.push({ title: entry.comment, body });
      remaining -= body.length;
    }
  }
  return selected;
}
function context(db, state, draft, selecting = false) {
  const { tables: b, siteCode } = state;
  const { 未知秘密, 已知秘密, ...hero } = b.protagonist[0];
  if (state.role === 'lord' && !state.founding) delete hero.年龄;
  // 旧档只处理系统开场整段（可附行动回执），不替换玩家文字或已写正文。
  function promptInput(value) {
    if (state.role !== 'lord' || !value.startsWith(state.opening)) return value;
    return state.opening.replace(/（女，\d+岁），舰娘 · /, '（女），舰娘 · ') + value.slice(state.opening.length);
  }
  const input = promptInput(draft.input);
  const people = b.characters
    .filter((c) => c.在场状态 === '在场')
    .map(({ 未知秘密, 已知秘密, 当下想法, 交互选项, ...c }) => {
      const ship = /【原型：wsg_/.test(c.过往经历) || /舰娘$/.test(c.角色类型) || /，召唤提督的舰娘。$/.test(c.一句话介绍);
      if (ship) delete c.年龄;
      return c;
    });
  const names = [hero.姓名, ...people.map((c) => c.姓名)],
    site = locationRow(b,siteCode);
  const scene = b.scene.find((s) => s.地点名称 === b.global[0].当前位置);
  const taskSeed = [input, site.据点名称, site.实行政体, site.直属领主, scene.地点名称, hero.姓名].join('\n');
  const seed = [taskSeed, ...people.map((c) => c.姓名)].join('\n');
  const recent = [],
    actions = [],
    memory = [];
  // Old text stays in SQLite: only the last few scenes and relevant past memories enter prompts.
  const query =
    db.prepare(`SELECT revision, json_extract(receipt,'$.type') kind, json_extract(receipt,'$.summary') brief,
    json_extract(receipt,'$.characters') names, json_extract(receipt,'$.site') site,
    CASE WHEN revision IN (SELECT revision FROM log WHERE json_extract(receipt,'$.type')='turn' ORDER BY revision DESC LIMIT 5)
      THEN receipt END AS recentText, CASE WHEN json_extract(receipt,'$.type') NOT IN ('turn','world') THEN receipt END AS actionText,
    json_extract(receipt,'$.message') message,json_extract(receipt,'$.command') command FROM log ORDER BY revision DESC`);
  for (const row of query.iterate()) {
    if (row.kind === 'turn') {
      if (row.recentText) {
        const t = JSON.parse(row.recentText);
        recent.unshift({ input: promptInput(t.input), body: t.body.slice(-2000) });
      } else if (
        memory.length < 10 &&
        (row.site === siteCode || JSON.parse(row.names).some((n) => names.includes(n)))
      )
        memory.unshift(row.brief);
    } else if (!recent.length && row.message && actions.length < 16) {
      // 长卷已将所选回执编入 input（含全不附入）；不能再从日志补回旧行动。
      // 未使用回执托盘的调用仍沿用日志，开场背景也保留一份。
      if (draft.receiptRevisions && (row.kind !== 'create' || draft.input.startsWith(state.opening))) continue;
      if (row.kind === 'create') {
        actions.unshift(promptInput(row.message));
      } else {
        const entry = row.actionText
          ? JSON.parse(row.actionText)
          : { type: row.kind, message: row.message, command: row.command };
        if (isSilentNarrativeReceipt(entry)) continue;
        const safeText = formatNarrativeReceiptText(entry);
        if (safeText) actions.unshift(safeText);
      }
    }
    if (memory.length >= 10) break;
  }
  const relevant = (r) => names.some((n) => r.关联角色?.split(/[;；、,，]\s*/).includes(n));
  const domains = b.domains.map(({建筑日税加成, 日税折算, ...rest}) => ({...rest, 建筑月税加成:建筑日税加成, 月税折算:日税折算}));
  const vassalList = (state.vassals || []).length ? vassals.buildVassalOverview(b, state, require('./commerce.cjs').network(b.strongholds)).vassals.map((v) => ({ code: v.code, name: v.name, holder: v.holder, kind: v.kind, devLabel: v.devLabel, grossTax: v.grossTax, tributeTax: v.tributeTax, levySquads: v.levySquads, levyRaised: v.levyRaised })) : undefined;
  const activeLaws = laws.summaryForContext(state).filter((x) => !x.isDefault);
  const dsInfo = deepsea.deepseaState(b, state);
  const activeSieges = dsInfo.activeSieges.length ? dsInfo.activeSieges.map((s) => ({ site: s.siteName, attacker: s.attackerName, wall: s.wallIntegrity, morale: s.garrisonMorale, supplyDays: s.supplyDays, months: s.monthsUnderSiege })) : undefined;
  const activeNpcRaids = dsInfo.npcRaids.length ? dsInfo.npcRaids.map((r) => ({ site: r.siteName, lord: r.lordName, attacker: r.attackerName, assisted: r.assisted })) : undefined;
  const activeActivity = state.activity ? { kind: state.activity.kind, title: state.activity.title || state.activity.academyName, phase: state.activity.phase, site: state.activity.hostSiteName || state.activity.siteName, focusStat: state.activity.focusStat, guests: state.activity.guests?.map((g) => ({ name: g.name, arrived: g.arrived, daysLeft: g.daysLeft })), endDate: state.activity.endDate } : undefined;
  const nfSummary = neoforce.summaryForContext(b, state);
  const bldgSummary = buildings.summaryForContext(b, state);
  const eqSummary = equipment.summaryForContext(b, state);
  const background = draft.kind === 'world';
  if (background)
    return {
      date: b.global[0].当前时间,
      sites: b.strongholds.map((s) => [s.据点编号, s.据点名称, s.直属领主, s.据点类型, s.实行政体, s.地产改建]),
      domains, ...(vassalList ? { vassals: vassalList } : {}), ...(activeLaws.length ? { laws: activeLaws } : {}), ...(activeSieges ? { defensiveSieges: activeSieges } : {}), ...(activeNpcRaids ? { deepseaWorldRaids: activeNpcRaids } : {}), ...(activeActivity ? { activity: activeActivity } : {}), ...(nfSummary ? { neoforce: nfSummary } : {}), lastSettlement: state.lastSettlement,
      campaign: state.campaign, fronts: state.wars || state.proclamation ? briefing(b,state) : undefined,
      events: db
        .prepare(
          `SELECT receipt FROM log WHERE json_array_length(receipt,'$.events')>0
      AND EXISTS(SELECT 1 FROM json_each(receipt,'$.events') WHERE json_extract(value,'$.type')='transfer')
      ORDER BY revision DESC LIMIT 6`
        )
        .all()
        .reverse()
        .flatMap(({ receipt }) => {
          const { date, events } = JSON.parse(receipt);
          return events.filter((e) => e.type === 'transfer').map((e) => ({ date, ...e }));
        }),
      input,
    };
  if (selecting) {
    const candidates = eligible(seed).filter(e => !e.constant && visible(e.content, b.quests, /^(人物任务|联动任务)｜/.test(e.comment) ? taskSeed : seed).trim())
      .map(e => ({ id: e.uid, title: e.comment, hit: e.hit, keys: e.keys.slice(0, 5) }));
    return { input, location: site.据点名称, names, tasks: b.quests.map(q => q.任务ID),
      lastScene: recent.at(-1)?.body.slice(-600), actions: actions.slice(-4), candidates };
  }
  const hasMailTable = !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='mail'").get();
  const recentMail = hasMailTable
    ? db
        .prepare('SELECT contact_name, direction, subject, body, game_date FROM mail ORDER BY created DESC, rowid DESC LIMIT 6')
        .all()
        .reverse()
        .map((m) => ({
          contact: m.contact_name,
          direction: m.direction === 'out' ? '玩家寄出' : '舰娘来信',
          date: m.game_date,
          subject: m.subject,
          excerpt: String(m.body || '').slice(0, 180),
        }))
    : [];
  return {
    time: b.global[0].当前时间,
    site,
    scene,
    hero,
    people: people.slice(0, 16),
    skills: b.skills.filter((s) => s.角色姓名 === hero.姓名),
    finance: b.stats.find((s) => s.角色姓名 === hero.姓名),
    camp: b.camp[0],
    facilities: b.facilities,
    domains, ...(vassalList ? { vassals: vassalList } : {}), lastSettlement: state.lastSettlement,
    ...(activeLaws.length ? { laws: activeLaws } : {}),
    ...(activeSieges ? { defensiveSieges: activeSieges } : {}),
    ...(activeNpcRaids ? { deepseaWorldRaids: activeNpcRaids } : {}),
    ...(activeActivity ? { activity: activeActivity } : {}),
    ...(nfSummary ? { neoforce: nfSummary } : {}),
    ...(bldgSummary ? { buildings: bldgSummary } : {}),
    ...(eqSummary ? { equipment: eqSummary } : {}),
    army: b.regiments,
    campaign: state.campaign, fronts: state.wars || state.proclamation ? briefing(b,state) : undefined,
    tasks: b.quests,
    contracts: b.contracts.filter((c) => ['进行中', '待验收', '待结算'].includes(c.进度)),
    links: b.network.filter(relevant).slice(-12),
    memos: b.memo.filter((m) => !m.关联角色 || relevant(m)).slice(-12),
    lore: recall(b, seed, draft.loreIds, taskSeed),
    memory,
    recent,
    actions,
    ...(recentMail.length ? { letters: recentMail } : {}),
    input,
  };
}
module.exports = { context, recall, visible };

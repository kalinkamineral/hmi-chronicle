'use strict';
const { Storage, transaction, current, record, persist } = require('./storage.cjs');
const { start, catalog, specs, need, text } = require('./rules.cjs');
const { founding } = require('./commerce.cjs');
const vassals = require('./vassals.cjs');
const { execute, options } = require('./actions.cjs');
const { isDeepStrictEqual } = require('node:util');
function conflict(ok, message = '存档版本已变化，请重新读取') {
  if (!ok) throw Object.assign(Error(message), { status: 409 });
}
function previous(db, request) {
  const row = db.prepare('SELECT request,receipt,revision FROM log WHERE token=?').get(request.key);
  if (!row) return null;
  conflict(isDeepStrictEqual(JSON.parse(row.request), request), '重复使用了其他行动的请求编号');
  return { revision: row.revision, result: JSON.parse(row.receipt) };
}
function updateIncome(tables, meta) {
  const { domains } = options({ tables, ...meta });
  domains.forEach((d, i) => { tables.domains[i].日税折算 = d.tax.total; tables.domains[i].建筑日税加成 = d.tax.bonus; });
}
class Game extends Storage {
  create(config) {
    const state = start(config);
    founding(state.tables);
    vassals.initVassals(state.tables, state.meta);
    updateIncome(state.tables, state.meta);
    return this.createSave(state);
  }
  history(id, after = -1, limit = 100) {
    need(Number.isInteger(after) && Number.isInteger(limit) && limit > 0 && limit <= 200, '分页无效');
    return this.withSave(id, (db) =>
      db
        .prepare('SELECT revision,receipt,created FROM log WHERE revision>? ORDER BY revision LIMIT ?')
        .all(after, limit)
        .map((row) => ({ revision: row.revision, created: row.created, ...JSON.parse(row.receipt) }))
    );
  }
  fork(id, revision, drafts = []) {
    need(Number.isInteger(revision) && revision >= 0, '请选择回退点');
    const { history, mails } = this.withSave(id, (db) => {
      const history = db.prepare('SELECT * FROM log WHERE revision<=? ORDER BY revision').all(revision);
      const hasMail = !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='mail'").get();
      const mails = hasMail
        ? db.prepare('SELECT id,contact_id,contact_name,direction,subject,body,profile_json,game_date,proactive,read,save_revision,trigger_key,created FROM mail WHERE save_revision<=? ORDER BY created, rowid').all(revision)
        : [];
      return { history, mails };
    });
    need(history.at(-1)?.revision === revision, '回退点不存在');
    const maps = Object.fromEntries(specs.map((s) => [s.key, new Map()]));
    for (const entry of history) {
      for (const [key, { deleted, rows }] of Object.entries(JSON.parse(entry.delta))) {
        for (const k of deleted) maps[key].delete(k);
        for (const row of rows) maps[key].set(row.row_id, row);
      }
    }
    const tables = Object.fromEntries(
      specs.map(({ key }) => [key, [...maps[key].values()].sort((a, b) => a.row_id - b.row_id)])
    );
    return this.createSave({ tables, meta: JSON.parse(history.at(-1).meta) }, history, drafts, mails);
  }
  async action(id, request) {
    text(request.key, '请求编号', 128);
    need(!/^(?:origin$|draft:)/.test(request.key), '请求编号为系统保留');
    need(Number.isInteger(request.base), '请提供存档版本');
    const cached = this.withSave(id, (db) => previous(db, request));
    if (cached) return cached;
    const { revision, id: saveId, tables, ...meta } = this.read(id);
    conflict(request.base === revision);
    const result = { type: request.type, ...(await execute(tables, meta, request)) };
    return this.commit(saveId, request, tables, meta, result);
  }
  commit(id, request, tables, meta, result, onCommit) {
    vassals.syncVassalsAfterEvents(tables, meta, result.events);
    const transfer = result.events?.some(e => e.type === 'transfer');
    if (transfer && meta.wars) {
      for (const e of result.events) if (e.type === 'transfer') delete meta.wars[e.code];
    }
    if (result.founded) {
      // The unlanded lifetime contains only camp facilities. Journal costs include
      // discounted upgrades and unfinished work; acceptance receipts have cost 0.
      const refund = this.withSave(id, db => db.prepare(`SELECT coalesce(sum(json_extract(receipt,'$.cost')),0) AS paid
        FROM log WHERE revision<=? AND json_extract(receipt,'$.type')='facility'`).get(request.base).paid);
      const account = tables.stats.find(r => r.角色姓名 === tables.protagonist[0].姓名);
      account.金钱 = Number(account.金钱) + refund;
      tables.camp[0].收支凭据 = `${result.date.slice(0,10)} 行营折款 +${refund} 金，设立庄园`;
      result.refund = meta.founding.refund = refund;
      result.message += `；行营折款 ${refund} 金，已设立庄园`;
    }
    if (transfer || request.type === 'relocate') {
      // 无地领主首次在驻地取得城镇时，原行营装备留档，不挤占庄园外位。
      const camp = tables.camp[0];
      if (camp.主建筑 === '大帐' && tables.domains.some(d => d.领地名 === camp.营地位置)) {
        const gear = tables.facilities.filter(f => catalog.facilities.some(def => def.camp && def.name === f.设施名));
        if (gear.length) {
          meta.stowedCamp = gear;
          tables.facilities = tables.facilities.filter(f => !gear.includes(f));
        }
      }
    }
    if (transfer || result.control?.length || result.completedProjects?.length || ['reform', 'relocate', 'grant', 'revoke', 'upgrade', 'govern', 'facility', 'court', 'decision', 'rhodes', 'law', 'story_action', 'defense', 'deepsea', 'activity', 'neoforce', 'city_building', 'equip'].includes(request.type)) updateIncome(tables, meta);
    return this.withSave(id, (db) =>
      transaction(db, () => {
        const cached = previous(db, request);
        if (cached) return cached;
        conflict(current(db).revision === request.base);
        const revision = request.base + 1;
        onCommit?.(db, revision);
        record(db, revision, request, meta, result, persist(db, tables));
        return { revision, result: JSON.parse(JSON.stringify(result)) };
      })
    );
  }
}
module.exports = { Game, catalog, conflict };

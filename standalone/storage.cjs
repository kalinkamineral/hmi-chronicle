'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { portNames } = require('./ports.cjs');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { specs, rowObject, need } = require('./rules.cjs');
const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const encode = JSON.stringify;
const MAIL_DDL = `CREATE TABLE IF NOT EXISTS mail(
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  direction TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  profile_json TEXT,
  game_date TEXT NOT NULL,
  proactive INTEGER NOT NULL DEFAULT 0,
  read INTEGER NOT NULL DEFAULT 0,
  save_revision INTEGER NOT NULL DEFAULT 0,
  trigger_key TEXT UNIQUE,
  created TEXT NOT NULL
)`;
function ensureMailTable(db) {
  db.exec(MAIL_DDL);
}
function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
function current(db) {
  return db.prepare('SELECT * FROM log ORDER BY revision DESC LIMIT 1').get();
}
function record(db, revision, request, meta, receipt, delta) {
  db.prepare('INSERT INTO log VALUES (?,?,?,?,?,?,?)').run(
    revision,
    request.key,
    encode(request),
    encode(meta),
    encode(receipt),
    encode(delta),
    new Date().toISOString()
  );
}
function readRows(db, s) {
  return db
    .prepare(`SELECT * FROM ${s.sql} ORDER BY row_id`)
    .all()
    .map((row) => rowObject(s, Object.values(row)));
}
// Store only the changed rows in the journal. Both journal and live tables commit together.
function persist(db, tables) {
  const delta = {};
  for (const s of specs) {
    const rows = tables[s.key],
      old = readRows(db, s);
    if (encode(rows) === encode(old)) continue;
    const before = new Map(old.map((r) => [r.row_id, r]));
    const remove = db.prepare(`DELETE FROM ${s.sql} WHERE row_id=?`);
    const insert = db.prepare(`INSERT INTO ${s.sql} VALUES (${s.columns.map(() => '?')})`);
    const changed = rows.filter((r) => encode(before.get(r.row_id)) !== encode(r));
    const keep = new Set(rows.map((r) => r.row_id));
    const deleted = old.filter((r) => !keep.has(r.row_id)).map((r) => r.row_id);
    for (const id of deleted) remove.run(id);
    for (const r of changed) if (before.has(r.row_id)) remove.run(r.row_id);
    for (const r of changed)
      insert.run(...s.columns.map((h) => (Number.isSafeInteger(r[h]) ? BigInt(r[h]) : r[h])));
    const ids = new Set(changed.map((r) => r.row_id));
    delta[s.key] = { deleted, rows: readRows(db, s).filter((r) => ids.has(r.row_id)) };
  }
  return delta;
}
function snapshot(db, id) {
  const last = current(db);
  const tables = Object.fromEntries(specs.map(s => [s.key, readRows(db, s)]));
  // persist 仍以库内原行为基准，正常提交时才保存旧档的称呼变更。
  for (const s of tables.strongholds) s.实行政体 = portNames(s.实行政体);
  for (const s of tables.scene) if (s.场景描述) s.场景描述 = s.场景描述.replace('张长春以靖海军制镇守','张长春以港区制镇守');
  return {
    id,
    revision: last.revision,
    ...JSON.parse(last.meta),
    tables,
  };
}
class Storage {
  constructor(dir) {
    this.dir = path.resolve(dir);
    fs.mkdirSync(this.dir, { recursive: true });
  }
  withSave(id, fn) {
    need(typeof id === 'string' && idPattern.test(id), '存档编号无效');
    const file = path.join(this.dir, id + '.sqlite');
    if (!fs.existsSync(file)) throw Object.assign(Error('存档不存在'), { status: 404 });
    const db = new DatabaseSync(file, { timeout: 3000 });
    try {
      return fn(db);
    } finally {
      db.close();
    }
  }
  // Only for trusted local .hmi backups. There is deliberately no upload endpoint.
  backup(id, target) {
    const file = path.resolve(target);
    need(!fs.existsSync(file), '备份已存在，请改用新文件名');
    this.withSave(id, (db) => db.prepare('VACUUM INTO ?').run(file));
    return file;
  }
  restore(source) {
    const db = new DatabaseSync(path.resolve(source), { readOnly: true });
    try {
      db.exec('PRAGMA trusted_schema=OFF');
      need(db.prepare('PRAGMA quick_check').get().quick_check === 'ok', '备份完整性检查失败');
      const schema = db
        .prepare(`SELECT name FROM sqlite_schema WHERE type='table'`)
        .all()
        .map((row) => row.name);
      need(
        ['log', 'drafts', ...specs.map((s) => s.sql)].every((name) => schema.includes(name)),
        '备份不是本项目的独立存档'
      );
      const history = db.prepare('SELECT * FROM log ORDER BY revision').all();
      need(history.length && history.every((row, i) => row.revision === i), '备份缺少连续的版本记录');
      const drafts = db.prepare('SELECT id,base,version,data,committed FROM drafts').all();
      const mails = schema.includes('mail')
        ? db.prepare('SELECT id,contact_id,contact_name,direction,subject,body,profile_json,game_date,proactive,read,save_revision,trigger_key,created FROM mail ORDER BY created, rowid').all()
        : [];
      const tables = Object.fromEntries(specs.map((s) => [s.key, readRows(db, s)]));
      return this.createSave({ tables, meta: JSON.parse(history.at(-1).meta) }, history, drafts, mails);
    } finally {
      db.close();
    }
  }
  createSave({ tables, meta }, history = [], drafts = [], mails = []) {
    const id = randomUUID(),
      file = path.join(this.dir, id + '.sqlite'),
      temp = file + '.tmp';
    const db = new DatabaseSync(temp);
    try {
      transaction(db, () => {
        db.exec(`CREATE TABLE log(revision INTEGER PRIMARY KEY, token TEXT UNIQUE, request TEXT, meta TEXT, receipt TEXT, delta TEXT, created TEXT);
          CREATE TABLE drafts(id TEXT PRIMARY KEY, base INTEGER, version INTEGER, data TEXT, committed INTEGER);`);
        ensureMailTable(db);
        for (const s of specs) db.exec(s.ddl);
        const delta = persist(db, tables);
        if (history.length) {
          for (const row of history)
            db.prepare('INSERT INTO log VALUES(?,?,?,?,?,?,?)').run(
              row.revision,
              row.token,
              row.request,
              row.meta,
              row.receipt,
              row.delta,
              row.created
            );
          const add = db.prepare('INSERT INTO drafts VALUES (?,?,?,?,?)');
          for (const d of drafts) add.run(d.id, d.base, d.version, d.data, d.committed);
          if (mails.length) {
            const addMail = db.prepare(
              'INSERT INTO mail(id,contact_id,contact_name,direction,subject,body,profile_json,game_date,proactive,read,save_revision,trigger_key,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
            );
            for (const m of mails)
              addMail.run(
                m.id, m.contact_id, m.contact_name, m.direction, m.subject, m.body,
                m.profile_json ?? null, m.game_date, m.proactive ? 1 : 0, m.read ? 1 : 0,
                Number(m.save_revision || 0), m.trigger_key ?? null, m.created
              );
          }
        } else
          record(
            db,
            0,
            { key: 'origin', type: 'create' },
            meta,
            { type: 'create', message: meta.opening },
            delta
          );
      });
    } catch (e) {
      db.close();
      fs.unlinkSync(temp);
      throw e;
    }
    db.close();
    try {
      fs.renameSync(temp, file);
    } catch (e) {
      fs.unlinkSync(temp);
      throw e;
    }
    return this.read(id);
  }
  read(id) {
    return this.withSave(id, (db) => snapshot(db, id));
  }
  list() {
    return fs
      .readdirSync(this.dir)
      .filter((f) => f.endsWith('.sqlite') && idPattern.test(f.slice(0, -7)))
      .map((f) => {
        const id = f.slice(0, -7);
        return this.withSave(id, (db) => {
          const last = current(db);
          return {
            id,
            revision: last.revision,
            updated: last.created,
            hero: readRows(
              db,
              specs.find((s) => s.key === 'protagonist')
            )[0].姓名,
            date: readRows(
              db,
              specs.find((s) => s.key === 'global')
            )[0].当前时间,
          };
        });
      })
      .sort((a, b) => b.updated.localeCompare(a.updated));
  }
}
module.exports = { Storage, transaction, current, record, persist, snapshot, ensureMailTable };

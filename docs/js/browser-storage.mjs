// 浏览器端完整存档存储层：替代 standalone/storage.cjs（零 SQLite 依赖）
// 内存虚拟数据库严格实现后端全部 28 处查询语义，并通过 IndexedDB 持久化与 JSON 导入导出。

export function createBrowserStorageModule({ specs, need, portNames, randomUUID }) {
  const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  const encode = JSON.stringify;
  const DB_NAME = 'hmi_chronicle_saves_v1';
  const STORE_NAME = 'saves';

  function normalizeSql(sql) {
    return String(sql).replace(/\s+/g, ' ').trim();
  }

  function parseJsonSafe(raw) {
    try { return JSON.parse(raw); } catch { return null; }
  }

  function jsonExtractSql(raw, key) {
    const obj = parseJsonSafe(raw);
    if (!obj || typeof obj !== 'object') return null;
    const val = obj[key];
    if (val === undefined || val === null) return null;
    if (typeof val === 'object') return JSON.stringify(val);
    return val;
  }

  function cloneSaveData(data) {
    return structuredClone(data);
  }

  function ensureMailTable() {
    // 虚拟库默认始终包含 mail 表
  }

  function current(db) {
    const log = db._data.log;
    if (!log.length) return undefined;
    let best = log[0];
    for (let i = 1; i < log.length; i++) {
      if (log[i].revision > best.revision) best = log[i];
    }
    return { ...best };
  }

  function record(db, revision, request, meta, receipt, delta) {
    if (db._data.log.some((r) => r.revision === revision || r.token === request.key)) {
      throw Object.assign(Error('日志版本或请求编号冲突'), { status: 409 });
    }
    db._data.log.push({
      revision,
      token: request.key,
      request: encode(request),
      meta: encode(meta),
      receipt: encode(receipt),
      delta: encode(delta),
      created: new Date().toISOString(),
    });
    db._dirty = true;
  }

  function readRows(db, s) {
    const rows = db._data.tables[s.key] || [];
    return rows
      .slice()
      .sort((a, b) => Number(a.row_id) - Number(b.row_id))
      .map((r) => ({ ...r }));
  }

  function persist(db, tables) {
    const delta = {};
    for (const s of specs) {
      const rows = (tables[s.key] || []).map((r) => ({ ...r }));
      const old = readRows(db, s);
      if (encode(rows) === encode(old)) continue;
      const before = new Map(old.map((r) => [r.row_id, r]));
      const changed = rows.filter((r) => encode(before.get(r.row_id)) !== encode(r));
      const keep = new Set(rows.map((r) => r.row_id));
      const deleted = old.filter((r) => !keep.has(r.row_id)).map((r) => r.row_id);
      db._data.tables[s.key] = rows.slice().sort((a, b) => Number(a.row_id) - Number(b.row_id));
      const ids = new Set(changed.map((r) => r.row_id));
      delta[s.key] = { deleted, rows: readRows(db, s).filter((r) => ids.has(r.row_id)) };
      db._dirty = true;
    }
    return delta;
  }

  function snapshot(db, id) {
    const last = current(db);
    const tables = Object.fromEntries(specs.map((s) => [s.key, readRows(db, s)]));
    for (const s of tables.strongholds) s.实行政体 = portNames(s.实行政体);
    for (const s of tables.scene) {
      if (s.场景描述) s.场景描述 = s.场景描述.replace('张长春以靖海军制镇守', '张长春以港区制镇守');
    }
    return {
      id,
      revision: last.revision,
      ...JSON.parse(last.meta),
      tables,
    };
  }

  function transaction(db, fn) {
    const backup = cloneSaveData(db._data);
    const prevDirty = db._dirty;
    try {
      const result = fn();
      return result;
    } catch (err) {
      db._data = backup;
      db._dirty = prevDirty;
      throw err;
    }
  }

  function cmpMailAsc(a, b) {
    if (a.created !== b.created) return a.created < b.created ? -1 : 1;
    return a._rowid - b._rowid;
  }

  function cmpMailDesc(a, b) {
    return cmpMailAsc(b, a);
  }

  function stripRowId(row) {
    const { _rowid, ...rest } = row;
    return rest;
  }

  function createVirtualDb(data) {
    const db = {
      _data: data,
      _dirty: false,
      exec() {},
      close() {},
      prepare(rawSql) {
        const sql = normalizeSql(rawSql);

        // sqlite_schema table check
        if (sql === "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='mail'") {
          return { get: () => ({ 1: 1 }) };
        }

        // game.cjs queries
        if (sql === 'SELECT request,receipt,revision FROM log WHERE token=?') {
          return {
            get(token) {
              const row = db._data.log.find((r) => r.token === token);
              return row ? { request: row.request, receipt: row.receipt, revision: row.revision } : undefined;
            },
          };
        }
        if (sql === 'SELECT revision,receipt,created FROM log WHERE revision>? ORDER BY revision LIMIT ?') {
          return {
            all(after, limit) {
              return db._data.log
                .filter((r) => r.revision > after)
                .sort((a, b) => a.revision - b.revision)
                .slice(0, limit)
                .map((r) => ({ revision: r.revision, receipt: r.receipt, created: r.created }));
            },
          };
        }
        if (sql === 'SELECT * FROM log WHERE revision<=? ORDER BY revision') {
          return {
            all(rev) {
              return db._data.log
                .filter((r) => r.revision <= rev)
                .sort((a, b) => a.revision - b.revision)
                .map((r) => ({ ...r }));
            },
          };
        }
        if (sql === "SELECT coalesce(sum(json_extract(receipt,'$.cost')),0) AS paid FROM log WHERE revision<=? AND json_extract(receipt,'$.type')='facility'") {
          return {
            get(base) {
              let paid = 0;
              for (const r of db._data.log) {
                if (r.revision > base) continue;
                const rec = parseJsonSafe(r.receipt);
                if (rec && rec.type === 'facility' && Number.isFinite(Number(rec.cost))) {
                  paid += Number(rec.cost);
                }
              }
              return { paid };
            },
          };
        }
        if (sql === 'SELECT * FROM log WHERE revision=?') {
          return {
            get(rev) {
              const row = db._data.log.find((r) => r.revision === rev);
              return row ? { ...row } : undefined;
            },
          };
        }

        // narrative.cjs queries
        if (sql === 'INSERT INTO drafts VALUES (?,?,0,?,NULL)') {
          return {
            run(id, base, dataJson) {
              if (db._data.drafts.some((d) => d.id === id)) {
                throw Object.assign(Error('草稿编号重复'), { status: 409 });
              }
              const rowid = ++db._data.draftSeq;
              db._data.drafts.push({ _rowid: rowid, id, base, version: 0, data: dataJson, committed: null });
              db._dirty = true;
              return { changes: 1 };
            },
          };
        }
        if (sql.startsWith("SELECT id,base,version,committed,json_extract(data,'$.input') input,")) {
          return {
            all() {
              return db._data.drafts
                .slice()
                .sort((a, b) => b._rowid - a._rowid)
                .map((d) => {
                  const body = jsonExtractSql(d.data, 'body');
                  const hasBody = typeof body === 'string' && body.trim().length > 0 ? 1 : 0;
                  return {
                    id: d.id,
                    base: d.base,
                    version: d.version,
                    committed: d.committed,
                    input: jsonExtractSql(d.data, 'input'),
                    kind: jsonExtractSql(d.data, 'kind'),
                    hasBody,
                    receiptRevisions: jsonExtractSql(d.data, 'receiptRevisions'),
                  };
                });
            },
          };
        }
        if (sql === 'SELECT * FROM drafts WHERE id=?') {
          return {
            get(id) {
              const d = db._data.drafts.find((x) => x.id === id);
              return d ? stripRowId({ ...d }) : undefined;
            },
          };
        }
        if (sql === 'UPDATE drafts SET version=version+1,data=? WHERE id=? AND version=? AND committed IS NULL') {
          return {
            run(dataJson, id, version) {
              const d = db._data.drafts.find((x) => x.id === id && x.version === version && x.committed === null);
              if (!d) return { changes: 0 };
              d.version += 1;
              d.data = dataJson;
              db._dirty = true;
              return { changes: 1 };
            },
          };
        }
        if (sql === 'UPDATE drafts SET committed=? WHERE id=? AND version=? AND committed IS NULL') {
          return {
            run(rev, id, version) {
              const d = db._data.drafts.find((x) => x.id === id && x.version === version && x.committed === null);
              if (!d) return { changes: 0 };
              d.committed = rev;
              db._dirty = true;
              return { changes: 1 };
            },
          };
        }

        // presets.cjs query
        if (sql === "SELECT data FROM drafts WHERE committed IS NOT NULL AND json_extract(data,'$.kind')='turn' ORDER BY committed DESC LIMIT 1") {
          return {
            get() {
              const found = db._data.drafts
                .filter((d) => d.committed !== null && jsonExtractSql(d.data, 'kind') === 'turn')
                .sort((a, b) => b.committed - a.committed)[0];
              return found ? { data: found.data } : undefined;
            },
          };
        }

        // mail.cjs queries
        if (sql === 'SELECT COUNT(*) AS n FROM mail') {
          return { get: () => ({ n: db._data.mail.length }) };
        }
        if (sql === "SELECT COUNT(*) AS n FROM mail WHERE direction='in' AND read=0") {
          return {
            get: () => ({ n: db._data.mail.filter((m) => m.direction === 'in' && Number(m.read) === 0).length }),
          };
        }
        if (sql.startsWith('INSERT OR IGNORE INTO mail(') || sql.startsWith('INSERT INTO mail(')) {
          const ignore = sql.startsWith('INSERT OR IGNORE');
          return {
            run(id, contact_id, contact_name, direction, subject, body, profile_json, game_date, proactive, read, save_revision, trigger_key, created) {
              const dup = db._data.mail.some(
                (m) => m.id === id || (trigger_key !== null && trigger_key !== undefined && m.trigger_key === trigger_key)
              );
              if (dup) {
                if (ignore) return { changes: 0 };
                throw Object.assign(Error('书信编号或触发键冲突'), { status: 409 });
              }
              const rowid = ++db._data.mailSeq;
              db._data.mail.push({
                _rowid: rowid,
                id,
                contact_id,
                contact_name,
                direction,
                subject,
                body,
                profile_json: profile_json ?? null,
                game_date,
                proactive: proactive ? 1 : 0,
                read: read ? 1 : 0,
                save_revision: Number(save_revision || 0),
                trigger_key: trigger_key ?? null,
                created,
              });
              db._dirty = true;
              return { changes: 1 };
            },
          };
        }
        if (sql === 'SELECT * FROM mail ORDER BY created ASC, rowid ASC') {
          return {
            all: () => db._data.mail.slice().sort(cmpMailAsc).map((m) => stripRowId({ ...m })),
          };
        }
        if (sql === 'SELECT * FROM mail WHERE contact_id=? ORDER BY created ASC, rowid ASC') {
          return {
            all: (cid) => db._data.mail.filter((m) => m.contact_id === cid).sort(cmpMailAsc).map((m) => stripRowId({ ...m })),
          };
        }
        if (sql === 'SELECT id,contact_id,contact_name,direction,subject,body,profile_json,game_date,proactive,read,save_revision,trigger_key,created FROM mail WHERE save_revision<=? ORDER BY created, rowid') {
          return {
            all: (rev) => db._data.mail.filter((m) => Number(m.save_revision) <= rev).sort(cmpMailAsc).map((m) => stripRowId({ ...m })),
          };
        }
        if (sql === 'SELECT contact_id, proactive, game_date, save_revision, trigger_key FROM mail ORDER BY created DESC, rowid DESC') {
          return {
            all: () =>
              db._data.mail
                .slice()
                .sort(cmpMailDesc)
                .map((m) => ({
                  contact_id: m.contact_id,
                  proactive: m.proactive,
                  game_date: m.game_date,
                  save_revision: m.save_revision,
                  trigger_key: m.trigger_key,
                })),
          };
        }
        if (sql === 'SELECT contact_name, direction, subject, body, game_date FROM mail ORDER BY created DESC, rowid DESC LIMIT 6') {
          return {
            all: () =>
              db._data.mail
                .slice()
                .sort(cmpMailDesc)
                .slice(0, 6)
                .map((m) => ({
                  contact_name: m.contact_name,
                  direction: m.direction,
                  subject: m.subject,
                  body: m.body,
                  game_date: m.game_date,
                })),
          };
        }
        if (sql === "UPDATE mail SET read=1 WHERE id=? AND direction='in'") {
          return {
            run(mid) {
              let changes = 0;
              for (const m of db._data.mail) {
                if (m.id === mid && m.direction === 'in') {
                  if (m.read !== 1) db._dirty = true;
                  m.read = 1;
                  changes += 1;
                }
              }
              return { changes };
            },
          };
        }
        if (sql === "UPDATE mail SET read=1 WHERE contact_id=? AND direction='in'") {
          return {
            run(cid) {
              let changes = 0;
              for (const m of db._data.mail) {
                if (m.contact_id === cid && m.direction === 'in') {
                  if (m.read !== 1) db._dirty = true;
                  m.read = 1;
                  changes += 1;
                }
              }
              return { changes };
            },
          };
        }
        if (sql === "UPDATE mail SET read=1 WHERE direction='in'") {
          return {
            run() {
              let changes = 0;
              for (const m of db._data.mail) {
                if (m.direction === 'in') {
                  if (m.read !== 1) db._dirty = true;
                  m.read = 1;
                  changes += 1;
                }
              }
              return { changes };
            },
          };
        }
        if (sql === "SELECT receipt FROM log WHERE json_extract(receipt,'$.type') IN ('turn','world','draw','reform','travel','strategy') ORDER BY revision DESC LIMIT 5") {
          const kinds = new Set(['turn', 'world', 'draw', 'reform', 'travel', 'strategy']);
          return {
            all: () =>
              db._data.log
                .slice()
                .sort((a, b) => b.revision - a.revision)
                .filter((r) => kinds.has(parseJsonSafe(r.receipt)?.type))
                .slice(0, 5)
                .map((r) => ({ receipt: r.receipt })),
          };
        }

        // context.cjs queries
        if (sql.startsWith("SELECT revision, json_extract(receipt,'$.type') kind,")) {
          return {
            *iterate() {
              const sorted = db._data.log.slice().sort((a, b) => b.revision - a.revision);
              const recentTurnRevs = new Set(
                sorted
                  .filter((r) => parseJsonSafe(r.receipt)?.type === 'turn')
                  .slice(0, 5)
                  .map((r) => r.revision)
              );
              for (const r of sorted) {
                const rec = parseJsonSafe(r.receipt) || {};
                yield {
                  revision: r.revision,
                  kind: rec.type ?? null,
                  brief: rec.summary ?? null,
                  names: Array.isArray(rec.characters) ? JSON.stringify(rec.characters) : '[]',
                  site: rec.site ?? null,
                  recentText: recentTurnRevs.has(r.revision) ? r.receipt : null,
                  message: rec.message ?? null,
                  command: rec.command ?? null,
                };
              }
            },
          };
        }
        if (sql.startsWith("SELECT receipt FROM log WHERE json_array_length(receipt,'$.events')>0")) {
          return {
            all: () =>
              db._data.log
                .slice()
                .sort((a, b) => b.revision - a.revision)
                .filter((r) => {
                  const evs = parseJsonSafe(r.receipt)?.events;
                  return Array.isArray(evs) && evs.some((e) => e && e.type === 'transfer');
                })
                .slice(0, 6)
                .map((r) => ({ receipt: r.receipt })),
          };
        }

        throw Error(`浏览器虚拟库不支持该 SQL 查询：${sql}`);
      },
    };
    return db;
  }

  function openIndexedDb() {
    if (typeof indexedDB === 'undefined') throw Error('当前浏览器不支持 IndexedDB，请允许站点存储后重试');
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || Error('无法打开浏览器 IndexedDB 存储'));
    });
  }

  class Storage {
    constructor(options = {}) {
      this._saves = new Map();
      this._idb = null;
      this._pending = Promise.resolve();
      this._useIdb = options !== 'memory';
      this._versions = new Map();
      this._ready = this._init();
    }

    async _init() {
      if (!this._useIdb) return;
      this._idb = await openIndexedDb();
      const rows = await new Promise((resolve, reject) => {
        const tx = this._idb.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      for (const { id, data, version } of rows) {
        if (!idPattern.test(id) || !Array.isArray(data.log)) throw Error('浏览器存档记录损坏：' + id);
        this._saves.set(id, data);
        this._versions.set(id, version);
      }
    }

    async ready() { await this._ready; }
    async flush() { await this._pending; }

    // 同一个读写事务内检查写入序号，防止别的标签页覆盖进度或复活已删存档。
    _queueWrite(id, data) {
      if (!this._idb) return;
      const snapshot = data && cloneSaveData(data);
      this._pending = this._pending.then(() => new Promise((resolve, reject) => {
        const version = this._versions.get(id);
        const next = (version ?? 0) + 1;
        const tx = this._idb.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const read = store.get(id);
        let conflict = false;
        read.onsuccess = () => {
          if (read.result?.version !== version) {
            conflict = true;
            tx.abort();
          } else if (snapshot) store.put({ id, data: snapshot, version: next });
          else store.delete(id);
        };
        tx.oncomplete = () => {
          if (snapshot) this._versions.set(id, next);
          else this._versions.delete(id);
          resolve();
        };
        tx.onabort = () => reject(Error(conflict ? '存档已在其他标签页更改，请刷新页面。' :
          '浏览器写入失败，进度未保存，请检查站点空间并刷新页面：' + tx.error?.message));
      }));
    }

    withSave(id, fn) {
      need(typeof id === 'string' && idPattern.test(id), '存档编号无效');
      const data = this._saves.get(id);
      if (!data) throw Object.assign(Error('存档不存在'), { status: 404 });
      const db = createVirtualDb(data);
      try {
        const out = fn(db);
        this._saves.set(id, db._data);
        if (db._dirty) this._queueWrite(id, db._data);
        return out;
      } catch (err) {
        this._saves.set(id, db._data);
        throw err;
      }
    }

    createSave({ tables, meta }, history = [], drafts = [], mails = []) {
      const id = randomUUID();
      const data = {
        log: [],
        drafts: [],
        draftSeq: 0,
        mail: [],
        mailSeq: 0,
        tables: Object.fromEntries(specs.map((s) => [s.key, []])),
      };
      const db = createVirtualDb(data);
      transaction(db, () => {
        const delta = persist(db, tables);
        if (history.length) {
          for (const row of history) {
            db._data.log.push({ ...row });
          }
          for (const d of drafts) {
            db._data.drafts.push({ _rowid: ++db._data.draftSeq, id: d.id, base: d.base, version: d.version, data: d.data, committed: d.committed ?? null });
          }
          for (const m of mails) {
            db._data.mail.push({
              _rowid: ++db._data.mailSeq,
              id: m.id,
              contact_id: m.contact_id,
              contact_name: m.contact_name,
              direction: m.direction,
              subject: m.subject,
              body: m.body,
              profile_json: m.profile_json ?? null,
              game_date: m.game_date,
              proactive: m.proactive ? 1 : 0,
              read: m.read ? 1 : 0,
              save_revision: Number(m.save_revision || 0),
              trigger_key: m.trigger_key ?? null,
              created: m.created,
            });
          }
        } else {
          record(
            db,
            0,
            { key: 'origin', type: 'create' },
            meta,
            { type: 'create', message: meta.opening },
            delta
          );
        }
      });
      const state = snapshot(db, id);
      this._saves.set(id, db._data);
      this._queueWrite(id, db._data);
      return state;
    }

    read(id) {
      return this.withSave(id, (db) => snapshot(db, id));
    }

    deleteSave(id) {
      need(typeof id === 'string' && idPattern.test(id), '存档编号无效');
      if (!this._saves.has(id)) throw Object.assign(Error('存档不存在'), { status: 404 });
      this._saves.delete(id);
      this._queueWrite(id, null);
      return { ok: true, id };
    }

    exportSave(id) {
      need(typeof id === 'string' && idPattern.test(id), '存档编号无效');
      const data = this._saves.get(id);
      if (!data) throw Object.assign(Error('存档不存在'), { status: 404 });
      return {
        format: 'hmi-chronicle-web-save',
        version: 1,
        exportedAt: new Date().toISOString(),
        sourceId: id,
        history: data.log.slice().sort((a, b) => a.revision - b.revision).map((r) => ({ ...r })),
        drafts: data.drafts.slice().sort((a, b) => a._rowid - b._rowid).map((d) => stripRowId({ ...d })),
        mails: data.mail.slice().sort(cmpMailAsc).map((m) => stripRowId({ ...m })),
        tables: Object.fromEntries(specs.map((s) => [s.key, (data.tables[s.key] || []).map((r) => ({ ...r }))])),
      };
    }

    importSave(payload, validate) {
      need(payload && typeof payload === 'object' && payload.format === 'hmi-chronicle-web-save', '不是有效的网页版存档文件');
      need(payload.version === 1, '无法读取此备份版本');
      const history = payload.history;
      need(Array.isArray(history) && history.length > 0 && history.every((r, i) => r && r.revision === i), '存档缺少连续的版本记录');
      need(payload.tables && typeof payload.tables === 'object', '存档缺少状态表数据');
      const validRows = rows => Array.isArray(rows) && rows.every(r => Number.isSafeInteger(r?.row_id)) &&
        new Set(rows.map(r => r.row_id)).size === rows.length;
      const validTime = time => typeof time === 'string' && Number.isFinite(Date.parse(time));
      for (const s of specs) {
        need(Array.isArray(payload.tables[s.key]), `存档缺少表：${s.name}`);
        need(validRows(payload.tables[s.key]), `存档行编号损坏或重复：${s.name}`);
      }
      const tokens = new Set();
      const tableKeys = new Set(specs.map(s => s.key));
      for (const row of history) {
        need(validTime(row.created), '存档日志时间损坏：r' + row.revision);
        need(typeof row.token === 'string' && row.token && !tokens.has(row.token), '存档请求编号损坏或重复：r' + row.revision);
        tokens.add(row.token);
        for (const key of ['meta','request','receipt','delta']) {
          const parsed = parseJsonSafe(row[key]);
          need(parsed && typeof parsed === 'object' && !Array.isArray(parsed), '存档日志损坏：r' + row.revision + ' ' + key);
          if (key === 'meta') need(!('id' in parsed || 'revision' in parsed || 'tables' in parsed), '存档元数据字段不合法');
          if (key === 'request') need(parsed.key === row.token, '存档请求编号不一致：r' + row.revision);
          if (key === 'delta') for (const [table, change] of Object.entries(parsed)) {
            need(tableKeys.has(table) && validRows(change?.rows) && Array.isArray(change.deleted) &&
              change.deleted.every(Number.isSafeInteger), '分支记录损坏：r' + row.revision + ' ' + table);
          }
        }
      }
      const revision = n => Number.isInteger(n) && n >= 0 && n < history.length;
      const validIds = rows => Array.isArray(rows) && rows.every(r => typeof r?.id === 'string' && idPattern.test(r.id)) &&
        new Set(rows.map(r => r.id)).size === rows.length;
      need(validIds(payload.drafts) && payload.drafts.every(d => {
        const data = parseJsonSafe(d.data);
        return revision(d.base) && Number.isInteger(d.version) && d.version >= 0 &&
          (d.committed === null || (revision(d.committed) && history[d.committed].token === `draft:${d.id}`)) &&
          ['turn','world'].includes(data?.kind) && typeof data.input === 'string' &&
          !['id','base','version','committed'].some(key => key in data);
      }), '草稿记录损坏');
      need(validIds(payload.mails) && payload.mails.every(m => revision(m.save_revision) && validTime(m.created) &&
        ['in','out'].includes(m.direction) && ['contact_id','contact_name','subject','body','game_date'].every(k => typeof m[k] === 'string')), '书信记录损坏');
      const lastMeta = parseJsonSafe(history.at(-1).meta);
      need(lastMeta && typeof lastMeta === 'object', '存档元数据损坏');
      const candidate = { ...lastMeta, tables: payload.tables };
      need(candidate.tables.global.length === 1 && candidate.tables.protagonist.length === 1, '缺少全局或主角信息');
      validate(candidate);
      return this.createSave({ tables: payload.tables, meta: lastMeta }, history, payload.drafts, payload.mails);
    }

    list() {
      const items = [];
      for (const id of this._saves.keys()) {
        items.push(
          this.withSave(id, (db) => {
            const last = current(db);
            return {
              id,
              revision: last.revision,
              updated: last.created,
              hero: readRows(db, specs.find((s) => s.key === 'protagonist'))[0]?.姓名 || '未命名',
              date: readRows(db, specs.find((s) => s.key === 'global'))[0]?.当前时间 || '',
            };
          })
        );
      }
      return items.sort((a, b) => b.updated.localeCompare(a.updated));
    }
  }

  return { Storage, transaction, current, record, persist, snapshot, ensureMailTable };
}

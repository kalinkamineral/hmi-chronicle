// 菜单和引擎共用同一个 IndexedDB 连接、快照和版本号。
export const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const DB_NAME = 'hmi_chronicle_saves_v1';
export const STORE_NAME = 'saves';

export function current(db) {
  const log = db._data.log;
  if (!log.length) return undefined;
  let best = log[0];
  for (let i = 1; i < log.length; i++) {
    if (log[i].revision > best.revision) best = log[i];
  }
  return { ...best };
}

export function readRows(db, s) {
  const rows = db._data.tables[s.key] || [];
  return rows
    .slice()
    .sort((a, b) => Number(a.row_id) - Number(b.row_id))
    .map((r) => ({ ...r }));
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

export async function openBrowserSaves() {
  const idb = await openIndexedDb();
  const rows = await new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const saves = new Map(), versions = new Map();
  for (const { id, data, version } of rows) {
    if (!idPattern.test(id) || !Array.isArray(data?.log) || !data.log.length) throw Error('浏览器存档记录损坏：' + id);
    saves.set(id, data);
    versions.set(id, version);
  }
  return { idb, saves, versions };
}

export function listBrowserSaves(saves) {
  const items = [];
  for (const [id, data] of saves) {
    const db = { _data: data };
    const last = current(db);
    items.push({
      id,
      revision: last.revision,
      updated: last.created,
      hero: readRows(db, { key: 'protagonist' })[0]?.姓名 || '未命名',
      date: readRows(db, { key: 'global' })[0]?.当前时间 || '',
    });
  }
  return items.sort((a, b) => b.updated.localeCompare(a.updated));
}

// 独立 IndexedDB 存储（hmi_chronicle_cg_v1）：三层分离（元数据 / 320px 缩略图 / 原图），绝不写入存档 JSON
import { bytesToDataUrl } from './nai-client.mjs?v=bf7a177f';

export const CG_DB_NAME = 'hmi_chronicle_cg_v1';
export const CG_DB_VERSION = 1;

let dbPromise = null;

function openCgDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('当前浏览器环境不支持 IndexedDB'));
    }
    const req = indexedDB.open(CG_DB_NAME, CG_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) {
        const meta = db.createObjectStore('meta', { keyPath: 'id' });
        meta.createIndex('bySave', 'saveId', { unique: false });
        meta.createIndex('bySaveRev', ['saveId', 'revision'], { unique: false });
      }
      if (!db.objectStoreNames.contains('thumbs')) {
        db.createObjectStore('thumbs', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('images')) {
        db.createObjectStore('images', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('打开生图 CG 数据库失败'));
  });
  return dbPromise;
}

function idbReq(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 操作失败'));
  });
}

export async function createThumbnailDataUrl(bytes, mime = 'image/png', maxWidth = 320) {
  const fallbackUrl = bytesToDataUrl(bytes, mime);
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof Image === 'undefined') {
    return fallbackUrl;
  }
  let objUrl = '';
  try {
    const blob = new Blob([bytes], { type: mime });
    objUrl = URL.createObjectURL(blob);
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('缩略图解码失败'));
      el.src = objUrl;
    });
    const scale = Math.min(1, maxWidth / Math.max(1, img.naturalWidth || maxWidth));
    const w = Math.max(1, Math.round((img.naturalWidth || maxWidth) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || maxWidth) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallbackUrl;
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return fallbackUrl;
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}

export function createMemoryCgStore() {
  const meta = new Map();
  const thumbs = new Map();
  const images = new Map();
  return {
    async save(record, bytes, mime = 'image/png') {
      const id = record.id || crypto.randomUUID();
      const now = new Date().toISOString();
      const item = { ...record, id, mime, createdAt: record.createdAt || now, updatedAt: now };
      const thumbUrl = await createThumbnailDataUrl(bytes, mime);
      meta.set(id, item);
      thumbs.set(id, { id, dataUrl: thumbUrl });
      images.set(id, { id, mime, dataUrl: bytesToDataUrl(bytes, mime) });
      return { meta: item, thumbUrl };
    },
    async listBySave(saveId) {
      return [...meta.values()].filter((m) => m.saveId === saveId).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    },
    async listAll() {
      return [...meta.values()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    },
    async getThumb(id) {
      return thumbs.get(id)?.dataUrl || '';
    },
    async getFullUrl(id) {
      return images.get(id)?.dataUrl || thumbs.get(id)?.dataUrl || '';
    },
    async remove(id) {
      meta.delete(id);
      thumbs.delete(id);
      images.delete(id);
    },
    async purgeBySave(saveId) {
      let removed = 0;
      for (const [id, m] of [...meta.entries()]) {
        if (m.saveId === saveId) {
          meta.delete(id);
          thumbs.delete(id);
          images.delete(id);
          removed += 1;
        }
      }
      return removed;
    },
  };
}

export const browserCgStore = {
  async save(record, bytes, mime = 'image/png') {
    const id = record.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const item = { ...record, id, mime, createdAt: record.createdAt || now, updatedAt: now };
    const thumbUrl = await createThumbnailDataUrl(bytes, mime);
    const fullDataUrl = bytesToDataUrl(bytes, mime);
    const db = await openCgDb();
    const tx = db.transaction(['meta', 'thumbs', 'images'], 'readwrite');
    tx.objectStore('meta').put(item);
    tx.objectStore('thumbs').put({ id, dataUrl: thumbUrl });
    tx.objectStore('images').put({ id, mime, dataUrl: fullDataUrl });
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('写入生图 CG 失败'));
      tx.onabort = () => reject(tx.error || new Error('写入生图 CG 被中止'));
    });
    return { meta: item, thumbUrl, fullUrl: fullDataUrl };
  },

  async listBySave(saveId) {
    const db = await openCgDb();
    const tx = db.transaction('meta', 'readonly');
    const idx = tx.objectStore('meta').index('bySave');
    const rows = await idbReq(idx.getAll(String(saveId || '')));
    return (rows || []).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  },

  async listAll() {
    const db = await openCgDb();
    const tx = db.transaction('meta', 'readonly');
    const rows = await idbReq(tx.objectStore('meta').getAll());
    return (rows || []).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  },

  async getThumb(id) {
    const db = await openCgDb();
    const tx = db.transaction('thumbs', 'readonly');
    const row = await idbReq(tx.objectStore('thumbs').get(id));
    return row?.dataUrl || '';
  },

  async getFullUrl(id) {
    const db = await openCgDb();
    const tx = db.transaction('images', 'readonly');
    const row = await idbReq(tx.objectStore('images').get(id));
    if (row?.dataUrl) return row.dataUrl;
    if (row?.blob && typeof URL !== 'undefined') return URL.createObjectURL(row.blob);
    return '';
  },

  async remove(id) {
    const db = await openCgDb();
    const tx = db.transaction(['meta', 'thumbs', 'images'], 'readwrite');
    tx.objectStore('meta').delete(id);
    tx.objectStore('thumbs').delete(id);
    tx.objectStore('images').delete(id);
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('删除生图 CG 失败'));
    });
  },

  async purgeBySave(saveId) {
    const rows = await this.listBySave(saveId);
    if (!rows.length) return 0;
    const db = await openCgDb();
    const tx = db.transaction(['meta', 'thumbs', 'images'], 'readwrite');
    for (const r of rows) {
      tx.objectStore('meta').delete(r.id);
      tx.objectStore('thumbs').delete(r.id);
      tx.objectStore('images').delete(r.id);
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('清理存档 CG 失败'));
    });
    return rows.length;
  },
};

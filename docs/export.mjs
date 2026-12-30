// 只读访问旧版 IndexedDB，沿用旧版 exportSave 的 JSON 格式。
const status = document.querySelector('#status');
const list = document.querySelector('#saves');
const read = document.querySelector('#read');
const noSaves = '当前浏览器没有旧网页版存档。';
function fail(error) { status.textContent = `无法读取旧档：${error.message}`; }
function download({id, data}) {
  const strip = ({_rowid, ...row}) => row;
  const history = data.log.toSorted((a,b) => a.revision - b.revision);
  const backup = {
    format: 'hmi-chronicle-web-save', version: 1, exportedAt: new Date().toISOString(), sourceId: id,
    history, drafts: data.drafts.toSorted((a,b) => a._rowid - b._rowid).map(strip),
    mails: data.mail.toSorted((a,b) => a.created === b.created ? a._rowid - b._rowid : a.created < b.created ? -1 : 1).map(strip),
    tables: data.tables,
  };
  const link = document.createElement('a');
  link.download = `hmi-${id}-r${history.at(-1).revision}.json`;
  link.href = URL.createObjectURL(new Blob([JSON.stringify(backup)], {type:'application/json'}));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
read.onclick = () => {
  list.replaceChildren();
  status.textContent = '正在读取…';
  try {
    const request = indexedDB.open('hmi_chronicle_saves_v1');
    request.onupgradeneeded = () => request.transaction.abort(); // 不新建数据库
    request.onerror = () => {
      if (request.error.name === 'AbortError') status.textContent = noSaves;
      else fail(request.error);
    };
    request.onsuccess = () => {
      const db = request.result;
      try {
        const store = db.transaction('saves', 'readonly').objectStore('saves');
        const keys = store.getAllKeys();
        keys.onerror = () => fail(keys.error);
        keys.onsuccess = () => {
          status.textContent = keys.result.length ? `找到 ${keys.result.length} 个存档。` : noSaves;
          for (const id of keys.result) {
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.textContent = `导出 ${id}`;
            button.onclick = () => {
              try {
                const row = db.transaction('saves','readonly').objectStore('saves').get(id);
                row.onerror = () => fail(row.error);
                row.onsuccess = () => { try { download(row.result); } catch (error) { fail(error); } };
              } catch (error) { fail(error); }
            };
            item.append(button); list.append(item);
          }
        };
        read.disabled = true;
      } catch (error) { db.close(); fail(error); }
    };
  } catch (error) { fail(error); }
};

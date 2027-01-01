import { escapeHtml, formatGameDate, formatRealTime } from './format.mjs?v=bf7a177f';

export async function showSaveBook({ store, openModal, closeModal, toast, load, onDelete, updateModeBadge }) {
  const { api } = store;
  async function show() {
    const saves = await api.get('/saves');
    store.savesList = saves;
    updateModeBadge();
    openModal(`
      <section class="save-book" aria-labelledby="save-heading">
        <header class="settings-head"><div><h3 id="save-heading">世界线存档簿</h3>
          <p>进度自动保存在当前浏览器。清理网站数据或更换设备前，请先导出备份。</p></div>
          <button class="action-pill-btn" data-close-modal>关闭</button></header>
        <div class="save-rows">${saves.map(s => `
          <article class="data-card ${s.id === store.activeSaveId ? 'accent-left' : ''}" data-id="${s.id}">
            <div><strong>${escapeHtml(s.hero)}</strong> · ${escapeHtml(formatGameDate(s.date))} · r${s.revision}
              <div class="card-muted-text">${escapeHtml(formatRealTime(s.updated))}</div></div>
            <div class="save-actions">
              <button class="strat-btn is-primary" data-load-save="${s.id}">${s.id === store.activeSaveId ? '当前档' : '载入'}</button>
              <button class="action-pill-btn" data-fork>从第 0 版分支</button>
              <button class="action-pill-btn" data-export>导出 JSON</button>
              <button class="action-pill-btn" data-delete>删除</button>
            </div>
          </article>`).join('') || '<p class="empty-state">尚无存档。可从开局沙盘启程，或导入网页版备份。</p>'}</div>
        <footer class="settings-footer">
          <span class="card-muted-text">导入将建立新档，不覆盖现有世界线。请只使用可信备份。</span>
          <button class="action-pill-btn" data-import>导入 JSON</button>
          <input type="file" accept=".json,application/json" hidden aria-label="选择存档备份">
        </footer>
        <p role="alert"></p>
      </section>`, sheet => {
      const book = sheet.querySelector('.save-book');
      const file = book.querySelector('input');
      const alert = book.querySelector('[role=alert]');
      const close = book.querySelector('[data-close-modal]');
      close.onclick = closeModal;
      close.focus();
      async function run(task) {
        if (store.busy || store.mailBusy) { alert.textContent = '请等当前操作结束后再管理存档。'; return; }
        book.inert = true;
        try { await task(); }
        catch (err) {
          if (alert.isConnected) alert.textContent = err.message;
          else toast(err.message, {error:true});
        } finally { book.inert = false; }
      }
      async function enter(id) {
        await load(id);
        store.savesList = await api.get('/saves');
        updateModeBadge();
        closeModal();
      }
      book.querySelector('[data-import]').onclick = () => file.click();
      file.onchange = () => run(async () => {
        const [backup] = file.files;
        file.value = '';
        if (!backup) return;
        const added = await api.post('/saves/import', JSON.parse(await backup.text()));
        await enter(added.id);
        toast('备份已导入为新世界线。');
      });
      for (const row of book.querySelectorAll('article')) {
        const id = row.dataset.id;
        const path = `/saves/${id}`;
        row.querySelector('[data-load-save]').onclick = () => run(() => enter(id));
        row.querySelector('[data-fork]').onclick = () => run(async () => {
          const fork = await api.post(path + '/fork', {revision:0});
          await enter(fork.id);
          toast('已从第 0 版启程，原档保留。');
        });
        row.querySelector('[data-export]').onclick = () => run(async () => {
          const data = await api.get(path + '/export');
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], {type:'application/json'}));
          link.download = `hmi-${id}-r${data.history.at(-1).revision}.json`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        });
        row.querySelector('[data-delete]').onclick = () => run(async () => {
          if (!confirm(`确定删除「${row.querySelector('strong').textContent}」的这份存档？删除后只能从备份恢复。`)) return;
          await api.post(path + '/delete', {});
          await import('./cg-service.mjs?v=bf7a177f').then((m) => m.purgeSaveCgs(id)).catch(() => {});
          if (store.activeSaveId === id) onDelete();
          await show();
        });
      }
    });
  }
  try { await show(); } catch (err) { toast(err.message, {error:true}); }
}

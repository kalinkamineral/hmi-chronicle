// 同一存档的日志只追加。读到本次快照的 revision 为止，不混入别处刚下的新指令。
export async function loadHistory(api, save, previous) {
  const history = previous.slice();
  let after = history.at(-1)?.revision ?? -1;
  while (after < save.revision) {
    const limit = Math.min(200, save.revision - after);
    const page = await api.get(`/saves/${save.id}/history?after=${after}&limit=${limit}`);
    if (page.length !== limit || page.some((row, i) => row.revision !== after + i + 1)) {
      throw Error(`编年长卷缺少记录，请重新读取存档（版本 ${after + 1}–${after + limit}）`);
    }
    history.push(...page);
    after += limit;
  }
  return history;
}

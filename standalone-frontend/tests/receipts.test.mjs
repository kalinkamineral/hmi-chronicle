import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_STAMP_MAP, buildTurnInput, getPendingActionReceipts, markDraftReceipts } from '../public/js/chronicle.mjs';
import { ICONS } from '../public/js/format.mjs';
import { loadHistory } from '../public/js/api.mjs';

const history = ['create','turn','draw','tax','battle','round','round','facility','travel','facility','deploy','deploy']
  .map((type, revision) => ({ revision, type, message: type === 'deploy' ? '调兵' : `行动 ${revision}` }));
history[5].status = 'fighting';
history[6].status = 'won';
const revisions = submitted => getPendingActionReceipts(history, submitted).map(e => e.revision);
const draft = { kind: 'turn', committed: null, base: 11 };

test('旧稿重叠、开场前缀、战斗合并：八条只剩后两条，保留原史', () => {
  const submitted = new Set();
  const old = base => ({ ...draft, base, hasBody: true, input: '开场\n\n' +
    buildTurnInput(getPendingActionReceipts(history.slice(0, base + 1)), '继续') });
  assert.deepEqual(revisions(submitted), [2,3,6,7,8,9,10,11]);
  markDraftReceipts(submitted, history, old(6), '开场');
  markDraftReceipts(submitted, history, { ...old(8), hasBody: false, version: 4 }, '开场');
  assert.deepEqual(revisions(submitted), [7,8,9,10,11]);
  markDraftReceipts(submitted, history, old(9), '开场');
  assert.deepEqual(revisions(submitted), [10,11]);
  assert.equal(history.length, 12);
  assert.equal(revisions(new Set()).length, 8);
});

test('未成文、场外和全不附入不消费；成文无需等提取，相同文案按版本独立', () => {
  const submitted = new Set();
  const mark = extra => markDraftReceipts(submitted, history, { ...draft, receiptRevisions: [11], ...extra });
  mark({ plan: '已规划', version: 2 });
  mark({ body: '  ' });
  mark({ kind: 'world', body: '推演' });
  mark({ receiptRevisions: [], body: '对话' });
  assert.equal(submitted.size, 0);
  mark({ body: '成文' });
  assert.deepEqual(revisions(submitted), [2,3,6,7,8,9,10]);
  mark({ body: '手改' });
  assert.deepEqual([...submitted], [11]);
  const legacy = { ...draft, base: 10, input: buildTurnInput([history[10]]), hasBody: true };
  const old = new Set();
  for (const base of [10,11]) markDraftReceipts(old, history, { ...legacy, base });
  assert.deepEqual([...old], [10]);
  assert.equal(buildTurnInput(getPendingActionReceipts(history, submitted)).split('调兵').length, 2);
});

test('跨页保留早期历史，按最新正文分轮，后续只追加增量', async () => {
  const rows = Array.from({ length: 407 }, (_, revision) => ({ revision, type: 'tax', message: '入账' }));
  rows[0].type = 'create';
  rows[201].type = 'turn';
  const pages = [];
  const api = { get(path) {
    const query = new URL(path, 'http://localhost').searchParams;
    const first = Number(query.get('after')) + 1;
    const limit = Number(query.get('limit'));
    pages.push([first, limit]);
    return rows.slice(first, first + limit);
  } };
  const initial = await loadHistory(api, { id: 'a', revision: 404 }, []);
  assert.equal(initial[0].type, 'create');
  assert.equal(getPendingActionReceipts(initial).length, 203);
  rows[405].type = 'turn';
  const next = await loadHistory(api, { id: 'a', revision: 406 }, initial);
  assert.deepEqual(pages, [[0,200],[200,200],[400,5],[405,2]]);
  assert.deepEqual(getPendingActionReceipts(next), [rows[406]]);
  assert.equal(initial.length, 405);
  await assert.rejects(loadHistory(api, { id: 'a', revision: 407 }, next), /缺少记录/);
});

test('v0.4 增量回执印章与 SVG 图标库完整注册', () => {
  for (const key of ['law', 'defense', 'deepsea', 'activity', 'story_action', 'neoforce', 'city_building']) {
    assert.ok(ACTION_STAMP_MAP[key], `ACTION_STAMP_MAP 缺少 ${key}`);
  }
  const requiredIcons = [
    'griffin', 'arknights', 'dice', 'feast', 'study', 'hourglass', 'toast', 'chat', 'council',
    'lecture', 'explore', 'seminar', 'check', 'lawCentral', 'lawTax', 'lawMilitary', 'lawPort',
    'scroll', 'fortify', 'artillery', 'sally', 'parley', 'blockade', 'sap', 'deepsea', 'assist',
    'oath', 'nfSignal', 'nfCrystal', 'nfFleet', 'nfMedical', 'nfRail', 'nfDoctrine', 'nfBase', 'cityBuilding', 'wonder',
  ];
  for (const key of requiredIcons) {
    assert.match(String(ICONS[key] || ''), /<svg\b[^>]*viewBox="0 0 24 24"/, `ICONS.${key} 缺失或非 SVG`);
  }
});

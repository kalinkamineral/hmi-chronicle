import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  ACTION_STAMP_MAP,
  buildTurnInput,
  getPendingActionReceipts,
  markDraftReceipts,
  isSilentNarrativeReceipt,
  isDefaultExcludedReceipt,
  formatNarrativeReceiptText,
} from '../public/js/chronicle.mjs';
import { ICONS } from '../public/js/format.mjs';
import { loadHistory } from '../public/js/history.mjs';

const require = createRequire(import.meta.url);
const cjsPolicy = require('../../standalone/receipt-policy.cjs');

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
  for (const key of ['law', 'defense', 'deepsea', 'activity', 'story_action', 'story_event', 'equip', 'contract_board', 'neoforce', 'city_building']) {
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

test('行动防出戏三层分流与脱敏转译：元事件静默、后台类默认不勾选、前后端规则同构一致', () => {
  const entries = [
    { revision: 1, type: 'decision', decisionId: 'ark_origin', message: '已开启「明日方舟起源」：播送《黑暗时代》《生于黑夜》，庄园已单开「罗德岛」独立栏位。' },
    { revision: 2, type: 'rhodes', roomId: 'office', level: 1, levelName: '准时下班', message: '罗德岛营造：人事办公室升至 Lv.1「准时下班」，支付 100 金，已解锁抽卡栏「罗德岛寻访」。' },
    { revision: 3, type: 'deepsea', enabled: false, message: '已关闭深海入侵：深海舰队只存在于母亲吓唬孩子的童话里。' },
    { revision: 4, type: 'deepsea', raid: { id: 'r1' }, message: '深海急报：声望治下的安条克遭到深海轻巡游击队突袭！' },
    { revision: 5, type: 'decision', decisionId: 'hm_activate_holysite_decision', message: '颁行决议「建立强大的海军」，支付 120 金；全直辖领地控制力 +5，月收 +6 金。' },
    { revision: 6, type: 'decision', decisionId: 'restore_jingzhao_decision', siteCode: 's_changan', siteName: '长安', message: '颁行决议「开发长安旅游区」（长安），支付 100 金；圣地落成，月收 +4 金。' },
    { revision: 7, type: 'draw', pool: 'ship', picked: { name: '胡德' }, location: '瓜州', message: '指名抽卡：胡德 已抵达，支付 100 金。' },
    { revision: 8, type: 'law', groupName: '税赋法令', label: '严核商税', message: '颁行税赋法令「严核商税」（-45 金）：利——月税 +20%；弊——巡城安民费 +25%。' },
    { revision: 9, type: 'city_building', siteName: '瓜州', name: '商埠市集', kind: 'general', message: '瓜州兴建「商埠市集」至 Lv.1（-70 金，当地民心 +5）：月税 +4 金' },
    { revision: 10, type: 'neoforce', mode: 'rail_expand', edge: { aName: '瓜州', bName: '酒泉' }, message: '萌铁扩轨 · 投资扩建萌铁（-60 金），贯通「瓜州—酒泉」（累计 1 段，月红利 +5 金）。' },
    { revision: 11, type: 'oath', name: '张赤城', message: '与张赤城在教堂缔结誓约（婚舰·誓约之戒）。' },
    { revision: 12, type: 'story_action', message: '「长鞍之缘」已缔结：朱邪鞍山携朔方重镇灵武（港区制）入附麾下成为封臣！' },
  ];

  // 1) 静默过滤：仅保留非纯元事件进入回执托盘
  const pending = getPendingActionReceipts([{ revision: 0, type: 'create', message: '开局' }, ...entries]);
  assert.deepEqual(pending.map((e) => e.revision), [4, 5, 6, 7, 8, 9, 10, 11, 12]);

  // 2) 默认不勾选：决议/法案/建造/星海/抽卡默认排除，强叙事类默认勾选
  assert.equal(isDefaultExcludedReceipt(entries[3]), false);
  for (const idx of [4, 5, 6, 7, 8, 9]) {
    assert.equal(isDefaultExcludedReceipt(entries[idx]), true, `rev ${entries[idx].revision} 应默认不勾选`);
  }
  assert.equal(isDefaultExcludedReceipt(entries[10]), false);
  assert.equal(isDefaultExcludedReceipt(entries[11]), false);

  // 3) 送入正文的回执文本已脱敏，且静默项即便误传也会被剔除
  const turnInput = buildTurnInput(entries, '巡视城防');
  assert.doesNotMatch(turnInput, /明日方舟起源|黑暗时代|生于黑夜|罗德岛|准时下班|关闭深海入侵/);
  assert.doesNotMatch(turnInput, /建立强大的海军|开发长安旅游区|指名抽卡|抽卡回执|支付\s*\d+\s*金|月收|\+5|Lv\.1|婚舰·誓约之戒/);
  assert.match(turnInput, /整饬船政、筹建水师基干/);
  assert.match(turnInput, /已在长安拨款修缮礼仪据点与地方设施/);
  assert.match(turnInput, /新近延揽胡德抵达瓜州入幕效力/);
  assert.match(turnInput, /与张赤城在教堂郑重缔结誓约/);

  // 4) 前后端同构模块完全一致
  for (const e of entries) {
    assert.equal(isSilentNarrativeReceipt(e), cjsPolicy.isSilentNarrativeReceipt(e));
    assert.equal(isDefaultExcludedReceipt(e), cjsPolicy.isDefaultExcludedReceipt(e));
    assert.equal(formatNarrativeReceiptText(e), cjsPolicy.formatNarrativeReceiptText(e));
  }
});

test('带弹窗事件与任务树完成回执默认勾选并附完整事件正文，前后端同构一致', () => {
  const popupEntries = [
    {
      revision: 21,
      type: 'decision',
      decisionId: 'ark_origin',
      message: '已开启「明日方舟起源」',
      storyEvents: [
        { title: '黑暗时代', kicker: '明日方舟起源 · 序章', paragraphs: ['第一段正文', '第二段正文'] },
        { title: '生于黑夜', kicker: '明日方舟起源 · 契约', paragraphs: ['阿米娅在月光下到来。'] },
      ],
    },
    {
      revision: 22,
      type: 'story_event',
      message: '已完成「河西孤军」任务节点「瓜州誓师」',
      storyEvents: [
        { title: '瓜州誓师', kicker: '河西孤军', quote: '孤悬塞外。', paragraphs: ['城头风沙未歇。'] },
      ],
    },
    {
      revision: 23,
      type: 'strategy',
      message: '攻克长安',
      conquestEvent: { title: '占领京兆', kicker: '城池光复', paragraphs: ['朱雀大街重归旗帜。'] },
    },
  ];
  for (const e of popupEntries) {
    assert.equal(isSilentNarrativeReceipt(e), false);
    assert.equal(isDefaultExcludedReceipt(e), false);
    assert.equal(isSilentNarrativeReceipt(e), cjsPolicy.isSilentNarrativeReceipt(e));
    assert.equal(isDefaultExcludedReceipt(e), cjsPolicy.isDefaultExcludedReceipt(e));
    assert.equal(formatNarrativeReceiptText(e), cjsPolicy.formatNarrativeReceiptText(e));
  }
  const turnInput = buildTurnInput(popupEntries, '继续推进');
  assert.match(turnInput, /阿米娅已加入同行.*事件全文：《黑暗时代》.*第一段正文 第二段正文 ｜ 《生于黑夜》.*阿米娅在月光下到来。/);
  assert.match(turnInput, /事件回响.*瓜州誓师.*事件全文：《瓜州誓师》.*引言：「孤悬塞外。」 城头风沙未歇。/);
  assert.match(turnInput, /攻克长安 事件全文：《占领京兆》.*朱雀大街重归旗帜。/);
});

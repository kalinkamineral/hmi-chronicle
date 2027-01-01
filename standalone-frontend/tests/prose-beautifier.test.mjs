import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_EFFECT_GRAPHEMES,
  PROSE_BEAUTIFY_KEY,
  PROSE_INLINE_EFFECTS,
  parseProseBlocks,
  renderBeautifiedProse,
  splitGraphemeClusters,
  stripInlineEffects,
  readProseBeautifyConfig,
  saveProseBeautifyConfig,
} from '../public/js/prose-beautifier.mjs';

test('四层语义块拆分：旁白、对白与说话人识别、心念独白、场景转场', () => {
  const text = [
    '朔风掠过瓜州城头，火把摇曳。',
    '张长春按刀笑道：「今夜粮账须得一笔一笔核清。」',
    '（若是酒泉商路稳住，秋后便宽裕得多。）',
    '———',
    '【夜巡校场】',
    '曹海圻：“斥候刚回报，北道已有动静。”',
  ].join('\n\n');
  const blocks = parseProseBlocks(text, {
    user: '张长春',
    cast: [{ name: '曹海圻', title: '大巡洋舰' }],
  });
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['narration', 'dialogue', 'thought', 'divider', 'divider', 'dialogue']
  );
  assert.equal(blocks[1].speaker, '张长春');
  assert.equal(blocks[1].isSelf, true);
  assert.equal(blocks[4].label, '夜巡校场');
  assert.equal(blocks[5].speaker, '曹海圻');
  assert.equal(blocks[5].isSelf, false);
  assert.equal(blocks[5].lead, '');
});

test('9 种行内字效、紧邻标点并入、40 字素上限与关闭时剥离标签', () => {
  assert.equal(PROSE_INLINE_EFFECTS.length, 9);
  const clusters = splitGraphemeClusters('风暴将至！，准备迎敌。');
  assert.equal(clusters[3], '至！，');
  assert.equal(clusters[clusters.length - 1], '敌。');

  const longBody = '一'.repeat(55);
  const htmlOn = renderBeautifiedProse(`{抖:${longBody}}`, {}, { config: { enabled: true, avatars: false, effects: true, skin: 'chronicle' } });
  const chCount = (htmlOn.match(/class="pb-ch"/g) || []).length;
  assert.equal(chCount, MAX_EFFECT_GRAPHEMES);
  assert.match(htmlOn, /class="pb-ch-rest"/);
  assert.match(htmlOn, /pb-fx-shake/);

  const htmlOff = renderBeautifiedProse('张长春：「{金:此战必胜}，{燃:不可退}。」', {}, { config: { enabled: true, avatars: false, effects: false, skin: 'xuanpaper' } });
  assert.doesNotMatch(htmlOff, /pb-fx/); 
  assert.doesNotMatch(htmlOff, /\{金:|\{燃:/);
  assert.match(htmlOff, /此战必胜，不可退。/);
  assert.equal(stripInlineEffects('前{闪:光}后{冰:未闭合'), '前后未闭合'.replace('后', '光后'));
});

test('流式未闭合引号与未闭合字效安全容错，并严格转义 HTML', () => {
  const partial = '张赤城拉弓道：「<script>alert(1)</script>且看{燃:箭锋所指';
  const html = renderBeautifiedProse(partial, { cast: [{ name: '张赤城' }] }, {
    config: { enabled: true, avatars: true, effects: true, skin: 'starprism' },
    streaming: true,
  });
  assert.match(html, /data-prose-skin="starprism"/);
  assert.match(html, /pb-dialogue/);
  assert.match(html, /is-streaming/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /\{燃:/);
  assert.match(html, /箭锋所指/);
});

test('配置读写与非法皮肤回退默认值', () => {
  const bag = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (bag.has(k) ? bag.get(k) : null),
    setItem: (k, v) => bag.set(k, String(v)),
    removeItem: (k) => bag.delete(k),
  };
  try {
    assert.deepEqual(readProseBeautifyConfig(), { enabled: true, avatars: true, effects: true, skin: 'chronicle' });
    saveProseBeautifyConfig({ skin: 'starprism', effects: false }, { notify: false });
    assert.deepEqual(readProseBeautifyConfig(), { enabled: true, avatars: true, effects: false, skin: 'starprism' });
    bag.set(PROSE_BEAUTIFY_KEY, JSON.stringify({ enabled: false, skin: 'unknown' }));
    assert.deepEqual(readProseBeautifyConfig(), { enabled: false, avatars: true, effects: true, skin: 'chronicle' });
  } finally {
    globalThis.localStorage = prev;
  }
});

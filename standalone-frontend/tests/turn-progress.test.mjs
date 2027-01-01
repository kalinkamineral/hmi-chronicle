import { test } from 'node:test';
import assert from 'node:assert/strict';
import { narrativeSteps, renderTurnProgress } from '../public/js/chronicle.mjs';

test('正文步骤随选项和已保存草稿变化，空选书结果也算已完成', () => {
  const all = { lore: true, plan: true };
  const direct = ['prepare', 'write', 'extract', 'accept'];
  assert.deepEqual(narrativeSteps(all), ['prepare', 'lore', 'plan', 'write', 'extract', 'accept']);
  assert.deepEqual(narrativeSteps({ ...all, plan: false }), ['prepare', 'lore', 'write', 'extract', 'accept']);
  assert.deepEqual(narrativeSteps({ ...all, draft: { loreIds: [] } }), ['prepare', 'plan', 'write', 'extract', 'accept']);
  assert.deepEqual(narrativeSteps({ ...all, draft: { plan: '查看港口' } }), direct);
  assert.deepEqual(narrativeSteps({ lore: false, plan: false }), direct);
});

test('实际输出计数不含空白，只有正文流式预览提供中止按钮', () => {
  const steps = narrativeSteps({ lore: true, plan: true });
  const render = (stage, text = '') => renderTurnProgress({ steps, stage, text });
  assert.match(render('write'), /等待首段正文/);
  assert.match(render('write'), /id="btn-abort-stream"/);
  assert.match(render('write', '春 风\n又绿'), /已写 4 字/);
  assert.match(render('extract', '春风'), /已写 2 字/);
  assert.match(render('extract', '春风'), /正在自动整理本回数据并填表/);
  assert.match(render('extract'), />填表</);
  assert.match(render('accept', '春风'), /正在自动写入表格与存档/);
  assert.doesNotMatch(render('extract'), /待审核|核准|落档/);
  assert.doesNotMatch(render('accept'), /待审核|核准|落档/);
  for (const stage of ['prepare', 'lore', 'plan', 'extract', 'recover', 'edit', 'world', 'accept']) {
    const html = renderTurnProgress({ stage, steps: steps.includes(stage) ? steps : [stage] });
    assert.doesNotMatch(html, /btn-abort-stream|等待首段正文/);
    assert.match(html, /role="status"/);
    assert.equal((html.match(/aria-current="step"/g) || []).length, steps.includes(stage) ? 1 : 0);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createUiModeController, nextUiPref, readSavedUiPref, resolveUiMode, saveUiPref, UI_MODE_STORAGE_KEY,
} from '../public/js/ui-mode.mjs';
import { renderPortraitImage } from '../public/js/format.mjs';
import { computeChronicleWindow, DEFAULT_CHRONICLE_WINDOW, CHRONICLE_EXPAND_STEP } from '../public/js/chronicle.mjs';

test('自动布局兼顾窄屏、触屏平板竖屏和桌面鼠标', () => {
  for (const [width, height, coarsePointer, expected] of [
    [390, 844, true, 'mobile'], [760, 360, false, 'mobile'], [761, 960, false, 'desktop'],
    [768, 1024, true, 'mobile'], [900, 1080, true, 'mobile'], [901, 1080, true, 'desktop'],
    [844, 390, true, 'desktop'], [1440, 900, false, 'desktop'],
  ]) {
    const env = { width, height, coarsePointer };
    assert.equal(resolveUiMode('auto', env), expected, `${width}×${height} / coarse=${coarsePointer}`);
    assert.equal(resolveUiMode('mobile', env), 'mobile');
    assert.equal(resolveUiMode('desktop', env), 'desktop');
  }
});

test('循环切换界面，区分偏好变化和布局变化，读取持久化偏好', () => {
  assert.deepEqual(['auto', 'mobile', 'desktop'].map(nextUiPref), ['mobile', 'desktop', 'auto']);
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  saveUiPref('mobile', storage);
  assert.equal(values.get(UI_MODE_STORAGE_KEY), 'mobile');
  assert.equal(readSavedUiPref(storage), 'mobile');
  values.set(UI_MODE_STORAGE_KEY, 'invalid');
  assert.equal(readSavedUiPref(storage), 'auto');
  const attrs = {}, changes = [];
  const ctrl = createUiModeController({ rootEl: { setAttribute: (k,v) => { attrs[k] = v; } }, onChange: c => changes.push(c) });
  assert.equal(attrs['data-ui-pref'], 'auto');
  ctrl.cyclePref();
  assert.equal(attrs['data-ui-mode'], 'mobile');
  ctrl.cyclePref();
  ctrl.cyclePref();
  assert.deepEqual(changes.map(c => [c.pref, c.changed]), [['mobile', true], ['desktop', true], ['auto', false]]);
  ctrl.destroy();
});

test('编年窗口默认 20 条，空历史和边界记录不折叠', () => {
  assert.equal(DEFAULT_CHRONICLE_WINDOW, 20);
  assert.equal(CHRONICLE_EXPAND_STEP, 20);
  for (const n of [0, 1, 20, 21]) {
    const history = Array.from({ length:n }, (_, i) => ({ type:'turn', body: String(i) }));
    const window = computeChronicleWindow(history);
    assert.equal(window.hiddenCount, Math.max(0, n-20));
    assert.equal(window.total, n);
    assert.deepEqual(window.visibleTurns, history.slice(-20));
  }
});

test('混合编年逐页展开，隐藏区只计正式正文，保留插件使用的完整正文序号', () => {
  const history = Array.from({length: 63}, (_, i) => ({ type: ['turn','world','tax'][i%3], body: `正文${i}`, revision: i+1 }));
  for (const [limit, hidden, skipped] of [[20,43,15], [40,23,8], [60,3,1], [Number.MAX_SAFE_INTEGER,0,0]]) {
    const bodies = [];
    const view = computeChronicleWindow(history, limit, bodies);
    assert.equal(view.start, hidden);
    assert.equal(view.skippedBodies, skipped);
    assert.equal(view.visibleTurns[0].revision, hidden + 1);
    assert.deepEqual(bodies, history.slice(0, hidden).filter(t => t.type === 'turn').map(t => t.body));
    assert.deepEqual(view.visibleTurns, history.slice(hidden));
  }
});

test('待加载头像不发空地址请求，保留字印和人物查找条件并转义存档文本', () => {
  const pending = renderPortraitImage('林"<&', '', {
    className: 'mail-avatar', fallbackClass: 'mail-avatar-mono', id: 'm"&1', w: 160,
  });
  assert.doesNotMatch(pending, /src=/);
  assert.match(pending, /hidden>/);
  assert.match(pending, /data-portrait-name="林&quot;&lt;&amp;"/);
  assert.match(pending, /data-portrait-id="m&quot;&amp;1"/);
  assert.match(pending, /data-portrait-width="160"/);
  assert.match(pending, /mail-avatar-mono" aria-hidden="true">林<\/span>/);
  const ready = renderPortraitImage('张赤城', '/a?x=1&y=2', { className: 'cast-portrait', decorative: true });
  assert.match(ready, /alt=""/);
  assert.match(ready, /src="\/a\?x=1&amp;y=2"/);
  assert.doesNotMatch(ready, /hidden|portrait-fallback/);
});

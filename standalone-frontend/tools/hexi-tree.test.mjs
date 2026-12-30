import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nodes, cities, hexi, cityState } from '../public/js/hexi-story.mjs';

const sample = JSON.parse(
  readFileSync(new URL('../../standalone/handoff/examples/lord.json', import.meta.url), 'utf8')
);
const holdings = sample.tables.strongholds;
const all = () => holdings.map((s) => ({ ...s, 直属领主: '张长春〔hm_guiyi01〕' }));
function give(sites, id, lord) {
  sites.find((s) => s.据点编号 === 's_' + id).直属领主 = lord;
}

test('直接从巩固河西开始；11 节点覆盖全部 15 城且无重复，城名与编号均来自现有据点', () => {
  assert.equal(nodes[0].id, 'hexi');
  assert.equal(nodes[0].title, '巩固河西');
  assert.deepEqual(hexi.sites, ['dunhuang_2', 'jinchang', 'jiuquan', 'zhangye', 'guzang']);
  assert.equal(nodes.length, 11);
  assert.deepEqual(nodes.flatMap((n) => n.sites).sort(), Object.keys(cities).sort());
  for (const [id, name] of Object.entries(cities)) {
    assert.equal(holdings.find((s) => s.据点编号 === 's_' + id).据点名称, name);
  }
  const init = cityState(holdings);
  assert.deepEqual([...init.held], ['jinchang']);
  assert.equal(init.result.get('hexi').ready, true);
  assert.equal(init.result.get('hexi').count, 1);
  assert.equal(init.result.get('hexi').done, false);
  const withTribute = cityState(holdings,sample.vassals);
  assert.equal(withTribute.result.get('hexi').count,5);
  assert.equal(withTribute.result.get('jincheng_1').done,false);
  assert.equal(cityState(holdings,sample.vassals.filter(v=>v.code!=='s_guzang')).result.get('hexi').done,false);
});

test('所有据点仅认张长春实控；失城实时回退并阻断后续节点', () => {
  const b = all();
  assert.ok([...cityState(b).result.values()].every((s) => s.done));
  give(b, 'guzang', '张赤城');
  let { result } = cityState(b);
  assert.equal(result.get('hexi').count, 4);
  assert.equal(result.get('hexi').done, false);
  assert.equal(result.get('jincheng_1').ready, false);
  assert.equal(result.get('suyab').ready, false);
  give(b, 'guzang', '张长春');
  assert.equal(cityState(b).result.get('hexi').done, true);
  give(b, 'zhangye', '张长春的盟友');
  assert.equal(cityState(b).result.get('hexi').done, false);
});

test('三线并行，碎叶只等西域两路；只有本人名字或原型编号对应者算控制', () => {
  const b = all();
  give(b, 'jincheng_1', '松乃');
  assert.equal(cityState(b).result.get('lhasa').done, false);
  assert.equal(cityState(b).result.get('suyab').done, true);
  for (const id of ['kucha', 'kashgar']) {
    give(b, id, '张淮深');
    assert.equal(cityState(b).result.get('suyab').ready, false);
    give(b, id, '张长春');
    assert.equal(cityState(b).result.get('suyab').done, true);
  }
});

test('每个节点均含清洗后的模组事件文案、按钮与 CG 配置，且无 CK3 占位符残留', () => {
  const placeholderRe = /[[A-Za-z_][^]]*]|$[A-Za-z0-9_]+$/;
  for (const n of nodes) {
    assert.ok(n.event, n.id + ' missing event');
    assert.ok(n.event.title && n.event.title.trim(), n.id + ' missing event title');
    assert.ok(Array.isArray(n.event.paragraphs) && n.event.paragraphs.length > 0, n.id + ' missing paragraphs');
    assert.ok(n.event.confirmLabel && n.event.confirmLabel.trim(), n.id + ' missing confirmLabel');
    assert.ok(n.event.cg?.mod === '2973143830' && n.event.cg?.path.endsWith('.dds'), n.id + ' invalid cg');
    const joined = [n.event.kicker, n.event.title, n.event.quote, ...n.event.paragraphs, n.event.confirmLabel].join('\n');
    assert.equal(placeholderRe.test(joined), false, n.id + ' contains CK3 placeholder');
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  findRegimentDef,
  getRegimentArtUri,
  getRegimentFallbackArtUri,
  renderRegimentArtImg,
} from '../public/js/format.mjs';

const require = createRequire(import.meta.url);
const { catalog } = require('../../standalone/rules.cjs');
const { DEEPSEA_UNITS, deepseaState } = require('../../standalone/deepsea.cjs');

const VANILLA_REGIMENT_KEYS = [
  'light_footmen',
  'bowmen',
  'pikemen_unit',
  'light_horsemen',
  'armored_footmen',
  'onager',
];

test('兵种与深海目录 modArt 元数据完整：37 支常备兵（6 原版通用 + 31 模组兵种）与 5 类深海单位', () => {
  assert.equal(catalog.regiments.length, 37);
  const withoutModArt = catalog.regiments.filter((r) => !r.modArt);
  const withModArt = catalog.regiments.filter((r) => r.modArt);
  assert.deepEqual(
    withoutModArt.map((r) => r.key).sort(),
    [...VANILLA_REGIMENT_KEYS].sort(),
    '仅 6 支原版通用兵种沿用内嵌底图'
  );
  assert.equal(withModArt.length, 31);
  for (const r of withModArt) {
    assert.ok(['2973143830', '2224124758'].includes(r.modArt.mod), `${r.key} mod 编号非法: ${r.modArt.mod}`);
    assert.match(
      r.modArt.path,
      /^gfx\/interface\/illustrations\/men_at_arms_big\/[a-z0-9_]+\.dds$/,
      `${r.key} modArt.path 格式异常: ${r.modArt.path}`
    );
  }

  assert.equal(catalog.deepseaUnits.length, 5);
  assert.deepEqual(catalog.deepseaUnits, DEEPSEA_UNITS);
  for (const u of catalog.deepseaUnits) {
    assert.equal(u.modArt?.mod, '2224124758', `${u.key} 应指向深海模组 2224124758`);
    assert.match(
      u.modArt?.path || '',
      /^gfx\/interface\/illustrations\/men_at_arms_big\/deepsea_[a-z0-9_]+\.dds$/,
      `${u.key} 深海 modArt.path 格式异常`
    );
  }

  const ds = deepseaState({}, {});
  assert.equal(ds.unitsCatalog.length, 5);
  for (const u of ds.unitsCatalog) {
    assert.equal(u.modArt?.mod, '2224124758');
    assert.ok(u.modArt?.path?.endsWith('.dds'));
  }
});

test('共用底图的兵种采用模组 men_at_arms_types 指定的 icon', () => {
  for (const [key, icon] of [
    ['hm_maghreb_guard', 'hm_guard'],
    ['hm_scandinavia_guard', 'hm_guard'],
    ['navy_warshipgirl_samurai', 'warshipgirl_samurai'],
    ['warshipgirl_samurai', 'warshipgirl_samurai'],
  ]) {
    assert.equal(findRegimentDef(catalog, key).modArt.path, `gfx/interface/illustrations/men_at_arms_big/${icon}.dds`);
  }
});

test('findRegimentDef 与兵种底图解析支持常备兵/深海兵、按名称或 key 检索与离线回退', () => {
  const tieyaoziByName = findRegimentDef(catalog, '铁鹞子');
  const tieyaoziByKey = findRegimentDef(catalog, 'hm_tieyaozi');
  assert.ok(tieyaoziByName);
  assert.equal(tieyaoziByName, tieyaoziByKey);

  const deepseaByName = findRegimentDef(catalog, '近卫海龙骑士');
  const deepseaByKey = findRegimentDef(catalog, 'deepsea_dragoner');
  assert.ok(deepseaByName);
  assert.equal(deepseaByName, deepseaByKey);

  const mockArtOnline = {
    modArt: { available: true },
    images: {
      [tieyaoziByName.art]: 'data:image/webp;base64,FALLBACK_TIEYAOZI',
      [findRegimentDef(catalog, 'light_footmen').art]: 'data:image/webp;base64,VANILLA_LIGHT',
    },
  };
  const mockArtOffline = {
    modArt: { available: false },
    images: mockArtOnline.images,
  };

  // 在线时模组兵种优先返回 /mod-art/img CG URL
  const onlineUri = getRegimentArtUri(catalog, mockArtOnline, '铁鹞子', { w: 1600 });
  assert.match(onlineUri, /^\/mod-art\/img\?/);
  assert.ok(onlineUri.includes('mod=2973143830'));
  assert.ok(onlineUri.includes('hm_tieyaozi.dds'));
  assert.ok(onlineUri.includes('mode=cg'));
  assert.ok(onlineUri.includes('w=1600'));
  assert.equal(getRegimentFallbackArtUri(catalog, mockArtOnline, '铁鹞子'), 'data:image/webp;base64,FALLBACK_TIEYAOZI');

  // 离线时自动回退内嵌图
  assert.equal(getRegimentArtUri(catalog, mockArtOffline, '铁鹞子'), 'data:image/webp;base64,FALLBACK_TIEYAOZI');

  // 原版通用兵种始终使用内嵌图
  assert.equal(getRegimentArtUri(catalog, mockArtOnline, 'light_footmen'), 'data:image/webp;base64,VANILLA_LIGHT');

  // 深海单位在线返回图床 URL，离线无内嵌回退时返回空串
  const deepseaUri = getRegimentArtUri(catalog, mockArtOnline, 'deepsea_dragoner', { w: 640 });
  assert.ok(deepseaUri.includes('mod=2224124758'));
  assert.ok(deepseaUri.includes('deepsea_dragoner.dds'));
  assert.equal(getRegimentArtUri(catalog, mockArtOffline, 'deepsea_dragoner'), '');
});

test('renderRegimentArtImg 输出异步刷新属性、回退源与 HTML 安全转义', () => {
  const tieyaozi = findRegimentDef(catalog, '铁鹞子');
  const mockArtOnline = {
    modArt: { available: true },
    images: { [tieyaozi.art]: 'data:image/webp;base64,FALLBACK_TIEYAOZI' },
  };
  const html = renderRegimentArtImg(catalog, mockArtOnline, '铁鹞子', {
    className: 'army-art',
    alt: '铁鹞子"<精锐>',
    w: 640,
  });
  assert.ok(html.includes('class="army-art"'));
  assert.ok(html.includes('data-unit-art-name="铁鹞子"'));
  assert.ok(html.includes('data-unit-art-w="640"'));
  assert.ok(html.includes('data-fallback-src="data:image/webp;base64,FALLBACK_TIEYAOZI"'));
  assert.ok(html.includes('alt="铁鹞子&quot;&lt;精锐&gt;"'));
  assert.ok(html.includes('src="/mod-art/img?'));
  assert.ok(html.includes('draggable="false"'));

  // 离线但有 modArt 的深海单位应输出 hidden 占位，等待 modArt 就绪后由 refreshUnitArts 填充
  const deepseaOfflineHtml = renderRegimentArtImg(
    catalog,
    { modArt: { available: false }, images: {} },
    'deepsea_skirmisher',
    { w: 640 }
  );
  assert.ok(deepseaOfflineHtml.includes('data-unit-art-name="深海掠夺者"'));
  assert.ok(deepseaOfflineHtml.includes(' hidden>'));
  assert.ok(!deepseaOfflineHtml.includes('data-fallback-src='));
});

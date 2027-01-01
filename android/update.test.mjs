import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { latestApk } from './update.mjs';

const release = (v, code) => ({
  tag_name: `android-v${v}`, body: '更新内容',
  assets: [{ state: 'uploaded', name: `HMI-Chronicle-v${v}-${code}.apk`, size: 15000000 }],
});

test('只比较正式 APK 的 versionCode，不采用网页标签、预发布或列表顺序', () => {
  const latest = latestApk([
    { tag_name: 'v3.0' }, { ...release('1.0.0', 13), draft: true },
    { ...release('0.5.0', 12), prerelease: true }, release('0.4.2', 10), release('0.4.1', 9),
  ]);
  assert.deepEqual(latest, { version: '0.4.2', code: 10, name: 'HMI-Chronicle-v0.4.2-10.apk', size: 15000000, notes: '更新内容' });
  assert.equal(latestApk([]), undefined);
  assert.equal(latestApk([{ tag_name: 'v0.4' }]), undefined);
});

test('跳过不相关附件，拒绝缺失、歧义、越界或与标签不匹配的安装包', () => {
  const item = release('0.4.1', 2);
  item.assets.push({ name: 'notes.txt', state: 'uploaded' });
  assert.equal(latestApk([item]).code, 2);
  for (const bad of [release('0.4.1', '../2'), release('0.4.1', 2147483648), { ...item, assets: [] },
    { ...item, tag_name: 'android-v0.4.2' }, { ...item, assets: [...item.assets, ...item.assets] }]) {
    assert.throws(() => latestApk([bad]), /安装包信息不完整/);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  APP_VERSION,
  APP_CODENAME,
  RELEASE_NOTES,
  RELEASE_NOTES_SEEN_KEY,
  shouldShowReleaseNotes,
  markReleaseNotesSeen,
  formatReleaseNotesPlainText,
  parseVersion,
  compareVersions,
  checkForUpdates,
} from '../public/js/about.mjs';

function mockResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

test('当前版本号在脚本、version.json 与主菜单页面中保持一致为 0.5', () => {
  assert.equal(APP_VERSION, '0.5');
  const manifest = JSON.parse(
    readFileSync(new URL('../public/version.json', import.meta.url), 'utf8')
  );
  assert.equal(manifest.version, APP_VERSION);
  assert.equal(manifest.codename, APP_CODENAME);
  assert.equal(RELEASE_NOTES.version, APP_VERSION);
  assert.equal(RELEASE_NOTES.codename, APP_CODENAME);
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="btn-menu-about"/);
  assert.ok(html.includes(`v${APP_VERSION}`));
});

test('更新公告按版本仅在首次进入时展示一次，升级后重新展示且兼容受限存储', () => {
  const store = new Map();
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
  assert.equal(shouldShowReleaseNotes('0.4', storage), true);
  assert.equal(markReleaseNotesSeen('0.4', storage), true);
  assert.equal(store.get(RELEASE_NOTES_SEEN_KEY), '0.4');
  assert.equal(shouldShowReleaseNotes('0.4', storage), false);
  assert.equal(shouldShowReleaseNotes('0.4.1', storage), true);
  assert.equal(markReleaseNotesSeen('0.4.1', storage), true);
  assert.equal(shouldShowReleaseNotes('0.4.1', storage), false);
  assert.equal(shouldShowReleaseNotes('0.5', storage), true);

  const throwingStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };
  assert.equal(shouldShowReleaseNotes('0.4', throwingStorage), false);
  assert.equal(markReleaseNotesSeen('0.4', throwingStorage), false);
});

test('v0.5 更新公告结构完整、覆盖核心改动且不含 Emoji', () => {
  assert.ok(RELEASE_NOTES.sections.length >= 8);
  const totalItems = RELEASE_NOTES.sections.reduce((sum, sec) => sum + sec.items.length, 0);
  assert.ok(totalItems >= 35, `预期至少 35 条具体更新项，实际 ${totalItems}`);
  const text = formatReleaseNotesPlainText();
  assert.match(text, /v0\.5「佩剑长卷」/);
  assert.match(text, /装备栏与饰品栏/);
  assert.match(text, /无地庄园贵族/);
  assert.match(text, /阿米娅/);
  assert.match(text, /悬浮胶囊/);
  assert.match(text, /轻浮态/);
  assert.match(text, /二级分页/);
  assert.match(text, /明日方舟起源/);
  assert.match(text, /深海入侵/);
  assert.match(text, /萌铁轻载铁路网/);
  assert.match(text, /4420×2040/);
  assert.doesNotMatch(text, /\p{Extended_Pictographic}/u);
});

test('版本号解析与比较支持两段、三段与预发布标签', () => {
  assert.equal(parseVersion('v0.3')?.raw, '0.3');
  assert.equal(parseVersion('0.3.1')?.raw, '0.3.1');
  assert.equal(parseVersion('not-a-version'), null);

  assert.equal(compareVersions('0.3', '0.3.0'), 0);
  assert.equal(compareVersions('0.3.1', '0.3'), 1);
  assert.equal(compareVersions('0.10', '0.3'), 1);
  assert.equal(compareVersions('0.2.9', '0.3'), -1);
  assert.equal(compareVersions('0.4-beta.1', '0.4'), -1);
  assert.equal(compareVersions('0.4-beta.2', '0.4-beta.1'), 1);
});

test('优先从 GitHub Release 检出新版本或已最新状态', async () => {
  const updateRes = await checkForUpdates({
    currentVersion: '0.3',
    fetchImpl: async (url) => {
      assert.match(url, /api\.github\.com\/repos\/.*\/releases\/latest/);
      return mockResponse(200, {
        tag_name: 'v0.4',
        name: 'v0.4 新剧本更新',
        body: '新增关于页与版本更新检测',
        published_at: '2026-12-31T08:00:00Z',
        html_url: 'https://github.com/kalinkamineral/hmi-chronicle/releases/tag/v0.4',
      });
    },
  });
  assert.equal(updateRes.status, 'update-available');
  assert.equal(updateRes.remoteVersion, '0.4');
  assert.equal(updateRes.source, 'release');

  const latestRes = await checkForUpdates({
    currentVersion: '0.3',
    fetchImpl: async () => mockResponse(200, { tag_name: 'v0.3.0' }),
  });
  assert.equal(latestRes.status, 'up-to-date');
  assert.equal(latestRes.source, 'release');
});

test('未发布 Release 时依次回退至 Pages 版本清单、主分支版本清单与最新提交', async () => {
  const calls = [];
  const pagesRes = await checkForUpdates({
    currentVersion: '0.3',
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.includes('/releases/latest')) return mockResponse(404, { message: 'Not Found' });
      if (url.includes('kalinkamineral.github.io')) return mockResponse(200, { version: '0.3.2', codename: '沧海筑轨', notes: '更新说明' });
      throw new Error('unexpected call: ' + url);
    },
  });
  assert.equal(pagesRes.status, 'update-available');
  assert.equal(pagesRes.remoteVersion, '0.3.2');
  assert.equal(pagesRes.codename, '沧海筑轨');
  assert.equal(pagesRes.notes, '更新说明');
  assert.equal(pagesRes.source, 'pages-manifest');
  assert.equal(calls.length, 2);

  const rawRes = await checkForUpdates({
    currentVersion: '0.3',
    fetchImpl: async (url) => {
      if (url.includes('/releases/latest')) return mockResponse(404, {});
      if (url.includes('kalinkamineral.github.io')) return mockResponse(404, {});
      if (url.includes('raw.githubusercontent.com')) return mockResponse(200, { version: '0.2' });
      throw new Error('unexpected call: ' + url);
    },
  });
  assert.equal(rawRes.status, 'ahead');
  assert.equal(rawRes.remoteVersion, '0.2');
  assert.equal(rawRes.source, 'branch-manifest');

  const commitRes = await checkForUpdates({
    currentVersion: '0.3',
    fetchImpl: async (url) => {
      if (url.includes('/commits/main')) {
        return mockResponse(200, {
          sha: '42af9bebe4ee5eb084b7980580d63076dca85b3e',
          html_url: 'https://github.com/kalinkamineral/hmi-chronicle/commit/42af9be',
          commit: { message: 'feat: 测试提交\n详细说明', committer: { date: '2026-12-30T10:00:00Z' } },
        });
      }
      return mockResponse(404, {});
    },
  });
  assert.equal(commitRes.status, 'commit-only');
  assert.equal(commitRes.commitSha, '42af9be');
  assert.equal(commitRes.commitSummary, 'feat: 测试提交');
});

test('网络异常或限流时返回可读中文错误提示', async () => {
  const rateLimitRes = await checkForUpdates({
    currentVersion: '0.3',
    fetchImpl: async () => mockResponse(403, { message: 'rate limit' }),
  });
  assert.equal(rateLimitRes.status, 'error');
  assert.match(rateLimitRes.message, /次数暂时受限/);
});

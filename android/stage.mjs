// 只改临时目录。网页构建或下载入口变化时明确失败，避免打出无法备份的安装包。
import { copyFileSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function stage(site) {
  cpSync(join(import.meta.dirname, '..', 'docs'), site, {
    recursive: true, filter: path => !path.endsWith('.nojekyll'),
  });
  copyFileSync(join(import.meta.dirname, 'shell.mjs'), join(site, 'shell.mjs'));

  copyFileSync(join(import.meta.dirname, 'update.mjs'), join(site, 'update.mjs'));
  const manifest = readFileSync(join(import.meta.dirname, 'AndroidManifest.xml'), 'utf8');
  const [, code] = manifest.match(/android:versionCode="(\d+)"/);
  const [, version] = manifest.match(/android:versionName="([\d.]+)"/);

  function adapt(file, changes) {
    const path = join(site, file);
    let text = readFileSync(path, 'utf8');
    for (const [from, to] of changes) {
      const found = typeof from === 'string' ? text.split(from).length - 1 : text.match(from)?.length;
      if (found !== 1) throw Error(`请核对 Android 适配位置 ${file} ${from}`);
      text = text.replace(from, to);
    }
    writeFileSync(path, text);
  }
  const addShell = ['<script type="module"', '<script type="module" src="./shell.mjs"></script>\n  <script type="module"'];
  adapt('index.html', [addShell, ['正在读取浏览器存档', '正在读取手机存档']]);
  adapt('backup.html', [
    addShell,
    ['返回网页版', '返回游戏'], ['只读导出网页版存档', '只读导出手机存档'],
    ['请用原来的设备和浏览器操作。这里只读取本站的新版和旧版存档', '这里只读取本应用中的存档'],
    ['查找浏览器存档', '查找手机存档'],
  ]);
  const download = /const link = document\.createElement\('a'\);\s*link\.[^\r\n]+\s*link\.[^\r\n]+\s*link\.click\(\);\s*setTimeout\(\(\) => URL\.revokeObjectURL\(link\.href\), \d+\);/g;
  adapt('js/save-book.mjs', [
    [download, 'window.hmiExportSave(data);'],
    ['进度自动保存在当前浏览器。清理网站数据或更换设备前，请先导出备份。',
      '进度保存在本应用。可导入网页 JSON 存档。卸载、清除应用数据或换手机前，请先导出备份。'],
  ]);
  adapt('export.mjs', [
    [download, 'window.hmiExportSave(backup);'],
    ['当前浏览器没有网页版存档', '本应用没有存档'],
  ]);
  adapt('js/about.mjs', [
    ["import { escapeHtml, formatRealTime, ICONS }", `import { mountUpdater } from '../update.mjs';\nimport { escapeHtml, formatRealTime, ICONS }`],
    ["const runtimeLabel = isWeb ? '网页版（GitHub Pages）' : '本机独立版';", "const runtimeLabel = 'Android 版';"],
    ['当前运行在浏览器离线引擎中，存档与预设保存在本地浏览器，更换设备或清理网站数据前',
      '存档与预设保存在本应用，卸载、清除数据或更换设备前'],
    [/const bindUpdateBox = \(state\) => \{[\s\S]*?bindUpdateBox\(null\);\s*\}/g,
      `mountUpdater(updateBox, null, GITHUB_REPO, '${version}', ${code});`],
    [/const renderState = \(state\) => \{[\s\S]*?checkBtn\.onclick = runCheck;/g,
      `mountUpdater(updateBox, checkBtn, GITHUB_REPO, '${version}', ${code});`],
  ]);
}

if (import.meta.main) stage(process.argv[2]);

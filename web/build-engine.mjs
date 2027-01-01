// 直接打包同一套规则、地图数据与项目图包。浏览器只接管存储和网络边界。
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const standaloneDir = resolve(here, '../standalone');
const contentDir = join(standaloneDir, 'content');

const CORE_CJS = [
  'ports.cjs',
  'rules.cjs',
  'commerce.cjs',
  'laws.cjs',
  'neoforce.cjs',
  'buildings.cjs',
  'decisions.cjs',
  'vassals.cjs',
  'finance.cjs',
  'fronts.cjs',
  'journey.cjs',
  'battle.cjs',
  'deepsea.cjs',
  'activities.cjs',
  'equipment.cjs',
  'contracts.cjs',
  'campaign.cjs',
  'actions.cjs',
  'facts.cjs',
  'receipt-policy.cjs',
  'context.cjs',
  'presets.cjs',
  'game.cjs',
  'narrative.cjs',
  'mail.cjs',
];

const CONTENT_JS = [
  'journey.js',
  'battle-module.js',
  'opening-module.js',
  'strategy-module.js',
];

const CONTENT_JSON = [
  'world.json',
  'roads.json',
  'buildings.json',
  'warshipgirls.json',
  'griffin.json',
  'arknights.json',
  'assets.json',
  'art.json',
  'decisions-data.json',
];

function readUtf8(p) {
  return readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
}

export function buildBrowserEngineSource() {
  const runtimeSource = readUtf8(join(here, 'browser-runtime.mjs'));
  const routeSource =
    readUtf8(join(contentDir, 'route.mjs')).replace(/^export function roadGraph/m, 'function roadGraph') +
    '\nmodule.exports = { roadGraph };\n';

  const parts = [];
  parts.push('// 由 node web/build.mjs 自动生成，请修改 standalone/ 或 web/ 源码。');
  parts.push("import { createBrowserStorageModule } from './browser-storage.mjs';");
  parts.push('');
  parts.push('const DATA_JSON = {');
  for (const name of CONTENT_JSON) {
    const raw = JSON.stringify(JSON.parse(readUtf8(join(contentDir, name))));
    parts.push(`  './content/${name}': ${raw},`);
  }
  parts.push('};');
  parts.push('');
  parts.push('const FACTORIES = {');
  for (const name of CONTENT_JS) {
    const id = `./content/${name}`;
    const source = readUtf8(join(contentDir, name));
    parts.push(`  ${JSON.stringify(id)}(require, module, exports) {\n${source}\n  },`);
  }
  parts.push(`  './content/route.mjs'(require, module, exports) {\n${routeSource}\n  },`);
  for (const name of CORE_CJS) {
    const id = `./${name}`;
    parts.push(`  ${JSON.stringify(id)}(require, module, exports) {\n${readUtf8(join(standaloneDir, name))}\n  },`);
  }
  parts.push('};');
  parts.push('');
  parts.push(runtimeSource);
  return parts.join('\n');
}

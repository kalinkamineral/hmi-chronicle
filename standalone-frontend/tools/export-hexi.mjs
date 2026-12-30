import { readFileSync, writeFileSync } from 'node:fs';
const read = (file) => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');
const script =
  read('js/hexi-story.mjs') +
  '\n' +
  read('js/hexi-tree.mjs').replace(/^import .* from '\.\/hexi-story\.mjs';\r?\n?/, '');
const sample = JSON.parse(
  readFileSync(new URL('../../standalone/handoff/examples/lord.json', import.meta.url), 'utf8')
);
const ownership = sample.tables.strongholds.map(({ 据点编号, 直属领主 }) => ({ 据点编号, 直属领主 }));
writeFileSync(
  new URL('../../output/张长春-西北有孤忠-任务树.html', import.meta.url),
  `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>张长春 · 西北有孤忠</title>
<link href="https://fontsapi.zeoseven.com/309/main/result.css" onload="this.rel='stylesheet'" rel="preload" as="style" crossorigin referrerpolicy="no-referrer" />
<link href="https://fontsapi.zeoseven.com/292/main/result.css" onload="this.rel='stylesheet'" rel="preload" as="style" crossorigin referrerpolicy="no-referrer" />
<noscript><link rel="stylesheet" href="https://fontsapi.zeoseven.com/292/main/result.css" crossorigin referrerpolicy="no-referrer" /></noscript>
<style>${read('css/tokens.css')}
${read('css/hexi-tree.css')}
body{margin:0;padding:clamp(6px,3vw,34px);background:var(--bg-page-accent),var(--bg-page);min-height:100vh;overflow:auto} main{max-width:920px;margin:auto}</style>
<main><section class="hexi-tree" aria-label="张长春开局样例任务树"></section></main>
<script type="module">${script}
mountHexi(document.querySelector('.hexi-tree'),${JSON.stringify(ownership).replaceAll('<', '\\u003c')},{},{saveKey:'offline',vassals:${JSON.stringify(sample.vassals.map(({code})=>({code})))}});
</script></html>`
);

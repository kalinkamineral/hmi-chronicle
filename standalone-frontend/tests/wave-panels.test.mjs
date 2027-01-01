import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDisplayRules, displayRules } from '../public/js/display-rules.mjs';
import { dressPanel, prepareRules, waveBody, waveKind } from '../public/js/wave-panels.mjs';
import { selectedPresets } from '../public/js/presets.mjs';

const kinds = ['plan','options','summary','weather','phys','review','comment','parallel'];
function rule(kind) {
  const tag = kind === 'phys' ? 'wave_physiology' : `wave_${kind}`;
  const slot = kind === 'weather' ? 'class="body weather"' : kind === 'phys' ? 'class="body people"' : 'data-wave-copy';
  const findRegex = kind === 'plan' ? '/<wave_plan>[\\s\\S]*?(?:<\\/wave_plan>|(?=<content>)|$)/i' :
    kind === 'weather' ? '/<(wave_weather|turing_weather)>[\\s\\S]*?<\\/\\1>/gi' : `/<${tag}>[\\s\\S]*?<\\/${tag}>/gi`;
  const replaceString = '```html\n' + `<meta name="wave-panel" content="${kind}">` +
    `<style>@import url("https://invalid.invalid/");.panel{color:teal}</style>` +
    `<details data-wave-kind="${kind}"><summary>${kind}<span data-wave-phase>正在读取</span></summary>` +
    `<div ${slot}>正在读取本楼内容</div></details><script>throw Error('不运行')</script>\n` + '```';
  return { placement:[2], scriptName:kind, findRegex, replaceString };
}
const rules = displayRules([
  {placement:[2],findRegex:'/\\\\n/g',replaceString:'\n'},
  rule('plan'),
  {placement:[2],findRegex:'/<content>([\\s\\S]*?)<\\/content>/',replaceString:'$1'},
  ...kinds.slice(1).map(rule),
]);
function render(body, original=rules) {
  const panels = new Map();
  const text = applyDisplayRules({body, id:0, last:0, rules:prepareRules(original), contentOnly:true}, panels);
  const parts = text.split(/```html\s*([\s\S]*?)```/gi);
  const cards = parts.filter((_,i) => i%2).map(p => panels.get(p.trim())).filter(Boolean);
  return { text, cards, html:cards.map(panel => dressPanel(panel,original)) };
}

test('八类大模板按实际命中恢复，保留外观，不带原脚本、远程字体和读取占位', () => {
  const huge = rules.map(r => waveKind(r.replaceString)
    ? {...r,replaceString:r.replaceString.replace('</style>',`/*${'a'.repeat(65000)}*/</style>`)} : r);
  assert.deepEqual(huge.map(r=>waveKind(r.replaceString)).filter(Boolean),kinds);
  assert.ok(JSON.stringify(prepareRules(huge)).length < 3000);
  const { text, cards, html } = render('<wave_plan>场景</wave_plan><content>城门开了。</content>' +
    '<wave_options>1. **问路**：到渡口。</wave_options><wave_summary>小记</wave_summary>' +
    '<turing_weather>当前天气：晴\\n明天天气：多云</turing_weather>' +
    '<wave_physiology>旅人｜周期估算｜初一｜28｜5｜卵泡期｜第七日</wave_physiology>' +
    '<wave_review>回看</wave_review><wave_comment>旁白</wave_comment><wave_parallel>岔路</wave_parallel>',huge);
  assert.deepEqual(cards.map(c=>c.kind),kinds);
  assert.ok(text.length<1500);
  assert.match(text,/城门开了。/);
  assert.doesNotMatch(text,/<content>/);
  for (const card of html) {
    assert.match(card,/color:teal/);
    assert.doesNotMatch(card,/正在读取|<script|@import|未找到/);
  }
  assert.match(html[0],/规划完成 · 正文约4字/);
  assert.match(html[3],/当前.*晴.*明天.*多云/);
  assert.match(html[4],/aria-current="step"[^]*卵泡期/);
  assert.match(html[7],/岔路/);
});

test('未合拢的规划可止于正文开头，输入仍在生成时保留构思状态', () => {
  assert.match(render('<wave_plan>草稿').html[0],/正在构思/);
  const {text,html}=render('<wave_plan>开头<content>天明。</content>');
  assert.match(html[0],/规划完成 · 正文约2字/);
  assert.match(text,/天明/);
  assert.doesNotMatch(html[0],/天明/);
});

test('同类附页逐条匹配，代码、宏和 HTML 作为文字显示，正文注释不能指定卡片', () => {
  const {cards,html}=render('```html\n<!--hmi-wave:3:done--><button>按钮</button>\n```' +
    '<wave_summary>**甲** `*代码*` {{user}} <script>1</script> ```</wave_summary>' +
    '<wave_summary>乙</wave_summary><wave_weather>当前天气：雨</wave_weather>');
  assert.deepEqual(cards.map(c=>c.kind),['summary','summary','weather']);
  assert.match(html[0],/<strong>甲<\/strong> <code>\*代码\*<\/code> \{\{user\}\} &lt;script&gt;1&lt;\/script&gt; ```/);
  assert.doesNotMatch(html[1],/甲/);
  assert.match(html[1],/<p>乙<\/p>/);
  assert.match(html[2],/☂/);
});

test('行动仅连续且完整时提供按钮，按类别分离文本，不适用的选项禁用', () => {
  const choices = s => render(`<wave_options>${s}</wave_options>`).cards[0].html;
  const list = choices('1. **问路**：去渡口。2. **休息**：坐下。\\n3、其他：本场景不适用。');
  assert.equal(list.match(/<button /g).length,3);
  assert.match(list,/data-wave-action>去渡口。<\/span>/);
  assert.match(list,/data-wave-choice="2" disabled/);
  assert.match(choices('1\n**问路**：向前。\n2 **观望**：等一等。'),/data-wave-choice="1"/);
  for (const invalid of ['1. 甲\n3. 乙','1. **问路**：','1. 甲\n2.','未分项',''])
    assert.doesNotMatch(choices(invalid),/<button/);
});

test('历史附页按当前规则选择，旧正文和普通预设不补标签，普通规则仍限制长度', () => {
  const pages={before:['<wave_plan>布局</wave_plan>'],after:['<wave_summary>小记</wave_summary>']};
  assert.equal(waveBody('正文',undefined,rules),'正文');
  assert.equal(waveBody('正文',pages,[]),'正文');
  assert.equal(waveBody('正文',pages,rules.filter(r=>r.scriptName!=='plan')),'<content>正文</content>\n<wave_summary>小记</wave_summary>');
  const [plain]=displayRules({placement:[2],findRegex:'/a/g',replaceString:'b'.repeat(175001)});
  assert.equal(prepareRules([plain])[0],plain);
  assert.throws(()=>render('aa',[plain]),/替换结果过长/);
  assert.equal(render('<wave_summary>小记</wave_summary>'.repeat(33)).cards.length,33);
});

test('显示模板和附带脚本只留在本地，正文模型仍能收到附页条目开关', t => {
  const items=[{id:'wave-extra-options',enabled:true}];
  const preset={kind:'write',name:'试读',items,displayRules:rules,groups:[],exclusive:[],descriptions:{},plugins:[{enabled:false}]};
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>{
    assert.equal(key,'hmi.prompt-library');
    return JSON.stringify({list:[preset],active:{write:'试读'}});
  }}});
  t.after(()=>old ? Object.defineProperty(globalThis,'localStorage',old) : delete globalThis.localStorage);
  assert.deepEqual(selectedPresets().write,{kind:'write',name:'试读',items});
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayRules, applyDisplayRules, readerHelper } from '../public/js/display-rules.mjs';
import { parsePresets } from '../public/js/preset-import.mjs';

const rule = { placement: [2], scriptName: '驿报', findRegex: '/^报：(.*)$/gm', replaceString: '<b>$1</b>' };
const message = { id: 2, last: 2, user: '张长春', location: '瓜州', body: '报：到城' };

test('从预设只取 AI 输出显示规则，保留顺序和禁用状态，不导入脚本', () => {
  const [preset] = parsePresets({
    name: '试读', prompts: [{ identifier: 'main', content: '正文' }],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'main' }] }],
    extensions: {
      regex_scripts: [rule, {...rule, placement:[1]}, {...rule, promptOnly:true}, {...rule, disabled:true}],
      tavern_helper: { scripts: [{content:'不应导入'}] },
    },
  });
  assert.deepEqual(preset.displayRules.map(r=>r.disabled),[false,true]);
  assert(!JSON.stringify(preset).includes('不应导入'));
  assert.equal(applyDisplayRules({...message,rules:preset.displayRules}),'<b>到城</b>');
});

test('命名捕获、修剪、宏、深度和顺序只影响显示', () => {
  const rules=displayRules([
    {...rule,findRegex:'/报：(?<news>.*)/',replaceString:'{{user}}·$<news>（{{match}}）',trimStrings:['到'],maxDepth:0},
    {...rule,findRegex:'/张长春/',replaceString:'{{location}}·{{messageId}}'},
  ]);
  assert.equal(applyDisplayRules({...message,rules}),'瓜州·2·城（报：城）');
  assert.equal(applyDisplayRules({...message,id:1,rules}),message.body);
  assert.throws(()=>applyDisplayRules({...message,rules:displayRules({...rule,findRegex:'/[/'})}),/驿报/);
});

test('正文提取后的外壳只在匹配时生效，助手只读取当前正文', () => {
  const rules=displayRules({...rule,findRegex:'/<content>(.*?)<\\/content>/s',replaceString:'<p>$1</p>'});
  assert.equal(applyDisplayRules({...message,rules,contentOnly:true}),'<p>报：到城</p>');
  assert.equal(applyDisplayRules({...message,rules,contentOnly:false}),message.body);
  const helper=readerHelper(message.body,1,2);
  assert.equal(helper.getChatMessages(helper.getCurrentMessageId())[0].message,message.body);
  assert.deepEqual(helper.getChatMessages(-1),[]);
  assert.equal(applyDisplayRules({...message,body:'<%= getLastMessageId() %> <%= alert(1) %>',rules:[]}), '2 <%= alert(1) %>');
});

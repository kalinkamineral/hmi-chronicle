import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readPlugins, installHelper } from '../public/js/plugin-runtime.mjs';
import { parsePresets } from '../public/js/preset-import.mjs';
import { selectedPresets, selectedDisplay } from '../public/js/presets.mjs';

const script = {type:'script',id:'letter',name:'驿报',enabled:true,content:'HMI.text("正文")',
  button:{enabled:true,buttons:[{name:'读信',script:'HMI.open()'},{name:'密信',visible:false}]}};

test('预设中只读显式脚本，保留文件夹和旧按钮，导入后不自动执行', t=>{
  const data={prompts:[{identifier:'p',content:'叙事'}],prompt_order:[{order:[{identifier:'p'}]}],
    extensions:{tavern_helper:{scripts:[{type:'folder',name:'书信',scripts:[script]},{name:'非法',content:'foo'}]}}};
  const [p]=parsePresets(data,'测试');
  assert.equal(p.plugins.length,1);
  const [plugin]=p.plugins;
  assert.equal(plugin.folder,'书信 / ');
  assert.equal(plugin.enabled,false);
  assert.equal(plugin.buttons[0].script,'HMI.open()');
  assert.equal(plugin.buttons[1].visible,false);
  assert.throws(()=>readPlugins({type:'folder'}),/scripts/);
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>{
    assert.equal(key,'hmi.prompt-library');return JSON.stringify({list:[p],active:{write:p.name}});
  }}});
  assert.deepEqual(selectedDisplay().plugins,[]);
  plugin.enabled=true;
  assert.deepEqual(selectedDisplay().plugins,[plugin]);
  const payload=selectedPresets().write;
  assert.equal(payload.items[0].content,'叙事');
  assert.ok(!('plugins' in payload || 'displayRules' in payload));
  assert.ok(!JSON.stringify(payload).includes('HMI.'));
});

function helper(){
  const output=[];
  const ctx=vm.createContext({postMessage:m=>output.push(m),addEventListener(){}});
  ctx.self=ctx;
  const handle=vm.runInContext(`(${installHelper})`,ctx)({...readPlugins(script)[0],bodies:['甲','乙','丙']});
  return {ctx,handle,output};
}

test('正文编号、负索引、范围、角色及增删改通知',async()=>{
  const {ctx:c,handle}=helper();
  assert.equal(c.getChatMessages(-1)[0].message,'丙');
  assert.equal(c.getChatMessages('1-{{lastMessageId}}').length,2);
  assert.equal(c.getChatMessages(0,{role:'user'}).length,0);
  assert.equal(c.getChatMessages(0,{include_swipes:true})[0].swipes[0],'甲');
  const events=[];
  for(const key of ['MESSAGE_RECEIVED','MESSAGE_UPDATED','MESSAGE_DELETED'])c.eventOn(c.tavern_events[key],id=>events.push([key,id]));
  for(const bodies of [['甲','乙改'],['甲','乙改'],['甲','乙改','丁']])await handle({kind:'update',value:{bodies}});
  assert.deepEqual(events,[['MESSAGE_DELETED',2],['MESSAGE_UPDATED',1],['MESSAGE_RECEIVED',2]]);
});

test('动态按钮去重，历史楼层来源只在点击期间生效',async()=>{
  const {ctx:c,handle,output}=helper();
  c.appendInexistentScriptButtons([{name:'读信'},{name:'新信'}]);
  assert.equal(output.at(-1).value.length,3);
  c.eventOnce(c.getButtonEvent('新信'),()=>c.HMI.panel(c.getChatMessages(c.HMI.sourceId)[0].message));
  for(let i=0;i<2;i++)await handle({kind:'button',value:{id:0,name:'新信'}},new Map());
  assert.equal(c.HMI.sourceId,2);
  assert.deepEqual(output.filter(o=>o.kind==='panel').map(o=>o.value),['甲']);
});

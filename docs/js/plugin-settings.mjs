import { escapeHtml as esc } from './format.mjs?v=bf7a177f';
import { readPlugins } from './plugin-runtime.mjs?v=bf7a177f';

export function mergePlugins(target, incoming) {
  const list = [...(target.plugins || [])];
  for (const plugin of incoming) {
    const index = list.findIndex(old => old.id === plugin.id);
    if (index < 0) list.push(plugin);
    else if (confirm(`覆盖「${list[index].name}」？导入后需重新启用。`)) list[index] = plugin;
    else return false;
  }
  target.plugins = list;
  return true;
}

export function pluginSettings(el,{preset,lib,save,open}) {
  const target=preset||lib;
  el.innerHTML=`<details class="plugin-settings" ${open?'open':''}><summary></summary>
    <div class="prompt-item"><label><input type="checkbox" data-reader ${lib.readerOff?'':'checked'}>卷中笺 · 内置阅读助手</label>
    <button class="action-pill-btn" data-add>导入插件或脚本</button><input type="file" accept=".json,.js,.mjs" multiple hidden></div>
    <p>脚本跟随「${esc(preset?.name || '内置正文')}」。可选原预设、酒馆助手 JSON 或本地 JS，不改提示词。仅启用可信脚本，它能读取当前长卷的全部正文与草稿。</p>
    <div data-plugins></div>
    <small>每个启用的助手都有独立悬浮球。关闭正文渲染会暂停助手。内置助手随游戏更新，普通脚本需手动重新导入。</small>
  </details>`;
  const $=s=>el.querySelector(s);
  const status=el.closest('.prompt-panel').querySelector('.prompt-status');
  function draw(){
    const plugins=target.plugins || [];
    const count=plugins.filter(p=>p.enabled).length+Number(!lib.readerOff);
    $('summary').textContent=`酒馆助手 · ${lib.displayOff?'已暂停':count+' 个启用'}${plugins.length?' · 已导入 '+plugins.length+' 个':''}`;
    $('[data-plugins]').innerHTML=plugins.map((p,i)=>`<div class="helper-entry" data-plugin="${i}">
      <div class="prompt-item"><label><input type="checkbox" data-enable="${i}" ${p.enabled?'checked':''}>${esc(p.folder)}${esc(p.name)}</label>
      <button class="action-pill-btn" data-view="${i}">源码</button><button class="action-pill-btn" data-remove="${i}">移除</button></div>
      <pre hidden></pre></div>`).join('');
  }
  function change(msg){if(save(msg,true))draw();}
  el.parentElement.querySelector('[data-enabled]').addEventListener('change',draw);
  $('[data-reader]').onchange=e=>{lib.readerOff=!e.target.checked;change('卷中笺设置已更新');};
  $('[data-plugins]').onchange=e=>{
    const p=target.plugins[e.target.closest('[data-plugin]').dataset.plugin];
    const prompt = `启用「${p.name}」？\n该脚本会在选用此预设时读取当前存档的长卷正文、草稿、主角名和地点。只启用你信任的代码。`;
    if(e.target.checked && !confirm(prompt)){
      e.target.checked=false;return;
    }
    p.enabled=e.target.checked;
    change(!p.enabled ? '已停用' : lib.displayOff ? '已勾选，请在对话美化中启用正文渲染' : '已启用，点击悬浮球查看');
  };
  $('[data-plugins]').onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-view')){
      const p=target.plugins[b.dataset.view];
      const pre=b.closest('.helper-entry').querySelector('pre');
      pre.hidden=!pre.hidden;
      b.textContent=pre.hidden?'源码':'收起';
      pre.textContent=pre.hidden?'':[p.content,...p.buttons.filter(a=>a.script).map(a=>`// 按钮：${a.name}\n${a.script}`)].join('\n\n');
    }else if(confirm('从当前预设移除这个助手？')){
      target.plugins.splice(Number(b.dataset.remove),1);change('已移除助手');
    }
  };
  const file=$('input[type=file]');
  $('[data-add]').onclick=()=>file.click();
  file.onchange=async()=>{
    try{
      const incoming=[];
      for(const f of file.files){
        if(f.size>8*1024*1024)throw Error('单个文件超过 8 MiB');
        const source=(await f.text()).replace(/^\uFEFF/,'');
        const data=/\.m?js$/i.test(f.name)?{type:'script',name:f.name,content:source}:JSON.parse(source);
        const rows=readPlugins(data);
        if(!rows.length)throw Error(`${f.name} 没有酒馆助手脚本`);
        incoming.push(...rows);
      }
      if (!mergePlugins(target, incoming)) return;
      change(`已导入 ${incoming.length} 个脚本，请检查源码后按需启用`);
    }catch(error){status.textContent='导入脚本失败：'+error.message;}
    finally{file.value='';}
  };
  draw();
}

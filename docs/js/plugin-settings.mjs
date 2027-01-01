import { escapeHtml as esc } from './format.mjs?v=2febc390';
import { readPlugins } from './plugin-runtime.mjs?v=2febc390';

export function pluginSettings(el,{preset,lib,save,open}) {
  const target=preset||lib;
  el.innerHTML=`<details class="plugin-settings" ${open?'open':''}><summary></summary>
    <div class="prompt-item"><label><input type="checkbox" data-reader ${lib.readerOff?'':'checked'}>卷中笺 · 内置阅读助手</label>
    <button class="action-pill-btn" data-add>导入脚本</button><input type="file" accept=".json,.js,.mjs" multiple hidden></div>
    <p>脚本跟随「${esc(preset?.name || '内置正文')}」。可选原预设、酒馆助手 JSON 或本地 JS，不改提示词。仅启用可信脚本，它能读取当前长卷的全部正文与草稿。</p>
    <div data-plugins></div>
    <small>每个已启用的助手都有独立悬浮球。拖动点阵移动整栏。关闭正文渲染也会暂停助手。</small>
  </details>`;
  const $=s=>el.querySelector(s);
  const status=el.closest('.prompt-panel').querySelector('.prompt-status');
  function draw(){
    const plugins=target.plugins || [];
    const count=plugins.filter(p=>p.enabled).length+Number(!lib.readerOff);
    $('summary').textContent=`正文助手 · ${lib.displayOff?'已暂停':count+' 个启用'}${plugins.length?' · 已导入 '+plugins.length+' 个':''}`;
    $('[data-plugins]').innerHTML=plugins.map((p,i)=>`<div class="helper-entry">
      <div class="prompt-item"><label><input type="checkbox" data-enable="${i}" ${p.enabled?'checked':''}>${esc(p.folder)}${esc(p.name)}</label>
      <button class="action-pill-btn" data-view="${i}">源码</button><button class="action-pill-btn" data-remove="${i}">移除</button></div>
      <pre hidden></pre></div>`).join('');
  }
  function change(msg){if(save(msg,true))draw();}
  el.parentElement.querySelector('[data-enabled]').addEventListener('change',draw);
  $('[data-reader]').onchange=e=>{lib.readerOff=!e.target.checked;change('卷中笺设置已更新');};
  $('[data-plugins]').onchange=e=>{
    const p=target.plugins[e.target.dataset.enable];
    if(e.target.checked && !confirm(`启用「${p.name}」？\n该脚本会在选用此预设时读取当前存档的长卷正文、草稿、主角名和地点。只启用你信任的代码。`)){
      e.target.checked=false;return;
    }
    p.enabled=e.target.checked;
    change(p.enabled?'已启用，点击悬浮球查看':'已停用');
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
      const list=[...(target.plugins||[])];
      for(const p of incoming){
        const i=list.findIndex(x=>x.id===p.id);
        if(i<0)list.push(p);
        else if(confirm(`覆盖「${list[i].name}」？新脚本需重新启用。`))list[i]=p;
        else return;
      }
      target.plugins=list;change(`已导入 ${incoming.length} 个脚本，请检查源码后按需启用`);
    }catch(error){status.textContent='导入脚本失败：'+error.message;}
    finally{file.value='';}
  };
  draw();
}

import { runPlugin } from './plugin-runtime.mjs?v=bf7a177f';
import { card } from './message-display.mjs?v=bf7a177f';

// The built-in reading companion uses the same event and rendering bridge as an imported script.
function readingCompanion() {
  let page=getLastMessageId(), pinned=false;
  function draw() {
    const message=getChatMessages(page)[0]?.message;
    if (!message) {
      HMI.panel('<p>长卷尚未启笔。首篇正文写成后，可在这里翻阅摘句、统计字数或挂上页签。</p>');
      HMI.annotate('');
      replaceScriptButtons([]);
      return;
    }
    const text=message.replace(/<style[^>]*>[\s\S]*?<\/style>|<[^>]+>|```html|```/gi,'').trim();
    const count=text.replace(/\s/g,'').length;
    const excerpt=HMI.escape(text.slice(0,142))+(text.length>142?'…':'');
    const last=getLastMessageId();
    HMI.panel(`<style>section{padding:14px;background:#80612310;border-block:1px solid #af874c66}small{color:#b18848;letter-spacing:.1em}p{margin:.65em 0;white-space:pre-line}</style>
      <section><small>第 ${page+1} / ${last+1} 篇　·　${count} 字</small><p>${excerpt}</p></section>`);
    replaceScriptButtons([{name:'上一篇',visible:page>0},{name:'下一篇',visible:page<last},
      {name:pinned?'收起页签':'挂上页签',visible:page===last}]);
    HMI.annotate(pinned && page===last ? `<style>button{cursor:pointer;color:inherit;background:transparent;border:0;border-left:3px solid #bc9146;padding:4px 12px;font:inherit;font-size:13px}</style><button data-hmi-button="翻阅">卷中笺　·　第 ${page+1} 篇　${count} 字　›</button>` : '');
  }
  eventOn(getButtonEvent('上一篇'),()=>{page--;draw();});
  eventOn(getButtonEvent('下一篇'),()=>{page++;draw();});
  for(const name of ['挂上页签','收起页签'])eventOn(getButtonEvent(name),()=>{pinned=!pinned;draw();});
  eventOn(getButtonEvent('翻阅'),()=>HMI.open());
  eventOn('hmi:change',()=>{page=getLastMessageId();draw();});
  draw();
}
const companion={name:'卷中笺',id:'hmi-reader',glyph:'笺',content:`(${readingCompanion})();`,buttons:[]};

function drag(node,handle) {
  handle.onpointerdown=e=>{
    if(e.button!==0 || e.target.closest('button'))return;
    const rect=node.getBoundingClientRect();
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove=ev=>{
      node.style.left=Math.max(0,Math.min(innerWidth-node.offsetWidth,rect.left+ev.clientX-e.clientX))+'px';
      node.style.top=Math.max(0,Math.min(innerHeight-node.offsetHeight,rect.top+ev.clientY-e.clientY))+'px';
      node.style.right='auto';
      node.style.bottom='auto';
    };
    handle.onlostpointercapture=()=>{handle.onpointermove=null;};
  };
}

export function createPluginDock(stream, manage, notify) {
  const screen=document.getElementById('screen-main');
  const appRoot=document.getElementById('app-root');
  const dock=document.createElement('aside');
  dock.className='helper-dock';
  dock.setAttribute('aria-label','正文助手');
  dock.innerHTML='<div title="拖动助手栏" class="helper-grip">⠿</div><div class="helper-seals"></div>';
  const seals=dock.lastElementChild;
  drag(dock,dock.firstElementChild);
  dock.hidden=true;
  function syncDockPlacement(){
    const isMobile=appRoot?.getAttribute('data-ui-mode')==='mobile';
    const slot=!isMobile ? document.getElementById('ck-right-dock-helpers') : null;
    if(slot){
      dock.style.left=dock.style.right=dock.style.top=dock.style.bottom='';
      dock.classList.add('is-docked');
      if(dock.parentElement!==slot)slot.append(dock);
    }else{
      dock.classList.remove('is-docked');
      if(dock.parentElement!==screen)screen.append(dock);
    }
  }
  syncDockPlacement();
  if(appRoot){
    new MutationObserver(syncDockPlacement).observe(appRoot,{attributes:true,attributeFilter:['data-ui-mode']});
  }
  // 笔砚会随回执、推进选项和生成进度变高，助手停在在场人物栏上方。
  const desk = document.getElementById('quill-desk');
  const cast = document.getElementById('scene-cast-bar');
  const layout = new ResizeObserver(() => {
    dock.style.setProperty('--writing-height', `${desk.offsetHeight + cast.offsetHeight}px`);
  });
  layout.observe(desk);
  layout.observe(cast);
  let current, active, config, chat, snapshot;
  const scripts=[];
  function resetPosition(node){node.style.left=node.style.right=node.style.top=node.style.bottom='';}
  window.addEventListener('resize',()=>{resetPosition(dock);syncDockPlacement();for(const s of scripts)resetPosition(s.panel);});
  function close(){
    if (!active)return;
    active.dismiss?.();
    active.panel.hidden=true;
    active.orb.setAttribute('aria-expanded','false');
    active=null;
  }
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape' && active && active.panel.getClientRects().length && !document.querySelector('dialog[open],.hud-more[open],.prompt-panel,#modal-backdrop:not(.hidden)')){
      e.stopImmediatePropagation();const orb=active.orb;close();orb.focus();
    }
  },true);
  function orbFor(name,glyph){
    const orb=document.createElement('button');
    orb.className='helper-orb';orb.type='button';orb.title=name;
    orb.setAttribute('aria-label',name);
    orb.textContent=glyph || [...name][0];
    seals.append(orb);
    return orb;
  }
  // A rendered message can only invoke an already visible button on an enabled script.
  stream.addEventListener('hmi:script-button',e=>{
    const {script,name}=e.detail;
    const item=scripts.find(s=>s.plugin.id===script) || scripts.find(s=>s.plugin.name===script);
    const button=item && [...item.panel.querySelectorAll('footer button')].find(b=>b.textContent===name);
    const host=e.target.closest('[data-prose]');
    host.querySelector('.helper-hint')?.remove();
    if(!button){
      const hint=document.createElement('small');hint.className='helper-hint';
      hint.textContent='没有可用的助手按钮，请在「助手与美化 → 酒馆助手」检查脚本和按钮。';
      host.append(hint);return;
    }
    item.open();
    item.runner.send('button',{name,id:Number(host.dataset.prose)});
  });
  function mount(plugin) {
    const orb=orbFor(plugin.name,plugin.glyph);
    orb.setAttribute('aria-expanded','false');
    const panel=document.createElement('section');
    panel.hidden=true;panel.className='helper-panel';panel.setAttribute('role','dialog');panel.setAttribute('aria-label',plugin.name);
    panel.innerHTML=`<header><strong></strong><button class="action-pill-btn" data-settings>管理</button><button class="action-pill-btn" data-close>收起</button></header>
      <div class="helper-scroll"><div class="helper-output"></div><p role="status"></p></div><footer></footer>`;
    screen.append(panel);
    const $=s=>panel.querySelector(s);
    $('strong').textContent=plugin.name;
    drag(panel,$('header'));
    const output=$('.helper-output'),status=$('[role=status]');
    const item={orb,panel,plugin,close,manage,chatId:chat,presetName:config.presetName};scripts.push(item);
    let note='',html='',slot;
    const latest=()=>({body:snapshot.bodies.at(-1) || '',id:snapshot.bodies.length-1,last:snapshot.bodies.length-1});
    const press=label=>item.runner.send('button',{name:label,id:snapshot.bodies.length-1});
    item.attach=()=>{
      slot?.remove();
      const target=stream.querySelector(`[data-prose="${snapshot.bodies.length-1}"]`);
      if(!target || !note)return;
      slot=document.createElement('div');slot.className='helper-note';slot.setAttribute('aria-label',plugin.name);
      target.after(slot);card(slot,note,latest(),press);
    };
    function paint(){
      output.replaceChildren();
      if(html)card(output,html,latest(),press);
      else if(!status.textContent)output.textContent=$('footer').childElementCount?'选择下方操作。':'脚本已加载，等待正文或按钮事件。';
    }
    function open(){
      if(active===item)return;
      close();active=item;panel.hidden=false;orb.setAttribute('aria-expanded','true');
      orb.classList.remove('unread');
      paint();
      item.runner.send('open');
    }
    item.open=open;
    orb.onclick=()=>active===item?close():open();
    $('[data-close]').onclick=close;
    $('[data-settings]').onclick=()=>{close();manage(true);};
    function buttons(rows){
      $('footer').replaceChildren();
      for(const row of rows.filter(r=>r.visible!==false)){
        const b=document.createElement('button');b.className='action-pill-btn';b.textContent=row.name;
        b.onclick=()=>press(row.name);$('footer').append(b);
      }
    }
    buttons(plugin.buttons);
    item.runner=runPlugin(plugin,snapshot,(kind,value)=>{
      if(kind==='buttons'){buttons(value);if(!panel.hidden && !html)paint();}
      if(kind==='panel'){html=value;if(!panel.hidden)paint();}
      if(kind==='note'){note=value;item.attach();}
      if(kind==='open')open();
      if(kind==='close' && active===item)close();
      if(kind==='error' || kind==='text'){
        status.textContent=kind==='error'?`脚本已停止：${value}`:value;
        if(kind==='error'){buttons([]);html='';slot?.remove();note='';orb.classList.add('failed');}
        if(panel.hidden)orb.classList.add('unread');else if(!html)paint();
      }
    });
    item.resetNote=()=>{note='';};
    item.dispose=()=>{item.runner.stop();slot?.remove();panel.remove();};
  }
  function clear(){
    dock.hidden=true;close();for(const item of scripts)item.dispose();scripts.length=0;seals.replaceChildren();config=null;
  }
  function sync(){
    if(!current || screen.classList.contains('hidden')){clear();return;}
    const {display,saveKey,bodies,user,location}=current;
    const next={bodies,user,location,chatId:saveKey,presetName:display.presetName};
    const {presetName,plugins,enabled,reader}=display;
    const changed=!config || chat!==saveKey || presetName!==config.presetName || enabled!==config.enabled || reader!==config.reader ||
      plugins.length!==config.plugins.length || plugins.some((p,i)=>{
        const old=config.plugins[i];return p.id!==old.id || p.name!==old.name || p.content!==old.content || p.instance!==old.instance ||
          JSON.stringify(p.buttons)!==JSON.stringify(old.buttons);
      });
    if(changed){
      clear();
      chat=saveKey;config=display;snapshot=next;
      if(presetName){const orb=orbFor(presetName+' · 预设控制台','调');orb.onclick=()=>{close();manage(false);};}
      if(enabled){if(reader)mount(companion);plugins.forEach(mount);}
      dock.hidden=!seals.childElementCount;
      syncDockPlacement();
      if(!dock.classList.contains('is-docked') && dock.style.top) dock.style.top=Math.max(0,Math.min(innerHeight-dock.offsetHeight,dock.offsetTop))+'px';
      return;
    }
    const dirty=next.user!==snapshot.user || next.location!==snapshot.location || next.bodies.length!==snapshot.bodies.length ||
      next.bodies.some((body,i)=>body!==snapshot.bodies[i]);
    const changedMessage=next.bodies.length!==snapshot.bodies.length||next.bodies.at(-1)!==snapshot.bodies.at(-1);
    snapshot=next;
    for(const item of scripts){
      if(changedMessage)item.resetNote();
      if(dirty)item.runner.send('update',next);
      item.attach();
    }
  }
  new MutationObserver(sync).observe(screen,{attributes:true,attributeFilter:['class']});
  return {
    sync(data) { current=data; sync(); },
    watchWrite(controller, type, replacing) {
      const listeners=scripts.filter(item=>item.runner && item.plugin!==companion);
      const id=crypto.randomUUID();
      const send=(kind,value)=>{for(const item of listeners)item.runner.send(kind,value);};
      send('generation',{id,type});
      let previous='', last=-Infinity;
      function preview(text, final=false) {
        if(!listeners.length || !text || text===previous || (!final && performance.now()-last<100))return;
        const delta=text.startsWith(previous)?text.slice(previous.length):text;
        send('stream',{id,text,delta});
        previous=text;last=performance.now();
      }
      return {
        chunk() {}, preview,
        finish(text) {
          if (text===undefined) return send('stopped');
          if (!listeners.length) return;
          const bodies=replacing?snapshot.bodies.slice(0,-1):[...snapshot.bodies];
          bodies.push(text);
          send('update',{...snapshot,bodies,type});
          send('ended',{id,text});
        },
      };
    },
  };
}

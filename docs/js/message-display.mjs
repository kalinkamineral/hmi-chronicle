import { renderSafeParagraphs } from './format.mjs?v=48ba2c5d';
import { applyDisplayRules, readerHelper } from './display-rules.mjs?v=48ba2c5d';

// 这里的代码只在无同源权限的 srcdoc 内运行。仅这段内置脚本有 CSP nonce。
function mountCard(html, helper) {
  const root = document.querySelector('main');
  window.TavernHelper = Object.freeze(helper);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tags = new Set('style article section header footer main nav aside div span p small h1 h2 h3 h4 h5 h6 strong em b i s u ins del mark br hr pre code blockquote details summary ul ol li dl dt dd table thead tbody tr th td tfoot caption figure figcaption time ruby rt rp sub sup img progress meter label input button'.split(' '));
  const attrs = new Set('class id style title lang dir open type checked for colspan rowspan alt width height value max min role'.split(' '));
  for(const node of doc.querySelectorAll('head *,body *')) {
    if (!tags.has(node.localName) || node.namespaceURI!=='http://www.w3.org/1999/xhtml') {
      if (['script','iframe','object','template','svg','math','noscript','title'].includes(node.localName)) node.remove();
      else node.replaceWith(...node.childNodes);
      continue;
    }
    for (const attr of [...node.attributes]) {
      if (attrs.has(attr.name) || /^(data|aria)-/.test(attr.name)) continue;
      if (node.localName==='img' && attr.name==='src' && /^data:image\/(png|jpeg|gif|webp);base64,/i.test(attr.value)) continue;
      node.removeAttribute(attr.name);
    }
    if (node.localName==='input' && !['checkbox','radio'].includes(node.type)) node.remove();
    if (node.hasAttribute('data-message-id')) node.textContent=helper.getCurrentMessageId();
    if (node.hasAttribute('data-message-body')) node.textContent=helper.getChatMessages(helper.getCurrentMessageId())[0].message;
  }
  root.append(...doc.head.querySelectorAll('style'),...doc.body.childNodes);
  root.addEventListener('click',e=>{
    const action=e.target.closest('button[data-hmi-button]');
    if(action && e.isTrusted)parent.postMessage({kind:'hmi:card-action',name:action.dataset.hmiButton,script:action.dataset.hmiScript},'*');
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape')parent.postMessage({kind:'hmi:card-escape'},'*');});
  const report = () => parent.postMessage({kind:'hmi:card-height', height:Math.ceil(root.getBoundingClientRect().height), empty:!root.innerText.trim()&&!root.querySelector('img,progress,meter')}, '*');
  new ResizeObserver(report).observe(root);
  report();
}

const frames = new WeakMap();
if (typeof window !== 'undefined') window.addEventListener('message', e=>{
  if(e.origin!=='null')return;
  const frame=frames.get(e.source);
  if(!frame?.isConnected)return;
  if(e.data?.kind==='hmi:card-action') {
    if(frame.onPluginButton)return frame.onPluginButton(e.data.name);
    if(e.data.script)frame.dispatchEvent(new CustomEvent('hmi:script-button',{bubbles:true,detail:e.data}));
    return;
  }
  if(e.data?.kind==='hmi:card-escape')return frame.closest('.helper-panel')?.querySelector('[data-close]').click();
  if(e.data?.kind!=='hmi:card-height')return;
  if(e.data.empty) {
    frame.replaceWith(document.createTextNode('没有可显示的内容，请查看原文。'));
    return;
  }
  const stream=frame.closest('.folio-stream');
  const atBottom=stream && stream.scrollHeight-stream.scrollTop-stream.clientHeight<8;
  frame.style.height=Math.max(26,Math.min(e.data.height+2,1800))+'px';
  if(atBottom)stream.scrollTop=stream.scrollHeight;
});

export function card(target,html,{body,id,last},onPluginButton) {
  const frame=document.createElement('iframe');
  frame.title=onPluginButton?'助手内容':'正文美化';
  frame.onPluginButton=onPluginButton;
  frame.className='display-frame';
  frame.setAttribute('sandbox','allow-scripts');
  frame.style.height='28px';
  frame.referrerPolicy='no-referrer';
  const nonce=crypto.randomUUID();
  const css=getComputedStyle(target);
  const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');
  frame.srcdoc=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <style>body{margin:0;color:${css.getPropertyValue('--text-main')};font:16px/1.85 ${css.getPropertyValue('--font-main')};overflow-wrap:anywhere}main{display:flow-root}img{max-width:100%}summary{cursor:pointer}button{font:inherit;cursor:pointer;color:inherit;background:#a77b3220;border:1px solid #aa874e99;border-radius:4px;padding:3px 10px}pre{white-space:pre-wrap}p{margin:0 0 .7em}</style></head>
    <body><main></main><script nonce="${nonce}">(${mountCard})(${json(html)},(${readerHelper})(${json(body)},${id},${last}));</script></body></html>`;
  target.append(frame);
  frames.set(frame.contentWindow,frame);
}

const isRich = /```html\b|<\/?(?:html|style|section|article|header|footer|main|details|summary|table|div|span|img|br|hr|pre|p|b|i|u|s|strong|em|mark|ruby|small|h[1-6]|ul|ol|blockquote|progress|meter|button)\b|\*\*[^*]+\*\*|<%[=-]|\{\{(?:user|char|location|messageId|lastMessageId)\}\}/i;
function present(target,text,context) {
  // 围栏外仍为纯文本，允许一条正文内穿插多张 HTML 卡片。
  const parts=text.split(/```html\s*([\s\S]*?)```/gi);
  for(const [i,part] of parts.entries()) {
    if(!part.trim())continue;
    if(i%2 || (parts.length===1 && /<[a-z][^>]*>/i.test(part) && isRich.test(part)))card(target,part,context);
    else target.insertAdjacentHTML('beforeend',renderSafeParagraphs(part).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>'));
  }
}

export function displayMessage(host,context,preview=false) {
  const {body,rules}=context;
  const raw=()=>{host.innerHTML=renderSafeParagraphs(body);};
  const result=({text,error})=>{
    if(!host.isConnected)return;
    if(error){raw();const note=document.createElement('small');note.textContent=`美化失败，已显示原文：${error}`;host.prepend(note);return;}
    if(!preview && text===body && !isRich.test(text))return;
    const toggle=document.createElement('button');toggle.type='button';toggle.className='action-pill-btn display-switch';
    const out=document.createElement('div');host.replaceChildren(toggle,out);
    let source=false;
    const paint=()=>{
      toggle.textContent=source?'返回美化':'原文';out.replaceChildren();
      if(source) {const pre=document.createElement('pre');pre.className='display-source';pre.textContent=body;out.append(pre);}
      else if(!text.trim())out.textContent='显示规则已隐藏本条正文。';
      else present(out,text,context);
    };
    toggle.onclick=()=>{source=!source;paint();};paint();
  };
  if(!rules.length) {
    try { result({text:applyDisplayRules(context)}); }
    catch (error) {result({error:error.message});}
    return;
  }
  const worker=new Worker(new URL('./display-worker.mjs?v=48ba2c5d',import.meta.url),{type:'module'});
  const done=data=>{clearTimeout(timer);worker.terminate();result(data);};
  const timer=setTimeout(()=>done({error:'正则执行超时，请检查显示规则'}),1200);
  worker.onmessage=e=>done(e.data);
  worker.onerror=e=>done({error:e.message});
  worker.postMessage(context);
  return ()=>{clearTimeout(timer);worker.terminate();};
}

// 不为长历史逐条启动渲染；仅处理即将进入视窗的完整消息，流式正文仍按帧更新纯文本。
export function bindMessages(root,bodies,{user,location},display) {
  if(!bodies.length)return;
  const rules=display.rules.filter(r=>!r.disabled);
  const cancel=[];
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting) {
      const host=entry.target;
      observer.unobserve(host);
      const id=Number(host.dataset.prose);
      const stop=displayMessage(host,{body:bodies[id],id,last:bodies.length-1,user,location,rules,contentOnly:display.contentOnly});
      if(stop)cancel.push(stop);
    }
  },{root,rootMargin:'160px'});
  for(const [id,host] of [...root.querySelectorAll('[data-prose]')].entries()) {
    const rawIdx = host.dataset.prose;
    const bodyId = rawIdx !== '' && rawIdx !== undefined && Number.isInteger(Number(rawIdx)) ? Number(rawIdx) : id;
    if (bodyId < 0 || bodyId >= bodies.length) continue;
    host.dataset.prose = bodyId;
    host.innerHTML = renderSafeParagraphs(bodies[bodyId]);
    if (display.enabled && (rules.length || isRich.test(bodies[bodyId]))) observer.observe(host);
  }
  return ()=>{observer.disconnect();cancel.forEach(stop=>stop());};
}

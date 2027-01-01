// A preset may contain folders and standalone exports. Imported code is inert until the user opts in.
export function readPlugins(data) {
  const rows = Array.isArray(data) ? data : ['script','folder'].includes(data?.type) ? [data] : data?.extensions?.tavern_helper?.scripts ?? data?.scripts ?? [];
  if (!Array.isArray(rows)) throw Error('助手脚本列表格式不正确');
  const plugins = [];
  function visit(row, folder = '') {
    if (row?.type === 'folder') {
      if (!Array.isArray(row.scripts)) throw Error('脚本文件夹缺少 scripts');
      for (const child of row.scripts) visit(child, folder + row.name + ' / ');
      return;
    }
    if (row?.type !== 'script') return;
    if (typeof row.name !== 'string' || !row.name.trim() || typeof row.content !== 'string' || !row.content.trim())
      throw Error('酒馆助手脚本缺少名称或代码');
    const buttons = row.button?.enabled === false ? [] : row.button?.buttons ?? [];
    if (!Array.isArray(buttons) || buttons.length>40 || !buttons.every(b => typeof b?.name === 'string' && b.name.trim() && b.name.length<=100))
      throw Error(`按钮格式不正确：${row.name}`);
    if (row.data != null && (typeof row.data !== 'object' || Array.isArray(row.data)))
      throw Error(`脚本变量必须是对象：${row.name}`);
    plugins.push({
      instance:crypto.randomUUID(), info: typeof row.info === 'string' ? row.info : '', data: row.data ?? {},
      id: String(row.id || folder + row.name), name: row.name.trim(), folder,
      content: row.content, enabled: false,
      buttons: buttons.map(b => ({name:b.name, visible:b.visible !== false, script:typeof b.script === 'string' ? b.script : ''})),
    });
  }
  rows.forEach(row => visit(row));
  return plugins;
}

// Runs inside a dedicated Worker, not on the page or inside the rendered HTML.
export function installHelper({ name, id, buttons, bodies, user, location, chatId, presetName, info = '', data = {}, variables = {} }) {
  const send = (kind, value) => postMessage({kind, value});
  const events = new Map();
  const tavern_events = {
    MESSAGE_RECEIVED:'message_received', MESSAGE_UPDATED:'message_updated', MESSAGE_DELETED:'message_deleted',
    CHAT_CHANGED:'chat_id_changed', CHARACTER_MESSAGE_RENDERED:'character_message_rendered', APP_READY:'app_ready',
    GENERATION_STARTED:'generation_started', GENERATION_AFTER_COMMANDS:'GENERATION_AFTER_COMMANDS',
    GENERATION_STOPPED:'generation_stopped', GENERATION_ENDED:'generation_ended', STREAM_TOKEN_RECEIVED:'stream_token_received',
  };
  function eventOn(key, fn) {
    if (!events.has(key)) events.set(key, new Set());
    events.get(key).add(fn);
    return {stop:()=>events.get(key)?.delete(fn)};
  }
  const iframe_events = {
    GENERATION_STARTED:'js_generation_started', GENERATION_ENDED:'js_generation_ended',
    STREAM_TOKEN_RECEIVED_FULLY:'js_stream_token_received_fully',
    STREAM_TOKEN_RECEIVED_INCREMENTALLY:'js_stream_token_received_incrementally',
  };
  function orderListener(first, key, fn) {
    const listeners = events.get(key) || new Set();
    listeners.delete(fn);
    events.set(key, new Set(first ? [fn,...listeners] : [...listeners,fn]));
    return {stop:()=>events.get(key)?.delete(fn)};
  }
  function eventOnce(key, fn) {
    const handle = eventOn(key, (...args)=>{handle.stop();return fn(...args);});
    return handle;
  }
  async function eventEmit(key, ...args) {
    for (const fn of [...(events.get(key) || [])]) await fn(...args);
  }
  const getLastMessageId = () => bodies.length - 1;
  const getButtonEvent = label => `button:${label}`;
  const getScriptButtons = () => buttons.map(({name,visible}) => ({name,visible}));
  function replaceScriptButtons(next) {
    if(!Array.isArray(next) || !next.every(b=>typeof b.name==='string')) throw Error('助手按钮格式错误');
    buttons = next.map(b=>({name:b.name,visible:b.visible!==false}));
    send('buttons', getScriptButtons());
  }
  function updateScriptButtonsWith(fn) {
    const apply = list => {replaceScriptButtons(list);return getScriptButtons();};
    const result = fn(getScriptButtons());
    return result instanceof Promise ? result.then(apply) : apply(result);
  }
  // Private to this installation. The page chooses every storage key, never the script.
  const clone = value => JSON.parse(JSON.stringify(value));
  const tables = {global:{}, preset:{}, script:data, chat:{}, message:{}, ...variables};
  function table({type='chat', script_id, message_id='latest'}={}) {
    if (!Object.hasOwn(tables,type)) throw Error(`不支持的变量范围：${type}`);
    if (type==='script' && script_id!==undefined && script_id!==id) throw Error('只能访问当前脚本的变量');
    if (type!=='message') return [tables,type];
    const n = message_id==='latest' ? -1 : message_id;
    if (!Number.isInteger(n) || n < -bodies.length || n >= bodies.length) throw Error(`无效的消息楼层：${message_id}`);
    return [tables.message,n<0 ? bodies.length+n : n];
  }
  function getVariables(options) {
    const [target,key]=table(options);
    return clone(target[key] ?? {});
  }
  function persist(scope) { send('variables',{scope, json:JSON.stringify(tables[scope])}); }
  function replaceVariables(value,options) {
    const [target,key]=table(options);
    const next=clone(value);
    if (!next || typeof next!=='object' || Array.isArray(next)) throw Error('助手变量表必须是 JSON 对象');
    target[key]=next;
    persist(options?.type ?? 'chat');
  }
  function updateVariablesWith(fn,options) {
    const apply=value=>{replaceVariables(value,options);return getVariables(options);};
    const result=fn(getVariables(options));
    return typeof result?.then==='function' ? result.then(apply) : apply(result);
  }
  function merge(target,source,overwrite=true) {
    for (const [key,value] of Object.entries(source)) {
      if (['__proto__','prototype','constructor'].includes(key)) throw Error(`变量名不受支持：${key}`);
      if (!Object.hasOwn(target,key)) target[key]=clone(value);
      else if (target[key] && value && typeof target[key]==='object' && typeof value==='object' && Array.isArray(value)===Array.isArray(target[key])) merge(target[key],value,overwrite);
      else if (overwrite) target[key]=clone(value);
    }
    return target;
  }
  function deleteVariable(path,options) {
    const copy=getVariables(options), parts=path.replace(/\[(\d+)\]/g,'.$1').split('.');
    const key=parts.pop();
    const parent=parts.reduce((obj,k)=>obj && Object.hasOwn(obj,k) ? obj[k] : undefined,copy);
    const deleted=!!parent && typeof parent==='object' && Object.hasOwn(parent,key) && delete parent[key];
    if (deleted) replaceVariables(copy,options);
    return {variables:copy,delete_occurred:deleted};
  }
  function getAllVariables() {
    const all=[tables.global,tables.preset,tables.script,tables.chat];
    for (const [index,vars] of Object.entries(tables.message)) if (+index<bodies.length) all.push(vars);
    return all.reduce((out,vars)=>merge(out,vars),{});
  }
  function getChatMessages(range, opts={}) {
    if ((opts.role && !['all','assistant'].includes(opts.role)) || opts.hide_state==='hidden') return [];
    const m = /^(-?\d+)(?:-(-?\d+))?$/.exec(String(range).replaceAll('{{lastMessageId}}',getLastMessageId()));
    if (!m) throw Error(`无法识别楼层范围：${range}`);
    const index = n => +n < 0 ? bodies.length + +n : +n;
    const start = Math.max(0,index(m[1])), end = Math.min(getLastMessageId(),index(m[2] ?? m[1]));
    if (end < start) return [];
    return bodies.slice(start,end+1).map((message,i)=>({message_id:start+i, name:'叙事者',role:'assistant',is_hidden:false,
      ...(opts.include_swipes ? {swipe_id:0,swipes:[message],swipes_data:[clone(tables.message[start+i] ?? {})],swipes_info:[{}]} : {message,data:clone(tables.message[start+i] ?? {}),extra:{}})}));
  }
  let sourceId;
  const HMI = {
    get sourceId(){return sourceId ?? getLastMessageId();},
    get user(){return user;}, get location(){return location;},
    panel: html => send('panel',String(html)),
    annotate: html => send('note',String(html)),
    open: () => send('open'), close: () => send('close'),
    text: text => send('text',String(text)),
    escape: text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;'),
  };
  function substitudeMacros(text) {
    const values={user,char:'叙事者',location,messageid:HMI.sourceId,lastmessageid:getLastMessageId(),lastmessage:bodies.at(-1) || ''};
    return text.replace(/\{\{(user|char|location|messageId|lastMessageId|lastMessage)\}\}/gi,(_,key)=>values[key.toLowerCase()]);
  }
  const helper = {getLastMessageId,getCurrentMessageId:()=>HMI.sourceId,getChatMessages,substitudeMacros,
    getVariables,getAllVariables,replaceVariables,updateVariablesWith,deleteVariable,
    insertOrAssignVariables:(v,opts)=>updateVariablesWith(t=>merge(t,v),opts),
    insertVariables:(v,opts)=>updateVariablesWith(t=>merge(t,v,false),opts),
    getLoadedPresetName:()=>presetName || '内置正文',getScriptInfo:()=>info,getScriptWorldbookName:()=>null,
    eventMakeFirst:orderListener.bind(null,true),eventMakeLast:orderListener.bind(null,false),eventEmitAndWait:eventEmit,
    eventClearListener:fn=>{for(const listeners of events.values())listeners.delete(fn);},
    getScriptId:()=>id,getScriptName:()=>name, getButtonEvent,getScriptButtons,replaceScriptButtons,updateScriptButtonsWith,
    appendInexistentScriptButtons: more => replaceScriptButtons([...buttons,...more.filter(b=>!buttons.some(x=>x.name===b.name))]),
    eventOn,eventOnce,eventEmit,eventOnButton:(label,fn)=>eventOn(getButtonEvent(label),fn),
    eventRemoveListener:(key,fn)=>events.get(key)?.delete(fn),eventClearEvent:key=>events.delete(key),eventClearAll:()=>events.clear(),
  };
  const notify = (msg,title) => HMI.text([title,msg].filter(Boolean).join(' · '));
  const context = {
    get name1(){return user;}, name2:'叙事者', chatId, getCurrentChatId:()=>chatId,
    get chat(){return bodies.map((mes,i)=>({name:'叙事者',is_user:false,is_system:false,mes,extra:{},swipe_id:0,swipes:[mes],variables:[clone(tables.message[i] ?? {})]}));},
    get chatMetadata(){return {variables:getVariables({type:'chat'})};},
    eventTypes:tavern_events,eventSource:{on:eventOn,once:eventOnce,emit:eventEmit,emitAndWait:eventEmit,
      makeFirst:helper.eventMakeFirst,makeLast:helper.eventMakeLast,removeListener:helper.eventRemoveListener},
    getContext:()=>context,
  };
  Object.assign(self, helper, {window:self, TavernHelper:helper, HMI, tavern_events, iframe_events, SillyTavern:context,
    toastr:{info:notify,success:notify,warning:notify,error:notify}, alert:notify,
    $:fn=>{if(typeof fn!=='function')throw Error('不支持 jQuery DOM 操作，请使用 HMI.panel');return fn();},
  });
  addEventListener('unhandledrejection', e=>{e.preventDefault();send('error',String(e.reason));});
  return async function handle({kind,value}, actions) {
    if (kind==='start') {
      await eventEmit(tavern_events.APP_READY);
      await eventEmit(tavern_events.CHAT_CHANGED,chatId);
    }
    if (kind==='generation') {
      await eventEmit(tavern_events.GENERATION_STARTED,value.type,{},false);
      await eventEmit(tavern_events.GENERATION_AFTER_COMMANDS,value.type,{},false);
      await eventEmit(iframe_events.GENERATION_STARTED,value.id);
    }
    if (kind==='stream') {
      await eventEmit(tavern_events.STREAM_TOKEN_RECEIVED,value.text);
      await eventEmit(iframe_events.STREAM_TOKEN_RECEIVED_FULLY,value.text,value.id);
      await eventEmit(iframe_events.STREAM_TOKEN_RECEIVED_INCREMENTALLY,value.delta,value.id);
    }
    if (kind==='stopped') await eventEmit(tavern_events.GENERATION_STOPPED);
    if (kind==='ended') {
      await eventEmit(iframe_events.GENERATION_ENDED,value.text,value.id);
      await eventEmit(tavern_events.GENERATION_ENDED,getLastMessageId());
    }
    if (kind==='button') {
      sourceId=value.id;
      try {
        await eventEmit(getButtonEvent(value.name));
        await actions.get(value.name)?.();
      } finally {sourceId=undefined;}
    }
    if (kind==='update') {
      const old = bodies;
      ({bodies,user,location} = value);
      if (old.length>bodies.length) {
        let removed=false;
        for(let i=old.length-1;i>=bodies.length;i--) {
          if(Object.hasOwn(tables.message,i)){delete tables.message[i];removed=true;}
          await eventEmit(tavern_events.MESSAGE_DELETED,i);
        }
        if(removed)persist('message');
      }
      for(let i=0;i<bodies.length;i++) if (old[i]!==bodies[i]) {
        await eventEmit(i<old.length?tavern_events.MESSAGE_UPDATED:tavern_events.MESSAGE_RECEIVED,i,value.type);
        await eventEmit(tavern_events.CHARACTER_MESSAGE_RENDERED,i,value.type);
      }
      await eventEmit('hmi:change');
    }
    if(kind==='open') await eventEmit('hmi:open');
  };
}

// Storage is resolved on the host. A Worker can select a scope, never another plugin or save.
export function pluginVariables(plugin, {chatId, presetName}, storage = localStorage) {
  const prefix = 'hmi.helper.' + JSON.stringify(plugin.instance ?? [presetName,plugin.id]);
  const paths = {global:null,script:null,preset:presetName ?? '',chat:chatId,message:chatId};
  const key = scope => prefix + JSON.stringify([scope,paths[scope]]);
  function decode(text) {
    if (typeof text!=='string' || text.length>262144) throw Error('助手变量表超过 256 Ki 字符');
    const value=JSON.parse(text);
    if (!value || Array.isArray(value) || typeof value!=='object') throw Error('助手变量表格式错误');
    return value;
  }
  return {
    read() {
      const variables={};
      for(const scope of Object.keys(paths)) {
        const raw=storage.getItem(key(scope));
        if(raw!==null)variables[scope]=decode(raw);
      }
      return variables;
    },
    write({scope,json}) {
      if(typeof scope!=='string' || !Object.hasOwn(paths,scope))throw Error('无效的助手变量范围');
      decode(json);
      storage.setItem(key(scope),json);
    },
  };
}

// The sandbox has a unique opaque origin. Its CSP also applies to the blob Worker.
function relay() {
  addEventListener('message', e=>{
    const port=e.ports[0];
    const url=URL.createObjectURL(new Blob([e.data],{type:'text/javascript'}));
    const worker=new Worker(url);
    let messages=0, start=performance.now();
    URL.revokeObjectURL(url);
    worker.onerror=e=>{e.preventDefault();port.postMessage({kind:'error',value:`${e.message}（第 ${e.lineno} 行）`});};
    worker.onmessage=e=>{
      if(performance.now()-start>1000){messages=0;start=performance.now();}
      if(++messages>120){
        worker.terminate();port.postMessage({kind:'error',value:'脚本更新过于频繁，已停止'});return;
      }
      port.postMessage(e.data);
    };
    port.onmessage=e=>worker.postMessage(e.data);
  },{once:true});
}

export function runPlugin(plugin, snapshot, receive) {
  const store=pluginVariables(plugin,snapshot);
  let variables;
  try { variables=store.read(); }
  catch (error) {
    receive('error','读取助手变量失败：'+error.message);
    return {send(){},stop(){}};
  }
  const frame=document.createElement('iframe');
  frame.hidden=true;
  frame.title='隔离脚本 · '+plugin.name;
  frame.setAttribute('sandbox','allow-scripts');
  frame.referrerPolicy='no-referrer';
  const nonce=crypto.randomUUID();
  frame.srcdoc=`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; worker-src blob:; connect-src 'none'; base-uri 'none'"><script nonce="${nonce}">(${relay})();</script>`;
  const {port1,port2}=new MessageChannel();
  const {id,name,buttons,content,info,data}=plugin;
  const actions=buttons.filter(b=>b.script).map(b=>`[${JSON.stringify(b.name)},async()=>{\n${b.script}\n}]`);
  const source=`'use strict';
    const __handle=(${installHelper})(JSON.parse(${JSON.stringify(JSON.stringify({id,name,buttons,info,data,variables,...snapshot}))}));
    const __actions=new Map([${actions.join(',')}]);
    const __start=async()=>{\n${content}\n};
    let __queue=Promise.resolve();
    addEventListener('message',e=>{
      __queue=__queue.then(async()=>{
        if(e.data.kind==='start')await __start();
        await __handle(e.data,__actions);
      }).then(()=>postMessage({kind:'done'}),err=>postMessage({kind:'error',value:String(err)}));
    });`;
  let pending=0,timer,stopped=false;
  function stop(){stopped=true;clearTimeout(timer);port1.close();frame.remove();}
  function fail(message){stop();receive('error',message);}
  function send(kind,value){
    if(stopped)return;
    if(pending++===0)timer=setTimeout(()=>fail('脚本响应超时，已停止。'),3500);
    port1.postMessage({kind,value});
  }
  port1.onmessage=({data})=>{
    if(stopped)return;
    if(data?.kind==='done'){if(--pending===0)clearTimeout(timer);return;}
    if(data?.kind==='error'){
      const message=String(data.value).slice(0,320);
      if(/document is not defined|parent is not defined|SillyTavern is not defined/.test(message))return fail('依赖酒馆页面，不支持直接操作宿主 DOM。'+message);
      if(/import|module script/i.test(message))return fail('不支持外部模块，请使用本地自包含脚本。'+message);
      return fail(message);
    }
    if(data?.kind==='variables') {
      try { store.write(data.value); }
      catch(error){fail('保存助手变量失败：'+error.message);}
      return;
    }
    if(data?.kind==='buttons') {
      if(!Array.isArray(data.value)||data.value.length>40||!data.value.every(b=>typeof b?.name==='string' && b.name.length<=100))return fail('按钮数量或名称超限');
    } else if(!['open','close'].includes(data?.kind)) {
      if(!['panel','note','text'].includes(data?.kind)||typeof data.value!=='string'||data.value.length>350000)return fail('不支持的插件输出或内容过长');
    }
    receive(data.kind,data.value);
  };
  frame.onload=()=>frame.contentWindow.postMessage(source,'*',[port2]);
  document.body.append(frame);
  send('start');
  return {send,stop};
}

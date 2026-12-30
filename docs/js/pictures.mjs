// 只读已选择的图片目录。在用户打开某张图时才交给本地 Worker；不发出 HTTP 请求。
import {artFolders, covers, indexArt} from './art-index.mjs';
import {artPeople} from './browser-engine.mjs';
import {sitePaintings} from './landmarks.mjs';
const groups=new Map(), files=new Map(), jobs=new Map(), ready=new Map();
const marker='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=#hmi-';
let worker, sequence=0, queue=Promise.resolve(), notify;
const imageKey=(mod,path)=>`${mod}/${path}`;
export function localImage(mod,path,mode='portrait',width=360){
  const name=imageKey(mod,path);
  if(!files.has(name))return '';
  const key=`${name}:${mode}:${width}`;
  if(!jobs.has(key)){
    const record={name,mode,width,src:marker+(++sequence),targets:new Set()};
    jobs.set(key,record);ready.set(record.src,record);
  }
  const job=jobs.get(key);
  return job.url || job.src;
}
async function decode(job){
  const entry=files.get(job.name);
  const file=entry instanceof File?entry:await entry.getFile();
  if(!/\.dds$/i.test(file.name))return file;
  worker??=new Worker(new URL('./texture.mjs',import.meta.url),{type:'module'});
  return new Promise((resolve,reject)=>{
    worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.image);
    worker.onerror=({message})=>{worker.terminate();worker=null;reject(Error(message));};
    worker.postMessage({file,mode:job.mode,width:job.width});
  });
}
function showImage(el){
  const bg=el.hasAttribute('data-art-bg');
  const attr=bg?'data-art-bg':'src',src=el.getAttribute(attr);
  if(!src)return;
  const apply=url=>{
    if(!el.isConnected||el.getAttribute(attr)!==src)return;
    if(bg)el.style.backgroundImage=`url("${url}")`;
    else el.src=url;
  };
  if(!src.startsWith(marker)){if(bg&&src.startsWith('blob:'))apply(src);return;}
  const job=ready.get(src);
  if(!job)return;
  if(job.url){apply(job.url);return;}
  if(!job.pending){
    const task=queue.then(async()=>{
      if(ready.get(src)!==job||![...job.targets].some(n=>n.isConnected&&(n.getAttribute('src')===src||n.dataset.artBg===src)))return;
      const image=await decode(job);
      if(ready.get(src)!==job)return;
      job.url=URL.createObjectURL(image);
    });
    job.pending=task;
    queue=task.catch(err=>{notify('读取本机图片失败：'+err.message,{error:true});}).finally(()=>{
      job.pending=null;job.targets.clear();
    });
  }
  job.targets.add(el);
  job.pending.then(()=>{if(job.url)apply(job.url);},()=>{if(el.isConnected)el.title='本机图片读取失败，请检查素材授权';});
}
export function observePictures(doc){
  const selector='img[src^="'+marker+'"],[data-art-bg]';
  // 图鉴的下一屏再预读，不把所有分页缩略图排在新选中的全身像之前。
  const lazy=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries)if(isIntersecting){lazy.unobserve(target);showImage(target);}
  },{rootMargin:'160px'});
  const schedule=el=>el.loading==='lazy'?lazy.observe(el):showImage(el);
  const observer=new MutationObserver(changes=>{
    if(!files.size)return;
    for(const change of changes){
      if(change.type==='attributes'){if(change.target.matches(selector))schedule(change.target);continue;}
      for(const node of change.removedNodes)if(node.nodeType===1){
        if(node.loading==='lazy')lazy.unobserve(node);
        node.querySelectorAll('img[loading="lazy"]').forEach(el=>lazy.unobserve(el));
      }
      for(const node of change.addedNodes)if(node.nodeType===1){
        if(node.matches(selector))schedule(node);
        node.querySelectorAll(selector).forEach(schedule);
      }
    }
  });
  observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src','data-art-bg']});
  doc.querySelectorAll(selector).forEach(schedule);
}
const allowed=/^[\w. ()'-]+\.(?:dds|jpe?g|webp|png)$/i;
const mapDirs=['holdings','portraits','units'];
const holdings=new Set(Object.values(sitePaintings).map(p=>p.art+'.webp'));
const coverNames=new Set(covers.map(c=>c.file));
const rootNames={mods:'模组立绘与场景',map:'地图底图与部队',covers:'菜单原画',icons:'营造与军籍'};
async function directory(root,path){
  try {for(const part of path.split('/'))root=await root.getDirectoryHandle(part);return root;}
  catch(err){if(err.name==='NotFoundError')return null;throw err;}
}
async function readFolder(kind,root){
  const entries=new Map();
  const dirs=kind==='mods'?artFolders:kind==='map'?mapDirs:['menu'];
  for(const key of dirs){
    const leaf=key.split('/').at(-1);
    const single=kind==='mods'?key.includes('/props/') && root.name===leaf:root.name===key;
    const path=single?'':root.name===key.split('/')[0]?key.slice(root.name.length+1):key;
    const folder=path?await directory(root,path):root;
    if(!folder)continue;
    for await(const [name,item] of folder.entries()){
      if(item.kind!=='file'||!allowed.test(name))continue;
      if(key==='menu'&&!coverNames.has(name))continue;
      if(key==='holdings'&&!holdings.has(name))continue;
      if(key==='portraits'&&!/^hm_\w+\.jpg$/.test(name))continue;
      if(key==='units'&&!name.endsWith('.webp'))continue;
      entries.set(key+'/'+name,item);
    }
  }
  if(!entries.size)throw Error('没有找到对应图片，请核对所选目录。');
  return entries;
}
async function readIcons(handle){
  const file=handle instanceof File?handle:await handle.getFile();
  if(file.size>8*1024*1024)throw Error('请只选择独立版的 art.json');
  const entries=new Map();
  for(const [key,value] of Object.entries(JSON.parse(await file.text()))){
    if(!/^assets\/(?:units|manor)\/[\w-]+\.webp$/.test(key))continue;
    if(typeof value!=='string'||!/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(value))throw Error('无效图片：'+key);
    entries.set(key.slice(7),value);
  }
  if(!entries.size)throw Error('未找到营造或军籍图片');
  return entries;
}
async function handles(mode,key,handle){
  const db=await new Promise((ok,fail)=>{
    const req=indexedDB.open('hmi_local_pictures',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('mounts');
    req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);
  });
  try{return await new Promise((ok,fail)=>{
    const tx=db.transaction('mounts',mode==='read'?'readonly':'readwrite'), store=tx.objectStore('mounts');
    const req=mode==='read'?store.getAll():mode==='clear'?store.clear():store.put({key,handle},key);
    tx.oncomplete=()=>ok(req.result);tx.onabort=()=>fail(tx.error);
  });}finally{db.close();}
}
async function prepare(kind,handle){
  const entries=kind==='icons'?await readIcons(handle):await readFolder(kind,handle);
  if(kind==='mods'&&!indexArt(entries,artPeople(),()=> '').available)throw Error('目录没有可识别的角色或场景，请选择 1158310 或 WSG、GF、ARK。');
  return entries;
}
const active=new Map(), locked=new Map();
export async function setupPictures({art,openModal,closeModal,toast,refresh,gallery}){
  notify=toast;
  const baseImages={...art.images};
  const button=document.getElementById('btn-menu-art');
  const notices=[];
  function update(){
    for(const url of active.values())URL.revokeObjectURL(url);
    for(const j of jobs.values())if(j.url)URL.revokeObjectURL(j.url);
    active.clear();files.clear();jobs.clear();ready.clear();
    art.images={...baseImages};art.portraits={};art.landscapes={};
    for(const [group,entries] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
      if(group.split(':')[0]==='mods'){for(const [k,v] of entries)files.set(k,v);continue;}
      for(const [k,item] of entries){
        const [type,name]=k.split('/');
        const src=typeof item==='string'?item:URL.createObjectURL(item);
        if(typeof item!=='string')active.set(k,src);
        if(type==='holdings')art.landscapes[name.split('.')[0]]=src;
        if(type==='portraits')art.portraits[name]=src;
        if(type==='units')art.images['pixel:'+name.split('.')[0]]=src;
        if(type==='manor')art.images['assets/'+k]=src;
      }
    }
    art.modArt=files.size?indexArt(files,artPeople(),localImage):null;
    art.siteImage=id=>art.landscapes[sitePaintings[id].art]||art.modArt?.siteCgs[id]?.url||sitePaintings[id].draw();
    button.textContent=locked.size?'美术 · 待授权':groups.size?'美术 · 已挂载':'美术';
    button.title='本机立绘、地点底图与 CG 图鉴';
    refresh(covers.filter(c=>active.has('menu/'+c.file)).map(c=>({...c,src:active.get('menu/'+c.file)})));
  }
  async function mount(key,handle,remember){
    const entries=await prepare(key,handle);
    if(key!=='mods'&&key!=='icons')for(const [k,v] of entries)entries.set(k,await v.getFile());
    const id=key==='mods'&&handle.name!=='1158310'?key+':'+handle.name:key;
    if(remember)await handles('save',id,handle);
    groups.set(id,entries);locked.delete(id);
  }
  if('showDirectoryPicker' in window){
    for(const {key,handle} of await handles('read')){
      try{
        if(await handle.queryPermission({mode:'read'})!=='granted')locked.set(key,handle);
        else await mount(key.split(':')[0],handle,false);
      }catch(err){notices.push(rootNames[key.split(':')[0]]+'：'+err.message);}
    }
  }
  observePictures(document);
  update();
  function show(){
    const counts=art.modArt?.counts;
    openModal(`<section class="local-art">
      <header class="settings-head"><div><h3>本机美术与立绘</h3><p>仅在此设备读取有权使用的图片，不上传。换设备需重新选择。</p></div><button class="action-pill-btn" data-close>关闭</button></header>
      <div class="data-card"><strong>舰娘 ${counts?.pools.wsg||0} · 战术人形 ${counts?.pools.gf||0} · 干员 ${counts?.pools.ark||0} · 场景 ${counts?.cgs||0}</strong>
        <p>${window.showDirectoryPicker?'选择创意工坊的 <code>workshop/content/1158310</code> 目录，一次接入立绘、换装和场景。也可分别选择下列立绘文件夹。':'建议分别选择下列立绘文件夹，避免浏览器枚举整个创意工坊。刷新后需重新选择。'}</p>
        <details><summary>在哪里找舰娘、人形和干员立绘？</summary><p>从 <code>workshop/content/1158310</code> 进入对应的模组文件夹，再依次打开 <code>gfx/models/portraits/props</code>，选择最后一级目录。</p>
          <p>舰娘：2224124758 → WSG<br>格里芬人形：2824455388 → GF<br>方舟干员：2839796643 → ARK</p></details>
        <button class="strat-btn is-primary" data-mount="mods">选择模组目录</button>
        <button class="action-pill-btn" data-collection ${counts?'':'disabled'}>打开立绘与 CG 图鉴</button></div>
      <div class="data-card"><strong>地点底图 ${Object.keys(art.landscapes).length} / ${holdings.size} · 领主头像 ${Object.keys(art.portraits).length} · 菜单原画 ${groups.get('covers')?.size||0} / ${covers.length} · 军籍与营造 ${groups.get('icons')?.size||0}</strong>
        <p>可选：选择独立版的地图素材目录 <code>output/map-only/assets</code>、前端 <code>public/assets</code> 及 <code>content/art.json</code>。不含音乐。</p>
        <button class="action-pill-btn" data-mount="map">地图素材</button>
        <button class="action-pill-btn" data-mount="covers">菜单原画</button>
        <button class="action-pill-btn" data-mount="icons">营造与军籍</button></div>
      ${[...locked.keys()].map((key,i)=>`<button class="strat-btn is-gold" data-restore="${i}">重新授权 · ${rootNames[key.split(':')[0]]}</button>`).join('')}
      <footer class="settings-footer"><span>${window.showDirectoryPicker?'浏览器会记住所选目录，权限到期后请在此重新授权。':'仅本页有效。'}解除挂载不会删除原文件或存档。</span><button class="action-pill-btn" data-unmount>解除全部挂载</button></footer>
      <p role="status" aria-live="polite"></p>
    </section>`,sheet=>{
      const status=sheet.querySelector('[role=status]');status.textContent=notices.join('；');
      sheet.querySelector('[data-close]').onclick=closeModal;
      sheet.querySelector('[data-collection]').onclick=()=>gallery(art.modArt.counts.characters?'portraits_all':Object.entries(counts.gallery).find(([,v])=>v)[0]);
      async function change(job){
        status.textContent='正在读取所选目录…';sheet.inert=true;
        try{await job();notices.length=0;update();if(status.isConnected)show();}
        catch(err){status.textContent=err.name==='AbortError'?'已取消选择。':err.message;}
        finally{sheet.inert=false;}
      }
      sheet.querySelector('[data-unmount]').onclick=()=>change(async()=>{
        if(window.showDirectoryPicker)await handles('clear');groups.clear();locked.clear();
      });
      for(const b of sheet.querySelectorAll('[data-restore]'))b.onclick=()=>change(async()=>{
        const [key,h]=[...locked][Number(b.dataset.restore)];
        if(await h.requestPermission({mode:'read'})!=='granted')throw Error('暂未授权，无法读取这些图片。');
        await mount(key.split(':')[0],h,false);
      });
      for(const b of sheet.querySelectorAll('[data-mount]'))b.onclick=()=>{
        const key=b.dataset.mount;
        if(window.showDirectoryPicker)return change(async()=>{
          const h=key==='icons'?(await window.showOpenFilePicker({types:[{description:'art.json',accept:{'application/json':['.json']}}]}))[0]
            :await window.showDirectoryPicker({id:'hmi-'+key,mode:'read'});
          await mount(key,h,true);
        });
        const pick=document.createElement('input');pick.type='file';
        if(key==='icons')pick.accept='.json';else pick.webkitdirectory=true;
        pick.onchange=()=>change(async()=>{
          if(key==='icons')return mount(key,pick.files[0],false);
          const root=fileTree(pick.files);await mount(key,root,false);
        });pick.click();
      };
    });
  }
  art.openPictures=show;
  button.onclick=show;button.disabled=false;
  if(notices.length)toast(notices.join('；'),{error:true});
}

// 不支持目录句柄的浏览器只保留本标签页用户选择的 File 引用。
function fileTree(selection){
  function dir(name){
    const children=new Map();
    return {name,children,entries:()=>children.entries(),getDirectoryHandle(key){
      if(!children.has(key))throw new DOMException('目录不存在','NotFoundError');return children.get(key);
    }};
  }
  const root=dir(selection[0].webkitRelativePath.split('/')[0]);
  for(const file of selection){
    if(!allowed.test(file.name))continue;
    let folder=root;
    for(const part of file.webkitRelativePath.split('/').slice(1,-1)){
      if(!folder.children.has(part))folder.children.set(part,dir(part));folder=folder.children.get(part);
    }
    folder.children.set(file.name,{kind:'file',getFile:()=>file});
  }
  return root;
}

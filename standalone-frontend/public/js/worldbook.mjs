import { escapeHtml as esc } from './format.mjs';

// 只做阅读索引，不推算注入结果。保留原题名下的分栏，大区和分卷按同名关联。
const sections = {
  '旧大陆概览': '幻萌入侵 旧大陆',
  '人物与任务': '人物 人物任务 联动任务',
  '地理志': '地理大区 地理分卷',
  '政体与职衔': '地区制度 港区制 港区名号 港区契约',
  '河西军政': '河西军政',
  '港区风物': '住所 港区风物',
  '族群与来客': '格里芬 战术人形 誓约 泰拉来客 泰拉种族 源石与矿石病',
  '历史与信仰': '在一年战争之后 浴血岁月 索米尼亚 幕间狂言 星辰与远方 天下名将 华亭与丝绸之路',
};
const category = new Map(Object.entries(sections).flatMap(([name, groups]) => groups.split(' ').map(g => [g, name])));
const uid = n => String(n).padStart(3, '0');

export async function openWorldbook(draft) {
  const box = document.createElement('dialog');
  box.className = 'lore-reader';
  box.setAttribute('aria-label', '世界书阅览');
  box.innerHTML = `<header><h2>世界书</h2><span role="status">正在读取独立版数据包…</span>
    <button class="action-pill-btn" data-close>关闭</button></header>`;
  document.getElementById('app-root').append(box);
  box.querySelector('[data-close]').onclick = () => box.close();
  box.onclose = () => box.remove();
  box.onkeydown = e => { if (e.key === 'Escape') e.stopPropagation(); };
  box.showModal();
  const $ = sel => box.querySelector(sel);
  let entries;
  try {
    const response = await fetch('/preview-api/worldbook');
    if (response.status === 404) {
      throw Error(`当前前端缺少世界书接口（404）。请重启 ${location.host} 的独立前端服务后重试。`);
    }
    if (!response.ok) {
      const details = response.headers.get('content-type')?.includes('application/json')
        ? (await response.json()).error : response.statusText;
      throw Error(`世界书读取失败（${response.status}）：${details}`);
    }
    entries = await response.json();
  } catch (error) {
    if (!box.open) return;
    $('[role=status]').textContent = error.message;
    const retry = document.createElement('button');
    retry.className = 'action-pill-btn';
    retry.textContent = '重试';
    retry.onclick = () => { box.close(); openWorldbook(draft); };
    $('[data-close]').before(retry);
    return;
  }
  if (!box.open) return;
  const chosen = new Set(draft?.loreTitles);
  const all = entries.map(e => {
    const [group, title] = e.comment.split('｜');
    const geo = group === '地理分卷' || group === '地理大区';
    return { ...e, group, title, section: category.get(group) || group,
      shelf: geo ? title.split('·')[0] : group,
      gated: e.content.includes('<if '), selected: chosen.has(e.comment),
      search: [uid(e.uid), e.comment, ...e.keys, e.content].join('\n').toLowerCase() };
  });
  const counts = new Map(Object.keys(sections).map(k => [k, 0]));
  for (const e of all) counts.set(e.section, (counts.get(e.section) || 0) + 1);
  const fixed = all.filter(e => e.constant).length;
  $('[role=status]').textContent = `独立版 · ${all.length} 条启用　${fixed} 常驻　${all.length-fixed} 按需`;
  box.insertAdjacentHTML('beforeend', `<div class="lore-tools">
    <input autofocus type="search" class="field-input" placeholder="查题名、关键词、原文或编号" aria-label="搜索世界书">
    <select class="field-input" aria-label="筛选世界书"><option value="all">全部条目</option><option value="constant">常驻</option><option value="dynamic">按需</option><option value="gated">含条件段落 · ${all.filter(e=>e.gated).length}</option>${draft?.loreTitles ? `<option value="selected">草稿选书 · ${chosen.size}</option>` : ''}</select>
    <button class="action-pill-btn" data-reset>重置</button></div>
    <div class="lore-columns"><nav aria-label="世界书分卷"></nav><section class="lore-index"><header><span></span><button class="action-pill-btn" data-order>编号倒序</button></header><div></div></section>
    <article tabindex="0"></article></div>
    <footer>来源：独立版 world.json · 原文含未解锁剧情。分卷仅供浏览，实际送入模型的内容受选书、条件和字数限制。</footer>`);
  let current = '', raw = false, descending = false, matches = [];
  const nav = $('nav'), list = $('.lore-index > div'), reader = $('article');
  function read(e) {
    for (const btn of list.querySelectorAll('button')) btn.setAttribute('aria-current', String(+btn.dataset.uid === e?.uid));
    if (!e) {
      reader.innerHTML = '<p>没有匹配条目。可切换分卷或重置筛选。</p>';
      return;
    }
    const keyword = $('input').value.trim();
    const highlight = text => {
      if (!keyword) return esc(text);
      const re = new RegExp(`(${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      return text.split(re).map((part,i) => i%2 ? `<mark>${esc(part)}</mark>` : esc(part)).join('');
    };
    const info = `#${uid(e.uid)}　${esc(e.section)} / ${esc(e.group)}　·　${e.constant?'常驻':'按需'}${e.selected?' · 草稿已选':''}`;
    const content = raw ? `<pre></pre>` : `<div class="lore-text">${e.content.split(/(<if cond="[^"]*">|<\/if>)/g).map((part,i) => {
      if (i%2) return `<code>${part==='</if>'?'条件结束':'条件：'+esc(part.slice(10,-2))}</code>`;
      return part.split(/(【[^【】\n]{1,60}】)/g).map((s,j) => j%2?`<strong>${highlight(s)}</strong>`:highlight(s)).join('');
    }).join('')}</div>`;
    reader.innerHTML = `<div class="lore-path"><button class="action-pill-btn" data-back>返回目录</button><span>${info}</span>
      <button class="action-pill-btn" data-raw>${raw?'排版阅读':'查看原文'}</button></div>
      <h3>${highlight(e.title)}</h3>
      ${e.keys.length ? `<details class="lore-keys" ${e.keys.length<=8?'open':''}><summary>触发关键词 · ${e.keys.length}</summary>${e.keys.map(k=>`<span>${highlight(k)}</span>`).join('')}</details>` : ''}${content}`;
    if (raw) $('article pre').textContent = e.content;
    $('[data-raw]').onclick = () => {raw=!raw;read(e);};
    $('[data-back]').onclick = () => {box.classList.remove('reading'); list.querySelector('[aria-current=true]').focus();};
    reader.scrollTop = 0;
  }
  function draw() {
    const q = $('input').value.trim().toLowerCase(), mode = $('select').value;
    const filtered = all.filter(e => (!q || e.search.includes(q)) && (mode==='all' || (mode==='dynamic' ? !e.constant : e[mode])));
    const button = (key,n) => `<button data-section="${esc(key)}" aria-pressed="${key===current}"><span>${esc(key || '全部分卷')}</span><b>${n}</b></button>`;
    nav.innerHTML = button('',filtered.length)+[...counts].filter(([,n])=>n).map(([k])=>button(k,filtered.filter(e=>e.section===k).length)).join('');
    matches = filtered.filter(e => !current || e.section===current);
    if(descending)matches.sort((a,b)=>b.uid-a.uid);
    $('[data-order]').textContent=descending?'按分卷':'编号倒序';
    $('.lore-index header span').textContent = `${current || '全部分卷'} · ${matches.length} 条`;
    const shelves = new Map();
    for (const e of matches) {
      const name=descending?'编号倒序':e.shelf;
      if (!shelves.has(name)) shelves.set(name, []);
      shelves.get(name).push(e);
    }
    list.innerHTML = [...shelves].map(([name,rows])=>`<h4>${esc(name)} · ${rows.length}</h4>`+rows.map(e=>
      `<button data-uid="${e.uid}"><small>${uid(e.uid)}</small><span>${esc(descending?e.comment:e.group==='地理大区'?'大区总览':e.group==='地理分卷'?e.title.slice(name.length+1):e.title)}</span>${e.gated?'<i>条件</i>':e.constant?'<i>常驻</i>':''}</button>`).join('')).join('') || '<p>没有匹配条目</p>';
    list.scrollTop=0;
    box.classList.remove('reading');
    read(matches[0]);
  }
  nav.onclick = e => {const btn=e.target.closest('button');if(btn){current=btn.dataset.section;draw();}};
  list.onclick = e => {
    const btn=e.target.closest('button');if(!btn)return;
    read(matches.find(row=>row.uid===Number(btn.dataset.uid)));
    box.classList.add('reading');reader.focus({preventScroll:true});
  };
  $('[data-order]').onclick = () => {descending=!descending;draw();};
  $('input').oninput = draw;
  $('select').onchange = draw;
  $('[data-reset]').onclick = () => {current='';descending=false;$('input').value='';$('select').value='all';draw();};
  draw();
}

// node serve.mjs --hehuang: run the same save/command API as the player in a private directory.
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { Game } from '../standalone/game.cjs';
import { options, travelQuote } from '../standalone/actions.cjs';
import { createServer } from '../standalone/server.cjs';
import { cityState } from './public/js/hexi-story.mjs';
import { escapeHtml as esc } from './public/js/format.mjs';

export async function preview() {
  const temp = path.resolve(import.meta.dirname,'../../../output/temp');
  fs.mkdirSync(temp,{recursive:true});
  const dir = fs.mkdtempSync(path.join(temp,'hmi-hehuang-'));
  const g = new Game(dir);
  let s = g.create();
  const openingGold = Number(s.tables.stats[0].金钱);
  const entries = [], points = [];
  function mark(title) { points.push({title,revision:s.revision,date:s.tables.global[0].当前时间.slice(0,10)}); }
  async function act(type,fields) {
    const {result} = await g.action(s.id,{type,base:s.revision,key:'preview-'+s.revision,...fields});
    s = g.read(s.id);
    entries.push({...result,date:s.tables.global[0].当前时间.slice(0,10)});
    return result;
  }
  const order = (order,siteCode) => act('strategy',{order,...(siteCode ? {siteCode} : {})});
  async function march(code) {
    await order('march',code);
    while (s.campaign.phase === 'march') await order('march');
  }
  async function fight(stance) {
    let last;
    while (s.battle) last = await act('round',{stance});
    assert.equal(last.status,'win');
    return last.finalBattle;
  }
  mark('瓜州开局');
  await act('recruit',{name:'野驴炮'});
  // 河西四镇开局为自治领；不再重复向己方领地下达围城令。
  await order('muster');
  await march('s_jincheng_1');
  do { await order('siege'); } while (s.campaign);
  assert(cityState(s.tables.strongholds,s.vassals).result.get('jincheng_1').done);
  mark('颁檄与宣战');
  await order('proclaim');
  await order('declare','s_derlenka');
  await order('declare','s_xining');
  await order('muster');
  mark('金城出兵');
  const army = s.tables.regiments.map(r=>`${r.兵团名} × ${r.队数}`).join('　');
  const fronts = options(s).strategy.fronts.targets;
  const stages = [];
  for (const f of fronts) {
    const route = travelQuote(s,f.code);
    await march(f.code);
    mark(f.name+'野战');
    const field = await fight('flank');
    const siege = await order('siege');
    let surrender;
    if (f.code === 's_xining') {
      mark('围城或强攻');
      // 同一围城月分支实算迫降，不把另一条路线的月报混入主线。
      let branch = g.fork(s.id,s.revision);
      while (branch.campaign) {
        await g.action(branch.id,{type:'strategy',order:'siege',key:'siege-'+branch.revision,base:branch.revision});
        branch = g.read(branch.id);
      }
      assert(cityState(branch.tables.strongholds,branch.vassals).result.get('xining').done);
      surrender = branch.tables.global[0].当前时间.slice(0,10);
    }
    await order('assault');
    mark('强攻'+f.name);
    const fort = await fight('assault');
    stages.push({f,route,field,siege,fort,surrender,domain:s.tables.domains.at(-1),date:s.tables.global[0].当前时间.slice(0,10)});
    if (f.code === 's_derlenka') await order('muster');
  }
  assert(cityState(s.tables.strongholds,s.vassals).result.get('xining').done);
  mark('战后河湟');
  const bills = entries.flatMap(e=>e.settlements || []);
  assert.equal(new Set(bills.map(b=>b.month)).size,bills.length);
  const direct = bills.reduce((n,b)=>n+b.directTax,0), tribute = bills.reduce((n,b)=>n+b.vassalTax,0);
  const expenses = bills.reduce((n,b)=>n+b.expenses,0);
  const balance = Number(s.tables.stats[0].金钱);
  assert.equal(balance,openingGold - entries[0].cost + direct + tribute - expenses);
  const html = report(s,army,stages,points,entries,{openingGold,balance,months:bills.length,direct,tribute,expenses});
  const server = createServer({dir,models:{}});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {port:server.address().port,html};
}

function report(s,army,stages,points,entries,book) {
  const lost = units => units.reduce((n,u)=>n+u.origSquads-u.squads,0);
  function battle(b) {
    return `<p><b>${b.terrain} · ${b.source==='intercept'?'侧翼包抄':'猛攻冲阵'}</b>　${b.round} 回合<br><small>${b.enemyUnits.map(u=>esc(u.name.split('·')[0]+u.category)+' × '+u.origSquads).join('、')}　敌损 ${lost(b.enemyUnits)} 队 / 我损 ${lost(b.playerUnits)} 队</small></p>`;
  }
  const button = p => `<button data-rev="${p.revision}">${p.title}<time>${p.date}</time></button>`;
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>河湟战报 · 幻萌入侵</title><style>
  *{box-sizing:border-box} body{margin:0;color:#ede4cf;background:radial-gradient(ellipse at 70% 0,#353025,transparent 58%),#151611;font:16px/1.65 'Microsoft YaHei',sans-serif}main{max-width:1020px;margin:auto;padding:clamp(16px,4vw,48px)}
  header,footer{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}header{border-bottom:1px solid #8a743e;padding-bottom:18px}h1,h2,button,summary{font-family:'SimSun',serif}h1,h2,p{margin:0}h1{font-size:clamp(29px,5vw,47px);letter-spacing:.08em}h2{font-size:25px}small,time{color:#c2b9a2;font-size:14px}em{color:#e1b45e;letter-spacing:.16em;font:normal 14px/2 'Microsoft YaHei'}b{color:#eed090}
  button{font-weight:bold;font-size:16px;cursor:pointer;background:#27251d;border:1px solid #6c5a36;border-radius:4px;padding:9px;color:inherit}button:hover,button:focus-visible{background:#46391f;border-color:#ffc864}button time{display:block;font:12px/1.5 sans-serif}header button{background:#dfb35f;color:#241a0b;padding:12px 24px;font-size:18px}header button:hover,header button:focus-visible{background:#f6cb7e}header button time{color:#583716}
  article,nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:20px 0}section{display:grid;gap:12px;padding:20px;border:1px solid #655737;background:#201f19;border-radius:5px}section:last-child{border-top:3px solid #d5ab60}section:first-child{border-top:3px solid #6a9c92}section div{padding:10px 0;border-block:1px solid #443e2c}section footer{color:#a7d5b6}nav{grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}details{margin-top:22px;border-block:1px solid #5b5035;padding:12px 0}summary{cursor:pointer;color:#edce8f}li{padding:6px;border-bottom:1px dotted #4f4635}li time{margin-right:12px;white-space:nowrap}ol{padding-left:24px}#error{color:#ffb390}
  @media(max-width:680px){article{grid-template-columns:1fr}nav{grid-template-columns:1fr 1fr}section{padding:14px}body{font-size:15px}}
  </style><main><header><div><em>归义军　／　张长春　·　独立版隔离推演</em><h1>唐蕃再战 · 取西宁</h1><p>${esc(army)}</p></div>${button(points.find(p=>p.title==='西宁野战'))}</header>
  <article>${stages.map(({f,route,field,siege,fort,surrender,domain,date},i)=>`<section><h2><em>0${i+1}　</em>${f.name}　<small>${f.realm} · ${esc(f.owner.split('〔')[0])}</small></h2>
    <p>${route.stops.map(esc).join(' → ')}<br><small>${route.km} 公里 · 行军 ${route.marchDays} 日，含无驿路段双倍耗时</small></p>
    <div><b>野战 ${f.field} 队　留守 ${f.guard} 队</b><br><small>直属：${f.direct.join('、')}。${f.support}由${f.allies.join('、')}派出 ${f.aid} 队，已计入野战军。</small></div>
    ${battle(field)}<div>围城首月 ${siege.progress}%${fort.wall ? '　残墙防御 ×'+fort.wall.toFixed(2):''}</div>${battle(fort)}
    ${surrender ? `<small>另一分支：不强攻，继续围至 ${surrender} 迫降。</small>` : '<small>西宁已封锁河谷，归义军转道武威、张掖，南下柴达木。</small>'}
    <footer>${date} 攻克<small>控制 ${domain.控制力} · 月税 ${domain.日税折算} 金</small></footer></section>`).join('')}</article>
  <p><b>战后库银 ${book.balance} 金</b>　${book.months} 次月结 · 开局 ${book.openingGold} 金 · 直辖月税累计 +${book.direct} 金 · 纳贡 +${book.tribute} 金 · 军费 −${book.expenses} 金 · 募炮 −${entries[0].cost} 金</p>
  <h2>接手指挥</h2><small>点击任一节点新开分支。军情按 867 图册归属推算，队数为独立版规则。战果来自默认开局，未修改正式档。</small>
  <nav>${points.map(button).join('')}</nav><p id="error" role="alert"></p>
  <details><summary>展开全程军报 · ${entries.length} 道指令　／　直辖 ${s.tables.domains.length} 处</summary><ol>${entries.map(e=>`<li><time>${e.date}</time>${esc(e.message.replace(/^\d{4}-\d{2}-\d{2} · /,''))}</li>`).join('')}</ol></details>
  </main><script>for(const b of document.querySelectorAll('button')) b.onclick=async()=>{
    b.disabled=true;
    try{const r=await fetch('/api/saves/${s.id}/fork',{method:'POST',headers:{'X-HMI':'1','Content-Type':'application/json'},body:JSON.stringify({revision:Number(b.dataset.rev)})});
    const o=await r.json();if(!r.ok)throw Error(o.error);location.href='/?view=main&layout=atlas&orders=1&save='+encodeURIComponent(o.id)}
    catch(e){document.getElementById('error').textContent=e.message;b.disabled=false}
  };</script></html>`;
}


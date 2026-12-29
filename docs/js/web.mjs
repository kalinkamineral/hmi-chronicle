import {drawEstate} from './inland-estate.mjs';
import {THEME_META} from './format.mjs';

// 仅从当前发布目录读取静态样例。没有本地 API 探测、凭据输入或远程写入。
export async function bootstrapDataSources(){
  const r=await fetch('./data/examples.json');
  if(!r.ok) throw Error(`试玩样例读取失败（${r.status}）`);
  const examples=await r.json();
  examples.catalog.paths=new Path2D(examples.catalog.paths);
  const art={terrain:{},portraits:{},images:{'assets/manor/camp_base.webp':'./camp.svg'}};
  return {mode:'preview',catalog:examples.catalog,art,examples,saves:[],health:{models:[]}};
}

const readings={
  lord:['天刚亮，瓜州的城门还没开。守卒在门洞里跺着脚，听见外头有人拿刀鞘叩门。三短，一长。是常乐驿的暗号。','送信人没穿驿卒的红袄。他解下腰间的小竹筒，倒出来一把碎盐。盐粒里埋着半枚铜印，断口还很亮。\n\n“张将军，昨夜走的那支驼队，今早又回来了。”'],
  admiral:['沈砚的案头摆着两份名册。第一份记军中粮秣，第二份列舰上值更。窗缝里吹来的沙把两页纸粘在了一起。','门外有个姑娘问：“提督，瓜州没有海，咱们升旗的时候，朝哪边敬礼？”\n\n她臂弯里搭着一面新旗，针脚细密，角上绣了一只骆驼。'],
  adventurer:['陆衡赶在开市前进了长安。行囊里那匹素绢是替人捎的，收货的铺子却在三年前就关了门。','卖汤饼的老翁指着对街：“掌柜是搬走了，可那只猫每天还来。你等到午时，跟着它走就是。”\n\n一只缺了耳朵的白猫正蹲在屋瓦上，冷眼望着下面。'],
  battle:['校场上，两个执旗手各持一面小旗，站在白灰画出的界线上。今日演武，夺旗便算赢。','鼓点响到第三通，对面忽然把旗往后撤了十步。前排的骑手收住缰绳，等着中军的号令。']
};
export function sampleHistory(key,save){
  return readings[key].map((body,i)=>({type:'turn',revision:i+1,date:save.tables.global[0].当前时间,summary:`试读 · ${i?'下':'上'}篇`,body}));
}
export function showGuide(openModal,closeModal){
  openModal(`<h2>网页版试玩</h2><p>从四个样例中选择一个，或从开局沙盘进入对应身份。样例不写入存档，不连接模型。</p>
  <p>点「长卷 → 美化」导入预设。点右下角「笺」可翻篇、挂页签。导入脚本默认关闭，请先核对源码。设置只保存在当前浏览器。</p>
  <p>点「全图」拖动驿路图，滚轮缩放，点地名查看详情。校场样例可演武。分享地址栏里的链接，朋友就能打开同一个样例。</p>
  <button class="strat-btn is-primary">知道了</button>`,sheet=>sheet.querySelector('button').onclick=closeModal);
}
export class MenuController {
  constructor({onNewGame,onOpenSaves,onOpenSettings,onCycleTheme,onRead}){
    const el=id=>document.getElementById('btn-menu-'+id);
    el('new').onclick=onNewGame;
    el('saves').onclick=onOpenSaves;
    el('settings').onclick=onOpenSettings;
    el('theme').onclick=onCycleTheme;
    el('read').onclick=onRead;
    this.cover=document.querySelector('#menu-backdrop canvas');
  }
  setVisible(visible){
    if(visible && !this.ready){this.ready=true;drawEstate(this.cover,'market',true);}
  }
  updateStatus(){document.getElementById('btn-menu-read').disabled=false;}
  updateTheme(theme){document.getElementById('btn-menu-theme').textContent=THEME_META[theme].label;}
}


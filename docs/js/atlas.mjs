import {mapPeople} from './map-people.mjs';
import {escapeHtml as esc,resolveLiveSiteStatus} from './format.mjs';

// 只用项目坐标和驿路矢量，不依赖游戏底图、同源地图 iframe 或本机图源。
export class WorldMapView {
  constructor(opts){
    Object.assign(this,opts);
    this.siteByCode=new Map([...this.catalog.sites,...this.catalog.waypoints].map(s=>[s.code,s]));
    this.lands=new Set();this.center=[1489,390];this.zoom=2;
    this.insets={left:0,right:this.surface==='opening' && innerWidth>900?400:0,top:80,bottom:0};
    this.viewportEl.innerHTML=`<canvas class="web-atlas" aria-label="驿路示意图，可拖动缩放"></canvas>
      <nav class="web-zoom"><button title="缩小">−</button><button>驿路全图</button><button title="放大">＋</button></nav>
      <aside class="web-site" hidden></aside>`;
    this.canvas=this.viewportEl.querySelector('canvas');this.card=this.viewportEl.querySelector('aside');
    const [minus,fit,plus]=this.viewportEl.querySelectorAll('button');
    minus.onclick=()=>this.scale(.7);plus.onclick=()=>this.scale(1.45);fit.onclick=()=>this.fitAll();
    this.canvas.onwheel=e=>{e.preventDefault();this.scale(e.deltaY>0?.83:1.2,e.offsetX,e.offsetY);};
    let drag;
    this.canvas.onpointerdown=e=>{this.canvas.setPointerCapture(e.pointerId);drag=[e.offsetX,e.offsetY,...this.center];};
    this.canvas.onpointermove=e=>{
      if(!drag)return;
      this.center=[drag[2]+(drag[0]-e.offsetX)/this.zoom,drag[3]+(drag[1]-e.offsetY)/this.zoom];this.schedule();
    };
    this.canvas.onpointercancel=()=>drag=null;
    this.canvas.onpointerup=e=>{
      if(!drag)return;
      const tap=Math.hypot(drag[0]-e.offsetX,drag[1]-e.offsetY)<6;drag=null;
      if(!tap)return;
      const hit=this.hits.find(([x,y,w])=>Math.abs(x-e.offsetX)<w && Math.abs(y-e.offsetY)<14);
      if(!hit){this.card.hidden=true;return;}
      this.selectSite(hit[3],{pan:false,notify:true});
    };
    this.setSave(null,null);
    new ResizeObserver(()=>this.schedule()).observe(this.viewportEl);
  }
  setSave(save,options){
    this.save=save;this.options=options;
    this.peopleMap=mapPeople(this.catalog,[],save);
    for(const s of this.peopleMap.places.values())if(s.historical)this.siteByCode.set(s.code,s);
    this.schedule();
  }
  setViewportInsets(v){this.insets=v;this.schedule();}
  setHighlightCodes(codes){this.marked=new Set(codes);this.schedule();}
  setPreviewLands(codes){this.lands=new Set(codes);this.schedule();}
  fitAll(){this.focusBounds([...this.siteByCode.keys()]);}
  focusBounds(codes){
    const sites=codes.map(code=>this.siteByCode.get(code));
    const xs=sites.map(s=>s.xy[0]),ys=sites.map(s=>s.xy[1]);
    this.center=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];
    this.zoom=Math.min(3,Math.max(.13,Math.min((this.width-80)/(Math.max(...xs)-Math.min(...xs)+16),(this.height-72)/(Math.max(...ys)-Math.min(...ys)+16))));
    this.card.hidden=true;this.schedule();
  }
  focusSite(code,{openCard=true}={}){this.selectSite(code,{pan:true,notify:false,openCard});}
  selectSite(code,{pan,notify,openCard=true}){
    const s=this.siteByCode.get(code);this.code=code;
    if(pan){this.center=s.xy;this.zoom=Math.max(2.6,this.zoom);}
    this.card.hidden=!openCard;
    if(notify && this.catalog.sites.includes(s))this.onSelectSite(code);
    this.refreshActions();this.schedule();
  }
  refreshActions(){
    if(this.card.hidden)return;
    const site=this.siteByCode.get(this.code),live=resolveLiveSiteStatus(site,this.save,this.catalog);
    const group=this.peopleMap.groups.get(site.code);
    this.card.innerHTML=`<button class="web-x" aria-label="收起地志">×</button><strong>${esc(site.name)}</strong>　${esc(site.realm || site.majorRegion)}
      <p>${esc(site.note || site.kind || '历史领地')}</p><div></div><footer></footer>`;
    this.card.firstChild.onclick=()=>this.card.hidden=true;
    if(group){const b=document.createElement('button');b.textContent=group.members.map(m=>m.name).join(' · ');b.onclick=()=>this.inspect(group);this.card.querySelector('div').append(b);}
    if(this.catalog.sites.includes(site))this.renderInspectorActions(site,live,this.card.querySelector('footer'));
  }
  get width(){const w=this.canvas.clientWidth-this.insets.left-this.insets.right;return w>150?w:this.canvas.clientWidth;}
  get height(){return this.canvas.clientHeight-this.insets.top-this.insets.bottom;}
  get origin(){return [(this.width===this.canvas.clientWidth?0:this.insets.left)+this.width/2,this.insets.top+this.height/2];}
  scale(f,x=this.origin[0],y=this.origin[1]){
    const z=Math.min(12,Math.max(.13,this.zoom*f));
    this.center=this.center.map((v,i)=>v+([x,y][i]-this.origin[i])*(1/this.zoom-1/z));this.zoom=z;this.schedule();
  }
  schedule(){if(!this.pending)this.pending=requestAnimationFrame(()=>{this.pending=0;this.draw();});}
  draw(){
    const {canvas,zoom:z,center:[cx,cy],origin:[ox,oy]}=this;
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    const d=Math.min(devicePixelRatio,2),ctx=canvas.getContext('2d');
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);}
    ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
    ctx.save();ctx.translate(ox-cx*z,oy-cy*z);ctx.scale(z,z);
    ctx.lineWidth=1.6/z;ctx.strokeStyle='#86644099';ctx.setLineDash([6/z,3/z]);ctx.stroke(this.catalog.paths);ctx.restore();
    this.hits=[];
    const rank=s=>s.code===this.code?5:s.code===this.save?.siteCode?4:this.lands.has(s.code)||this.marked?.has(s.code)?3:this.peopleMap.groups.has(s.code)?2:s.note?1:0;
    for(const s of [...this.siteByCode.values()].sort((a,b)=>rank(b)-rank(a))){
      const x=ox+(s.xy[0]-cx)*z,y=oy+(s.xy[1]-cy)*z,r=rank(s);
      if(x<0||y<0||x>w||y>h)continue;
      const half=s.name.length*7+11;
      if(this.hits.some(([a,b,c])=>Math.abs(a-x)<c+half+4&&Math.abs(b-y)<30))continue;
      this.hits.push([x,y,half,s.code]);
      ctx.fillStyle=r>=3?'#8a3829':r===2?'#25505a':'#f3e5c4';ctx.strokeStyle='#826745';ctx.lineWidth=1;
      ctx.fillRect(x-half,y-12,half*2,24);ctx.strokeRect(x-half,y-12,half*2,24);
      ctx.fillStyle=r>=2?'#fff1c8':'#45331f';ctx.font='bold 14px SimSun,serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(s.name,x,y);
    }
  }
}

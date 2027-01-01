import { headquarters } from './admiralty.mjs?v=2febc390';
import { heianGarden, lanternQuay } from './capital-estate.mjs?v=2febc390';
import { brushes, ink, cream, gold, jade, slate, ivory, marble } from './estate-pixels.mjs?v=2febc390';

// 地景与主楼合成一次，切换外位只更新面板。
const scenes = new Map();
const props = {
  coast: {ground:'island-ground.webp'},
  desert: {palm:'theater/glass_corridor_palm_pedestal.png'},
  market: {}, heian: {},
  valley: {flowers:'theater/v3_flower_strip_l.png', bench:'theater/garden_iron_bench_v2.png', blue:'theater/v3_flower_hydrangea_m.png'},
};
export async function drawEstate(canvas, landscape, port) {
  const key=`${landscape}-${port}`;
  if(!scenes.has(key)) scenes.set(key,makePlate(landscape,port));
  canvas.getContext('2d').drawImage(await scenes.get(key),0,0);
}
async function makePlate(landscape,port) {
  const art={};
  await Promise.all(Object.entries(props[landscape]).map(async ([name,file])=>{
    const image=new Image();
    image.src=`/hmi-chronicle/assets/manor/${file}`;
    await image.decode();
    art[name]=image;
  }));
  const plate=document.createElement('canvas');
  plate.width=560;plate.height=350;
  const ctx=plate.getContext('2d');
  const p=brushes(ctx,art,port);
  if(landscape==='coast') {
    // 原海岛图层去掉 04_admiralty 和固定锚纹，码头、花坛与舰船仍在独立前景。
    ctx.drawImage(art.ground,0,0);
    p.crest(279,216,2,'#315578');
    headquarters(p);
  } else {
    const draw={desert:silkRoad,market:lanternQuay,heian:heianGarden,valley:lakeStation}[landscape];
    draw(p,port);
  }
  return plate;
}

// 河西：太阳西沉，左边是绿洲的尾闾，右边是卸货中的飞艇锚塔。
function silkRoad(p) {
  const {r,rnd,line,oval,poly,sky,cloud,prop,pave,crest,crate}=p;
  sky(['#75608e','#af6e92','#e88880','#ffad69','#ffcd77','#ffe99b']);
  oval(83,51,29,29,'#ffc471');oval(83,51,23,23,'#fff6bb');
  for(let i=0;i<18;i++)cloud(rnd(565)-40,11+rnd(47),21+rnd(54),i%2?'#ffbf88':'#ffe6a2');
  for(let x=0;x<560;x++) {
    const y=68+Math.round(9*Math.sin(x/22)+4*Math.cos(x/8)+2*Math.cos(x/3))+rnd(2);
    r(x,y,1,100-y,'#b85c60');r(x,y,1,3+rnd(5),'#d97453');
    const v=Math.round(87+11*Math.cos(x/35));
    r(x,v,1,106-v,'#ed984b');r(x,v,1,3,'#ffcf6a');
  }
  // 远处的夯土驿城和烽燧。
  for(let x=0;x<560;x+=11){
    const y=81+rnd(17);r(x,y,13,28,'#a95747');r(x,y,9,28,'#d77b4c');r(x,y,12,2,'#ffb35a');r(x+3,y+4,2,4,'#814451');
  }
  for(const [x,y] of [[11,48],[129,65],[180,55],[384,75],[521,72]]){
    poly([[x-8,108],[x-5,y],[x+5,y],[x+10,108]],'#934147');r(x-5,y,7,48,'#ec9055');r(x-7,y,15,4,'#773248');r(x-8,y,17,1,gold);
    for(let i=-6;i<8;i+=5)r(x+i,y-4,3,5,'#ffbd68');r(x-2,y+7,3,7,ink);
  }
  r(0,104,560,246,'#eeb269');
  for(let i=0;i<2400;i++)r(rnd(560),106+rnd(245),1+rnd(7),1,i%3?'#faca7b':'#da905d');
  for(let i=0;i<26;i++) {
    const x=rnd(620)-30,y=108+rnd(170);
    line(x,y,x+18,y-2,'#dc9359');line(x+18,y-2,x+45,y,'#ffdc8a');
  }
  // 巨大的半月形水池环抱西侧棕榈。
  for(let y=112;y<350;y++) {
    const w=Math.round(29+Math.cos(y/24)*9+Math.max(0,y-248)*1.6)+rnd(3);
    r(0,y,w+9,1,'#ffce73');r(0,y,w+4,1,'#c98748');r(0,y,w,1,'#8bd4b0');r(0,y,w-4,1,'#309496');
    for(let i=0;i<w/15;i++)r(rnd(w-8),y,2+rnd(6),1,i%3?'#216c85':'#ffe79d');
  }
  function palm(x,y,h) {
    oval(x+3,y,17,4,'#60374e55');
    for(let j=0;j<h;j++) {
      const a=x+Math.round(4*Math.sin(j/16));
      r(a-3,y-j,7,1,'#59354a');r(a-2,y-j,4,1,j%5?'#b45e34':'#efa645');
    }
    const u=x+Math.round(4*Math.sin(h/16)),v=y-h;
    for(const dir of [-1,1])for(let i=0;i<4;i++) {
      const reach=[17,31,24,16][i];
      for(let j=0;j<reach;j++) {
        const t=j/reach, a=u+j*dir,b=v+Math.round((i-1)*11*t-(i===0?13:9)*Math.sin(t*3.14));
        r(a,b,1,4+(j%3)*2,'#23473f');r(a,b,1,3+j%3,['#afbd43','#71993c','#498043','#396541'][i]);r(a,b,1,1,'#d4d85a');
      }
    }
    oval(u-4,v+5,3,5,'#c95526');oval(u+3,v+6,3,4,'#fc942d');
  }
  palm(37,148,65);palm(9,201,57);palm(153,142,51);
  pave(175,129,211,32,ivory);pave(250,158,60,112,ivory);
  headquarters(p);
  prop('palm',179,151);prop('palm',386,151);
  for (const [a,b,c] of [[49,34,ivory[0]],[48,33,cream],[44,30,'#215475'],[42,28,gold],[39,26,ivory[4]]])oval(280,214,a,b,c);
  for(let i=0;i<36;i++) {
    const a=i*Math.PI/18;line(280+39*Math.cos(a),214+27*Math.sin(a),280+44*Math.cos(a),214+30*Math.sin(a),ivory[0]);
  }
  for(const d of [-1,1]) {
    r(280+d*45,176,3,30,ink);oval(281+d*45,176,3,3,gold);
    for(let i=0;i<16;i++)r(280+d*(46+i),179+Math.floor(i/3),1,11-Math.floor(i/2),'#bb3d33');
  }
  crest(279,214,3,'#225374');
  // 沙海飞艇，艇尾操纵翼、缆索、吊舱分层。
  line(451,54,524,172,ink);line(480,53,524,172,ink);
  poly([[492,28],[519,15],[530,15],[524,35],[533,57],[514,55],[493,43]],ink);
  poly([[499,28],[521,17],[527,17],[520,36],[530,54],[515,52],[497,43]],'#bc3f37');
  oval(451,36,64,23,ink);oval(451,36,62,21,'#a94e37');oval(449,33,60,18,'#ffb648');oval(445,30,55,13,'#ffe091');
  for(let j=-20;j<=20;j++) {
    const a=Math.round(60*Math.sqrt(1-(j/21)**2));
    for(const t of [-.77,-.32,.22,.68]) {r(451+t*a,36+j,4,1,'#763948');r(452+t*a,36+j,2,1,'#f27135');}
    if(j%10===0)r(451-a,36+j,2*a,1,'#b76945');
  }
  oval(448,36,11,11,ink);oval(448,36,10,10,'#315678');crest(448,36,1,cream);
  line(422,56,433,69,ink);line(478,56,468,68,ink);r(428,64,45,11,ink);r(431,65,39,7,'#b95533');
  for(let i=0;i<6;i++)r(433+i*6,65,4,4,cream);
  // 装卸吊架与木箱，特意避开右上建造区。
  for(let i=0;i<12;i++){
    const y=93+i*9;line(519,y,530,y+9,ink,2);line(530,y,519,y+9,gold);r(518,y,14,1,'#8d4232');
  }
  for(const x of [515,530]){r(x,88,5,116,ink);r(x+1,89,2,114,gold);}
  line(521,88,406,111,ink,5);line(521,88,406,111,gold,2);line(521,75,407,112,ink);line(521,74,547,99,ink);r(520,74,3,20,ink);
  r(416,111,1,58,ink);line(416,161,406,170,ink);line(416,161,428,170,ink);crate(405,170);crate(420,170);
  oval(522,215,37,6,'#87434777');r(507,200,40,9,ink);r(509,201,36,3,gold);
  for(let i=0;i<3;i++)crate(507+i*15,202);crate(522,188);
  // 阴影沿沙脊落下；驼队从绿洲走向货栈。
  for(let x=100;x<560;x++) {
    const y=281+Math.round(13*Math.cos(x/51));
    r(x,y,1,58,'#fac979');r(x,y,1,2,'#ffe594');r(x,y+21,1,35,'#eb9f59');
  }
  function camel(x,y) {
    oval(x+2,y,25,3,'#a85546');
    for(const a of [-13,-9,9,12])line(x+a,y-17,x+a+(a%2?4:-3),y-1,ink,2);
    oval(x,y-20,16,8,ink);oval(x,y-22,15,7,'#a45034');oval(x-3,y-27,9,6,'#a45034');
    line(x+11,y-20,x+18,y-38,ink,6);line(x+11,y-21,x+18,y-38,'#b96030',4);r(x+17,y-39,12,5,ink);r(x+19,y-38,9,3,'#e3984d');r(x+17,y-42,2,4,ink);
    r(x+17,y-38,3,2,'#733444');r(x+26,y-37,3,1,ink);r(x+23,y-34,2,3,'#e55235');
    line(x-15,y-21,x-20,y-12,'#713344',2);line(x+6,y-22,x+13,y-25,'#f1a355',2);
    r(x-10,y-29,16,13,'#77344a');r(x-9,y-27,14,9,'#285379');r(x-8,y-22,12,2,gold);r(x-8,y-33,13,5,'#e78436');
  }
  for(let i=0;i<4;i++){const x=169+i*69,y=309+Math.round(8*Math.cos(x/41));if(i<3)line(x+26,y-35,x+54,291,ink);camel(x,y);}
  for(let i=0;i<380;i++){
    const x=118+rnd(434),y=278+rnd(72);r(x,y,1+rnd(5),1,i%3?'#ffc97d':'#ce794f');
  }
  palm(54,330,61);palm(26,346,45);palm(524,322,69);
  for(let x=399;x<560;x+=16){r(x,313,15,37,'#944339');r(x,314,13,36,'#c67043');r(x,313,15,2,gold);if(x%3===0)crate(x,300);}
  for(let y=316;y<350;y+=6)line(399,y,560,y,'#803743');
  for(let x=392;x<560;x+=42){r(x,311,7,39,ink);r(x+1,313,4,36,'#aa5235');oval(x+3,312,4,2,gold);}
  for(const [x,y] of [[458,299],[474,299],[466,285],[427,299],[528,299]])crate(x,y);
}

// 河谷：雪山下的湖岸，木栈桥接向水轮机房。
function lakeStation(p) {
  const {r,rnd,line,oval,poly,sky,cloud,tree,prop,pave,crest,pennant,roof,crate}=p;
  sky(['#3d95c5','#56b3da','#7bcbe4','#a6e2eb','#cdf1ee','#e5f4ce']);
  for(let i=0;i<14;i++) cloud(rnd(560)-30,5+rnd(45),36+rnd(60),'#fff9d8');
  for(const [x,y,a] of [[-5,24,90],[88,9,83],[152,30,58],[349,22,93],[428,13,87],[533,35,96]]) {
    poly([[x-a,97],[x,y],[x+a,97]],'#76a8af');poly([[x,y],[x+19,78],[x+a,97]],'#5387a1');
    poly([[x-22,y+23],[x,y],[x+19,y+20],[x+7,y+16],[x+2,y+22],[x-3,y+12]],'#e4f7ed');
  }
  function pine(x,y,h) {
    h=Math.min(h,34);
    r(x-1,y-h,3,h,'#233c41');
    for(let i=0;i<4;i++) {
      const a=3+i*2,b=y-h+i*6;
      poly([[x-a,b+13],[x,b-2],[x+a,b+13]],'#195450');poly([[x-a,b+11],[x,b-2],[x+1,b+10]],'#478d50');
      line(x-a+2,b+7,x,b-2,'#91bb56');
    }
  }
  for(let x=0;x<560;x++) {
    const y=55+Math.round(11*Math.sin(x/35)+5*Math.cos(x/9))+rnd(3);
    r(x,y,1,80,'#3f7672');r(x,y,1,4+rnd(5),'#649354');
  }
  for(let x=0;x<560;x+=7) {
    pine(x,79+Math.round(5*Math.sin(x/35)),26+rnd(10));
  }
  r(0,83,560,267,'#247c9b');
  for(let y=83;y<350;y++) {
    for(let j=0;j<21;j++)r(rnd(560),y,1+rnd(14),1,['#205988','#3facc1','#82dada','#227892'][rnd(4)]);
  }
  for(const [x,y] of [[59,49],[89,51],[479,58]]) {
    oval(x+7,y,12,4,'#5f8792');
    for(let i=0;i<15;i++)r(x+i,y,1,88-y+rnd(5),['#91e4f0','#c2faff','#69c4da'][rnd(3)]);
    for(let i=0;i<15;i++)oval(x+rnd(22)-4,87+rnd(6),3+rnd(5),2,'#e1ffed');
  }
  // 草坡的轮廓留出两道狭长水湾，不画矩形围墙。
  for(let x=0;x<560;x++) {
    const y=100+Math.round(Math.cos(x/46)*9+Math.sin(x/25)*4), end=285+Math.round(17*Math.sin(x/47)+8*Math.cos(x/19));
    r(x,y,1,end-y+14,'#244553');r(x,y,1,end-y+9,'#767069');r(x,y,1,end-y+2,'#315a39');
    r(x,y,1,end-y-3,'#83ba59');r(x,y,1,3,'#c7dc74');r(x,end-8,1,5,'#4e8d42');
    if(x%7===0)r(x,end+10,1,4,'#272f50');
    if(x%5===0)r(x,end+14+rnd(6),6,1,'#93ecdc');
  }
  for(let i=0;i<2000;i++) {
    const x=rnd(560),y=112+rnd(150);
    r(x,y,2+rnd(5),1,rnd(2)?'#58954b':'#b0d86a');
    if(i%21===0){r(x,y-2,2,2,'#fff5b4');r(x+3,y,2,1,'#ffb744');}
  }
  for(let x=0;x<560;x+=14)if(x<50||x>500||x>120&&x<178||x>385&&x<434)pine(x,117+rnd(17),31+rnd(15));
  pave(177,130,208,32,marble);pave(253,153,54,136,marble);
  for(let i=0;i<15;i++) {
    const x=22+i*36;
    if(x<230||x>318)pave(x,181+Math.round(Math.sin(x/37)*7),32,16,marble);
  }
  for(const x of [4,102,384]) {
    for(let i=0;i<4;i++){r(x+16*i,255,3,13,ink);r(x+16*i,255,2,10,cream);}
    r(x,257,50,3,marble[1]);r(x,257,50,1,cream);
  }
  headquarters(p);
  prop('flowers',199,154);prop('flowers',361,154);
  // 航海罗盘草坪，四向刻度用不同深浅的花岗石镶嵌。
  for(const [a,b,c] of [[47,33,'#356048'],[45,31,marble[3]],[40,27,jade[1]],[38,25,jade[3]]])oval(280,216,a,b,c);
  for(let i=0;i<16;i++) {
    const a=i*Math.PI/8;
    line(280+39*Math.cos(a),216+26*Math.sin(a),280+44*Math.cos(a),216+30*Math.sin(a),ink);
    if(i%2===0)poly([[280,216],[280+37*Math.cos(a),216+25*Math.sin(a)],[280+18*Math.cos(a+.48),216+16*Math.sin(a+.48)]].map(([x,y])=>[Math.round(x),Math.round(y)]),cream);
  }
  oval(280,216,18,17,jade[0]);crest(279,216,2,gold);
  tree(18,183,25);tree(543,164,22);tree(142,162,20);tree(406,152,17);
  prop('bench',140,267);prop('blue',40,267);prop('blue',219,269);
  // 临水栈桥、系缆小艇、水车和引水渠。
  for(let i=0;i<9;i++) {
    const x=249+i*7;r(x,282,7,55,ink);r(x,282,6,54,'#a85e42');r(x,282,2,54,'#edad62');
  }
  for(const x of [248,309])for(const y of [291,329]) {r(x-3,y-12,7,19,ink);r(x-2,y-12,4,17,'#90534c');oval(x,y-12,4,2,gold);}
  function cutter(x,y) {
    oval(x,y+2,49,4,'#193d68');poly([[x-49,y-14],[x+51,y-14],[x+37,y],[x-37,y]],ink);
    r(x-44,y-12,89,4,cream);r(x-39,y-4,78,2,'#b84440');r(x-15,y-24,37,10,marble[2]);
    for(let j=0;j<5;j++)r(x-12+7*j,y-21,4,4,ink);
    r(x-6,y-30,20,6,ink);pennant(x-3,y-52,22);line(x-3,y-45,x+34,y-15,ink);line(x-3,y-45,x-36,y-14,ink);
  }
  for(let i=0;i<30;i++)r(122+rnd(124),334+rnd(11),5+rnd(12),1,'#b1e4eb');
  cutter(181,330);crate(265,304);crate(282,310);
  r(446,263,108,33,ink);r(449,264,102,29,'#a6674b');roof(503,247,40,14,jade);
  for(let j=0;j<5;j++)r(454+j*18,269,11,18,cream);
  for(let j=0;j<5;j++) {
    const x=454+j*18;
    r(x+1,271,9,14,'#885045');r(x+2,271,2,14,'#cf8256');r(x+6,271,2,14,'#cf8256');
  }
  r(403,281,84,5,ink);r(405,281,81,3,gold);r(403,277,49,4,'#69cdd7');
  for(let i=0;i<24;i++)r(417+i,285,1,52+rnd(8),['#57bccc','#e4fbdf','#98e4cf'][rnd(3)]);
  for(let i=0;i<18;i++)oval(412+rnd(48),338+rnd(9),5,2,'#d3fff2');
  for(let i=0;i<16;i++) {
    const a=i*Math.PI/8,x=452+38*Math.cos(a),y=302+38*Math.sin(a);
    line(452,302,x,y,ink,4);line(453,302,x,y,'#b56942',2);
    line(x,y,452+38*Math.cos(a+Math.PI/8),302+38*Math.sin(a+Math.PI/8),ink,6);
    line(x+1,y+1,453+38*Math.cos(a+Math.PI/8),303+38*Math.sin(a+Math.PI/8),'#de9555',3);
    r(x-1,y-1,4,4,cream);
  }
  oval(454,304,10,10,ink);oval(454,304,7,7,gold);oval(454,304,4,4,slate[2]);
  for(const x of [0,14,40,66,536,552])pine(x,350,48+rnd(25));
}

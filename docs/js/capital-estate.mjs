import { headquarters } from './admiralty.mjs?v=48ba2c5d';
import { ink, cream, gold, slate, pink, foliage } from './estate-pixels.mjs?v=48ba2c5d';

// 原生 560 × 350 像素坐标，同时供场景植被和可点击的外位使用。
export const capitalPlots = {
  heian: [[70,147],[506,146],[152,275],[387,273],[62,230],[156,108],[424,110],[496,230],[153,204],[416,204]],
  market: [[64,143],[506,143],[131,254],[429,254],[49,222],[151,114],[424,112],[512,222],[215,252],[345,252]],
};

// 从正门台阶到南门/曲桥，两院的路面和徽章都与中轴对齐。
function forecourt(p,night,port) {
  const {r,line,oval,crest}=p;
  const stone=night?['#442940','#996173','#ca8966','#ffd58a']:['#6b5153','#b28261','#d1b294','#f9dfb1'];
  const end=night?258:350;
  for(let y=149;y<end;y+=9)for(let i=-1;i<=1;i++) {
    const x=273+i*14;
    r(x,y,14,9,stone[1]);r(x,y,13,8,stone[2]);r(x+1,y,12,1,stone[3]);
  }
  for(const [w,h,c] of [[41,27,stone[0]],[40,26,stone[3]],[38,24,stone[1]],[35,22,stone[3]],[34,21,stone[2]]])oval(280,201,w,h,c);
  for(let i=0;i<24;i++) {
    const a=i*Math.PI/12; r(279+37*Math.cos(a),200+23*Math.sin(a),2,2,stone[3]);
  }
  crest(279,202,2,'#243556');
  headquarters(p,night);
  // 侧院的港区吊机，悬臂朝外，避开正门和外位。
  if(port) {
    const iron='#583644', ochre='#d99436';
    oval(381,163,11,3,stone[1]);r(373,159,17,5,iron);
    for(let j=0;j<7;j++) {
      const y=103+j*8;line(378,y,385,y+8,iron);line(385,y,378,y+8,ochre);
    }
    for(const x of [377,385]){r(x,96,2,64,iron);r(x,97,1,61,gold);}
    line(381,82,407,101,iron);line(381,82,360,101,iron);r(381,82,2,20,iron);
    r(359,100,50,5,iron);r(360,101,48,2,ochre);r(360,101,48,1,gold);r(359,105,9,5,iron);
    r(404,105,1,36,iron);line(404,141,398,147,iron);line(404,141,410,147,iron);p.crate(397,147);
  }
}

function ridge({r,rnd},base,amp,phase,shade,light) {
  const h=t=>Math.round(amp*(.67*Math.sin(t/56+phase)+.28*Math.cos(t/21+phase)+.12*Math.sin(t/8)));
  for(let x=0;x<560;x++) {
    const y=base+h(x)+rnd(2);
    r(x,y,1,100,shade);
    if(h(x+5)>h(x))r(x,y,1,3+rnd(4)+Math.abs(h(x)-h(x+12)),light);
  }
}

function pagoda({r,oval,roof},x,y,floors,night) {
  r(x,y-16,1,18,ink);
  for(let i=0;i<5;i++)oval(x,y-2-2*i,2,1,i%2?gold:ink);
  for(let i=0;i<floors;i++) {
    const w=5+i*2,b=y+i*12;
    r(x-w-2,b+6,w*2+5,16,ink);r(x-w-1,b+8,w*2+2,9,'#a14932');
    for(let j=-w;j<w;j+=5)r(x+j,b+9,3,6,night?gold:'#ebc281');
    roof(x,b,w,6,slate,5);
  }
}

// 立柱间的粉壁、梁枋、青瓦：沿侧院向消失点收窄。
function gallery({r,line},x1,y1,x2,y2,night,near=false) {
  const tile=night?slate:['#29283c','#394152','#53627a','#85949a','#b8c5bd'];
  const plaster=night?'#c27960':'#fae2b5';
  const timber=night?'#883042':'#874234';
  const n=Math.abs(x2-x1),d=Math.sign(x2-x1),h=near?34:22;
  for(let j=0;j<=n;j++) {
    const x=x1+j*d,y=Math.round(y1+(y2-y1)*j/n),a=y-h;
    r(x,a,1,h+3,ink);r(x,a+4,1,h-7,plaster);r(x,a+4,1,5,night?'#963c47':'#c48f69');
    r(x,y-4,1,2,timber);r(x,y-1,1,2,tile[3]);
    if(j%25<3){r(x,a,1,h-1,ink);if(j%25===1)r(x,a,1,h-3,timber);}
    if(near) {
      r(x,y-10,1,5,'#78665e');r(x,y-10,1,1,'#d2bd97');
      if(j%25>3&&j%25<24){r(x,a+9,1,3,'#eab880');r(x,a+11,1,1,'#bb7249');}
    }
    r(x,a-8,1,13,tile[0]);r(x,a-6,1,8,tile[[3,2,2,1][j%4]]);r(x,a+3,1,1,j%4?tile[2]:tile[4]);
  }
  line(x1,y1-h-8,x2,y2-h-8,tile[4]);
}

function grounds({oval,r,rnd,line},layout) {
  const night=layout==='market';
  for (const [x,y] of capitalPlots[layout]) {
    const earth=night?['#50374e','#876071','#b0867d']:['#987153','#c7a46d','#f4d18e'];
    const leaf=night?['#242944','#31504e','#457359','#87a857']:foliage;
    oval(x,y+9,30,7,earth[0]);oval(x-1,y+8,29,7,earth[1]);oval(x-2,y+7,27,6,earth[2]);
    for(let i=0;i<24;i++)r(x-22+rnd(46),y+3+rnd(9),2+rnd(3),1,earth[rnd(3)]);
    for (const d of [-1,1]) {
      const u=x+d*22,h=6+rnd(5);
      oval(u,y+4,7,4,leaf[0]);oval(u-1,y+3,5,3,leaf[2]);oval(u+d*4,y+2-h,4,h,leaf[0]);
      oval(u+d*4-1,y+1-h,3,h-1,leaf[1]);line(u+d*4-2,y-h*2+3,u+d*4-2,y-h,leaf[3]);
      for(let j=0;j<5;j++)r(u-5+rnd(8),y+rnd(3),2,1,leaf[3]);
    }
  }
}

export function heianGarden(p,port) {
  const {r,rnd,line,oval,poly,sky,cloud,tree,roof}=p;
  sky(['#79b9db','#96d1ea','#b6e0ea','#ffe3bd','#f9efcc','#a9d8ce']);
  for(const [x,y,w] of [[4,15,99],[158,21,68],[277,11,100],[432,24,76],[487,18,72]])cloud(x,y,w,'#fff6d8');
  ridge(p,49,21,3.8,'#789ba5','#a0b7ad');ridge(p,67,17,2,'#427e75','#72a373');
  for(let i=0;i<130;i++)r(rnd(560),45+rnd(29),6+rnd(26),1,'#fffae745');
  r(0,68,560,39,'#5da6b6');
  for(let i=0;i<400;i++)r(rnd(560),68+rnd(26),2+rnd(11),1,i%4?'#93ccd1':'#fff4bf');
  for(let i=0;i<28;i++)oval(rnd(380),72+rnd(6),15+rnd(14),4,'#487565');
  pagoda(p,105,19,5,false);
  // 远岸的孤塔与小舟。
  oval(470,70,37,3,'#47726d');r(466,51,9,19,'#586374');
  for(let j=0;j<3;j++){const y=49+j*6;poly([[471,y-4],[461,y+3],[481,y+3]],'#414a64');r(469,y+3,3,3,'#efc581');}
  r(470,40,1,8,ink);poly([[399,78],[403,65],[403,78]],cream);r(395,79,16,2,ink);
  r(0,96,560,254,'#e1b779');
  for(let i=0;i<750;i++) {
    const x=rnd(560),y=98+rnd(252);oval(x,y,3+rnd(17),1+rnd(3),['#f5d99244','#ebc88566','#c9996644'][rnd(3)]);
  }
  for(let i=0;i<2200;i++)r(rnd(560),97+rnd(253),1+rnd(4),1,i%3?'#f4d491':'#c5935f');
  for(const d of [-1,1]) {
    for(let i=0;i<100;i++)oval(280+d*(233+rnd(50)),110+rnd(192),13+rnd(17),5+rnd(6),'#b2ad5e');
    for(let i=0;i<32;i++) {const x=280+d*(217+rnd(61)),y=124+rnd(165);r(x,y,2,3,'#73904a');r(x+1,y-1,2,2,'#ffffb3');}
  }
  gallery(p,66,103,490,103,false);
  gallery(p,66,103,-6,196,false);gallery(p,490,103,566,196,false);
  // 寝殿门楼和两侧渡廊，不与白墙提督府共用屋顶。
  function gate(x,y,w) {
    r(x-w,y-29,w*2,30,ink);r(x-w+2,y-22,w*2-4,18,'#ffe6b4');
    for(let i=-w+2;i<w;i+=8){r(x+i,y-22,5,14,'#975339');r(x+i+1,y-20,1,9,'#f8c679');}
    r(x-8,y-22,17,20,ink);r(x-6,y-19,13,16,'#a64231');r(x,y-18,1,16,ink);
    for (const d of [-1,1]){r(x+3*d,y-11,1,2,gold);r(x+d*(w-4),y-23,2,8,gold);}
    r(x-8,y-27,17,5,ink);r(x-7,y-26,15,1,gold);r(x-4,y-24,9,1,gold);
    for(let i=-w;i<=w;i+=w/2){r(x+i-2,y-29,5,29,'#602835');r(x+i-1,y-28,2,25,'#d26034');r(x+i-3,y-26,7,2,'#ac5335');}
    roof(x,y-39,w-3,11,slate,7);r(x-w-2,y-3,w*2+5,3,'#7c5651');r(x-w-2,y-4,w*2+5,1,cream);
  }
  gate(355,102,24);gate(355,79,17);gate(69,118,28);gate(496,114,27);
  for (const x of [198,407]) {r(x,46,2,57,ink);r(x+1,46,1,55,gold);r(x-5,49,11,25,'#bc3d32');r(x-3,50,2,22,'#f47645');oval(x,59,3,3,cream);}
  for(const [x,y,s] of [[12,113,28],[187,105,17],[544,128,26],[381,100,12]])tree(x,y,s,pink);
  for(const [x,y,s] of [[25,180,13],[523,211,12],[11,244,20],[548,292,23]])tree(x,y,s);
  // 庭中枯山水，石灯笼分列参道两侧。
  for(const [x,y] of [[114,183],[433,253],[223,255],[511,275],[44,272]]) {
    for(const [w,h,c] of [[29,7,'#c0915b'],[28,6,'#efca87'],[22,4,'#c5965d'],[19,3,'#f3d697']])oval(x,y,w,h,c);
    for(const [i,h] of [[-12,7],[-5,12],[5,6]]) {
      oval(x+i,y-h/2,6,h/2,'#5d5056');oval(x+i-1,y-h/2-1,5,h/2-1,'#918175');
      r(x+i-3,y-h,5,1,'#e1c49b');r(x+i+1,y-h+2,1,3,'#736059');
    }
    for(let i=0;i<12;i++)r(x-18+rnd(28),y-2+rnd(4),5,2,rnd(2)?'#76944d':'#9eac54');
  }
  for(const [x,y] of [[246,251],[314,251],[240,295],[320,295]]) {
    oval(x+3,y,8,2,'#986d52');r(x-2,y-13,5,12,'#705a58');r(x-1,y-12,2,10,'#c9b396');
    r(x-4,y-17,9,7,'#4e4650');r(x-2,y-16,5,4,'#ffec93');r(x,y-16,1,4,'#ae795d');
    poly([[x-8,y-16],[x,y-22],[x+8,y-16]],'#555063');r(x-6,y-18,12,1,'#cab798');oval(x,y-23,2,2,'#8e7a70');
  }
  grounds(p,'heian');forecourt(p,false,port);
  for(const d of [-1,1]) {
    const x=d<0?0:560;
    gallery(p,x,275,x+d*-88,350,false,true);gallery(p,x-d*88,350,x-d*237,350,false,true);
    for(let j=0;j<3;j++) {
      const a=x-d*(207+j*11);
      r(a-3,316,6,34,ink);r(a-2,317,3,33,'#963e2f');r(a-1,319,1,30,'#df7543');r(a-4,324,9,3,'#a25735');
    }
    roof(x-d*217,302,25,14,slate,8);
    tree(x-d*34,341,29,pink);tree(x-d*98,352,17);
  }
  for(let i=0;i<130;i++){const x=rnd(560);if(x<182||x>378)r(x,82+rnd(256),2,1,i%2?pink[3]:cream);}
}

// 朱雀坊外的暮色：北面灯市，南岸画舫，主院保留开阔的砖坪。
export function lanternQuay(p,port) {
  const {r,rnd,line,oval,poly,sky,roof,tree}=p;
  sky(['#252150','#393168','#574982','#966093','#e48794','#ffb686']);
  for(let i=0;i<90;i++)r(rnd(560),rnd(54),1+rnd(2),1,'#ffdea4');
  oval(398,36,29,29,'#ffe9b425');oval(398,36,24,24,'#ffe9b441');oval(398,36,20,20,'#fff2c5');
  for(let i=0;i<30;i++)r(rnd(560),38+rnd(33),10+rnd(36),1+rnd(3),'#ea99a87a');
  function lamp(x,y,a=5) {
    oval(x,y,a+6,a+7,'#ff943b23');oval(x,y,a,a+2,'#96253e');oval(x,y,a-1,a+1,'#ef4e2a');oval(x-1,y,a-3,a,'#ffba3d');
    r(x-1,y-a-3,3,2,gold);r(x-2,y+a+1,5,1,gold);r(x,y+a+2,1,4,'#ff6f33');
  }
  function strand(x,y,u,v,count) {
    let last=y;
    for(let i=1;i<=u-x;i++) {
      const t=i/(u-x),b=Math.round(y+(v-y)*t+15*Math.sin(Math.PI*t));
      line(x+i-1,last,x+i,b,ink);last=b;
      if(i%Math.floor((u-x)/count)===0){r(x+i,b,1,6,ink);lamp(x+i,b+8,4);}
    }
  }
  ridge(p,64,13,1.4,'#613a63','#98506a');
  for(let x=0;x<560;x+=14) {
    const y=55+rnd(19);
    r(x,y,16,36,'#4e3763');r(x-2,y,20,3,'#38294e');
    for(let j=0;j<4;j++)r(x+1+j*4,y+6,2,4,rnd(2)?gold:'#e97c6a');
  }
  pagoda(p,59,18,5,true);pagoda(p,490,30,4,true);pagoda(p,181,41,3,true);
  r(0,89,560,185,'#493149');
  for(let j=0;j<21;j++)for(let i=-1;i<34;i++) {
    const x=i*18+j%2*9,y=91+j*9;
    r(x,y,17,8,['#73536c','#785571','#80607b'][rnd(3)]);r(x,y,15,1,'#a07181');
    if(!rnd(4))r(x+2+rnd(7),y+3,4,1,'#966b7e');
  }
  gallery(p,0,105,559,105,true);
  for(let x=0;x<560;x+=68){
    r(x,73,66,21,ink);r(x+2,74,62,18,'#8b3340');
    for(let i=0;i<5;i++) {
      r(x+4+i*12,77,9,13,'#b3503f');
      for(let j=0;j<3;j++)r(x+5+i*12+3*j,78,2,9,(i+j)%3?'#ea7940':'#ffce60');
    }
    roof(x+32,60,26,12,slate,6);
  }
  for(const [w,y] of [[35,70],[22,52],[12,39]]) {
    r(134-w,y,w*2,22,'#66263d');
    for(let i=-w+2;i<w;i+=8) {r(134+i,y+4,6,14,'#dc6237');r(135+i,y+6,4,10,gold);}
    roof(134,y-6,w,10,slate,7);
  }
  for(let x=0;x<560;x+=57){
    for(let j=0;j<4;j++)oval(x,113,33-j*6,27-j*5,'#ff93421e');
    for(let i=0;i<15;i++)r(x-14+rnd(25),108+rnd(27),3+rnd(7),1,'#ffb76677');
  }
  gallery(p,85,105,-4,184,true);gallery(p,475,105,564,184,true);
  for(const x of [4,114,437,553])tree(x,117,18,pink);
  strand(5,63,180,69,8);strand(375,68,548,62,8);
  // 两方荷池夹景，堤边的灯火映入水面。
  for(const x of [54,394]) {
    for(const [j,c] of [[0,ink],[2,'#ddb98b'],[4,'#414367'],[6,'#23607a']])r(x+j,172+j,112-2*j,29-2*j,c);
    for(let i=0;i<40;i++)r(x+7+rnd(87),179+rnd(14),2+rnd(6),1,'#72b0ae');
    for(let i=0;i<10;i++) {
      const a=x+14+rnd(84),b=180+rnd(14);oval(a,b,6,2,'#368066');r(a-4,b-1,6,1,'#93b864');
      if(i%3===0){oval(a,b-3,3,2,'#f77a90');r(a-1,b-5,2,2,cream);}
    }
  }
  for(const x of [35,126,434,525]) {
    r(x-2,129,4,44,ink);r(x-1,130,1,41,'#d64832');r(x-9,133,19,3,ink);
    oval(x,130,3,3,gold);oval(x,173,17,4,'#ffb14966');
    lamp(x-7,146,5);lamp(x+7,147,5);
  }
  for(const x of [0,70,430,503]) {
    r(x,264,62,3,'#cca384');r(x,267,62,1,ink);
    for(let i=1;i<63;i+=12){r(x+i,253,3,12,'#812338');r(x+i,253,1,12,'#d95536');r(x+i,252,3,2,gold);}
    r(x,256,63,2,'#bb3b33');r(x,256,63,1,'#ffad56');r(x,261,63,1,'#f28142');
  }
  for(const x of [170,407]) {
    for(let j=4;j>0;j--)oval(x,217,j*12,j*8,'#ff93391b');
    r(x-2,190,5,29,ink);r(x,191,1,27,gold);r(x-8,193,17,2,ink);lamp(x-6,201,4);lamp(x+6,201,4);
  }
  grounds(p,'market');forecourt(p,true,port);
  for(const x of [3,557])tree(x,201,23,pink);
  // 曲桥下的夜航水面，灯影落在水中。
  r(0,271,560,79,'#282d59');
  for(let i=0;i<1400;i++)r(rnd(560),272+rnd(80),2+rnd(12),1,['#324b75','#346382','#4d5790'][rnd(3)]);
  for(let x=8;x<560;x+=41)for(let i=0;i<26;i++)r(x-10+rnd(18),274+rnd(67),1+rnd(7),1,['#df5f55','#ffb05c','#9e4b69'][rnd(3)]);
  for(const x of [0,332]) {
    r(x,264,228,13,ink);r(x,264,228,4,'#cf8066');
    for(let i=0;i<228;i+=14)r(x+i,270,11,4,'#654566');
  }
  function shop(x,w,p) {
    r(x-w,223,2*w,42,ink);r(x-w+3,228,2*w-6,32,'#802e44');
    for(let i=4;i<2*w-7;i+=9) {
      r(x-w+i,234,7,19,'#ffad41');r(x-w+i,236,4,13,'#fff0a3');r(x-w+i,240,7,1,'#ac4451');
      r(x-w+i,254-rnd(4),7,5,['#e24635','#d9873d','#44877c'][rnd(3)]);
    }
    r(x-w,257,2*w,2,gold);roof(x,214,w-6,13,p,7);
    for(const dir of [-1,1])lamp(x+dir*(w-1),242);
  }
  for(const [x,w] of [[3,18],[557,18]])shop(x,w,slate);
  for(let i=-69;i<=69;i++) {
    const y=255+Math.round(i*i/175);
    r(280+i,y,1,12+Math.floor(i*i/255),ink);r(280+i,y,1,9,'#b93c38');r(280+i,y,1,2,'#ffba64');
    r(280+i,y-9,1,3,'#a72c38');r(280+i,y-10,1,1,gold);
    if(i%10===0){r(279+i,y-13,3,14,'#dc5036');r(279+i,y-14,3,2,cream);}
  }
  for(const x of [218,342]){r(x,231,3,49,ink);lamp(x+1,237,7);}
  function barge(x,y) {
    oval(x,y+3,56,4,'#1c2045');poly([[x-56,y-15],[x+52,y-15],[x+40,y],[x-44,y]],ink);
    r(x-43,y-11,83,4,'#bc3b3a');r(x-48,y-15,94,2,gold);r(x-26,y-34,50,18,'#77213a');
    for(let j=-22;j<=20;j+=9)r(x+j,y-31,7,13,'#ffbc4c');
    roof(x,y-42,21,9,slate,6);lamp(x-27,y-25);lamp(x+26,y-25);
    for(let i=0;i<12;i++)r(x-42+rnd(74),y+3+rnd(9),3+rnd(8),1,'#ff8065');
  }
  barge(101,328);barge(464,341);
  for(const x of [101,464]) {
    const y=x===101?328:341;
    for(const d of [-1,1]){line(x+d*45,y-12,x+d*57,y-21,gold,2);r(x+d*33,y-29,1,16,ink);lamp(x+d*33,y-26,4);}
    for(let j=-38;j<40;j+=6)r(x+j,y-9,3,2,gold);
  }
  for(const x of [11,550])tree(x,357,21,pink);
}

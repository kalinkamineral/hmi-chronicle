import { headquarters } from './admiralty.mjs';
import { ink, cream, gold, foliage, marble, ivory, jade } from './estate-pixels.mjs';

// 与四处内陆庄园共用画笔和主楼。海湾的堤岸留出原有十个外位。
export function harbor(p) {
  const { r, rnd, line, oval, poly, sky, cloud, crest, pave, pennant, crate, tree, prop } = p;
  sky(['#4386c8','#5caede','#7dcfe8','#95ddf1','#b5edf0','#e3f6e8']);
  oval(453,37,21,21,'#ffecac'); oval(453,37,18,18,'#fffada');
  for(let i=0;i<16;i++) cloud(rnd(570)-45,12+rnd(53),27+rnd(62),i%3?'#efffed':'#c3edf7');
  for(const [x,y] of [[109,28],[122,22],[133,34],[397,41]]) {
    line(x-4,y,x,y+2,jade[1]); line(x,y+2,x+4,y-1,jade[1]);
  }
  for(let x=0;x<560;x++) {
    const y=68+Math.round(Math.sin(x/35)*8 + Math.cos(x/12)*5)+rnd(3);
    r(x,y,1,87-y,'#6fafaa'); r(x,y,1,4,'#9bceae');
  }
  r(0,83,560,267,'#247aa1'); r(0,84,560,87,'#49bdd0');
  for(let y=83;y<350;y++) for(let i=0;i<19;i++) {
    const x=rnd(560);
    r(x,y,2+rnd(12),1,Math.abs(x-451)<rnd(45)?'#fff5bf':['#185994','#2885ab','#78e5dc','#419ec2'][rnd(4)]);
  }
  function boat(x,y,k) {
    oval(x,y+2,k+2,2,jade[0]);
    poly([[x-k,y-5],[x+k,y-5],[x+k-5,y+1],[x-k+4,y+1]],ink);
    r(x-k,y-5,k*2,2,'#de6442'); r(x,y-k*2,1,k*2-5,ink);
    poly([[x-1,y-k*2+2],[x-2,y-7],[x-k+2,y-8]],cream);
    poly([[x+2,y-k*2+7],[x+2,y-7],[x+k-1,y-7]],'#ffa852');
    r(x-k-6,y+3,k,1,'#c7ffff');
  }
  boat(83,91,11);boat(405,91,9);
  // 左岸的红白灯塔与防波堤。
  for(let i=0;i<23;i++) oval(rnd(58),91+rnd(8),6+rnd(6),3,slateColor(i));
  function slateColor(i){return [jade[1],marble[1],jade[0]][i%3];}
  for(let j=0;j<52;j++) {
    const a=6+Math.floor(j/12),y=j+42;
    r(31-a,y,2*a+1,1,ink); r(32-a,y,2*a-1,1,j%24<12?'#cd4240':marble[2]);
    r(32-a,y,a+1,1,j%24<12?'#ff7754':cream);
  }
  r(20,40,23,4,ink);r(24,28,15,12,ink);r(26,30,11,9,gold);r(30,30,3,9,cream);
  poly([[19,29],[31,17],[44,29]],ink);poly([[23,27],[31,19],[40,27]],'#e44d39');
  for(const y of [49,73,86])r(30,y,3,6,ink);
  // 石砌码头，临水一侧留出木栈桥。
  for(let x=26;x<534;x++) {
    const edge=Math.max(0,Math.abs(x-280)-217);
    const start=98+Math.round(edge*.9), end=274-Math.round(edge*.75);
    r(x,start,1,end-start+17,jade[0]); r(x,end,1,14,marble[x%13?1:0]);
    r(x,start,1,end-start,foliage[3]); r(x,start,1,3,cream);r(x,end-4,1,6,marble[3]);
    if(x%5===0) r(x,end+17+rnd(5),6,1,'#aeffef');
  }
  for(let i=0;i<1700;i++)r(45+rnd(470),117+rnd(134),2+rnd(5),1,i%3?'#93c856':'#699d4b');
  pave(160,129,240,40,marble); pave(248,163,64,112,marble);
  pave(50,181,460,24,ivory);
  for(const [a,b,c] of [[52,37,ink],[50,35,cream],[46,32,jade[2]],[41,28,gold],[39,26,marble[4]]])oval(280,216,a,b,c);
  for(let i=0;i<32;i++) {const t=i*Math.PI/16;r(279+44*Math.cos(t),215+30*Math.sin(t),2,2,cream);}
  crest(279,216,3,jade[0]); headquarters(p);
  for(const d of [-1,1]) {
    const x=280+d*113;
    pennant(x,80,74,d); prop('flowers',x,154);tree(280+d*240,187,17);
    for(let i=0;i<5;i++) prop('flowers',280+d*(70+i*30),269);
  }
  for(let j=0;j<11;j++) {
    const y=274+j*7;
    r(245,y,71,7,ink);r(246,y,69,6,'#b36a4b');r(246,y,69,2,'#f3ad69');
    r(263+rnd(33),y+3,7,1,'#975044');
  }
  for(const x of [245,315])for(const y of [283,315,346]) {
    r(x-3,y-12,7,18,ink);r(x-2,y-11,4,16,'#985445');oval(x,y-12,4,2,gold);
  }
  crate(257,281);crate(263,295);boat(171,337,32);boat(385,326,23);
  for(let j=0;j<14;j++){const x=452+rnd(102);r(x,330+rnd(19),5+rnd(16),1,'#e1fff5');}
}

export function ornaments({r,rnd,line,oval}) {
  return (name,x,y) => {
    oval(x,y,14,3,'#21203947');
    if (name==='palm') {
      r(x-6,y-9,13,9,ink);r(x-5,y-8,11,7,ivory[2]);r(x-7,y-10,15,3,cream);
      line(x,y-10,x+1,y-30,ivory[0],3);
      for(const d of [-1,1]) for(let i=0;i<4;i++) for(let j=0;j<14-i;j++) {
        const v=y-29+(i-1)*j/2-5*Math.sin(j/4);
        r(x+1+d*j,v,1,5,foliage[0]);r(x+1+d*j,v,1,3,foliage[4-i]);
      }
    } else if(name==='bench') {
      for(const d of [-1,1]) r(x+d*10,y-12,2,13,ink);
      for(const h of [5,9,13]) {r(x-13,y-h,27,3,ink);r(x-12,y-h,25,2,ivory[2]);}
    } else {
      const blue=name==='blue';
      for(let j=-13;j<=13;j+=3){
        const v=y-4-rnd(blue?9:4);oval(x+j,v,4,4,foliage[1]);oval(x+j,v-2,3,3,foliage[2]);
        r(x+j,v-4,3,3,blue?'#7dbaff':'#f55661');r(x+j,v-5,2,2,blue?'#deedff':cream);
      }
    }
  };
}

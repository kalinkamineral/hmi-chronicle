import { ink, cream, gold, copper, foliage } from './estate-pixels.mjs?v=17935cd2';

// 五地以同一条中轴 (280) 和门槛 (144) 接各自的庭院。夜景只换受光，不换立面。
export function headquarters({r,line,oval,poly,roof,steps,crest},night=false) {
  const stone=night ? ['#41283f','#885669','#c18678','#ffce97','#fff1c1']
                    : ['#513b4b','#997573','#caac94','#f4e3bf','#fff9da'];
  const tile=night ? ['#491f39','#87283b','#c54430','#ee7131','#ffbc51'] : copper;
  const [edge,shade,sand,wall,light]=stone;
  const glass=night?'#ff9d35':'#487ca0', gleam=night?'#fff09a':'#abdfdd';
  function block(x,y,w,h) {
    r(x,y,w,h,edge);r(x+1,y+1,w-2,h-2,sand);r(x+2,y+2,w-6,h-5,wall);
    for(let i=0;i<h-6;i+=5) {
      r(x+1,y+i+2,i%2?4:6,4,light);r(x+w-(i%2?6:8),y+i+2,i%2?5:7,4,sand);
    }
    r(x,y+h-5,w,5,edge);r(x+1,y+h-4,w-2,3,shade);r(x+1,y+h-4,w-2,1,light);
  }
  // 分层画券石、拱腹阴影及后退的玻璃窗；底层敞廊留暗，中央为木门。
  function arch(x,y,a,h,open=false,door=false) {
    const cy=y+a,base=y+h;
    for(const [d,c] of [[0,shade],[1,light],[2,edge],[3,ink]]) {
      oval(x,cy,a-d,a-d,c);r(x-a+d,cy,2*(a-d)+1,base-cy,c);
    }
    r(x-1,y-1,3,4,sand);r(x-1,y-1,2,3,light);
    r(x-a-1,cy,4,2,sand);r(x+a-2,cy,4,2,sand);r(x-a-1,cy,4,1,light);r(x+a-2,cy,4,1,light);
    if(door) {
      for(let i=-5;i<6;i+=3)r(x+i,cy+3,2,base-cy-3,'#a24b32');
      r(x-6,cy+2,13,1,gold);r(x,cy+3,1,base-cy-3,ink);
      for(const d of [-1,1])r(x+d*2,base-8,1,2,gold);
    } else if(open) {
      r(x-4,cy+2,8,base-cy-2,night?'#a14839':'#50506a');r(x-3,cy+4,6,base-cy-5,ink);
      r(x-2,cy+5,4,6,night?gold:'#526683');r(x,cy+5,1,6,edge);
    } else {
      oval(x,cy,a-4,a-4,glass);r(x-a+4,cy,2*a-7,base-cy-2,glass);
      r(x-a+5,cy-1,1,base-cy-4,gleam);r(x,cy-a+3,1,base-cy+a-4,ink);
      r(x-a+3,cy+1,2*a-5,1,ink);r(x-a+3,base-6,2*a-5,1,edge);
      r(x-a,base-1,2*a+1,2,shade);r(x-a,base-1,2*a+1,1,light);
    }
  }
  poly([[181,124],[370,124],[392,153],[207,153]],'#351b4259');
  // 后退的两翼，屋脊低于主楼二层窗台。
  for(const d of [-1,1]) {
    const x=280+d*69;
    block(x-24,98,49,46);
    if(d<0)for(const off of [-13,0,13])arch(x+off,111,6,20);
    else for(const off of [-11,0,11]) {
      r(x+off,111,4,8,shade);r(x+off+1,112,2,6,glass);
    }
    roof(x,88,15,12,tile);r(x-23,104,47,3,shade);r(x-23,105,47,1,sand);
    r(x-24,135,49,2,sand);r(x-24,135,49,1,light);
  }
  block(228,63,105,83);
  roof(280,49,43,14,tile);
  r(229,67,103,3,shade);r(230,68,99,1,sand);
  for(let i=-2;i<=2;i++) {
    const x=280+i*18;
    oval(x,75,4,4,sand);oval(x,75,3,3,ink);oval(x,75,2,2,glass);
    r(x-3,75,7,1,light);r(x,72,1,7,light);
    arch(x,81,8,23);arch(x,111,i===0?9:8,30,true,i===0);
  }
  for(const y of [105,141]) {
    r(226,y,109,5,edge);r(227,y,107,2,light);r(227,y+2,107,1,sand);r(229,y+3,103,1,shade);
  }
  // 左翼花台与右侧露梯错开，梯脚落在侧院，不横穿窗洞。
  for(let i=0;i<16;i++) {
    const x=187+i*2,y=140-(i*7%5);
    oval(x,y,4,4,foliage[0]);oval(x,y-1,3,3,foliage[2]);r(x-2,y-3,3,1,foliage[4]);
    if(i%3===0)r(x-1,y-2,2,2,i%2?cream:'#f37c78');
  }
  r(182,142,40,6,edge);r(183,143,38,4,sand);r(183,143,38,1,light);
  poly([[330,105],[370,144],[330,144]],shade);
  for(let j=0;j<12;j++) {
    const x=328+j*3,y=106+j*3;
    r(x,y,16,4,edge);r(x,y,16,2,sand);r(x,y,16,1,light);
  }
  for(const x of [327,343]) {
    line(x,101,x+37,138,edge,4);line(x,100,x+37,137,sand,3);line(x,100,x+37,137,light);
    for(const j of [0,36]) {
      r(x+j-1,99+j,5,8,shade);r(x+j-1,99+j,4,6,wall);r(x+j-2,98+j,6,2,light);
    }
  }
  steps(280,146,19,4,stone);
  // 纹章来自实际驻地制度，挂在侧柱，保持两层券廊连续。
  for(const d of [-1,1]) {
    const x=280+d*48;
    r(x-8,71,17,24,edge);poly([[x-8,95],[x+8,95],[x,100]],edge);
    r(x-7,72,15,22,gold);poly([[x-7,94],[x+7,94],[x,99]],gold);
    r(x-6,73,13,20,'#1c4066');poly([[x-6,93],[x+6,93],[x,97]],'#1c4066');
    crest(x,84,1,cream);r(x-10,70,21,2,shade);r(x-10,70,21,1,gold);
  }
}

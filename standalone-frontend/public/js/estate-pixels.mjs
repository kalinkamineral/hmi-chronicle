// 只共享画笔和小构件。所有坐标都是 560 × 350 全景的原生像素，不使用矢量抗锯齿。
export const ink = '#30263f', gold = '#ffcb65', cream = '#fff0bd';
export const copper = ['#612e3e','#a04432','#df6431','#fa9b40','#ffe285'];
export const jade = ['#19304e','#20516a','#2e7990','#52b2b1','#b7edc4'];
export const slate = ['#201d40','#30325c','#414975','#6575a0','#99a8cf'];
export const pink = ['#713150','#ae4467','#e16b87','#ffabb0','#ffdebf'];
export const foliage = ['#163d46','#22604e','#418049','#7eb447','#c4dc68'];
export const ivory = ['#694457','#af7866','#dba480','#ffdfa0','#fff2c3'];
export const marble = ['#474064','#82768a','#b5aca7','#e5d7bf','#ffefd2'];

export function brushes(ctx,art,port) {
  let seed=719;
  function rnd(n) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(seed/4294967296*n);
  }
  function r(x,y,w,h,c) {
    ctx.fillStyle=c;
    ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
  }
  function line(x,y,u,v,c,width=1) {
    const n=Math.ceil(Math.max(Math.abs(x-u),Math.abs(y-v)))||1;
    for(let i=0;i<=n;i++)r(x+(u-x)*i/n,y+(v-y)*i/n,width,width,c);
  }
  function oval(x,y,a,b,c) {
    for(let i=-b;i<=b;i++) {
      const half=Math.floor(a*Math.sqrt(1-(i/(b+.35))**2));
      r(x-half,y+i,half*2+1,1,c);
    }
  }
  function poly(points,c) {
    const ys=points.map(p=>p[1]);
    for(let y=Math.min(...ys);y<Math.max(...ys);y++) {
      const cuts=[];
      points.forEach(([x1,y1],i)=>{
        const [x2,y2]=points[(i+1)%points.length];
        if ((y1>y)!==(y2>y))cuts.push(Math.round(x1+(x2-x1)*(y-y1)/(y2-y1)));
      });
      cuts.sort((a,b)=>a-b);
      for(let j=0;j<cuts.length;j+=2)r(cuts[j],y,cuts[j+1]-cuts[j]+1,1,c);
    }
  }
  function prop(name,x,y) {
    const img=art[name];
    oval(x,y-2,Math.floor(img.width*.46),3,'#21203947');
    ctx.drawImage(img,x-Math.floor(img.width/2),y-img.height);
  }
  function sky(colors) {
    colors.forEach((c,i)=>r(0,i*15,560,15,c));
    for(let i=1;i<colors.length;i++)for(let j=0;j<36;j++)r(rnd(560),i*15-2+rnd(4),5+rnd(18),1,colors[i]);
  }
  function cloud(x,y,w,c) {
    r(x,y,w,2,c);
    for(let i=0;i<9;i++) {
      const a=rnd(w-12), h=2+Math.floor(Math.sin(Math.PI*a/w)*rnd(9));
      r(x+a,y-h,10+rnd(15),h,c);
    }
  }
  function tree(x,y,size,p=foliage) {
    const h=size*2;
    oval(x+4,y,size,4,'#191d3a52');
    r(x-3,y-h,7,h,ink);r(x-2,y-h,4,h-1,'#754253');r(x-1,y-h,1,h-3,'#cc8d65');
    for(const dir of [-1,1])line(x,y-size*.5,x+dir*size*.7,y-size*1.6,ink,3);
    for(let i=0;i<23;i++) {
      const dx=(rnd(size*2)-size)*.82, dy=(rnd(size)-size*.5)*.8+Math.abs(dx)*.45;
      const a=Math.round(size*.32)+rnd(4), b=Math.round(a*.8);
      const u=x+dx,v=y-h+dy;
      oval(u,v,a,b,p[0]);oval(u,v-1,a-1,b-1,p[1]);oval(u-1,v-3,a-2,b-2,p[2]);
      for(let j=0;j<10;j++)r(u-a+1+rnd(a*2-3),v-b-1+rnd(b),2+rnd(3),1+rnd(2),p[2+rnd(3)]);
    }
  }
  function pave(x,y,w,h,p,step=16) {
    r(x,y,w,h,p[1]);
    for(let j=0;j<h;j+=8)for(let i=-((j/8)%2)*step/2;i<w;i+=step){
      const u=x+Math.max(i,0), a=Math.min(i+step,w)-Math.max(i,0)-1;
      r(u,y+j,a,7,p[2]);r(u+1,y+j+1,a-1,6,p[3]);r(u+1,y+j,a-2,1,p[4]);
      if(rnd(3)===0)r(u+2,y+j+3,3,1,p[2]);
    }
  }
  function steps(x,y,w,n,p) {
    for(let i=0;i<n;i++) {
      const a=w+i*2;
      r(x-a,y+4*i,2*a+1,4,p[0]);r(x-a,y+4*i,2*a+1,2,p[4]);r(x-a,y+4*i+2,2*a+1,1,p[2]);
      for(const s of [-1,1]) {r(x+s*(a+2)-3,y+i*4-4,6,8,p[1]);r(x+s*(a+2)-3,y+i*4-4,6,3,p[4]);}
    }
  }
  function crest(x,y,k,c) {
    const rows=port ? ['.....###.....','....#...#....','....#...#....','.....###.....','......#......','...#######...','......#......','......#......','#.....#.....#','###...#...###','.##...#...##.','..##..#..##..','....#####....','......#......'] : ['......#......','.....###.....','.....###.....','....#####....','..#..###..#..','.###..#..###.','#####.#.#####','.###########.','...#######...','......#......','...#######...','......#......','.....###.....'];
    rows.forEach((row,j)=>[...row].forEach((v,i)=>{if(v==='#')r(x+(i-6)*k,y+(j-7)*k,k,k,c);}));
  }
  function pennant(x,y,h,dir=1) {
    r(x,y,2,h,ink);r(x,y,1,h,gold);oval(x,y,2,2,cream);
    for(let i=1;i<25;i++) {
      const u=x+dir*i,v=y+3+Math.round(1.7*Math.sin(i/5));
      r(u,v,1,10-Math.floor(i/5),'#902343');r(u,v,1,8-Math.floor(i/5),'#f14940');r(u,v,1,1,'#ffb55b');
    }
  }
  function roof(x,y,half,h,p,up=0) {
    for(let j=0;j<h;j++) {
      const a=half+Math.round(j*12/h);
      r(x-a,y+j,2*a+1,1,p[1]);
      for(let i=-half;i<=half;i+=4){
        const u=x+i*a/half;
        r(u,y+j,3,1,p[j%5===4?1:2]);r(u,y+j,1,1,p[j%5===4?2:3]);
      }
    }
    for(let i=-half-14;i<=half+14;i++) {
      const v=y+h-Math.round(Math.max(0,Math.abs(i)-half)**2*up/196);
      r(x+i,v,1,4,p[0]);r(x+i,v,1,1,p[4]);if(i%4===0)r(x+i,v+2,2,1,p[3]);
    }
    r(x-half-1,y-2,2*half+3,3,p[0]);r(x-half,y-2,2*half,1,p[4]);
    for(const d of [-1,1]){
      line(x+d*half,y,x+d*(half+12),y+h-up,p[0],2);line(x+d*(half-1),y,x+d*(half+11),y+h-up,p[4]);
      if(up)oval(x+d*half,y-3,2,2,gold);
    }
  }
  function crate(x,y) {
    r(x,y,15,14,ink);r(x+1,y+1,13,12,'#b3633b');r(x+2,y+2,11,9,'#77404a');
    line(x+2,y+2,x+12,y+11,'#e9984c',2);line(x+2,y+11,x+12,y+2,'#d57b49',2);r(x+1,y+1,13,1,gold);
  }
  return {r,rnd,line,oval,poly,sky,cloud,tree,prop,pave,steps,crest,pennant,roof,crate};
}

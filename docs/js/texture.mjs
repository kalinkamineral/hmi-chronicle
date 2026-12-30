// 只供显示：在独立线程中按需读取玩家选定目录里的 DDS。
const DXT1=0x31545844, DXT3=0x33545844, DXT5=0x35545844;
function decode(view, width, height, type) {
  const out=new ImageData(width,height), pixels=out.data;
  if(type===0){ // 地标与超事件中的未压缩 BGRA8
    for(let i=0;i<pixels.length;i+=4){
      pixels[i]=view.getUint8(i+2);pixels[i+1]=view.getUint8(i+1);
      pixels[i+2]=view.getUint8(i);pixels[i+3]=view.getUint8(i+3);
    }
    return out;
  }
  const colors=new Uint8Array(12),alpha=new Uint8Array(8);
  function rgb565(i,c){
    colors[i]=Math.round((c>>11)*255/31);
    colors[i+1]=Math.round(((c>>5)&63)*255/63);
    colors[i+2]=Math.round((c&31)*255/31);
  }
  let pos=0;
  for(let y=0;y<height;y+=4)for(let x=0;x<width;x+=4) {
    if(type===DXT5){
      const a=alpha[0]=view.getUint8(pos), b=alpha[1]=view.getUint8(pos+1);
      const n=a>b?7:5;
      if(n===5){alpha[6]=0;alpha[7]=255;}
      for(let j=1;j<n;j++)alpha[j+1]=Math.floor(((n-j)*a+j*b)/n);
    }
    if(type!==DXT1)pos+=8;
    const c=view.getUint16(pos,true), d=view.getUint16(pos+2,true), transparent=type===DXT1 && c<=d;
    rgb565(0,c);rgb565(3,d);
    for(let i=0;i<3;i++){
      const a=colors[i],b=colors[3+i];
      colors[6+i]=transparent?(a+b)>>1:Math.floor((2*a+b)/3);
      colors[9+i]=transparent?0:Math.floor((a+2*b)/3);
    }
    let indices=view.getUint32(pos+4,true);
    for(let j=0;j<16;j++){
      const u=x+(j&3), v=y+(j>>2), k=(indices&3)*3;indices>>>=2;
      if(u>=width||v>=height)continue;
      const q=4*(width*v+u),bit=j*3;
      pixels[q]=colors[k];pixels[q+1]=colors[k+1];pixels[q+2]=colors[k+2];
      if(type===DXT5)pixels[q+3]=alpha[(view.getUint16(pos-6+(bit>>3),true)>>(bit&7))&7];
      else if(type===DXT3)pixels[q+3]=((view.getUint8(pos-8+(j>>1))>>((j&1)*4))&15)*17;
      else pixels[q+3]=transparent&&k===9?0:255;
    }
    pos+=8;
  }
  return out;
}
function bounds(image,mode){
  const {width:w,height:h,data}=image;
  if(mode==='cg')return [0,0,w,h];
  let left=w,right=0,top=h,bottom=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>12){
    if(x<left)left=x;if(x>=right)right=x+1;if(y<top)top=y;bottom=y+1;
  }
  if(bottom===0)throw Error('立绘没有可见像素');
  const bh=bottom-top,bw=right-left;
  if(mode==='full'){
    const pad=Math.max(2,Math.round(bh*.025)),x=Math.max(0,left-pad),y=Math.max(0,top-pad);
    return [x,y,Math.min(w,right+pad)-x,Math.min(h,bottom+pad)-y];
  }
  let u=w,v=0;
  for(let y=top;y<top+bh*.28;y++)for(let x=left;x<right;x++)if(data[(y*w+x)*4+3]>20){u=Math.min(u,x);v=Math.max(v,x);}
  const bias=v-u>bw*.72?.45:.78, center=(left+right)*(1-bias)/2+(u+v)*bias/2;
  const ratio=mode==='avatar'?1:.8;
  const dy=Math.min(h,w/ratio,Math.max(1,bh*(mode==='avatar'?.46:.62))),dx=dy*ratio;
  return [Math.max(0,Math.min(w-dx,center-dx/2)),Math.max(0,Math.min(h-dy,top-dy*.055)),dx,dy];
}
async function render(file,mode,max){
  if(!/\.dds$/i.test(file.name))return file;
  const head=new DataView(await file.slice(0,128).arrayBuffer());
  if(head.byteLength!==128||head.getUint32(0,true)!==0x20534444||head.getUint32(4,true)!==124)throw Error('DDS 文件头无效');
  const w=head.getUint32(16,true),h=head.getUint32(12,true),type=head.getUint32(84,true);
  const bgra=type===0 && [32,0xff0000,0xff00,0xff,0xff000000].every((v,i)=>head.getUint32(88+4*i,true)===v);
  if(!bgra && ![DXT1,DXT3,DXT5].includes(type))throw Error('仅支持 DXT1 / DXT3 / DXT5 / BGRA8');
  const size=bgra?w*h*4:Math.ceil(w/4)*Math.ceil(h/4)*(type===DXT1?8:16);
  // 超事件有 16044 × 455 的横幅，仍限制单张像素总量。
  if(!w||!h||w>16384||h>8192||w*h>16777216||file.size<128+size)throw Error('纹理过大或数据不完整');
  const image=decode(new DataView(await file.slice(128,128+size).arrayBuffer()),w,h,type);
  const rect=bounds(image,mode),source=new OffscreenCanvas(w,h);
  source.getContext('2d').putImageData(image,0,0);
  const k=Math.min(1,max/rect[2],2400/rect[3]);
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(rect[2]*k)),Math.max(1,Math.round(rect[3]*k)));
  const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
  ctx.drawImage(source,...rect,0,0,canvas.width,canvas.height);
  source.width=1;
  return canvas.convertToBlob({type:'image/webp',quality:.91});
}
self.onmessage=async({data:{file,mode,width}})=>{
  try {self.postMessage({image:await render(file,mode,width)});}
  catch(err){self.postMessage({error:`${file.name}：${err.message}`});}
};

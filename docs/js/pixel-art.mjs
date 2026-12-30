// 从实际演武舞台的像素布景和动作帧合成军籍卡，按兵种共享。
import { getTerrainPlate, resolveUnitArchetype, preloadBattleAssets } from './battle-stage.mjs';
import { brushes, ink, cream, gold, copper, jade, slate } from './estate-pixels.mjs';

let library;
export function loadPixelArt(catalog) {
  return library ??= paint(catalog);
}
async function paint(catalog) {
  const {sheet,manifest,props}=await preloadBattleAssets();
  if (!sheet || Object.values(props).some(img=>!img)) throw Error('战阵素材未能加载，请刷新页面。');
  const images={},cards=new Map();
  const canvas=document.createElement('canvas');canvas.width=160;canvas.height=100;
  const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
  for(const def of catalog.regiments) {
    const kind=resolveUnitArchetype({name:def.name,category:def.unitClass});
    const row=manifest.rows[kind+':player'];
    if (!cards.has(row)) {
      const ground=getTerrainPlate(['平原','戈壁','沙漠','驿道'][(row/2)%4]);
      ctx.drawImage(ground,80,0,320,196,0,0,160,100);
      for(const [x,y,w,frame] of [[4,28,60,1],[96,28,60,1],[32,13,96,0]]) {
        ctx.drawImage(sheet,frame*64,row*56,64,56,x,y,w,w*7/8);
      }
      cards.set(row,canvas.toDataURL());
    }
    images[def.art]=cards.get(row);
  }
  canvas.width=canvas.height=48;
  const {r,line,oval,roof,poly,crate,pennant}=brushes(ctx,{},true);
  function icon(key,i,camp) {
    ctx.clearRect(0,0,48,48);
    const tile=[jade,copper,slate][i%3];
    oval(24,41,21,4,'#35294670');
    if(key==='fac_construction') {
      for(const x of [7,15])r(x,5,3,36,ink);
      for(let y=9;y<41;y+=8){line(9,y,15,y+8,gold,2);line(15,y,9,y+8,ink);}
      r(3,8,42,4,ink);r(3,9,42,2,gold);r(34,11,1,16,ink);crate(27,27);
    } else if(camp) {
      pennant(23,5,13);
      poly([[2,42],[23,13],[46,42]],ink);poly([[5,40],[23,16],[42,40]],tile[3]);
      poly([[10,40],[23,16],[30,40]],cream);poly([[16,41],[23,27],[27,41]],ink);
      if(i%2)crate(31,28);
    } else {
      const top=i%2?18:24;
      r(7,top,34,42-top,ink);r(9,top,30,40-top,cream);
      if(i%2) {r(15,9,18,11,ink);r(17,9,14,10,tile[3]);roof(24,7,0,5,tile);}
      for(const x of [12,30]){r(x,29,6,7,ink);r(x+1,30,4,5,jade[3]);}
      r(20,30,8,11,ink);oval(24,30,4,4,ink);r(22,31,4,9,copper[1]);
      roof(24,top-6,9,9,tile,i%3?2:0);
      if(i%4===0) pennant(19,3,14);
    }
    images[`assets/manor/${key}.webp`]=canvas.toDataURL();
  }
  catalog.facilities.forEach((f,i)=>icon(f.sprite,i,f.camp));
  catalog.court.forEach((f,i)=>icon(f.id,i,false));
  icon('fac_construction',0,false);
  return images;
}

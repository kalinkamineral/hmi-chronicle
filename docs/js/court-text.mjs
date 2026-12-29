// Web-only summaries. The full local game uses its separate localization files.
export const courtText=Object.fromEntries([
  ['花洒淋浴','为浴房接通冷热水管，调节出水温度。'],
  ['水循环式空调','让凉水沿墙内管道循环，为夏日的厅堂降温。'],
  ['水热地暖','从地板下铺设热水管道，让暖意从脚边升起。'],
  ['宫廷无鞋化','在门廊设置换鞋处，入室后不再带入院中的沙尘。']
].map(([title,description],i)=>['court'+i,{title,facility:title,description,event:description}]));

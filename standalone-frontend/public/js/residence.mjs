const coast = new Set('卑尔根 皮兰 君士坦丁堡 亚历山大 加沙 即墨 魔都·华亭 广州 大光 亚丁 巴塞罗那 巴里 威尼斯 塞萨洛尼基 雅典 的黎波里 晋江 博多 霍尔木兹 麻实吉 须门那 古里 爱丁堡 都柏林 热那亚 马赛 巴勒莫 突尼斯'.split(' '));
const desert = new Set('瓜州 敦煌 常乐 雍归 莫高 寿昌 龙勒 阳关 酒泉 张掖 武威 哈密 可失合儿 于阗 苦叉 吐鲁番 木鹿 布哈拉 麦加 加奥'.split(' '));
const market = new Set('长安 洛阳 开封 成都 江宁 江都 钱塘 太原 彭城 南郑 襄阳'.split(' '));
export function scenery(name, manor, port) {
  if (!manor) return { landscape:'camp', label:'野外行营' };
  const landscape = name === '平安京' ? 'heian' : coast.has(name) ? 'coast' : desert.has(name) ? 'desert' : market.has(name) ? 'market' : 'valley';
  const label = { coast: '海岸', desert: '沙漠', market: '街市', heian: '京苑', valley: '河谷' }[landscape];
  const building = port ? '港区庄园' : '庄园';
  return { landscape, label: `${label} · ${building}` };
}

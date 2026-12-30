'use strict';
// 只转换独立版资料、地图数据与旧档中的系统字段，不改玩家输入、历史正文或卡源。
function portNames(text) {
  return text.replace(/靖海军(?:制度|制)?|舰队制/g, '港区制');
}
function prepareContent(world, assets) {
  for (const site of assets.sites) {
    site.gov = portNames(site.gov);
    if (site.note) site.note = portNames(site.note);
  }
  const sheet = Object.values(world.template).find(s => s.name === '据点表');
  const gov = sheet.content[0].indexOf('实行政体');
  for (const row of sheet.content.slice(1)) row[gov] = portNames(row[gov]);
  for (const entry of world.lore) {
    entry.comment = portNames(entry.comment.replace('港区与舰队制｜','港区制｜'));
    entry.keys = [...new Set(entry.keys.map(k => ['舰队制','靖海军'].includes(k) ? '港区制' : k))];
    entry.content = portNames(entry.content
      .replace('港区的舰队制、靖海军','港区制')
      .replace('港区制又称舰队制','港区制')
      .replace('靖海军分文武差遣','瓜州、灵武等地分文武差遣')
      .replace('靖海军承袭港区体制，','在实行港区制的军镇，')
      .replaceAll('舰队制或靖海军','港区制')
      .replace('守在瓜州行靖海军的规矩','在瓜州按港区制办事')
      .replaceAll('张长春靖海军','张长春')
      .replace('直辖城镇的结账日期、日税应收与实收','直辖领地的结账日期、月税应收与实收')
      .replace('城外村舍与军堡不另列市税。','村舍不另列市税，攻下的军堡按直辖税账计。每月初一先查港区治安，再收税发饷。常备军驻守也领饷，集结出征加饷，行军购粮，围城与强攻另支工料；库银不足，后续收入先抵欠款。'));
  }
}
module.exports = {portNames, prepareContent};

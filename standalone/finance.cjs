'use strict';
const { strategy, need } = require('./rules.cjs');
const vassals = require('./vassals.cjs');

// 只用兵种原价分档；驻地招募折扣不改变此后每月军饷。
function unitRates(def) {
  return { upkeep: Math.ceil(def.cost / 25), fieldPay: Math.ceil(def.cost / 18) };
}
function regimentRates(reg) {
  if (vassals.isVassalRegiment(reg)) {
    const def = vassals.vassalRegimentBaseDef(reg);
    // 封臣征召军平时军饷由封臣自理；集结出征期间宗主补贴半额出征饷与行军口粮。
    return { upkeep: 0, fieldPay: Math.max(1, Math.ceil(unitRates(def).fieldPay / 2)) };
  }
  const def = strategy.findRegimentDef(reg.兵团名);
  need(def, `军籍中的${reg.兵团名}缺少军饷标准`);
  return unitRates(def);
}
function costs(regiments, deployed, order) {
  let maintenance = 0, expedition = 0, squads = 0;
  for (const r of regiments) {
    const { upkeep, fieldPay } = regimentRates(r);
    maintenance += upkeep * r.队数;
    if (deployed.includes(r.row_id)) {
      expedition += fieldPay * r.队数;
      squads += r.队数;
    }
  }
  // 每个行军月按出征队数现购并耗用口粮，一队一份，每份一金。
  const supplies = order === 'march' ? squads : 0;
  const march = supplies;
  const siege = ['siege', 'assault'].includes(order) ? Math.ceil(expedition / 2) : 0;
  return { maintenance, expedition, supplies, march, siege, expenses: maintenance + expedition + march + siege };
}
function orderCosts(tables, campaign, units, order) {
  const ids = order === 'muster' ? units.map((r) => r.row_id) : order === 'disband' ? [] : campaign?.ids ?? [];
  return costs(tables.regiments, ids, order);
}
function budget(snapshot, fees, tables, meta) {
  const taxHome = strategy.residence(snapshot).home;
  const bonus = strategy.computeFacilityTaxBonus(snapshot.byKey.facilities, snapshot);
  const management = strategy.getHeroSixStats(snapshot).管理;
  const domainLimit = vassals.computeDomainLimit(tables, meta, snapshot);
  const taxes = snapshot.byKey.domains.map((d) =>
    vassals.applyOverLimitTax(
      strategy.computeMonthlyTax(d, d === taxHome ? bonus : undefined, management, snapshot.trade),
      domainLimit
    )
  );
  const directTax = taxes.reduce((sum, t) => sum + t.total, 0);
  const overLimitLoss = taxes.reduce((sum, t) => sum + (t.overLimitLoss || 0), 0);
  const vassalOverview = vassals.buildVassalOverview(tables, meta, snapshot.trade);
  const vassalTax = vassalOverview.vassalSummary.tributeTax;
  const tax = directTax + vassalTax;
  return {
    taxes,
    bonus,
    domainLimit,
    vassalOverview,
    finance: { tax, directTax, vassalTax, overLimitLoss, ...fees, net: tax - fees.expenses },
  };
}
function settle(tables, meta, snapshot, fees) {
  const date = tables.global[0].当前时间.slice(0, 10), month = date.slice(0, 7);
  const issue = strategy.writeIssue(snapshot) || strategy.ledgerIssue(snapshot) || strategy.regimentIssue(tables.regiments);
  need(!issue, issue);
  need(!meta.lastSettlement || meta.lastSettlement.month < month, `${month} 财政已结，不能重复入账`);
  const { taxes, finance } = budget(snapshot, fees, tables, meta);
  const account = strategy.getHeroFinance(snapshot);
  const balance = account.money + finance.net;
  need(Number.isSafeInteger(balance), '月结余额超出可记账范围');
  tables.domains.forEach((d, i) => {
    const prior = strategy.extractGameDate(d.已结日期);
    need(d.已结日期 === '未结' || (prior && prior < date), `${d.领地名}已结日期异常或已结算，请核账`);
    const t = taxes[i];
    const penaltyNote = t.overLimitPenaltyPct ? `，超直辖上限 -${t.overLimitPenaltyPct}%` : '';
    // 保留已发布 SQLite 表的物理列名；折算额、建筑加成均为月额。
    Object.assign(d, {
      建筑日税加成: t.bonus,
      日税折算: t.total,
      已结日期: date,
      收支凭据: `${date} 月税 +${t.total}金（好感${t.opinion}/控制${t.control}${penaltyNote}）`,
    });
  });
  tables.stats[account.rowIndex - 1].金钱 = balance;
  meta.lastSettlement = { month, date, ...finance, balance };
  return meta.lastSettlement;
}
module.exports = { budget, orderCosts, settle, unitRates, regimentRates };
'use strict';
const { locationRow, specs, strategy, catalog, put, need, text } = require('./rules.cjs');
const commerce = require('./commerce.cjs');
const journey = require('./journey.cjs');
const front = require('./fronts.cjs');
const campaign = require('./campaign.cjs');
const vassals = require('./vassals.cjs');
// v0.3 row operations work against this command's private working set, never live files.
const { budget, orderCosts, unitRates } = require('./finance.cjs');
function workingSet(tables) {
  const trade = commerce.network(tables.strongholds);
  const api = {
    exportTableAsJson: () =>
      Object.fromEntries(
        specs.map(({ key, name, columns }) => [
          name,
          [columns, ...tables[key].map((r) => columns.map((c) => r[c]))],
        ])
      ),
    insertRow: (name, data) => put(tables, name, 0, data),
    updateRow: (name, i, data) => put(tables, name, i, data),
    deleteRow: (name, i) => tables[specs.find((s) => s.name === name).key].splice(i - 1, 1).length === 1,
    refreshDataAndWorldbook: () => true, // exports already reflect synchronous writes
  };
  function read() {
    const snapshot = globalThis.HmiStatusBoot.normalizeSnapshot(api.exportTableAsJson());
    // 仅在结算快照附加，不写进建筑加成或存档列。
    snapshot.trade = trade;
    return snapshot;
  }
  async function run(fn, ...args) {
    const result = await fn(api, read(), null, ...args);
    need(result.ok, result.message);
    return result;
  }
  return { run, read, trade };
}
async function execute(tables, meta, a) {
  const work = workingSet(tables);
  const { run, read } = work;
  if (meta.campaign)
    need(
      !['advance', 'travel', 'battle', 'recruit', 'deploy', 'relocate', 'grant', 'revoke', 'vassal_levy'].includes(a.type),
      '出征期间请通过战略回合下令，收兵后恢复自由行动'
    );
  function index(key) {
    const i = tables[key].findIndex((x) => x.row_id === a.rowId);
    need(i >= 0, `${key} 缺少记录 ${a.rowId}`);
    return i + 1;
  }
  if (meta.battle) need(a.type === 'round', '战斗尚未完成');
  for (const key of ['confirmed', 'accept', 'practice', 'autoReturn', 'returnHome', 'declareFirst', 'autoSiege', 'musterAll']) {
    if (key in a) need(typeof a[key] === 'boolean', `${key} 须为布尔值`);
  }
  switch (a.type) {
    case 'battle':
      return require('./battle.cjs').begin(read(), meta, a);
    case 'round':
      return campaign.finishBattle(tables, meta, a);
    case 'draw':
      need(typeof a.pool === 'string' && Object.hasOwn(catalog.pools, a.pool), '招募池无效');
      return run(strategy.performHolyBuildSingle, Math.random, { pool: a.pool, id: a.id });
    case 'check': {
      const command = text(a.command, '检定命令');
      need(/^(检定|对抗) /.test(command), '请选择检定或对抗');
      try {
        return { message: strategy.resolveCheck(read(), command), command };
      } catch (e) {
        if (/^检定格式有误|^检定对象不在场|的技能缺失、重复或超出范围/.test(e.message)) e.status = 422;
        throw e;
      }
    }
    case 'reform': {
      const d = tables.domains[index('domains') - 1];
      const site = tables.strongholds.find((s) => s.据点编号 === d.据点编号);
      need(meta.role === 'lord', '协理者不能代领主改制');
      need(commerce.system(site) !== a.system, '该城已实行此制度');
      const home = strategy.residence(read());
      need(home.home?.据点编号 !== d.据点编号 || !(home.stage || home.job), '该庄园已有宫廷工程或内装，不能改制');
      commerce.convert(site, a.system);
      const links = commerce.network(tables.strongholds).get(d.据点编号).links;
      return {
        message:
          d.领地名 +
          (a.system === '港区制' ? '地产改建为港区制' : '改行' + a.system) +
          (links.length ? '，通商：' + links.join('、') : '，尚无商路'),
        links,
        system: a.system,
        estate: site.地产改建,
      };
    }
    case 'relocate': {
      const home = strategy.residence(read());
      const move = relocation(tables, meta.siteCode, home);
      need(!move.issue, move.issue);
      const camp = tables.camp[0];
      if (home.home) tables.domains.find((d) => d.据点编号 === home.home.据点编号).建筑日税加成 = 0;
      for (const suffix of ['商旅营', '行营']) {
        if (camp.营地名 === camp.营地位置 + suffix) camp.营地名 = move.destination + suffix;
      }
      camp.营地位置 = move.destination;
      if (home.manor) camp.营地名 = move.destination + '庄园';
      return { message: (home.manor ? '庄园迁至' : '行营移驻') + move.destination };
    }
    case 'grant':
      return vassals.grantHolding(tables, meta, a, work);
    case 'revoke':
      return vassals.revokeHolding(tables, meta, a);
    case 'vassal_levy':
      return vassals.toggleVassalLevy(tables, meta, a, work);
    case 'govern':
      need(['pacify', 'appease'].includes(a.mode), '治理类型无效');
      return run(strategy.governDomain, index('domains'), a.mode);
    case 'upgrade':
      return run(strategy.upgradeDomainScale, index('domains'));
    case 'facility':
      return run(strategy.buildOrUpgradeFacility, a);
    case 'court':
      return run(strategy.courtOrder, a);
    case 'recruit': {
      const name = text(a.name, '兵种');
      need(!vassals.isVassalRegiment({ 兵团名: name }), '封臣征召军不可由宗主扩编');
      const def = strategy.findRegimentDef(name);
      const eligibility = recruitment(read(), def);
      need(eligibility.ok, eligibility.reason);
      return run(strategy.recruitOrExpandRegiment, def.name);
    }
    case 'deploy':
      return run(strategy.cycleRegimentStatus, index('regiments'));
    case 'accept':
      return run(strategy.acceptMercenaryJob, a.jobId);
    case 'collect':
      return run(strategy.settleContract, index('contracts'));
    case 'diplomacy': {
      const {mode,siteCode} = a, date = tables.global[0].当前时间;
      need(['declare','proclaim','peace'].includes(mode),'未知外交行动');
      const message = mode === 'proclaim' ? front.proclaimWar(tables,meta,date) :
        mode === 'peace' ? front.makePeace(tables,meta,siteCode) :
        front.declareWar(tables,meta,siteCode,date,journey.nextMonth(date,meta.monthAnchor).date);
      return {mode,target:siteCode,date,days:0,message};
    }
    case 'strategy':
      return campaign.turn(tables, meta, a, work);
    case 'travel':
      return journey.travel(tables, meta, a, work);
    case 'advance':
      need(Number.isInteger(a.days) && a.days >= 1 && a.days <= 31, '每次推进 1–31 日');
      return journey.advance(tables, meta, a.days, read);
    default:
      throw Object.assign(Error('不支持的行动'), { status: 422 });
  }
}

function recruitment(snapshot, def) {
  const eligibility = strategy.canRecruitRegiment(def, snapshot);
  if (!eligibility.ok || def.tier === 'common') return eligibility;
  const b = snapshot.byKey;
  if (b.regiments.some((r) => r.兵团名 === def.name)) return { ok: true, reason: '现役可扩编' };
  const scene = b.scene.find((x) => x.地点名称 === b.global[0].当前位置);
  const site = catalog.sites.find((s) => s.troop === def.name);
  if (site && site.name !== scene.次要地区) return { ok: false, reason: `仅限在${site.name}招募` };
  return { ok: true, reason: site ? '当地可募' : '当前可募' };
}
function relocation(tables, siteCode, home) {
  const destination = locationRow(tables, siteCode).据点名称;
  const camp = tables.camp[0];
  const issue =
    destination === camp.营地位置
      ? '已驻于此地'
      : !home.settled || tables.facilities.some((f) => f.设施状态 === '在建') || camp.主工程 !== '无' || home.stage
        ? '驻地未定或有工程、宫廷内装，暂不可迁移'
        : home.manor && !tables.domains.some((d) => d.据点编号 === siteCode)
          ? '请先前往直辖领地'
          : '';
  return { destination, issue };
}
function travelQuote(state, siteCode) {
  const snapshot = workingSet(state.tables).read();
  const trip = journey.quote(state, siteCode, strategy.residence(snapshot));
  // 个人旅行不受交战路障影响；军队必须按实际战线绕道。
  let path;
  try {
    path = journey.route(state.siteCode,siteCode,Object.keys(state.wars || {}));
  } catch (e) {
    if (e.status !== 422) throw e;
    trip.marchIssue = e.message;
    return trip;
  }
  trip.target = campaign.quoteTarget(state.tables,state,snapshot,siteCode,path);
  return trip;
}
function options(state) {
  const { revision, tables, battle, siteCode, role } = state;
  const { read, trade } = workingSet(tables);
  const snapshot = read(),
    b = snapshot.byKey;
  const issue = strategy.writeIssue(snapshot) || strategy.ledgerIssue(snapshot) || strategy.regimentIssue(tables.regiments);
  need(!issue, issue);
  const effects = strategy.computeSixStatEffects(strategy.getHeroSixStats(snapshot));
  const { taxes, bonus, domainLimit, vassalOverview, finance } = budget(
    snapshot,
    orderCosts(tables, state.campaign, [], state.campaign?.phase),
    tables,
    state
  );
  const home = strategy.residence(snapshot);
  return {
    revision,
    inBattle: !!battle,
    diplomacy: front.diplomacy(tables,state,journey.route),
    strategy: campaign.plan(tables, state, snapshot),
    effects,
    trade: [...trade.values()].filter((n) => n.system),
    finance,
    domainLimit,
    vassals: vassalOverview.vassals,
    vassalSummary: vassalOverview.vassalSummary,
    grantCandidates: vassalOverview.grantCandidates,
    domains: b.domains.map((d, i) => {
      const tax = taxes[i];
      const grantElig = vassals.domainGrantEligibility(tables, state, d, home);
      const siteRow = locationRow(tables, d.据点编号);
      return {
        rowId: tables.domains[i].row_id,
        settlement: trade.get(d.据点编号),
        canReform: role === 'lord' && trade.get(d.据点编号).urban && !(home.home === d && (home.stage || home.job)),
        reformIssue:
          role !== 'lord'
            ? '协理提督不可代领主改建地产'
            : !trade.get(d.据点编号).urban
              ? '仅城市和城镇可改建为港区制或共和制'
              : home.home === d && (home.stage || home.job)
                ? '该庄园已有宫廷工程或内装，暂不可改建'
                : '',
        ...grantElig,
        grantEstimates: vassals.previewEstimatesForSite(tables, siteRow, tax.scale, vassalOverview.grantCandidates, trade),
        tax,
        upgradeCost: tax.scale === 5 ? null : strategy.expansionCost(snapshot, d, tax.scale + 1),
        benefits: strategy.domainBenefits(snapshot, d),
      };
    }),
    regiments: catalog.regiments.map((def) => ({
      name: def.name,
      cost: strategy.regimentCost(snapshot, def),
      ...unitRates(def),
      ...recruitment(snapshot, def),
    })),
    residence: {
      manor: home.manor,
      port: home.port,
      isPortSettlement: home.isPortSettlement,
      relocation: relocation(tables, siteCode, home),
      facilityTax: bonus,
      title: home.manor ? b.camp[0].营地位置 + '庄园' : home.title,
      capacity: home.cap,
      courtStage: home.stage,
      courtIssue: home.courtIssue,
      facilities: home.catalog.map((def) => {
        const row = b.facilities.find((r) => r.设施名 === def.name);
        const level = row ? Number(row.等级) + 1 : 1;
        return {
          id: def.id,
          slotNo: row ? Number(row.外位) : null,
          reason: home.reason(def, row),
          cost: level <= def.maxLevel ? strategy.orderQuote(snapshot, def, level, 1).cost : null,
        };
      }),
    },
  };
}
function candidates({ tables }, pool) {
  need(Object.hasOwn(catalog.pools, pool), '招募池无效');
  return strategy.available(tables, pool).map(({ id, name, nation, hull }) => ({ id, name, nation, hull }));
}
module.exports = { execute, options, candidates, travelQuote };
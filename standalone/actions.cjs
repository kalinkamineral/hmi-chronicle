'use strict';
const { locationRow, specs, strategy, catalog, put, need, text } = require('./rules.cjs');
const commerce = require('./commerce.cjs');
const journey = require('./journey.cjs');
const front = require('./fronts.cjs');
const campaign = require('./campaign.cjs');
const vassals = require('./vassals.cjs');
const decisions = require('./decisions.cjs');
const laws = require('./laws.cjs');
const deepsea = require('./deepsea.cjs');
const activities = require('./activities.cjs');
const neoforce = require('./neoforce.cjs');
const buildings = require('./buildings.cjs');
const equipment = require('./equipment.cjs');
const contracts = require('./contracts.cjs');
// v0.3 row operations work against this command's private working set, never live files.
const { budget, orderCosts, unitRates } = require('./finance.cjs');
function workingSet(tables, meta = null) {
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
    if (meta && meta.role) snapshot.role = meta.role;
    snapshot.equipmentBonus = equipment.computeBonuses(tables, meta);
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
  const work = workingSet(tables, meta);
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
    case 'draw': {
      need(typeof a.pool === 'string' && Object.hasOwn(catalog.pools, a.pool), '招募池无效');
      if (a.pool === 'arknights') need(decisions.isArknightsUnlocked(meta), decisions.arknightsLockReason(meta));
      const cost = a.pool === 'arknights' ? Math.max(50, 100 - decisions.arknightsDrawDiscount(meta)) : undefined;
      return run(strategy.performHolyBuildSingle, Math.random, { pool: a.pool, id: a.id, cost });
    }
    case 'decision':
      return decisions.executeDecision(tables, meta, a);
    case 'rhodes':
      return decisions.upgradeRhodes(tables, meta, a);
    case 'oath':
      return decisions.performOath(tables, meta, a);
    case 'law':
      return laws.enactLaw(tables, meta, a);
    case 'defense':
      return deepsea.handleDefenseAction(tables, meta, a, work);
    case 'deepsea':
      return deepsea.handleDeepseaAction(tables, meta, a);
    case 'activity':
      return activities.executeActivity(tables, meta, a, { read, advanceFn: journey.advance });
    case 'neoforce':
      return neoforce.executeNeoforce(tables, meta, a);
    case 'city_building':
      return buildings.executeCityBuilding(tables, meta, a);
    case 'equip':
      return equipment.executeEquip(tables, meta, a);
    case 'contract_board':
      return contracts.executeContractBoard(tables, meta, a);
    case 'story_action': {
      need(a.id === 'chang_an_zhi_yuan', '未知的专属剧情行动');
      return executeChangAnZhiYuan(tables, meta);
    }
    case 'story_event': {
      const treeId = text(a.treeId, '任务树编号', 64);
      const nodeId = text(a.nodeId, '任务节点编号', 64);
      const treeTitle = a.treeTitle ? text(a.treeTitle, '任务树名', 80) : treeId;
      const nodeTitle = a.nodeTitle ? text(a.nodeTitle, '节点名', 80) : nodeId;
      const rawEv = a.event && typeof a.event === 'object' ? a.event : {};
      const title = text(rawEv.title || nodeTitle, '事件标题', 120);
      const kicker = rawEv.kicker ? text(rawEv.kicker, '事件眉标', 120) : treeTitle;
      const quote = rawEv.quote ? String(rawEv.quote).trim().slice(0, 800) : '';
      const paragraphs = Array.isArray(rawEv.paragraphs)
        ? rawEv.paragraphs.map((p) => String(p || '').trim()).filter(Boolean).slice(0, 20).map((p) => p.slice(0, 1200))
        : rawEv.desc
          ? String(rawEv.desc).split(/\n\n+/).map((p) => p.trim()).filter(Boolean).slice(0, 20).map((p) => p.slice(0, 1200))
          : [];
      need(paragraphs.length > 0 || quote.length > 0, '事件内容不能为空');
      if (!meta.storyTreeConfirmed || typeof meta.storyTreeConfirmed !== 'object') meta.storyTreeConfirmed = {};
      if (!Array.isArray(meta.storyTreeConfirmed[treeId])) meta.storyTreeConfirmed[treeId] = [];
      need(!meta.storyTreeConfirmed[treeId].includes(nodeId), `任务节点「${nodeTitle}」已确认完成`);
      meta.storyTreeConfirmed[treeId].push(nodeId);
      const cg =
        rawEv.cg && typeof rawEv.cg === 'object' && rawEv.cg.mod && rawEv.cg.path
          ? { mod: String(rawEv.cg.mod), path: String(rawEv.cg.path) }
          : null;
      const event = {
        id: String(rawEv.id || `${treeId}:${nodeId}`),
        kind: 'story_tree',
        treeId,
        nodeId,
        kicker,
        title,
        badge: rawEv.badge ? String(rawEv.badge).slice(0, 120) : nodeTitle,
        quote,
        paragraphs,
        ...(cg ? { cg } : {}),
        confirmLabel: rawEv.confirmLabel ? String(rawEv.confirmLabel).slice(0, 40) : '收阅',
      };
      return {
        treeId,
        nodeId,
        message: `已完成「${treeTitle}」任务节点「${nodeTitle}」——《${title}》`,
        storyEvents: [event],
      };
    }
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
      if (a.mode === 'appease') {
        const mult = laws.lawModifiers(meta).appeaseCostMult || 1;
        if (mult > 1) {
          const snap = read();
          const rowIdx = index('domains');
          const baseCost = strategy.domainBenefits(snap, snap.byKey.domains[rowIdx - 1]).appease;
          const extra = Math.max(1, Math.round(baseCost * (mult - 1)));
          const fin = strategy.getHeroFinance(snap);
          need(fin.row && fin.money >= baseCost + extra, `严核商税下巡城安民需 ${baseCost + extra} 金（当前 ${fin.money} 金）`);
          const res = await run(strategy.governDomain, rowIdx, a.mode);
          tables.stats[fin.rowIndex - 1].金钱 = Number(tables.stats[fin.rowIndex - 1].金钱) - extra;
          res.message += `（严核商税附加耗费 +${extra} 金）`;
          return res;
        }
      }
      return run(strategy.governDomain, index('domains'), a.mode);
    case 'upgrade': {
      const rowIdx = index('domains');
      const discPct = neoforce.neoforceModifiers(meta, tables).buildDiscountPct || 0;
      if (discPct > 0) {
        const snap = read();
        const d = snap.byKey.domains[rowIdx - 1];
        const nextScale = Number(d?.领地规模) + 1;
        if (d && nextScale <= 5) {
          const baseCost = strategy.expansionCost(snap, d, nextScale);
          const discounted = Math.max(10, Math.round((baseCost * (100 - discPct)) / 100));
          const rebate = Math.max(0, baseCost - discounted);
          const fin = strategy.getHeroFinance(snap);
          need(fin.row && fin.money >= discounted, `金币不足，扩建需 ${discounted} 金（NEOFORCE 基建许可 -${discPct}%，当前 ${fin.money} 金）`);
          const preMoney = fin.money;
          let boosted = false;
          if (preMoney < baseCost && rebate > 0) {
            tables.stats[fin.rowIndex - 1].金钱 = preMoney + rebate;
            boosted = true;
          }
          try {
            const res = await run(strategy.upgradeDomainScale, rowIdx);
            if (!boosted && rebate > 0) {
              tables.stats[fin.rowIndex - 1].金钱 = Number(tables.stats[fin.rowIndex - 1].金钱) + rebate;
            }
            res.cost = discounted;
            res.discountPct = discPct;
            res.message += `（NEOFORCE 基建许可 -${discPct}%，实付 ${discounted} 金）`;
            return res;
          } catch (err) {
            if (boosted) tables.stats[fin.rowIndex - 1].金钱 = preMoney;
            throw err;
          }
        }
      }
      return run(strategy.upgradeDomainScale, rowIdx);
    }
    case 'facility':
      return run(strategy.buildOrUpgradeFacility, a);
    case 'court':
      return run(strategy.courtOrder, a);
    case 'recruit': {
      const name = text(a.name, '兵种');
      need(!vassals.isVassalRegiment({ 兵团名: name }), '封臣征召军不可由宗主扩编');
      const def = strategy.findRegimentDef(name);
      const eligibility = recruitment(read(), def, tables, meta);
      need(eligibility.ok, eligibility.reason);
      return run(strategy.recruitOrExpandRegiment, def.name);
    }
    case 'deploy':
      return run(strategy.cycleRegimentStatus, index('regiments'));
    case 'accept':
      need(meta.role === 'adventurer', '雇佣兵与短期赏金差事仅向无地冒险者开放，领主请从专属委托榜接单');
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

function hasControlledPort(tables, meta) {
  const controlled = new Set((tables?.domains || []).map((d) => d.据点编号));
  for (const v of meta?.vassals || []) controlled.add(v.code);
  if (meta?.siteCode) controlled.add(meta.siteCode);
  return (tables?.strongholds || []).some((s) => controlled.has(s.据点编号) && commerce.system(s) === '港区制');
}
function hasAnyOath(tables, meta) {
  if (Object.keys(meta?.oaths || {}).length > 0) return true;
  return (tables?.characters || []).some((c) => String(c.人际关系 || '').includes('婚舰'));
}
function recruitment(snapshot, def, tables = null, meta = null) {
  const eligibility = strategy.canRecruitRegiment(def, snapshot);
  if (!eligibility.ok || def.tier === 'common') return eligibility;
  const b = snapshot.byKey;
  if (b.regiments.some((r) => r.兵团名 === def.name)) return { ok: true, reason: '现役可扩编' };
  if (def.tier === 'port') {
    if (tables && !hasControlledPort(tables, meta)) return { ok: false, reason: '须掌控或身处实行港区制的领地' };
    if (def.requireOath && !hasAnyOath(tables, meta)) return { ok: false, reason: '须先与任意舰娘缔结誓约（婚舰）' };
    return { ok: true, reason: def.requireOath ? '誓约可募' : '港区可募' };
  }
  const scene = b.scene.find((x) => x.地点名称 === b.global[0].当前位置);
  if (Array.isArray(def.majorRegions) && def.majorRegions.length) {
    const curRegion = scene?.主要地区 || (meta?.siteCode ? catalog.sites.find((s) => s.code === meta.siteCode)?.majorRegion : '');
    if (curRegion && !def.majorRegions.includes(curRegion)) {
      return { ok: false, reason: `仅限在${def.majorRegions.join(' / ')}招募` };
    }
    return { ok: true, reason: '大区可募' };
  }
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
        : home.manor && !home.landlessManor && !tables.domains.some((d) => d.据点编号 === siteCode)
          ? '请先前往直辖领地'
          : '';
  return { destination, issue };
}
function travelQuote(state, siteCode) {
  const snapshot = workingSet(state.tables, state).read();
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
  const { read, trade } = workingSet(tables, state);
  const snapshot = read(),
    b = snapshot.byKey;
  const issue = strategy.writeIssue(snapshot) || strategy.ledgerIssue(snapshot) || strategy.regimentIssue(tables.regiments);
  need(!issue, issue);
  const heroSix = strategy.getHeroSixStats(snapshot);
  const effects = {
    ...strategy.computeSixStatEffects(heroSix),
    baseStats: heroSix._base,
    equipmentBonus: heroSix._bonus,
  };
  const equipmentView = equipment.resolveEquipment(tables, state);
  const contractBoard = contracts.contractBoardState(tables, state);
  const { taxes, bonus, domainLimit, vassalOverview, finance } = budget(
    snapshot,
    orderCosts(tables, state.campaign, [], state.campaign?.phase, state),
    tables,
    state
  );
  const home = strategy.residence(snapshot);
  const nfMods = neoforce.neoforceModifiers(state, tables);
  const heroMoney = strategy.getHeroFinance(snapshot).money || 0;
  return {
    revision,
    inBattle: !!battle,
    diplomacy: front.diplomacy(tables,state,journey.route),
    strategy: campaign.plan(tables, state, snapshot),
    effects,
    equipment: equipmentView,
    contractBoard,
    trade: [...trade.values()].filter((n) => n.system),
    finance,
    domainLimit,
    laws: laws.lawsState(tables, state),
    deepsea: deepsea.deepseaState(tables, state),
    defensiveSieges: (state.defensiveSieges || []).filter((s) => !s.resolved),
    activity: activities.activityState(tables, state),
    neoforce: neoforce.neoforceState(tables, state),
    siteBuildings: buildings.allSiteBuildingsMap(tables, state),
    storyActions: { chang_an_zhi_yuan: changAnZhiYuanState(tables, state) },
    decisions: decisions.listDecisions(tables, state),
    rhodes: decisions.rhodesState(tables, state),
    oathCandidates: decisions.listOathCandidates(tables, state),
    drawPools: decisions.drawPoolsInfo(state, effects.holyBuildCost),
    holySites: state.holySites || {},
    vassals: vassalOverview.vassals,
    vassalSummary: vassalOverview.vassalSummary,
    grantCandidates: vassalOverview.grantCandidates,
    domains: b.domains.map((d, i) => {
      const tax = taxes[i];
      const grantElig = vassals.domainGrantEligibility(tables, state, d, home);
      const siteRow = locationRow(tables, d.据点编号);
      const rawUpgradeCost = tax.scale === 5 ? null : strategy.expansionCost(snapshot, d, tax.scale + 1);
      const upgradeCost =
        rawUpgradeCost == null
          ? null
          : nfMods.buildDiscountPct > 0
            ? Math.max(10, Math.round((rawUpgradeCost * (100 - nfMods.buildDiscountPct)) / 100))
            : rawUpgradeCost;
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
        grantEstimates: vassals.previewEstimatesForSite(tables, siteRow, tax.scale, vassalOverview.grantCandidates, trade, { lawMods: laws.lawModifiers(state) }),
        tax,
        upgradeCost,
        rawUpgradeCost,
        buildings: buildings.siteBuildingsView(tables, state, d.据点编号, {
          discountPct: nfMods.buildDiscountPct,
          money: heroMoney,
          canManage: true,
        }),
        benefits: strategy.domainBenefits(snapshot, d),
      };
    }),
    regiments: catalog.regiments.map((def) => ({
      name: def.name,
      cost: strategy.regimentCost(snapshot, def),
      ...unitRates(def),
      ...recruitment(snapshot, def, tables, state),
    })),
    residence: {
      manor: home.manor,
      landlessManor: Boolean(home.landlessManor),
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
const HEXI_FIVE_CODES = ['s_dunhuang_2', 's_jinchang', 's_jiuquan', 's_zhangye', 's_guzang'];

function changAnZhiYuanState(tables, meta) {
  const done = Boolean(meta?.storyActions?.chang_an_zhi_yuan);
  const owner = commerce.playerOwner(tables, meta);
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const isChangchunLine =
    owner === '张长春〔hm_guiyi01〕' ||
    heroName === '张长春' ||
    (meta.role === 'admiral' && (tables.characters || []).some((c) => c.姓名 === '张长春'));
  const missingHexi = HEXI_FIVE_CODES.filter((code) => !vassals.isControlledByLord(tables, meta, code, owner)).map(
    (code) => locationRow(tables, code)?.据点名称 || code
  );
  const lingwu = locationRow(tables, 's_lingwu');
  const alreadyVassal = vassals.isVassalSite(meta, 's_lingwu') || (tables.domains || []).some((d) => d.据点编号 === 's_lingwu');
  const anshanHolds = Boolean(lingwu && /鞍山/.test(String(lingwu.直属领主 || '')));
  const atWar = Boolean(front.activeWarOf(tables, meta, 's_lingwu'));
  let reason = '';
  if (done) reason = '已缔结长鞍之缘，朱邪鞍山已入归义军藩属';
  else if (!isChangchunLine) reason = '仅张长春或瓜州提督路线可触发';
  else if (meta.battle || meta.campaign) reason = '出征或战中不可缔结盟约';
  else if (missingHexi.length) reason = `须先实控河西五城（尚缺：${missingHexi.join('、')}）`;
  else if (alreadyVassal) reason = '灵武已在归义军麾下';
  else if (!anshanHolds) reason = '灵武当前已不由朱邪鞍山掌控';
  else if (atWar) reason = '当前正与灵武交战，须先停战';
  return {
    id: 'chang_an_zhi_yuan',
    title: '长鞍之缘 · 沙陀客军来附',
    done,
    doneDate: meta?.storyActions?.chang_an_zhi_yuan?.date || '',
    canExecute: !done && !reason,
    reason,
    missingHexi,
  };
}

function executeChangAnZhiYuan(tables, meta) {
  const st = changAnZhiYuanState(tables, meta);
  need(!st.done, '已触发过「长鞍之缘」');
  need(st.canExecute, st.reason || '尚未满足长鞍之缘触发条件');
  const date = String(tables.global?.[0]?.当前时间 || '0867-01-01').slice(0, 10);
  const heroName = tables.protagonist?.[0]?.姓名 || '张长春';
  const lingwu = tables.strongholds.find((s) => s.据点编号 === 's_lingwu');
  need(lingwu, '据点表中缺少灵武记录');
  lingwu.直属领主 = `朱邪鞍山〔封臣·${heroName}〕`;
  lingwu.实行政体 = '港区制';
  lingwu.地产改建 = '港区';

  meta.vassals = meta.vassals || [];
  if (!meta.vassals.some((v) => v.code === 's_lingwu')) {
    meta.vassals.push({
      code: 's_lingwu',
      holder: '朱邪鞍山',
      kind: 'character',
      scale: 3,
      localOfficer: '朔方牙将',
      grantedAt: date,
      levyRaised: false,
      levyRegimentId: null,
    });
  }

  if (!(tables.characters || []).some((c) => c.姓名 === '朱邪鞍山')) {
    const lord = catalog.lords.s_lingwu || {};
    put(tables, '重要角色表', 0, {
      姓名: '朱邪鞍山',
      角色类型: '重要角色',
      性别: '女',
      年龄: '',
      一句话介绍: '李国昌之女、朔方节度使兼鸦儿军统帅，借唐廷移镇之机以客军入附归义军，成为张长春的强援封臣。',
      外貌特征: lord.appearance || '束袖骑装，鞍边悬着水囊，袖中藏着折好的诗笺。',
      穿着打扮: '朔方铁骑轻甲外罩墨色战袍，佩唐制横刀与虎符。',
      所在地点: '灵武',
      在场状态: '离场',
      人际关系: `${heroName}:盟主与知交; 李国昌:父亲`,
      当下想法: '河西与朔方既已联手，天下藩镇与吐蕃诸部皆可一战。',
      过往经历: `${lord.bio || '沙陀名将李国昌之女，镇守灵武统领鸦儿军。'} ${date} 因「长鞍之缘」携灵武入附${heroName}麾下。【原型：wsg_Anshan】`,
      已知秘密: '',
      未知秘密: '',
      交互选项: '',
    });
  }
  const statIdx = (tables.stats || []).findIndex((r) => r.角色姓名 === '朱邪鞍山');
  if (statIdx >= 0) {
    put(tables, '角色数值表', statIdx + 1, {
      好感度: Math.max(75, Number(tables.stats[statIdx].好感度) || 0),
      信任度: Math.max(80, Number(tables.stats[statIdx].信任度) || 0),
    });
  } else {
    put(tables, '角色数值表', 0, {
      角色姓名: '朱邪鞍山',
      好感度: 75,
      信任度: 80,
      了解程度: 65,
      芥蒂程度: 0,
      体力: 100,
      金钱: 130,
      压力: 10,
    });
  }
  const anshanSkills = [
    ['外交', 13],
    ['军事', 15],
    ['管理', 12],
    ['谋略', 10],
    ['学识', 14],
    ['勇武', 8],
    ['沙陀骑战', 16],
    ['汉学策论', 14],
  ];
  for (const [sk, val] of anshanSkills) {
    if (!(tables.skills || []).some((s) => s.角色姓名 === '朱邪鞍山' && s.技能 === sk)) {
      put(tables, '才艺技能表', 0, { 角色姓名: '朱邪鞍山', 技能: sk, 数值: val });
    }
  }
  if (!(tables.network || []).some((n) => n.名称 === '长鞍之缘 · 归义与朔方同盟')) {
    put(tables, '关系网络表', 0, {
      名称: '长鞍之缘 · 归义与朔方同盟',
      立场: '亲近',
      存在状态: '存续',
      关联角色: `${heroName}; 朱邪鞍山`,
      关系说明: `${date} 朱邪鞍山借神策军监军名额以朔方节度使之身携灵武入附${heroName}麾下，河西与河东沙陀精骑连成一气。`,
    });
  }

  meta.storyActions = { ...(meta.storyActions || {}), chang_an_zhi_yuan: { date, vassalSite: 's_lingwu', vassalHolder: '朱邪鞍山' } };
  const storyEvents = [
    {
      id: 'hm_bookmark.0021',
      kind: 'story',
      kicker: '西北有孤忠 · 长鞍之缘（一）',
      title: '强援来袭',
      paragraphs: [
        '在长春驱策于归义的战场时，在云和山的彼端，事情正慢慢起着变化。新晋崛起、刚被赐姓的李国昌陷入到了北地诸镇的敌视之中，女儿鞍山便担起了重任，接受了大同军的幕职。',
        '然而，借助唐廷移镇的机会，她轻松从神策军要到了监军名额，作为新任朔方节度使，正大光明地来到了归义军地界。她和长春很快就发展出了超越一般同僚的关系，现在，是时候携灵武全镇作为客军封臣，为长春攻取新地了。',
      ],
      confirmLabel: '这便是沙陀的天下强军吗？',
      cg: { mod: '2224124758', path: 'gfx/interface/illustrations/event_story/super_warship_anshan.dds' },
      badge: '朱邪鞍山 · 灵武归附',
    },
    {
      id: 'hm_bookmark.0022',
      kind: 'story',
      kicker: '西北有孤忠 · 长鞍之缘（二）',
      title: '指定战争目标',
      paragraphs: [
        '在李亚子还未出世的当下，提前享受归义与河东两个天下强藩的联手攻击真是蛮族们的骄傲。灵武既已归入藩属，您随时可在「领地与税账 → 封臣」征召朱邪鞍山麾下精锐，并指明下一处攻略目标。',
      ],
      confirmLabel: '目标已经决定了——',
      cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_story/conquest_king_chinese.dds' },
      badge: '河西朔方合流',
    },
  ];
  return {
    id: 'chang_an_zhi_yuan',
    vassalSite: 's_lingwu',
    vassalHolder: '朱邪鞍山',
    date,
    storyEvents,
    message: '「长鞍之缘」已缔结：朱邪鞍山携朔方重镇灵武（港区制）入附麾下成为封臣！',
  };
}

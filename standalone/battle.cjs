'use strict';
const { strategy, catalog, need, text } = require('./rules.cjs');
const engine = require('./content/battle-module.js');
const { syncVassalLevies } = require('./vassals.cjs');
const laws = require('./laws.cjs');
const neoforce = require('./neoforce.cjs');
const buildings = require('./buildings.cjs');
const stances = {
  assault: [1.28, 0.84, 0.24],
  hold: [0.86, 1.38, 0.2],
  flank: [1.08, 1.04, 0.46],
  normal: [1, 1, 0.22],
};
function begin(snapshot, meta, a, opposition) {
  const b = snapshot.byKey;
  const contract = a.contract && b.contracts.find((c) => c.委托号 === a.contract && c.进度 === '进行中');
  const job = contract && catalog.jobs.find((j) => j.name === contract.委托名 && j.canBattle);
  need(!a.contract || job, '没有该项战斗委托');
  const terrain = job?.terrain ?? a.terrain ?? '平原',
    tier = job?.enemyTier ?? a.tier ?? 'mid';
  need(
    ['low', 'mid', 'high', 'boss'].includes(tier) && catalog.terrains.includes(terrain),
    '战场或敌军等级不支持'
  );
  const enemyName = job?.enemyName ?? text(a.enemyName, '敌军', 40);
  const source = a.practice === true ? 'skirmish' : 'field';
  need(!(job && source === 'skirmish'), '演武不能交差');
  const playerUnits = engine.buildPlayerForce(snapshot, source !== 'skirmish');
  need(playerUnits.length, '请先将兵团调至参战');
  const six = strategy.getHeroSixStats(snapshot);
  const lawArmyMult = laws.lawModifiers(meta).armyMult || 1;
  const nfArmyMult = neoforce.neoforceModifiers(meta, b.global?.[0]?.当前时间).armyMult || 1;
  const bldgArmyMult = buildings.playerArmyMult(b, meta) || 1;
  meta.battle = {
    source,
    contract: a.contract,
    round: 0,
    terrain,
    enemyName,
    location: b.scene.find((s) => s.地点名称 === b.global[0].当前位置).次要地区,
    army: Number((strategy.computeSixStatEffects(six).armyMult * lawArmyMult * nfArmyMult * bldgArmyMult).toFixed(4)),
    prowess: 1 + Math.min(0.6, Math.max(-0.15, (six.勇武 - 10) * 0.03)),
    playerUnits,
    enemyUnits: opposition ? structuredClone(opposition) : engine.buildEnemyForce({ tier, terrain, enemyName }),
  };
  return { status: 'fighting', message: `${terrain}遭遇${enemyName}` };
}
const hp = (units) =>
  Math.round(
    (100 * units.reduce((s, u) => s + Math.max(0, u.hp), 0)) / units.reduce((s, u) => s + u.maxHp, 0)
  );
function round(tables, meta, { stance }) {
  const b = meta.battle;
  need(b, '尚未开战');
  need(typeof stance === 'string' && (stance === 'retreat' || Object.hasOwn(stances, stance)), '阵法无效');
  b.round++;
  let status = 'retreat',
    damage = 0,
    taken = 0,
    playerNotes = [],
    enemyNotes = [];
  if (stance !== 'retreat') {
    const [atkMult, def, counterBoost] = stances[stance];
    const attack = b.army * (stance === 'flank' ? 0.95 + b.prowess * 0.12 : 1);
    const p = engine.computeSidePower(b.playerUnits, b.enemyUnits, b.terrain, attack, {
      atkMult,
      counterBoost,
    });
    const e = engine.computeSidePower(b.enemyUnits, b.playerUnits, b.terrain, 0.94, {
      atkMult: 1,
      counterBoost: 0.18,
    });
    playerNotes = p.notes || [];
    enemyNotes = e.notes || [];
    damage = engine.applyDamageToSide(b.enemyUnits, p.damage, b.wall ?? 1).actualDmg;
    if (b.enemyUnits.some((u) => u.squads))
      taken = engine.applyDamageToSide(b.playerUnits, e.damage, b.army * def).actualDmg;
    if (!b.enemyUnits.some((u) => u.squads)) status = 'win';
    else if (!b.playerUnits.some((u) => u.squads)) status = 'lose';
    else if (b.round >= 8) status = hp(b.playerUnits) >= hp(b.enemyUnits) ? 'win' : 'lose';
    else
      return {
        status: 'fighting',
        stance,
        round: b.round,
        damage,
        taken,
        playerNotes,
        enemyNotes,
        message: `第 ${b.round} 回合，造成 ${damage}，承受 ${taken}`,
      };
  }
  b.status = status;
  b.settleNote = '按军籍记录损失，无额外赏金';
  if (b.source !== 'skirmish') {
    for (const unit of b.playerUnits) tables.regiments[unit.rowIndex - 1].队数 = unit.squads;
    tables.regiments = tables.regiments.filter((r) => r.队数 > 0);
    syncVassalLevies(tables, meta);
    if (b.contract && status === 'win') {
      const c = tables.contracts.find((c) => c.委托号 === b.contract);
      if (c) {
        const now = tables.global[0].当前时间;
        const settled = strategy.autoSettleContractRow(tables, c, now);
        if (settled.settled) {
          c.履约记录 += `；${now} 击退${b.enemyName}，已自动结清（+${settled.gold} 金）。`;
          b.settleNote = `${b.contract} 已自动结清（+${settled.gold} 金，余额 ${settled.nextMoney} 金）`;
        } else {
          c.进度 = '待结算';
          c.履约记录 += `；${now} 击退${b.enemyName}，待按条款核结报酬。`;
          b.settleNote = `${b.contract} 已胜出，待按条款核结（${settled.reason}）`;
        }
      }
    }
  }
  const finalBattle = {
    source: b.source,
    ...(b.defenseSiegeId ? { defenseSiegeId: b.defenseSiegeId } : {}),
    round: b.round,
    terrain: b.terrain, wall:b.wall,
    enemyName: b.enemyName,
    location: b.location,
    status,
    settleNote: b.settleNote,
    playerUnits: b.playerUnits.map((u) => ({ ...u })),
    enemyUnits: b.enemyUnits.map((u) => ({ ...u })),
  };
  delete meta.battle;
  return {
    status,
    stance,
    round: b.round,
    damage,
    taken,
    playerNotes,
    enemyNotes,
    finalBattle,
    message: engine.buildBattleReport(b).replace('请据此次战果续写战场后续与各方反响。',''),
  };
}
module.exports = { begin, round };

'use strict';
const { need, text, put, world, strategy, specs } = require('./rules.cjs');
const contracts = require('./contracts.cjs');
const questTitles = new Map(
  world.lore.flatMap((e) =>
    [...e.content.matchAll(/【([^【】\n]+)｜(hm-[a-z0-9]+)】/g)].map((m) => [m[2], m[1]])
  )
);
const routes = new Map(
  [
    ...specs
      .find((s) => s.key === 'quests')
      .ddl.matchAll(/quest_id='([^']+)' AND route IN \('([^']+)','([^']+)'\)/g),
  ].map(([, id, a, b]) => [id, [a, b]])
);
if (routes.size !== 6 || [...questTitles.keys()].some((id) => !routes.has(id)))
  throw Error('人物任务和分支表不匹配');
function shape(x, allowed) {
  need(x && typeof x === 'object' && !Array.isArray(x), '应返回 JSON 对象');
  for (const key of Object.keys(x)) need(allowed.includes(key), '不允许的填表字段：' + key);
}
function list(x, max) {
  need(Array.isArray(x) && x.length <= max, '数组长度异常');
  return x;
}
function parse(raw, kind) {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '');
  let value;
  try {
    value = JSON.parse(cleaned);
  } catch (e) {
    throw Object.assign(Error('填表结果不是有效 JSON：' + e.message), { status: 422 });
  }
  shape(
    value,
    kind === 'world'
      ? ['summary', 'proposals']
      : ['summary', 'characters', 'memo', 'chronicle', 'situation', 'scene', 'proposals']
  );
  value.summary = text(value.summary, '概览', 66);
  for (const k of ['memo', 'situation', 'scene']) if (k in value) value[k] = text(value[k], k, 500);
  if ('chronicle' in value) {
    value.chronicle = text(value.chronicle, '纪要', 1240);
    const size = [...value.chronicle].length;
    need(size >= 300 && size <= 620, '长纪要须为 300–620 字；短场景请省略 chronicle');
  }
  value.characters = list(value.characters ?? [], 24).map((v) => text(v, '人物', 60));
  value.proposals = list(value.proposals ?? [], 30);
  return value;
}
function propose(b, p, kind) {
  const types = {
    transfer: ['code', 'from', 'to'],
    favor: ['name', 'delta'],
    contract: ['code', 'phase'],
    contract_new: ['name', 'patron', 'terms', 'reward', 'deadline'],
    quest: ['id', 'phase', 'stage', 'branch', 'next'],
    meet: ['name', 'intro', 'gender'],
  };
  need(
    p &&
      typeof p.type === 'string' &&
      Object.hasOwn(types, p.type) &&
      (kind !== 'world' || p.type === 'transfer'),
    '不允许的事件类型'
  );
  shape(p, ['type', 'evidence', ...types[p.type]]);
  const evidence = text(p.evidence, '事件依据', 320);
  switch (p.type) {
    case 'transfer': {
      const site = b.strongholds.find((s) => s.据点编号 === p.code);
      need(site && site.直属领主 === p.from, '易主前的领主不符');
      need(!b.domains.some((d) => d.据点编号 === p.code), '不可直接转让玩家直辖地');
      const next = text(p.to, '新领主');
      need(next !== p.from, '领主没有变化');
      require('./commerce.cjs').transfer(b, site, next);
      p.to = site.直属领主;
      break;
    }
    case 'favor': {
      const person = b.stats.find((r) => r.角色姓名 === p.name);
      need(
        person && b.characters.some((c) => c.姓名 === p.name && c.在场状态 === '在场'),
        '好感对象未在场或未建档'
      );
      need(Number.isInteger(p.delta) && Math.abs(p.delta) <= 5, '单次好感调整限 ±5');
      const next = Number(person.好感度) + p.delta;
      need(next >= 0 && next <= 100, '好感度超出范围');
      person.好感度 = next;
      break;
    }
    case 'contract': {
      const c = b.contracts.find((r) => r.委托号 === p.code);
      need(
        c &&
          ['进行中', '待验收'].includes(c.进度) &&
          (['待验收', '待结算', '已失败'].includes(p.phase) && !(c.进度 === '待验收' && p.phase === '待验收')),
        '委托不得越级验收或重复交割'
      );
      c.进度 = p.phase;
      c.履约记录 += '；' + evidence;
      if (p.phase === '待结算') {
        const settled = strategy.autoSettleContractRow(b, c);
        if (settled.settled) {
          return { ...p, phase: '已结清', settled: true, gold: settled.gold, nextMoney: settled.nextMoney };
        }
      }
      break;
    }
    case 'contract_new': {
      const name = text(p.name, '新委托名', 40);
      const patron = text(p.patron, '委托人', 40);
      const terms = text(p.terms, '委托条款', 240);
      const reward = text(p.reward, '委托报酬', 60);
      const deadline = p.deadline ? text(p.deadline, '期限', 40) : '近期';
      const dup = b.contracts.some(
        (r) => r.委托名 === name && ['进行中', '待验收', '待结算'].includes(r.进度)
      );
      need(!dup, `已存在在途同名委托「${name}」`);
      const loc = b.global[0]?.当前位置 || '';
      const scene = b.scene.find((s) => s.地点名称 === loc);
      const origin = (scene && scene.次要地区) || b.camp[0]?.营地位置 || loc || '当地';
      const code = contracts.nextContractCode(b.contracts);
      const dateLabel = strategy.formatGameDate(strategy.extractGameDate(b.global[0]?.当前时间));
      put(b, '委托表', 0, {
        委托号: code,
        委托名: name,
        委托人: patron,
        受理地区: origin,
        条款: terms,
        期限: deadline,
        报酬: reward,
        进度: '进行中',
        履约记录: `${dateLabel} 依剧情承接：${evidence}`,
        收讫记录: '未收款',
      });
      return { ...p, code, origin, deadline };
    }
    case 'quest': {
      const q = b.quests.find((x) => x.任务ID === p.id);
      need(questTitles.has(p.id) && (!q || ['已知', '进行中'].includes(q.状态)), '任务不存在或已终结');
      if (p.id === 'hm-arc')
        need(
          ['hm-gaza', 'hm-persia'].every((id) => b.quests.some((r) => r.任务ID === id && r.状态 === '完成')),
          '会师前置未完成'
        );
      need(
        Number.isInteger(p.stage) &&
          p.stage === (q ? q.阶段 + (['失败', '放弃'].includes(p.phase) ? 0 : 1) : 0),
        '任务不能跳阶段'
      );
      need(
        ['已知', '进行中', '完成', '失败', '放弃'].includes(p.phase) && (q || p.phase === '已知'),
        '任务须从已知开始'
      );
      const branch = p.branch ?? q?.分支 ?? '未定';
      need(
        p.stage <= 4 &&
          (['失败', '放弃'].includes(p.phase)
            ? p.stage < 4
            : p.phase === ['已知', '进行中', '进行中', '进行中', '完成'][p.stage]),
        '任务阶段与状态不符'
      );
      need(p.stage < 3 ? branch === '未定' : routes.get(p.id).includes(branch), '任务分支不符');
      need(!q || q.阶段 < 3 || branch === q.分支, '不能改写既定路线');
      put(b, '人物任务表', q ? b.quests.indexOf(q) + 1 : 0, {
        任务ID: p.id,
        任务名: questTitles.get(p.id),
        状态: p.phase,
        阶段: p.stage,
        分支: branch,
        证据: evidence,
        下一步: text(p.next, '任务下一步'),
        后果: evidence,
        关联委托: q?.关联委托 ?? '无',
      });
      break;
    }
    case 'meet': {
      const name = text(p.name, '新人物', 40);
      need(![b.protagonist[0], ...b.characters].some((r) => r.姓名 === name), '该人物已经登记');
      put(b, '重要角色表', 0, {
        姓名: name,
        角色类型: '配角',
        性别: text(p.gender, '性别', 12),
        一句话介绍: text(p.intro, '介绍', 180),
        所在地点: b.global[0].当前位置,
        在场状态: '在场',
        过往经历: evidence,
      });
      put(b, '角色数值表', 0, {
        角色姓名: name,
        好感度: 0,
        信任度: 0,
        了解程度: 0,
        芥蒂程度: 0,
        体力: 100,
        金钱: 0,
        压力: 0,
      });
      for (const skill of strategy.SIX_STATS)
        put(b, '才艺技能表', 0, { 角色姓名: name, 技能: skill, 数值: strategy.SIX_STAT_BASE });
      break;
    }
  }
}
function preview(b, d) {
  const seen = new Set();
  for (const p of d.facts.proposals) {
    propose(b, p, d.kind);
    if (d.kind === 'turn') need(d.body.includes(p.evidence), '事件依据必须逐字摘自已选正文原文');
    const key = JSON.stringify([p.type, p.code ?? p.id ?? p.name]);
    need(!seen.has(key), '同一轮不能重复提议相同对象的同类事件');
    seen.add(key);
  }
  const transfers = d.facts.proposals.filter(p => p.type === 'transfer');
  if (transfers.length) {
    const network = require('./commerce.cjs').network(b.strongholds);
    d.facts.transfers = transfers.map(({code}) => ({...network.get(code), taxed:b.domains.some(d => d.据点编号 === code)}));
  }
}
function apply(b, kind, facts, approved) {
  const ids = new Set(list(approved, 30)),
    selected = [];
  need(ids.size === approved.length, '填表项编号重复');
  for (const i of [...ids].sort((a, b) => a - b)) {
    need(Number.isInteger(i) && i >= 0 && i < facts.proposals.length, '填表项编号无效');
    const p = facts.proposals[i];
    const applied = propose(b, p, kind);
    selected.push(applied || p);
  }
  if (kind === 'world') return selected;
  if (facts.memo)
    put(b, '备忘录', 0, {
      任务名称: facts.summary,
      详细描述: facts.memo,
      关联角色: facts.characters.join('; '),
    });
  if (facts.situation) b.protagonist[0].近况 = facts.situation;
  if (facts.scene) b.scene.find((s) => s.地点名称 === b.global[0].当前位置).场景描述 = facts.scene;
  if (facts.chronicle) {
    const number = 1 + b.summary.reduce((n, r) => Math.max(n, Number(r.编码索引.slice(2))), 0);
    put(b, '纪要表', 0, {
      编码索引: 'AM' + String(number).padStart(4, '0'),
      时间跨度: b.global[0].当前时间,
      概览: facts.summary,
      纪要: facts.chronicle,
    });
  }
  return selected;
}
module.exports = { parse, apply, preview, routes };

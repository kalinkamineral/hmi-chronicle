'use strict';
const { catalog, locationRow, need, put, strategy } = require('./rules.cjs');

const REFRESH_EXTRA_COST = 10;
const BOARD_SIZE = 3;

const LANDED_POOL = [
  {
    id: 'gov_canal',
    name: '疏浚灌渠与陂塘',
    patron: '城邑水利司',
    category: '民生治理',
    difficulty: '低',
    reward: 50,
    terms: '亲赴城郊巡视渠堰淤塞处，督办乡民与工匠清淤修闸并核验完工簿册。',
    deadline: '本月内',
    source: '原版政务',
  },
  {
    id: 'gov_market_audit',
    name: '核验市肆斗斛与税契',
    patron: '平准署市令',
    category: '商贸整顿',
    difficulty: '低',
    reward: 60,
    terms: '抽查城内东西两市牙行度量衡与入城商税簿，平抑囤积并补收漏税。',
    deadline: '二十日内',
    source: '原版政务',
  },
  {
    id: 'gov_granary',
    name: '清查义仓陈粮与济贫',
    patron: '司仓参军',
    category: '民生治理',
    difficulty: '低',
    reward: 45,
    terms: '核对常平仓与义仓存粮账目，出陈易新并拨付口粮抚恤孤弱农户。',
    deadline: '本月内',
    source: '原版政务',
  },
  {
    id: 'gov_post_road',
    name: '整饬驿道馆舍与脚夫',
    patron: '都督府驿传司',
    category: '交通防务',
    difficulty: '中',
    reward: 70,
    terms: '巡查辖区沿线馆驿马匹与文书递送时效，肃清沿途盘剥行商的吏卒。',
    deadline: '一月内',
    source: '原版政务',
  },
  {
    id: 'gov_port_joint',
    name: '主持港区补给联席会议',
    patron: '港区勤务总署',
    category: '幻萌政务',
    difficulty: '中',
    reward: 85,
    terms: '协调本土官署与舰娘港区后勤的资材配额，理顺码头装卸与燃料补给规程。',
    deadline: '一月内',
    source: '幻萌政务',
  },
  {
    id: 'gov_artisan_guild',
    name: '调解工坊行会与新械纠纷',
    patron: '营造行会老匠',
    category: '幻萌政务',
    difficulty: '中',
    reward: 75,
    terms: '本土木石行会因港区新型机具冲击生计起争执，出面定立分包与学徒章程。',
    deadline: '二十五日内',
    source: '幻萌政务',
  },
  {
    id: 'gov_militia_drill',
    name: '检阅城防乡兵与烽燧',
    patron: '城防都虞候',
    category: '交通防务',
    difficulty: '中',
    reward: 80,
    terms: '校阅直辖城邑各坊团练与城外烽燧讯号，补齐箭矢火油并奖掖精壮。',
    deadline: '一月内',
    source: '原版政务',
  },
  {
    id: 'gov_census_refugee',
    name: '编户流民与授田垦荒',
    patron: '户曹司录',
    category: '民生治理',
    difficulty: '高',
    reward: 95,
    terms: '清点城外新至流民籍贯，划拨荒地农具并免租一年，防止豪强趁乱兼并。',
    deadline: '两月内',
    source: '原版政务',
  },
  {
    id: 'gov_coastal_beacon',
    name: '修筑航道灯塔与防深海哨所',
    patron: '海防巡检司',
    category: '幻萌政务',
    difficulty: '高',
    reward: 110,
    terms: '在要冲津渡加设夜间望楼与深海预警哨位，编定沿岸渔户联防号令。',
    deadline: '两月内',
    source: '幻萌政务',
  },
  {
    id: 'gov_academy_patron',
    name: '督办学舍讲筵与抄书校勘',
    patron: '州学博士',
    category: '文教礼制',
    difficulty: '低',
    reward: 55,
    terms: '拨款资助城中学馆抄录典籍与算学课业，亲自莅临评定月考优等生员。',
    deadline: '本月内',
    source: '原版政务',
  },
];

const MUSASHI_NOBLE_POOL = [
  {
    id: 'kyo_calligraphy',
    name: '御笔挥毫赐字题匾',
    patron: '近畿名刹住持',
    category: '宫廷艺事',
    difficulty: '低',
    reward: 45,
    terms: '应山城古刹与公卿庄园之请题写屏风墨宝与寺额，借笔墨润资充实内帑并结纳清流。',
    deadline: '十五日内',
    source: '天皇艺事',
  },
  {
    id: 'kyo_painting',
    name: '绘卷丹青与四季屏风',
    patron: '右京名门藤原氏旁支',
    category: '宫廷艺事',
    difficulty: '低',
    reward: 55,
    terms: '绘制岚山樱雨与平安京风物扇面卷轴，托近侍转赠京中好古公卿以换取献金与人情。',
    deadline: '二十日内',
    source: '天皇艺事',
  },
  {
    id: 'kyo_waka_salon',
    name: '主持宫廷歌会品评题咏',
    patron: '藏人所少将',
    category: '朝堂周旋',
    difficulty: '低',
    reward: 50,
    terms: '在庄园偏殿召集中下级公卿与女房举行和歌雅集，借品题诗作试探摄关家外围动向。',
    deadline: '本月内',
    source: '朝堂雅事',
  },
  {
    id: 'kyo_shinto_rite',
    name: '亲持神事祈禳与祭文',
    patron: '贺茂神社祝部',
    category: '神事仪礼',
    difficulty: '中',
    reward: 65,
    terms: '以巫女天皇身份主持季节祈谷与镇灾祭仪，安抚京畿神官并收受奉纳供奉。',
    deadline: '本月内',
    source: '幻萌朝堂',
  },
  {
    id: 'kyo_secret_edict',
    name: '密拟纶旨联络地方勤王豪族',
    patron: '隐密北面武士',
    category: '御谋反筹划',
    difficulty: '中',
    reward: 75,
    terms: '避开摄关耳目亲书密诏，交由心腹武士携往近畿与西国庄园筹措军资与人马承诺。',
    deadline: '一月内',
    source: '幻萌朝堂',
  },
  {
    id: 'kyo_scroll_appraisal',
    name: '鉴藏遣唐古卷与汉诗校注',
    patron: '大学寮文章博士',
    category: '宫廷艺事',
    difficulty: '低',
    reward: 60,
    terms: '辨析新近抵京的唐土诗集与旧藏拓本真伪，题跋定评以赢得文官集团敬重与谢仪。',
    deadline: '二十五日内',
    source: '朝堂雅事',
  },
  {
    id: 'kyo_manor_steward',
    name: '整顿御领庄园贡赋名册',
    patron: '内藏寮旧吏',
    category: '庄园经营',
    difficulty: '中',
    reward: 80,
    terms: '清查被摄关家侵占边缘的皇室庄园账目，追讨滞纳绢帛并重订庄官契约。',
    deadline: '一月内',
    source: '原版庄园',
  },
  {
    id: 'kyo_tea_broker',
    name: '茶席斡旋公卿田产争讼',
    patron: '中纳言门下家司',
    category: '朝堂周旋',
    difficulty: '高',
    reward: 90,
    terms: '两家公卿因庄园水权僵持不下，以中立尊贵身份设席调停，既收谢礼又埋下日后倒戈之线。',
    deadline: '一月内',
    source: '原版庄园',
  },
];

const GENERAL_LANDLESS_NOBLE_POOL = [
  {
    id: 'noble_calligraphy',
    name: '雅集题诗与书画润笔',
    patron: '城中名流雅社',
    category: '贵族雅事',
    difficulty: '低',
    reward: 45,
    terms: '应邀赴名门宅邸挥毫题诗并品鉴书画，既维系贵族声望又得一笔润笔谢仪。',
    deadline: '十五日内',
    source: '原版庄园',
  },
  {
    id: 'noble_mediation',
    name: '出面斡旋世家商契纠纷',
    patron: '地方世家家主',
    category: '朝堂周旋',
    difficulty: '中',
    reward: 65,
    terms: '以贵族名望充任两家门阀之间的公证人，调停庄园边界与商股争执并收取酬劳。',
    deadline: '二十五日内',
    source: '原版庄园',
  },
  {
    id: 'noble_estate_books',
    name: '清点外庄佃租与商栈红利',
    patron: '庄园总管',
    category: '庄园经营',
    difficulty: '低',
    reward: 55,
    terms: '核查庄园名下寄放的商栈股息与佃租旧账，催收欠款并重新议定下季分成。',
    deadline: '本月内',
    source: '原版庄园',
  },
  {
    id: 'noble_diplomat_letter',
    name: '代拟诸侯书信与密约草稿',
    patron: '幕府参赞',
    category: '朝堂周旋',
    difficulty: '中',
    reward: 75,
    terms: '凭借渊博仪礼与局势洞察替城中贵人起草外交国书与密约条款，事成领受厚赠。',
    deadline: '二十日内',
    source: '幻萌朝堂',
  },
  {
    id: 'noble_banquet_host',
    name: '筹办名门私宴与人脉撮合',
    patron: '港市大商绅',
    category: '贵族雅事',
    difficulty: '中',
    reward: 70,
    terms: '借庄园场地与名号主持一场小规模贵宾夜宴，撮合商绅与官吏达成通商默契。',
    deadline: '一月内',
    source: '原版庄园',
  },
  {
    id: 'noble_relic_inspect',
    name: '勘验古董奇珍与港区样件',
    patron: '行商珍宝阁',
    category: '幻萌朝堂',
    difficulty: '高',
    reward: 90,
    terms: '为商号鉴定一批来路不明的古籍与异世奇巧器物，写就鉴评文书并收取高额鉴金。',
    deadline: '一月内',
    source: '幻萌朝堂',
  },
];

function cleanStr(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextContractCode(contracts) {
  let maxNum = 0;
  for (const row of contracts || []) {
    const m = /^WT0*(\d+)$/.exec(cleanStr(row?.委托号));
    if (m) {
      const n = Number(m[1]);
      if (Number.isSafeInteger(n) && n > maxNum) maxNum = n;
    }
  }
  return 'WT' + String(maxNum + 1).padStart(4, '0');
}

function boardKindOf(tables, meta) {
  if (meta?.role === 'adventurer') return 'adventurer';
  return (tables?.domains || []).length > 0 ? 'landed_lord' : 'landless_lord';
}

function isMusashiContext(tables, meta) {
  const heroName = cleanStr(tables?.protagonist?.[0]?.姓名);
  const identity = cleanStr(tables?.protagonist?.[0]?.身份);
  return meta?.siteCode === 's_kyo' || heroName === '武藏' || /天皇/.test(identity);
}

function currentOrigin(tables, meta) {
  const loc = cleanStr(tables?.global?.[0]?.当前位置);
  const scene = (tables?.scene || []).find((s) => s.地点名称 === loc);
  if (scene && cleanStr(scene.次要地区)) return cleanStr(scene.次要地区);
  if (meta?.siteCode) {
    const site = locationRow(tables, meta.siteCode) || catalog.sites.find((s) => s.code === meta.siteCode);
    if (site?.据点名称 || site?.name) return site.据点名称 || site.name;
  }
  return cleanStr(tables?.camp?.[0]?.营地位置) || loc || '当地';
}

function poolFor(tables, meta, kind) {
  if (kind === 'landed_lord') return LANDED_POOL;
  if (kind === 'landless_lord') {
    return isMusashiContext(tables, meta)
      ? [...MUSASHI_NOBLE_POOL, ...GENERAL_LANDLESS_NOBLE_POOL]
      : [...GENERAL_LANDLESS_NOBLE_POOL, ...MUSASHI_NOBLE_POOL.slice(0, 2)];
  }
  return [];
}

function pickOffers(tables, meta, kind, seedStr, excludeIds = []) {
  const pool = poolFor(tables, meta, kind);
  if (!pool.length) return [];
  const activeNames = new Set(
    (tables?.contracts || [])
      .filter((c) => ['进行中', '待验收', '待结算'].includes(cleanStr(c.进度)))
      .map((c) => cleanStr(c.委托名))
  );
  const exclude = new Set(excludeIds);
  const origin = currentOrigin(tables, meta);
  const primary = pool.filter((item) => !activeNames.has(item.name) && !exclude.has(item.id));
  const fallback = pool.filter((item) => !activeNames.has(item.name));
  const sourceList = primary.length >= BOARD_SIZE ? primary : fallback.length ? fallback : pool;

  const ranked = sourceList.map((item, idx) => ({
    item,
    score: hashSeed(`${seedStr}:${item.id}:${idx}`),
  }));
  ranked.sort((a, b) => a.score - b.score);

  return ranked.slice(0, BOARD_SIZE).map(({ item }) => ({
    ...item,
    origin,
    rewardText: `${item.reward} 金`,
    accepted: false,
  }));
}

function boardMetaText(kind, tables, meta) {
  if (kind === 'landed_lord') {
    return {
      title: '地区治理与领主委托',
      subtitle: '处理直辖封邑的民生、商贸、防务与港区政务，亦可由正文与填表 AI 登记新委托。',
      acceptLabel: '批复承接',
    };
  }
  if (kind === 'landless_lord') {
    const musashi = isMusashiContext(tables, meta);
    return {
      title: musashi ? '宫廷雅事与庄园贵族委托' : '庄园贵族与朝堂委托',
      subtitle: musashi
        ? '身处平安京庄园筹划御谋反之余，可挥毫题咏、主持神事、斡旋公卿或整顿御领，亦可由正文与填表 AI 衍生新委托。'
        : '以无地庄园贵族身份承接书画雅集、世家斡旋与庄园事务，亦可由正文与填表 AI 衍生新委托。',
      acceptLabel: '应约承接',
    };
  }
  return {
    title: '雇佣兵与短期赏金差事',
    subtitle: '仅向无地冒险者开放的护商、清剿、助战与驿路差事，亦可由正文与填表 AI 衍生新委托。',
    acceptLabel: '揭榜承接',
  };
}

function contractBoardState(tables, meta) {
  const kind = boardKindOf(tables, meta);
  const month = String(tables?.global?.[0]?.当前时间 || '0867-01-01').slice(0, 7);
  const heroName = cleanStr(tables?.protagonist?.[0]?.姓名 || '主角');
  const texts = boardMetaText(kind, tables, meta);
  if (kind === 'adventurer') {
    return {
      kind,
      ...texts,
      mercenaryAllowed: true,
      lordBoardEnabled: false,
      freeRefreshAvailable: false,
      refreshCost: 0,
      offers: [],
    };
  }

  const saved = meta?.contractBoard;
  const validSaved =
    saved && saved.kind === kind && saved.month === month && Array.isArray(saved.offers) && saved.offers.length > 0;
  const activeNames = new Set(
    (tables?.contracts || [])
      .filter((c) => ['进行中', '待验收', '待结算'].includes(cleanStr(c.进度)))
      .map((c) => cleanStr(c.委托名))
  );
  const rawOffers = validSaved
    ? saved.offers
    : pickOffers(tables, meta, kind, `${heroName}:${meta?.siteCode || ''}:${month}:0`);
  const offers = rawOffers.map((o) => ({
    ...o,
    accepted: Boolean(o.accepted) || activeNames.has(o.name),
  }));
  const freeRefreshAvailable = saved?.freeRefreshMonth !== month;
  return {
    kind,
    month,
    ...texts,
    mercenaryAllowed: false,
    lordBoardEnabled: true,
    freeRefreshAvailable,
    refreshCost: freeRefreshAvailable ? 0 : REFRESH_EXTRA_COST,
    refreshCount: validSaved ? Number(saved.refreshCount || 0) : 0,
    offers,
  };
}

function executeContractBoard(tables, meta, a) {
  const kind = boardKindOf(tables, meta);
  need(kind !== 'adventurer', '无地冒险者请直接从雇佣兵与短期赏金差事揭榜');
  const mode = cleanStr(a?.mode);
  need(['refresh', 'accept'].includes(mode), '无效的领主委托操作');
  const date = strategy.extractGameDate(tables?.global?.[0]?.当前时间) || '0867-01-01';
  const month = date.slice(0, 7);
  const heroName = cleanStr(tables?.protagonist?.[0]?.姓名 || '主角');
  const state = contractBoardState(tables, meta);

  if (mode === 'refresh') {
    const cost = state.refreshCost;
    const acc = (tables.stats || []).find((r) => cleanStr(r.角色姓名) === heroName);
    need(acc, '主角资金记录缺失');
    const money = Number(acc.金钱) || 0;
    if (cost > 0) {
      need(money >= cost, `本月免费刷新已用尽，再次打听新委托需 ${cost} 金（当前 ${money} 金）`);
      acc.金钱 = money - cost;
    }
    const nextCount = (state.refreshCount || 0) + 1;
    const prevIds = state.offers.map((o) => o.id);
    const nextOffers = pickOffers(
      tables,
      meta,
      kind,
      `${heroName}:${meta?.siteCode || ''}:${month}:${nextCount}:${date}`,
      prevIds
    );
    meta.contractBoard = {
      kind,
      month,
      freeRefreshMonth: month,
      refreshCount: nextCount,
      refreshedAt: date,
      offers: nextOffers,
    };
    return {
      mode: 'refresh',
      kind,
      cost,
      offers: nextOffers,
      message: `已刷新${state.title}${cost ? `（耗费 ${cost} 金）` : '（本月首次免费）'}，新到 ${nextOffers.length} 项：${nextOffers.map((o) => o.name).join('、')}。`,
    };
  }

  const offerId = cleanStr(a?.offerId);
  const offer = state.offers.find((o) => o.id === offerId);
  need(offer, '委托榜中未找到该项委托，请先刷新列表');
  need(!offer.accepted, `已承接【${offer.name}】，请先完成当前一单`);
  const duplicate = (tables.contracts || []).some(
    (c) => cleanStr(c.委托名) === offer.name && ['进行中', '待验收', '待结算'].includes(cleanStr(c.进度))
  );
  need(!duplicate, `已存在在途同名委托【${offer.name}】`);

  const origin = offer.origin || currentOrigin(tables, meta);
  const code = nextContractCode(tables.contracts);
  const dateLabel = strategy.formatGameDate(date);
  put(tables, '委托表', 0, {
    委托号: code,
    委托名: offer.name,
    委托人: offer.patron,
    受理地区: origin,
    条款: offer.terms,
    期限: offer.deadline || '近期',
    报酬: `${offer.reward} 金`,
    进度: '进行中',
    履约记录: `${dateLabel} 于${origin}接下${state.title}【${offer.category}】。`,
    收讫记录: '未收款',
  });

  meta.contractBoard = {
    kind,
    month,
    freeRefreshMonth: meta.contractBoard?.freeRefreshMonth || null,
    refreshCount: state.refreshCount || 0,
    refreshedAt: meta.contractBoard?.refreshedAt || date,
    offers: state.offers.map((o) => (o.id === offer.id ? { ...o, accepted: true } : o)),
  };
  return {
    mode: 'accept',
    kind,
    dealCode: code,
    offer,
    message: `已承接${state.title} ${code}【${offer.name}】（委托人：${offer.patron}，报酬 ${offer.reward} 金）。`,
  };
}

module.exports = {
  LANDED_POOL,
  MUSASHI_NOBLE_POOL,
  GENERAL_LANDLESS_NOBLE_POOL,
  nextContractCode,
  boardKindOf,
  contractBoardState,
  executeContractBoard,
};

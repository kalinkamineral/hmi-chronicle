(function (global) {
  'use strict';

  /*
   * 十字军之王·幻萌入侵 · 随卡酒馆助手战略引擎与交互模块
   * 覆盖：按月领地税账与民心/控制力、庄园设施建升（模组原文）、
   * 8通用+13地域常备军籍（SVG攻防图标）、委托验收结清与雇佣兵差事、港口圣建与格里芬支援。
   */

  const {commit,resolveCheck:rollCheck}=global.HmiJourney || require('./journey');
  const resolveCheck=(snapshot,cmd,rng)=>rollCheck(snapshot,cmd,rng,checkBonus);
  const GRIFFIN_POOL=require('./griffin.json');
  const HOLY_BUILD_POOL=require('./warshipgirls.json');
  const ARKNIGHTS_POOL=require('./arknights.json');
  const deny=message=>Promise.resolve({ok:false,message});
  var UNIT_ART = /* INLINE_UNIT_ART */ {};

  var ANCHOR_ICON_SVG = '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.5"/><line x1="12" y1="7.5" x2="12" y2="21"/><line x1="8" y1="11" x2="16" y2="11"/><path d="M5 13a7 7 0 0 0 14 0"/><polyline points="3.5 14.5 5 13 6.5 14.5"/><polyline points="17.5 14.5 19 13 20.5 14.5"/></svg>';
  var SPARK_ICON_SVG = '<svg class="inline-svg-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 6.2L20.5 12l-6.3 2.8L12 21l-2.2-6.2L3.5 12l6.3-2.8L12 3z"/></svg>';
  var SWORD_ICON_SVG = '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/></svg>';
  var SHIELD_ICON_SVG = '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';
  var SIEGE_ICON_SVG = '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"/><path d="M6 20V8l3-3 3 3 3-3 3 3v12"/><path d="M10 20v-5h4v5"/></svg>';
  var COUNTER_ICON_SVG = '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>';
  var LOCK_ICON_SVG = '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  var COIN_ICON_SVG = '<svg class="unit-stat-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M9 10h6"/><path d="M9 14h6"/></svg>';

  var SIX_STAT_ICONS = {
    '外交': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8"/><path d="M8 11h6"/></svg>',
    '军事': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/><path d="M16 16l4 4"/><path d="M8 16l-4 4"/></svg>',
    '管理': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><path d="M5 7h14"/><path d="M5 7l-2.5 6h5L5 7z"/><path d="M19 7l-2.5 6h5L19 7z"/><line x1="8" y1="21" x2="16" y2="21"/></svg>',
    '谋略': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    '学识': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h7a4 4 0 0 1 3 1.4A4 4 0 0 1 15 4h7v15h-7a3 3 0 0 0-3 2.5A3 3 0 0 0 9 19H2V4z"/><line x1="12" y1="5.4" x2="12" y2="21.5"/></svg>',
    '勇武': '<svg class="stat-emblem-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/><path d="M12 7v8"/><path d="M8.5 11h7"/></svg>'
  };

  var SCALE_TIERS = {
    1: { name: '村庄', upgradeCost: 0 },
    2: { name: '村镇', upgradeCost: 260 },
    3: { name: '城市', upgradeCost: 420 },
    4: { name: '都会', upgradeCost: 620 },
    5: { name: '大都市', upgradeCost: 880 }
  };

  // 图鉴简称与卡内效果；sprite 对应已内联的无损图层。
  const FACILITY_CATALOG = [
    {"id":"port_bathhouse","sprite":"hm_bath","name":"港区澡堂浴场","camp":false,"baseCost":85,"taxPerLevel":3,"maxLevel":6,"desc":"公共浴场独立运营，和宫廷里的私人淋浴分开。","effect":"温汤休整：带惩罚的非对抗检定，目标值额外提高 1 / 2 / 3。 每级月税 +3 金。","levels":["简易冲澡区","小型浴场","港区澡堂","综合浴场","复合型澡堂","蒸汽设施"],"interiors":["鞍山钢铁"],"levelDescs":["","以粗糙木料临时搭设的冲澡区，供提督与舰娘洗沐。","以规整木料修筑的港区小型浴场，供提督与舰娘入浴。","初具规模的港区砖木公共澡堂，专辟有提督与舰娘浴池。","临水而建的完备综合浴场，筑有提督与舰娘专用的温汤池阁。","陈设奢华的复合型大浴场，是提督与舰娘专用的汤池宫苑。","无论是对于提督还是舰娘，泡澡都是一件愉快的事情，港湾区域的设施足够让他们放松心情，而且这些设施还会为我们提供大量的税金。"]},
    {"id":"navy_canteen","sprite":"hm_restaurant","name":"假日俱乐部食堂","camp":false,"baseCost":65,"taxPerLevel":2,"maxLevel":6,"desc":"从社区食堂一路扩建至维内托国宴馆。","effect":"集体供餐：给已编成兵团扩编，费用降低 5% / 10% / 15%。 每级月税 +2 金。","levels":["社区食堂","路边馆","连锁饭店","美食家园","武藏饭店","维内托国宴馆"]},
    {"id":"trade_exchange","sprite":"hm_navy_trade_exchange","name":"港区商贸公所","camp":false,"baseCost":100,"taxPerLevel":6,"maxLevel":6,"desc":"木制起重机的吱呀声与商贩的吆喝在码头交织，往来船队在此卸下重荷。公所大厅内人声鼎沸，大宗货物的交割时刻牵动着港区的商贸脉搏。","effect":"集中采买：其他设施的建造、升级费用减 5 / 10 / 15 金，最低 5 金。 每级月税 +6 金。","interiors":["结算账房","海图与航务室","海产集市","盐业专栈","木料贮场","织物交易厅","丝绸行栈","茗茶栈房","瓷器货栈","香料行会"]},
    {"id":"hm_airship","sprite":"hm_airship","name":"空艇维修站","camp":false,"baseCost":115,"taxPerLevel":0,"maxLevel":6,"desc":"空艇维护、情报与远途运输。","effect":"空中侦察：主角主动发起谋略对抗时，目标值提高 1 / 2 / 3。","levels":["空艇维修站","空艇维护机关","悠久保全机构","兴登堡机场","普罗米修斯号","基诺夫已到达"]},
    {"id":"hm_school","sprite":"hm_school","name":"港区学院","camp":false,"baseCost":90,"taxPerLevel":0,"maxLevel":6,"desc":"从幼儿园发展至港区学院，院内可增设不同学科。","effect":"讲习：主角非对抗学识检定目标值提高 1 / 2 / 3。","levels":["幼儿园","完全小学","初级中学","高级中学","专科大学","港区学院"],"interiors":["港区图书馆","战史研究室","工作沙龙","留学生局","预备军官部"]},
    {"id":"hm_dormitory","sprite":"hm_dormitory","name":"港区宿舍","camp":false,"baseCost":75,"taxPerLevel":0,"maxLevel":6,"desc":"为港区成员提供住所。大同人馆是宿舍的内装，不另占外位。","effect":"安置人手：整饬治安时另加 1 / 2 / 3 控制力。大同人馆可降低新兵种组建费用。","levels":["小型宿舍","集中住宅","舰娘集住","酒店化改造","七天连锁","大和宾馆"],"interiors":["猫咖","音乐酒店","武装力量大同人馆"],"levelDescs":["","陈设朴素的小型营舍，为初来乍到的人员提供基础落脚处。","扩建的海军水兵宿舍，整齐划一，能够容纳更多人员栖宿。","整修一新的舒适宿舍，居住环境大为改善，带有临海客驿风貌。","NEOFORCE新式宿舍，以现代规制营造出洁净便利的起居环境。","气派的大型居住群落，宛如城中之城，常年住客云集。","住里面的人会变得很精神。"]},
    {"id":"hm_cinema","sprite":"hm_cinema","name":"放映室","camp":false,"baseCost":60,"taxPerLevel":0,"maxLevel":6,"desc":"从简单放映室到多媒体娱乐中心。","effect":"巡回放映：巡城安民时若民众好感小于零，额外恢复 3 / 5 / 7 点。","levels":["简单放映室","小型家庭影院","挖掘型VCD机","挖掘型DVD机","挖掘型蓝光播放机","挖掘型PS5附带黑神话豪华版"]},
    {"id":"hm_market","sprite":"hm_market","name":"集市广场","camp":false,"baseCost":65,"taxPerLevel":0,"maxLevel":6,"desc":"经营本地零售，不替代港口的大宗商贸。","effect":"赶集日：控制力达到 80 的自有驻地，巡城安民费用减 3 / 5 / 7 金。","levels":["集市","集市广场","交易场所","商人办公室","商人公会","商业广场"]},
    {"id":"hm_workshop","sprite":"hm_workshop","name":"工坊","camp":false,"baseCost":95,"taxPerLevel":0,"maxLevel":6,"desc":"改良工坊之后选择一种生产方向，仍占原外位。","effect":"工匠协作：其他设施的约定工期缩短 10% / 15% / 20%，至少一天，到期自动完工启用。","levels":["工坊","改良工坊"],"branches":["木工","石工","纺织"]},
    {"id":"hm_storage","sprite":"hm_storage","name":"仓库","camp":false,"baseCost":70,"taxPerLevel":0,"maxLevel":6,"desc":"仓库之后分为大仓库与谷仓两条路线。","effect":"大仓库：领地扩建减 5/10/15%。谷仓：负好感时安民减 3/5/7 金。","levels":["储藏室","仓库"],"branches":["大仓库","谷仓"]},
    {"id":"hm_stable","sprite":"hm_stable","name":"马厩","camp":false,"baseCost":80,"taxPerLevel":0,"maxLevel":6,"desc":"马厩工人之后可向马匹、犬舍或竞速方向发展。","effect":"备马：新编骑兵队伍节省 5% / 10% / 15%。","levels":["马厩","干草棚","马厩工人"],"branches":["巨型马厩","犬舍","战车竞速"]},
    {"id":"navy_club_maa_manor","sprite":"navy_club_maa_manor","name":"兰开斯特庄园","camp":false,"baseCost":100,"taxPerLevel":0,"maxLevel":6,"desc":"拥有独立建筑线的常备军庄园，并非提督府主楼。","effect":"庄园募兵：新编步兵队伍减免 5% / 10% / 15%，与其他首募优惠取最高。"},
    {"id":"hm_fortress_artillery","sprite":"hm_fortress_artillery","name":"环状炮兵工事","camp":false,"baseCost":130,"taxPerLevel":0,"maxLevel":6,"desc":"环形炮台发展成复合防线，内设炮兵指挥部。","effect":"威慑：驻地控制力低于 50 时，整饬治安额外恢复 3 / 5 / 7 点。","levels":["环状炮兵工事","港区棱堡","炮兵训练场","复合炮兵防线","炮兵堡垒","我方381已部署"],"interiors":["炮兵指挥部"]},
    {"id":"hm_train_gun","sprite":"hm_train_gun","name":"列车炮","camp":false,"baseCost":155,"taxPerLevel":0,"maxLevel":6,"desc":"沿萌铁运输的攻城火炮。","effect":"炮兵协同：攻城类兵团扩编减免 8% / 12% / 16%，与食堂取最高。","levels":["列车炮","培训炮兵","改良火炮","近代化改修","列奥波德版本","破天巨爱"]},
    {"id":"hm_military_staff","sprite":"hm_military_staff","name":"参谋部","camp":false,"baseCost":125,"taxPerLevel":0,"maxLevel":6,"desc":"从策划机关发展为合成参谋本部。","effect":"会战推演：主角军事对抗目标值提高 1 / 2 / 3。","levels":["新策划机关","简单参谋部","定时汇报会议","军务扩大会议","御前军事会议","合成参谋本部"]},
    {"id":"hm_spandex_plantation","sprite":"hm_spandex_plantation","name":"氨纶种植园","camp":false,"baseCost":110,"taxPerLevel":0,"maxLevel":6,"desc":"由小型种植园走向分销经营。","effect":"特许经营：自有驻地繁荣度达到 3 时，每月税基额外增加 1 / 2 / 3 金，不跨领地重复计算。","levels":["小型氨纶种植园","中型氨纶种植园","大型氨纶种植园","丝袜分销机构","丝袜代理机构","一带一路特许经营权"],"levelDescs":["","开辟在港郊的微型种植田垄，尝试人工培植异界作物。","小有规模的田畦工坊，引水灌溉，精心呵护新异作物的幼苗。","畦陌纵横的标准种植庄园，运作有序，已成港区标志景观。","连绵成片的中型种植林带，垄沟严整，田间劳作繁忙不绝。","一望无垠的集约化农业总基地，将神奇织材播种至整片平野。","种植园产出的氨纶供应本地市场与商路。"]},
    {"id":"supply","sprite":"supply","name":"补给帐篷","camp":true,"baseCost":40,"taxPerLevel":0,"maxLevel":6,"desc":"备下干粮、工具与军械。","effect":"筹备：降低其他营地设施的新建费用（减 5/10/15 金）。","interiors":["随军商贩","修理工","铁匠","军械库"]},
    {"id":"barber","sprite":"barber","name":"理发师帐篷","camp":true,"baseCost":45,"taxPerLevel":0,"maxLevel":6,"desc":"处理伤病，为营地提供随军医疗。","effect":"战前整备：缓解带惩罚的勇武检定（目标值 +1/2/3）。"},
    {"id":"baggage","sprite":"baggage","name":"辎重队","camp":true,"baseCost":55,"taxPerLevel":0,"maxLevel":6,"desc":"组织车畜，将材料送到工地。","effect":"搬运：缩短营地外设升级的约定工期（缩短 10/15/20%）。"},
    {"id":"mess","sprite":"mess","name":"膳食帐篷","camp":true,"baseCost":50,"taxPerLevel":0,"maxLevel":6,"desc":"以营火和行军炊具操办伙食。","effect":"随军供餐：为已有兵团扩编节省金币（减 5/10/15%）。"},
    {"id":"fire","sprite":"fire","name":"熊熊篝火","camp":true,"baseCost":30,"taxPerLevel":0,"maxLevel":6,"desc":"旅人歇脚、分享传闻的地方。","effect":"围炉交谈：主角普通外交检定获得加成（目标值 +1/2/3）。"},
    {"id":"training","sprite":"training","name":"试炼场","camp":true,"baseCost":65,"taxPerLevel":0,"maxLevel":6,"desc":"箭靶与对练场，供护卫操练。","effect":"演武：主角主动发起勇武对抗时获得加成（目标值 +1/2/3）。"},
    {"id":"perimeter","sprite":"perimeter","name":"营地外缘","camp":true,"baseCost":55,"taxPerLevel":0,"maxLevel":6,"desc":"哨塔、壕沟与围栏守卫营地。","effect":"警戒：主角应对谋略对抗时获得加成（目标值 +1/2/3）。"},
    {"id":"hm_tank","sprite":"hm_tank","name":"反潜自走战车","camp":true,"baseCost":115,"taxPerLevel":0,"maxLevel":6,"desc":"打捞反潜用自走战车，独立占位，不能另插内装。","effect":"运输：降低营地设施的升级费用（减 5/10/15 金）。","levels":["打捞反潜用自走战车","安装什么都能烧的引擎","配置旧时代运载舱","升起骄傲的旗帜","喷涂阿基米多顿涂装","中世纪的黎曼努斯"]},
    {"id":"hm_helicopte","sprite":"hm_helicopte","name":"长期租赁雨云号","camp":true,"baseCost":140,"taxPerLevel":0,"maxLevel":6,"desc":"机组和起降条件齐备才能侦察与转运，不另插内装。","effect":"侦察：主角主动发起谋略对抗时获得加成（目标值 +1/2/3）。","levels":["长期租赁雨云号","开除佐巴杨机长","开除博南副机长","开除朱卫民机长","去掉复兴航空涂装","观看空中浩劫"]}
  ];
  const LEGACY_FACILITIES = [
    {"name":"花洒淋浴水房","id":"shower_house","sprite":"court0","legacy":true,"taxPerLevel":2,"maxLevel":6,"effect":"仅保留旧档月税；新设改良归入提督府。"},
    {"name":"水循环式空调","id":"water_ac","sprite":"court1","legacy":true,"taxPerLevel":4,"maxLevel":6,"effect":"仅保留旧档月税；新设改良归入提督府。"},
    {"name":"大理石水热地暖","id":"floor_heating","sprite":"court2","legacy":true,"taxPerLevel":3,"maxLevel":6,"effect":"仅保留旧档月税；新设改良归入提督府。"},
    {"name":"港区无鞋化庭院","id":"shoeless_court","sprite":"court3","legacy":true,"taxPerLevel":3,"maxLevel":6,"effect":"仅保留旧档月税；新设改良归入提督府。"},
    {"name":"武装力量大同人馆","id":"armed_cathedral","sprite":"hm_dormitory","legacy":true,"taxPerLevel":5,"maxLevel":6,"effect":"仅保留旧档月税；新设改良归入宿舍。"}
  ];
  const COURT = [
    {"name":"花洒淋浴","id":"court0","baseCost":60,"effect":"整饬治安时，民众好感 +1。"},
    {"name":"水循环式空调","id":"court1","baseCost":90,"effect":"在宫廷主持管理检定，目标值 +1。"},
    {"name":"水热地暖","id":"court2","baseCost":80,"effect":"冬季（12–2 月）巡城安民，好感额外 +3。"},
    {"name":"宫廷无鞋化","id":"court3","baseCost":70,"effect":"在宫廷主动发起外交对抗，目标值 +2。"}
  ];

  /* 8 支通用常备兵（各地可募） + 13 支地域特色精锐（受当前位置/直辖领地地点锁约束） */
  var REGIMENT_CATALOG = [
    { key: 'light_footmen',         tier: 'common',   name: '轻步兵',           unitClass: '散兵',     cost: 45,  atk: 10,  def: 16, siege: 0,   counters: ['重步'],             profile: '攻10/韧16·克重步',           art: 'assets/units/light_footmen.webp',         region: '各地通用',    note: '装备轻甲与标枪短盾的通用散兵，善于依托地形周旋袭扰，牵制行动迟缓的重装步兵。' },
    { key: 'bowmen',                tier: 'common',   name: '弓箭手',           unitClass: '弓手',     cost: 55,  atk: 25,  def: 10, siege: 0,   counters: ['散兵'],             profile: '攻25/韧10·克散兵',           art: 'assets/units/bowmen.webp',                region: '各地通用',    note: '各地常备的远程弓手，齐射箭雨足以压制缺乏重甲掩护的散兵阵线。' },
    { key: 'pikemen_unit',          tier: 'common',   name: '长枪兵',           unitClass: '长矛',     cost: 60,  atk: 22,  def: 24, siege: 0,   counters: ['轻骑', '重骑'],     profile: '攻22/韧24·克轻骑/重骑',       art: 'assets/units/pikemen_unit.webp',          region: '各地通用',    note: '结阵持长枪拒马的稳固步卒，枪林密布之际足以阻遏轻重骑兵的正面冲锋。' },
    { key: 'light_horsemen',        tier: 'common',   name: '轻骑兵',           unitClass: '轻骑兵',   cost: 65,  atk: 22,  def: 15, siege: 0,   counters: ['弓手', '火器'],     profile: '攻22/韧15·克弓手/火器',       art: 'assets/units/light_horsemen.webp',        region: '各地通用',    note: '机动迅捷的轻装哨骑，擅长穿插侧翼、追击溃兵并冲散远程弓手与火器阵线。' },
    { key: 'armored_footmen',       tier: 'common',   name: '披甲步兵',         unitClass: '重步兵',   cost: 75,  atk: 32,  def: 22, siege: 0,   counters: ['长矛'],             profile: '攻32/韧22·克长矛',           art: 'assets/units/armored_footmen.webp',       region: '各地通用',    note: '身披札甲或锁甲的精锐近战步兵，凭厚重盾阵与白刃搏杀足以碾碎长枪方阵。' },
    { key: 'onager',                tier: 'common',   name: '野驴炮',           unitClass: '攻城器械', cost: 70,  atk: 0,   def: 12, siege: 0.2, counters: [],                   profile: '韧12/攻城0.2·攻城',          art: 'assets/units/onager.webp',                region: '各地通用',    note: '以扭力绳索驱动的传统投石器械，虽不擅野战搏杀，却是拔城拆垒的实用攻城器具。' },
    { key: 'hm_inftan',             tier: 'common',   name: '火枪兵',           unitClass: '火器兵',   cost: 85,  atk: 45,  def: 25, siege: 0,   counters: ['重步'],             profile: '攻45/韧25·克重步',           art: 'assets/units/hm_inftan.webp',             modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_inftan.dds' }, region: '各地通用',    note: '由港区工坊仿制火绳铳装备的火器步兵，齐射铅弹足以洞穿传统重步兵的厚重甲胄。' },
    { key: 'hm_mercenary_infantry', tier: 'common',   name: '意大利盾弩手',     unitClass: '弓手',     cost: 95,  atk: 60,  def: 40, siege: 0,   counters: ['诸骑', '火器'],     profile: '攻60/韧40·克诸骑/火器',       art: 'assets/units/hm_mercenary_infantry.webp', modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_mercenary_infantry.dds' }, region: '各地通用',    note: '背负巨型帕维斯盾、操持重弩的精锐雇佣弩手，既能凭盾阵抵御远程火力，也能阻击骑兵突袭。' },

    { key: 'hm_tieyaozi',           tier: 'regional', name: '铁鹞子',           unitClass: '重骑兵',   cost: 120, atk: 110, def: 40, siege: 0,   counters: ['重步'],             profile: '攻110/韧40·克重步',          art: 'assets/units/hm_tieyaozi.webp',           modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_tieyaozi.dds' }, region: '河西·瓜州', note: '铁鹞子，又作铁鹞军。是长春以平夏部骑兵为基干组建的重装骑兵部队。总数三千，分十队，皆由河西党项羌贵族豪酋子弟和亲信组成，骑良马，着重甲，刺斫不入，用钩索绞联于马上，虽死不坠于地。可以驰骋在平原旷野。作战时，多使之奔袭冲击。' },
    { key: 'hm_han_horse_archers',  tier: 'regional', name: '选锋精锐',         unitClass: '骑射手',   cost: 105, atk: 100, def: 60, siege: 0,   counters: ['散兵', '骑射'],     profile: '攻100/韧60·克散兵/骑射',      art: 'assets/units/hm_han_horse_archers.webp',  modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_horse_archers.dds' }, region: '河西·边镇', note: '这些重装骑射手有着比其游牧同胞更精良的武备，装备有包括骑兵弩在内的重型投送武器，用以驱逐向军队发起袭击的游牧部队' },
    { key: 'shatuo_conrois',        tier: 'regional', name: '鸦儿军',           unitClass: '重骑兵',   cost: 115, atk: 110, def: 30, siege: 0,   counters: ['重步'],             profile: '攻110/韧30·克重步',          art: 'assets/units/shatuo_conrois.webp',        modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/shatuo_conrois.dds' }, region: '朔方·灵武', note: '这些由沙陀武士们组成的精锐骑兵是晚唐五代最可怕的力量之一，被称作太保的军官统御他们将敌人送去地狱' },
    { key: 'hm_goldcloaks',         tier: 'regional', name: '港区警备队',       unitClass: '重步兵',   cost: 75,  atk: 30,  def: 35, siege: 0,   counters: ['散兵', '长矛'],     profile: '攻30/韧35·克散兵/长矛',       art: 'assets/units/hm_goldcloaks.webp',         modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_goldcloaks.dds' }, region: '港区领地', note: '皮兰的守备部队，俗称GALO袍子，是一支不容小觑的力量。他们披着染成金色的羊毛斗篷，手持短矛、长棍，身着黑色锁子甲和手套，在王国的任何地方都能一眼认出他们。' },
    { key: 'china_jinjun',          tier: 'regional', name: '御林军',           unitClass: '重步兵',   cost: 95,  atk: 40,  def: 45, siege: 0,   counters: ['重步', '诸骑'],     profile: '攻40/韧45·克重步/诸骑',       art: 'assets/units/china_jinjun.webp',          modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/china_jinjun.dds' }, region: '关中·长安', note: '御林军是当今中国天子——一些蛮夷将其称为龙帝的亲军，尽管在平时被视为仪仗部队，然而她们黄金的铠甲仍然不是一般的边军所能动摇的。' },
    { key: 'kr_qingdao',            tier: 'regional', name: '青岛港守备队',     unitClass: '火器兵',   cost: 110, atk: 75,  def: 12, siege: 0,   counters: ['重步', '重骑'],     profile: '攻75/韧12·克重步/重骑',       art: 'assets/units/kr_qingdao.webp',            modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/kr_qingdao.dds' }, region: '胶东·即墨', note: '被称作德属东亚的游侠团体所属的部队，装备古代的火绳枪，几乎不接受朝廷的委托。她们宣称自己的古代君主将在旧都沦陷后回到青岛，并最终建立一个有大德的新王朝。' },
    { key: 'cheirosiphon',          tier: 'regional', name: '基耶罗喷火筒',     unitClass: '攻城器械', cost: 90,  atk: 0,   def: 16, siege: 0.3, counters: [],                   profile: '韧16/攻城0.3·攻城',          art: 'assets/units/cheirosiphon.webp',          modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/cheirosiphon.dds' }, region: '东罗马', note: '基耶罗喷火筒是拜占庭独特的攻城单位，取代了拜占庭人的攻城锤，可以连续不断地喷射火焰对部队或建筑物造成攻城伤害，喷射的希腊火会点燃地面，继续持续不断地造成伤害' },
    { key: 'qizilbash',             tier: 'regional', name: '奇兹尔巴什',       unitClass: '骑射手',   cost: 100, atk: 90,  def: 25, siege: 0,   counters: ['散兵', '轻骑'],     profile: '攻90/韧25·克散兵/轻骑',       art: 'assets/units/qizilbash.webp',             modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/qizilbash.dds' }, region: '波斯·大不里士', note: '奇兹尔巴什是善战的武士和热情的士兵，以招展的红色头巾而著名，他们是圣陨骑兵的苗裔，是为了对抗拜占庭帝国的小海狸军团而组织的部队，随着波斯地区索米尼亚信仰的沦亡，最终为萨法维教团所复兴。' },
    { key: 'fursan_al_aqsa',        tier: 'regional', name: '阿克萨骑士',       unitClass: '散兵',     cost: 80,  atk: 50,  def: 12, siege: 0,   counters: ['诸骑', '装甲'],     profile: '攻50/韧12·克诸骑/装甲',       art: 'assets/units/fursan_al_aqsa.webp',        modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/fursan_al_aqsa.dds' }, region: '黎凡特·加沙', note: 'Fursan al-Aqsa，即阿克萨清真寺的骑士，是受到索米尼亚信仰重大影响的伊斯兰教薇尔德派所属的武装力量，虽然被称为骑士，但其实更接近于刺客团体，由于受到索米尼亚信仰的影响，薇尔德派乐于招募那些年轻美丽的女性加入自己的教团并训练她们为武士和刺客，她们被送往巴格达或者伊斯法罕，刺杀阿巴斯朝廷的突厥军官和激进派。' },
    { key: 'hm_kheshig',            tier: 'regional', name: '苏赫巴托尔的神侍', unitClass: '骑射手',   cost: 115, atk: 85,  def: 50, siege: 0,   counters: ['轻骑', '战象'],     profile: '攻85/韧50·克轻骑/战象',       art: 'assets/units/hm_kheshig.webp',            modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_kheshig.dds' }, region: '西域·草原', note: '作为长生天的一个侧面，伟大的苏赫巴托尔赐予侍奉她的姑娘们999之力，在伟大的苏赫巴托尔面前，即便是蚊子也无法飞跃她们的箭矢。' },
    { key: 'japan_jinjun',          tier: 'regional', name: '北面武士',         unitClass: '重步兵',   cost: 90,  atk: 30,  def: 50, siege: 0,   counters: ['重步', '诸骑'],     profile: '攻30/韧50·克重步/诸骑',       art: 'assets/units/japan_jinjun.webp',          modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/japan_jinjun.dds' }, region: '东瀛·平安京', note: '为天皇效忠的武士虽然稀少，但并非不存在。' },
    { key: 'hm_maghreb_guard',      tier: 'regional', name: '教廷护教军',       unitClass: '重步兵',   cost: 95,  atk: 30,  def: 60, siege: 0,   counters: ['长矛', '重步'],     profile: '攻30/韧60·克长矛/重步',       art: 'assets/units/hm_maghreb_guard.webp',      modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_guard.dds' }, region: '意半岛·罗马', note: '负责保卫教廷的强力重装骑士，在欧洲很少有人可以突破如此强大的防御阵列。' },
    { key: 'hm_scandinavia_guard',  tier: 'regional', name: '卑尔根民兵',       unitClass: '散兵',     cost: 80,  atk: 30,  def: 60, siege: 0,   counters: ['长矛', '重步'],     profile: '攻30/韧60·克长矛/重步',       art: 'assets/units/hm_scandinavia_guard.webp',  modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_guard.dds' }, region: '北欧·卑尔根', note: '由卑尔根训练的民兵，使用看上去和所有民兵一样弱不禁风。' },

    { key: 'train_gun',             tier: 'port',     name: '列车炮',           unitClass: '攻城器械', cost: 165, atk: 12,  def: 28, siege: 0.6, counters: [],                   profile: '攻12/韧28/攻城0.6·攻城',      art: 'assets/manor/hm_train_gun.webp',          modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/train_gun.dds' }, region: '港区专属',    note: '列车炮是昂贵且强大的攻城武器，只有来自NEOFORCE的萨满可以操纵她们，就像巫术一般。按道理来说它能蒸发大量的敌人，但是从来没有城墙以外的东西受到过它的伤害。' },
    { key: 'hm_landsknecht_siger',  tier: 'port',     name: '幼明工兵团',       unitClass: '长矛',     cost: 105, atk: 42,  def: 36, siege: 0.25, counters: ['轻骑', '重骑'],    profile: '攻42/韧36/攻城0.25·克诸骑',   art: 'assets/units/pikemen_unit.webp',          modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_landsknecht_siger.dds' }, region: '港区专属',    note: '工兵团是特殊的长枪部队，不但拥有媲美其他长枪部队的战斗力，还能通过土方作业来获取其他兵士所不具备的围城进度。' },
    { key: 'hm_381',                tier: 'port',     name: '随行舰炮',         unitClass: '攻城器械', cost: 145, atk: 36,  def: 26, siege: 0.45, counters: ['重步'],            profile: '攻36/韧26/攻城0.45·克重步',   art: 'assets/manor/hm_fortress_artillery.webp', modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_381.dds' }, region: '港区专属',    note: '索米尼亚人使用一种驱逐舰操纵的特别强大的炮击装置能对敌人进行打击，价格十分昂贵。在没有列车炮的时候，就使用舰炮与你们作战吧。' },
    { key: 'warshipgirl_samurai',   tier: 'port',     name: '荣誉卫队',         unitClass: '重步兵',   cost: 130, atk: 78,  def: 58, siege: 0,   counters: ['重步', '长矛'],     profile: '攻78/韧58·克重步/长矛',       art: 'assets/units/hm_goldcloaks.webp',         modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/warshipgirl_samurai.dds' }, region: '港区专属',    note: '荣誉卫队是由极度精英的舰娘武士组成的亲卫团体，荣誉卫队的胜利就是提督的胜利。' },
    { key: 'navy_warshipgirl_samurai', tier: 'port',  name: '御林铁卫',         unitClass: '重骑兵',   cost: 145, atk: 120, def: 52, siege: 0,   counters: ['重步', '弓手'],     profile: '攻120/韧52·克重步/弓手',      art: 'assets/units/hm_maghreb_guard.webp',      modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/warshipgirl_samurai.dds' }, region: '港区专属',    note: '身穿白色铁甲的骑士是港区的尖兵，是帝王的后嗣，没有什么人能直面白骑士的威压！' },
    { key: 'hm_hunjian_guards',     tier: 'port',     name: '花舞的旋律-誓约卫队', unitClass: '重步兵', cost: 150, atk: 92,  def: 72, siege: 0,   counters: ['重步', '诸骑'],     profile: '攻92/韧72·克重步/诸骑',       art: 'assets/manor/navy_club_maa_manor.webp',   modArt: { mod: '2224124758', path: 'gfx/interface/illustrations/men_at_arms_big/hm_hunjian_guards.dds' }, region: '誓约专属',    requireOath: true, note: '提督婚舰卫队的第一等级，由已缔结誓约的婚舰亲手整编护持，既可在殿前护驾，亦能在阵前破敌。' },

    { key: 'black_armor_cavalry',   tier: 'regional', name: '玄甲军',           unitClass: '重骑兵',   cost: 125, atk: 118, def: 46, siege: 0,   counters: ['重步', '弓手'],     profile: '攻118/韧46·克重步/弓手',      art: 'assets/units/hm_tieyaozi.webp',           modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/xuanjia_cavalry.dds' }, region: '华夏·河西',   majorRegions: ['华夏与东亚', '河西走廊'], note: '以身着玄铁铠甲而闻名的精锐禁军卫队。' },
    { key: 'burenjia',              tier: 'regional', name: '步人甲士',         unitClass: '重步兵',   cost: 100, atk: 44,  def: 68, siege: 0,   counters: ['长矛', '诸骑'],     profile: '攻44/韧68·克长矛/诸骑',       art: 'assets/units/china_jinjun.webp',          modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/burenjia_infantry_lv2.dds' }, region: '华夏·河西',   majorRegions: ['华夏与东亚', '河西走廊'], note: '这支以密集阵型大规模部署的重步兵，构成了帝国军队的中坚力量。他们的重甲由多达千片甲片编成，使其能抵御几乎任何来犯之敌。' },
    { key: 'shenbigong',            tier: 'regional', name: '神臂弓手',         unitClass: '弓手',     cost: 95,  atk: 64,  def: 26, siege: 0,   counters: ['重步', '散兵'],     profile: '攻64/韧26·克重步/散兵',       art: 'assets/units/bowmen.webp',                modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/shenbigong_lv2.dds' }, region: '华夏·河西',   majorRegions: ['华夏与东亚', '河西走廊'], note: '这些精英弩手装备了强大的神臂弓，每一次射击都能以令人畏惧的精度刺穿盔甲和军阵。' },
    { key: 'hm_yabing',             tier: 'regional', name: '有明牙兵',         unitClass: '火器兵',   cost: 110, atk: 74,  def: 34, siege: 0,   counters: ['重步', '长矛'],     profile: '攻74/韧34·克重步/长矛',       art: 'assets/units/hm_inftan.webp',             modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/yabing.dds' }, region: '华夏·东瀛',   majorRegions: ['华夏与东亚', '日本列岛'], note: '牙兵，即亲兵或卫兵。是中唐以后节度使的私兵，有明军镇也称之为马回。有明军镇的牙兵一般由火龙箭手担任，她们会使用特制的早期火药武器对敌人进行进攻，以压制敌人，同时在冲锋上也并不逊色。' },
    { key: 'hm_fire_lance',         tier: 'regional', name: '神火长枪',         unitClass: '长矛',     cost: 105, atk: 54,  def: 38, siege: 0,   counters: ['轻骑', '重骑'],     profile: '攻54/韧38·克轻骑/重骑',       art: 'assets/units/pikemen_unit.webp',          modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_fire_lance.dds' }, region: '华夏·河西',   majorRegions: ['华夏与东亚', '河西走廊'], note: '这些长枪具有喷射火药的能力，加上武器的长度，使得这些长枪兵具有客串弩兵进行齐射的能力。' },
    { key: 'varangian_guards',      tier: 'regional', name: '瓦兰吉卫队',       unitClass: '重步兵',   cost: 115, atk: 68,  def: 56, siege: 0,   counters: ['重步', '长矛'],     profile: '攻68/韧56·克重步/长矛',       art: 'assets/units/armored_footmen.webp',       modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_varangian_veterans.dds' }, region: '东罗马·北欧', majorRegions: ['东罗马与地中海', '北欧与北海'], note: '这些挥舞着斧头的著名日耳曼佣兵是帝国军阵不可动摇的核心。' },
    { key: 'hm_cataphracts',        tier: 'regional', name: '甲胄骑兵',         unitClass: '重骑兵',   cost: 125, atk: 116, def: 48, siege: 0,   counters: ['重步', '弓手'],     profile: '攻116/韧48·克重步/弓手',      art: 'assets/units/hm_tieyaozi.webp',           modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/hm_cataphracts.dds' }, region: '东罗马·地中海', majorRegions: ['东罗马与地中海', '地中海与亚平宁'], note: '希腊的甲胄骑兵身披铁甲，采用新的瓦兰吉卫士协同战法，可以用冲锋摧毁几乎任何防线。' },
    { key: 'motor_knights',         tier: 'regional', name: '重装掷弹骑兵',     unitClass: '重骑兵',   cost: 135, atk: 124, def: 38, siege: 0,   counters: ['重步', '火器'],     profile: '攻124/韧38·克重步/火器',      art: 'assets/units/shatuo_conrois.webp',        modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/motor_knights.dds' }, region: '西欧·伊比利亚', majorRegions: ['西欧与不列颠', '伊比利亚', '地中海与亚平宁'], note: '重装掷弹骑兵是使用火药武器的强力重型骑兵，除了普通重骑兵擅长的冲击战术外，她们还会投掷简易的爆炸物和使用火药武器进行射击，这些掷弹骑兵往往由宪兵部队担任。' },
    { key: 'suomen_knights',        tier: 'regional', name: '索米突击骑兵',     unitClass: '重骑兵',   cost: 125, atk: 108, def: 44, siege: 0.1, counters: ['散兵', '重步'],     profile: '攻108/韧44·克散兵/重步',      art: 'assets/units/light_horsemen.webp',        modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/suomen_knights.dds' }, region: '北欧·北海',   majorRegions: ['北欧与北海'], note: '来自极北之地的索米武士所组成的重装骑兵部队，是北欧索米尼亚军队的王牌，擅长在雪天环境里作战，在山区作战受到的减益较少，同时装备有一种从卑尔根进口的特殊投掷武器，可以先发制人对敌方进行希腊火攻击。' },
    { key: 'mongolian_turk',        tier: 'regional', name: '蒙古突骑',         unitClass: '骑射手',   cost: 110, atk: 96,  def: 38, siege: 0,   counters: ['散兵', '轻步'],     profile: '攻96/韧38·克散兵/轻步',       art: 'assets/units/hm_kheshig.webp',            modArt: { mod: '2973143830', path: 'gfx/interface/illustrations/men_at_arms_big/mongolian_turk.dds' }, region: '草原·西域',   majorRegions: ['草原与西域', '河西走廊', '波斯与河中'], note: '蒙古弓骑兵是草原上最强大的武装，并且尤其擅长对抗轻装部队。' }
  ];

  var MERCENARY_BOUNTIES = [
    {
      id: 'merc_escort',
      name: '商道护商契约',
      patron: '当地行商联会',
      reward: 65,
      difficulty: '低',
      terrain: '平原',
      enemyName: '劫道游匪',
      enemyTier: 'low',
      terms: '随驼队押运盐帛穿越官道，驱离沿途剪径劫匪并取得商栈回执。',
      canBattle: true
    },
    {
      id: 'merc_bandit',
      name: '边鄙清剿赏金',
      patron: '地方军府',
      reward: 95,
      difficulty: '中',
      terrain: '戈壁',
      enemyName: '流寇马贼',
      enemyTier: 'mid',
      terms: '带队清剿盘踞驿道外围的马贼营垒，缴旗交验即领赏金。',
      canBattle: true
    },
    {
      id: 'merc_garrison',
      name: '城防雇佣助战',
      patron: '镇守府幕僚',
      reward: 120,
      difficulty: '高',
      terrain: '城关',
      enemyName: '突袭精骑先锋',
      enemyTier: 'high',
      terms: '以雇佣兵身份协防关隘并迎击敌军前锋，战后按军功折算金币。',
      canBattle: true
    },
    {
      id: 'merc_scout',
      name: '驿路勘察急信',
      patron: '馆驿令',
      reward: 45,
      difficulty: '低',
      terrain: '官道',
      enemyName: '',
      enemyTier: 'low',
      terms: '轻装探查邻近驿站通行状况并递送密函，不需大队随行。',
      canBattle: false
    }
  ];

  var HOLY_BUILD_COST = 100;


  var REGIMENT_STATUS_ORDER = ['驻守', '在途', '参战', '整备'];
  var SIX_STATS = ['外交', '军事', '管理', '谋略', '学识', '勇武'];
  var SIX_STAT_BASE = 10;
  var SIX_STAT_MAX = 30;

  var ESC_MAP = {
    '&': String.fromCharCode(38, 97, 109, 112, 59),
    '<': String.fromCharCode(38, 108, 116, 59),
    '>': String.fromCharCode(38, 103, 116, 59),
    '"': String.fromCharCode(38, 113, 117, 111, 116, 59),
    "'": String.fromCharCode(38, 35, 51, 57, 59)
  };
  function esc(v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/[&<>"']/g, function (c) { return ESC_MAP[c]; });
  }
  function cleanStr(v) {
    if (v === null || v === undefined) return '';
    return String(v).trim();
  }
  function toInt(v, fallback) {
    var n = parseInt(String(v === null || v === undefined ? '' : v).replace(/[^\d-]/g, ''), 10);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function findFacilityDef(idOrName) {
    var k = cleanStr(idOrName);
    const name=({'行军补给帐篷':'补给帐篷','打捞反潜用自走战车':'反潜自走战车','港区武装力量大同人馆':'武装力量大同人馆'})[k]||k;
    return FACILITY_CATALOG.find(d=>d.name===name || d.id===name) || LEGACY_FACILITIES.find(d=>d.name===name) || null;
  }

  function getFacilityDesc(def, level) {
    if (!def) return '';
    if (Array.isArray(def.levelDescs) && def.levelDescs.length) {
      var lv = clamp(toInt(level, 1), 1, def.levelDescs.length - 1);
      return cleanStr(def.levelDescs[lv] || def.desc || '');
    }
    return cleanStr(def.desc || '');
  }

  function findRegimentDef(keyOrName) {
    var k = cleanStr(keyOrName);
    for (var i = 0; i < REGIMENT_CATALOG.length; i += 1) {
      if (REGIMENT_CATALOG[i].key === k || REGIMENT_CATALOG[i].name === k) return REGIMENT_CATALOG[i];
    }
    return null;
  }

  function getHeroSixStats(snapshot) {
    var out = { '外交': SIX_STAT_BASE, '军事': SIX_STAT_BASE, '管理': SIX_STAT_BASE, '谋略': SIX_STAT_BASE, '学识': SIX_STAT_BASE, '勇武': SIX_STAT_BASE };
    var base = { '外交': SIX_STAT_BASE, '军事': SIX_STAT_BASE, '管理': SIX_STAT_BASE, '谋略': SIX_STAT_BASE, '学识': SIX_STAT_BASE, '勇武': SIX_STAT_BASE };
    var bonus = { '外交': 0, '军事': 0, '管理': 0, '谋略': 0, '学识': 0, '勇武': 0 };
    var hero = snapshot && snapshot.byKey && snapshot.byKey.protagonist && snapshot.byKey.protagonist[0];
    var heroName = hero ? cleanStr(hero['姓名']) : '';
    var skills = (snapshot && snapshot.byKey && snapshot.byKey.skills) || [];
    const seen=new Set();
    let invalid=false;
    for (var i = 0; i < skills.length; i += 1) {
      var row = skills[i];
      var owner = cleanStr(row['角色姓名']);
      if (!heroName || owner !== heroName) continue;
      var sn = cleanStr(row['技能']);
      if (SIX_STATS.indexOf(sn) !== -1) {
        if(seen.has(sn)||!/^(?:[0-9]|[12][0-9]|30)$/.test(row.数值)){ invalid=true; continue; }
        seen.add(sn);
        base[sn]=Number(row.数值);
        out[sn]=base[sn];
      }
    }
    var eqBonus = snapshot && snapshot.equipmentBonus;
    if (eqBonus && typeof eqBonus === 'object') {
      for (var j = 0; j < SIX_STATS.length; j += 1) {
        var sk = SIX_STATS[j];
        var delta = toInt(eqBonus[sk], 0);
        if (delta > 0) {
          bonus[sk] = delta;
          out[sk] = clamp(base[sk] + delta, 0, SIX_STAT_MAX);
        }
      }
    }
    out._heroName = heroName || '主角';
    out._matched = seen.size;
    out._invalid = invalid;
    out._base = base;
    out._bonus = bonus;
    return out;
  }

  function computeSixStatEffects(sixStats) {
    var st = sixStats || {};
    var diplomacy = clamp(toInt(st['外交'], SIX_STAT_BASE), 0, SIX_STAT_MAX);
    var martial = clamp(toInt(st['军事'], SIX_STAT_BASE), 0, SIX_STAT_MAX);
    var stewardship = clamp(toInt(st['管理'], SIX_STAT_BASE), 0, SIX_STAT_MAX);
    var intrigue = clamp(toInt(st['谋略'], SIX_STAT_BASE), 0, SIX_STAT_MAX);
    var learning = clamp(toInt(st['学识'], SIX_STAT_BASE), 0, SIX_STAT_MAX);
    var prowess = clamp(toInt(st['勇武'], SIX_STAT_BASE), 0, SIX_STAT_MAX);

    var taxModPct = clamp((stewardship - SIX_STAT_BASE) * 2, -10, 30);
    var domainDiscountPct = clamp(Math.max(0, stewardship - SIX_STAT_BASE) * 2, 0, 20);
    var armyModPct = clamp((martial - SIX_STAT_BASE) * 2, -10, 30);
    var facilityDiscountPct = clamp(Math.max(0, learning - SIX_STAT_BASE) * 2, 0, 20);
    var holyBuildCost = Math.max(85, HOLY_BUILD_COST - Math.max(0, learning - SIX_STAT_BASE) * 2);
    var holyBuildBondBonus = clamp(Math.max(0, diplomacy - SIX_STAT_BASE) * 2, 0, 20);
    var prowessBonusAtk = clamp(Math.max(0, prowess - SIX_STAT_BASE) * 4, 0, 80);
    var intrigueTier = intrigue >= 24 ? '执棋无声' : (intrigue >= 18 ? '深算' : (intrigue >= 14 ? '洞微' : (intrigue >= 10 ? '警觉' : '寻常')));

    return {
      stats: {
        '外交': diplomacy,
        '军事': martial,
        '管理': stewardship,
        '谋略': intrigue,
        '学识': learning,
        '勇武': prowess
      },
      taxModPct: taxModPct,
      taxMult: Number((1 + taxModPct / 100).toFixed(2)),
      domainDiscountPct: domainDiscountPct,
      armyModPct: armyModPct,
      armyMult: Number((1 + armyModPct / 100).toFixed(2)),
      facilityDiscountPct: facilityDiscountPct,
      holyBuildCost: holyBuildCost,
      holyBuildSave: HOLY_BUILD_COST - holyBuildCost,
      holyBuildBondBonus: holyBuildBondBonus,
      holyBuildInitFavor: 20 + holyBuildBondBonus,
      holyBuildInitTrust: 25 + holyBuildBondBonus,
      prowessBonusAtk: prowessBonusAtk,
      intrigueTier: intrigueTier
    };
  }

  function formatSixStatEffect(statName, val) {
    var v = clamp(toInt(val, SIX_STAT_BASE), 0, SIX_STAT_MAX);
    var sample = { '外交': 10, '军事': 10, '管理': 10, '谋略': 10, '学识': 10, '勇武': 10 };
    sample[statName] = v;
    var fx = computeSixStatEffects(sample);
    if (statName === '外交') return fx.holyBuildBondBonus > 0 ? ('初见好感/信任 +' + fx.holyBuildBondBonus) : '交涉基准';
    if (statName === '军事') return fx.armyModPct !== 0 ? ('战力 ' + (fx.armyModPct > 0 ? '+' : '') + fx.armyModPct + '%') : '战力基准';
    if (statName === '管理') {
      var parts = [];
      if (fx.taxModPct !== 0) parts.push('月税 ' + (fx.taxModPct > 0 ? '+' : '') + fx.taxModPct + '%');
      if (fx.domainDiscountPct > 0) parts.push('扩建 -' + fx.domainDiscountPct + '%');
      return parts.length ? parts.join(' · ') : '税账基准';
    }
    if (statName === '谋略') return '情报 · ' + fx.intrigueTier;
    if (statName === '学识') {
      var lParts = [];
      if (fx.facilityDiscountPct > 0) lParts.push('营造 -' + fx.facilityDiscountPct + '%');
      if (fx.holyBuildSave > 0) lParts.push('抽卡 -' + fx.holyBuildSave + '金');
      return lParts.length ? lParts.join(' · ') : '营造基准';
    }
    if (statName === '勇武') return fx.prowessBonusAtk > 0 ? ('陷阵 +' + fx.prowessBonusAtk) : '陷阵基准';
    return '';
  }

  function renderStatChip(statName, val, deltaText, tooltip) {
    var ico = SIX_STAT_ICONS[statName] || '';
    var tip = tooltip || (statName + ' ' + val + (deltaText ? (' · ' + deltaText) : ''));
    return '<span class="stat-chip" data-stat="' + esc(statName) + '" title="' + esc(tip) + '">' +
      ico +
      '<span class="stat-chip-name">' + esc(statName) + '</span>' +
      '<b class="stat-chip-val">' + esc(val) + '</b>' +
      (deltaText ? ('<em class="stat-chip-delta">' + esc(deltaText) + '</em>') : '') +
      '</span>';
  }

  function renderPriceCapsule(rawCost, finalCost, suffix) {
    var suf = suffix || ' 金';
    if (rawCost > finalCost) {
      return '<span class="price-cap"><s class="price-old">' + rawCost + '</s><b class="price-new">' + finalCost + suf + '</b></span>';
    }
    return '<span class="price-cap"><b class="price-new">' + finalCost + suf + '</b></span>';
  }

  function parseUnitProfile(defOrStr) {
    if (defOrStr && typeof defOrStr === 'object') {
      return {
        atk: Number(defOrStr.atk) || 0,
        def: Number(defOrStr.def) || 0,
        siege: Number(defOrStr.siege) || 0,
        counters: Array.isArray(defOrStr.counters) ? defOrStr.counters : []
      };
    }
    var s = cleanStr(defOrStr);
    var atkM = s.match(/攻(\d+)/);
    var defM = s.match(/韧(\d+)/);
    var siegeM = s.match(/攻城([\d.]+)/);
    var ctrM = s.match(/克([^\s·]+)/);
    return {
      atk: atkM ? parseInt(atkM[1], 10) : 0,
      def: defM ? parseInt(defM[1], 10) : 0,
      siege: siegeM ? parseFloat(siegeM[1]) : 0,
      counters: ctrM ? ctrM[1].split(/[/、,]/).map(cleanStr).filter(Boolean) : []
    };
  }

  function renderUnitProfileBadges(defOrStr) {
    var p = parseUnitProfile(defOrStr);
    var out = '<div class="unit-stat-bar">';
    if (p.atk > 0) {
      out += '<span class="u-stat is-atk" title="攻击力 ' + p.atk + '">' + SWORD_ICON_SVG + '<b>' + p.atk + '</b></span>';
    }
    if (p.def > 0) {
      out += '<span class="u-stat is-def" title="韧性 ' + p.def + '">' + SHIELD_ICON_SVG + '<b>' + p.def + '</b></span>';
    }
    if (p.siege > 0) {
      out += '<span class="u-stat is-siege" title="攻城效率 ' + p.siege + '">' + SIEGE_ICON_SVG + '<b>' + p.siege + '</b></span>';
    }
    if (p.counters.length) {
      out += '<span class="u-stat is-ctr" title="克制：' + esc(p.counters.join('、')) + '">' + COUNTER_ICON_SVG +
        p.counters.map(function (c) { return '<span class="u-ctr-tag">' + esc(c) + '</span>'; }).join('') +
        '</span>';
    }
    out += '</div>';
    return out;
  }

  function domainUpgradeCost(nextScale, stewardship) {
    var tier = SCALE_TIERS[nextScale];
    var raw = (tier && tier.upgradeCost) || (nextScale * 180);
    if (stewardship === undefined) return raw;
    var fx = computeSixStatEffects({ '管理': stewardship });
    if (!fx.domainDiscountPct) return raw;
    return Math.max(5, Math.round((raw * (1 - fx.domainDiscountPct / 100)) / 5) * 5);
  }

  function facilityCost(defOrName, targetLevel, learning) {
    var def = typeof defOrName === 'string' ? findFacilityDef(defOrName) : defOrName;
    var base = def ? def.baseCost : 80;
    var lv = clamp(toInt(targetLevel, 1), 1, 6);
    var raw = lv <= 1 ? base : Math.round((base * (0.65 + 0.45 * lv)) / 5) * 5;
    if (learning === undefined) return raw;
    var fx = computeSixStatEffects({ '学识': learning });
    if (!fx.facilityDiscountPct) return raw;
    return Math.max(5, Math.round((raw * (1 - fx.facilityDiscountPct / 100)) / 5) * 5);
  }

  function outerSlotCapacity(mainType, mainLevel) {
    var lv = toInt(mainLevel, 1);
    if (cleanStr(mainType).indexOf('汉尼拔') !== -1) return lv >= 2 ? 10 : 8;
    if (lv <= 1) return 4;
    if (lv === 2) return 5;
    return 6;
  }

  function padNum(n, width) {
    var str = String(n);
    while (str.length < width) str = '0' + str;
    return str;
  }

  function parseGameDateStrict(timeStr) {
    var raw = cleanStr(timeStr);
    if (!raw) return '';
    const m=/^(\d{3,4})-(\d{1,2})-(\d{1,2})(?=$|\s|T)/.exec(raw)||/^(\d{3,4})年(\d{1,2})月(\d{1,2})日/.exec(raw);
    if(!m) return '';
    const iso=m[1].padStart(4,'0')+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
    const date=new Date(iso+'T00:00:00Z');
    return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10)===iso ? iso : '';
  }
  function extractGameDate(timeStr) { return parseGameDateStrict(timeStr); }

  function parseGameMonthStrict(timeStr) {
    var raw = cleanStr(timeStr);
    if (!raw) return '';
    var iso = raw.match(/(\d{3,4})-(\d{1,2})/);
    if (iso) return padNum(parseInt(iso[1], 10), 4) + '-' + padNum(parseInt(iso[2], 10), 2);
    var zh = raw.match(/(\d{3,4})年(\d{1,2})月/);
    if (zh) return padNum(parseInt(zh[1], 10), 4) + '-' + padNum(parseInt(zh[2], 10), 2);
    return '';
  }

  function extractGameMonth(timeStr) {
    return parseGameMonthStrict(timeStr);
  }

  function formatGameMonth(ym) {
    var parsed = parseGameMonthStrict(ym);
    if (!parsed) return cleanStr(ym);
    var parts = parsed.split('-');
    return parseInt(parts[0], 10) + '年' + parseInt(parts[1], 10) + '月';
  }

  function formatGameDate(raw) {
    var str = cleanStr(raw);
    if (!str) return '';
    var out = str.replace(/\b(\d{3,4})-(\d{1,2})-(\d{1,2})\b/g, function (_, y, m, d) {
      return parseInt(y, 10) + '年' + parseInt(m, 10) + '月' + parseInt(d, 10) + '日';
    });
    out = out.replace(/\b(\d{3,4})-(\d{1,2})\b(?!-\d)/g, function (_, y, m) {
      return parseInt(y, 10) + '年' + parseInt(m, 10) + '月';
    });
    out = out.replace(/(年\d{1,2}月)\s+(上旬|中旬|下旬|初|末)/g, '$1$2');
    return out;
  }

  function getProsperityLabel(prosperity) {
    var p = Math.max(0, toInt(prosperity, 0));
    if (p >= 12) return '鼎盛';
    if (p >= 9) return '繁华';
    if (p >= 6) return '富庶';
    if (p >= 3) return '寻常';
    return '贫瘠';
  }

  /* 骑砍风格城市风评：0–15 繁荣标尺；直辖领地结合民众好感(-100..100)与控制力(0..100)，非直辖不编造民心/控制 */
  function describeCitySentiment(prosperity, opinion, control, cityName) {
    var name = cleanStr(cityName) || '这座城池';
    var p = Math.max(0, toInt(prosperity, 0));
    var prosperityLabel = getProsperityLabel(p);

    var wealthPhrase;
    if (p >= 12) wealthPhrase = '鼎盛繁华';
    else if (p >= 9) wealthPhrase = '繁华富足';
    else if (p >= 6) wealthPhrase = '富庶兴旺';
    else if (p >= 3) wealthPhrase = '生计尚稳';
    else if (p >= 1) wealthPhrase = '颇显拮据';
    else wealthPhrase = '清寒而坚韧';

    var hasDirect = opinion !== null && opinion !== undefined && cleanStr(opinion) !== '' &&
      control !== null && control !== undefined && cleanStr(control) !== '';

    if (!hasDirect) {
      var travelTail;
      var travelTone = 'norm';
      if (p >= 12) {
        travelTail = '，坊市喧阗，车马与百工云集';
        travelTone = 'good';
      } else if (p >= 9) {
        travelTail = '，商旅往来不绝，易于寻得车马与工匠';
        travelTone = 'good';
      } else if (p >= 6) {
        travelTail = '，市面充裕，往来商旅络绎';
        travelTone = 'norm';
      } else if (p >= 3) {
        travelTail = '，市井如常';
        travelTone = 'norm';
      } else if (p >= 1) {
        travelTail = '，远行宜先问补给';
        travelTone = 'warn';
      } else {
        travelTail = '，人烟虽稀仍自有生计';
        travelTone = 'warn';
      }
      return {
        text: name + '看起来' + wealthPhrase + travelTail + '。',
        tone: travelTone,
        isDirect: false,
        prosperity: p,
        prosperityLabel: prosperityLabel,
        opinion: null,
        control: null,
        opinionLabel: '',
        controlLabel: ''
      };
    }

    var op = clamp(toInt(opinion, 20), -100, 100);
    var ctrl = clamp(toInt(control, 80), 0, 100);

    var moodPhrase;
    var tone = 'norm';
    if (ctrl < 40) {
      moodPhrase = op < 0 ? '，街巷间流言四起，且对领主心怀怨怼' : '，但秩序松弛，百姓对领主难言信心';
      tone = 'dang';
    } else if (op <= -25) {
      moodPhrase = '，但对其领主毫无信心，市井怨声暗涌';
      tone = 'dang';
    } else if (op < 0) {
      moodPhrase = '，但对其领主没有信心';
      tone = 'warn';
    } else if (op < 20) {
      moodPhrase = ctrl >= 75 ? '，市井秩序井然，对领主仍持观望' : '，百姓对领主态度审慎';
      tone = 'norm';
    } else if (op < 55) {
      moodPhrase = '，且拥护他们的领主';
      tone = 'good';
    } else {
      moodPhrase = ctrl >= 75 ? '，政通人和，百姓由衷拥戴他们的领主' : '，且深深拥护他们的领主';
      tone = 'good';
    }

    if (p <= 2 && op >= 20 && ctrl >= 55) {
      wealthPhrase = '贫穷而坚强';
      moodPhrase = '，且拥护他们的领主';
      tone = 'good';
    }

    return {
      text: name + '看起来' + wealthPhrase + moodPhrase + '。',
      tone: tone,
      isDirect: true,
      prosperity: p,
      prosperityLabel: prosperityLabel,
      opinion: op,
      control: ctrl,
      opinionLabel: op >= 50 ? '拥戴' : (op >= 20 ? '拥护' : (op >= 0 ? '观望' : (op >= -25 ? '疑虑' : '怨怼'))),
      controlLabel: ctrl >= 80 ? '严明' : (ctrl >= 55 ? '稳固' : (ctrl >= 35 ? '松弛' : '失控'))
    };
  }

  // 住所用驻地和直辖编号判断；视角、营地名、当前拜访地点均不提供权限。
  function residence(snapshot) {
    const b=snapshot.byKey, camp=b.camp[0];
    const place=cleanStr(camp?.营地位置), settled=camp?.行程状态==='驻营' && !!place && place!=='待定';
    const ship=camp?.主建筑==='汉尼拔级陆地战舰';
    const sites=b.strongholds.filter(s=>s.据点名称===place || s.据点编号===place || s.据点名称+'城西'===place || place.startsWith(s.据点名称+'·'));
    const site=sites.length===1?sites[0]:null;
    const home=settled && !ship && site && b.domains.find(d=>d.据点编号===site.据点编号);
    const id=home?.据点编号;
    const heroIdentity=cleanStr(b.protagonist?.[0]?.身份);
    const isNobleRole=snapshot.role ? (snapshot.role==='lord' || snapshot.role==='admiral') : /^舰娘\s*·|召唤的.*提督|领主\s*·\s*自立|天皇/.test(heroIdentity);
    const landlessManor=settled && !ship && !home && !b.domains.length && isNobleRole;
    const manor=!!home || landlessManor || (settled && !ship && b.domains.some(d=>d.领地名===place || d.领地名+'城西'===place));
    const own=!!home && !/委托提督协理/.test(home.收支凭据) && !/召唤的.*提督/.test(b.protagonist[0]?.身份);
    const isPortSettlement=!!home && (site.地产改建==='港区' || ['港区制','港区共和制','港区勤务制'].includes(site.实行政体));
    const port=own && isPortSettlement;
    const court=port;
    const stageRE=/【宫廷改造·([^·】]+)·([1-4])·([^】]+)】/;
    const mark=stageRE.exec(camp?.主位内装);
    const stage=mark && mark[1]===id && COURT[+mark[2]-1].name===mark[3]?+mark[2]:0;
    const job=/^宫廷改造·([^｜]+)｜阶段([1-4])｜验收日(\d{4}-\d{2}-\d{2})｜/.exec(camp?.主工程);
    const courtIssue=!court?'须先拥有自有港区。':
      (mark && !stage)?'主位已有异地或不符的宫廷记录，请先核对。':
      (job && (job[1]!==id || +job[2]!==stage+1))?'该工程与驻地或现阶段不符。':
      (!job && cleanStr(camp.主工程) && camp.主工程!=='无')?'主工程已占用：'+camp.主工程:'';
    const label=ship?camp.主建筑:port?'提督府':manor?'庄园主楼':camp?.行程状态==='在途'?'行营·大帐':'大帐';
    const title=manor && camp.营地名==='冒险者营地' ? place+'庄园' : camp?.营地名 || label;
    const cap=camp?outerSlotCapacity(camp.主建筑,camp.主建筑等级):0;
    const region=currentRegion(snapshot);
    const present=settled && !!region && (region===place || region===site?.据点名称 || b.global[0].当前位置===place);
    const inCourt=court && present && /(?:^|[·・/])(?:提督府|镇守府|王室宫廷|港区宫廷|港区庄园|宫殿)(?:$|[·・/])/.test(b.global[0].当前位置);
    function reason(def,row) {
      if(!settled) return '须先定址驻营。';
      if(row && (row.设施位置!=='随营'||Number(row.外位)>cap)) return '设施未随营或外位尚未开放。';
      if(def.legacy) return '旧档保留原位和税率，不再新建或升级。';
      if(def.camp===manor) return def.camp?'仅限行营。':'仅限庄园使用。';
      return '';
    }
    const power=Object.create(null), active=new Map();
    for(const f of b.facilities){
      const def=findFacilityDef(f.设施名);
      if(!def || f.设施状态!=='可用' || reason(def,f)) continue;
      if(/^目标Lv\./.test(f.工程记录) && !f.工程记录.endsWith('验收通过')) continue;
      const rank=Math.ceil(Number(f.等级)/2);
      power[def.id]=Math.max(power[def.id]||0,rank);
      active.set(def.id,f);
    }
    function fitted(id,part){return cleanStr(active.get(id)?.内装).split(/[；;、，,\n]/).some(s=>s.trim()===part);}
    return {label,title,manor,landlessManor,isPortSettlement,port,court,stage,stageRE,job,courtIssue,ship,home,cap,settled,reason,present,inCourt,power,fitted,active,
      catalog:FACILITY_CATALOG.filter(d=>d.camp!==manor)};
  }
  function orderQuote(snapshot,def,level,days) {
    const power=residence(snapshot).power;
    const discount=def.camp?(level===1?power.supply:power.hm_tank):def.id!=='trade_exchange' && power.trade_exchange;
    const speed=def.camp?(level>1 && def.id!=='baggage' && power.baggage):def.id!=='hm_workshop' && power.hm_workshop;
    const pct=[0,10,15,20][speed||0];
    const cost=Math.max(5,facilityCost(def,level,getHeroSixStats(snapshot).学识)-5*(discount||0));
    return {cost,pct,days:Math.max(1,Math.ceil(days*(100-pct)/100))};
  }
  function domainBenefits(snapshot,d){
    const h=residence(snapshot), local=h.home===d;
    const f=local?h.power:{}, court=local && h.court?h.stage:0;
    const winter=['12','01','02'].includes(extractGameDate(snapshot.byKey.global[0]?.当前时间).slice(5,7));
    const low=Number(d.民众好感)<0;
    const market=Number(d.控制力)>=80?f.hm_market:0;
    const grain=low && h.fitted('hm_storage','谷仓')?f.hm_storage:0;
    return {appease:25-[0,3,5,7][Math.max(market||0,grain||0)],
      favor:10+(winter && court>=3?3:0)+(low?[0,3,5,7][f.hm_cinema||0]:0),
      hygiene:court>=1?1:0,control:12+(f.hm_dormitory||0)+(Number(d.控制力)<50?[0,3,5,7][f.hm_fortress_artillery||0]:0),
      expansion:h.fitted('hm_storage','大仓库')?5*(f.hm_storage||0):0};
  }
  function expansionCost(snapshot,d,next){
    return Math.max(5,Math.round(domainUpgradeCost(next,getHeroSixStats(snapshot).管理)*(100-domainBenefits(snapshot,d).expansion)/100));
  }
  function regimentCost(snapshot,def){
    const h=residence(snapshot),f=h.power;
    const reg=snapshot.byKey.regiments.find(r=>r.兵团名===def.name);
    if(!h.present || (reg && !['随营',currentRegion(snapshot),snapshot.byKey.camp[0].营地位置].includes(reg.驻防位置))) return def.cost;
    const pct=reg?Math.max(5*(f.navy_canteen||f.mess||0),def.unitClass==='攻城器械'?[0,8,12,16][f.hm_train_gun||0]:0):
      Math.max(h.fitted('hm_dormitory','武装力量大同人馆')?5*f.hm_dormitory:0,
        /骑/.test(def.unitClass)?5*(f.hm_stable||0):/散兵|步兵|长矛|火器兵/.test(def.unitClass)?5*(f.navy_club_maa_manor||0):0);
    return Math.round(def.cost*(100-pct)/100);
  }
  function checkBonus(snapshot,skill,opposed,defending,penalty){
    const eq=toInt(snapshot?.equipmentBonus?.[skill],0);
    const h=residence(snapshot);if(!h.present) return eq;
    const f=h.power;
    if(defending) return eq+(skill==='谋略'?f.perimeter||0:0);
    const stage=h.inCourt?h.stage:0;
    if(opposed) return eq+(({勇武:f.training,军事:f.hm_military_staff,谋略:f.hm_airship||f.hm_helicopte,外交:stage>=4?2:0})[skill]||0);
    const bonus=({学识:f.hm_school,外交:f.fire,管理:stage>=2?1:0})[skill]||0;
    return eq+bonus+(penalty?f.port_bathhouse||(skill==='勇武' && f.barber)||0:0);
  }
  function courtOrder(api,snapshot,host,opts){
    const bad=writeIssue(snapshot)||ledgerIssue(snapshot);if(bad)return deny(bad);
    const h=residence(snapshot), b=snapshot.byKey, camp=b.camp[0];
    if(h.courtIssue)return deny(h.courtIssue);
    const stage=h.stage+1, def=COURT[h.stage];
    if(!def || !opts.confirmed || !!h.job!==!!opts.accept)return deny('请核对改造阶段及工单。');
    const date=extractGameDate(b.global[0].当前时间), id=h.home.据点编号;
    if(h.job){
      if(!parseGameDateStrict(h.job[3]) || date<h.job[3])return deny('尚未到约定的验收日。');
      const mark='【宫廷改造·'+id+'·'+stage+'·'+def.name+'】';
      const prev=cleanStr(camp.主位内装);
      const interior=h.stage?prev.replace(h.stageRE,mark):((prev && prev!=='无'?prev+'；':'')+mark);
      return commit(api,snapshot,host,[['营地表',1,{主工程:'无',主位内装:interior,收支凭据:camp.主工程+'｜'+date+' 验收通过'}]])
        .then(()=>({ok:true,cost:0,message:def.name+' 验收通过，未再扣费。'}));
    }
    const finance=getHeroFinance(snapshot),foreman=cleanStr(opts.foreman),materials=cleanStr(opts.materials);
    if(!foreman||!materials||!Number.isInteger(+opts.days)||+opts.days<1||+opts.days>3650)return deny('请填写领工、材料和 1–3650 日工期。');
    const {cost,days}=orderQuote(snapshot,def,1,+opts.days);
    if(finance.money<cost)return deny('金币不足，开工需 '+cost+' 金。');
    const due=new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);
    const receipt=date+' '+camp.营地位置+' '+def.name+' 开工 -'+cost+' 金';
    const job='宫廷改造·'+id+'｜阶段'+stage+'｜验收日'+due+'｜'+receipt+'；领工：'+foreman+'；材料：'+materials;
    return commit(api,snapshot,host,[moneyChange(finance,finance.money-cost),['营地表',1,{主工程:job,收支凭据:receipt}]])
      .then(()=>({ok:true,cost,message:receipt+'，预计 '+formatGameDate(due)+' 到期自动验收。'}));
  }
  function autoAcceptDueProjects(tables, dateOrTime, meta) {
    const b = tables;
    if (!b || !Array.isArray(b.camp) || !b.camp[0]) return [];
    const date = extractGameDate(dateOrTime || (b.global && b.global[0] && b.global[0].当前时间));
    if (!date) return [];
    const camp = b.camp[0];
    const snapshot = { byKey: b, ...(meta && meta.role ? { role: meta.role } : {}) };
    const h = residence(snapshot);
    const completed = [];
    if (camp.行程状态 === '驻营' && Array.isArray(b.facilities)) {
      const cap = outerSlotCapacity(camp.主建筑, camp.主建筑等级);
      for (const f of b.facilities) {
        if (!f || f.设施状态 !== '在建') continue;
        const def = findFacilityDef(f.设施名);
        if (!def) continue;
        if (f.设施位置 !== '随营' || Number(f.外位) < 1 || Number(f.外位) > cap || h.reason(def, f)) continue;
        const ticket = /^目标Lv\.(\d)｜验收日(\d{4}-\d{2}-\d{2})｜(新建|升级)｜/.exec(f.工程记录);
        if (!ticket) continue;
        const level = Number(ticket[1]);
        const due = parseGameDateStrict(ticket[2]);
        if (!due || date < due) continue;
        if (level > def.maxLevel || level !== (ticket[3] === '新建' ? 1 : Number(f.等级) + 1)) continue;
        let nextInterior = f.内装;
        if (def.branches && level === def.levels.length + 1) {
          const part = /^目标Lv\.\d｜验收日[\d-]+｜升级｜分支：([^｜]+)｜/.exec(f.工程记录)?.[1];
          if (!def.branches.includes(part)) continue;
          nextInterior = (f.内装 && f.内装 !== '无' ? f.内装 + '；' : '') + part;
        }
        f.等级 = level;
        f.设施状态 = '可用';
        f.工程记录 = f.工程记录 + '｜' + date + ' 验收通过';
        if (nextInterior !== f.内装) f.内装 = nextInterior;
        completed.push({
          kind: 'facility',
          slotNo: Number(f.外位),
          id: def.id,
          name: def.name,
          level: level,
          due: due,
          date: date,
          label: def.name + '（Lv.' + level + '）'
        });
      }
    }
    if (!h.courtIssue && h.job) {
      const stage = h.stage + 1;
      const def = COURT[h.stage];
      const due = parseGameDateStrict(h.job[3]);
      if (def && due && date >= due && h.home) {
        const id = h.home.据点编号;
        const mark = '【宫廷改造·' + id + '·' + stage + '·' + def.name + '】';
        const prev = cleanStr(camp.主位内装);
        const interior = h.stage ? prev.replace(h.stageRE, mark) : ((prev && prev !== '无' ? prev + '；' : '') + mark);
        const oldJob = camp.主工程;
        camp.主工程 = '无';
        camp.主位内装 = interior;
        camp.收支凭据 = oldJob + '｜' + date + ' 验收通过';
        completed.push({
          kind: 'court',
          stage: stage,
          id: def.id,
          name: def.name,
          due: due,
          date: date,
          label: '宫廷改造·' + def.name
        });
      }
    }
    return completed;
  }
  function autoSettleContractRow(tables, contractRow, dateOrTime) {
    if (!tables || !contractRow) return { settled: false, reason: '未找到目标委托' };
    const phase = cleanStr(contractRow['进度']);
    if (phase === '已结清' || phase === '已取消' || phase === '已失败') {
      return { settled: false, reason: '委托已为终态' };
    }
    if (!['未收款', '未收讫', '未收', '无'].includes(cleanStr(contractRow['收讫记录']))) {
      return { settled: false, reason: '委托已有收款记录' };
    }
    const gold = parseGoldFromText(contractRow['报酬']);
    if (!gold) return { settled: false, reason: '非纯金币报酬' };
    const heroName = cleanStr(tables.protagonist && tables.protagonist[0] && tables.protagonist[0]['姓名']);
    const stats = Array.isArray(tables.stats) ? tables.stats : [];
    const statRow = stats.find((r) => cleanStr(r['角色姓名']) === heroName) || stats[0];
    if (!statRow) return { settled: false, reason: '缺少主角资金记录' };
    const money = Number(statRow['金钱']) || 0;
    const nextMoney = money + gold;
    if (!Number.isSafeInteger(nextMoney)) return { settled: false, reason: '收款后余额超出可核算范围' };
    const curDateLabel = formatGameDate(extractGameDate(dateOrTime || (tables.global && tables.global[0] && tables.global[0]['当前时间'])));
    statRow['金钱'] = nextMoney;
    contractRow['进度'] = '已结清';
    contractRow['收讫记录'] = curDateLabel + ' 已验讫入账 +' + gold + ' 金（金币余额 ' + nextMoney + '）';
    return {
      settled: true,
      dealCode: cleanStr(contractRow['委托号']),
      dealName: cleanStr(contractRow['委托名']),
      gold: gold,
      nextMoney: nextMoney,
      message: '委托 ' + cleanStr(contractRow['委托号']) + '【' + cleanStr(contractRow['委托名']) + '】已自动结清（+' + gold + ' 金，余额 ' + nextMoney + ' 金）。'
    };
  }
  function computeFacilityTaxBonus(facilitiesRows, snapshot) {
    const h=snapshot && residence(snapshot);
    var total = 0;
    var list = Array.isArray(facilitiesRows) ? facilitiesRows : [];
    for (var i = 0; i < list.length; i += 1) {
      var f = list[i];
      if (!f) continue;
      var name = cleanStr(f['设施名']);
      if (!name) continue;
      var st = cleanStr(f['设施状态']);
      if (st !== '可用' || f.设施位置!=='随营') continue;
      var lv = clamp(toInt(f['等级'], 1), 1, 6);
      var def = findFacilityDef(name);
      if(!def) continue;
      if(h && (Number(f.外位)>h.cap || !h.manor || (!def.legacy && h.reason(def,f)))) continue;
      if(/^目标Lv\./.test(f.工程记录) && !f.工程记录.endsWith('验收通过')) continue;
      total += def.taxPerLevel * lv;
    }
    if(h && h.home && Number(h.home.繁荣度)>=3) total+=h.power.hm_spandex_plantation||0;
    return total;
  }

  function computeMonthlyTax(domainRow, overrideBonus, stewardship, trade) {
    const tradeIncome = trade?.get(domainRow.据点编号).links.length ? 1 : 0;
    var scale = clamp(toInt(domainRow && domainRow['领地规模'], 1), 1, 5);
    var prosperity = Math.max(0, toInt(domainRow && domainRow['繁荣度'], 0));
    var rawBonus = domainRow && (domainRow['建筑日税加成'] !== undefined ? domainRow['建筑日税加成'] : domainRow['建筑税加成']);
    var bonus = Math.max(0, overrideBonus !== undefined ? toInt(overrideBonus, 0) : toInt(rawBonus, 0));
    var opinion = clamp(toInt(domainRow && domainRow['民众好感'] !== undefined && cleanStr(domainRow['民众好感']) !== '' ? domainRow['民众好感'] : 20, 20), -100, 100);
    var control = clamp(toInt(domainRow && domainRow['控制力'] !== undefined && cleanStr(domainRow['控制力']) !== '' ? domainRow['控制力'] : 80, 80), 0, 100);

    var base = scale * prosperity * 2;
    var subtotal = base + bonus;
    var stewVal = stewardship === undefined ? SIX_STAT_BASE : clamp(toInt(stewardship, SIX_STAT_BASE), 0, SIX_STAT_MAX);
    var fx = computeSixStatEffects({ '管理': stewVal });
    var controlMult = Number((0.5 + 0.5 * (control / 100)).toFixed(3));
    var opinionMult = Number((1 + opinion / 500).toFixed(3));
    var total = subtotal <= 0 ? 0 : Math.round(subtotal * (100+fx.taxModPct) * (100+control) * (500+opinion) / 10000000);
    var sentiment = describeCitySentiment(prosperity, opinion, control, domainRow && domainRow['领地名']);

    return {
      scale: scale,
      scaleLabel: (SCALE_TIERS[scale] && SCALE_TIERS[scale].name) || ('Lv.' + scale),
      prosperity: prosperity,
      base: base,
      bonus: bonus,
      subtotal: subtotal,
      stewardship: stewVal,
      taxModPct: fx.taxModPct,
      opinion: opinion,
      control: control,
      controlMult: controlMult,
      opinionMult: opinionMult,
      controlPct: Math.round(controlMult * 100),
      opinionModPct: Math.round((opinionMult - 1) * 100),
      sentiment: sentiment,
      tradeIncome,
      total: total + tradeIncome
    };
  }

  function ledgerIssue(snapshot){
    const rows=snapshot.byKey.domains;
    if(new Set(rows.map(r=>r.据点编号)).size!==rows.length || new Set(rows.map(r=>r.领地名)).size!==rows.length) return '直辖领地重号或重名，请先核对账簿。';
    const limits={领地规模:[1,5],繁荣度:[0,Infinity],建筑日税加成:[0,Infinity],民众好感:[-100,100],控制力:[0,100]};
    for(const row of rows){
      if(!cleanStr(row.领地名)||!cleanStr(row.据点编号)||!cleanStr(row.收支凭据)) return '直辖领地缺名称、编号或凭据。';
      for(const [key,[min,max]] of Object.entries(limits)){
        const n=Number(row[key]);
        if(!cleanStr(row[key])||!Number.isSafeInteger(n)||n<min||n>max) return row.领地名+'的'+key+'缺失或不合法，请先查账。';
      }
    }
    return '';
  }
  function retainReceipt(row,note){
    return /^\d{4}-\d{2}-\d{2} 核准减免 /.test(row.收支凭据)?row.收支凭据+'；'+note:note;
  }
  function parseGoldFromText(raw) {
    var s = cleanStr(raw);
    if (!s) return 0;
    const m=/^(?:(?:赏金|报酬|酬金)\s*[:：]?\s*)?(\d+)\s*(?:枚)?金(?:币)?$/.exec(s);
    return m && Number.isSafeInteger(Number(m[1])) ? Number(m[1]) : 0;
  }
  function collectibleGold(contract){
    if(contract.进度!=='待结算'||!['未收款','未收讫','未收','无'].includes(contract.收讫记录)) return 0;
    return parseGoldFromText(contract.报酬);
  }
  function regimentIssue(regiments){
    const names=new Set();
    for(const row of regiments){
      const name=cleanStr(row.兵团名);
      if(!name || names.has(name)) return '军籍缺名或同名重复，请先核对兵团。';
      names.add(name);
      if(!/^[1-9]\d*$/.test(row.队数) || !Number.isSafeInteger(Number(row.队数))) return name+'的队数须为正整数，请核对军籍。';
      if(!REGIMENT_STATUS_ORDER.includes(row.状态)) return name+'的军籍状态无效，请先核对。';
    }
    return '';
  }
  function canRecruitRegiment(def, snapshot) {
    if (!def) return {ok:false,reason:'未知兵种'};
    if (def.tier==='common') return {ok:true,reason:'各地可募'};
    const existing=(snapshot?.byKey?.regiments||[]).some(r=>r.兵团名===def.name);
    return {ok:true,reason:existing?'现役可扩编':'当地可募'};
  }

  function getHeroFinance(snapshot) {
    var hero = snapshot && snapshot.byKey && snapshot.byKey.protagonist && snapshot.byKey.protagonist[0];
    var heroName = hero ? cleanStr(hero['姓名']) : '';
    var stats = (snapshot && snapshot.byKey && snapshot.byKey.stats) || [];
    const rows=stats.filter(r=>heroName && cleanStr(r.角色姓名)===heroName);
    if (rows.length!==1 || !/^-?\d+$/.test(rows[0].金钱) || !Number.isSafeInteger(Number(rows[0].金钱))) return {rowIndex:-1,row:null,heroName,money:0};
    return {rowIndex:stats.indexOf(rows[0])+1,row:rows[0],heroName,money:Number(rows[0].金钱)};
  }
  function writeIssue(snapshot, needsSix=true){
    if(!getHeroFinance(snapshot).row) return '主角资金记录缺失、重复或无效，请先核对主角档案。';
    if(!extractGameDate(snapshot.byKey.global[0]?.当前时间)) return '游戏日期缺失或无效，请先核对全局时间。';
    const six=getHeroSixStats(snapshot);
    if(needsSix && (six._invalid || six._matched!==6)) return '请到「六维与才艺」补齐主角六维或核对重复、越界值。';
    return '';
  }
  function moneyChange(finance,nextMoney){
    return ['角色数值表',finance.rowIndex,{金钱:nextMoney}];
  }

  function governDomain(api, snapshot, hostApi, rowIndex, mode) {
    const issue=writeIssue(snapshot,true) || ledgerIssue(snapshot); if(issue) return deny(issue);
    if (!api || typeof api.updateRow !== 'function') {
      return Promise.resolve({ ok: false, message: '当前尚未连接可写存档，暂时无法执行。' });
    }
    var domains = snapshot.byKey.domains || [];
    var idx = toInt(rowIndex, 1) - 1;
    var d = domains[idx];
    if (!d) return Promise.resolve({ ok: false, message: '未找到目标领地。' });
    var finance = getHeroFinance(snapshot);
    var heroSix = getHeroSixStats(snapshot);
    var g = snapshot.byKey.global && snapshot.byKey.global[0];
    var curDateLabel = formatGameDate(extractGameDate(g && g['当前时间']));
    var facilityBonus = d === residence(snapshot).home ? computeFacilityTaxBonus(snapshot.byKey.facilities,snapshot) : undefined;
    var curCalc = computeMonthlyTax(d, facilityBonus, heroSix['管理'], snapshot.trade);

    const benefit=domainBenefits(snapshot,d);
    var cost = mode === 'pacify' ? 30 : benefit.appease;
    if (mode === 'pacify' && curCalc.control >= 100) {
      return Promise.resolve({ ok: false, message: cleanStr(d['领地名']) + ' 控制力已达 100。' });
    }
    if (mode === 'appease' && curCalc.opinion >= 100) {
      return Promise.resolve({ ok: false, message: cleanStr(d['领地名']) + ' 民众好感已达 100。' });
    }
    if (finance.money < cost) {
      return Promise.resolve({ ok: false, message: '金币不足：需 ' + cost + ' 金（当前 ' + finance.money + ' 金）。' });
    }

    var nextOpinion = clamp(curCalc.opinion + (mode==='appease'?benefit.favor:benefit.hygiene), -100, 100);
    var nextControl = mode === 'pacify' ? clamp(curCalc.control + benefit.control, 0, 100) : curCalc.control;
    var nextRow = {};
    for (var k in d) nextRow[k] = d[k];
    nextRow['民众好感'] = nextOpinion;
    nextRow['控制力'] = nextControl;
    var nextCalc = computeMonthlyTax(nextRow, facilityBonus, heroSix['管理'], snapshot.trade);
    var label = mode === 'pacify' ? '整饬治安' : '巡城安民';

    return commit(api,snapshot,hostApi,[
      moneyChange(finance, finance.money - cost),
      ['领地税账表', idx + 1, {
        '民众好感': nextOpinion,
        '控制力': nextControl,
        '日税折算': nextCalc.total,
        '收支凭据': retainReceipt(d,curDateLabel + ' ' + label + ' -' + cost + '金')
      }]
    ]).then(function () {
      return {
        ok: true,
        domainName: cleanStr(d['领地名']),
        cost, opinion: nextOpinion,
        control: nextControl,
        nextTax: nextCalc.total,
        message: cleanStr(d['领地名']) + ' ' + label + '完成（-' + cost + ' 金）：好感 '+nextOpinion+'，控制力 '+nextControl+'。' + nextCalc.sentiment.text
      };
    });
  }

  function buildOrUpgradeFacility(api, snapshot, hostApi, opts) {
    const issue=writeIssue(snapshot) || ledgerIssue(snapshot); if(issue) return deny(issue);
    const b=snapshot.byKey,camp=b.camp[0],facilities=b.facilities;
    if(!camp || camp.行程状态!=='驻营') return deny('须完成营地建档并驻营。');
    const cap=outerSlotCapacity(camp.主建筑,camp.主建筑等级);
    const index=facilities.findIndex(f=>Number(f.外位)===Number(opts.slotNo));
    const old=facilities[index];
    const def=findFacilityDef(old?old.设施名:opts.facilityId||opts.facilityName);
    if(!def || (opts.slotNo && !old)) return deny('该设施不属于庄园工程，请核对外位。');
    const h=residence(snapshot), reason=h.reason(def,old);
    if(reason) return deny(reason);
    if(old && (old.设施位置!=='随营'||Number(old.外位)>cap||Number(old.外位)<1)) return deny('只可在本营已开放的普通外位施工。');
    const date=extractGameDate(b.global[0].当前时间), finance=getHeroFinance(snapshot);
    let next,changes=[],message,cost=0;
    if(opts.accept){
      const ticket=old && /^目标Lv\.(\d)｜验收日(\d{4}-\d{2}-\d{2})｜(新建|升级)｜/.exec(old.工程记录);
      if(!ticket||old.设施状态!=='在建'||!opts.confirmed) return deny('请核对在建工程并确认实际验收。');
      const level=Number(ticket[1]);
      if(!parseGameDateStrict(ticket[2])||date<ticket[2]) return deny('尚未到约定的验收日。');
      if(level>def.maxLevel||level!==(ticket[3]==='新建'?1:Number(old.等级)+1)) return deny('工程目标与现级不符。');
      next={等级:level,设施状态:'可用',工程记录:old.工程记录+'｜'+date+' 验收通过'};
      if(def.branches && level===def.levels.length+1){
        const part=/^目标Lv\.\d｜验收日[\d-]+｜升级｜分支：([^｜]+)｜/.exec(old.工程记录)?.[1];
        if(!def.branches.includes(part))return deny('请核对分支选择。');
        next.内装=(old.内装 && old.内装!=='无'?old.内装+'；':'')+part;
      }
      message=def.name+' 已验收，Lv.'+level+' 正式启用。';
    } else {
      if(!old && facilities.some(f=>findFacilityDef(f.设施名)===def)) return deny('该设施已占位，请从原位升级。');
      if(old && old.设施状态!=='可用') return deny('只有可用设施才能升级。');
      let slot=old?Number(old.外位):1;
      if(!old && opts.targetSlot !== undefined){
        slot=opts.targetSlot;
        if(!Number.isInteger(slot)||slot<1||slot>cap||facilities.some(f=>Number(f.外位)===slot)) return deny('请选择已开放的空外位。');
      } else if(!old) while(facilities.some(f=>Number(f.外位)===slot)) slot++;
      if(slot>cap) return deny('外位已满。');
      const level=old?Number(old.等级)+1:1;
      if(level>def.maxLevel) return deny('已到最高等级。');
      const days=Number(opts.days),foreman=cleanStr(opts.foreman),materials=cleanStr(opts.materials);
      if(!opts.confirmed||!foreman||!materials||!Number.isInteger(days)||days<1||days>3650) return deny('请核实领工和材料，再填写约定工期（1–3650 日）。');
      const branch=def.branches && level===def.levels.length+1;
      if(branch && !def.branches.includes(opts.branch))return deny('请选择原位分支。');
      const quote=orderQuote(snapshot,def,level,days);
      const due=new Date(Date.parse(date)+quote.days*86400000).toISOString().slice(0,10);
      cost=quote.cost;
      if(finance.money<cost) return deny('金币不足，开工需 '+cost+' 金。');
      const receipt=date+' '+camp.营地位置+' '+def.name+' 开工 -'+cost+' 金';
      next={设施状态:'在建',工程记录:'目标Lv.'+level+'｜验收日'+due+'｜'+(old?'升级':'新建')+'｜'+(branch?'分支：'+opts.branch+'｜':'')+receipt+'；领工：'+foreman+'；材料：'+materials};
      if(!old) Object.assign(next,{外位:slot,设施名:def.name,等级:1,设施位置:'随营',负责人:'',内装:'无'});
      changes.push(moneyChange(finance,finance.money-cost),['营地表',1,{收支凭据:receipt}]);
      message=def.name+' 已占外位 '+slot+'，支付 '+cost+' 金，预计 '+formatGameDate(due)+' 到期自动完工启用。';
    }
    changes.push(['营地设施表',index+1,next]);
    const updated=old?facilities.map(f=>f===old?{...old,...next}:f):facilities.concat(next);
    const bonus=computeFacilityTaxBonus(updated,{...snapshot,byKey:{...b,facilities:updated}});
    if(h.home) changes.push(['领地税账表',b.domains.indexOf(h.home)+1,{建筑日税加成:bonus,日税折算:computeMonthlyTax(h.home,bonus,getHeroSixStats(snapshot).管理, snapshot.trade).total}]);
    return commit(api,snapshot,hostApi,changes).then(()=>({ok:true,message,cost,nextBonus:bonus}));
  }

  function upgradeDomainScale(api, snapshot, hostApi, rowIndex) {
    const issue=writeIssue(snapshot,true) || ledgerIssue(snapshot); if(issue) return deny(issue);
    if (!api || typeof api.updateRow !== 'function') {
      return Promise.resolve({ ok: false, message: '当前尚未连接可写存档，暂时无法执行。' });
    }
    var domains = snapshot.byKey.domains || [];
    var idx = toInt(rowIndex, 1) - 1;
    var d = domains[idx];
    if (!d) return Promise.resolve({ ok: false, message: '未找到目标领地。' });
    var curScale = clamp(toInt(d['领地规模'], 1), 1, 5);
    if (curScale >= 5) return Promise.resolve({ ok: false, message: cleanStr(d['领地名']) + ' 已达最高规模（大都市）。' });
    var nextScale = curScale + 1;
    var heroSix = getHeroSixStats(snapshot);
    var stew = heroSix['管理'];
    var cost = expansionCost(snapshot,d,nextScale);
    var finance = getHeroFinance(snapshot);
    if (finance.money < cost) {
      return Promise.resolve({ ok: false, message: '金币不足：扩建至' + SCALE_TIERS[nextScale].name + '需 ' + cost + ' 金（当前 ' + finance.money + ' 金）。' });
    }
    var facilityBonus = d === residence(snapshot).home ? computeFacilityTaxBonus(snapshot.byKey.facilities,snapshot) : undefined;
    var copy = {};
    for (var k in d) copy[k] = d[k];
    copy['领地规模'] = nextScale;
    var nextCalc = computeMonthlyTax(copy, facilityBonus, stew, snapshot.trade);
    var curDateLabel = formatGameDate(extractGameDate(snapshot.byKey.global && snapshot.byKey.global[0] && snapshot.byKey.global[0]['当前时间']));

    return commit(api,snapshot,hostApi,[
      moneyChange(finance, finance.money - cost),
      ['领地税账表', idx + 1, {
        '领地规模': nextScale,
        '建筑日税加成': nextCalc.bonus,
        '日税折算': nextCalc.total,
        '收支凭据': retainReceipt(d,curDateLabel + ' 耗资' + cost + '金扩建至' + nextCalc.scaleLabel)
      }]
    ]).then(function () {
      return {
        ok: true,
        domainName: cleanStr(d['领地名']),
        nextScale: nextScale,
        cost: cost,
        nextTax: nextCalc.total,
        message: '已花费 ' + cost + ' 金将【' + cleanStr(d['领地名']) + '】扩建为' + nextCalc.scaleLabel + '，新月税 ' + nextCalc.total + ' 金/月。'
      };
    });
  }

  function recruitOrExpandRegiment(api, snapshot, hostApi, regimentName) {
    const issue=writeIssue(snapshot,false) || regimentIssue(snapshot.byKey.regiments); if(issue) return deny(issue);
    if (!api || typeof api.updateRow !== 'function') {
      return Promise.resolve({ ok: false, message: '当前尚未连接可写存档，暂时无法执行。' });
    }
    var def = findRegimentDef(regimentName);
    if (!def) return Promise.resolve({ ok: false, message: '未找到对应常备兵种。' });

    var eligibility = canRecruitRegiment(def, snapshot);
    if (!eligibility.ok) {
      return Promise.resolve({ ok: false, reason: 'permit-required', message: '无法招募【' + def.name + '】：' + eligibility.reason + '。' });
    }

    var finance = getHeroFinance(snapshot);
    const price=regimentCost(snapshot,def);
    if (finance.money < price) {
      return Promise.resolve({ ok: false, message: '金币不足：扩编 1 队【' + def.name + '】需 ' + price + ' 金（当前 ' + finance.money + ' 金）。' });
    }
    var regs = snapshot.byKey.regiments || [];
    var existingIdx = -1;
    for (var i = 0; i < regs.length; i += 1) {
      if (cleanStr(regs[i]['兵团名']) === def.name) { existingIdx = i; break; }
    }
    var writeOp;
    var nextSquads = 1;
    if (existingIdx >= 0) {
      nextSquads = Number(regs[existingIdx].队数) + 1;
      if(!Number.isSafeInteger(nextSquads)) return deny('队数超出可核算范围。');
      writeOp = ['常备军籍表', existingIdx + 1, {
        '队数': nextSquads
      }];
    } else {
      const defaultStation=currentRegion(snapshot);
      if(!defaultStation) return deny('请先核对当前场景和驻地，再招募兵团。');
      writeOp = ['常备军籍表',0, {
        '兵团名': def.name,
        '兵种类别': def.unitClass,
        '队数': 1,
        '攻防特性': def.profile,
        '领队': finance.heroName,
        '驻防位置': defaultStation,
        '状态': '驻守',
        '备注': def.note
      }];
    }

    return commit(api,snapshot,hostApi,[
      moneyChange(finance, finance.money - price),
      writeOp
    ]).then(function () {
      return {
        ok: true,
        regimentName: def.name,
        squads: nextSquads,
        cost: price,
        nextMoney: finance.money - price,
        message: '已花费 ' + price + ' 金增编【' + def.name + '】至 ' + nextSquads + ' 队。'
      };
    });
  }

  function cycleRegimentStatus(api, snapshot, hostApi, rowIndex) {
    const issue=regimentIssue(snapshot.byKey.regiments); if(issue) return deny(issue);
    if (!api || typeof api.updateRow !== 'function') {
      return Promise.resolve({ ok: false, message: '当前尚未连接可写存档，暂时无法执行。' });
    }
    var regs = snapshot.byKey.regiments || [];
    var idx = toInt(rowIndex, 1) - 1;
    var r = regs[idx];
    if (!r) return Promise.resolve({ ok: false, message: '未找到目标兵团。' });
    var cur = cleanStr(r['状态']);
    var pos = REGIMENT_STATUS_ORDER.indexOf(cur);
    var next = REGIMENT_STATUS_ORDER[(pos + 1) % REGIMENT_STATUS_ORDER.length];
    return commit(api,snapshot,hostApi,[['常备军籍表', idx + 1, { '状态': next }]]).then(function () {
      return {
        ok: true,
        regimentName: cleanStr(r['兵团名']),
        status: next,
        message: '【' + cleanStr(r['兵团名']) + '】已切换为「' + next + '」。'
      };
    });
  }

  function settleContract(api, snapshot, hostApi, rowIndex) {
    const issue=writeIssue(snapshot,false); if(issue) return deny(issue);
    if (!api || typeof api.updateRow !== 'function') {
      return Promise.resolve({ ok: false, message: '当前尚未连接可写存档，暂时无法执行。' });
    }
    var contracts = snapshot.byKey.contracts || [];
    var idx = toInt(rowIndex, 1) - 1;
    var c = contracts[idx];
    if (!c) return Promise.resolve({ ok: false, message: '未找到目标委托。' });
    var phase = cleanStr(c['进度']);
    if (phase === '已结清' || phase === '已取消' || phase === '已失败') {
      return Promise.resolve({ ok: false, message: cleanStr(c['委托号']) + ' 已为终态（' + phase + '），不可重复结清。' });
    }
    const gold = collectibleGold(c);
    if (!gold) return deny('仅可领取已验收、明确未收款的纯金币报酬；其余请先核对余款。');
    var finance = getHeroFinance(snapshot);
    var nextMoney = finance.money + gold;
    if(!Number.isSafeInteger(nextMoney)) return deny('收款后余额超出可核算范围。');
    var g = snapshot.byKey.global && snapshot.byKey.global[0];
    var curDateLabel = formatGameDate(extractGameDate(g && g['当前时间']));

    return commit(api,snapshot,hostApi,[
      moneyChange(finance, nextMoney),
      ['委托表', idx + 1, {
        '进度': '已结清',
        '收讫记录': curDateLabel + ' 已验讫入账 +' + gold + ' 金（金币余额 ' + nextMoney + '）'
      }]
    ]).then(function () {
      return {
        ok: true,
        dealCode: cleanStr(c['委托号']),
        gold: gold,
        nextMoney: nextMoney,
        message: '委托 ' + cleanStr(c['委托号']) + '【' + cleanStr(c['委托名']) + '】已验收结清：+' + gold + ' 金（余额 ' + nextMoney + ' 金）。'
      };
    });
  }

  function nextContractCode(contracts) {
    var maxNum = 0;
    var list = Array.isArray(contracts) ? contracts : [];
    for (var i = 0; i < list.length; i += 1) {
      var m = cleanStr(list[i]['委托号']).match(/^WT(\d+)$/);
      if (m) {
        var n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return 'WT' + padNum(maxNum + 1, 4);
  }

  function currentRegion(snapshot){
    const b=snapshot.byKey, loc=cleanStr(b.global[0]?.当前位置);
    if(!loc || loc!==b.protagonist[0]?.所在地点) return '';
    const scene=b.scene.find(r=>r.地点名称===loc);
    return scene ? cleanStr(scene.次要地区) || loc : '';
  }

  function acceptMercenaryJob(api, snapshot, hostApi, jobId) {
    const issue=writeIssue(snapshot,false); if(issue) return deny(issue);
    if (!api || typeof api.insertRow !== 'function') {
      return Promise.resolve({ ok: false, message: '当前尚未连接可写存档，暂时无法执行。' });
    }
    var job = null;
    for (var i = 0; i < MERCENARY_BOUNTIES.length; i += 1) {
      if (MERCENARY_BOUNTIES[i].id === jobId) { job = MERCENARY_BOUNTIES[i]; break; }
    }
    if (!job) return Promise.resolve({ ok: false, message: '未找到对应差事。' });
    var contracts = snapshot.byKey.contracts || [];
    for (var j = 0; j < contracts.length; j += 1) {
      var st = cleanStr(contracts[j]['进度']);
      if (cleanStr(contracts[j]['委托名']) === job.name && st !== '已结清' && st !== '已取消' && st !== '已失败') {
        return Promise.resolve({ ok: false, message: '已承接同名差事【' + job.name + '】，请先完成当前一单。' });
      }
    }
    var g = snapshot.byKey.global && snapshot.byKey.global[0];
    const origin=currentRegion(snapshot);
    if(!origin) return deny('请先核对当前场景和受理地区，再接单。');
    var code = nextContractCode(contracts);
    var curDateLabel = formatGameDate(extractGameDate(g && g['当前时间']));

    return commit(api,snapshot,hostApi,[['委托表',0, {
      '委托号': code,
      '委托名': job.name,
      '委托人': job.patron,
      '受理地区': origin,
      '条款': job.terms,
      '期限': '近期',
      '报酬': job.reward + ' 金',
      '进度': '进行中',
      '履约记录': curDateLabel + ' 于' + origin + '承接雇佣差事。',
      '收讫记录': '未收款'
    }]]).then(function () {
      return {
        ok: true,
        dealCode: code,
        job: job,
        message: '已承接雇佣差事 ' + code + '【' + job.name + '】（报酬 ' + job.reward + ' 金），完成后自动结清入账。'
      };
    });
  }

  function skillChanges(b, names){
    const known=new Set(b.skills.map(r=>JSON.stringify([r.角色姓名,r.技能])));
    const changes=[];
    for(const name of new Set(names.filter(Boolean))) for(const skill of SIX_STATS){
      if(!known.has(JSON.stringify([name,skill]))) changes.push(['才艺技能表',0,{角色姓名:name,技能:skill,数值:SIX_STAT_BASE}]);
    }
    return changes;
  }
  function completeSkills(api,snapshot,hostApi,owner){
    const b=snapshot.byKey,names=[b.protagonist[0]?.姓名,...b.characters.map(c=>c.姓名)];
    const changes=skillChanges(b,names.filter(n=>!owner||owner===n));
    if(!changes.length) return deny('所选档案无缺项。');
    return commit(api,snapshot,hostApi,changes).then(()=>({ok:true,message:'已按基准 10 补齐 '+changes.length+' 项，保留原值。'}));
  }
  function normalizePoolKey(pool){
    if(pool===true||pool==='griffin') return 'griffin';
    if(pool==='arknights') return 'arknights';
    return 'ship';
  }
  function available(b,pool){
    const key=normalizePoolKey(pool);
    const names=new Set([b.protagonist[0]?.姓名,...b.characters.map(c=>c.姓名),...b.stats.map(s=>s.角色姓名),...b.skills.map(s=>s.角色姓名)]);
    const records=b.characters.map(c=>cleanStr(c.过往经历));
    const list=key==='griffin'?GRIFFIN_POOL:(key==='arknights'?ARKNIGHTS_POOL:HOLY_BUILD_POOL);
    return list.filter(p=>{
      if(names.has(p.name)) return false;
      if(records.some(text=>text.includes('【原型：'+p.id+'】')||(key==='ship'&&text.includes('【原型：'+p.name+'】')))) return false;
      if(key==='griffin'){
        const base=p.name.split('（')[0];
        if(names.has(base)&&!b.characters.some(c=>c.姓名===base&&/【原型：tactics_[^】]+】/.test(c.过往经历))) return false;
      }
      return true;
    });
  }
  async function performHolyBuildSingle(api,snapshot,hostApi,rng=Math.random,choice={}){
    const issue=writeIssue(snapshot); if(issue) return deny(issue);
    const b=snapshot.byKey,finance=getHeroFinance(snapshot),hero=finance.heroName;
    const loc=cleanStr(b.global[0].当前位置),date=extractGameDate(b.global[0].当前时间);
    if(!loc || loc!==b.protagonist[0].所在地点 || !b.scene.some(r=>r.地点名称===loc)) return deny('请先对齐主角、场景和全局的当前位置。');
    const poolKey=normalizePoolKey(choice.pool);
    const doll=poolKey==='griffin', operator=poolKey==='arknights';
    const fx=computeSixStatEffects(getHeroSixStats(snapshot)),cost=Number.isInteger(choice.cost)&&choice.cost>=0?choice.cost:(poolKey==='ship'?fx.holyBuildCost:100);
    if(finance.money<cost) return deny('金币不足，本次需 '+cost+' 金。');
    const pool=available(b,poolKey);
    if(!pool.length) return deny('当前没有可选人选。');
    const picked=choice.id===undefined?pool[Math.floor(rng()*pool.length)]:pool.find(p=>p.id===choice.id||(!doll&&p.name===choice.id));
    if(!picked) return deny('人选为空、已建档或身份待核；未扣款。');
    const name=picked.name, id=picked.id;
    const source=doll?(choice.id?'格里芬指名雇佣':'格里芬随机派遣'):(operator?(choice.id?'罗德岛指名寻访':'罗德岛干员寻访'):(choice.id?'指名抽卡':'舰娘抽卡'));
    const favor=poolKey==='ship'?fx.holyBuildInitFavor:0,trust=poolKey==='ship'?fx.holyBuildInitTrust:0;
    const record=date+' 于'+loc+'，'+source+'，支付'+cost+'金。【原型：'+id+'】';
    if(doll && b.network.some(r=>r.名称==='格里芬顾问·'+name)) return deny('已有该顾问的雇佣记录，请先核对原档。');
    const intro=doll?'格里芬派遣的战术人形，随队担任军事顾问':(operator?'应召前来的泰拉干员':((picked.nation?picked.nation+'·':'')+picked.hull+'舰娘'));
    const appearance=(doll||operator)?'':(picked.hull+'舰娘，背负舰装');
    const rel=hero+':'+(doll?'受雇军事顾问':(operator?'寻访结识':'抽卡结识'));
    const interact=doll?'核对委托 / 介绍队伍':(operator?'寒暄致意 / 商议同行':'上前致意 / 邀请同行');
    const changes=[moneyChange(finance,finance.money-cost),['重要角色表',0,{
      姓名:name,角色类型:'配角',性别:'女',年龄:'不详',一句话介绍:intro,
      外貌特征:appearance,穿着打扮:'',所在地点:loc,在场状态:'在场',
      人际关系:rel,当下想法:'',过往经历:record,已知秘密:'',未知秘密:'',交互选项:interact
    }],['角色数值表',0,{角色姓名:name,好感度:favor,信任度:trust,了解程度:0,芥蒂程度:0,体力:100,金钱:0,压力:0}],...skillChanges(b,[name])];
    if(doll) changes.push(['关系网络表',0,{名称:'格里芬顾问·'+name,立场:'受雇',存在状态:'履约中',关联角色:name,关系说明:record+'；随队军事顾问，期限另议，不含遗迹武器。'}]);
    await commit(api,snapshot,hostApi,changes);
    return {ok:true,picked,pool:poolKey,doll,operator,record,cost,initFavor:favor,initTrust:trust,nextMoney:finance.money-cost,remaining:pool.length-1,location:loc,message:source+'：'+name+' 已抵达，支付 '+cost+' 金。'};
  }
  // 只处理已逐人记录应允的誓约；任职、好感、同行都不能替代凭据。
  function oathRoster(b){
    const hero=b.protagonist[0]?.姓名;
    return b.network.flatMap((r,i)=>{
      if(!hero || !['舰娘','战术人形'].includes(r.立场) || !cleanStr(r.关系说明)) return [];
      const name=cleanStr(r.关联角色);
      if(r.名称!=='誓约·'+name || b.network.filter(x=>x.名称===r.名称).length!==1) return [];
      const index=b.characters.findIndex(c=>c.姓名===name);
      if(index<0 || b.characters.filter(c=>c.姓名===name).length!==1) return [];
      const c=b.characters[index],doll=r.立场==='战术人形';
      if((/战术人形/.test(c.角色类型)&&!doll)||(/舰娘/.test(c.角色类型)&&doll)) return [];
      const origin=/【原型：([^】]+)】/.exec(c.过往经历);
      if(origin && origin[1].startsWith('ark_')) return [];
      if(/泰拉干员/.test(cleanStr(c.一句话介绍))) return [];
      if(origin && origin[1].startsWith('tactics_')!==doll) return [];
      const title=doll?'誓约烙印':'婚舰',tags=cleanStr(c.人际关系).split(/[;；]/).map(s=>s.trim());
      const present=tags.some(t=>t.startsWith(hero+':') && t.slice(hero.length+1).split(/[,，]/).includes(title));
      return [{name,index,row:i+1,doll,title,hero,tags,present,status:r.存在状态,guard:!doll && present && r.存在状态==='已缔结'}];
    });
  }
  async function recordOath(api,snapshot,hostApi,name){
    const b=snapshot.byKey, item=oathRoster(b).find(o=>o.name===name);
    const date=extractGameDate(b.global[0]?.当前时间);
    if(!item||!date||!['双方应允','双方解约'].includes(item.status)) return deny('尚无该对象的明确约定或有效日期。');
    const ending=item.status==='双方解约';
    if(ending!==item.present) return deny('誓约凭据与个人档案不符，请核对。');
    const c=b.characters[item.index],r=b.network[item.row-1],prefix=item.hero+':';
    const labels=item.tags.filter(t=>t.startsWith(prefix)).flatMap(t=>t.slice(prefix.length).split(/[,，]/)).filter(v=>v!==item.title);
    const tags=item.tags.filter(t=>t && !t.startsWith(prefix));
    if(!ending) labels.push(item.title);
    if(labels.length) tags.push(prefix+labels.join(','));
    const mark=date+' 与'+item.hero+(ending?'解除誓约':'缔结誓约')+'（'+(item.doll?'誓约烙印':'婚舰·誓约之戒')+'）';
    await commit(api,snapshot,hostApi,[['重要角色表',item.index+1,{人际关系:tags.join(';'),过往经历:cleanStr(c.过往经历)+'；'+mark}],['关系网络表',item.row,{存在状态:ending?'已解除':'已缔结',关系说明:r.关系说明+'；'+mark}]]);
    return {ok:true,message:name+'：'+mark};
  }

  function attach(hostApi) {
    if (!hostApi || typeof hostApi.registerTabGroup !== 'function') return null;

    var uiState = {
      lastPull: null,
      lastNotice: '',
      busy: false,
      recruitOpen: false,
      recruitFilter: 'common'
    };

    function getUnitImg(def) {
      if (!def || !def.art) return '';
      return UNIT_ART[def.art] || '';
    }

    function renderDomainTax(snapshot) {
      var g = snapshot.byKey.global && snapshot.byKey.global[0];
      var curDate = extractGameDate(g && g['当前时间']);
      var curDateLabel = formatGameDate(curDate);
      var domains = snapshot.byKey.domains || [];
      var facilities = snapshot.byKey.facilities || [];
      var finance = getHeroFinance(snapshot);
      var heroSix = getHeroSixStats(snapshot);
      var fx = computeSixStatEffects(heroSix);
      var facilityBonus = computeFacilityTaxBonus(facilities,snapshot);
    const taxHome = residence(snapshot).home;

      var html = '';
      if (uiState.lastNotice) {
        html += '<div class="strat-notice">' + esc(uiState.lastNotice) + '</div>';
      }

      const ledgerError=ledgerIssue(snapshot);
      if(ledgerError) return '<div class="strat-notice">'+esc(ledgerError)+'</div>';
      var monthlyTax = 0;
      for (var i = 0; i < domains.length; i += 1) {
        var c = computeMonthlyTax(domains[i], domains[i] === taxHome ? facilityBonus : undefined, heroSix['管理'], snapshot.trade);
        monthlyTax += c.total;
      }

      html += '<div class="data-card accent-left strat-hero-card">';
      html += '<div class="card-head"><div><div class="card-title">领地税账与民心</div><div class="stat-chip-row">' +
        renderStatChip('管理', heroSix['管理'], (fx.taxModPct >= 0 ? '+' : '') + fx.taxModPct + '% 月税', '管理 ' + heroSix['管理'] + '：月税 ' + (fx.taxModPct >= 0 ? '+' : '') + fx.taxModPct + '%' + (fx.domainDiscountPct ? ('，领地扩建 -' + fx.domainDiscountPct + '%') : '')) +
        (fx.domainDiscountPct > 0 ? '<span class="stat-chip is-discount" title="管理减免领地扩建耗费">扩建 -' + fx.domainDiscountPct + '%</span>' : '') +
        '</div></div>' +
        '<div class="badge-row"><span class="hmi-badge gold">' + esc(curDateLabel) + '</span></div></div>';
      html += '<div class="grid-3" style="margin:8px 0 10px;">';
      html += '<div><div class="card-label">金币</div><div class="card-val-lg gold">' + finance.money + ' 金</div></div>';
      html += '<div><div class="card-label">月税试算</div><div class="card-val-lg">+' + monthlyTax + ' 金/月</div></div>';
      html += '<div><div class="card-label">庄园设施月税加成</div><div class="card-val-lg port">+' + facilityBonus + ' 金/月</div></div>';
      html += '</div>';
      html += '<div class="badge-row">';
      if (domains.length && writeIssue(snapshot)) {
        html+='<span class="strat-notice">'+esc(writeIssue(snapshot))+'</span>';
      }
      html += '<button type="button" class="action-pill-btn" data-action="jump-tab" data-group="camp" data-sub="camp_facilities">营地·庄园设施</button>';
      if (domains.length) {
        html += '<button type="button" class="action-pill-btn" data-action="fill-input" data-label="查账" data-text="我核对' + esc(curDateLabel) + '的领地月税与民情簿册，试算应收' + monthlyTax + '金（含庄园加成' + facilityBonus + '金/月）。">拟定查账</button>';
      }
      html += '</div></div>';

      if (!domains.length) {
        html += '<div class="empty-state" style="margin-top:10px;">当前尚未拥有直辖领地。受封城池后，可在此查看月度税收并理顺民心与控制力。</div>';
        return html;
      }

      html += '<div class="panel-section-title" style="margin-top:12px;"><span>直辖领地清单</span><span class="section-meta">' + domains.length + ' 处领地</span></div>';
      html += '<div class="grid-2">';
      for (var j = 0; j < domains.length; j += 1) {
        var d = domains[j];
        var calc = computeMonthlyTax(d, domains[j] === taxHome ? facilityBonus : undefined, heroSix['管理'], snapshot.trade);
        var nextScale = calc.scale < 5 ? calc.scale + 1 : 0;
        var rawUpCost = nextScale ? domainUpgradeCost(nextScale) : 0;
        var upCost = nextScale ? expansionCost(snapshot,d,nextScale) : 0;
        var opPct = Math.round(((calc.opinion + 100) / 200) * 100);
        var opBarCls = calc.opinion >= 20 ? 'good' : (calc.opinion >= 0 ? 'port' : (calc.opinion >= -25 ? 'warn' : 'danger'));
        var ctrlBarCls = calc.control >= 75 ? 'good' : (calc.control >= 45 ? 'warn' : 'danger');

        html += '<div class="data-card port-left">';
        html += '<div class="card-head"><div><div class="card-title">' + esc(d['领地名']) + ' · ' + esc(calc.scaleLabel) + '</div><div class="card-sub">规模 Lv.' + calc.scale + ' · 繁荣 ' + calc.prosperity + '（' + esc(calc.sentiment.prosperityLabel) + '）</div></div>' +
          '<span class="hmi-badge gold">每月1日自动结算</span></div>';

        html += '<div class="city-sentiment is-' + calc.sentiment.tone + '">“' + esc(calc.sentiment.text) + '”</div>';

        html += '<div class="grid-2" style="margin:8px 0;gap:8px 12px;">';
        html += '<div class="meter-wrap"><div class="meter-head"><span>民众好感（' + esc(calc.sentiment.opinionLabel) + '）</span><b>' + (calc.opinion > 0 ? '+' : '') + calc.opinion + '</b></div>' +
          '<div class="progress-bar"><div class="progress-fill ' + opBarCls + '" style="width:' + opPct + '%"></div></div></div>';
        html += '<div class="meter-wrap"><div class="meter-head"><span>控制力（' + esc(calc.sentiment.controlLabel) + '）</span><b>' + calc.control + ' / 100</b></div>' +
          '<div class="progress-bar"><div class="progress-fill ' + ctrlBarCls + '" style="width:' + calc.control + '%"></div></div></div>';
        html += '</div>';

        html += '<div class="kv-row"><span class="kv-k">基础月税（规模×繁荣×2）</span><span class="kv-v">' + calc.base + ' 金/月</span></div>';
        html += '<div class="kv-row"><span class="kv-k">庄园加成</span><span class="kv-v" style="color:var(--accent-port);">+' + calc.bonus + ' 金/月</span></div>';
        html += '<div class="kv-row"><span class="kv-k">民心 / 控制系数</span><span class="kv-v">' + (calc.opinionModPct >= 0 ? '+' : '') + calc.opinionModPct + '% · 实征 ' + calc.controlPct + '%</span></div>';
        html += '<div class="kv-row"><span class="kv-k">月税折算</span><span class="kv-v" style="color:var(--accent-gold);font-size:14px;">+' + calc.total + ' 金/月</span></div>';
        html += '<div class="kv-row"><span class="kv-k">最近凭据</span><span class="kv-v">' + esc(formatGameDate(d['收支凭据']) || '—') + '</span></div>';
        html += '<div class="badge-row" style="margin-top:10px;">';
        if (nextScale) {
          html += '<button type="button" class="strat-btn" data-strat-action="upgrade-domain" data-row="' + (j + 1) + '">扩建为' + esc(SCALE_TIERS[nextScale].name) + ' ' + renderPriceCapsule(rawUpCost, upCost, '金') + '</button>';
        } else {
          html += '<span class="hmi-badge good">已达大都市</span>';
        }
        html += '<button type="button" class="strat-btn" data-strat-action="appease-domain" data-row="' + (j + 1) + '"' + (calc.opinion >= 100 ? ' disabled' : '') + '>巡城安民（-' + domainBenefits(snapshot,d).appease + '金）</button>';
        html += '<button type="button" class="strat-btn" data-strat-action="pacify-domain" data-row="' + (j + 1) + '"' + (calc.control >= 100 ? ' disabled' : '') + '>整饬治安（-30金）</button>';
        if (cleanStr(d['据点编号'])) {
          html += '<button type="button" class="action-pill-btn" data-action="locate-site" data-site="' + esc(d['据点编号']) + '">舆图定位</button>';
        }
        html += '</div></div>';
      }
      html += '</div>';
      return html;
    }

    function renderArmy(snapshot) {
      var regs = snapshot.byKey.regiments || [];
      const issue=regimentIssue(regs);
      if(issue) return '<div class="strat-notice">'+esc(issue)+'</div>';
      var finance = getHeroFinance(snapshot);
      var heroSix = getHeroSixStats(snapshot);
      var fx = computeSixStatEffects(heroSix);
      var totalSquads = 0;
      var baseAtk = 0;
      var baseDef = 0;
      for (var i = 0; i < regs.length; i += 1) {
        var sq = Math.max(1, toInt(regs[i]['队数'], 1));
        totalSquads += sq;
        var def = findRegimentDef(regs[i]['兵团名']);
        if (def) {
          baseAtk += def.atk * sq;
          baseDef += def.def * sq;
        }
      }
      var totalAtk = Math.round(baseAtk * (1 + fx.armyModPct / 100));
      var totalDef = Math.round(baseDef * (1 + fx.armyModPct / 100));

      var html = '';
      if (uiState.lastNotice) {
        html += '<div class="strat-notice">' + esc(uiState.lastNotice) + '</div>';
      }

      html += '<div class="data-card accent-left">';
      html += '<div class="card-head"><div><div class="card-title">常备军籍</div><div class="stat-chip-row">' +
        renderStatChip('军事', heroSix['军事'], (fx.armyModPct >= 0 ? '+' : '') + fx.armyModPct + '% 战力', '军事修正全军攻防') +
        (fx.prowessBonusAtk > 0 ? renderStatChip('勇武', heroSix['勇武'], '+' + fx.prowessBonusAtk + ' 陷阵', '亲征压阵突击加成') : '') +
        renderStatChip('谋略', heroSix['谋略'], fx.intrigueTier, '战前情报警觉档位') +
        '</div></div>' +
        '<div class="badge-row"><span class="hmi-badge gold">金币 ' + finance.money + '</span></div></div>';
      html += '<div class="grid-3" style="margin:8px 0 10px;">';
      html += '<div><div class="card-label">在籍常备</div><div class="card-val-lg gold">' + totalSquads + ' 队</div></div>';
      html += '<div><div class="card-label">兵团战力（攻 / 韧）</div><div class="card-val-lg">' + totalAtk + ' / ' + totalDef + '</div></div>';
      html += '<div><div class="card-label">常备编制</div><div class="card-val-lg port">' + regs.length + ' 支兵团</div></div>';
      html += '</div>';
      html += '<div class="badge-row">';
      html += '<button type="button" class="strat-btn is-primary" data-strat-action="toggle-recruit">' + (uiState.recruitOpen ? '收起募兵名录 ▴' : '招募新军（8 通用 / 13 地域） ▾') + '</button>';
      if (global.HmiBattleModule && typeof global.HmiBattleModule.open === 'function') {
        html += '<button type="button" class="strat-btn is-gold" data-strat-action="open-skirmish">⚔ 校场演武 / 战局推演</button>';
      }
      html += '<button type="button" class="action-pill-btn" data-action="fill-input" data-label="点兵" data-text="我前往校场检阅麾下' + totalSquads + '队常备兵团，核对军械、阵型与调防安排。">拟定校场点兵</button>';
      html += '</div></div>';

      if (uiState.recruitOpen) {
        var commonList = REGIMENT_CATALOG.filter(function (u) { return u.tier === 'common'; });
        var regionalList = REGIMENT_CATALOG.filter(function (u) { return u.tier === 'regional'; });
        var availRegional = regionalList.filter(function (u) { return canRecruitRegiment(u, snapshot).ok; }).length;
        var activeList = uiState.recruitFilter === 'regional' ? regionalList : commonList;

        html += '<div class="filter-bar" style="margin-top:12px;"><div class="filter-group">';
        html += '<button type="button" class="action-pill-btn ' + (uiState.recruitFilter === 'common' ? 'is-active' : '') + '" data-strat-action="recruit-tab" data-val="common">通用常备兵 (' + commonList.length + ')</button>';
        html += '<button type="button" class="action-pill-btn ' + (uiState.recruitFilter === 'regional' ? 'is-active' : '') + '" data-strat-action="recruit-tab" data-val="regional">地域特色精锐 (' + availRegional + '/' + regionalList.length + ' 可募)</button>';
        html += '</div><span class="section-meta">' + (uiState.recruitFilter === 'common' ? '各地均可招募' : '按驻地招募地域特色精锐') + '</span></div>';

        html += '<div class="grid-2">';
        for (var k = 0; k < activeList.length; k += 1) {
          var rc = activeList[k];
          var artUrl = getUnitImg(rc);
          var elig = canRecruitRegiment(rc, snapshot);
          html += '<div class="data-card strat-unit-card' + (artUrl ? ' has-backdrop' : '') + (!elig.ok ? ' is-locked' : '') + '">';
          if (artUrl) {
            html += '<div class="strat-unit-bg"><img src="' + esc(artUrl) + '" alt="' + esc(rc.name) + '" draggable="false" /></div>';
          }
          html += '<div class="strat-unit-top">';
          html += '<span class="strat-unit-pill is-region">' + esc(rc.region) + '</span>';
          html += '<div class="strat-unit-badges"><span class="strat-unit-pill is-class">' + esc(rc.unitClass) + '</span>' +
            (!elig.ok ? '<span class="strat-unit-pill is-locked-pill">' + LOCK_ICON_SVG + ' ' + esc(elig.reason) + '</span>' : '') +
            '</div>';
          html += '</div>';
          html += '<div class="strat-unit-content">';
          html += '<div class="strat-unit-head"><div class="strat-unit-title">' + esc(rc.name) + '</div>' + renderUnitProfileBadges(rc) + '</div>';
          if (rc.note) html += '<div class="strat-unit-flavor">' + esc(rc.note) + '</div>';
          html += '<div class="strat-unit-actions">';
          if (elig.ok) {
            html += '<button type="button" class="strat-btn is-gold" data-strat-action="recruit-unit" data-unit="' + esc(rc.name) + '">募兵 +1 队（-' + regimentCost(snapshot,rc) + ' 金）</button>';
          } else {
            html += '<button type="button" class="strat-btn" disabled title="' + esc(elig.reason) + '">' + LOCK_ICON_SVG + ' ' + esc(elig.reason) + '</button>';
          }
          html += '</div></div></div>';
        }
        html += '</div>';
      }

      html += '<div class="panel-section-title" style="margin-top:12px;"><span>现役兵团</span><span class="section-meta">共 ' + regs.length + ' 支 · ' + totalSquads + ' 队</span></div>';
      if (!regs.length) {
        html += '<div class="empty-state">当前尚未编组常备兵团，可展开上方募兵名录招募。</div>';
        return html;
      }

      html += '<div class="grid-2">';
      for (var j = 0; j < regs.length; j += 1) {
        var r = regs[j];
        var rDef = findRegimentDef(r['兵团名']);
        var rArt = getUnitImg(rDef);
        var sqCount = Math.max(1, toInt(r['队数'], 1));
        var st = cleanStr(r['状态']) || '驻守';
        var stCls = st === '驻守' ? 'is-good' : (st === '参战' ? 'is-dang' : (st === '在途' ? 'is-gold' : 'is-norm'));
        var addCost = rDef && regimentCost(snapshot,rDef);
        var flavorText = cleanStr(r['备注']) || (rDef ? rDef.note : '');
        var canAdd = canRecruitRegiment(rDef, snapshot);

        html += '<div class="data-card strat-unit-card is-active' + (rArt ? ' has-backdrop' : '') + '">';
        if (rArt) {
          html += '<div class="strat-unit-bg"><img src="' + esc(rArt) + '" alt="' + esc(r['兵团名']) + '" draggable="false" /></div>';
        }
        html += '<div class="strat-unit-top">';
        html += '<span class="strat-unit-pill is-class">' + esc(r['兵种类别']) + '</span>';
        html += '<div class="strat-unit-badges"><span class="strat-unit-pill is-squad">' + sqCount + ' 队</span><span class="strat-unit-pill ' + stCls + '">' + esc(st) + '</span></div>';
        html += '</div>';
        html += '<div class="strat-unit-content">';
        html += '<div class="strat-unit-head"><div class="strat-unit-title">' + esc(r['兵团名']) + '</div>' + renderUnitProfileBadges(rDef || r['攻防特性']) + '</div>';
        html += '<div class="strat-unit-kv">领队 <b>' + esc(r['领队'] || '未指定') + '</b> · 驻防 <b>' + esc(r['驻防位置'] || '随营') + '</b></div>';
        if (flavorText) html += '<div class="strat-unit-flavor">' + esc(flavorText) + '</div>';
        html += '<div class="strat-unit-actions">';
        if (canAdd.ok) {
          html += '<button type="button" class="strat-btn is-gold" data-strat-action="recruit-unit" data-unit="' + esc(r['兵团名']) + '">扩编 +1 队（-' + addCost + ' 金）</button>';
        } else {
          html += '<button type="button" class="strat-btn" disabled title="' + esc(canAdd.reason) + '">' + LOCK_ICON_SVG + ' ' + esc(canAdd.reason) + '</button>';
        }
        html += '<button type="button" class="strat-btn" data-strat-action="cycle-status" data-row="' + (j + 1) + '">态：' + esc(st) + ' ↻</button>';
        html += '<button type="button" class="action-pill-btn" data-action="fill-input" data-label="调令" data-text="我传令' + esc(r['领队'] || '前锋') + '率领' + sqCount + '队' + esc(r['兵团名']) + '自' + esc(r['驻防位置'] || '营地') + '出发执行任务。">写调令</button>';
        html += '</div></div></div>';
      }
      html += '</div>';
      return html;
    }

    function renderHolyBuild(snapshot) {
      const b=snapshot.byKey,finance=getHeroFinance(snapshot),fx=computeSixStatEffects(getHeroSixStats(snapshot));
      const issue=writeIssue(snapshot);
      let html='<div class="panel-section-title"><span>召集 · 派遣 · 寻访</span><span class="section-meta">'+(finance.row?'持有 '+finance.money+' 金':'账目待核')+'</span></div>';
      if(issue) html+='<div class="strat-notice">'+esc(issue)+'</div>';
      html+='<div class="grid-3 strat-pool-grid">';
      const poolSpecs=[
        {key:'ship',cls:'accent-left',title:ANCHOR_ICON_SVG+' 舰娘抽卡',cost:fx.holyBuildCost,desc:'以筹得的资材进行抽卡，迎接一位舰娘。学识减费，初见好感 '+fx.holyBuildInitFavor+'、信任 '+fx.holyBuildInitTrust+'。',ariaSearch:'检索舰娘',placeholder:'搜索舰名、别名、国籍或舰种',ariaSel:'选择舰娘',randAct:'holy-build-single',randLbl:'随机抽卡',pickLbl:'自选抽卡'},
        {key:'griffin',cls:'port-left',title:'格里芬 · 武装支援',cost:100,desc:'委托格里芬派遣一名战术人形，随队担任军事顾问。不附赠遗迹武器。',ariaSearch:'检索人形',placeholder:'搜索姓名或型号',ariaSel:'选择人形',randAct:'griffin-random',randLbl:'随机派遣',pickLbl:'指名雇佣'},
        {key:'arknights',cls:'accent-left',title:'罗德岛 · 干员寻访',cost:100,desc:'经商路书信与悬赏联络流落旧大陆的泰拉干员。应召仅建配角档案，初值按普通建档。',ariaSearch:'检索干员',placeholder:'搜索干员代号或编号',ariaSel:'选择干员',randAct:'arknights-random',randLbl:'随机寻访',pickLbl:'指名寻访'}
      ];
      for(const spec of poolSpecs){
        const pool=available(b,spec.key),disabled=issue||finance.money<spec.cost||!pool.length?' disabled':'';
        html+='<section class="data-card '+spec.cls+'" data-pool="'+spec.key+'">'+
          '<div class="card-head"><div class="card-title">'+spec.title+'</div>'+renderPriceCapsule(100,spec.cost,' 金/次')+'</div>'+
          '<div class="card-muted-text">'+spec.desc+'</div>'+
          '<div class="journey-fields"><input type="search" data-recruit-search aria-label="'+spec.ariaSearch+'" placeholder="'+spec.placeholder+'"><select aria-label="'+spec.ariaSel+'"><option value="">选择人选 · '+pool.length+' 位</option>'+
          pool.map(p=>{const label=spec.key==='ship'?(p.name+(p.alias?'（'+p.alias+'）':'')+' · '+(p.nation||'')+(p.hull||'')):p.name;const search=spec.key==='ship'?[p.name,p.alias||'',p.nation||'',p.hull||'',p.id].filter(Boolean).join(' '):(p.name+' '+p.id);return '<option value="'+esc(p.id)+'" data-search="'+esc(search)+'">'+esc(label)+'</option>';}).join('')+'</select></div>'+
          '<div class="badge-row"><button type="button" class="strat-btn" data-strat-action="'+spec.randAct+'"'+disabled+'>'+spec.randLbl+'</button>'+
          '<button type="button" class="strat-btn is-primary" data-strat-action="choose-recruit"'+disabled+'>'+spec.pickLbl+'</button></div></section>';
      }
      html+='</div>';
      const p=uiState.lastPull;
      if(p && b.characters.some(c=>c.姓名===p.picked.name && cleanStr(c.过往经历).includes(p.record))){
        const quote=p.picked.quote, name=p.picked.name;
        const introRole=p.doll?'格里芬派遣的军事顾问':(p.operator?'应召前来的泰拉干员':'响应抽卡的舰娘');
        const roleBadge=p.doll?'战术人形':(p.operator?'泰拉干员':((p.picked.nation?p.picked.nation+' · ':'')+p.picked.hull));
        const draft='在'+p.location+'，'+introRole+name+'已经抵达。'+(quote?'她说：「'+quote+'」':'')+'我上前致意。';
        html+='<section class="data-card strat-pull-result"><div class="card-head"><div class="card-title">'+SPARK_ICON_SVG+' '+esc(name)+'</div><span class="hmi-badge gold">'+esc(roleBadge)+'</span></div>'+
          (quote?'<div class="strat-pull-quote">「'+esc(quote)+'」</div>':'')+'<div class="card-muted-text">'+esc(p.location)+' · 实付 '+p.cost+' 金</div><div class="badge-row">'+
          '<button type="button" class="strat-btn" data-action="fill-input" data-label="初见" data-text="'+esc(draft)+'">填入初见开场</button><button type="button" class="action-pill-btn" data-action="jump-tab" data-group="people" data-sub="people_chars">查看人物档案</button></div></section>';
      }
      html+='<div class="panel-section-title"><span>誓约名册</span><span class="section-meta">同行、任职与婚约分别记载</span></div>';
      const roster=oathRoster(b);
      if(!roster.length) html+='<div class="card-muted-text">双方在故事中明确应允后，才可在此逐人登记。舰娘佩戴誓约之戒，人形获得誓约烙印。</div>';
      for(const o of roster){
        html+='<div class="data-card"><div class="card-head"><div class="card-title">'+esc(o.name)+' · '+esc(o.status)+'</div>';
        if(['双方应允','双方解约'].includes(o.status)) html+='<button type="button" class="strat-btn" data-strat-action="record-oath" data-name="'+esc(o.name)+'">'+(o.status==='双方应允'?'登记誓约':'登记解除')+'</button>';
        html+='</div>'+(o.guard?'婚舰 · 可申请编练初阶誓约卫队，不自动授兵。':o.present&&o.doll?'誓约烙印 · 不作婚舰凭证。':'')+'</div>';
      }
      const known=b.characters.filter(c=>/【原型：[^】]+】/.test(c.过往经历)||HOLY_BUILD_POOL.some(h=>c.姓名===h.name));
      if(known.length) html+='<div class="panel-section-title"><span>已建档</span></div><div class="badge-row">'+known.map(c=>'<span class="hmi-badge">'+esc(c.姓名)+'</span>').join('')+'</div>';
      return html;
    }

    function renderManorBuilderPanel(snapshot) {
      const h=residence(snapshot), rows=snapshot.byKey.facilities;
      if(!h.cap) return '';
      const slot=Array.from({length:h.cap},(_,i)=>i+1).find(n=>!rows.some(r=>+r.外位===n));
      return '<div class="panel-section-title"><span>'+esc(h.label)+' · 建造名录</span><span class="section-meta">'+(slot?'新建使用外位 '+slot:'外位已满')+'</span></div><div class="grid-2">'+h.catalog.map(def=>{
        const row=rows.find(f=>findFacilityDef(f.设施名)===def), reason=h.reason(def,row);
        const cost=orderQuote(snapshot,def,1,1).cost;
        return '<article class="data-card"><div class="card-head"><b>'+esc(def.name)+'</b><span>'+esc(row?row.设施状态+' · '+row.等级+'级':reason?'未开放':cost+' 金')+'</span></div><div class="card-muted-text">'+esc(def.effect)+'</div>'+
          (reason?'<div class="card-sub">'+esc(reason)+'</div>':'')+
          (row||slot?'<button type="button" class="action-pill-btn" data-action="select-manor-node" data-facility="'+def.id+'" data-node="slot:'+(row?+row.外位:slot)+'">'+(row?'查看工单':'查看详情')+'</button>':'')+'</article>';
      }).join('')+'</div>';
    }

    function renderMercenaryBoard(snapshot) {
      var finance = getHeroFinance(snapshot);
      const loc=currentRegion(snapshot)||'地点待核';

      var html = '<div class="panel-section-title" style="margin-top:14px;"><span>雇佣兵与短期赏金差事</span><span class="section-meta">当前金币 ' + finance.money + ' · ' + esc(loc) + '</span></div>';
      html += '<div class="grid-2">';
      for (var i = 0; i < MERCENARY_BOUNTIES.length; i += 1) {
        var b = MERCENARY_BOUNTIES[i];
        var diffCls = b.difficulty === '高' ? 'dang' : (b.difficulty === '中' ? 'norm' : 'good');
        html += '<div class="data-card port-left">';
        html += '<div class="card-head"><div><div class="card-title">' + esc(b.name) + '</div><div class="card-sub">' + esc(b.patron) + ' · ' + esc(b.terrain) + '</div></div>' +
          '<div class="badge-row"><span class="hmi-badge ' + diffCls + '">险度 ' + esc(b.difficulty) + '</span><span class="hmi-badge gold">' + COIN_ICON_SVG + ' +' + b.reward + ' 金</span></div></div>';
        html += '<div class="card-muted-text" style="margin:4px 0 8px;">' + esc(b.terms) + '</div>';
        html += '<div class="badge-row">';
        html += '<button type="button" class="strat-btn" data-strat-action="accept-bounty" data-bounty="' + esc(b.id) + '">签单承接</button>';
        if (b.canBattle && snapshot.byKey.contracts.some(c=>c.委托名===b.name && c.进度==='进行中') && global.HmiBattleModule && typeof global.HmiBattleModule.open === 'function') {
          html += '<button type="button" class="strat-btn is-primary" data-strat-action="battle-bounty" data-bounty="' + esc(b.id) + '">⚔ 出战取证</button>';
        }
        html += '<button type="button" class="action-pill-btn" data-action="fill-input" data-label="洽谈差事" data-text="我前往' + esc(loc) + '向' + esc(b.patron) + '洽谈【' + esc(b.name) + '】（赏金 ' + b.reward + ' 金），商议出发时程与验收凭据。">洽谈差事</button>';
        html += '</div></div>';
      }
      html += '</div>';
      return html;
    }

    function handleAction(actionEl) {
      if (uiState.busy) return;
      var act = actionEl.getAttribute('data-strat-action');
      if (!act) return;
      var api = hostApi.getApi ? hostApi.getApi() : null;
      var snap = hostApi.getLatestSnapshot ? hostApi.getLatestSnapshot() : null;
      if (!snap) return;

      if (act === 'toggle-recruit') {
        uiState.recruitOpen = !uiState.recruitOpen;
        if (hostApi.rerender) hostApi.rerender();
        return;
      }
      if (act === 'recruit-tab') {
        uiState.recruitFilter = actionEl.getAttribute('data-val') || 'common';
        if (hostApi.rerender) hostApi.rerender();
        return;
      }
      if (act === 'open-skirmish') {
        if (global.HmiBattleModule && typeof global.HmiBattleModule.open === 'function') {
          var sc = snap.byKey.scene && snap.byKey.scene[0];
          global.HmiBattleModule.open({
            enemyName: '边镇游骑演武队',
            terrain: '平原',
            tier: 'mid',
            reward: 0,
            location: (sc && cleanStr(sc['次要地区'])) || '校场',
            source: 'skirmish'
          });
        }
        return;
      }
      if (act === 'battle-bounty') {
        var bid = actionEl.getAttribute('data-bounty');
        var bJob = MERCENARY_BOUNTIES.filter(function (x) { return x.id === bid; })[0];
        const deal=snap.byKey.contracts.find(c=>c.委托名===bJob?.name && c.进度==='进行中');
        if(!deal) return hostApi.showToast('请先承接这份差事。','warn');
        if (bJob && global.HmiBattleModule && typeof global.HmiBattleModule.open === 'function') {
          const location=currentRegion(snap);
          if(!location) return hostApi.showToast('请先核对当前场景和交战地点。','warn');
          global.HmiBattleModule.open({
            enemyName: bJob.enemyName || bJob.name,
            terrain: bJob.terrain || '平原',
            tier: bJob.enemyTier || 'mid',
            reward: bJob.reward,
            bountyName: bJob.name, dealCode:deal.委托号,
            location,
            source: 'bounty'
          });
        }
        return;
      }

      uiState.busy = true;
      var task = null;
      if (act === 'appease-domain') {
        task = governDomain(api, snap, hostApi, actionEl.getAttribute('data-row'), 'appease');
      } else if (act === 'pacify-domain') {
        task = governDomain(api, snap, hostApi, actionEl.getAttribute('data-row'), 'pacify');
      } else if (['build-facility','upgrade-facility','accept-facility','build-court','accept-court'].includes(act)) {
        const card=actionEl.closest('.data-card, .manor-work-scope');
        const field=n=>card?card.querySelector('[name="'+n+'"]'):null;
        const action=act.endsWith('-court')?courtOrder:buildOrUpgradeFacility;
        task=action(api,snap,hostApi,{branch:field('branch')?.value,facilityId:actionEl.dataset.facility,slotNo:actionEl.dataset.slot,accept:act.startsWith('accept-'),confirmed:!!(field('confirm')&&field('confirm').checked),foreman:field('foreman')?.value,materials:field('materials')?.value,days:field('days')?.value});
      } else if (act === 'upgrade-domain') {
        task = upgradeDomainScale(api, snap, hostApi, actionEl.getAttribute('data-row'));
      } else if (act === 'recruit-unit') {
        task = recruitOrExpandRegiment(api, snap, hostApi, actionEl.getAttribute('data-unit'));
      } else if (act === 'cycle-status') {
        task = cycleRegimentStatus(api, snap, hostApi, actionEl.getAttribute('data-row'));
      } else if (act === 'settle-contract') {
        task = settleContract(api, snap, hostApi, actionEl.getAttribute('data-row'));
      } else if (act === 'accept-bounty') {
        task = acceptMercenaryJob(api, snap, hostApi, actionEl.getAttribute('data-bounty'));
      } else if (act==='complete-skills') {
        task=completeSkills(api,snap,hostApi);
      } else if (act==='record-oath') {
        task=recordOath(api,snap,hostApi,actionEl.dataset.name);
      } else if (['holy-build-single','griffin-random','arknights-random','choose-recruit'].includes(act)) {
        const panel=actionEl.closest('[data-pool]');
        const choice={pool:panel.dataset.pool};
        if(act==='choose-recruit') choice.id=panel.querySelector('select').value;
        task=performHolyBuildSingle(api,snap,hostApi,Math.random,choice);
      }

      if (!task) { uiState.busy = false; return; }

      task.then(function (res) {
        uiState.busy = false;
        if (res && res.picked) uiState.lastPull = res;
        var msg = (res && res.message) || '';
        if (typeof hostApi.showToast === 'function') {
          uiState.lastNotice = '';
          if (msg) hostApi.showToast(msg, res && res.ok ? 'ok' : 'warn');
        } else {
          uiState.lastNotice = msg;
        }
        if (hostApi.rerender) hostApi.rerender();
      }).catch(function (err) {
        uiState.busy = false;
        var errMsg = '执行失败：' + String((err && err.message) || err);
        if (typeof hostApi.showToast === 'function') {
          uiState.lastNotice = '';
          hostApi.showToast(errMsg, 'warn');
        } else {
          uiState.lastNotice = errMsg;
        }
        if (hostApi.rerender) hostApi.rerender();
      });
    }

    var groupDef = {
      id: 'strategy',
      label: '军政·抽卡',
      icon: '<svg class="nav-btn-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>',
      items: [
        { id: 'strat_domain', label: '领地与税账' },
        { id: 'strat_army',   label: '常备军籍' },
        { id: 'strat_gacha',  label: '抽卡·格里芬·寻访' }
      ],
      render: function (snapshot, subId) {
        if (subId === 'strat_army') return renderArmy(snapshot);
        if (subId === 'strat_gacha') return renderHolyBuild(snapshot);
        return renderDomainTax(snapshot);
      }
    };

    hostApi.registerTabGroup(groupDef);
    if (typeof hostApi.registerCampAddon === 'function') {
      hostApi.registerCampAddon(renderManorBuilderPanel);
    }
    if (typeof hostApi.registerContractAddon === 'function') {
      hostApi.registerContractAddon(renderMercenaryBoard);
    }
    if (typeof hostApi.registerActionHandler === 'function') {
      hostApi.registerActionHandler(handleAction);
    }

    return {
      uiState: uiState,
      handleAction: handleAction,
      renderManorBuilderPanel: renderManorBuilderPanel,
      renderMercenaryBoard: renderMercenaryBoard
    };
  }

  var engine = {
    version: '2.1.0',
    SIX_STATS: SIX_STATS,
    SIX_STAT_BASE: SIX_STAT_BASE,
    SIX_STAT_MAX: SIX_STAT_MAX,
    SIX_STAT_ICONS: SIX_STAT_ICONS,
    SCALE_TIERS: SCALE_TIERS,
    FACILITY_CATALOG, COURT, residence, courtOrder, orderQuote, regimentCost, domainBenefits, checkBonus,
    autoAcceptDueProjects, autoSettleContractRow,
    REGIMENT_CATALOG: REGIMENT_CATALOG,
    MERCENARY_BOUNTIES: MERCENARY_BOUNTIES,
    HOLY_BUILD_COST: HOLY_BUILD_COST,
    HOLY_BUILD_POOL: HOLY_BUILD_POOL,
    GRIFFIN_POOL, ARKNIGHTS_POOL, resolveCheck, commit, writeIssue, ledgerIssue, getHeroFinance, moneyChange, completeSkills, recordOath, oathRoster,
    getHeroSixStats: getHeroSixStats,
    computeSixStatEffects: computeSixStatEffects,
    formatSixStatEffect: formatSixStatEffect,
    renderStatChip: renderStatChip,
    renderPriceCapsule: renderPriceCapsule,
    renderUnitProfileBadges: renderUnitProfileBadges,
    parseUnitProfile: parseUnitProfile,
    findFacilityDef: findFacilityDef,
    outerSlotCapacity: outerSlotCapacity,
    getFacilityDesc: getFacilityDesc,
    findRegimentDef: findRegimentDef,
    canRecruitRegiment: canRecruitRegiment,
    parseGoldFromText, collectibleGold, regimentIssue,
    domainUpgradeCost: domainUpgradeCost, expansionCost, available,
    facilityCost: facilityCost,
    computeFacilityTaxBonus: computeFacilityTaxBonus,
    computeMonthlyTax: computeMonthlyTax,
    getProsperityLabel: getProsperityLabel,
    describeCitySentiment: describeCitySentiment,
    extractGameDate: extractGameDate,
    extractGameMonth: extractGameMonth,
    formatGameMonth: formatGameMonth,
    formatGameDate: formatGameDate,
    governDomain: governDomain,
    buildOrUpgradeFacility: buildOrUpgradeFacility,
    upgradeDomainScale: upgradeDomainScale,
    recruitOrExpandRegiment: recruitOrExpandRegiment,
    cycleRegimentStatus: cycleRegimentStatus,
    settleContract: settleContract,
    acceptMercenaryJob: acceptMercenaryJob,
    performHolyBuildSingle: performHolyBuildSingle,
    attach: attach
  };

  global.HmiStrategyEngine = engine;
  if (typeof module !== 'undefined' && module.exports) module.exports = engine;
})(typeof window !== 'undefined' ? window : globalThis);

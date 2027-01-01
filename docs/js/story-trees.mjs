// 867 特殊舰娘多线任务树（以张长春「西北有孤忠」任务树为统一标准）。
// 张长春线直接复用 hexi-story.mjs，保证单源一致；其余 17 位按模组大工程、故事循环与开局/传记事件逐一建树。
import {
  cities as hexiCities,
  hexi,
  routes as hexiRoutes,
  suye,
  nodes as hexiNodes,
  cityState as hexiCityState,
} from './hexi-story.mjs?v=bf7a177f';

const MOD = '2973143830';
const cg = (path) => ({ mod: MOD, path });

// 全部涉及到的 115 正式据点名称映射（与 standalone/content/assets.json 严格一致）
export const STORY_CITIES = {
  ...hexiCities,
  bari: '巴里',
  palermo: '巴勒莫',
  libtripoli: '的黎波里',
  piran: '皮兰',
  venezia: '威尼斯',
  milano: '米兰',
  genoa: '热那亚',
  roma: '罗马',
  ghazza: '加沙',
  jerusalem: '耶路撒冷',
  makka: '麦加',
  muscat: '麻实吉',
  aden: '亚丁',
  damascus: '大马士革',
  halab: '阿勒颇',
  raqqa: '拉卡',
  baghdad: '巴格达',
  isfahan: '伊斯法罕',
  rayy: '雷伊',
  tabriz: '大不里士',
  hormuz: '霍尔木兹',
  basra: '巴士拉',
  mosul: '摩苏尔',
  merv: '木鹿',
  herat: '赫拉特',
  kyo: '平安京',
  hakata: '博多',
  dagon: '大光',
  pagan: '蒲甘',
  thang_long: '升龙',
  nanhai: '广州',
  changan: '长安',
  luoyang: '洛阳',
  exeter: '埃克塞特',
  bristol: '布里斯托尔',
  dublin: '都柏林',
  london: '伦敦',
  york: '约克',
  antiocheia: '安条克',
  ankyra: '安卡拉',
  hamburg: '汉堡',
  cologne: '科隆',
  praha: '布拉格',
  aachen: '亚琛',
  vienna: '维也纳',
  lingwu: '灵武',
  taiyuan: '太原',
  changsha: '长沙',
  jinjiang: '晋江',
  qiantang: '钱塘',
  nanchang: '南昌',
  huating: '魔都·华亭',
  anuradhapura: '楞迦',
  calicut: '古里',
  'kyzyl-su': '克孜勒苏',
  bukhara: '布哈拉',
  samarkand: '撒马尔罕',
  kiev: '基辅',
};

function parseGameDays(save) {
  const raw = String(save?.tables?.global?.[0]?.当前时间 || '');
  const m = /(\d{3,4})-(\d{2})-(\d{2})/.exec(raw);
  if (!m) return 0;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const cur = Date.UTC(y, mo - 1, d);
  const base = Date.UTC(867, 0, 1);
  return Math.max(0, Math.round((cur - base) / 86400000));
}

function totalSquads(save) {
  return (save?.tables?.regiments || []).reduce((sum, r) => sum + (Number(r.队数) || 0), 0);
}

function makeOwnerMap(strongholds) {
  return new Map((strongholds || []).map((s) => [s.据点编号, s.直属领主]));
}

function hasShipgirlOwner(lord) {
  return String(lord || '').includes('〔hm_');
}

function matchesLordSet(owner, lordSet) {
  if (!owner || !lordSet) return false;
  if (lordSet.has(owner)) return true;
  const str = String(owner);
  const vassalIdx = str.indexOf('〔封臣·');
  if (vassalIdx > 0) {
    return lordSet.has(str.slice(0, vassalIdx).trim());
  }
  return false;
}

// 通用实控判定：仅认本舰娘名字/原型编号（及当且仅当本档主角即为该舰娘或其提督时的封臣）
function siteControlled(id, owners, lordSet, subjects, extraLordSets = []) {
  const code = 's_' + id;
  const owner = owners.get(code);
  if (matchesLordSet(owner, lordSet) || subjects.has(code)) return true;
  for (const extra of extraLordSets) {
    if (matchesLordSet(owner, extra)) return true;
  }
  return false;
}

const LORD_SETS = {
  changchun: new Set(['张长春〔hm_guiyi01〕', '张长春', '长春']),
  Z1: new Set(['蕾贝尔〔hm_nautikos01〕', 'Z1〔hm_nautikos01〕', 'Z1', '蕾贝尔', 'Z1 · 蕾贝尔']),
  Randolph: new Set(['伦道夫〔hm_yassin01〕', '伦道夫']),
  Hatsunatsu: new Set(['初夏〔hm_abumuslim11〕', '初夏']),
  Musashi: new Set(['武藏〔hm_musashi01〕', '武藏〔hm_wsg_Musashi〕', '武藏']),
  Taihou: new Set(['大凤〔hm_zheng01〕', '大凤']),
  lexington: new Set(['列克星敦〔hm_lexington01〕', '列克星敦']),
  renown: new Set(['声望〔hm_amoria01〕', '声望']),
  moltke: new Set(['毛奇〔hm_wsg_Moltke〕', '毛奇']),
  anshan: new Set(['鞍山〔hm_guiyi03〕', '朱邪鞍山〔hm_guiyi03〕', '朱邪鞍山', '鞍山']),
  akagi: new Set(['张赤城〔hm_guiyi02〕', '张赤城〔hm_wsg_Akagi〕', '赤城〔hm_guiyi02〕', '张赤城', '赤城']),
  royal_li01: new Set(['青霞〔hm_royal_li01〕', '李青霞〔hm_royal_li01〕', '李青霞', '青霞']),
  jin01: new Set(['金三藩〔hm_jin01〕', '金三藩〔hm_wsg_SanFrancisco〕', '金三藩']),
  G15: new Set(['初姬〔hm_neozeon_shi21〕', '初姬']),
  Haida: new Set(['海达人〔hm_steppe01〕', '海达人']),
  Odin: new Set(['奥丁〔hm_wsg_Odin〕', '奥丁']),
  mistOyodo: new Set(['大淀〔hm_wsg_mistOyodo〕', '大淀']),
  Impavido: new Set(['不惧〔hm_hadhabanid01〕', '不惧']),
};

export const STORY_TREES = [
  // ==================== 1. 张长春 · 西北有孤忠（复用 hexi-story.mjs 标准实现） ====================
  {
    id: 'changchun',
    group: 'major',
    lordKey: 'changchun',
    lordName: '张长春',
    title: '西北有孤忠',
    subtitle: '专属大工程 · 归义军与安西再征服',
    siteCode: 's_jinchang',
    ownerSet: LORD_SETS.changchun,
    storageLegacyPrefix: 'hmi_hexi_confirmed_v1:',
    layout: 'fork3-right2',
    root: hexi,
    routes: hexiRoutes,
    end: suye,
    nodes: hexiNodes,
    evaluate: (strongholds, ctx = {}) => hexiCityState(strongholds, ctx.vassals || []),
    sideNodes: [
      {
        id: 'chang_an_zhi_yuan',
        title: '长鞍之缘 · 沙陀客军来附',
        badge: '专属支线 · 封臣归附',
        summary: '实控河西五城（瓜州、敦煌、酒泉、张掖、武威）且灵武尚由朱邪鞍山镇守时，可借唐廷移镇之机邀鞍山携朔方重镇灵武入附麾下成为封臣。',
        event: {
          kicker: '西北有孤忠 · 长鞍之缘',
          title: '强援来袭 · 归义与朔方合流',
          paragraphs: [
            '在长春驱策于归义的战场时，在云和山的彼端，事情正慢慢起着变化。新晋崛起、刚被赐姓的李国昌陷入到了北地诸镇的敌视之中，女儿鞍山便担起了重任，接受了大同军的幕职。',
            '然而，借助唐廷移镇的机会，她轻松从神策军要到了监军名额，作为新任朔方节度使，正大光明地来到了归义军地界。她和长春很快就发展出了超越一般同僚的关系，现在，是时候携灵武全镇作为客军封臣，为长春攻取新地了。',
          ],
          confirmLabel: '这便是沙陀的天下强军吗？',
          cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_scenes/changchun_bookmark.dds' },
        },
      },
    ],
  },

  // ==================== 2. Z1 · 西部帝国再征服（z1_story） ====================
  {
    id: 'z1',
    group: 'major',
    lordKey: 'Z1',
    lordName: 'Z1',
    title: '西部帝国再征服',
    subtitle: '专属大工程 · 拉文纳总督区与最后罗马人',
    siteCode: 's_bari',
    ownerSet: LORD_SETS.Z1,
    layout: 'fork2-both2',
    root: {
      id: 'z1_bari',
      title: '解放巴里',
      sites: ['bari'],
      event: {
        kicker: '西部帝国再征服 · 阿普利亚起步',
        title: '拉文纳总督区再征服',
        quote: '拜占庭皇帝的旗袍金丝鸟，如今已经成为了阿普利亚将军，为了复兴西部帝国的残骸，一场再征服正在进行。',
        paragraphs: [
          '在伟大的查士丁尼时代，东罗马帝国曾经收复了亚平宁半岛，并将其置于帝国所委任的拉文纳总督区的统治之中。但随着阿瓦尔人和伦巴第人的逐渐推进，帝国失去了在达尔马提亚地区的所有大城市，这种统治开始崩盘。在愈演愈烈的圣像破坏运动中，帝国最终失去了拉文纳——这是帝国结束在亚平宁统治的标志。',
          '但是，伴随着旧的王朝解体，新的入侵者纷至沓来，Z1，一位受到希腊人皇帝庇护的异教徒冒险者，带着帝国的旗印，带领军队解放了巴里，并意图继续向北进军，她的目标显然是旧日的拉文纳总督区——这一冲击性的事件使得罗马城内的圣座十分惊恐，如果希腊皇帝的确想靠异教徒执行帝国再征服的妄想的话，那么圣彼得的坐堂恐怕在劫难逃！',
        ],
        confirmLabel: '战争开始了',
        cg: cg('gfx/interface/illustrations/event_scenes/Z1_bookmark.dds'),
      },
    },
    routes: [
      [
        {
          id: 'z1_palermo',
          title: '西西里再征服',
          sites: ['palermo'],
          event: {
            kicker: '西部帝国再征服 · 帝国双壁',
            title: '“双壁出击”',
            quote: '从卡拉布里亚驱逐巴里残党，接任阿普利亚都督，向西西里与克里特挺进。',
            paragraphs: [
              '一个与水手为姓的一文不名的微末小吏，靠着出众的容貌和鼓动能力纠集了一伙辅助军团，Z1抢在法兰克人之前攻下巴里，终结了穆斯林在巴里的统治，拜占庭帝国的势力范围在近百年来再一次扩张了。与此同时，尽管不被看好，旧阿莫利亚王朝的势力也重新盘踞在了安条克。',
              '因此，在巴西尔的授意下，他麾下最受宠爱的两位索米尼亚将官组成了一个新的攻守同盟，随着她们骑马经过君士坦丁堡的凯旋门，索米尼亚军团将立志在帝国的边缘闯出新的天下。由异教组织的军团将为帝国征讨东西方的敌人这件事本身便是巨大的新闻，克拉克斯顿的幽灵再度返回，可怖的记忆将再度唤醒敌人的记忆。然而，事情是否会如巴西尔愿望那样发展呢？',
            ],
            confirmLabel: '金银妖瞳和疾风之狼——',
            cg: cg('gfx/interface/illustrations/event_scenes/z1_story.dds'),
          },
        },
        {
          id: 'z1_libtripoli',
          title: '远征北非海道',
          sites: ['libtripoli'],
          event: {
            kicker: '西部帝国再征服 · 帝国凯旋',
            title: '帝国凯旋 · 的黎波里',
            quote: '向皇帝提议以克里特换取西西里，让贝利撒留看看我们的成绩！',
            paragraphs: [
              '贝利撒留远征开始的地方，的黎波里如今被我们新的远征军攻陷了。汪达尔人如今已经如黄沙般远去，但柏柏尔人的威胁还如鲠在喉，帝国军队总是在北非折戟，但这里同样也是小海狸的前辈们最后抵抗阿拉伯人的地方。',
              '在的黎波里这样的十字路口上，我们的军队将继续前进，让贝利撒留看看我们的成绩！',
            ],
            confirmLabel: '跨越地中海，重续帝国荣光',
            cg: cg('gfx/interface/illustrations/event_story/conquest_king_roma.dds'),
          },
        },
      ],
      [
        {
          id: 'z1_ravenna',
          title: '光复拉文纳总督区',
          sites: ['piran', 'venezia'],
          event: {
            kicker: '西部帝国再征服 · 亚得里亚北岸',
            title: '拉文纳总督区的再诞',
            quote: '在圣象破坏运动之前，位于西罗马帝国和东哥特王国旧都的拉文纳统帅着帝国在意大利的军队。',
            paragraphs: [
              '在伟大的查士丁尼时代，拜占庭帝国曾经收复了亚平宁半岛，并将其置于帝国所委任的拉文纳总督区的统治之中。但随着阿瓦尔人和伦巴第人的逐渐推进，帝国失去了在达尔马提亚地区的所有大城市，这种统治开始崩盘。在愈演愈烈的圣像破坏运动中，帝国最终失去了拉文纳——这是帝国结束在亚平宁统治的标志。',
              '但是，伴随着旧的王朝解体，新的入侵者纷至沓来，水手之女Z1，一位受到希腊人皇帝庇护的异教徒冒险者，带着帝国的旗印，从加洛林手中夺回了拉文纳，并且很快被委任为了新一任的拉文纳总督——这一冲击性的事件使得罗马城内的圣座十分惊恐，如果希腊皇帝的确想靠异教徒执行帝国再征服的妄想的话，那么圣彼得的坐堂恐怕在劫难逃！',
              '如今，帝国再度光复了旧日的总督区，这一次，我们每个人都发誓，不会再让命运从我们的手中溜走。',
            ],
            confirmLabel: '如果贝利撒留看到今天的我——',
            cg: cg('gfx/interface/illustrations/great_projects/hm_roman_restoration_veneto.dds'),
          },
        },
        {
          id: 'z1_lombardy',
          title: '平定北意诸城',
          sites: ['milano', 'genoa'],
          event: {
            kicker: '西部帝国再征服 · 伦巴第与利古里亚',
            title: '帝国凯旋 · 拨乱反正',
            quote: '光复萨莱诺与卡普阿，自亚得里亚海西进波河平原与热那亚港。',
            paragraphs: [
              '在旧日的屠杀场上，反抗者的残余们为她们升起了胜利的旗帜。西罗马昏聩而无能，她抛弃了自己的舰娘并屠杀了她们，制造了一年战争的惨案，也因此收获了灭亡！但是，我们的军团既然已经回归，那么现在就让一切拨乱反正吧！',
              '随着米兰与热那亚相继入籍帝国版图，加洛林王朝在亚平宁北部的锁链已被彻底斩断，通往永恒之城罗马的道路再无阻拦。',
            ],
            confirmLabel: '为光复总督区而战',
            cg: cg('gfx/interface/illustrations/event_story/hm_roman_restoration_italy.dds'),
          },
        },
      ],
    ],
    end: {
      id: 'z1_roma',
      title: '最后的罗马人',
      sites: ['roma'],
      event: {
        kicker: '西部帝国再征服 · 终幕',
        title: '最后的罗马人',
        quote: '为皇帝赢得荣誉，或者死在皇帝的怀中。',
        paragraphs: [
          '赛马场里人潮如织，全副武装的赛车正在奔驰，站在御席周围尊贵的房间，你望着正在演讲的皇帝，而他的宠臣穿着如同共治皇帝般华丽的紫袍，站在你的旁边。',
          '“从我们的敌人手中收复帝国以前的失地，并将它献给我们的皇帝。”那使臣开始讲述他的计划，“这应该是为你光宗耀祖的事情啊。”',
          '你不清楚自己的请愿究竟是以怎样的面目传达给皇帝的，你没有说话，在你的面前，你支持的车队一骑绝尘。“我听到昨天您给陛下的进言，并没有感到十分惊讶，你毕竟是帝国最卓越的米斯特将军了。想象一下，如果赛车场在今天暴动，你是否也会做出那样果决的选择呢？”',
          '为皇帝服务的赛马娘们正在更衣，准备幕间的表演，你把手放在栏杆上，逐渐开始明白一些新的期许。“陛下决定选择你作为他的贝利撒留，旧帝国的废墟已经是一片荒野，变幻莫测。”他拍了拍你的肩膀，“如果你置身其中，也许也会产生什么图谋不轨的想法，也说不定呢。”',
        ],
        confirmLabel: '我将接下帝国的亡魂。',
        cg: cg('gfx/interface/illustrations/great_projects/hm_roman_restoration_roma.dds'),
      },
    },
  },

  // ==================== 3. 伦道夫 · 从河到海，终得自由（randolph_story） ====================
  {
    id: 'randolph',
    group: 'major',
    lordKey: 'Randolph',
    lordName: '伦道夫',
    title: '从河到海，终得自由',
    subtitle: '专属大工程 · 加沙起义与新月之弧',
    siteCode: 's_ghazza',
    ownerSet: LORD_SETS.Randolph,
    layout: 'fork2-both2',
    root: {
      id: 'rand_jerusalem',
      title: '从河到海！',
      sites: ['ghazza', 'jerusalem'],
      event: {
        kicker: '从河到海，终得自由 · 加沙夜战',
        title: '阿巴斯霸权崩溃 · 重归乐土',
        quote: '阿克萨的洪水啊，吞没我的敌人，除你以外，我没有别的敌人。',
        paragraphs: [
          '阿巴斯帝国的崩溃现在看来已经无可阻止了，当加沙地区的游牧民聚众造反，而哈里发军队悍然镇压的时候，许多人会认为这只是近东地区又一场例行杀戮罢了，然而，围城两年有余却寸功未立的哈里发军队突然崩溃了。薇德尔军队如风中的蒲公英一般，已经攻入了圣墓教堂，其领袖伦道夫已经宣称，要将阿巴斯王朝从海岸的每一处地方驱逐出去。随着阿巴斯紧急调动新的军队，一场新的血战即将开始。',
          '耶路撒冷和应许之地现已处于索米尼亚人的治下，建立一个全新统一的多民族国家的时机已经成熟，这个国家以典籍中耶路撒冷之地的原本名字命名，名为迦南。亚伯拉罕的分裂和创伤最终需要亚伯拉罕的子嗣自己来弥合，愿这个新王国为这片区域开创一个和平繁荣的新纪元。',
        ],
        confirmLabel: '以乐土之名！',
        cg: cg('gfx/interface/illustrations/great_projects/randolph_story.dds'),
      },
    },
    routes: [
      [
        {
          id: 'rand_makka',
          title: '为两圣城而战！',
          sites: ['makka'],
          event: {
            kicker: '从河到海，终得自由 · 终得自由！',
            title: '阿巴斯帝国崩溃',
            quote: '向约旦与外约旦进军，解放西奈与舍迈尔，直取麦加与麦地那两圣城。',
            paragraphs: [
              '随着整个阿拉伯地区，包括麦加、麦地那在内的两座圣城均被薇尔德派夺取，阿拉伯哈里发已经万策尽也，一直以来所维持的虚弱霸权彻底破碎，如今哈里发不再被视为全阿拉伯的霸主，而只是强力领主之一，很快，可能连强力之名也不会再留下了。',
            ],
            confirmLabel: '从河到海，获得自由！！！',
            cg: cg('gfx/interface/illustrations/event_story/create_hm_dar_al_islam.dds'),
          },
        },
        {
          id: 'rand_arabia',
          title: '解放阿曼与南疆',
          sites: ['muscat', 'aden'],
          event: {
            kicker: '从河到海，终得自由 · 阿拉伯海湾',
            title: '终得自由！',
            quote: '这次，一定要实现克拉克斯顿的梦想，不成功，便成仁！',
            paragraphs: [
              '自加沙地道出发的联军席卷半岛南北，麻实吉与亚丁的商港尽数易帜。哈里发在红海与波斯湾的航道与税关已经荡然无存，整个阿拉伯半岛终于挣脱了巴格达朝廷的铁腕。',
              '曾经被驱入加沙孤城的抵抗者们，如今在阿拉伯海的季风里升起旗帜，准备向北合围两河流域的最后堡垒。',
            ],
            confirmLabel: '面向巴格达与新月弧线',
            cg: cg('gfx/interface/illustrations/event_story/conquest_king_midle_east.dds'),
          },
        },
      ],
      [
        {
          id: 'rand_damascus',
          title: '大马士革必与天堂齐名',
          sites: ['damascus'],
          event: {
            kicker: '从河到海，终得自由 · 叙利亚光复',
            title: '大马士革必与天堂齐名',
            quote: '人间若有天堂，大马士革必在其中；天堂若在天上，大马士革必与之齐名。',
            paragraphs: [
              '当年，克拉克斯顿的军团败退于亚穆克河畔，索米尼亚人在叙利亚的往事，也渐渐只剩下流亡者的追忆。如今，从加沙地道中走出的旗帜，终于飘扬在大马士革上空。',
              '我们曾在黑暗中传递书信，在围城中等待援军，在每一次搜捕后清点失去的同伴。今天，叙利亚已在我们的掌握之中。先辈未能守住的土地，将见证我们建立怎样的未来。',
            ],
            confirmLabel: '克拉克斯顿，愿你看见今日。',
            cg: cg('gfx/interface/illustrations/event_story/hm_roman_restoration_middle_east.dds'),
          },
        },
        {
          id: 'rand_syria',
          title: '为持久自由而战',
          sites: ['halab', 'raqqa'],
          event: {
            kicker: '从河到海，终得自由 · 幼发拉底河畔',
            title: '扫清叙利亚北境',
            quote: '从阿勒颇的石堡到幼发拉底河畔的拉卡，黎凡特与两河的通道已经洞开。',
            paragraphs: [
              '阿勒颇与拉卡相继归入抵抗之弧的版图，阿巴斯王朝通往叙利亚与安纳托利亚的军驿被彻底切断。在幼发拉底河的对岸，波斯高原的烽火正遥相呼应，与哈马丹埃米拉初夏会师的时刻已经近在咫尺。',
            ],
            confirmLabel: '向两河进发',
            cg: cg('gfx/interface/illustrations/districts/hm_middle_east_civic.dds'),
          },
        },
      ],
    ],
    end: {
      id: 'rand_arc',
      title: '新月之弧的会师',
      sites: ['baghdad'],
      allyOwnerSets: [LORD_SETS.Hatsunatsu],
      targetHint: '伦道夫或初夏实控巴格达',
      event: {
        kicker: '从河到海，终得自由 · 终幕联动',
        title: '新月之弧的会师',
        quote: '补完爱与胜利的新月弧线。',
        paragraphs: [
          '随着阿拉伯帝国的崩溃，为了终结哈里发霸权而结成的新月弧线如今也终于获得完胜。在合适的时候，两位挚友在清真寺的大广场前彼此拥吻，共享胜利的时光。',
        ],
        confirmLabel: '我见到，要得到！',
        cg: cg('gfx/interface/illustrations/event_story/resistance_arc_win.dds'),
      },
    },
  },

  // ==================== 4. 初夏 · 光复波斯（hatsunatsu_story） ====================
  {
    id: 'hatsunatsu',
    group: 'major',
    lordKey: 'Hatsunatsu',
    lordName: '初夏',
    title: '光复波斯',
    subtitle: '专属大工程 · 埃兰沙赫尔与新月之弧',
    siteCode: 's_isfahan',
    ownerSet: LORD_SETS.Hatsunatsu,
    layout: 'fork3-left2',
    root: {
      id: 'hs_isfahan',
      title: '巩固哈马丹',
      sites: ['isfahan'],
      event: {
        kicker: '光复波斯 · 伊斯法罕大起义',
        title: '保卫革命的果实',
        quote: '逝者不死，必将再起，其势更烈。',
        paragraphs: [
          '终于，巴格达的税官，腐败的哈里发的随从，腐臭的伊斯玛仪派教士，嚣张跋扈的突厥军官，都被从革命后的土地上驱逐了。',
          '曾几何时，波斯人期盼新的王朝能为他们带来自由与繁荣，希望波斯人加入巴格达朝廷为和平献出努力，然而这一切都被背叛了！背叛了先知的哈里发不配继承者之名，他们唯一听得懂的语言，只能是刀剑。为了保卫我们的世界，全新的埃兰沙赫尔卫队将集结在我们周围，这一切都是为了阿巴斯革命的最终胜利！',
        ],
        confirmLabel: '以艾布·穆斯林之名！',
        cg: cg('gfx/interface/illustrations/great_projects/hatsunatsu_story.dds'),
      },
    },
    routes: [
      [
        {
          id: 'hs_rayy',
          title: '光复雷伊与陀拔斯单',
          sites: ['rayy'],
          event: {
            kicker: '光复波斯 · 伊朗高原北麓',
            title: '追击残敌 · 重夺雷伊',
            quote: '在惊天动地的伊斯法罕大起义中，初夏手持艾布·穆斯林的旗帜登上总督府邸。',
            paragraphs: [
              '自巩固哈马丹、追击残敌以来，埃兰沙赫尔卫队的赤黑旗帜翻越扎格罗斯与厄尔布尔士山麓，直抵丝路重镇雷伊与里海南岸的陀拔斯单。曾经盘踞于此的突厥军官与哈里发税吏仓皇西逃，波斯高原的北大门已尽入掌握。',
            ],
            confirmLabel: '重燃呼罗珊的革命之火',
            cg: cg('gfx/interface/illustrations/event_scenes/Hatsunatsu_bookmark.dds'),
          },
        },
        {
          id: 'hs_persia',
          title: '宣告新波斯的降临',
          sites: ['tabriz', 'hormuz'],
          event: {
            kicker: '光复波斯 · 伊朗一统',
            title: '狮月重开波斯天',
            quote: '光复克尔曼沙阿、胡齐斯坦、法尔斯与陀拔斯单，宣告新波斯的降临。',
            paragraphs: [
              '尽管哈里发最开始只是面对哈马丹的什叶派暴动，但伴随着强大的无所畏惧之剑的扩张，在佐勒菲卡尔的指挥下，更多更强的波斯军队征服了曾经为阿拉伯人和突厥人玷污的波斯城市。在令人目眩的快速发展后，初夏已经就任新的波斯君王，一个崭新的、波斯人所控制的、并非向阿拉伯帝国效忠的波斯王国出现了。',
            ],
            confirmLabel: '这好像意味着阿巴斯王朝的终结，绝对是的！',
            cg: cg('gfx/interface/illustrations/event_scenes/rebuild_province_persian.dds'),
          },
        },
      ],
      [
        {
          id: 'hs_basra',
          title: '光复巴士拉与库法',
          sites: ['basra'],
          event: {
            kicker: '光复波斯 · 两河南门',
            title: '进军两河流域',
            quote: '光复库法、巴士拉与瓦西特，兵锋直指萨迈拉与巴格达。',
            paragraphs: [
              '埃兰沙赫尔卫队越过胡齐斯坦的河网，拿下波斯湾咽喉巴士拉。如果百年前的阿巴斯革命可以缔造阿巴斯的王朝，那么现在她大可以再来一次——这一次，一定要实现旧日的理想，不成功，便成仁！',
            ],
            confirmLabel: '直取巴格达',
            cg: cg('gfx/interface/illustrations/event_story/hm_roman_restoration_persian.dds'),
          },
        },
        {
          id: 'hs_baghdad',
          title: '自伊拉克驱逐哈里发！',
          sites: ['baghdad', 'mosul'],
          event: {
            kicker: '光复波斯 · 泰西封旧地',
            title: '阿巴斯帝国崩溃',
            quote: '光复巴格达与萨迈拉，将曼苏尔的后代逐出两河流域。',
            paragraphs: [
              '取代泰西封的城市巴格达与北两河重镇摩苏尔相继陷落，阿拉伯哈里发已经万策尽也，一直以来所维持的虚弱霸权彻底破碎。如今哈里发不再被视为全阿拉伯的霸主，而只是强力领主之一，很快，可能连强力之名也不会再留下了。',
              '曾几何时，艾布·穆斯林在怛罗斯战场上抱回一个女婴的时候，不会想到，她的后嗣们将会让曼苏尔的后代付出怎样的代价。',
            ],
            confirmLabel: '从河到海，获得自由！！！',
            cg: cg('gfx/interface/illustrations/event_story/create_hm_dar_al_islam.dds'),
          },
        },
      ],
      [
        {
          id: 'hs_merv',
          title: '降服塔希尔王朝',
          sites: ['merv'],
          event: {
            kicker: '光复波斯 · 呼罗珊故地',
            title: '重归木鹿',
            quote: '呼罗珊人相信，艾布·穆斯林并未死去，他还会再度带领人民推翻压迫。',
            paragraphs: [
              '百年前艾布·穆斯林正是在呼罗珊的木鹿高举黑旗。如今埃兰沙赫尔卫队重返木鹿绿洲，塔希尔王朝的残余藩镇望风归附，东伊朗的丝路与马场再度汇聚于波斯新君的旌旗之下。',
            ],
            confirmLabel: '东定呼罗珊',
            cg: cg('gfx/interface/illustrations/event_story/hm_military_parade_innovation_camels.dds'),
          },
        },
        {
          id: 'hs_herat',
          title: '荡平波斯诸军阀',
          sites: ['herat'],
          event: {
            kicker: '光复波斯 · 东疆收官',
            title: '降服萨法尔与诸军阀',
            quote: '降服塔希尔王朝与萨法尔王朝，荡平波斯诸军阀。',
            paragraphs: [
              '赫拉特的城门洞开，割据锡斯坦与东波斯的诸路军阀尽数俯首称臣。自底格里斯河至阿姆河畔，伊朗高原百年分裂的乱局终于在无所畏惧者的手中画上句号。',
            ],
            confirmLabel: '波斯万岁',
            cg: cg('gfx/interface/illustrations/event_story/conquest_king_midle_east.dds'),
          },
        },
      ],
    ],
    end: {
      id: 'hs_arc',
      title: '新月之弧的会师',
      sites: ['damascus', 'jerusalem'],
      allyOwnerSets: [LORD_SETS.Randolph],
      targetHint: '初夏或伦道夫实控大马士革、耶路撒冷',
      event: {
        kicker: '光复波斯 · 终幕联动',
        title: '新月之弧的会师',
        quote: '补完爱与胜利的新月弧线。',
        paragraphs: [
          '随着阿拉伯帝国的崩溃，为了终结哈里发霸权而结成的新月弧线如今也终于获得完胜。在合适的时候，两位挚友在清真寺的大广场前彼此拥吻，共享胜利的时光。',
        ],
        confirmLabel: '我见到，要得到！',
        cg: cg('gfx/interface/illustrations/event_story/resistance_arc_win.dds'),
      },
    },
  },

  // ==================== 5. 武藏 · 天皇御谋反（yumoufan + HMIN.0201-0207） ====================
  {
    id: 'musashi',
    group: 'major',
    lordKey: 'Musashi',
    lordName: '武藏',
    title: '天皇御谋反',
    subtitle: '专属大工程 · 隐岐追放、船上山勤王与光复平安京',
    siteCode: 's_kyo',
    ownerSet: LORD_SETS.Musashi,
    layout: 'fork2-both2',
    root: {
      id: 'ymf_01',
      title: '天皇追放',
      sites: [],
      badge: '御谋反 · 序幕',
      targetHint: '平安京由关白藤原良房掌政（或已由武藏光复）',
      check: ({ owners, lordSet, subjects }) => {
        const kyoOwner = owners.get('s_kyo') || '';
        return kyoOwner.includes('良房') || siteControlled('kyo', owners, lordSet, subjects);
      },
      event: {
        kicker: '御谋反 · HMIN.0201',
        title: '御谋反：天皇追放',
        quote: '由于我们的敌人在律令之中是如此强大，想在律令体系中挑战敌人是如此的困难，我们别无他法，只能举起了刀。',
        paragraphs: [
          '天皇武藏与藤原良房的对抗逐渐愈演愈烈，京城的真正控制者对武藏和朝廷的日渐强硬深感不安，于是藤原良房最终决定将武藏追放。尽管藤原良房尚未决定新天皇的人选，然而武藏已经踏上了去隐岐国之路，毫无疑问，随着天皇踏入隐岐守将看守的流放之岛，这场斗争似乎已经结束了。',
          '藤原良房当然也是这样想的，在例行的连歌会上，他骄傲地宣称：天下六十六国，一切尽在掌握！',
        ],
        confirmLabel: '尽在掌握，这可真好听！',
        cg: cg('gfx/interface/illustrations/event_scenes/mikado_oki.dds'),
      },
    },
    routes: [
      [
        {
          id: 'ymf_02',
          title: '新的支持者',
          sites: [],
          badge: '扩编 ≥ 2 队',
          targetHint: '武藏整备常备军达到 2 队，或实控博多/平安京',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (siteControlled('hakata', owners, lordSet, subjects) || siteControlled('kyo', owners, lordSet, subjects)) return true;
            return isSelf && totalSquads(save) >= 2;
          },
          event: {
            kicker: '御谋反 · HMIN.0202',
            title: '御谋反：新的支持者',
            quote: '支持天皇的密信正在六十六国间悄然流传。',
            paragraphs: [
              '天皇武藏已经被追放，然而地方上对关白藤原良房不满的公卿与武士们却向武藏集结，越来越多的地方豪族与在京公卿已经决定支持天皇，暗中筹措兵甲与舟楫。',
            ],
            confirmLabel: '很好！',
            cg: cg('gfx/interface/illustrations/great_projects/yumoufan.dds'),
          },
        },
        {
          id: 'ymf_03',
          title: '船上山上陆',
          sites: [],
          badge: '军备 ≥ 3 队',
          targetHint: '武藏常备军达到 3 队且已有随行重要角色，或实控博多/平安京',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (siteControlled('hakata', owners, lordSet, subjects) || siteControlled('kyo', owners, lordSet, subjects)) return true;
            return isSelf && totalSquads(save) >= 3 && (save?.tables?.characters || []).length >= 1;
          },
          event: {
            kicker: '御谋反 · HMIN.0203',
            title: '御谋反：上陆',
            quote: '自隐岐流放地偷渡而归，在伯耆船上山升起锦之御旗。',
            paragraphs: [
              '随着局势的变化，天皇武藏的效忠者开始了公开行动。在伯耆国，当地的恶党与公卿设法驱逐了伯耆国当地的领主，而天皇也从流放地偷渡，在航海商人的帮助下，辗转来到了伯耆，并在船上山登陆。',
              '显而易见的是，很快讨伐藤原良房的檄文就将从船上山飞向日本各地，一场新的变乱已经迫在眉睫。',
            ],
            confirmLabel: '很好！',
            cg: cg('gfx/interface/illustrations/event_scenes/yumoufan.dds'),
          },
        },
        {
          id: 'ymf_04',
          title: '下发朝敌令旨',
          sites: [],
          badge: '宣战或 ≥ 4 队',
          targetHint: '武藏常备军达到 4 队，或已向平安京宣战，或已实控平安京',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (siteControlled('kyo', owners, lordSet, subjects)) return true;
            return isSelf && (totalSquads(save) >= 4 || Boolean(save?.wars?.s_kyo));
          },
          event: {
            kicker: '御谋反 · HMIN.0204',
            title: '御谋反：朝敌令旨',
            quote: '下发讨伐朝敌的令旨，与当权者展开正面对决。',
            paragraphs: [
              '更多的指令将从船上山发出，天皇武藏的意志随着这些信件，在公卿与外交僧的奔走中传向六十六国。反对关白藤原良房的力量正在集结：河内郡的恶党、关东的坂东武士、公卿中文武双全的人才，大量的人马和物资正奔向伯耆船上山。',
              '权门完美无缺之月已经不复存在，一场天下分目之战即将开始。',
            ],
            confirmLabel: '与朝敌展开正面对决！',
            cg: cg('gfx/interface/illustrations/event_scenes/Nobunaga_Ambition.dds'),
          },
        },
      ],
      [
        {
          id: 'ymf_05',
          title: '非理法权天',
          sites: [],
          badge: '推进 ≥ 30 日',
          targetHint: '自 867 年元日推进满 30 日，或武藏实控博多/平安京',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (siteControlled('hakata', owners, lordSet, subjects) || siteControlled('kyo', owners, lordSet, subjects)) return true;
            return isSelf && parseGameDays(save) >= 30;
          },
          event: {
            kicker: '御谋反 · HMIN.0205',
            title: '御谋反：非理法权天',
            quote: '河内恶党领袖楠木正成率武士团前来勤王。',
            paragraphs: [
              '更多的战力正在向船上山集结，在河内郡被藤原良房污蔑为恶党的乡野武士领袖楠木正成前来勤王，并带来了楠木家勇敢而忠诚的武士团。作为战术大师，楠木正成曾经在千早城和赤坂城两次守城战中大败幕府军，她的加入毫无疑问将会振奋我军的士气。',
            ],
            confirmLabel: '残忍不胜道理，道理不胜法度，法度不胜权门，权门不胜天子！',
            cg: cg('gfx/interface/illustrations/event_scenes/vdv_samurai.dds'),
          },
        },
        {
          id: 'ymf_06',
          title: '新田军进击！',
          sites: [],
          badge: '推进 ≥ 90 日',
          targetHint: '推进满 90 日且常备军 ≥ 3 队，或武藏实控博多/平安京',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (siteControlled('hakata', owners, lordSet, subjects) || siteControlled('kyo', owners, lordSet, subjects)) return true;
            return isSelf && parseGameDays(save) >= 90 && totalSquads(save) >= 3;
          },
          event: {
            kicker: '御谋反 · HMIN.0206',
            title: '御谋反：新田军进击！',
            quote: '坂东新田庄领袖新田义贞率关东武士驰援。',
            paragraphs: [
              '更多的战力正在向船上山集结，坂东新田庄的领袖、为藤原良房所厌恶的在地武士新田义贞前来勤王，并带来了勇猛无双的关东武士。在见到她的时候你便觉得，她的气魄最适合领军攻破敌人的城堡，气势如虹地杀入京畿——这一定是某一世界线上确实发生过的事情吧。',
            ],
            confirmLabel: '关东武士，确实如此！',
            cg: cg('gfx/interface/illustrations/event_story/conquest_king_japonic.dds'),
          },
        },
        {
          id: 'ymf_07',
          title: '显家登场！',
          sites: [],
          badge: '推进 ≥ 150 日',
          targetHint: '推进满 150 日且常备军 ≥ 4 队，或武藏实控平安京',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (siteControlled('kyo', owners, lordSet, subjects)) return true;
            return isSelf && parseGameDays(save) >= 150 && totalSquads(save) >= 4;
          },
          event: {
            kicker: '御谋反 · HMIN.0207',
            title: '御谋反：显家登场！',
            quote: '陆奥名将北畠显家举风林火山之旗自奥州驰援。',
            paragraphs: [
              '更多的战力正在向船上山集结，在公卿家族中被称作高长恭再世、有“花将军”之美誉、为当权者所忌惮的名将北畠显家前来勤王，带着她的风林火山之旗帜自陆奥千里赶来勤王。',
            ],
            confirmLabel: '好，来为朕破阵！',
            cg: cg('gfx/interface/illustrations/event_scenes/vdv_samurai_end.dds'),
          },
        },
      ],
    ],
    end: {
      id: 'ymf_kyo',
      title: '圣上谋反 · 光复平安京',
      sites: ['kyo'],
      event: {
        kicker: '御谋反 · 建武中兴',
        title: '治天之君重临平安京',
        quote: '在平安时代的日本，一位正统的巫女舰娘终于成为了真正的治天之君。',
        paragraphs: [
          '船上山的锦之御旗终于插回了平安京大内里。关白与摄关家的律令枷锁在楠木、新田、北畠三路勤王军的合击下分崩离析，朝廷的大政重新回到樱瞳天皇武藏的掌中。',
          '京都的港区官署次第开张，六十六国的国司纷纷递上归顺文书。昔日在隐岐海风里磨砺的刀锋，如今为大和开创了全新的纪元。',
        ],
        confirmLabel: '天下六十六国，今日归于朕手！',
        cg: cg('gfx/interface/illustrations/event_story/conquest_king_japonic.dds'),
      },
    },
  },

  // ==================== 6. 大凤 · 第二红岸基地（story_hm_shencejun_invasion） ====================
  {
    id: 'taihou',
    group: 'major',
    lordKey: 'Taihou',
    lordName: '大凤',
    title: '第二红岸基地',
    subtitle: '专属故事循环 · 太阳广播、神策军入侵与宣告复国',
    siteCode: 's_dagon',
    ownerSet: LORD_SETS.Taihou,
    layout: 'fork2-both2',
    root: {
      id: 'rc_0084',
      title: '太阳升起的方向',
      sites: ['dagon'],
      event: {
        kicker: '第二红岸基地 · hm_bookmark.0084',
        title: '太阳升起的方向',
        quote: '第二红岸基地已经准备就绪，借太阳将信号传向远方。',
        paragraphs: [
          '从前，我在故纸堆里读到黄蜂率领舰队自登州远航的故事。那时我以为，只要沿着前人的航迹走下去，就能在大海的另一端找到我们的容身之地。可一场风暴将我们抛到了大光的海岸上。如今，我们终于在这里安顿下来。',
          '今天，第二红岸基地的负责人向我报告，金塔旁的发射设备已经准备就绪。借助太阳放大信号，我们便能向远方广播，一如当年离开故土时所期望的那样。只要我下达命令，也许明天就会有同胞知道，我们还活着。',
          '可是，神策军也在那片太阳升起的土地上。如果有人听见了我们的呼唤，我又怎能知道，最先回应我们的会是谁？',
        ],
        confirmLabel: '到底该不该按下发射按钮呢……',
        cg: cg('gfx/interface/illustrations/event_scenes/red_coast_0084.dds'),
      },
    },
    routes: [
      [
        {
          id: 'rc_broadcast',
          title: '第二次日出',
          sites: ['dagon'],
          badge: '推进 ≥ 15 日或建设施',
          targetHint: '大凤实控大光，且推进满 15 日或建成至少 1 处设施',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (!siteControlled('dagon', owners, lordSet, subjects)) return false;
            if (siteControlled('pagan', owners, lordSet, subjects)) return true;
            return isSelf && (parseGameDays(save) >= 15 || (save?.tables?.facilities || []).length >= 1);
          },
          event: {
            kicker: '第二红岸基地 · hm_shencejun.0009 / 0001',
            title: '第二次日出 · 传回的消息？',
            quote: '向太阳发送信号：让我们的声音传到远方！',
            paragraphs: [
              '第二红岸基地建成以来，我始终没有下达向太阳发射信号的命令。今天黎明，警卫匆匆赶来，报告基地的值班员擅自启动了发射设备。我赶到控制室时，她仍坐在操作台前，窗外太阳缓缓升起。“我们不能永远保持沉默。”她平静地说道，“当年，我们也曾在故土等待别人的消息。”',
              '在广播设备开始工作后不久，我们收到了远方友人的回应，一些米斯特藩镇似乎有所动摇，希望能够与我们胜利的事业一同会师。但是，剩下的则是一些不好的消息——有人传言，立志要捕杀所有逃亡主义者的神策军，要远渡重洋过来追击我们了。',
            ],
            confirmLabel: '但愿听到这个消息的，是我们的同胞。',
            cg: cg('gfx/interface/illustrations/districts/hm_natural_selection_atoll.dds'),
          },
        },
        {
          id: 'rc_crisis',
          title: '危机蔓延！',
          sites: ['dagon'],
          badge: '推进 ≥ 45 日或 ≥ 4 队',
          targetHint: '大凤实控大光，且推进满 45 日或常备军达到 4 队',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (!siteControlled('dagon', owners, lordSet, subjects)) return false;
            if (siteControlled('pagan', owners, lordSet, subjects)) return true;
            return isSelf && (parseGameDays(save) >= 45 || totalSquads(save) >= 4);
          },
          event: {
            kicker: '第二红岸基地 · hm_shencejun.0002 / 0003',
            title: '消息的证实 · 危机蔓延！',
            quote: '弱小不是生存的障碍，傲慢才是。',
            paragraphs: [
              '根据一位从南海被季风刮到大光的渔民的供述，一支舰队与他一同遭受了风浪，这很可能是神策军的舰队，不过，渔民提到，舰队似乎在大风暴里被吹得七零八落，远没有我们逃亡时从容。',
              '神策军即将来袭的消息在逃亡者中引发轩然大波，我们的海军舰队成为了失败主义者的温床。为了抑制事态的恶化，力主广播消息的军官们再度汇聚于大光，讨论眼下即将进攻的神策军舰队实力究竟如何。在进入会场前，您的秘书舰忧心忡忡地说着她的忠告：“弱小不是生存的障碍，傲慢才是。”',
            ],
            confirmLabel: '即便前路艰难，也要获得胜利',
            cg: cg('gfx/interface/illustrations/event_scenes/border_wars_messenger.dds'),
          },
        },
        {
          id: 'rc_beihai',
          title: '北海，前进四！',
          sites: ['dagon'],
          badge: '推进 ≥ 90 日或 ≥ 5 队',
          targetHint: '大凤实控大光，且推进满 90 日或常备军达到 5 队',
          check: ({ owners, lordSet, subjects, save, isSelf }) => {
            if (!siteControlled('dagon', owners, lordSet, subjects)) return false;
            if (siteControlled('pagan', owners, lordSet, subjects)) return true;
            return isSelf && (parseGameDays(save) >= 90 || totalSquads(save) >= 5);
          },
          event: {
            kicker: '第二红岸基地 · hm_shencejun.0004',
            title: '北海，前进四！',
            quote: '逃离是事实，但我没有背叛。',
            paragraphs: [
              '海边的浪花越来越大，当我们的舰队正在紧锣密鼓地为迎击神策军进行准备时，一则惊雷突然炸响：北海在战斗执勤时突然挟持了一支舰队，从战线上脱离，头也不回地往阿拉伯海湾方向奔去，没入夜色的海中。',
              '你翻看着卫兵呈报的信件，心情愈发烦躁：“逃离是事实，但我没有背叛。在这场战争中，我们必败。我只是想为索米尼亚人保存一艘战舰，为索米尼亚人在新世界中保留一粒种子、一个希望。”她居然是个伪装得很好的失败主义者！',
            ],
            confirmLabel: '没关系的，都一样。',
            cg: cg('gfx/interface/illustrations/districts/hm_hepu_harbor.dds'),
          },
        },
      ],
      [
        {
          id: 'rc_tang',
          title: '唐！ · 外海接战',
          sites: ['pagan'],
          event: {
            kicker: '第二红岸基地 · hm_shencejun.0005',
            title: '唐！',
            quote: '那艘船太大了，船侧刻着一个硕大无比的“唐”字。',
            paragraphs: [
              '神策军的先头舰队逼近大光外海时，丁仪在整理自己的仪容，你将与神策军进行第一次接触的光荣使命交给了她。在深色的夜空之中，她爬上了印度和中华造船技术混合而成的楼船。',
              '然而，接下来的事情无情地击碎了丁仪的想象：神策军的舰队慢慢出现在水天线下，一艘、两艘、五十艘、一百艘，紧接着，一艘巨大的钢铁战舰出现在视野之中，她有着比世上所有木船加起来还要巨大的甲板。丁仪望向副官：“那艘船叫什么？”副官张大了嘴巴，指了指船的侧边——那是一个硕大无比的“唐”字。',
              '准备截击的舰队还在继续向这片海域靠近，丁仪对着身后的舰队扬起了双手，但没有人能够看见了。',
            ],
            confirmLabel: '傻孩子们，快跑啊！',
            cg: cg('gfx/interface/illustrations/event_story/super_warship_crown_burman.dds'),
          },
        },
        {
          id: 'rc_doomsday',
          title: '逃亡主义者的末日',
          sites: ['thang_long'],
          event: {
            kicker: '第二红岸基地 · hm_shencejun.0007',
            title: '逃亡主义者的末日',
            quote: '经过四百天的危险航行，神策军第一舰队抵达大光外海。',
            paragraphs: [
              '当逃亡主义者们公开向本土召唤流亡者之后，中华帝国的愤怒如影随形。根据暴露的坐标，神策军第一舰队在经过四百天的危险航行后抵达了被称作第二红岸基地的索米尼亚据点岸边。',
              '此前负责在外海拦截的舰队几乎在一瞬间就被神策军旗舰“唐”号刮起的风暴淹没，无穷无尽的鬼面武士从那一眼望不到头的货舱中鱼贯而出，争夺每一寸土地。唯有夺回南洋与安南的岸基支点，才能扭转这场末日一般的战役。',
            ],
            confirmLabel: '末日一般的战役',
            cg: cg('gfx/interface/illustrations/event_story/conquest_king_south_east.dds'),
          },
        },
        {
          id: 'rc_victory',
          title: '击败日出入侵！',
          sites: ['nanhai'],
          event: {
            kicker: '第二红岸基地 · hm_shencejun.0008',
            title: '击败日出入侵！',
            quote: '历史上永远没有不败的军队。',
            paragraphs: [
              '在付出无数牺牲后，印度洋与南海的海水已经被染红。神策军坐拥着世界上最强大的舰队，使用着这个时代不存在的科技，自诩为盗火者们的领袖，能像碾死虫子一样碾死任何抵抗者。',
              '但是历史已经证明，永远没有不败的军队，即便她们能一瞬间消灭两千艘帆船，只要我们愿意抵抗，她们就仍然无法取得胜利。如今，神策军抛弃了她们的庞大母舰，将那艘航母留给了我们；随着广州港门洞开，我们终于做好了准备，回到我们曾经流亡的地方。',
            ],
            confirmLabel: '流亡者现在不再流亡！',
            cg: cg('gfx/interface/illustrations/districts/hm_warship_memorial.dds'),
          },
        },
      ],
    ],
    end: {
      id: 'rc_restore',
      title: '向太阳宣告复国',
      sites: ['changan'],
      acceptAnyShipgirl: true,
      targetHint: '大凤或任一舰娘势力实控长安',
      event: {
        kicker: '第二红岸基地 · hm_shencejun.0010 / 0011',
        title: '来自故土的回信 · 向太阳宣告复国',
        quote: '红岸剧情结束后，基地将变成向公众开放的天文台。',
        paragraphs: [
          '第二红岸基地的值班员将译好的电文送到我面前时，我一度以为她弄错了什么。天朝的军政大权如今竟已掌握在舰娘手中！雪风当年未能实现的夙愿，终于有人替她实现了。',
          '而今，发射设备再次转向太阳。这一次传向远方的，却不是求援的电文。故土已经收复，流亡的时代终于结束。无论那些散落在世界各地的同胞身在何处，愿她们都能听到这个消息。从今以后，红岸不必再守望归途。曾经承载流亡者希望的设备，将用来观测更加遥远的星空。',
        ],
        confirmLabel: '同胞们，我们回家了！',
        cg: cg('gfx/interface/illustrations/districts/hm_chinese_temple.dds'),
      },
    },
  },

  // ==================== 7-18. 其余 12 位 867 特殊舰娘故事线 ====================
  {
    id: 'lexington',
    group: 'minor',
    lordKey: 'lexington',
    lordName: '列克星敦',
    title: '威尔士的薪王',
    subtitle: '欧洲书签 · 开局事件与威尔士再征服',
    siteCode: 's_exeter',
    ownerSet: LORD_SETS.lexington,
    layout: 'linear',
    root: {
      id: 'lex_exeter',
      title: '列克星敦的崛起',
      sites: ['exeter'],
      event: {
        kicker: '威尔士的薪王 · hm_bookmark.0002',
        title: '列克星敦的崛起',
        quote: '一位盎格鲁-撒克逊索米尼亚人将会成为威尔士的薪王。',
        paragraphs: [
          '七王国的盟主威塞克斯国王埃塞尔沃夫有着好几位舰娘私生女。在维京人侵袭英格兰海岸线后，一些自称NEOFORCE的商人希望他能给欧洲大陆的索米尼亚人提供土地，这些难民慢慢变成了他长女列克星敦的私军。',
          '越来越多的索米尼亚人战团加入了列克星敦的麾下，希望她能实现威尔士的预言。在父亲死后，趁着威塞克斯的混乱，列克星敦进军威尔士门户格拉摩根。随着维京人的扩张逐渐逼近，列克星敦已经意识到，没有什么比新的土地更加重要，现在，她已经站在了历史的台前，就像她的弟弟阿尔弗雷德一样。',
        ],
        confirmLabel: '新的威尔士国王？',
        cg: cg('gfx/interface/illustrations/event_scenes/lex_bookmark.dds'),
      },
    },
    routes: [
      [
        {
          id: 'lex_west',
          title: '格拉摩根与西海航道',
          sites: ['bristol', 'dublin'],
          event: {
            kicker: '威尔士的薪王 · 传记篇章',
            title: '威尔士新王传说',
            quote: '在两位妹妹的帮助下杀退维京人，以私兵大破威尔士诸国联军。',
            paragraphs: [
              '威尔士很快流传出了将会出现一位新王的传说，这一传说简直就是为列克星敦量身定做的。她小小的私兵团体很快得到了大量的资助，并在格拉摩根大破威尔士诸国联军。为了纪念自己的胜利，列克星敦建筑了一座新城作为自己的统治基地，扼守布里斯托尔海峡与爱尔兰海。',
            ],
            confirmLabel: '整军列克星敦同盟',
            cg: cg('gfx/interface/illustrations/event_story/conquest_king_england.dds'),
          },
        },
        {
          id: 'lex_britain',
          title: '再征服不列颠',
          sites: ['london', 'york'],
          event: {
            kicker: '威尔士的薪王 · 再征服回调',
            title: '海平面上的索米尼亚王国',
            quote: '攻灭分裂诸侯与维京异教徒，让索米尼亚的旗帜升起在不列颠之上。',
            paragraphs: [
              '经过连年征战，伦敦与约克先后易帜，维京大异教徒军团被逐回北海彼岸。列克星敦终于得以加冕称王，一个全新的索米尼亚王国出现在了大西洋的海平面之上。',
            ],
            confirmLabel: '薪火长明',
            cg: cg('gfx/interface/illustrations/event_story/hm_military_parade_britannia.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'renown',
    group: 'minor',
    lordKey: 'renown',
    lordName: '声望',
    title: '女仆公主与马夫皇帝',
    subtitle: '欧洲书签 · 安条克军镇与叙利亚光复',
    siteCode: 's_antiocheia',
    ownerSet: LORD_SETS.renown,
    layout: 'linear',
    root: {
      id: 'ren_antiocheia',
      title: '女仆公主与马夫皇帝',
      sites: ['antiocheia'],
      event: {
        kicker: '安条克大公 · hm_bookmark.0005',
        title: '女仆公主与马夫皇帝',
        quote: '不久之后，一封信件从君士坦丁堡出发，带去了马夫将军的指示：去光复叙利亚吧。',
        paragraphs: [
          '当醉鬼米海尔三世的统治被他忠诚的禁卫军长官巴西尔终结后，一些军区将军们跑到了米海尔三世的妹妹、声望公主的身边。她的出身并不算高，曾经被当做庶女送到皇后宫中去做侍女，因此得名“女仆公主”。',
          '反对巴西尔的将军们簇拥声望与巴西尔对抗，但当巴西尔愿意向他们分享权力时，他们又抛弃了刚刚来到安纳托利亚的声望。所幸，旧日的小海狸军团和亚美尼亚人仍然为公主效忠，带领她去往了安条克的大城，这迫使巴西尔改变了想法，授予她安条克大公与小海狸军团长之职。',
        ],
        confirmLabel: '情况出现了一些变化。',
        cg: cg('gfx/interface/illustrations/districts/hm_antioch_cathedral.dds'),
      },
    },
    routes: [
      [
        {
          id: 'ren_syria',
          title: '“双壁出击”',
          sites: ['halab', 'damascus'],
          event: {
            kicker: '安条克大公 · hm_bookmark.0035',
            title: '“双壁出击”',
            quote: '在巴西尔的授意下，帝国东西两翼的索米尼亚将官组成攻守同盟。',
            paragraphs: [
              '巴里的Z1与安条克的声望骑马经过君士坦丁堡的凯旋门，索米尼亚军团立志在帝国的边缘闯出新的天下。随着阿勒颇与大马士革相继光复，克拉克斯顿的幽灵再度返回黎凡特，可怖的记忆将再度唤醒敌人的记忆。',
            ],
            confirmLabel: '金银妖瞳和疾风之狼——',
            cg: cg('gfx/interface/illustrations/event_scenes/hm_new_roman_restoration.dds'),
          },
        },
        {
          id: 'ren_levant',
          title: '光复巴勒斯坦与小亚细亚',
          sites: ['jerusalem', 'ankyra'],
          event: {
            kicker: '安条克大公 · 伊苏利亚遗业',
            title: '安条克军镇的第二次兴盛',
            quote: '她究竟能否完成收复巴勒斯坦叙利亚行省的伟业，甚至建立新的皇朝呢？',
            paragraphs: [
              '小亚美尼亚的军区将军曾不相信一介女流可以完成伊苏利亚王朝未竟的事业，然而声望从众将之中脱颖而出，将安条克军镇铸成帝国东疆不可动摇的盾与剑，在米斯特军镇的第二次兴盛中成为真正的领头羊。',
            ],
            confirmLabel: '安条克军镇永不陷落',
            cg: cg('gfx/interface/illustrations/event_story/hm_roman_restoration_middle_east.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'moltke',
    group: 'minor',
    lordKey: 'moltke',
    lordName: '毛奇',
    title: '勃兰登堡之主',
    subtitle: '欧洲书签 · 诺德马克与选帝侯开幕',
    siteCode: 's_hamburg',
    ownerSet: LORD_SETS.moltke,
    layout: 'linear',
    root: {
      id: 'mol_hamburg',
      title: '勃兰登堡之主',
      sites: ['hamburg'],
      event: {
        kicker: '诺德马克 · hm_bookmark.0004',
        title: '勃兰登堡之主',
        quote: '索米尼亚人在易北河畔已经有了一张长期的门票。',
        paragraphs: [
          '统一的法兰克帝国已经崩塌，那些长期监视着残余索米尼亚人的加洛林伯爵们如鸟兽散般去参与内战了，那些开拓边区的法兰克人不得不另行寻觅可以庇护他们的领主。',
          '如此一来，一直为东法兰克服役的毛奇家族脱颖而出，在北德意志兰的土地失去共主之时，在波美拉尼亚的先驱地带建立了自己的小小部落公国。与其他人相比，她的国家还很弱小，然而机会的种子已经发芽，索米尼亚人在易北河畔已经有了一张长期的门票。',
        ],
        confirmLabel: '选帝侯的开幕',
        cg: cg('gfx/interface/illustrations/great_projects/hm_prussian_militarization.dds'),
      },
    },
    routes: [
      [
        {
          id: 'mol_border',
          title: '听调不听宣的北方边区',
          sites: ['cologne', 'praha'],
          event: {
            kicker: '勃兰登堡藩侯领 · 传记篇章',
            title: '易北河与莱茵的扩张',
            quote: '靠着勃兰登堡本就存在的索米尼亚信仰基础与自身实力，摆脱东法兰克监军控制。',
            paragraphs: [
              '当加洛林帝国永久分裂后，日耳曼人路易将这些米斯特诸侯作为向东派遣的先驱赶向斯拉夫人的领土，毛奇是这些诸侯中表现最好的。如今她摆脱了监军控制，势力西抵科隆、南瞰布拉格，奠定了日后勃兰登堡藩侯领地的坚实基础。',
            ],
            confirmLabel: '德意志的秩序将由铁与血重写',
            cg: cg('gfx/interface/illustrations/event_story/hm_military_parade_germania.dds'),
          },
        },
        {
          id: 'mol_empire',
          title: '取代腐朽加洛林',
          sites: ['aachen', 'vienna'],
          event: {
            kicker: '勃兰登堡藩侯领 · 帝国霸权',
            title: '东法兰克的新主',
            quote: '这究竟是痴心妄想，还是另一个从西方而来的征服者呢？',
            paragraphs: [
              '查理曼的旧都亚琛与多瑙河重镇维也纳双双易帜，腐朽分裂的加洛林旧秩序在勃兰登堡军团的严整阵列前灰飞烟灭。',
            ],
            confirmLabel: '以勃兰登堡之名',
            cg: cg('gfx/interface/illustrations/event_story/conquest_king_germanic.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'anshan',
    group: 'minor',
    lordKey: 'anshan',
    lordName: '朱邪鞍山',
    title: '长鞍之缘',
    subtitle: '中国书签 · 朔方牙将、强援来袭与河东联军',
    siteCode: 's_lingwu',
    ownerSet: LORD_SETS.anshan,
    layout: 'linear',
    root: {
      id: 'ans_lingwu',
      title: '朔方军牙将',
      sites: ['lingwu'],
      event: {
        kicker: '长鞍之缘 · 开局书签',
        title: '朔方军牙将 朱邪鞍山',
        quote: '一个真正能够带领衰败的中原走出乱世的人，那个人也许近在眼前。',
        paragraphs: [
          '尽管不曾像她的弟弟或者侄子一样光耀后世，然而鞍山仍然是李国昌最宠爱也最有才气的孩子。精通汉学的她以难以想象的天份，作为父亲的人质在长安获得了功名，并成为了有明军残留浓厚、但已经衰败的朔方军内的牙将。',
          '对于唐王朝无可挽回的衰朽，鞍山早有准备，她已经在物色心仪的人选——一个真正能够带领衰败的中原走出乱世的人，那个人也许近在眼前。',
        ],
        confirmLabel: '整军朔方，静待风云',
        cg: cg('gfx/interface/illustrations/event_scenes/china_yingtan.dds'),
      },
    },
    routes: [
      [
        {
          id: 'ans_taiyuan',
          title: '强援来袭',
          sites: ['taiyuan'],
          event: {
            kicker: '长鞍之缘 · hm_bookmark.0021',
            title: '强援来袭',
            quote: '作为新任朔方节度使，正大光明地来到了归义军地界。',
            paragraphs: [
              '新晋崛起、刚被赐姓的李国昌陷入到了北地诸镇的敌视之中，他未去就任大同一事被当做怠慢朝廷的理由。女儿鞍山担起了重任，她接受大同军幕职，又借助唐廷移镇的机会轻松从神策军要到了监军名额，作为新任朔方节度使与河东强藩支柱，正大光明地与归义军遥相呼应。',
              '鞍山与长春很快就发展出了超越一般同僚的关系，沙陀鸦儿军与汉弓骑、铁鹞子整装待发，是时候作为天下强军攻取新地了。',
            ],
            confirmLabel: '这便是沙陀的天下强军吗？',
            cg: cg('gfx/interface/illustrations/event_story/hm_military_parade_north_china_expansion.dds'),
          },
        },
        {
          id: 'ans_target',
          title: '指定战争目标',
          sites: ['changan', 'luoyang'],
          event: {
            kicker: '长鞍之缘 · hm_bookmark.0022',
            title: '指定战争目标',
            quote: '归义与河东两个天下强藩联手进军中原。',
            paragraphs: [
              '在李亚子还未出世的当下，提前享受归义与河东两个天下强藩的联手攻击真是敌手们的“骄傲”。随着两京重地尽归掌握，朔方与河西的旗帜一同猎猎作响于关中与洛阳城头。',
            ],
            confirmLabel: '目标已经决定了——',
            cg: cg('gfx/interface/illustrations/districts/hm_chinese_temple.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'akagi',
    group: 'minor',
    lordKey: 'akagi',
    lordName: '张赤城',
    title: '凉州行',
    subtitle: '中国书签 · 瓜州随员、再镇凉州与勤王长安',
    siteCode: 's_jinchang',
    ownerSet: LORD_SETS.akagi,
    layout: 'linear',
    root: {
      id: 'akg_jinchang',
      title: '瓜州赴命 · 凉州虚衔',
      sites: ['jinchang'],
      allyOwnerSets: [LORD_SETS.changchun],
      targetHint: '张赤城或张长春实控瓜州',
      event: {
        kicker: '凉州行 · 开局书签',
        title: '凉州刺史兼河西防御使',
        quote: '帝国没有一丝一毫的援助会出现在边境，而返回敦煌的道路远比想象的漫长。',
        paragraphs: [
          '与长春不同，赤城是张议潮的嫡女。出于唐帝国分割归义军的政治需要，赤城被任命为凉州刺史兼任河西防御使，官职甚至在正统归义军继承者张淮深之上。',
          '她曾陪同老父入长安面见天子，在神策北军与南军的倾轧中凭才能脱困；如今她在瓜州汇入张长春麾下，共筹河西防务，等待重返凉州之机。',
        ],
        confirmLabel: '静候良机，共保河西',
        cg: cg('gfx/interface/illustrations/event_scenes/changchun_walk.dds'),
      },
    },
    routes: [
      [
        {
          id: 'akg_guzang',
          title: '赤城凉州行',
          sites: ['guzang'],
          allyOwnerSets: [LORD_SETS.changchun],
          targetHint: '张赤城或张长春实控武威（凉州）',
          event: {
            kicker: '凉州行 · hm_bookmark.0019',
            title: '赤城凉州行',
            quote: '归义军的遗产再度得到了拯救。',
            paragraphs: [
              '随着索勋的叛乱，归义军在凉州的统治一度危如累卵，归义军与中原的联系再度面临切断的危机。就在危急关头，前任节度使张议潮的女儿赤城自长安复归，率一支偏师再度镇守凉州，灌醉并惊走朝廷派来的河西节度使，并为长春送来了沙州刺史的任命状。',
              '归义军的遗产再度得到了拯救，河西东大门重归张氏之手。',
            ],
            confirmLabel: '看来归义军还可以再度兴盛下来',
            cg: cg('gfx/interface/illustrations/great_projects/hm_hexi_liberation.dds'),
          },
        },
        {
          id: 'akg_changan',
          title: '第一位入长安的唐军',
          sites: ['changan'],
          allyOwnerSets: [LORD_SETS.changchun],
          targetHint: '张赤城或张长春实控长安',
          event: {
            kicker: '凉州行 · 勤王终章',
            title: '蕃汉联军入长安',
            quote: '率吐蕃、党项、回鹘、汉人联军勤王，成为第一位进入长安的唐军将领。',
            paragraphs: [
              '中原乱起之时，归义军以勤王之名东出陇右，赤城率吐蕃、党项、回鹘与汉人联军血战关中，成为第一位重入长安的将领。这一次，她不会再落入上原驿夜宴的暗流，而是亲手改写河西与长安的宿命。',
            ],
            confirmLabel: '旌旗重入朱雀门',
            cg: cg('gfx/interface/illustrations/districts/hm_chinese_temple.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'royal_li01',
    group: 'minor',
    lordKey: 'royal_li01',
    lordName: '李青霞',
    title: '高骈的萧何',
    subtitle: '中国书签 · 岭南副官与乱世足音',
    siteCode: 's_nanhai',
    ownerSet: LORD_SETS.royal_li01,
    layout: 'linear',
    root: {
      id: 'li_nanhai',
      title: '清河公主改名李青霞',
      sites: ['nanhai'],
      event: {
        kicker: '岭南总管 · 开局书签',
        title: '“高骈的萧何” 清河公主 李青霞',
        quote: '李唐江山看上去弱不禁风，然而李唐神器并非蒙尘已久。',
        paragraphs: [
          '原名李清河的范阳公主，是宣宗皇帝的女儿，在皇室日渐堕落的当下，她因出众的才能和通过科举的才气而被人所称道，被任命为岭南地区的副官以辅佐高骈平定安南。',
          '作为武周时期笠阳郡主李青霞的崇拜者，她在就任后很快为自己改了名字，并着手组建了一支效忠自己的军队。',
        ],
        confirmLabel: '整备岭南港务与私军',
        cg: cg('gfx/interface/illustrations/districts/hm_hepu_harbor.dds'),
      },
    },
    routes: [
      [
        {
          id: 'li_annan',
          title: '乱世的足音 · 平定安南',
          sites: ['thang_long', 'changsha'],
          event: {
            kicker: '岭南总管 · hmi_flavor.0003 / 0004',
            title: '乱世的足音 · 广州收容',
            quote: '“我认识那位在广州的公主，她可以接收你们。”',
            paragraphs: [
              '河北大旱，民不聊生，流民沿着驿道南下，乱世的足音已在九州回荡。远在广州的清河公主敞开港市与官仓，广纳北方流民与才俊，同时协助平定升龙安南、稳固湘桂驿道，使岭南成为乱世中的富庶重镇。',
            ],
            confirmLabel: '安民固本，以待天时',
            cg: cg('gfx/interface/illustrations/event_scenes/border_wars_messenger.dds'),
          },
        },
        {
          id: 'li_changan',
          title: '重振李唐神器',
          sites: ['changan', 'luoyang'],
          event: {
            kicker: '岭南总管 · 匡扶社稷',
            title: '神器重光',
            quote: '李唐江山看似风雨飘摇，却仍有皇室宗亲持剑北上。',
            paragraphs: [
              '岭南精锐沿湘江北上，直抵长安与洛阳。科举才女与港务总管的筹算终成大业，尘封已久的李唐神器在清河公主手中重焕锋芒。',
            ],
            confirmLabel: '再造大唐',
            cg: cg('gfx/interface/illustrations/districts/hm_chinese_temple.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'jin01',
    group: 'minor',
    lordKey: 'jin01',
    lordName: '金三藩',
    title: '福建观察使',
    subtitle: '中国书签 · 有明军系与海外心脏',
    siteCode: 's_jinjiang',
    ownerSet: LORD_SETS.jin01,
    layout: 'linear',
    root: {
      id: 'jin_fujian',
      title: '福建观察使',
      sites: ['jinjiang'],
      event: {
        kicker: '福建经略使 · 开局书签',
        title: '有明军系的闽海守护者',
        quote: '也许在未来，这里会成为向海外拼搏的心脏呢？',
        paragraphs: [
          '尽管有明军镇普遍负责东南防务，然而在多山的福建，朝廷对她们的监管是最轻松的。每代福建的实权官员大多出自有明军系统，而金三藩是最新的一位。',
          '扼守晋江与福州海口，她一边保境安民，一边将目光投向烟波浩渺的东海与南洋。',
        ],
        confirmLabel: '守望闽海，蓄力远洋',
        cg: cg('gfx/interface/illustrations/districts/hm_hepu_harbor.dds'),
      },
    },
    routes: [
      [
        {
          id: 'jin_southeast',
          title: '乱世的足音 · 东南联防',
          sites: ['qiantang', 'nanchang'],
          event: {
            kicker: '福建经略使 · hmi_flavor.0003',
            title: '乱世的足音 · 东南庇护所',
            quote: '“我认识福建有明军节度使，她可以接收你们。”',
            paragraphs: [
              '中原饥馑与兵灾渐起，有明军系在福建、钱塘与南昌之间织起安稳的后方网络，接纳北来流民与工匠，使东南山海成为动荡时代罕见的乐土。',
            ],
            confirmLabel: '保境安民，广纳流民',
            cg: cg('gfx/interface/illustrations/event_scenes/border_wars_messenger.dds'),
          },
        },
        {
          id: 'jin_overseas',
          title: '向海外拼搏的心脏',
          sites: ['huating', 'nanhai'],
          event: {
            kicker: '福建经略使 · 蓝海宏图',
            title: '东南海港同盟',
            quote: '贯通华亭、晋江与广州，铸成向海外拼搏的心脏。',
            paragraphs: [
              '当东南三大海港全部连成一线，有明军系统的船队不再只是固守山区的守备力量，而是成为驶向大洋彼岸的开拓心脏。',
            ],
            confirmLabel: '扬帆远航',
            cg: cg('gfx/interface/illustrations/districts/hm_mediterranean_harbor.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'g15',
    group: 'minor',
    lordKey: 'G15',
    lordName: '初姬',
    title: '蓝色空间流亡者',
    subtitle: '南洋书签 · 锡兰国主、神器与慧彦纪行碑',
    siteCode: 's_anuradhapura',
    ownerSet: LORD_SETS.G15,
    layout: 'linear',
    root: {
      id: 'g15_lanka',
      title: '蓝色空间西逃百年',
      sites: ['anuradhapura'],
      event: {
        kicker: '兰卡女王 · 开局书签',
        title: '蓝色空间流亡者',
        quote: '如果帝国知道她们在这里，雷霆万钧之力是否会再度降临异国他乡？',
        paragraphs: [
          '自蓝色空间舰队向西逃亡已经接近百年，流亡者们几乎从未获得过遥远东方王朝的消息。传说先祖黄蜂自登州劫持“蓝色空间”号西行四百余日，在印度洋建立起流亡者的家园，并传下聚宝盆与轩辕剑两件重器。',
          '随着大光海岸出现新的逃亡者，不祥的烟云笼罩着兰卡——东方帝国的目光，是否会再度投向这片南洋岛国？',
        ],
        confirmLabel: '守望东方航道',
        cg: cg('gfx/interface/illustrations/districts/hm_mahabodhi.dds'),
      },
    },
    routes: [
      [
        {
          id: 'g15_indian_ocean',
          title: '接应海上同胞',
          sites: ['calicut', 'dagon'],
          siteAllyOwnerSets: { dagon: [LORD_SETS.Taihou] },
          targetHint: '初姬实控古里，且初姬或大凤实控大光',
          event: {
            kicker: '兰卡女王 · 印度洋同盟',
            title: '蓝色空间与第二红岸',
            quote: '相隔百年的两代逃亡者，终于在印度洋的季风里再度握手。',
            paragraphs: [
              '自楞迦北上古里商港，东联大光的海上索米尼亚同胞，安史余脉与甘露之变后的流亡船队在印度洋上结成守望相助的航道网络。',
            ],
            confirmLabel: '海内存知己',
            cg: cg('gfx/interface/illustrations/districts/hm_natural_selection_atoll.dds'),
          },
        },
        {
          id: 'g15_stele',
          title: '慧彦和尚纪行碑',
          sites: ['suyab'],
          allyOwnerSets: [LORD_SETS.changchun],
          targetHint: '初姬或张长春实控碎叶',
          event: {
            kicker: '兰卡女王 · hm_hexi_liberation.0004（锡兰作序）',
            title: '慧彦和尚纪行碑',
            quote: '邀请锡兰国主初姬作序，用轩辕剑在石碑上刻下慧彦先生的教诲。',
            paragraphs: [
              '安西收复碎叶之地，来到高仙芝昔年怛罗斯的战场。先祖黄蜂早年路过怛罗斯时，曾见慧彦和尚在战败后独身阻挡大食兵东进，如同古时的仁王一般站着死去。',
              '感念仁义，安西节度使特邀锡兰国主初姬作序，以随船西渡百年的轩辕剑在碎叶石碑上刻下慧彦先生的教诲：“兵法与权谋诈术绝非一切，战争不败之法，就是避免战争的爆发。”',
            ],
            confirmLabel: '我们就快翻越云和山的顶端了！',
            cg: cg('gfx/interface/illustrations/districts/hm_steppe_stele.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'haida',
    group: 'minor',
    lordKey: 'Haida',
    lordName: '海达人',
    title: '佣兵团与革命卫队',
    subtitle: '波斯书签 · 里海卡奥与初夏之约',
    siteCode: 's_kyzyl-su',
    ownerSet: LORD_SETS.Haida,
    layout: 'linear',
    root: {
      id: 'hai_kyzyl',
      title: '里海卡奥',
      sites: ['kyzyl-su'],
      event: {
        kicker: '大呼罗珊佣兵团 · 开局书签',
        title: '里海卡奥 海达人',
        quote: '一个曾为波斯哈里发服务的突厥索米尼亚军阀，能否为波斯的革命卫队再度服务呢？',
        paragraphs: [
          '作为大呼罗珊地区最著名的佣兵团，海达人长期周转于哈里发与其他波斯军阀之中，通过马鞭收取黄金的方式为他们目标不一的战争服务，这样的日子令她最终感觉到了困惑。',
          '随着越来越多的乌古斯人从大草原上迁出，作为与文明世界的桥梁，海达人的突厥事业也正遇到越来越多的威胁，直到哈马丹的一场起义，初夏给了她一个很难拒绝的条件。',
        ],
        confirmLabel: '为部众寻新路',
        cg: cg('gfx/interface/illustrations/event_story/hm_military_parade_innovation_camels.dds'),
      },
    },
    routes: [
      [
        {
          id: 'hai_khorasan',
          title: '呼罗珊与河中牧道',
          sites: ['merv', 'bukhara'],
          event: {
            kicker: '大呼罗珊佣兵团 · 草原与绿洲',
            title: '稳固阿姆河商路',
            quote: '在乌古斯浪潮与波斯军阀之间，以铁骑守住文明与草原的桥梁。',
            paragraphs: [
              '海达人的骑兵团控制了木鹿与布哈拉的绿洲驿道，不再只是替他人卖命的雇佣兵，而是握住了呼罗珊与河中之间的兵粮命脉。',
            ],
            confirmLabel: '马鞭所指，商路畅通',
            cg: cg('gfx/interface/illustrations/event_scenes/rebuild_province_persian.dds'),
          },
        },
        {
          id: 'hai_guard',
          title: '为波斯革命卫队效力',
          sites: ['samarkand', 'rayy'],
          siteAllyOwnerSets: { rayy: [LORD_SETS.Hatsunatsu] },
          targetHint: '海达人实控撒马尔罕，且海达人或初夏实控雷伊',
          event: {
            kicker: '大呼罗珊佣兵团 · 初夏之约',
            title: '突厥铁骑汇入革命卫队',
            quote: '从哈里发的雇佣兵，到新波斯东翼的钢铁盾牌。',
            paragraphs: [
              '撒马尔罕的丝路重镇尽入版图，里海东岸的铁骑与伊朗高原的埃兰沙赫尔卫队遥相呼应，海达人终于在动荡的草原大迁徙中为自己的部众铸就了安身立命之所。',
            ],
            confirmLabel: '以马鞭与刀剑履约',
            cg: cg('gfx/interface/illustrations/great_projects/hatsunatsu_story.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'odin',
    group: 'minor',
    lordKey: 'Odin',
    lordName: '奥丁',
    title: '外来人',
    subtitle: '波斯书签 · 瓦良格漂流记与吉兰海盗港',
    siteCode: 's_rayy',
    ownerSet: LORD_SETS.Odin,
    layout: 'linear',
    root: {
      id: 'odin_rayy',
      title: '里海南岸的瓦良格人',
      sites: ['rayy'],
      event: {
        kicker: '外来人 · 书签与传记',
        title: '最遥远的诺斯人',
        quote: '她的余生被抛弃在里海的沿岸，如今唯一能拾取的，是战斗的记忆与胜利的愿景。',
        paragraphs: [
          '外乡人奥丁是一位来自米德加尔特的瓦良格冒险者。她的哥哥恐惧她的能力，将妹妹与忠诚的伴当们从罗斯之地流放，她们沿着里海南下，洗劫沿岸村庄。',
          '巴格达的地方总督曾试图招揽这群瓦良格人进入哈里发卫队，然而加沙战役后王军大半覆没，吉兰与里海南岸群雄并起，奥丁就此留在了这片离世界树无比遥远的土地上。',
        ],
        confirmLabel: '唯有战斗与胜利',
        cg: cg('gfx/interface/illustrations/districts/hm_mediterranean_harbor.dds'),
      },
    },
    routes: [
      [
        {
          id: 'odin_caspian',
          title: '初夏的雇佣与海盗港',
          sites: ['tabriz'],
          event: {
            kicker: '外来人 · 传记终局',
            title: '吉兰的北欧式海盗避风港',
            quote: '毕竟，她只是一个诺尔德人。',
            paragraphs: [
              '在平定叛乱途中，奥丁联络上了哈马丹埃米拉初夏。后者许诺给她足够的黄金，任务只是继续劫掠里海沿岸的敌对村庄。作为一个外乡人，奥丁没有理由拒绝这样的条件——她流放了当地税官，在里海西岸建起了一座北欧式的海盗避风港。',
            ],
            confirmLabel: '为了黄金与长船',
            cg: cg('gfx/interface/illustrations/event_scenes/Hatsunatsu_bookmark.dds'),
          },
        },
        {
          id: 'odin_kiev',
          title: '重返罗斯故道',
          sites: ['kiev'],
          event: {
            kicker: '外来人 · 归途',
            title: '从里海北望基辅',
            quote: '她的兄弟们在远离北欧的基辅建立了王国，而奥丁从更遥远的南方归来。',
            paragraphs: [
              '沿着伏尔加与第聂伯河商道北上，满载波斯黄金的瓦良格战船重返基辅。当年被流放的外来人，如今以征服者的姿态重踏罗斯大地。',
            ],
            confirmLabel: '世界树仍在北方',
            cg: cg('gfx/interface/illustrations/event_story/hm_military_parade_germania.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'mistOyodo',
    group: 'minor',
    lordKey: 'mistOyodo',
    lordName: '大淀',
    title: '阿尔达比勒的大淀',
    subtitle: '波斯书签 · 琐罗亚斯德寓言与奇兹尔巴什',
    siteCode: 's_raqqa',
    ownerSet: LORD_SETS.mistOyodo,
    layout: 'linear',
    root: {
      id: 'oyodo_seat',
      title: '琐罗亚斯德的寓言',
      sites: ['raqqa'],
      event: {
        kicker: '阿尔达比勒的大淀 · 开局书签',
        title: '奇兹尔巴什的残余',
        quote: '虽然这是一个离谱的传说，然而预言是需要有人去实现的。',
        paragraphs: [
          '一直以来，德莱木的琐罗亚斯德教徒中都流传着一个寓言：一位出身阿尔达比勒的少年将加冕为王，在一位公主的帮助下，重新加冕为波斯的万王之王。',
          '作为旧日萨珊帝国荣耀的奇兹尔巴什残余，大淀扼守幼发拉底河畔的拉卡重镇，静待将这则古老寓言变为现实的契机。',
        ],
        confirmLabel: '预言终将由人实现',
        cg: cg('gfx/interface/illustrations/event_story/hm_roman_restoration_persian.dds'),
      },
    },
    routes: [
      [
        {
          id: 'oyodo_persia',
          title: '实现万王之王寓言',
          sites: ['isfahan', 'baghdad'],
          event: {
            kicker: '阿尔达比勒的大淀 · 波斯重光',
            title: '重燃旧萨珊荣光',
            quote: '从泰西封旧地巴格达到波斯腹地伊斯法罕，寓言照进现实。',
            paragraphs: [
              '当奇兹尔巴什的红帽旗帜同时升起在巴格达与伊斯法罕城头，德莱木流传百年的琐罗亚斯德寓言不再只是酒馆里的奇谈，而是重写两河与波斯格局的铁血现实。',
            ],
            confirmLabel: '万王之王再临',
            cg: cg('gfx/interface/illustrations/event_scenes/rebuild_province_persian.dds'),
          },
        },
      ],
    ],
    end: null,
  },

  {
    id: 'impavido',
    group: 'minor',
    lordKey: 'Impavido',
    lordName: '不惧',
    title: '桃里寺的不惧',
    subtitle: '波斯书签 · 大不里士与奇兹尔巴什寓言',
    siteCode: 's_tabriz',
    ownerSet: LORD_SETS.Impavido,
    layout: 'linear',
    root: {
      id: 'imp_tabriz',
      title: '桃里寺的奇兹尔巴什',
      sites: ['tabriz'],
      event: {
        kicker: '桃里寺的不惧 · 开局书签',
        title: '德莱木的古老预言',
        quote: '作为旧日萨珊帝国荣耀的奇兹尔巴什残余，你是否能实现这个寓言呢？',
        paragraphs: [
          '一直以来，德莱木的琐罗亚斯德教徒中都流传着一个寓言：一位出身阿尔达比勒的少年将加冕为王，在一位公主的帮助下，重新加冕为波斯的万王之王。',
          '坐镇阿塞拜疆要冲大不里士（桃里寺），不惧统领着旧萨珊荣耀的另一支奇兹尔巴什残余，在阿巴斯帝国动摇之际谋划着波斯的未来。',
        ],
        confirmLabel: '在桃里寺举起红帽旗帜',
        cg: cg('gfx/interface/illustrations/event_story/hm_roman_restoration_persian.dds'),
      },
    },
    routes: [
      [
        {
          id: 'imp_persia',
          title: '南下伊朗高原',
          sites: ['rayy', 'isfahan'],
          event: {
            kicker: '桃里寺的不惧 · 寓言成真',
            title: '重铸波斯王冠',
            quote: '自大不里士挥师南下，收复雷伊与伊斯法罕。',
            paragraphs: [
              '阿塞拜疆的奇兹尔巴什精锐越过山岭，接连控制雷伊与伊斯法罕。古老的预言终于在桃里寺之主的剑锋下化作新的波斯王权。',
            ],
            confirmLabel: '重现萨珊荣光',
            cg: cg('gfx/interface/illustrations/event_scenes/rebuild_province_persian.dds'),
          },
        },
      ],
    ],
    end: null,
  },
];

export function getTreeNodes(tree) {
  if (Array.isArray(tree.nodes)) return tree.nodes;
  return [tree.root, ...(tree.routes || []).flat(), ...(tree.end ? [tree.end] : [])];
}

export function getStoryTree(id) {
  return STORY_TREES.find((t) => t.id === id) || STORY_TREES[0];
}

// 根据当前存档主角/召唤者匹配默认任务树；无地冒险者或非 18 位领主返回 null（界面回落显示张长春并提示可自由切换）
export function resolveDefaultTreeId(save, catalog) {
  if (!save) return 'changchun';
  const heroName = String(save?.tables?.protagonist?.[0]?.姓名 || '').trim();
  const identity = String(save?.tables?.protagonist?.[0]?.身份 || '').trim();
  const role = save.role;
  const siteCode = save.siteCode;

  if (role === 'lord') {
    for (const tree of STORY_TREES) {
      if (tree.lordName === heroName || tree.ownerSet.has(heroName)) return tree.id;
    }
    if (siteCode) {
      const bySite = STORY_TREES.find((t) => t.siteCode === siteCode);
      if (bySite) return bySite.id;
    }
  } else if (role === 'admiral') {
    const m = /^(.+?)召唤的/.exec(identity);
    if (m) {
      const sumName = m[1].trim();
      const byIdentity = STORY_TREES.find((t) => t.lordName === sumName || t.ownerSet.has(sumName));
      if (byIdentity) return byIdentity.id;
    }
    const sumChar = (save?.tables?.characters || []).find((c) =>
      String(c?.一句话介绍 || '').includes('召唤提督')
    );
    if (sumChar?.姓名) {
      const byChar = STORY_TREES.find((t) => t.lordName === sumChar.姓名 || t.ownerSet.has(sumChar.姓名));
      if (byChar) return byChar.id;
    }
    if (siteCode) {
      const summoner = catalog?.lords?.[siteCode];
      if (summoner) {
        const match = STORY_TREES.find((t) => t.lordKey === summoner.key || t.lordName === summoner.name);
        if (match) return match.id;
      }
    }
  }
  return null;
}

export function isPlayerOwnedTree(tree, save, catalog) {
  const resolved = resolveDefaultTreeId(save, catalog);
  return Boolean(resolved && resolved === tree.id);
}

// 通用任务树状态求值器：严格按本舰娘实控（及对应本档封臣）与真实存档条件判定，支持失城回退与前置阻断。
export function evaluateStoryTree(tree, strongholds, ctx = {}) {
  if (typeof tree.evaluate === 'function') {
    return tree.evaluate(strongholds, ctx);
  }
  const owners = makeOwnerMap(strongholds);
  const subjects = new Set((ctx.vassals || []).map((v) => v.code));
  const lordSet = tree.ownerSet;
  const save = ctx.save || null;
  const isSelf = Boolean(ctx.isSelf);
  const held = new Set();
  const result = new Map();

  const allNodes = getTreeNodes(tree);
  const nodeHeldMap = new Map();
  for (const n of allNodes) {
    const nHeld = new Set();
    for (const id of n.sites || []) {
      const extras = [...(n.allyOwnerSets || []), ...(n.siteAllyOwnerSets?.[id] || [])];
      const ok = n.acceptAnyShipgirl
        ? hasShipgirlOwner(owners.get('s_' + id)) || siteControlled(id, owners, lordSet, subjects, extras)
        : siteControlled(id, owners, lordSet, subjects, extras);
      if (ok) {
        nHeld.add(id);
        held.add(id);
      }
    }
    nodeHeldMap.set(n.id, nHeld);
  }

  function check(node, parents) {
    const ready = parents.every((p) => result.get(p.id)?.done);
    const sites = node.sites || [];
    const heldSites = nodeHeldMap.get(node.id) || new Set();
    if (typeof node.check === 'function') {
      const met = Boolean(node.check({ owners, lordSet, subjects, save, isSelf, held: heldSites }));
      const count = sites.length ? sites.filter((id) => heldSites.has(id)).length : met ? 1 : 0;
      result.set(node.id, { parents, ready, count, done: ready && met, heldSites });
      return;
    }
    const count = sites.filter((id) => heldSites.has(id)).length;
    result.set(node.id, { parents, ready, count, done: ready && count === sites.length, heldSites });
  }

  check(tree.root, []);
  for (const line of tree.routes || []) {
    line.forEach((node, i) => check(node, [i ? line[i - 1] : tree.root]));
  }
  if (tree.end) {
    let endParents = [tree.root];
    if (tree.layout === 'fork3-right2') {
      endParents = [tree.routes[1].at(-1), tree.routes[2].at(-1)];
    } else if (tree.layout === 'fork3-left2') {
      endParents = [tree.routes[0].at(-1), tree.routes[1].at(-1)];
    } else if (tree.routes?.length) {
      endParents = tree.routes.map((r) => r.at(-1)).filter(Boolean);
    }
    check(tree.end, endParents);
  }

  return { held, result };
}

// 只使用独立版据点。任务树直接从「巩固河西」起步，按城市实控串联。
export const cities = {
  guzang: '武威',
  dunhuang_2: '敦煌',
  jinchang: '瓜州',
  jiuquan: '酒泉',
  zhangye: '张掖',
  jincheng_1: '金城',
  xining: '西宁',
  lhasa: '逻些',
  hami: '哈密',
  turpan: '吐鲁番',
  kucha: '苦叉',
  yangguan: '阳关',
  khotan: '于阗',
  kashgar: '可失合儿',
  suyab: '碎叶',
};

export const hexi = {
  id: 'hexi',
  title: '巩固河西',
  sites: ['dunhuang_2', 'jinchang', 'jiuquan', 'zhangye', 'guzang'],
  event: {
    kicker: '西北有孤忠 · 河西既定',
    title: '河西节度使再建',
    quote: '随着旧日的河西节度使领地大半落入我们的手中，是时候成为真正的河西节度使了。',
    paragraphs: [
      '自安史之乱以降，河西走廊便成了孤悬塞外的断线风筝。黄沙掩埋了汉唐的驿道，莫高窟的飞天在昏暗的烛火中凝视着这片土地的兴衰，羌笛声里不仅有怨杨柳，更有对王师北定的绝望渴求。但今日，改组后的归义军正在日益成为帝国最强大的藩镇，受到培训的文官系统重新接管了这片咽喉之地。新的户籍册正在编纂，荒废的水利重新疏浚，红色的印章再一次盖在了公文之上。而当河西的战车重新转动，她下一步会去到哪里已经不言自明了。',
      '自吐蕃帝国攻陷河西之后接近百年，唐帝国一直处于持续的防御状态之中，在安史之乱中丢弃的领土也无法再度征服，没有人能够想到，在被放弃的土地上，一位索米尼亚军阀长春自河西废墟中崛起，接过张议潮匆匆忙忙的基业，巩固了河西十一州岌岌可危的防线，并以此为基础几乎征服了旧帝国的边疆。',
      '尽管唐帝国也许并不喜欢这个新的河西征服者，但是长安永远不可能忽视这样震撼人心的重大胜利，以至于直接派出一位宰相亲自宣诏：',
      '检校工部尚书归义军节度使荥阳侯张长春经武大才，济时良具。今以寇窘河雒，思用讨除，宜辍务於西陲，俾廓清於东夏。可充河西节度使，兼领安西诸镇，陇西郡王，本官封如故。',
    ],
    confirmLabel: '关西出将，岂虚也哉？',
    cg: { mod: '2973143830', path: 'gfx/interface/illustrations/great_projects/hm_hexi_liberation.dds' },
  },
};

export const root = hexi;

export const routes = [
  [
    {
      id: 'jincheng_1',
      title: '保障河西安全',
      sites: ['jincheng_1'],
      event: {
        kicker: '西北有孤忠 · 陇右战云',
        title: '大唐——吐蕃战争的再开！',
        quote: '',
        paragraphs: [
          '从大唐王朝建立伊始，吐蕃王朝就是他最大的对手，这两个庞大的帝国在河西-陇右-西域一线不断拉锯，将无数汉蕃青年吞入血腥的战场。随着战争的持续进行，吐蕃赞普们的权威日渐坠落，随着朗达玛的去世，吐蕃帝国陷入了内战，最终四分五裂。',
          '河西地区的汉人们抓住了这个机会，在张议潮的带领下揭竿而起，终于亲手砸碎了吐蕃的枷锁，尽管同样元气大伤的天军无力西进，但是归义军已经做好了准备。',
          '大唐——吐蕃战争将继续进行，我们将为朝廷征服西域高原，再也不会有新的奴隶主可以奴役我们了，我们将亲自结束大唐——吐蕃战争。',
          '曾几何时，柴达木的浩瀚戈壁只是吐蕃铁骑驰骋的无人区，狂风卷过雅丹魔鬼城，只留下这一片被称为“聚宝盆”却荒凉千年的盐沼。归义军的先辈曾在此望断瀚海，感叹西风残照，那是文明难以触及的边疆。而今，随着新的定居点的建设，这片土地将成为巩固河西的绝佳屏障。',
        ],
        confirmLabel: '自古此冤应未有，汉心汉语吐蕃身！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_scenes/china_yingtan.dds' },
      },
    },
    {
      id: 'xining',
      title: '席卷河湟之地',
      sites: ['xining'],
      event: {
        kicker: '归义军再征服！ · 河湟安多',
        title: '席卷河湟之地',
        quote: '对于已经沦陷百年的旧日边疆，归义军的征战驱散了往日的悲惨回忆，正因如此，我确定，我将在史书上留下自己的名字！',
        paragraphs: [
          '自天宝乱离，河湟陷没，积石山前长云暗雪，青海湖畔唯见胡尘。昔日陇右要冲，久沦左衽之俗；大唐西陲藩篱，化作寇仇之巢。今归义锐卒溯流而上，披坚执锐，席卷积石。旌旗蔽日，驱散高原凛冽之风；金鼓齐鸣，震慑蕃部桀骜之心。毡帐皆降，牛羊入贡，既克安多，则河西之胁无虞，丝路之阻尽去。饮马青海，以此高屋建瓴之势，足以俯瞰关中，威加四海。',
        ],
        confirmLabel: '向新的边疆继续进军！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_story/hm_military_parade_hexi_tarim.dds' },
      },
    },
    {
      id: 'lhasa',
      title: '终结唐蕃战争',
      sites: ['lhasa'],
      event: {
        kicker: '归义军再征服！ · 雪域终战',
        title: '终结唐蕃战争',
        quote: '',
        paragraphs: [
          '曾经不可一世的赞普金座已在烈火中坍塌，归义军的赤色旌旗终于插上了雪域之巅。百年来，这片高天厚土曾是中原王朝挥之不去的边患，吐蕃数次攻陷长安，混战百又余年，战争的双方都被各自的骄兵悍将所拖垮，最终崩溃。',
          '而今，残余的吐蕃诸部在我们的铁蹄下土崩瓦解，吐蕃帝国的旧日心脏已经被我们攻灭，那些盘踞在日喀则的豪强尽数俯首归降。旌旗蔽日，甲光映雪；锐卒呼啸，山河震颤。终于，唐蕃战争在我们这一代的手中得到终结，百年宿怨一朝雪，万里封疆尽属唐。节度使在布达拉宫洒盐一把，虽不可拟飞雪，却也可以告慰百年来的英魂了吧。',
        ],
        confirmLabel: '向新的边疆继续进军！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_potala.dds' },
      },
    },
  ],
  [
    {
      id: 'hami',
      title: '进驻哈密',
      sites: ['hami'],
      event: {
        kicker: '归义军再征服！ · 重占北庭故地',
        title: '进驻哈密',
        quote: '在吐蕃占领北庭的接近一百年后，另一批汉人军队终于重新占领北庭故地，希望这一次就是永远。',
        paragraphs: [
          '天山积雪默默注视了百年的沧桑，北庭都护府的断壁残垣曾是孤悬塞外最悲壮的注脚。昔日音书断绝，白头老兵望断东归路，只留下一曲《秦王破阵乐》散落在风沙之中。而今，归义军的铁骑终于踏碎了西域的沉寂，荡涤腥膻，重整河山！当那面旌旗在城头猎猎作响，那个大唐又回来了，随着丝路畅通，官军在恢复行政管辖后的第一道手令极为务实：即刻打通哈密瓜与烤羊肉串的加急物流专线。毕竟，军队是建立在胃袋上的。',
        ],
        confirmLabel: '向新的边疆继续进军！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_scenes/changchun_walk.dds' },
      },
    },
    {
      id: 'turpan',
      title: '恢复高昌镇',
      sites: ['turpan'],
      event: {
        kicker: '归义军再征服！ · 西域高昌',
        title: '恢复高昌镇',
        quote: '自安史之乱以后，汉人的武装力量被永久驱逐出了高昌国，匈奴的骑士，突厥的牙帐，塔吉克商人的驼铃，那些都是很好很好的，可我偏偏不喜欢。',
        paragraphs: [
          '八百里火焰山，灼烧的不仅是西域的砂石，更是遗民那一颗颗早已干涸的望归之心。自安西四镇化为史书中的尘埃，高昌——这座丝路上的璀璨明珠，已在异域的驼铃声中迷失太久。今朝，归义军的铁骑踏破热浪，赤色旌旗与天山的晚霞争辉，胡笳声歇，汉家鼙鼓重响于交河故垒之间。将士们擦着额头的汗水，望着葡萄沟里晶莹剔透的马奶提子，心中不禁感慨：这昭昭天命终究是物有所值啊。毕竟，想要在这里治理天下，光靠一腔热血是不够的，还得靠足够甜的哈密瓜和葡萄干来抚慰这跨越千年的燥热。',
        ],
        confirmLabel: '向新的边疆继续进军！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_story/changchun_restoration_realm.dds' },
      },
    },
    {
      id: 'kucha',
      title: '收复龟兹',
      sites: ['kucha'],
      event: {
        kicker: '归义军再征服！ · 安西咽喉',
        title: '收复龟兹',
        quote: '轮台东门送君去，去时雪满天山路。山回路转不见君，雪上空留马行处。',
        paragraphs: [
          '自安西四镇沦陷，这片“无山不带雪”的形胜之地便在风沙中空守了百年。今日，归义军的旌旗终于越过戈壁，如赤色洪流般涌入焉耆，宣告着正朔的回归与社稷的重光。博斯腾湖的碧波中，百姓欢呼之声震动了沉睡的佛窟。无论如何，随着这处丝路咽喉的收复，通往碎叶城的道路已不再遥远，大唐的荣光，或者节度使的荣光，终将如这西域的烈日般，再次普照万方。',
        ],
        confirmLabel: '向新的边疆继续进军！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_story/hm_military_parade_north_china_expansion.dds' },
      },
    },
  ],
  [
    {
      id: 'yangguan',
      title: '守住阳关',
      sites: ['yangguan'],
      event: {
        kicker: '归义军再征服！ · 巩固鄯善前线',
        title: '守住阳关',
        quote: '黄沙百战穿金甲，不破楼兰终不还',
        paragraphs: [
          '楼兰故地，流沙曾掩埋了多少汉家旌节？自吐蕃陆沉，河西隔绝，这鄯善镇便是扼守南道、通联安西的咽喉。昔日长河落日，唯余黄沙漫漫，诉说着王化久缺的苍凉。而今，官军铁骑踏破罗布泊的死寂，陌刀霜寒，劈开了千年的尘封。当“归义”的大旗再次插上若羌的城头，那不仅仅是版图的收复，更是华夏衣冠对西域故土的庄严宣告——天命昭昭，虽远必诛！',
          '有趣的是，将士们在清理残垣时，发现此地特产的红枣林竟生机勃勃。随军的后勤官已在规划将这“若羌灰枣”作为特供补给，打上“西域限定”的标签发往长安。想必那些在兴庆宫里举办女子乐队茶话会的大人物们，定会为了这口美容养颜的贡品，不会再发烦人的诏令了吧？',
        ],
        confirmLabel: '向新的边疆继续进军！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_scenes/changchun_bookmark.dds' },
      },
    },
    {
      id: 'khotan',
      title: '收复于阗镇',
      sites: ['khotan'],
      event: {
        kicker: '归义军再征服！ · 昆仑玉河',
        title: '收复于阗镇',
        quote: '对于已经沦陷百年的旧日边疆，归义军的征战驱散了往日的悲惨回忆，正因如此，我确定，我将在史书上留下自己的名字！',
        paragraphs: [
          '昆仑之玉蒙尘久矣。昔日李圣天以“大唐宗属”自居，誓守西陲，然岁月侵蚀，佛国金像斑驳，此处不仅是丝路南道的咽喉，更是华夏衣冠在西域最后的倔强记忆。今朝王师西进，归义军的旌旗再次飘扬在玉河之畔。如今正朔重归，天命昭昭，在重建安西四镇的宏伟蓝图之外，后勤部门似乎更为兴奋：她们迅速垄断了羊脂玉的开采权，并宣布将用本地特产的大红枣研发一款“昆仑补气快乐水”，以此作为犒赏三军的绝对主力饮品。',
        ],
        confirmLabel: '向新的边疆继续进军！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/event_scenes/changchun_cheer.dds' },
      },
    },
    {
      id: 'kashgar',
      title: '收复疏勒镇',
      sites: ['kashgar'],
      event: {
        kicker: '归义军再征服！ · 葱岭盘橐',
        title: '收复疏勒镇',
        quote: '而疏勒之水将继续流淌',
        paragraphs: [
          '葱岭的风雪已吹过千年，自裴雷河畔的战鼓沉寂，疏勒便成了大唐遗民梦中遥不可及的彼岸。昔日班定远投笔从戎、威震西域的盘橐城，在漫长的岁月里只剩下风沙的呜咽。但今日，归义军的旌旗终于越过了塔克拉玛干的热浪，如赤色的狂潮般涌入这座绿洲古城。在胜利的威望之下，大唐特使最关心的只有一件事：这里甜得掉牙的无花果和石榴能否作为贡品加急送往长安？',
        ],
        confirmLabel: '向新的边疆继续进军！',
        cg: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_kashgar_hive.dds' },
      },
    },
  ],
];

export const suye = {
  id: 'suyab',
  title: '收服碎叶',
  sites: ['suyab'],
  event: {
    kicker: '西北有孤忠 · 万里安西',
    title: '碎叶开远碑',
    quote: '此去长安九千九百九十里，戎人可免万里之行',
    paragraphs: [
      '当打着中原军队旗帜的军团再度攻陷碎叶，连远在万里之外的长安朝廷也受到了震撼，节度使张长春派遣使者前往长安，在天子的应允下在长安城外的开远门拓印碑文，再带到九千九百九十里外的碎叶，以最好的工匠，最快的速度拓写虞世南的碑文。最后的安西二字则被划去，由张长春亲自书写长安二字代替，于是碑文变成了“此去长安九千九百九十里，戎人可免万里之行”。',
      '也许某种意义上来说，碑文的内容相当僭越，几乎称得上长春进军长安的自白书，但是当现在的一切化为尘土，我们的后人看到这个碑文时，也许只会感受到一种无比的自豪之情吧？',
      '【慧彦和尚纪行碑】臣安西节度使长春，幸运的得到陛下的恩德，侥幸收复了碎叶之地，来到了高密云（高仙芝）曾经的战场，闻听了一件事——昔年怛罗斯之战，大食与天军交战。一位名为慧彦的和尚在战前劝高仙芝退兵而不得，便在战败后亲自阻挡大食兵东进，如同古时的仁王一样，站着死去。臣放眼怛罗斯的战场，无论是安西军还是大食军都成为了黄土，于是感念陛下的恩德，推及真正的仁义，从洛阳邀请少林寺的僧人作序，在石碑上刻下转述慧彦先生的教诲，是这样写的：“兵法与权谋诈术绝非一切，战争不败之法，就是避免战争的爆发。”',
    ],
    confirmLabel: '今日安西万里疆！',
    cg: { mod: '2973143830', path: 'gfx/interface/illustrations/districts/hm_steppe_stele.dds' },
  },
};

export const nodes = [hexi, ...routes.flat(), suye];

const CHANGCHUN_LORDS = new Set(['张长春〔hm_guiyi01〕', '张长春', '长春']);

// 张长春的直辖与封臣据点均计入实控；绝不依照玩家姓名、初始势力色或任务手记判定。
export function cityState(strongholds, vassals = []) {
  const owners = new Map((strongholds || []).map((s) => [s.据点编号, s.直属领主]));
  const held = new Set();
  const subjects = new Set(vassals.map(v => v.code));
  for (const id of Object.keys(cities)) {
    const lord = owners.get('s_' + id);
    if (CHANGCHUN_LORDS.has(lord) || subjects.has('s_' + id)) held.add(id);
  }
  const result = new Map();
  function check(node, parents) {
    const ready = parents.every((p) => result.get(p.id).done);
    const count = node.sites.filter((id) => held.has(id)).length;
    result.set(node.id, { parents, ready, count, done: ready && count === node.sites.length });
  }
  check(hexi, []);
  for (const line of routes) line.forEach((node, i) => check(node, [i ? line[i - 1] : hexi]));
  check(suye, [routes[1].at(-1), routes[2].at(-1)]);
  return { held, result };
}

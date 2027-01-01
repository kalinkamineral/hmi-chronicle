// 核心舰娘视觉 DNA 词典、三池（战舰少女R / 明日方舟 / 少女前线）NAI 角色 Tag 映射与人物提取
// 无幼年称谓；规范名：张长春、张赤城、曹海圻、朱邪鞍山等
import { WSG_ROSTER, ARK_ROSTER, GFL_ROSTER } from './cg-roster.mjs?v=bf7a177f';

export const CORE_CHARACTER_DNA = Object.freeze({
  张长春: {
    name: '张长春',
    id: 'wsg_Changchun',
    naiTag: 'changchun (warship girls r)',
    aliases: ['长春', '张长春（归义）', '归义节度使张长春'],
    dna: '1girl, changchun (warship girls r), silver white long hair with faint pinkish purple tint, side swept bangs, twin small buns, crimson red eyes, red ribbon hair ornament with turquoise bead, red mandarin collar short chinese dress with gold trim and frog buttons, silver anchor emblem, white wide sleeves with pink lining, colorful butterfly waist ornament, white thighhighs, red mary janes, wearing curved chinese saber at waist',
  },
  张赤城: {
    name: '张赤城',
    id: 'wsg_Akagi',
    naiTag: 'akagi (warship girls r)',
    aliases: ['赤城', '张赤城'],
    dna: '1girl, akagi (warship girls r), jet black long straight hair with faint brown tips, blunt bangs, pointed ears with light brown inner ears, reddish brown eyes, small pink flower hair ornament, red cord tassel, black and red crossed collar top, dark grey wide sleeves with red and white stripes, black and red long skirt, white tabi socks, red strap geta, holding traditional longbow',
  },
  曹海圻: {
    name: '曹海圻',
    id: 'wsg_HaiChi',
    naiTag: 'hai chi (warship girls r)',
    aliases: ['海圻', '曹海圻'],
    dna: '1girl, hai chi (warship girls r), dark brown near-black very long hair in twin buns splitting into two knee-length locks, vermilion red eyes, twin red ribbons with gold rings, crimson and white mandarin collar long robe with gold embroidery, twin golden dragons embroidered on chest, large white silk bow at back waist, detached fingerless white long sleeves, white thighhighs, red crisscross strap shoes',
  },
  朱邪鞍山: {
    name: '朱邪鞍山',
    id: 'wsg_Anshan',
    naiTag: 'anshan (warship girls r)',
    aliases: ['鞍山', '朱邪鞍山'],
    dna: '1girl, anshan (warship girls r), pale ice blue slightly wavy tied hair, violet eyes, white peaked military cap with black visor and red star emblem, white belted military uniform with blue sailor collar and red neckerchief, dark blue long cape with light blue lining and gold clasps, brown leather belt with brass buckle, white gloves, dark stockings, white tall boots',
  },
  列克星敦: {
    name: '列克星敦',
    id: 'wsg_Lexington',
    naiTag: 'lexington (warship girls r)',
    aliases: ['太太', '列克星敦', '列克星敦(CV-2)'],
    dna: '1girl, lexington (warship girls r), pale blonde long hair with thin side braids, lake blue eyes, blue feather and red ribbon hair ornament, white fur-trimmed shawl, crimson lion crest with gold cord accents, sea blue cloak with silver clasps, elegant navy noblewoman attire',
  },
  Z1: {
    name: 'Z1',
    id: 'wsg_Z1',
    naiTag: 'z1 leberecht maass (warship girls r)',
    aliases: ['蕾贝尔', '蕾贝尔·诺蒂卡斯', 'Z1'],
    dna: '1girl, z1 leberecht maass (warship girls r), chestnut brown high ponytail, bright azure blue round eyes, golden Z hairclip, off-white sleeveless double-breasted military top with gold buttons and red mandarin collar, wide brown leather belt with hanging keys, black stocking on left leg, white boots with belt strap on right leg',
  },
  伦道夫: {
    name: '伦道夫',
    id: 'wsg_Randolph',
    naiTag: '',
    aliases: ['伦道夫·亚辛', '伦道夫'],
    dna: '1girl, silver white waist-length wavy hair, black ribbon, pale cyan-green slender eyes, white turtleneck burgundy spliced top, black short capelet and long dark-red-lined cloak, triple leather belts carrying sacred flame medallion, black pleated skirt, dark grey thighhighs, black gloves, black high heels',
  },
  初夏: {
    name: '初夏',
    id: 'wsg_Hatsunatsu',
    naiTag: '',
    aliases: ['初夏·穆斯里姆', '初夏'],
    dna: '1girl, sakura pink very long hair tied high, warm brownish-grey eyes, deep red ribbon with white feather ornament, white crossed-collar top with red trim, detached wide white sleeves with red cords and gold bells, crimson pleated skirt with large bow, white stockings, red-strap platform shoes',
  },
  大凤: {
    name: '大凤',
    id: 'wsg_Taihou',
    naiTag: 'taihou (warship girls r)',
    aliases: ['大凤'],
    dna: '1girl, taihou (warship girls r), coral red high twintails, blunt bangs, ahoge, teal eyes, small white cap with blue trim and red-white striped bow, blue sailor collar with red neckerchief, short white top, pale cyan-white wide-sleeved outer coat, blue pleated skirt, dark thighhighs wrapped with silver-grey ribbons',
  },
  声望: {
    name: '声望',
    id: 'wsg_Renown',
    naiTag: 'renown (warship girls r)',
    aliases: ['声望', '安条克大公·声望'],
    dna: '1girl, renown (warship girls r), pale blonde shoulder-length inward-curled hair, heterochromia right blue eye left golden-brown eye, white frilled headband, dark blue headphones, black puff-sleeve dress with white collar, short black necktie, white bib apron, white gloves, dark stockings, black ankle boots',
  },
});

const CORE_BY_ID = new Map();
const ALIAS_TO_CANONICAL = new Map();
for (const entry of Object.values(CORE_CHARACTER_DNA)) {
  if (entry.id) CORE_BY_ID.set(entry.id, entry);
  ALIAS_TO_CANONICAL.set(entry.name.toLowerCase(), entry.name);
  for (const alias of entry.aliases) {
    ALIAS_TO_CANONICAL.set(String(alias).toLowerCase(), entry.name);
  }
}

// 经 NovelAI 官方 suggest-tags 核验的少数特例纠偏表（含连写/空格/撇号/改造/联动）
const WSG_TAG_OVERRIDES = Object.freeze({
  wsg_Changchun: 'changchun (warship girls r)',
  wsg_Anshan: 'anshan (warship girls r)',
  wsg_Z1: 'z1 leberecht maass (warship girls r)',
  wsg_Z16: 'z16 friedrich eckoldt (warship girls r)',
  wsg_HaiChi: 'hai chi (warship girls r)',
  wsg_ChungKing: 'chongqing (warship girls r)',
  wsg_NingHai: 'ning hai (warship girls r)',
  wsg_PingHai: 'ping hai (warship girls r)',
  wsg_YatSen: 'yat sen (warship girls r)',
  wsg_YingSwei: 'ying swei (warship girls r)',
  wsg_ChaoHo: 'chao ho (warship girls r)',
  wsg_Yukikaze: 'yukikaze (warship girls r)',
  wsg_Lexington: 'lexington (warship girls r)',
  wsg_newLexington: 'lexington (cv-16) (warship girls r)',
  wsg_OBannon: "o'bannon (warship girls r)",
  wsg_OHiggins: "o'higgins (warship girls r)",
  wsg_WilliamDPorter: 'william d porter (warship girls r)',
  wsg_SamuelBRoberts: 'samuel b roberts (warship girls r)',
  wsg_CharlesAusbrne: 'charles ausburne (warship girls r)',
  wsg_StGeogre: 'saint george (warship girls r)',
  wsg_StLouis: 'st. louis (warship girls r)',
  wsg_StLo: 'st. lo (warship girls r)',
  wsg_JeannedArc: "jeanne d'arc (warship girls r)",
  wsg_DucadAosta: "duca d'aosta (warship girls r)",
  wsg_mistOyodo: 'ooyodo (warship girls r)',
  wsg_mistGlorious: 'glorious (warship girls r)',
  wsg_mistShangrila: 'shangri-la (warship girls r)',
  wsg_ENEnterprise: 'enterprise (warship girls r)',
  wsg_oldLaffey: 'laffey (warship girls r)',
  wsg_oldBlucher: 'blucher (warship girls r)',
  wsg_oldLion: 'lion (warship girls r)',
  wsg_OldSouthDakota: 'south dakota (warship girls r)',
  wsg_oldShimakaze: 'shimakaze (warship girls r)',
  wsg_oldChicago: 'chicago (warship girls r)',
  wsg_newArkRoyal: 'ark royal (warship girls r)',
  wsg_newSevastopol: 'sevastopol (warship girls r)',
  wsg_KPSevastopol: 'sevastopol (warship girls r)',
  wsg_NewWasp: 'wasp (warship girls r)',
  wsg_NewCoralsea: 'coral sea (warship girls r)',
  wsg_Coralsea: 'coral sea (warship girls r)',
  wsg_BcIndomitable: 'indomitable (warship girls r)',
  wsg_ClDeutschland: 'deutschland (warship girls r)',
  wsg_dLNorfolk: 'norfolk (warship girls r)',
  wsg_ddBravyy: 'bravyy (warship girls r)',
  wsg_CVAQueenElizabeth: 'queen elizabeth (warship girls r)',
  wsg_TigreDD: 'tigre (warship girls r)',
  wsg_Juneau119: 'juneau (warship girls r)',
  wsg_Incomparable1915: 'incomparable (warship girls r)',
  wsg_FranklinDRoosevelt: 'franklin d. roosevelt (warship girls r)',
  wsg_VeinticincdeMayo: 'veinticinco de mayo (warship girls r)',
  wsg_Soobrazitel: 'soobrazitelny (warship girls r)',
  wsg_JiNan: 'jinan (warship girls r)',
  wsg_JiuJiang: 'jiujiang (warship girls r)',
  wsg_Randolph: '',
  wsg_Hatsunatsu: '',
});

const ARK_TAG_OVERRIDES = Object.freeze({
  ark_Kaltsit: "kal'tsit (arknights)",
  ark_KaltsitEsperanta: "kal'tsit (arknights)",
  ark_Chen: "ch'en (arknights)",
  ark_ChentheHolungday: "ch'en the holungday (arknights)",
  ark_ChenTheDawnstreak: "ch'en (arknights)",
  ark_Wisadel: "wis'adel (arknights)",
  ark_Hoolheyak: "ho'olheyak (arknights)",
  ark_Pozemka: 'pozyomka (arknights)',
  ark_Durnar: 'dur-nar (arknights)',
  ark_Truth: 'istina (arknights)',
  ark_Poca: 'rosa (arknights)',
  ark_SiegeKing: 'siege (arknights)',
  ark_SilverAsh: 'silverash (arknights)',
  ark_SilverAshTheReignfrost: 'silverash (arknights)',
  ark_ShiraYuki: 'shirayuki (arknights)',
  ark_GreyThroat: 'greythroat (arknights)',
  ark_FEater: 'feater (arknights)',
  ark_MrNothing: 'mr. nothing (arknights)',
  ark_MissChristine: 'christine (arknights)',
  ark_CivilightEterna: 'theresa (arknights)',
  ark_AmiyaGuard: 'amiya (guard) (arknights)',
  ark_AmiyaMedic: 'amiya (medic) (arknights)',
  ark_Lancet2: 'lancet-2 (arknights)',
  ark_Castle3: 'castle-3 (arknights)',
  ark_THRMEX: 'thermal-ex (arknights)',
  ark_UOfficial: 'u-official (arknights)',
  ark_Friston3: 'friston-3 (arknights)',
  ark_PhonoR0: 'phonor-0 (arknights)',
  ark_CONFESS47: 'confess-47 (arknights)',
  ark_Mon3tr: 'mon3tr (arknights)',
  ark_KirinRYato: 'kirin r yato (arknights)',
  ark_RathalosSNoirCorne: 'noir corne (arknights)',
  ark_ExusiaiNewCovenant: 'exusiai the new covenant (arknights)',
  ark_LeiziThunderbringer: 'leizi (arknights)',
  ark_FangtheFireSharpened: 'fang the fire-sharpened (arknights)',
  ark_PramanixThePrerita: 'pramanix the prerita (arknights)',
  ark_HoshigumatheBreacher: 'hoshiguma the breacher (arknights)',
  ark_VioletMizutsuneOrchid: 'orchid (arknights)',
  ark_ZinogreSCatapult: 'catapult (arknights)',
  // 联动干员精确原 IP Tag
  ark_Marcille: 'marcille donato',
  ark_Laios: 'laios touden',
  ark_Senshi: 'senshi (dungeon meshi)',
  ark_Chilchuck: 'chilchuck tims',
  ark_Ash: 'ash (rainbow six siege)',
  ark_Ela: 'ela (rainbow six siege)',
  ark_Blitz: 'blitz (rainbow six siege)',
  ark_Frost: 'frost (rainbow six siege)',
  ark_Tachanka: 'tachanka (rainbow six siege)',
  ark_Iana: 'iana (rainbow six siege)',
  ark_Doc: 'doc (rainbow six siege)',
  ark_Fuze: 'fuze (rainbow six siege)',
  ark_LuoXiaohei: 'luo xiaohei',
  ark_NineColoredDeer: 'nine-colored deer',
  ark_Oblivionis: 'togawa sakiko',
  ark_Mortis: 'wakaba mutsumi',
  ark_Doloris: 'misumi uika',
  ark_Amoris: 'yuutenji nyamu',
  ark_Timoris: 'yahata umiri',
});

const GFL_TAG_OVERRIDES = Object.freeze({
  tactics_GF357: 'astra revolver',
  tactics_GF06TypeSMG: 'cf05',
  tactics_GF4type: 'type 4',
  tactics_GF561type: 'type 56-1',
  tactics_GF56typeR: 'type 56 carbine',
  tactics_GF59type: 'type 59',
  tactics_GF63type: 'type 63',
  tactics_GF64type: 'type 64',
  tactics_GF6P62: '6p62',
  tactics_GF79type: 'type 79',
  tactics_GF80type: 'type 80',
  tactics_GF81typeR: 'type 81 carbine',
  tactics_GF88type: 'hanyang type 88',
  tactics_GF92type: 'type 92',
  tactics_GF95type: 'type 95',
  tactics_GF97type: 'type 97',
  tactics_GF97typeS: 'type 97 shotgun',
  tactics_GF98K: 'kar98k',
  tactics_GF9A91: '9a-91',
  tactics_GF93R: '93r',
  tactics_AR15: 'st ar-15',
  tactics_M4SOPMODII: 'm4 sopmod ii',
  tactics_M1903: 'springfield',
  tactics_M1: 'm1 garand',
  tactics_M1891: 'mosin-nagant',
  tactics_MLEMK1: 'lee-enfield',
  tactics_M1928A1: 'thompson',
  tactics_M1873: 'colt revolver',
  tactics_M1895MG: 'nagant revolver',
  tactics_M1895: 'm1895 cb',
  tactics_KP31: 'suomi',
  tactics_AR: 'galil',
  tactics_APS: 'stechkin',
  tactics_PM: 'makarov',
  tactics_TT33: 'tokarev',
  tactics_SPS: 'serdyukov',
  tactics_VZ61: 'skorpion',
  tactics_PDW: 'honey badger',
  tactics_MicroUZI: 'micro uzi',
  tactics_FN57: 'five-seven',
  tactics_FNFAL: 'fal',
  tactics_FNFNC: 'fnc',
  tactics_FNSPR: 'spr a3g',
  tactics_FN49: 'fn-49',
  tactics_FNP9: 'fnp-9',
  tactics_BrenMK: 'bren',
  tactics_BrowningHP: 'hp-35',
  tactics_CBJMS: 'c-ms',
  tactics_CETME556: 'model l',
  tactics_DTASRS: 'srs',
  tactics_HKCAWS: 'caws',
  tactics_Ithaca37: 'm37',
  tactics_M249SAW: 'm249 saw',
  tactics_M870P: 'm870',
  tactics_MAB38: 'beretta model 38',
  tactics_Carcano1891: 'carcano m1891',
  tactics_Carcano1938: 'carcano m91/38',
  tactics_ChauchatM1915: 'chauchat',
  tactics_MondragonM1908: 'mondragon m1908',
  tactics_Grizzly: 'grizzly mkv',
  tactics_Welrod: 'welrod mkii',
  tactics_StenMK2: 'sten mkii',
  tactics_ASVAL: 'as val',
  tactics_AKAlfa: 'ak-alfa',
  tactics_AUGPARA: 'aug para',
  tactics_SAT8: 's.a.t.8',
  tactics_SuperShorty: 'super-shorty',
  tactics_SuperSASS: 'super sass',
  tactics_Thunder50: 'thunder',
  tactics_VSK: 'vsk-94',
  tactics_KAC: 'kac-pdw',
  tactics_OC44: 'ots-44',
  tactics_OTs12: 'ots-12',
  tactics_OTs14: 'ots-14',
  tactics_OTs39: 'ots-39',
  tactics_ZastavaM21: 'zas m21',
  tactics_ZasM76: 'zas m76',
  tactics_Type64AR: 'howa type 64',
  tactics_HowaType89: 'howa type 89',
  tactics_Type03: 'type 03',
  tactics_Type100: 'type 100',
  tactics_Type62: 'type 62',
  tactics_Type88: 'type 88',
  tactics_Type82S: 'type 82',
  tactics_IWS2000: 'iws 2000',
  tactics_USPCompact: 'usp compact',
  tactics_AK12: 'ak-12',
  tactics_AK15: 'ak-15',
  tactics_AK47: 'ak-47',
  tactics_AK74U: 'ak-74u',
  tactics_AK74M: 'ak74m',
  tactics_AN94: 'an-94',
  tactics_AA12: 'aa-12',
  tactics_A91: 'a-91',
  tactics_A545: 'a-545',
  tactics_AEK999: 'aek-999',
  tactics_AR57: 'ar-57',
  tactics_AR18: 'ar-18',
  tactics_DP12: 'dp-12',
  tactics_DP28: 'dp28',
  tactics_DSR50: 'dsr-50',
  tactics_SPAS12: 'spas-12',
  tactics_SPAS15: 'spas-15',
  tactics_Saiga12: 'saiga-12',
  tactics_PP19: 'pp-19',
  tactics_PP1901: 'pp-19-01',
  tactics_PP2000: 'pp-2000',
  tactics_PP90: 'pp-90',
  tactics_PPS43: 'pps-43',
  tactics_PPsh41: 'ppsh-41',
  tactics_PPD40: 'ppd-40',
  tactics_PA15: 'pa-15',
  tactics_NTW20: 'ntw-20',
  tactics_RPK16: 'rpk-16',
  tactics_RPK203: 'rpk-203',
  tactics_SR3MP: 'sr-3mp',
  tactics_SR2: 'sr-2',
  tactics_SV98: 'sv-98',
  tactics_SVT38: 'svt-38',
  tactics_T5000: 't-5000',
  tactics_TAC50: 'tac-50',
  tactics_TAR21: 'tar-21',
  tactics_USAS12: 'usas-12',
  tactics_ZB26: 'zb-26',
  tactics_QBZ191: 'qbz-191',
  tactics_QBU88: 'qbu-88',
  tactics_QBU191: 'qbu-191',
  tactics_SCARH: 'scar-h',
  tactics_SCARL: 'scar-l',
  tactics_SIGMCX: 'sig mcx',
  tactics_Delisle: 'de lisle',
  tactics_HS50: 'hs.50',
  tactics_JS9mm: 'js 9',
  tactics_JS127: 'js05',
  tactics_MAC10: 'mac-10',
  tactics_EVO3: 'evo 3',
  tactics_FX05: 'fx-05',
  tactics_FP6: 'fp-6',
  tactics_EM2: 'em-2',
  tactics_PM06: 'pm-06',
  tactics_SPP1: 'spp-1',
  tactics_SIG510: 'sig-510',
  tactics_C93: 'c-93',
  tactics_CZ805: 'cz-805',
  tactics_MP446: 'mp-446',
  tactics_MP443: 'mp-443',
  tactics_MP448: 'mp-448',
  tactics_ZIP22: 'zip.22',
  tactics_wz29: 'wz.29',
  tactics_wz63: 'wz.63',
  tactics_R5RGP: 'r5',
  tactics_RexZero1: 'rex zero 1',
  tactics_Gm6Lynx: 'gm6 lynx',
  tactics_Ash127: 'ash-12.7',
  tactics_M26MASS: 'm26-mass',
  tactics_TavorTS12: 'ts12',
  tactics_MandP9: 'm&p9',
  tactics_HecateII: 'hecate ii',
  tactics_MartiniHenry: 'martini-henry',
  tactics_K3: 'k3',
  tactics_K31: 'k31',
});

const ARK_MALE_IDS = new Set([
  'ark_12F', 'ark_Flamebringer', 'ark_SilverAsh', 'ark_Hellagur', 'ark_Courier', 'ark_Matterhorn',
  'ark_Gnosis', 'ark_Steward', 'ark_Adnachiel', 'ark_Ansel', 'ark_Aak', 'ark_Hung', 'ark_Phantom',
  'ark_Greyy', 'ark_Mountain', 'ark_Arene', 'ark_Jaye', 'ark_Executor', 'ark_Midnight', 'ark_Spot',
  'ark_Thorns', 'ark_Ayerscarpe', 'ark_Lee', 'ark_Bison', 'ark_Aosta', 'ark_Chiave', 'ark_Ethan',
  'ark_Broca', 'ark_Leonhardt', 'ark_Sesa', 'ark_Elysium', 'ark_Vigil', 'ark_Windflit', 'ark_Mizuki',
  'ark_MrNothing', 'ark_Blitz', 'ark_Tachanka', 'ark_Qanipalaat', 'ark_Passenger', 'ark_Tequila',
  'ark_Bobbing', 'ark_Corroserum', 'ark_Humus', 'ark_Insider', 'ark_Diamante', 'ark_NoirCorne',
  'ark_Rangers', 'ark_GreyytheLightningbearer', 'ark_RathalosSNoirCorne', 'ark_ExecutortheExFoedere',
  'ark_ThornstheLodestar', 'ark_Tragodia', 'ark_SilverAshTheReignfrost', 'ark_Chongyue', 'ark_Yu',
  'ark_Wang', 'ark_Lessing', 'ark_Puzzle', 'ark_Shalem', 'ark_Enforcer', 'ark_Chestnut', 'ark_Lumen',
  'ark_Ebenholz', 'ark_Czerny', 'ark_Minimalist', 'ark_Totter', 'ark_Mlynar', 'ark_LuoXiaohei',
  'ark_Stainless', 'ark_Hoederer', 'ark_Bryophyta', 'ark_Verdant', 'ark_Bassline', 'ark_Harold',
  'ark_Wanqing', 'ark_ZuoLe', 'ark_Doc', 'ark_Fuze', 'ark_Odda', 'ark_Logos', 'ark_SandReckoner',
  'ark_Laios', 'ark_Senshi', 'ark_Chilchuck', 'ark_Ulpianus', 'ark_Mitm', 'ark_TinMan', 'ark_Nowell',
  'ark_SanktaMiksaparato', 'ark_RecordKeeper', 'ark_Matsukiri', 'ark_Mechanist', 'ark_Pedro', 'ark_Roland',
]);

const ARK_ROBOT_IDS = new Set([
  'ark_Lancet2', 'ark_Castle3', 'ark_THRMEX', 'ark_JusticeKnight',
  'ark_Friston3', 'ark_PhonoR0', 'ark_CONFESS47', 'ark_GALLUS2',
]);

function splitCamelWords(raw) {
  return String(raw || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function derivePoolNaiTag(pool, id) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return '';
  if (pool === 'wsg') {
    if (Object.hasOwn(WSG_TAG_OVERRIDES, cleanId)) return WSG_TAG_OVERRIDES[cleanId];
    const body = cleanId
      .replace(/^wsg_/, '')
      .replace(/([a-z])(of|da|de|di|von|van|degli)([A-Z])/g, '$1 $2 $3');
    const spaced = splitCamelWords(body).toLowerCase();
    return spaced ? `${spaced} (warship girls r)` : '';
  }
  if (pool === 'ark') {
    if (Object.hasOwn(ARK_TAG_OVERRIDES, cleanId)) return ARK_TAG_OVERRIDES[cleanId];
    const body = cleanId
      .replace(/^ark_/, '')
      .replace(/([a-z])the([A-Z])/g, '$1 the $2');
    const spaced = splitCamelWords(body).toLowerCase();
    return spaced ? `${spaced} (arknights)` : '';
  }
  if (pool === 'gfl') {
    if (Object.hasOwn(GFL_TAG_OVERRIDES, cleanId)) {
      const hit = GFL_TAG_OVERRIDES[cleanId];
      return hit ? `${hit} (girls' frontline)` : '';
    }
    const body = cleanId
      .replace(/^tactics_/, '')
      .replace(/([a-z])(\d)/g, '$1 $2');
    const spaced = splitCamelWords(body).toLowerCase();
    return spaced ? `${spaced} (girls' frontline)` : '';
  }
  return '';
}

function subjectPrefixForPoolEntry(pool, id) {
  if (pool === 'ark') {
    if (ARK_ROBOT_IDS.has(id)) return 'robot';
    if (ARK_MALE_IDS.has(id)) return '1boy';
  }
  return '1girl';
}

// 建立三池全量索引（按 ID 与按规范名/别名）
const ROSTER_BY_ID = new Map();
const ROSTER_BY_NAME = new Map();

function registerRoster(pool, rows) {
  for (const row of rows) {
    const [id, name, alias] = row;
    if (!id || !name) continue;
    const naiTag = derivePoolNaiTag(pool, id);
    const subject = subjectPrefixForPoolEntry(pool, id);
    const rec = Object.freeze({ id, name, alias: alias || '', pool, subject, naiTag });
    ROSTER_BY_ID.set(id, rec);
    const addKey = (k) => {
      const key = String(k || '').trim().toLowerCase();
      if (!key) return;
      if (!ROSTER_BY_NAME.has(key)) ROSTER_BY_NAME.set(key, []);
      const list = ROSTER_BY_NAME.get(key);
      if (!list.includes(rec)) list.push(rec);
    };
    addKey(name);
    if (alias) addKey(alias);
  }
}

registerRoster('wsg', WSG_ROSTER);
registerRoster('ark', ARK_ROSTER);
registerRoster('gfl', GFL_ROSTER);

export const ROSTER_STATS = Object.freeze({
  wsg: WSG_ROSTER.length,
  ark: ARK_ROSTER.length,
  gfl: GFL_ROSTER.length,
  total: WSG_ROSTER.length + ARK_ROSTER.length + GFL_ROSTER.length,
});

function extractPrototypeId(row) {
  if (!row || typeof row !== 'object') return '';
  const hay = `${row.过往经历 || ''} ${row.备注 || ''}`;
  const m = /【原型：([^】]+)】/.exec(hay);
  return m ? m[1].trim() : '';
}

function inferPoolHintFromRow(row) {
  if (!row || typeof row !== 'object') return '';
  const proto = extractPrototypeId(row);
  if (proto.startsWith('wsg_')) return 'wsg';
  if (proto.startsWith('ark_')) return 'ark';
  if (proto.startsWith('tactics_')) return 'gfl';
  const text = `${row.角色类型 || ''} ${row.身份 || ''} ${row.一句话介绍 || ''} ${row.过往经历 || ''}`;
  if (/格里芬|战术人形/.test(text)) return 'gfl';
  if (/罗德岛|泰拉干员/.test(text)) return 'ark';
  if (/舰娘|战舰/.test(text)) return 'wsg';
  return '';
}

export function resolvePoolCharacter(nameOrId, { poolHint = '' } = {}) {
  const raw = String(nameOrId || '').trim();
  if (!raw) return null;
  const byId = ROSTER_BY_ID.get(raw);
  if (byId) return byId;
  const candidates = ROSTER_BY_NAME.get(raw.toLowerCase());
  if (!candidates || !candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  if (poolHint) {
    const hit = candidates.find((c) => c.pool === poolHint);
    if (hit) return hit;
  }
  return candidates[0];
}

function stripParens(name) {
  return String(name || '').replace(/[（(][^）)]*[）)]/g, '').trim();
}

export function canonicalCharacterName(rawName) {
  const s = String(rawName || '').trim();
  if (!s) return '';
  const direct = ALIAS_TO_CANONICAL.get(s.toLowerCase());
  if (direct) return direct;
  if (ROSTER_BY_NAME.has(s.toLowerCase())) {
    return ROSTER_BY_NAME.get(s.toLowerCase())[0].name;
  }
  const stripped = stripParens(s);
  const hitStripped = ALIAS_TO_CANONICAL.get(stripped.toLowerCase());
  if (hitStripped) return hitStripped;
  const parts = stripped.split(/[·•\s—-]+/).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const hit = ALIAS_TO_CANONICAL.get(parts[i].toLowerCase());
    if (hit) return hit;
  }
  return stripped || s;
}

function fallbackTagsFromTableRow(row) {
  if (!row || typeof row !== 'object') return '';
  const parts = [];
  const gender = String(row.性别 || '');
  if (/男/.test(gender)) parts.push('1boy');
  else parts.push('1girl');
  const text = `${row.外貌特征 || ''} ${row.身份 || ''}`;
  if (/银发|白发|银白/.test(text)) parts.push('silver hair');
  else if (/黑发|乌发|墨发/.test(text)) parts.push('black hair');
  else if (/金发|浅金/.test(text)) parts.push('blonde hair');
  else if (/红发|绯发|珊瑚/.test(text)) parts.push('red hair');
  else if (/蓝发|冰蓝/.test(text)) parts.push('blue hair');
  else if (/粉发|樱粉/.test(text)) parts.push('pink hair');
  else if (/棕发|栗发|褐发/.test(text)) parts.push('brown hair');
  if (/长发/.test(text)) parts.push('long hair');
  else if (/短发/.test(text)) parts.push('short hair');
  if (/甲|铠|军装|战甲|戎装/.test(text)) parts.push('historical armor, military attire');
  else if (/道袍|长袍|官袍|儒衫|唐装|汉服/.test(text)) parts.push('traditional medieval east asian robe');
  else parts.push('historical medieval attire');
  return parts.join(', ');
}

function findSaveRowForName(rawName, canonical, save) {
  if (!save?.tables) return { row: null, isHero: false };
  const hero = save.tables.protagonist?.[0];
  if (hero && (hero.姓名 === rawName || canonicalCharacterName(hero.姓名) === canonical)) {
    return { row: hero, isHero: true };
  }
  const chars = save.tables.characters || [];
  const exact = chars.find((c) => c.姓名 === rawName);
  if (exact) return { row: exact, isHero: false };
  const byCanon = chars.find((c) => canonicalCharacterName(c.姓名) === canonical);
  if (byCanon) return { row: byCanon, isHero: false };
  const rawBase = stripParens(rawName).toLowerCase();
  if (rawBase) {
    const byBase = chars.find((c) => stripParens(c.姓名).toLowerCase() === rawBase);
    if (byBase) return { row: byBase, isHero: false };
  }
  return { row: null, isHero: false };
}

function formatPoolDna(rec, row = null) {
  const genderFromRow = row && /男/.test(String(row.性别 || '')) ? '1boy' : '';
  const subject = rec.subject === 'robot' ? 'robot' : (genderFromRow || rec.subject || '1girl');
  if (rec.naiTag) {
    return `${subject}, ${rec.naiTag}`;
  }
  return row ? fallbackTagsFromTableRow(row) : `${subject}, detailed face`;
}

export function resolveCharacterDna(name, { save = null } = {}) {
  const raw = String(name || '').trim();
  if (!raw) return null;

  // 0. 直接传三池原型 ID（如 wsg_Changchun / ark_Amiya / tactics_HK416）
  if (ROSTER_BY_ID.has(raw)) {
    const coreHit = CORE_BY_ID.get(raw);
    if (coreHit) {
      return { name: coreHit.name, dna: coreHit.dna, naiTag: coreHit.naiTag, source: 'core' };
    }
    const rec = ROSTER_BY_ID.get(raw);
    return { name: rec.name, dna: formatPoolDna(rec), naiTag: rec.naiTag, source: rec.pool, id: rec.id };
  }

  const canonical = canonicalCharacterName(raw);
  if (!canonical) return null;
  const { row, isHero } = findSaveRowForName(raw, canonical, save);

  // 1. 存档行带【原型：...】时优先按精确原型 ID 命中（完美消除跨池重名与同舰异型如 CV-16 / 闪电）
  const protoId = extractPrototypeId(row);
  if (protoId) {
    const coreByProto = CORE_BY_ID.get(protoId);
    if (coreByProto) {
      return { name: coreByProto.name, dna: coreByProto.dna, naiTag: coreByProto.naiTag, source: 'core', id: protoId };
    }
    const recByProto = ROSTER_BY_ID.get(protoId);
    if (recByProto) {
      return { name: row?.姓名 || recByProto.name, dna: formatPoolDna(recByProto, row), naiTag: recByProto.naiTag, source: recByProto.pool, id: protoId };
    }
  }

  // 2. 精确带括号变体（如 列克星敦(CV-16)、德克萨斯（干员）、白雪（干员））先查三池精确名，避免被剥括号误并
  if (/[（(][^）)]+[）)]/.test(raw) && !ALIAS_TO_CANONICAL.has(raw.toLowerCase())) {
    const exactPool = resolvePoolCharacter(raw, { poolHint: inferPoolHintFromRow(row) });
    if (exactPool) {
      const coreByExact = CORE_BY_ID.get(exactPool.id);
      if (coreByExact) {
        return { name: coreByExact.name, dna: coreByExact.dna, naiTag: coreByExact.naiTag, source: 'core', id: exactPool.id };
      }
      return { name: exactPool.name, dna: formatPoolDna(exactPool, row), naiTag: exactPool.naiTag, source: exactPool.pool, id: exactPool.id };
    }
  }

  // 3. 核心 10 位舰娘（NAI 精确角色 Tag + 服装与辨识特征 DNA）
  if (CORE_CHARACTER_DNA[canonical]) {
    const entry = CORE_CHARACTER_DNA[canonical];
    return { name: canonical, dna: entry.dna, naiTag: entry.naiTag, source: 'core', id: entry.id };
  }

  // 4. 三池全量自动映射（战舰少女R / 明日方舟 / 少女前线）
  const poolHint = inferPoolHintFromRow(row);
  const poolRec = resolvePoolCharacter(raw, { poolHint }) || resolvePoolCharacter(canonical, { poolHint });
  if (poolRec) {
    return { name: row?.姓名 || poolRec.name, dna: formatPoolDna(poolRec, row), naiTag: poolRec.naiTag, source: poolRec.pool, id: poolRec.id };
  }

  // 5. 普通原创/历史人物回退存档表外貌提取
  if (isHero && row) {
    return { name: canonical, dna: fallbackTagsFromTableRow(row), naiTag: '', source: 'protagonist' };
  }
  if (row) {
    return { name: row.姓名 || canonical, dna: fallbackTagsFromTableRow(row), naiTag: '', source: 'save' };
  }
  return { name: canonical, dna: '1girl, historical medieval attire, detailed face', naiTag: '', source: 'generic' };
}

export function extractMentionedCharacters(text, { save = null, max = 3 } = {}) {
  const body = String(text || '');
  const scores = new Map();
  const bump = (canonical, weight) => {
    if (!canonical) return;
    scores.set(canonical, (scores.get(canonical) || 0) + weight);
  };

  // 1. 扫描核心 10 位舰娘（含别名）
  for (const entry of Object.values(CORE_CHARACTER_DNA)) {
    const needles = [entry.name, ...entry.aliases].sort((a, b) => b.length - a.length);
    let hits = 0;
    for (const needle of needles) {
      if (!needle) continue;
      let pos = 0;
      while ((pos = body.indexOf(needle, pos)) !== -1) {
        hits += 1;
        pos += needle.length;
      }
    }
    if (hits > 0) bump(entry.name, hits * 10);
  }

  // 2. 扫描存档在场与已知角色
  const heroName = save?.tables?.protagonist?.[0]?.姓名 || '';
  if (heroName && body.includes(heroName)) {
    bump(canonicalCharacterName(heroName), 12);
  }
  for (const c of save?.tables?.characters || []) {
    const name = String(c.姓名 || '').trim();
    if (!name) continue;
    const coreHit = ALIAS_TO_CANONICAL.get(name.toLowerCase());
    const key = coreHit || name;
    const stripped = stripParens(name);
    const mentioned = body.includes(name) || (stripped && stripped !== name && stripped.length >= 2 && body.includes(stripped));
    if (mentioned) {
      bump(key, c.在场状态 === '在场' ? 14 : 8);
    } else if (c.在场状态 === '在场' && scores.size === 0) {
      bump(key, 2);
    }
  }

  // 3. 若正文未显式点名任何角色，则回退主角
  if (scores.size === 0 && heroName) {
    bump(canonicalCharacterName(heroName), 1);
  }

  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([name]) => resolveCharacterDna(name, { save }))
    .filter(Boolean);
}

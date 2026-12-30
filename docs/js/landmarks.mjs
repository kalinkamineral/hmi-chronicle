// 与五景庄园共用像素画笔。每座城按原地点类别与地图坐标选景；浏览过的题图按城缓存。
import {brushes,ink,cream,gold,slate,copper,jade,pink,ivory,marble,foliage} from './estate-pixels.mjs';
export const sitePaintings={"s_aachen":{"city":"亚琛","style":"western","xy":[337,216],"art":"castle_western"},"s_aden":{"city":"亚丁","style":"mena","xy":[885,870],"art":"castle_mena"},"s_aksum":{"city":"阿克苏姆","style":"mena","xy":[797,847],"art":"castle_mena"},"s_alexandria":{"city":"亚历山大","style":"mena","xy":[662,551],"art":"hm_mediterranean_harbor"},"s_angkor":{"city":"禄兀","style":"se_asia","xy":[1695,859],"art":"tgp_tgp_city_se_asia"},"s_ankyra":{"city":"安卡拉","style":"byzantine","xy":[685,400],"art":"ep3_castle_byzantine"},"s_antiocheia":{"city":"安条克","style":"byzantine","xy":[735,464],"art":"hm_antioch_cathedral"},"s_anuradhapura":{"city":"楞迦","style":"se_asia","xy":[1377,947],"art":"hm_natural_selection_atoll"},"s_athens":{"city":"雅典","style":"byzantine","xy":[571,434],"art":"ep3_city_byzantine"},"s_baghdad":{"city":"巴格达","style":"mena","xy":[849,514],"art":"castle_mena"},"s_barcelona":{"city":"巴塞罗那","style":"iberian","xy":[292,375],"art":"fp2_castle_iberian"},"s_bari":{"city":"巴里","style":"mediterranean","xy":[479,380],"art":"hm_expedition_anchor_v2"},"s_basra":{"city":"巴士拉","style":"mena","xy":[900,563],"art":"city_mena"},"s_bjorgvin":{"city":"卑尔根","style":"norse","xy":[323,59],"art":"tribe_grass"},"s_bristol":{"city":"布里斯托尔","style":"western","xy":[234,204],"art":"city_western"},"s_bukhara":{"city":"布哈拉","style":"iranian","xy":[1090,403],"art":"fp3_castle_iranian"},"s_calicut":{"city":"古里","style":"india","xy":[1310,897],"art":"city_india"},"s_changan":{"city":"长安","style":"china","xy":[1694,498],"art":"hm_the_great_city_changan"},"s_changsha":{"city":"长沙","style":"china","xy":[1778,603],"art":"tgp_city_china"},"s_chengdu":{"city":"成都","style":"china","xy":[1648,560],"art":"tgp_castle_china"},"s_cologne":{"city":"科隆","style":"western","xy":[348,213],"art":"city_western"},"s_constantinople":{"city":"君士坦丁堡","style":"byzantine","xy":[633,381],"art":"ep3_castle_constantinople"},"s_cordoba":{"city":"科尔多瓦","style":"iberian","xy":[203,435],"art":"fp2_castle_iberian"},"s_dagon":{"city":"大光","style":"se_asia","xy":[1583,801],"art":"hm_great_naval_barracks"},"s_dali_1":{"city":"大理","style":"china","xy":[1615,646],"art":"hm_jinglue_terrace"},"s_damascus":{"city":"大马士革","style":"mena","xy":[742,511],"art":"castle_mena"},"s_dublin":{"city":"都柏林","style":"norse","xy":[191,173],"art":"tribe_grass"},"s_dunhuang_2":{"city":"敦煌","style":"china","xy":[1475,396],"art":"tgp_castle_china"},"s_edinburgh":{"city":"爱丁堡","style":"western","xy":[228,130],"art":"castle_western"},"s_exeter":{"city":"埃克塞特","style":"western","xy":[222,216],"art":"hm_blue_haven"},"s_fengjie":{"city":"奉节","style":"china","xy":[1719,554],"art":"tgp_castle_china"},"s_fes":{"city":"非斯","style":"mena","xy":[199,502],"art":"hm_middle_east_civic"},"s_gao":{"city":"加奥","style":"mena","xy":[264,810],"art":"city_mena"},"s_genoa":{"city":"热那亚","style":"mediterranean","xy":[376,323],"art":"city_mediterranean"},"s_ghazza":{"city":"加沙","style":"mena","xy":[721,546],"art":"hm_gaza_tunnels"},"s_guzang":{"city":"武威","style":"china","xy":[1590,434],"art":"tgp_castle_china"},"s_hakata":{"city":"博多","style":"japan","xy":[1980,509],"art":"tgp_city_japan"},"s_halab":{"city":"阿勒颇","style":"mena","xy":[748,464],"art":"castle_mena"},"s_hamburg":{"city":"汉堡","style":"western","xy":[382,169],"art":"city_western"},"s_hami":{"city":"哈密","style":"iranian","xy":[1442,350],"art":"fp3_castle_iranian"},"s_herat":{"city":"赫拉特","style":"iranian","xy":[1081,496],"art":"fp3_city_iranian"},"s_hormuz":{"city":"霍尔木兹","style":"iranian","xy":[1025,621],"art":"fp3_city_iranian"},"s_huating":{"city":"魔都·华亭","style":"china","xy":[1874,554],"art":"tgp_castle_china"},"s_isfahan":{"city":"伊斯法罕","style":"iranian","xy":[947,526],"art":"hm_middle_east_civic"},"s_jerusalem":{"city":"耶路撒冷","style":"mena","xy":[731,541],"art":"hm_jerusalem_council"},"s_jiangdu":{"city":"江都","style":"china","xy":[1843,530],"art":"tgp_city_china"},"s_jiangling":{"city":"江陵","style":"china","xy":[1758,566],"art":"tgp_city_china"},"s_jiangning":{"city":"江宁","style":"china","xy":[1836,536],"art":"tgp_city_china"},"s_jiangxia":{"city":"江夏","style":"china","xy":[1784,562],"art":"tgp_city_china"},"s_jimo":{"city":"即墨","style":"china","xy":[1831,461],"art":"tgp_city_china"},"s_jinchang":{"city":"瓜州","style":"iranian","xy":[1489,390],"art":"wsgport"},"s_jincheng_1":{"city":"金城","style":"china","xy":[1617,467],"art":"tgp_castle_china"},"s_jinjiang":{"city":"晋江","style":"china","xy":[1867,660],"art":"tgp_city_china"},"s_jiuquan":{"city":"酒泉","style":"iranian","xy":[1526,403],"art":"fp3_castle_iranian"},"s_kabul":{"city":"迦布罗","style":"iranian","xy":[1172,493],"art":"fp3_castle_iranian"},"s_kaifeng":{"city":"开封","style":"china","xy":[1762,488],"art":"tgp_castle_china"},"s_kanyakubja":{"city":"曲女城","style":"india","xy":[1338,623],"art":"castle_india"},"s_kashgar":{"city":"可失合儿","style":"iranian","xy":[1239,408],"art":"hm_kashgar_hive"},"s_khotan":{"city":"于阗","style":"iranian","xy":[1301,449],"art":"fp3_castle_iranian"},"s_kiev":{"city":"基辅","style":"norse","xy":[631,221],"art":"tribe_grass"},"s_kucha":{"city":"苦叉","style":"iranian","xy":[1316,369],"art":"fp3_city_iranian"},"s_kyo":{"city":"平安京","style":"japan","xy":[2041,485],"art":"tgp_castle_japan"},"s_kyzyl-su":{"city":"克孜勒苏","style":"steppe","xy":[943,399],"art":"hm_steppe_stele"},"s_lahur":{"city":"拉合尔","style":"india","xy":[1250,545],"art":"city_india"},"s_lhasa":{"city":"逻些","style":"china","xy":[1480,578],"art":"hm_potala"},"s_libtripoli":{"city":"的黎波里","style":"mena","xy":[438,522],"art":"city_mena"},"s_lingwu":{"city":"灵武","style":"china","xy":[1637,431],"art":"hm_lvshun_harbor"},"s_london":{"city":"伦敦","style":"western","xy":[263,203],"art":"castle_western"},"s_luoyang":{"city":"洛阳","style":"china","xy":[1738,491],"art":"tgp_castle_china"},"s_lyon":{"city":"里昂","style":"western","xy":[325,300],"art":"city_western"},"s_makka":{"city":"麦加","style":"mena","xy":[806,720],"art":"castle_mena"},"s_marseille":{"city":"马赛","style":"western","xy":[333,342],"art":"city_western"},"s_merv":{"city":"木鹿","style":"iranian","xy":[1069,439],"art":"fp3_castle_iranian"},"s_milano":{"city":"米兰","style":"mediterranean","xy":[379,305],"art":"city_mediterranean"},"s_mosul":{"city":"摩苏尔","style":"mena","xy":[826,462],"art":"castle_mena"},"s_multan":{"city":"木尔坦","style":"india","xy":[1216,568],"art":"city_india"},"s_muscat":{"city":"麻实吉","style":"mena","xy":[1056,683],"art":"city_mena"},"s_nanchang":{"city":"南昌","style":"china","xy":[1815,595],"art":"tgp_city_china"},"s_nanhai":{"city":"广州","style":"china","xy":[1800,691],"art":"hm_hepu_harbor"},"s_nanzheng":{"city":"南郑","style":"china","xy":[1675,518],"art":"tgp_castle_china"},"s_novgorod":{"city":"诺夫哥罗德","style":"norse","xy":[616,89],"art":"tribe_grass"},"s_pagan":{"city":"蒲甘","style":"se_asia","xy":[1555,725],"art":"tgp_tgp_city_se_asia"},"s_palermo":{"city":"巴勒莫","style":"mena","xy":[437,431],"art":"city_mena"},"s_paris":{"city":"巴黎","style":"western","xy":[293,248],"art":"castle_western"},"s_pengcheng":{"city":"彭城","style":"china","xy":[1803,498],"art":"tgp_city_china"},"s_piran":{"city":"皮兰","style":"mediterranean","xy":[433,304],"art":"hm_piran_tartini_square"},"s_praha":{"city":"布拉格","style":"western","xy":[438,227],"art":"city_western"},"s_qiantang":{"city":"钱塘","style":"china","xy":[1865,567],"art":"tgp_city_china"},"s_raqqa":{"city":"拉卡","style":"mena","xy":[773,469],"art":"city_mena"},"s_rayy":{"city":"雷伊","style":"iranian","xy":[936,475],"art":"fp3_city_iranian"},"s_roma":{"city":"罗马","style":"mediterranean","xy":[423,366],"art":"hm_rome_fortress"},"s_rouen":{"city":"鲁昂","style":"western","xy":[278,238],"art":"city_western"},"s_samarkand":{"city":"撒马尔罕","style":"iranian","xy":[1123,405],"art":"fp3_castle_iranian"},"s_somnath":{"city":"须门那","style":"india","xy":[1223,730],"art":"city_india"},"s_suyab":{"city":"碎叶","style":"steppe","xy":[1212,351],"art":"mpo_nomad_holding"},"s_tabriz":{"city":"大不里士","style":"iranian","xy":[862,432],"art":"hm_middle_east_civic"},"s_taiyuan":{"city":"太原","style":"china","xy":[1719,435],"art":"tgp_castle_china"},"s_thang_long":{"city":"升龙","style":"china","xy":[1705,727],"art":"tgp_city_china"},"s_thessaloniki":{"city":"塞萨洛尼基","style":"byzantine","xy":[557,388],"art":"ep3_castle_byzantine"},"s_tunis":{"city":"突尼斯","style":"mena","xy":[397,454],"art":"city_mena"},"s_turpan":{"city":"吐鲁番","style":"iranian","xy":[1387,348],"art":"fp3_city_iranian"},"s_ujjayini":{"city":"邬阇衍那","style":"india","xy":[1292,690],"art":"city_india"},"s_venezia":{"city":"威尼斯","style":"mediterranean","xy":[417,305],"art":"gdp_venice_holding"},"s_vienna":{"city":"维也纳","style":"western","xy":[464,259],"art":"castle_western"},"s_xiangyang":{"city":"襄阳","style":"china","xy":[1748,537],"art":"tgp_castle_china"},"s_xining":{"city":"西宁","style":"china","xy":[1587,457],"art":"tgp_castle_china"},"s_xioaguan":{"city":"萧关","style":"china","xy":[1651,470],"art":"tgp_castle_china"},"s_yangguan":{"city":"阳关","style":"china","xy":[1468,400],"art":"tgp_castle_china"},"s_york":{"city":"约克","style":"western","xy":[252,163],"art":"castle_western"},"s_zhangye":{"city":"张掖","style":"china","xy":[1556,417],"art":"tgp_castle_china"},"s_shenyang":{"city":"沈阳","style":"east","xy":[1828,368],"art":"tgp_castle_china"},"s_liaoyang":{"city":"辽阳","style":"east","xy":[1829,377],"art":"tgp_city_china"},"s_seogyeong":{"city":"西京","style":"east","xy":[1881,415],"art":"tgp_castle_china"},"s_gaeseong":{"city":"开城","style":"east","xy":[1899,434],"art":"tgp_castle_china"},"s_hadong":{"city":"河东","style":"east","xy":[1936,484],"art":"tgp_city_china"},"s_akashi":{"city":"明石","style":"japan","xy":[2034,491],"art":"tgp_city_japan"},"s_kamakura":{"city":"镰仓","style":"japan","xy":[2088,479],"art":"tgp_castle_japan"},"s_kagoshima":{"city":"鹿儿岛","style":"japan","xy":[1995,544],"art":"tgp_city_japan"},"s_sado":{"city":"佐渡","style":"japan","xy":[2051,432],"art":"tgp_city_japan"},"s_leh":{"city":"列城","style":"east","xy":[1283,500],"art":"castle_india"},"s_tsaparang":{"city":"札布让","style":"east","xy":[1319,546],"art":"hm_potala"},"s_xigaze":{"city":"日喀则","style":"east","xy":[1452,584],"art":"hm_potala"},"s_paro":{"city":"帕罗","style":"east","xy":[1465,616],"art":"castle_india"},"s_derlenka":{"city":"德令哈","style":"east","xy":[1525,444],"art":"tribe_grass"},"s_amdo":{"city":"安多","style":"east","xy":[1477,533],"art":"tgp_castle_china"},"s_qamdo":{"city":"察木多","style":"east","xy":[1554,552],"art":"hm_potala"},"s_barkam":{"city":"马尔康","style":"east","xy":[1618,539],"art":"tgp_castle_china"},"s_dalian":{"city":"大连","style":"east","xy":[1828,417],"art":"tgp_city_china"},"s_zhoushan":{"city":"舟山","style":"china","xy":[1889,574],"art":"tgp_city_china"},"s_fuzhou":{"city":"福州","style":"china","xy":[1871,638],"art":"tgp_castle_china"},"s_zhanjiang":{"city":"湛江","style":"china","xy":[1765,722],"art":"tgp_castle_china"},"s_fushan":{"city":"釜山","style":"east","xy":[1952,482],"art":"tgp_city_china"},"s_wugang":{"city":"吴港","style":"japan","xy":[2005,496],"art":"tgp_city_japan"},"s_zuoshibao":{"city":"佐世保","style":"japan","xy":[1974,517],"art":"tgp_city_japan"},"s_wuhe":{"city":"舞鹤","style":"japan","xy":[2033,477],"art":"tgp_castle_japan"},"s_karakorum":{"city":"哈拉和林","style":"steppe","xy":[1527,276],"art":"mpo_nomad_holding"},"s_vodi":{"city":"圣彼得堡","style":"norse","xy":[602,66],"art":"tribe_grass"},"s_kiel":{"city":"基尔","style":"western","xy":[383,157],"art":"castle_western"},"s_orkney":{"city":"斯卡帕湾","style":"norse","xy":[230,81],"art":"tribe_grass"},"s_bruges":{"city":"布鲁日","style":"western","xy":[303,208],"art":"city_western"},"s_toulon":{"city":"土伦","style":"western","xy":[342,344],"art":"city_western"},"s_taranto":{"city":"塔兰托","style":"mediterranean","xy":[487,390],"art":"city_mediterranean"},"s_damietta":{"city":"达米埃塔","style":"mena","xy":[684,547],"art":"city_mena"},"s_syrtripolis":{"city":"东的黎波里","style":"mena","xy":[735,495],"art":"castle_mena"},"s_marrakesh":{"city":"马拉喀什","style":"mena","xy":[159,544],"art":"castle_mena"},"s_tanjavur":{"city":"朱罗","style":"india","xy":[1357,904],"art":"castle_india"},"b_iliq":{"city":"伊丽","xy":[1284,328],"art":"mpo_nomad_holding"},"b_bargajan":{"city":"巴儿忽真","xy":[1543,139],"art":"mpo_nomad_holding"},"b_yanting":{"city":"盐亭","xy":[1662,546],"art":"tgp_city_china"},"b_BOR_Papar":{"city":"帕帕","xy":[1872,994],"art":"tgp_tgp_city_se_asia"},"b_aarhus":{"city":"奥胡斯","xy":[380,125],"art":"tribe_grass"},"b_darkhad":{"city":"答儿合惕","xy":[1447,214],"art":"mpo_nomad_holding"},"b_kalinganagara":{"city":"羯陵伽那揭罗","xy":[1411,772],"art":"city_india"},"b_berkri":{"city":"贝尔克里","xy":[830,417],"art":"city_mena"},"b_cirlxj_shanyu":{"city":"天德","xy":[1669,387],"art":"tgp_city_china"},"b_kwararafa":{"city":"夸拉拉法","xy":[433,939],"art":"tribe_grass"},"b_vonitsa":{"city":"沃尼察","xy":[534,419],"art":"city_western"},"b_bolghar":{"city":"保加尔","xy":[839,151],"art":"tribe_grass"},"b_mangalia":{"city":"曼加利亚","xy":[617,328],"art":"city_western"},"b_nirun":{"city":"尼轮","xy":[1184,651],"art":"city_india"},"b_rijeka":{"city":"里耶卡","xy":[446,306],"art":"city_western"},"b_ierapetra":{"city":"耶拉派特拉","xy":[605,483],"art":"city_western"},"b_east_kru":{"city":"东克鲁","xy":[166,1006],"art":"tribe_grass"},"b_halych":{"city":"哈利奇","xy":[561,243],"art":"tribe_grass"},"b_obidos":{"city":"奥比杜什","xy":[150,408],"art":"city_western"},"b_manan":{"city":"马南","xy":[470,828],"art":"tribe_grass"},"b_awdaghost":{"city":"奥达戈斯特","xy":[123,795],"art":"tribe_grass"},"b_tumbus":{"city":"图姆布斯","xy":[680,750],"art":"city_mena"},"b_miskolc":{"city":"米什科尔茨","xy":[518,263],"art":"city_western"},"b_savalu":{"city":"萨瓦卢","xy":[295,958],"art":"tribe_grass"},"b_bo_chinh":{"city":"布政","xy":[1717,784],"art":"tgp_tgp_city_se_asia"},"b_wuli":{"city":"武利","xy":[65,844],"art":"tribe_grass"},"b_palencia":{"city":"帕伦西亚","xy":[212,363],"art":"city_western"},"b_wagadugu":{"city":"瓦加杜古","xy":[239,878],"art":"tribe_grass"},"b_kissi":{"city":"基西","xy":[266,844],"art":"tribe_grass"},"b_kurgan":{"city":"库尔干","xy":[1009,142],"art":"mpo_nomad_holding"},"b_PHI_Maynila":{"city":"马尼拉","xy":[1928,845],"art":"tgp_tgp_city_se_asia"},"b_karauda":{"city":"卡拉乌达","xy":[1405,165],"art":"mpo_nomad_holding"},"b_almora":{"city":"阿利母罗","xy":[1329,579],"art":"city_india"},"b_chan_sen":{"city":"占森","xy":[1642,836],"art":"tgp_tgp_city_se_asia"},"b_takrur":{"city":"塔克鲁尔","xy":[51,804],"art":"tribe_grass"},"b_askedal":{"city":"阿斯克达尔","xy":[293,487],"art":"city_western"},"b_zemun":{"city":"泽蒙","xy":[515,315],"art":"city_western"},"b_limisol":{"city":"利弥索尔","xy":[696,489],"art":"city_mena"},"b_chenxi":{"city":"辰溪","xy":[1741,601],"art":"tgp_city_china"},"b_kromeriz":{"city":"克罗梅日什","xy":[474,239],"art":"city_western"},"b_karu_samys":{"city":"卡鲁‑萨梅斯","xy":[1112,221],"art":"mpo_nomad_holding"},"b_ishim":{"city":"伊希姆","xy":[1070,120],"art":"tribe_grass"},"b_Liao_Linhuang":{"city":"临潢","xy":[1756,336],"art":"mpo_nomad_holding"},"b_newtown":{"city":"马汉莱斯","xy":[220,185],"art":"city_western"},"b_boromo":{"city":"博罗莫","xy":[222,898],"art":"tribe_grass"},"b_zammour":{"city":"宰穆尔","xy":[115,639],"art":"tribe_grass"},"b_galatia":{"city":"摩基苏斯","xy":[709,414],"art":"city_mena"},"b_FIC_Mong_Zuunbuir":{"city":"东捕鱼儿","xy":[1711,276],"art":"mpo_nomad_holding"},"b_tselym_dalyn":{"city":"采利姆‑达林","xy":[1023,78],"art":"tribe_grass"},"b_ruhe":{"city":"如和","xy":[1731,705],"art":"tgp_city_china"},"b_yekaterinburg":{"city":"叶卡捷琳堡","xy":[969,114],"art":"mpo_nomad_holding"},"b_gode":{"city":"戈代","xy":[880,977],"art":"tribe_grass"},"b_santarem":{"city":"圣塔伦","xy":[147,414],"art":"city_western"},"b_rohan":{"city":"罗昂","xy":[227,261],"art":"city_western"},"b_sinkat":{"city":"辛卡特","xy":[764,767],"art":"tribe_grass"},"b_ji":{"city":"蓟","xy":[1754,400],"art":"tgp_castle_china"},"b_nizhny_novgorod":{"city":"奥布兰城","xy":[755,126],"art":"tribe_grass"},"b_appingedam":{"city":"阿平厄丹","xy":[343,173],"art":"city_western"},"b_saindak":{"city":"赛恩德格","xy":[1096,601],"art":"city_india"},"b_ural":{"city":"乌拉尔","xy":[936,83],"art":"tribe_grass"},"b_golkonda":{"city":"瞿罗军荼","xy":[1334,799],"art":"city_india"},"b_bareily":{"city":"婆雷利","xy":[1335,601],"art":"city_india"},"b_gobi_deed_ongi":{"city":"上汪吉","xy":[1561,303],"art":"mpo_nomad_holding"},"b_chersonesus":{"city":"海尔索尼索斯","xy":[688,318],"art":"city_mena"},"b_tigheci":{"city":"蒂盖奇","xy":[621,290],"art":"tribe_grass"},"b_gawilgarh":{"city":"乔伊利伽剌诃","xy":[1315,715],"art":"city_india"},"b_calvi":{"city":"卡尔维","xy":[377,356],"art":"city_western"},"b_takkeda":{"city":"塔凯达","xy":[368,789],"art":"tribe_grass"},"b_santipura":{"city":"霜底补罗","xy":[1468,688],"art":"city_india"},"b_yuri":{"city":"由理","xy":[2063,412],"art":"tgp_city_japan"},"b_lena":{"city":"勒拿","xy":[1483,105],"art":"mpo_nomad_holding"},"b_SUM_Barat":{"city":"八剌惕","xy":[1593,1009],"art":"tgp_tgp_city_se_asia"},"b_sebastopolis":{"city":"塞巴斯托波利斯","xy":[731,398],"art":"city_mena"},"b_sikasso":{"city":"锡卡索","xy":[186,896],"art":"tribe_grass"},"b_oltisi":{"city":"奥尔蒂西","xy":[805,391],"art":"city_mena"},"b_nilagiri":{"city":"尼罗耆厘","xy":[1362,818],"art":"city_india"},"b_kargopol":{"city":"卡尔戈波尔","xy":[694,35],"art":"tribe_grass"},"b_PHI_Irong_Irong":{"city":"以隆以隆","xy":[1957,899],"art":"tribe_grass"},"b_sugauna":{"city":"须乔那","xy":[1424,638],"art":"city_india"},"b_yuancheng":{"city":"元城","xy":[1763,459],"art":"tgp_castle_china"},"b_poznan":{"city":"波兹南","xy":[462,187],"art":"tribe_grass"},"b_gdansk":{"city":"格但斯克","xy":[482,158],"art":"tribe_grass"},"b_taiwan_changhua":{"city":"半线","xy":[1900,668],"art":"tribe_grass"},"b_tianchang":{"city":"天长","xy":[1810,516],"art":"tgp_city_china"},"b_reval":{"city":"林达尼萨","xy":[552,74],"art":"tribe_grass"},"b_amami":{"city":"奄美","xy":[1984,635],"art":"tribe_grass"},"b_lodose":{"city":"勒德瑟","xy":[405,97],"art":"tribe_grass"},"b_valencia":{"city":"瓦伦西亚","xy":[260,406],"art":"castle_western"},"b_campulung":{"city":"肯普隆格","xy":[578,307],"art":"city_western"},"b_polotsk":{"city":"波洛茨克","xy":[596,131],"art":"tribe_grass"},"b_Goryeo_Gyeongsang_Boryeong":{"city":"报令","xy":[1926,461],"art":"tgp_city_china"},"b_chaiyaphum":{"city":"阇耶浮弥","xy":[1665,808],"art":"tgp_tgp_city_se_asia"},"b_uxkull":{"city":"尤尔马拉","xy":[531,116],"art":"tribe_grass"},"b_meissen":{"city":"迈森","xy":[424,208],"art":"tribe_grass"},"b_benin-city":{"city":"贝宁城","xy":[349,992],"art":"tribe_grass"},"b_alava":{"city":"阿拉瓦","xy":[235,349],"art":"city_western"},"b_phalavardhika":{"city":"颇罗伐地迦","xy":[1241,627],"art":"city_india"},"b_bidar":{"city":"毗陀罗","xy":[1321,788],"art":"city_india"},"b_MAL_Menara":{"city":"梅纳拉","xy":[1673,981],"art":"tgp_tgp_city_se_asia"},"b_turku":{"city":"图尔库","xy":[517,55],"art":"tribe_grass"},"b_voronezh":{"city":"沃罗涅日","xy":[735,174],"art":"tribe_grass"},"b_salamat":{"city":"萨拉马特","xy":[550,885],"art":"tribe_grass"},"b_sjeltie":{"city":"谢尔蒂耶","xy":[456,4],"art":"tribe_grass"},"b_karkaraly":{"city":"卡尔卡拉雷","xy":[1171,237],"art":"mpo_nomad_holding"},"b_EMan_Ningzhou":{"city":"宁州","xy":[1929,303],"art":"tribe_grass"},"b_kano":{"city":"卡诺","xy":[382,882],"art":"tribe_grass"},"b_el_fasher":{"city":"法希尔","xy":[611,849],"art":"tribe_grass"},"b_sharka":{"city":"沙尔卡","xy":[810,956],"art":"tribe_grass"},"b_pragyotisapura":{"city":"东光城","xy":[1500,638],"art":"city_india"},"b_amaresvara":{"city":"阿摩丽湿伐罗","xy":[1254,501],"art":"city_mena"},"b_mandla":{"city":"门德拉","xy":[1356,690],"art":"city_india"},"b_karatangdy":{"city":"卡拉唐德","xy":[1384,214],"art":"mpo_nomad_holding"},"b_tomsk":{"city":"埃乌什塔","xy":[1237,121],"art":"mpo_nomad_holding"},"b_atyrau":{"city":"阿蒂拉乌","xy":[908,263],"art":"mpo_nomad_holding"},"b_semey":{"city":"塞梅伊","xy":[1223,220],"art":"mpo_nomad_holding"},"b_kusuri":{"city":"药泉","xy":[2077,343],"art":"tribe_grass"},"b_villaviciosa":{"city":"比利亚维西奥萨","xy":[202,341],"art":"city_western"},"b_ras_hafun":{"city":"哈甫泥角","xy":[966,910],"art":"tribe_grass"},"b_fic_eman_bira":{"city":"必剌","xy":[1896,258],"art":"tribe_grass"},"b_attie":{"city":"阿铁","xy":[201,984],"art":"tribe_grass"},"b_abasa":{"city":"阿巴萨","xy":[860,904],"art":"city_mena"},"b_Liao_Chaoyang":{"city":"朝阳","xy":[1787,364],"art":"mpo_nomad_holding"},"b_yaresna":{"city":"亚雷斯纳","xy":[95,847],"art":"tribe_grass"},"b_balanjar":{"city":"巴兰贾尔","xy":[863,355],"art":"city_mena"},"b_shian":{"city":"始安","xy":[1674,628],"art":"tribe_grass"},"s_changle":{"city":"常乐","style":"iranian","xy":[1495,392],"art":"wsgport","branch":"desert"},"s_yonggui":{"city":"雍归","style":"iranian","xy":[1484,395],"art":"wsgport","branch":"desert"},"s_mogao":{"city":"莫高","style":"china","xy":[1479,398],"art":"tgp_castle_china","branch":"desert"},"s_shouchang":{"city":"寿昌","style":"china","xy":[1470,401],"art":"tgp_castle_china","branch":"desert"},"s_longle":{"city":"龙勒","style":"china","xy":[1473,403],"art":"tgp_castle_china","branch":"desert"}};
for(const [id,place] of Object.entries(sitePaintings)){
  let image;
  place.draw=()=>image??=paint(place,id);
}
function paint({city,art,xy,branch},id){
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=140;
  const ctx=canvas.getContext('2d');
  const {r,line,oval,poly,cloud,tree,roof}=brushes(ctx,{},false);
  let seed=Math.floor(xy[0]*133+xy[1]*409);
  for(const c of id)seed=Math.imul(seed+31,37)+c.charCodeAt(0);
  function rnd(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n);}
  const is=rx=>rx.test(art);
  const sand=branch==='desert'||is(/mena|iranian|kashgar|^wsgport|gaza|jerusalem|middle_east|steppe|lvshun/)&&city!=='大马士革'||/敦煌|武威|金城|鄯善|楼兰|高昌|阳关/.test(city);
  const sea=!sand&&is(/haven|anchor|atoll|hepu|mediterranean|venice|constantinople|piran|barracks|japan$|se_asia/)&&!['米兰','平安京'].includes(city);
  const farEast=is(/china|changan|jinglue|hepu|wsgport|lvshun|japan/);
  const snow=is(/potala/)||/列城|帕罗|札布让|德令哈/.test(city);
  const camp=is(/tribe|nomad|steppe/);
  const sakura=is(/japan/), south=is(/india|se_asia|barracks|atoll/);
  const river=sea||is(/jinglue|castle_western|india|changan|city_china|city_western|rome/)||['平安京','巴格达'].includes(city);
  const night=is(/changan|middle_east|constantinople|venice|kashgar/)||city==='巴格达';
  const dusk=!night&&(sand||is(/steppe|rome|cathedral|piran/)||rnd(5)===0);
  const sky=night?['#172354','#354988','#6262a0','#de8b88','#f9be8c']:dusk?['#79588a','#cb6b79','#ed956d','#ffc46e','#ffe299']:sakura?['#7599c0','#a0c9df','#efc4c0','#ffdebe','#ffedcc']:['#3283b9','#5db4d4','#94d8dd','#c2e6d9','#ffe5b1'];
  const hills=night?['#685883','#494574','#34315b']:sand?['#e28968','#bd6050','#813e49']:dusk?['#c76c74','#985575','#5a4764']:['#84b8b2','#528895','#25596a'];
  const wall=sand||dusk?ivory:marble, tile=night||sakura?slate:farEast||sand?jade:copper;
  r(0,0,320,140,sky[4]);
  sky.forEach((c,i)=>{r(0,i*14,320,14,c);for(let n=0;n<41;n++)r(rnd(320),i*14+rnd(5)-3,rnd(18)+1,1,c);});
  if(night)for(let i=0;i<96;i++)r(rnd(320),rnd(38),rnd(2)+1,1,i%3?'#97abe2':cream);
  const sunX=32+rnd(52)+(rnd(2)?184:0),sunY=17+rnd(13);
  oval(sunX,sunY,15,15,night?'#a6bfd943':'#ffeba747');oval(sunX,sunY,11,11,night?'#fff9d6':'#fff7c0');
  for(let i=0;i<14;i++)cloud(rnd(345)-26,12+rnd(47),18+rnd(60),night?'#806fa0':dusk?'#ffcd90':'#fff2cd');
  for(let i=0;i<16;i++){const x=rnd(304),y=8+rnd(37);r(x,y,8+rnd(20),1,night?'#9688b7':'#fff2cc');}
  for(let n=0;n<3;n++){
    const offset=rnd(60),freq=18+rnd(17),amp=snow?25:sea?5:camp?7:13;
    for(let x=0;x<320;x++){
      const y=Math.round(51+n*12+Math.sin((x+offset)/freq)*amp+Math.sin(x/8)*4+Math.sin(x/3)*1.6)+rnd(2);
      r(x,y,1,86-y,hills[n]);
      if(snow&&y<44)r(x,y,1,Math.floor((44-y)*.57)+rnd(5),cream);
      else if(n===1)r(x,y,1,1+rnd(4),hills[0]);
    }
  }
  const ground=sand?['#e9ad67','#ffdc90','#c77647']:night?['#384772','#656493','#252e56']:['#87aa50','#c9d66b','#4a794b'];
  r(0,78,320,62,ground[0]);
  for(let i=0;i<740;i++)r(rnd(320),77+rnd(63),1+rnd(8),1,ground[1+rnd(2)]);
  const seat=142+rnd(40);
  function facade(x,y,w,h,p=wall){
    r(x,y,w,h,ink);r(x+1,y+1,w-2,h-2,p[3]);r(x+w-1-Math.floor(w/4),y+1,Math.floor(w/4),h-2,p[1]);
    r(x,y,w,2,p[4]);r(x,y+h-3,w,2,p[1]);
    for(let i=0;i<w*h/50;i++)r(x+1+rnd(w-4),y+2+rnd(h-5),2,1,p[2]);
    for(let u=x+3;u<x+w-3;u+=6)for(let j=y+5;j<y+h-4;j+=9){
      r(u,j,3,5,p[1]);r(u,j-1,2,4,ink);r(u,j,1,3,night||rnd(4)===1?gold:tile[2]);
    }
  }
  function flag(x,y){r(x,y-14,1,15,ink);r(x+1,y-13,11,5,'#b43132');r(x+2,y-13,8,1,'#ffb341');r(x+8,y-11,6,4,'#db3d33');}
  function tower(x,base,h,w,tip){
    const y=base-h,half=w>>1;
    facade(x-half,y,w,h);
    if(tip==='dome'){
      const rise=Math.ceil(half*.78),glaze=is(/jerusalem|constantinople/)?copper:jade;
      for(let j=rise;j>=0;j--){
        const a=Math.round(half*Math.sqrt(1-(j/rise)**2));
        r(x-a-1,y-j,2*a+3,2,ink);r(x-a,y-j,a*2+1,1,glaze[1]);
        r(x-a+1,y-j,Math.floor(a*1.35),1,glaze[2]);r(x-a*.7,y-j,Math.floor(a*.42),1,glaze[3]);
        if(half>10)for(const d of [-.8,-.4,0,.4,.8])r(x+d*a,y-j,1,1,glaze[1]);
      }
      r(x-half-1,y,2*half+3,4,ink);r(x-half,y,2*half+1,2,gold);r(x,y-rise-6,1,6,ink);oval(x,y-rise-6,1,2,gold);
    }else if(tip==='spire'){
      poly([[x-half-4,y],[x,y-w],[x+half+4,y]],ink);poly([[x-half-2,y-1],[x,y-w+2],[x+2,y-1]],tile[2]);line(x-half-2,y-1,x,y-w+2,tile[4]);
      if(w>12)flag(x,y-w);
    }else if(tip==='eave')roof(x,y-6,Math.max(2,half-5),6,tile,4);
    else{for(let i=x-half;i<x+half;i+=5){r(i,y-4,4,6,wall[0]);r(i,y-4,3,5,wall[3]);r(i,y-4,3,1,cream);}}
  }
  function pagoda(x,base,w,n){
    for(let j=0;j<n;j++){
      const a=w-j*3,y=base-j*11-10;facade(x-a,y,a*2,11,ivory);
      for(let i=-a;i<a;i+=7)r(x+i,y,2,11,'#8e3434');
      roof(x,y-6,a-3,6,tile,5);
    }
    r(x-1,base-n*11-17,2,12,ink);oval(x,base-n*11-18,2,2,gold);
  }
  function tent(x,y,w){
    oval(x,y,w+4,3,ground[2]);r(x-w,y-10,w*2,10,ink);r(x-w+1,y-10,w*2-2,9,cream);
    poly([[x-w-3,y-9],[x,y-w-10],[x+w+3,y-9]],ink);poly([[x-w,y-10],[x,y-w-8],[x+w,y-10]],ivory[3]);
    poly([[x,y-w-8],[x+w,y-10],[x+4,y-10]],ivory[1]);r(x-3,y-9,6,9,ink);r(x-w,y-11,w*2,2,copper[1]);
  }
  function portico(x,y,w){
    facade(x,y,w,22);for(let u=x+5;u<x+w;u+=10){oval(u,y+9,4,5,ink);r(u-4,y+9,9,13,ink);r(u-2,y+7,2,12,wall[1]);}
  }
  // 远处的市镇和城外树丛。
  for(let i=0;i<42;i++){
    const x=rnd(320),y=66+rnd(13),w=6+rnd(14);
    if(camp||is(/atoll/)){oval(x,y+3,6,6,hills[2]);continue;}
    r(x,y,w,18,hills[2]);r(x,y,w-3,14,wall[2]);
    if(!sand)poly([[x-2,y],[x+w/2,y-6],[x+w+2,y]],tile[1]);
    for(let j=2;j<w-2;j+=4)r(x+j,y+3,2,3,night?gold:ink);
  }
  if(is(/tribe/) && !snow){
    // 木寨与游牧帐群分开，北方聚落用木栅、长屋和望楼。
    for(let i=0;i<60;i++){const y=74+rnd(5);r(i*6,y,6,23,ink);r(i*6,y,5,21,ivory[1]);r(i*6,y,2,20,ivory[2]);}
    for(const x of [seat-70,seat+70]){tower(x,95,46,22,'spire');flag(x,32);}
    facade(seat-37,61,74,39,ivory);
    for(let j=24;j>=0;j--){const w=45-j;r(seat-w,63-j,w*2,2,ink);r(seat-w+2,63-j,2*w-4,1,j%4?copper[1]:copper[3]);}
    r(seat-10,74,21,26,ink);r(seat-8,76,15,23,ivory[0]);flag(seat,40);
  }else if(camp){
    for(let i=0;i<11;i++)tent(12+i*29,79+rnd(14),6+rnd(7));
    if(is(/steppe/)){facade(seat-9,31,18,64);r(seat-14,27,28,5,ink);r(seat-12,26,24,3,gold);for(let j=0;j<10;j++)r(seat-4,36+j*5,4+rnd(5),2,ink);}
    else{tent(seat,99,29);flag(seat,59);tent(seat-63,100,17);tent(seat+76,94,15);}
  }else if(farEast){
    if(is(/wsgport|lvshun/)){
      for(let i=0;i<13;i++)facade(i*26,65+rnd(9),27,21,ivory);
      for(const x of [30,85,236,288]){tower(x,88,41,20);flag(x-6,44);}
      pagoda(seat,84,29,3);portico(seat-25,75,50);
    }else{
      pagoda(seat,84,31,is(/changan/)?4:3);pagoda(seat-79,85,17,sakura?5:2);pagoda(seat+84,81,18,2);
      if(is(/changan|castle/)){facade(0,80,320,17);for(const x of [30,seat,290])pagoda(x,87,20,1);}
      else for(let j=-3;j<=3;j++)pagoda(seat+j*48,94,18,1);
    }
  }else if(is(/potala/)){
    for(let i=0;i<4;i++){const w=156-i*30;facade(seat-w/2,80-i*13,w,17);}
    for(const x of [seat-40,seat-9,seat+15]){facade(x,33,26,36,copper);r(x-2,31,30,4,gold);}
  }else if(is(/atoll/)){
    r(0,78,320,18,'#319698');oval(seat,90,90,13,cream);oval(seat,88,70,10,foliage[3]);tower(seat,86,38,12,'spire');
  }else if(south){
    for(let i=-2;i<=2;i++){
      const x=seat+i*40,h=9-2*Math.abs(i);
      for(let j=0;j<h;j++){const a=21-j*2,y=85-j*6;facade(x-a,y,a*2,8,ivory);r(x-a-2,y,2*a+4,2,copper[1]);}
      oval(x,85-h*6,5,7,gold);r(x,75-h*6,1,7,ink);
    }
  }else if(is(/gaza|kashgar|castle_iranian|castle_mena|iberian/) && city!=='巴格达'){
    for(let j=0;j<3;j++){
      const w=119-j*34,y=70-j*16;facade(seat-w,y,2*w,26,ivory);
      for(const d of [-1,1])tower(seat+w*d,y+24,35+rnd(8),21);
    }
    flag(seat,39);portico(seat-25,74,50);
    if(is(/gaza/))for(const x of [seat-77,seat+66]){oval(x,85,11,9,ink);r(x-11,85,23,11,ink);r(x-7,89,15,2,copper[1]);}
  }else if(is(/iranian|middle_east/)){
    tower(seat+27,83,33,49,'dome');portico(seat-86,72,178);
    for(const d of [-1,1]){tower(seat-17+d*29,94,58,8,'dome');r(seat-22+d*29,50,12,3,gold);}
    r(seat-41,44,49,51,ink);r(seat-39,46,45,47,jade[2]);r(seat-36,49,39,44,ivory[2]);
    poly([[seat-34,94],[seat-34,68],[seat-28,59],[seat-17,53],[seat-6,59],[seat,68],[seat,94]],ink);
    for(let i=0;i<10;i++)r(seat-37+i*4,47,2,2,gold);
  }else if(sand||is(/mena|byzantine|constantinople/)){
    tower(seat,84,33,48,'dome');
    for(const d of [-1,1]){
      tower(seat+d*39,86,24,28,'dome');tower(seat+d*70,93,50+rnd(10),10,is(/byzantine|constantinople/)?'spire':'dome');
    }
    portico(seat-61,72,122);
  }else if(is(/haven|anchor|mediterranean|venice|piran|city_western/)){
    const light=is(/anchor|haven|harbor/);
    for(let i=0;i<9;i++){
      const x=seat-112+i*26,h=18+rnd(17),y=93-h;
      facade(x,y,25,h,i%2?ivory:marble);poly([[x-2,y+1],[x+12,y-11],[x+26,y+1]],ink);
      poly([[x,y],[x+12,y-9],[x+24,y]],i%3?copper[2]:slate[2]);
    }
    const x=seat+(light?-58:34);tower(x,94,55,18,'spire');
    if(light){for(let i=0;i<3;i++)r(x-8,58+i*12,16,5,copper[2]);r(x-10,40,20,8,gold);flag(x,23);}
    else{oval(x,52,6,6,ink);oval(x,52,5,5,cream);line(x,52,x,48,ink);line(x,52,x+3,53,ink);}
    portico(seat-28,72,61);
  }else{
    const cathedral=is(/cathedral/), fort=is(/castle|fortress/);
    portico(seat-61,72,122);facade(seat-28,44,56,41);
    poly([[seat-34,45],[seat,24],[seat+34,45]],tile[1]);poly([[seat-29,44],[seat,27],[seat+12,44]],tile[3]);
    for(const d of [-1,1]){tower(seat+d*36,87,cathedral?57:47,17,'spire');tower(seat+d*77,94,37,18,fort?'':'spire');}
    if(cathedral){oval(seat,56,9,9,ink);oval(seat,56,7,7,gold);r(seat-1,48,3,17,copper[1]);r(seat-8,55,17,3,copper[1]);}
    if(sea){tower(42,91,40,12,'spire');r(36,56,12,5,gold);}
  }
  if(river){
    const water=night?['#2d385e','#746192','#bb8794']:dusk?['#80546b','#bb7473','#ffc98c']:['#207691','#41aaaa','#94ddca'];
    r(0,95,320,45,water[0]);
    for(let i=0;i<450;i++){
      const x=rnd(320),y=95+rnd(45);
      r(x,y,2+rnd(17),1,Math.abs(x-sunX)<rnd(20)?cream:water[1+rnd(2)]);
    }
    function boat(x,y,w){
      poly([[x-w,y],[x+w,y],[x+w-6,y+6],[x-w+8,y+6]],ink);r(x-w+3,y,w*2-6,2,copper[2]);
      r(x,y-w-10,2,w+10,ink);
      poly([[x+2,y-w-8],[x+2,y-2],[x+w-3,y-3]],cream);
      poly([[x-1,y-w-1],[x-3,y-4],[x-w+2,y-3]],dusk?copper[3]:ivory[3]);
      r(x+1,y-w-9,9,3,'#ba3042');r(x-w+6,y+8,w,1,cream);
    }
    if(sea){boat(81,108,23);boat(245,99,15);boat(197,119,12);}
    else{for(let x=45;x<280;x+=31){r(x,100,32,8,ink);r(x+1,101,32,3,ivory[3]);r(x,103,5,12,ink);r(x,104,3,8,ivory[1]);r(x,95,2,6,copper[0]);r(x,95,32,1,copper[1]);}}
    if(sakura){const x=222;for(const dx of [-13,13]){r(x+dx,58,4,50,ink);r(x+dx,58,3,44,'#cf3727');}r(x-23,60,48,5,ink);r(x-22,62,47,3,'#ef4e2c');r(x-17,71,37,4,'#b5382a');}
  }else if(!camp){
    poly([[seat-7,94],[seat+6,94],[seat+35,140],[seat-70,140]],dusk?'#ffcd81':ivory[3]);
    for(let i=0;i<64;i++){const x=rnd(320);if(Math.abs(x-seat)>52)oval(x,94+rnd(14),4+rnd(7),3+rnd(6),sand?ivory[1]:foliage[1]);}
  }
  for(const x of [18,303]){
    if(sand||south){
      const y=41+rnd(22);line(x,125,x+3,y,ink,6);line(x+1,125,x+4,y,ivory[1],3);
      for(let j=0;j<10;j++){
        const dx=(j%2?-1:1)*(9+rnd(29)),dy=rnd(32);
        for(let i=0;i<32;i++){
          const t=i/31,u=x+4+dx*t,v=y+dy*t-17*Math.sin(t*3.14);
          r(u,v,3,6+rnd(5),foliage[0]);r(u,v,3,4,foliage[1]);r(u,v,3,1,foliage[3]);
        }
      }
    }else if(!camp){tree(x,124,32,sakura?pink:night?slate:foliage);tree(x<100?51:277,122,16,sakura?pink:foliage);}
    else{r(x,74,3,62,ink);r(x-12,80,27,2,ink);r(x-9,82,20,26,copper[1]);r(x-7,84,16,22,copper[2]);oval(x,93,5,6,gold);}
  }
  for(let i=0;i<152;i++){
    const x=rnd(320),y=138-rnd(9)-Math.max(0,35-Math.min(x,319-x))*.36;
    oval(x,y+5,4+rnd(8),7,night?slate[0]:sand?'#803d47':'#154643');
  }
  for(let i=0;i<5;i++){const x=83+rnd(124),y=8+rnd(12);r(x,y,2,1,ink);r(x+2,y+1,2,1,ink);r(x+4,y,2,1,ink);}
  return canvas.toDataURL();
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mapPeople,interactionOptions,isShipRow} from '../public/js/map-people.mjs';
const read = path => JSON.parse(readFileSync(new URL('../../'+path+'.json',import.meta.url),'utf8'));
const sample = name => read('standalone/handoff/examples/'+name);
import rules from '../../standalone/rules.cjs';
import {resolveLiveSiteStatus} from '../public/js/format.mjs';
const {catalog} = rules, {cities} = read('output/map-only/data/map-layers');
const map = save => mapPeople(catalog,cities,save);
const person = (data,name) => data.people.find(p=>p.name===name);
const at = (data,code) => data.groups.get(code)?.members.map(p=>p.name);
const choices = (p,contact) => interactionOptions(p,contact).map(([label])=>label);

test('瓜州合并三人，副领地不复制，张赤城随队而无白山封地；不写入输入',()=>{
  const save=sample('lord'), before=JSON.stringify([save,catalog,cities]), data=map(save);
  assert.deepEqual(at(data,'s_jinchang'),['张长春','张赤城','曹海圻']);
  for(const code of ['s_changle','s_yonggui','c_baishan']) assert.equal(at(data,code),undefined);
  assert.deepEqual(person(data,'张长春').lands.map(s=>s.name),['瓜州','常乐','雍归']);
  assert.equal(data.places.has('c_baishan'),false);
  assert.deepEqual(person(data,'张赤城').lands,[]);
  assert.equal(JSON.stringify([save,catalog,cities]),before);
});
test('开局图和冒险者按领地或宫廷定位，不把平安京判给武藏',()=>{
  for(const data of [map(null),map(sample('adventurer'))]){
    assert.deepEqual(at(data,'s_jinchang'),['张长春','张赤城']);
    assert.equal(at(data,'c_baishan'),undefined);
    assert.equal(person(data,'武藏').seat.name,'平安京');
    assert.deepEqual(person(data,'武藏').lands,[]);
  }
});
test('本人、提督、在场、已通笺与未相识的行动权限',()=>{
  const data=map(sample('lord'));
  assert.deepEqual(choices(person(data,'张长春'),{}),[]);
  assert.deepEqual(choices(person(map(sample('admiral')),'张长春'),{}),['当面交谈','寄送书信']);
  assert.deepEqual(choices(person(data,'张赤城'),{}),['当面交谈','寄送书信']);
  assert.deepEqual(choices(person(data,'曹海圻'),{}),['当面交谈','寄送书信','邀请入仕','邀请同行']);
  assert.deepEqual(choices(person(data,'朱邪鞍山'),{}),['寄送书信']);
  assert.deepEqual(choices(person(data,'奥丁')),['派遣使者','请求引荐']);
});
test('离场找场景、准确地名，未知位置不回填历史领地',()=>{
  const save=sample('lord');save.siteCode='s_changan';
  const [akagi,hai]=save.tables.characters;akagi.在场状态='离场';
  assert.deepEqual(at(map(save),'s_jinchang'),['张赤城']);
  assert.deepEqual(at(map(save),'s_changan'),['张长春','曹海圻']);
  akagi.所在地点='常乐';assert.deepEqual(at(map(save),'s_changle'),['张赤城']);
  akagi.所在地点='荒野';hai.在场状态='离场';const data=map(save);
  assert.equal(person(data,'张赤城').location,undefined);
  assert.match(interactionOptions(person(data,'曹海圻'),{})[1][1],/托人/);
});
test('易主按本档分地；新任舰娘、失去主城、全部失地',()=>{
  const save=sample('adventurer');save.tables.characters.push({...sample('lord').tables.characters[1],在场状态:'离场',所在地点:'常乐'});
  const give=(code,name)=>save.tables.strongholds.find(s=>s.据点编号===code).直属领主=name;
  give('s_jinchang','曹海圻');let data=map(save);
  assert.equal(person(data,'曹海圻').lands[0].name,'瓜州');
  assert.notEqual(person(data,'张长春').location.code,'s_jinchang');
  give('s_changle','张长春〔另一人〕');give('s_yonggui','曹海圻');data=map(save);
  assert.equal(person(data,'张长春').location,null);
  assert.deepEqual(at(data,'s_changle'),['曹海圻']);
});
test('圣建、召唤和剧情初遇；其他池与普通路人不冒充舰娘',()=>{
  assert.deepEqual(at(map(sample('battle')),'s_jinchang'),['张长春','张赤城','曹海圻','萨拉托加']);
  for(const 一句话介绍 of ['美国·航母舰娘','舰娘，途经瓜州','旅人，召唤提督的舰娘。']) assert.ok(isShipRow({一句话介绍}));
  assert.equal(isShipRow({一句话介绍:'曾护送两位舰娘的驿卒'}),false);
  assert.equal(isShipRow({姓名:'曹海圻',过往经历:'【原型：tactics_foo】'}),false);
});

test('旧档中的赤城自动归并到张赤城且不凭空取得白山',()=>{
  const save=sample('lord');
  save.tables.characters[0].姓名='赤城';
  const data=map(save);
  assert.deepEqual(at(data,'s_jinchang'),['张长春','张赤城','曹海圻']);
  assert.equal(data.places.has('c_baishan'),false);
  assert.deepEqual(person(data,'张赤城').lands,[]);
  assert.match(interactionOptions(person(data,'张赤城'),{})[0][1],/张赤城/);
  assert.ok(isShipRow({姓名:'赤城',一句话介绍:'凉州刺史虚衔'}));
});

test('原史载坐标吸附正式城镇，开局无虚构县，旧档原主及易主各自生效',()=>{
  const data = map(null), old = sample('adventurer'), before = JSON.stringify(old);
  const legacy = map(old);
  const expected = {奥丁:'雷伊',大淀:'拉卡',毛奇:'汉堡',莫斯科:'基辅',寒武纪:'科尔多瓦',基辅:'塞萨洛尼基',絮库夫:'亚丁',秋月:'博多'};
  assert.equal([...data.groups.keys()].some(code=>code.startsWith('c_')),false);
  assert.deepEqual(at(data,'s_tabriz'),['不惧']);
  assert.equal(catalog.sites.find(s=>s.code==='s_constantinople').rawLord,'巴西尔〔1700〕');
  assert.equal(catalog.sites.find(s=>s.code==='s_baghdad').rawLord,'穆塔兹〔34014〕');
  for (const [name,city] of Object.entries(expected)) {
    const p = person(data,name), site = p.seat;
    assert.equal(site.name,city);
    assert.deepEqual(p.lands,[site]);
    assert.deepEqual(at(data,site.code),[name]);
    assert.equal(resolveLiveSiteStatus(site,null,catalog).gov,'港区制');
    const live = resolveLiveSiteStatus(site,old,catalog);
    assert.equal(live.changed,false);
    assert.equal(live.realm,site.realm);
    assert.equal(live.liveLord,site.shipOrigin.rawLord);
    assert.deepEqual(person(legacy,name).lands,[]);
    assert.equal(person(legacy,name).location.code,site.shipOrigin.code);
  }
  assert.equal(JSON.stringify(old),before);
  const rayy = person(data,'奥丁').seat;
  old.tables.strongholds.find(s=>s.据点编号===rayy.code).直属领主='曹海圻';
  old.tables.characters.push({...sample('lord').tables.characters[1],在场状态:'离场',所在地点:'雷伊'});
  const changed=map(old);
  assert.deepEqual(at(changed,rayy.code),['曹海圻']);
  assert.equal(person(changed,'奥丁').location,null);
  assert.equal(resolveLiveSiteStatus(rayy,old,catalog).changed,true);
});

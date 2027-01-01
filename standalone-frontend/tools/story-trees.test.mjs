import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  STORY_CITIES,
  STORY_TREES,
  getTreeNodes,
  getStoryTree,
  resolveDefaultTreeId,
  isPlayerOwnedTree,
  evaluateStoryTree,
} from '../public/js/story-trees.mjs';

const require = createRequire(import.meta.url);
const { Game, catalog } = require('../../standalone/game.cjs');

function makeGame(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-story-tree-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return new Game(dir);
}

function cloneHoldings(strongholds) {
  return strongholds.map((s) => ({ ...s }));
}

function give(strongholds, id, lord) {
  const row = strongholds.find((s) => s.据点编号 === 's_' + id);
  assert.ok(row, 'missing stronghold s_' + id);
  row.直属领主 = lord;
}

test('18 位 867 特殊舰娘任务树结构完整、据点与正式图册 100% 对齐、文案合规且 CG 路径有效', () => {
  assert.equal(STORY_TREES.length, 18);
  assert.equal(STORY_TREES.filter((t) => t.group === 'major').length, 6);
  assert.equal(STORY_TREES.filter((t) => t.group === 'minor').length, 12);

  const siteByCode = new Map(catalog.sites.map((s) => [s.code, s]));
  for (const [id, label] of Object.entries(STORY_CITIES)) {
    const site = siteByCode.get('s_' + id);
    assert.ok(site, `STORY_CITIES 未知据点 s_${id}`);
    assert.equal(site.name, label, `STORY_CITIES 据点名不匹配 s_${id}`);
  }

  const treeIds = new Set();
  const placeholderRe = /\[[A-Za-z_][^\]]*\]|\$[A-Za-z0-9_]+\$|#![A-Za-z]?|#[A-Z]\b/;
  const bannedRe = /年仅十六|仅16岁|巴文德家族的幼女|\d+年生/;
  const forbiddenCgs = new Set([
    'gfx/interface/illustrations/event_scenes/super_tang.dds',
    'gfx/interface/illustrations/event_story/super_tang.dds',
  ]);

  for (const tree of STORY_TREES) {
    assert.ok(!treeIds.has(tree.id), `重复任务树 id: ${tree.id}`);
    treeIds.add(tree.id);
    assert.ok(siteByCode.has(tree.siteCode), `${tree.id} 起点据点无效: ${tree.siteCode}`);
    const nodes = getTreeNodes(tree);
    assert.ok(nodes.length >= 2, `${tree.id} 节点数不足`);

    const nodeIds = new Set();
    for (const n of nodes) {
      assert.ok(!nodeIds.has(n.id), `${tree.id} 存在重复节点 ${n.id}`);
      nodeIds.add(n.id);
      for (const sid of n.sites || []) {
        assert.ok(STORY_CITIES[sid], `${tree.id}.${n.id} 缺少据点映射 ${sid}`);
        assert.ok(siteByCode.has('s_' + sid), `${tree.id}.${n.id} 据点不存在于 catalog: s_${sid}`);
      }
      const ev = n.event;
      assert.ok(ev && ev.title?.trim(), `${tree.id}.${n.id} 缺少事件标题`);
      assert.ok(Array.isArray(ev.paragraphs) && ev.paragraphs.length > 0, `${tree.id}.${n.id} 缺少事件正文`);
      assert.ok(ev.confirmLabel?.trim(), `${tree.id}.${n.id} 缺少确认按钮文案`);
      assert.equal(ev.cg?.mod, '2973143830', `${tree.id}.${n.id} CG mod 无效`);
      assert.ok(
        ev.cg?.path?.startsWith('gfx/interface/illustrations/') && ev.cg.path.endsWith('.dds'),
        `${tree.id}.${n.id} CG 路径无效: ${ev.cg?.path}`
      );
      assert.ok(!forbiddenCgs.has(ev.cg.path), `${tree.id}.${n.id} 使用了已知 404 CG: ${ev.cg.path}`);

      const joined = [
        tree.title,
        tree.subtitle,
        n.title,
        n.badge,
        n.targetHint,
        ev.kicker,
        ev.title,
        ev.quote,
        ...ev.paragraphs,
        ev.confirmLabel,
      ]
        .filter(Boolean)
        .join('\n');
      assert.equal(placeholderRe.test(joined), false, `${tree.id}.${n.id} 残留 CK3 占位符/格式符`);
      assert.equal(bannedRe.test(joined), false, `${tree.id}.${n.id} 命中禁词`);
    }
  }
});

test('catalog.lords 全部 12 领主含势力志略，6 大主力工程领主含大型工程与志向', () => {
  const lords = Object.values(catalog.lords);
  assert.equal(lords.length, 12);
  const majorKeys = new Set(['changchun', 'Z1', 'Randolph', 'Hatsunatsu', 'Musashi', 'Taihou']);
  for (const lord of lords) {
    assert.ok(lord.bio && lord.bio.trim().length > 20, `${lord.name} 缺少 bio`);
    if (majorKeys.has(lord.key)) {
      assert.ok(lord.projectDesc && lord.projectDesc.trim().length > 15, `${lord.name} 缺少 projectDesc`);
    }
  }
});

test('resolveDefaultTreeId 与 isPlayerOwnedTree 正确匹配 12 领主、12 受召提督（含迁移后）与无地冒险者', (t) => {
  const game = makeGame(t);
  const expectedByKey = {
    changchun: 'changchun',
    anshan: 'anshan',
    royal_li01: 'royal_li01',
    Musashi: 'musashi',
    lexington: 'lexington',
    Z1: 'z1',
    renown: 'renown',
    Randolph: 'randolph',
    Hatsunatsu: 'hatsunatsu',
    Haida: 'haida',
    Taihou: 'taihou',
    G15: 'g15',
  };

  for (const [code, lord] of Object.entries(catalog.lords)) {
    const expected = expectedByKey[lord.key];
    const lordSave = game.create({ role: 'lord', siteCode: code });
    assert.equal(resolveDefaultTreeId(lordSave, catalog), expected, `lord ${lord.name}`);
    assert.equal(isPlayerOwnedTree(getStoryTree(expected), lordSave, catalog), true);
    assert.equal(isPlayerOwnedTree(getStoryTree(expected === 'z1' ? 'changchun' : 'z1'), lordSave, catalog), false);

    const admSave = game.create({ role: 'admiral', siteCode: code, heroName: '提督甲' });
    assert.equal(resolveDefaultTreeId(admSave, catalog), expected, `admiral ${lord.name}`);
    // 提督行旅至其他城市后，仍按召唤者身份命中原属任务树
    const movedAdm = { ...admSave, siteCode: code === 's_changan' ? 's_luoyang' : 's_changan' };
    assert.equal(resolveDefaultTreeId(movedAdm, catalog), expected, `moved admiral ${lord.name}`);
  }

  const advSave = game.create({ role: 'adventurer', siteCode: 's_changan', heroName: '游侠' });
  assert.equal(resolveDefaultTreeId(advSave, catalog), null);
  assert.equal(isPlayerOwnedTree(getStoryTree('changchun'), advSave, catalog), false);
});

test('Z1、伦道夫、初夏主力树：实控判定、失城回退与新月之弧盟友联动汇合', (t) => {
  const game = makeGame(t);
  const baseSave = game.create({});

  // Z1: 双路汇合至最后的罗马人，失城即回退
  const z1Tree = getStoryTree('z1');
  const z1Sh = cloneHoldings(baseSave.tables.strongholds);
  for (const id of ['bari', 'palermo', 'libtripoli', 'piran', 'venezia', 'milano', 'genoa', 'roma']) {
    give(z1Sh, id, '蕾贝尔〔hm_nautikos01〕');
  }
  assert.equal(evaluateStoryTree(z1Tree, z1Sh).result.get('z1_roma').done, true);
  give(z1Sh, 'venezia', '总督');
  const z1Lost = evaluateStoryTree(z1Tree, z1Sh).result;
  assert.equal(z1Lost.get('z1_ravenna').done, false);
  assert.equal(z1Lost.get('z1_lombardy').ready, false);
  assert.equal(z1Lost.get('z1_roma').ready, false);

  // 伦道夫：新月之弧接受初夏实控巴格达
  const randTree = getStoryTree('randolph');
  const rSh = cloneHoldings(baseSave.tables.strongholds);
  for (const id of ['ghazza', 'jerusalem', 'makka', 'muscat', 'aden', 'damascus', 'halab', 'raqqa']) {
    give(rSh, id, '伦道夫〔hm_yassin01〕');
  }
  assert.equal(evaluateStoryTree(randTree, rSh).result.get('rand_arc').done, false);
  give(rSh, 'baghdad', '初夏〔hm_abumuslim11〕');
  assert.equal(evaluateStoryTree(randTree, rSh).result.get('rand_arc').done, true);

  // 初夏：fork3-left2 仅等左二路，且新月之弧接受伦道夫实控大马士革/耶路撒冷
  const hsTree = getStoryTree('hatsunatsu');
  const hSh = cloneHoldings(baseSave.tables.strongholds);
  for (const id of ['isfahan', 'rayy', 'tabriz', 'hormuz', 'basra', 'baghdad', 'mosul']) {
    give(hSh, id, '初夏〔hm_abumuslim11〕');
  }
  give(hSh, 'damascus', '伦道夫〔hm_yassin01〕');
  give(hSh, 'jerusalem', '伦道夫〔hm_yassin01〕');
  // 第三路 merv/herat 未控不影响 hs_arc
  const hsEval = evaluateStoryTree(hsTree, hSh).result;
  assert.equal(hsEval.get('hs_merv').done, false);
  assert.equal(hsEval.get('hs_arc').ready, true);
  assert.equal(hsEval.get('hs_arc').done, true);
});

test('武藏御谋反与大凤红岸线：真实军力/天数/设施/宣战条件，isSelf=false 不误判他国档', (t) => {
  const game = makeGame(t);
  const musashiSave = game.create({ role: 'lord', siteCode: 's_kyo' });
  const musashiTree = getStoryTree('musashi');

  // 初始 867-01-01：平安京在藤原良房手下，ymf_01 达成，其余按军力/天数卡关
  const m0 = evaluateStoryTree(musashiTree, musashiSave.tables.strongholds, { save: musashiSave, isSelf: true }).result;
  assert.equal(m0.get('ymf_01').done, true);
  assert.equal(m0.get('ymf_05').done, false);
  assert.equal(m0.get('ymf_kyo').done, false);

  // 推进 160 日 + 扩编至 4 队 + 随行角色 + 宣战平安京 → 全部前置就绪，仅缺收复平安京
  const mProg = structuredClone(musashiSave);
  mProg.tables.global[0].当前时间 = '0867-06-15 08:00';
  mProg.tables.regiments = [{ row_id: 1, 兵团名: '北面武士', 队数: 4 }];
  mProg.tables.characters = [{ row_id: 1, 姓名: '楠木正成' }];
  mProg.wars = { s_kyo: { active: true } };

  // 非本主角档（isSelf=false）不得用当前玩家军力/时间误判武藏进度
  const mForeign = evaluateStoryTree(musashiTree, mProg.tables.strongholds, { save: mProg, isSelf: false }).result;
  assert.equal(mForeign.get('ymf_02').done, false);
  assert.equal(mForeign.get('ymf_05').done, false);

  const mSelf = evaluateStoryTree(musashiTree, mProg.tables.strongholds, { save: mProg, isSelf: true }).result;
  for (const id of ['ymf_01', 'ymf_02', 'ymf_03', 'ymf_04', 'ymf_05', 'ymf_06', 'ymf_07']) {
    assert.equal(mSelf.get(id).done, true, `musashi ${id} should be done`);
  }
  assert.equal(mSelf.get('ymf_kyo').ready, true);
  assert.equal(mSelf.get('ymf_kyo').done, false);
  give(mProg.tables.strongholds, 'kyo', '武藏〔hm_musashi01〕');
  assert.equal(
    evaluateStoryTree(musashiTree, mProg.tables.strongholds, { save: mProg, isSelf: true }).result.get('ymf_kyo').done,
    true
  );

  // 大凤：isSelf=false 时不误判广播进度；终局接受任一舰娘势力控长安
  const taihouSave = game.create({ role: 'lord', siteCode: 's_dagon' });
  const taihouTree = getStoryTree('taihou');
  const tProg = structuredClone(taihouSave);
  tProg.tables.global[0].当前时间 = '0867-04-20 08:00';
  tProg.tables.regiments = [{ row_id: 1, 兵团名: '天兵', 队数: 5 }];
  const tForeign = evaluateStoryTree(taihouTree, tProg.tables.strongholds, { save: tProg, isSelf: false }).result;
  assert.equal(tForeign.get('rc_0084').done, true);
  assert.equal(tForeign.get('rc_broadcast').done, false);

  for (const id of ['pagan', 'thang_long', 'nanhai']) give(tProg.tables.strongholds, id, '大凤〔hm_zheng01〕');
  give(tProg.tables.strongholds, 'changan', '张长春〔hm_guiyi01〕');
  const tSelf = evaluateStoryTree(taihouTree, tProg.tables.strongholds, { save: tProg, isSelf: true }).result;
  assert.equal(tSelf.get('rc_beihai').done, true);
  assert.equal(tSelf.get('rc_victory').done, true);
  assert.equal(tSelf.get('rc_restore').done, true);
});

test('初姬与海达人按单城精准判定盟友归属，不串城误判', (t) => {
  const game = makeGame(t);
  const baseSave = game.create({});

  // 初姬 g15_indian_ocean：大凤控大光有效，但大凤控古里不算初姬实控
  const g15Tree = getStoryTree('g15');
  const gSh = cloneHoldings(baseSave.tables.strongholds);
  give(gSh, 'calicut', '大凤〔hm_zheng01〕');
  give(gSh, 'dagon', '大凤〔hm_zheng01〕');
  const g1 = evaluateStoryTree(g15Tree, gSh).result.get('g15_indian_ocean');
  assert.equal(g1.done, false);
  assert.equal(g1.heldSites.has('dagon'), true);
  assert.equal(g1.heldSites.has('calicut'), false);
  give(gSh, 'calicut', '初姬〔hm_neozeon_shi21〕');
  assert.equal(evaluateStoryTree(g15Tree, gSh).result.get('g15_indian_ocean').done, true);

  // 海达人 hai_guard：初夏控雷伊有效，但初夏控撒马尔罕不算海达人实控
  const haidaTree = getStoryTree('haida');
  const hSh = cloneHoldings(baseSave.tables.strongholds);
  for (const id of ['kyzyl-su', 'merv', 'bukhara']) give(hSh, id, '海达人〔hm_steppe01〕');
  give(hSh, 'samarkand', '初夏〔hm_abumuslim11〕');
  give(hSh, 'rayy', '初夏〔hm_abumuslim11〕');
  const h1 = evaluateStoryTree(haidaTree, hSh).result.get('hai_guard');
  assert.equal(h1.done, false);
  assert.equal(h1.heldSites.has('rayy'), true);
  assert.equal(h1.heldSites.has('samarkand'), false);
  give(hSh, 'samarkand', '海达人〔hm_steppe01〕');
  assert.equal(evaluateStoryTree(haidaTree, hSh).result.get('hai_guard').done, true);
});

test('张长春「长鞍之缘」使用正式地名「武威」，归附后朱邪鞍山任务树首节点保持达成', async (t) => {
  const changchunTree = getStoryTree('changchun');
  const side = changchunTree.sideNodes?.find((s) => s.id === 'chang_an_zhi_yuan');
  assert.ok(side, '缺少长鞍之缘支线定义');
  assert.match(side.summary, /武威/);
  assert.doesNotMatch(side.summary, /姑臧/);

  const storyTreeSrc = fs.readFileSync(new URL('../public/js/story-tree.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(storyTreeSrc, /姑臧/);

  const game = makeGame(t);
  const save = game.create({ role: 'lord', siteCode: 's_jinchang' });
  const res = await game.action(save.id, { key: 'cazy-test', base: 0, type: 'story_action', id: 'chang_an_zhi_yuan' });
  assert.match(res.result.message, /长鞍之缘/);

  const after = game.read(save.id);
  const lingwu = after.tables.strongholds.find((s) => s.据点编号 === 's_lingwu');
  assert.equal(lingwu.直属领主, '朱邪鞍山〔封臣·张长春〕');

  const anshanTree = getStoryTree('anshan');
  const anshanEval = evaluateStoryTree(anshanTree, after.tables.strongholds, { isSelf: false, vassals: [] });
  assert.equal(anshanEval.result.get('ans_lingwu').done, true);
});

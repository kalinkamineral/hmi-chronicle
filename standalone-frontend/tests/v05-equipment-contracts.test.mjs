import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { LedgerView } from '../public/js/ledger.mjs';
import { getProtagonistInfo } from '../public/js/format.mjs';
import { ChronicleView } from '../public/js/chronicle.mjs';

const require = createRequire(import.meta.url);
const { Game } = require('../../standalone/game.cjs');
const { options } = require('../../standalone/actions.cjs');
const { catalog } = require('../../standalone/rules.cjs');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-fe-v05-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makeView() {
  const view = Object.create(LedgerView.prototype);
  view.catalog = catalog;
  view.art = {};
  view.domainSubtab = 'overview';
  view.manorDrawerOpen = false;
  view.manorSelected = 'main';
  return view;
}

test('人物总览渲染装备栏与饰品栏、六维加成徽章及行囊穿戴卸下按钮', (t) => {
  const g = new Game(tempDir(t));
  const save = g.create();
  const opt = options(save);
  const view = makeView();
  const html = view._renderOverview({ mode: 'live', save, options: opt, busy: false, inBattle: false });

  assert.match(html, /data-equipment-panel/);
  assert.match(html, /主装备（武器 · 甲胄 · 冠冕 · 印信）/);
  assert.match(html, /随身饰品（4 槽位）/);
  assert.match(html, /data-equip-slot="weapon"/);
  assert.match(html, /data-equip-slot="trinket1"/);
  assert.match(html, /百辟刀/);
  assert.match(html, /class="attr-bonus-tag num"[^>]*>\+2</);
  assert.match(html, /data-act="equip" data-mode="unequip" data-slot-id="weapon"/);
});

test('武藏无地庄园贵族在总览、领地税账、庄园页与委托榜展示正确身份与分流文案', (t) => {
  const g = new Game(tempDir(t));
  const save = g.create({ siteCode: 's_kyo' });
  const opt = options(save);
  const view = makeView();

  // format.mjs 应将无地庄园贵族行营场景识别为庄园
  const info = getProtagonistInfo(save, catalog);
  assert.equal(info.location, '平安京庄园');

  // 领地空态展示无地庄园贵族引导
  const domainsHtml = view._renderDomains({
    mode: 'live',
    save,
    options: { ...opt, finance: { ...opt.finance, manorTax: 6, tax: 6, net: 6 } },
    busy: false,
    inBattle: false,
  });
  assert.match(domainsHtml, /无地庄园贵族 · 尚无直辖封邑/);
  assert.match(domainsHtml, /庄园 \+6/);
  assert.match(domainsHtml, /庄园设施收益/);

  // 委托榜展示武藏贵族委托与免费刷新按钮，而非雇佣兵差事
  const questsHtml = view._renderQuests({ mode: 'live', save, options: opt, busy: false, inBattle: false });
  assert.match(questsHtml, /data-contract-board="landless_lord"/);
  assert.match(questsHtml, /宫廷雅事与庄园贵族委托/);
  assert.match(questsHtml, /刷新委托（本月免费）/);
  assert.match(questsHtml, /data-act="contract_board" data-mode="accept"/);
  assert.doesNotMatch(questsHtml, /data-act="accept" data-job-id=/);
});

test('有地领主与冒险者委托榜分流渲染，且 chronicle 正确展示 contract_new 提案', (t) => {
  const g = new Game(tempDir(t));
  const lord = g.create();
  const adv = g.create({ role: 'adventurer', siteCode: 's_jinchang', wealthId: 'standard' });
  const view = makeView();

  const lordQuests = view._renderQuests({ mode: 'live', save: lord, options: options(lord), busy: false, inBattle: false });
  assert.match(lordQuests, /data-contract-board="landed_lord"/);
  assert.match(lordQuests, /data-act="contract_board" data-mode="refresh"/);
  assert.doesNotMatch(lordQuests, /data-act="accept" data-job-id=/);

  const advQuests = view._renderQuests({ mode: 'live', save: adv, options: options(adv), busy: false, inBattle: false });
  assert.match(advQuests, /data-contract-board="adventurer"/);
  assert.match(advQuests, /雇佣兵与短期赏金差事/);
  assert.match(advQuests, /仅无地冒险者开放/);
  assert.match(advQuests, /data-act="accept" data-job-id="merc_escort"/);

  const desc = ChronicleView.prototype._describeProposal({
    type: 'contract_new',
    code: 'WT0001',
    name: '修缮西渠水闸',
    patron: '瓜州老匠人',
    reward: '80 金',
    deadline: '半月内',
  });
  assert.match(desc, /WT0001/);
  assert.match(desc, /修缮西渠水闸/);
  assert.match(desc, /瓜州老匠人/);
  assert.match(desc, /80 金/);
});

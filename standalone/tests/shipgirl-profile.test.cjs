'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Game, catalog } = require('../game.cjs');
const { Narrator } = require('../narrative.cjs');
const { start, put } = require('../rules.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmi-portraits-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const game = new Game(dir);
  return { game, n: new Narrator(game) };
}

test('固定领主不带岁数，瓜州双方视角均能召回曹海圻完整条目', (t) => {
  const { game, n } = fixture(t);
  for (const lord of Object.values(catalog.lords)) assert(!Object.hasOwn(lord, 'age'));
  assert.doesNotMatch(JSON.stringify([catalog.bookmarks, catalog.sites]), /年仅十六|仅16岁|巴文德家族的幼女/);
  for (const role of ['lord', 'admiral']) {
    const save = game.create({ role, age: 31 });
    const d = n.begin(save.id, { base: 0, input: '海圻自述' });
    const ctx = n.context(save.id, d.id);
    assert.equal(save.tables.protagonist[0].年龄, role === 'lord' ? '' : 31);
    assert.equal(ctx.hero.年龄, role === 'lord' ? undefined : 31);
    if (role === 'admiral') assert.match(save.opening, /，31岁）/);
    else assert.match(save.opening, /张长春（女），舰娘/);
    for (const name of role === 'lord' ? ['张赤城', '曹海圻'] : ['张长春', '张赤城', '曹海圻']) {
      const person = ctx.people.find(p => p.姓名 === name);
      assert(person, name);
      assert(!Object.hasOwn(person, '年龄'), name);
    }
    const hai = ctx.people.find(p => p.姓名 === '曹海圻');
    assert.match(hai.穿着打扮, /红缎.*金.*盘扣/);
    const bio = ctx.lore.find(e => e.title === '人物｜敦煌·曹海圻');
    assert.match(bio.body, /【外貌】.*【服装】.*【第一人称自述】.*【客观履历】.*社会声部.*内心声部.*他者声部.*症候声部/s);
    assert.doesNotMatch(JSON.stringify([ctx.people, ctx.links, ctx.lore]), /\d+年生|年纪尚幼|童装|幼妹|监护人|四岁|曹海坼/);
    assert.deepEqual(game.read(save.id), save);
  }
});

test('旧档的系统开场与创建回执只在模型上下文去龄，玩家文字和原档保持原样', (t) => {
  const { game, n } = fixture(t);
  const old = start({ siteCode: 's_lingwu' });
  old.tables.protagonist[0].年龄 = 16;
  old.meta.opening = old.meta.opening.replace('鞍山（女）', '鞍山（女，16岁）');
  assert.match(old.meta.opening, /16岁/);
  const save = game.createSave(old);
  const d = n.begin(save.id, { base: 0, input: save.opening + '\n\n驿卒说自己是十六岁。' });
  const ctx = n.context(save.id, d.id);
  assert(!Object.hasOwn(ctx.hero, '年龄'));
  assert.match(ctx.input, /朱邪鞍山（女），舰娘.*驿卒说自己是十六岁。/s);
  assert.doesNotMatch(ctx.actions.join(''), /16岁/);
  assert.deepEqual(game.read(save.id), save);
  assert.equal(game.history(save.id)[0].message, old.meta.opening);
});

test('冒险者保留自定年龄；圣建海圻不再报出生年，普通角色年龄照常可见', async (t) => {
  const { game, n } = fixture(t);
  const state = start({ role: 'adventurer', siteCode: 's_changan', age: 36 });
  put(state.tables, '重要角色表', 0, {
    姓名: '赵七', 年龄: '42', 角色类型: '配角', 一句话介绍: '长安驿卒，曾护送两位舰娘', 在场状态: '在场',
  });
  const save = game.createSave(state);
  assert.match(save.opening, /，36岁）/);
  const d = n.begin(save.id, { base: 0 });
  const ctx = n.context(save.id, d.id);
  assert.equal(ctx.hero.年龄, 36);
  assert.equal(ctx.people.find(p => p.姓名 === '赵七').年龄, '42');
  const admiral = start({ role: 'admiral', siteCode: 's_lingwu', age: 28 });
  admiral.tables.characters[0].年龄 = '16';
  const old = game.createSave(admiral);
  const prompt = n.context(old.id, n.begin(old.id, { base: 0 }).id);
  assert.equal(prompt.hero.年龄, 28);
  assert(!Object.hasOwn(prompt.people[0], '年龄'));
  assert.equal(game.read(old.id).tables.characters[0].年龄, '16');
  const other = game.create({ siteCode: 's_lingwu' });
  await game.action(other.id, { key: 'hai', base: 0, type: 'draw', pool: 'ship', id: 'wsg_HaiChi' });
  const after = n.context(other.id, n.begin(other.id, { base: 1, input: '请海圻进来。' }).id);
  const hai = after.people.find(p => p.姓名 === '海圻');
  assert(hai && !Object.hasOwn(hai, '年龄'));
  assert.doesNotMatch(JSON.stringify(after), /出生于清光绪/);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Game } = require('../game.cjs');
const { Narrator } = require('../narrative.cjs');

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'hmi-roll-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const game = new Game(dir), n = new Narrator(game), {id} = game.create();
  return {dir, game, n, id};
}

test('重 Roll 从原回合前分支，保留先前回执，撤掉旧填表，不重复行动或修改原档', async t => {
  const { game, n, id } = setup(t);
  await game.action(id,{type:'advance',days:1,base:0,key:'before'});
  const before = game.read(id);
  let d = n.begin(id,{base:1,input:'在城门查看来客。',receiptRevisions:[1]});
  const original = '驿卒赵七进门。';
  const meet = {type:'meet',name:'赵七',gender:'男',intro:'驿卒',evidence:'驿卒赵七进门'};
  const replies = {lore:'{"ids":[]}',plan:'城门初开',write:original,extract:JSON.stringify({summary:'会客',proposals:[meet]})};
  d = await n.run(id,d.id,{version:0,lore:true,plan:true},async stage=>replies[stage]);
  n.accept(id,d.id,{version:d.version,approve:[0]});
  await game.action(id,{type:'advance',days:1,base:2,key:'after'});
  const unchanged = game.read(id);
  assert.ok(unchanged.tables.characters.some(c=>c.姓名==='赵七'));
  assert.throws(() => n.reroll(id, { base: 2, revision: 2 }), { status: 409 });
  assert.throws(() => n.reroll(id, { base: 3, revision: 3 }), { status: 422 });
  assert.equal(game.list().length,1);
  const { id: copy } = n.reroll(id, { base: 3, revision: 2 });
  assert.notEqual(copy,id);
  assert.deepEqual(game.read(copy).tables,before.tables);
  assert.equal(game.read(copy).revision,1);
  const [meta] = n.list(copy);
  const newDraft = n.get(copy,meta.id);
  assert.equal(newDraft.input,d.input);
  assert.equal(newDraft.plan,d.plan);
  assert.deepEqual(newDraft.loreIds,[]);
  assert.deepEqual(newDraft.receiptRevisions,[1]);
  for(const key of ['original','body','facts','wavePages']) assert.ok(!(key in newDraft));
  const steps=[];
  const fresh = await n.run(copy,newDraft.id,{version:0,plan:true,lore:true},async(stage,messages)=>{
    steps.push(stage);
    assert.doesNotMatch(JSON.stringify(messages),/驿卒赵七进门/);
    if(stage==='write') assert.equal(JSON.parse(messages.at(-1).content).direction,d.plan);
    return stage==='write'?'来客尚在途中。':'{"summary":"候客"}';
  });
  assert.deepEqual(steps,['write','extract']);
  n.accept(copy,fresh.id,{version:fresh.version});
  assert.equal(game.history(copy).at(-1).body,'来客尚在途中。');
  assert.ok(!game.read(copy).tables.characters.some(c=>c.姓名==='赵七'));
  assert.deepEqual(game.read(id),unchanged);
  assert.equal(game.history(id)[2].body,original);
});

test('只有日志的历史分支可重写开场，中止不落半截正文，继续时不补做选书和推演',async t=>{
  const {game,n,id}=setup(t);
  const d=n.begin(id,{base:0});
  const old=await n.run(id,d.id,{version:0},async stage=>stage==='write'?'风吹军旗。':'{"summary":"军旗"}');
  n.accept(id,d.id,{version:old.version});
  const branch=game.fork(id,1);
  assert.equal(n.list(branch.id).length,0);
  const copy=n.reroll(branch.id,{base:1,revision:1});
  const [draft]=n.list(copy.id);
  assert.equal(draft.input,d.input);
  const controller=new AbortController();
  await assert.rejects(n.run(copy.id,draft.id,{version:0,lore:true,plan:true},async stage=>{
    assert.equal(stage,'write');controller.abort();return '半截正文';
  },controller.signal),{name:'AbortError'});
  assert.equal(n.get(copy.id,draft.id).version,0);
  assert.equal(n.get(copy.id,draft.id).body,undefined);
  assert.equal(game.history(branch.id).at(-1).body,'风吹军旗。');
});

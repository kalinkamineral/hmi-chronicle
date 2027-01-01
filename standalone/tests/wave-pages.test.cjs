const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { Game } = require('../game.cjs');
const { Narrator } = require('../narrative.cjs');

const preset = {
  kind:'write', name:'附页试读', contentOnly:true,
  items:[{id:'wave-extra-options',name:'行动选项',role:'system',enabled:true,content:'另附可供选择的行动。'}],
};
const before = '<wave_plan>场景说明</wave_plan>';
const after = ['<wave_options>1. **备选**：改道去河西。</wave_options>', '<wave_summary>本轮记事</wave_summary>'];
const raw = `前言${before}<content>留在城中。</content>${after[0]}<other>不收录</other>${after[1]}结语`;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'hmi-pages-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const game = new Game(dir), n = new Narrator(game), {id} = game.create();
  const begin = () => n.begin(id,{base:game.read(id).revision,input:'看向城门。'});
  const write = (d, result=raw) => n.stage(id,d.id,{version:d.version,stage:'write',preset},async (_,messages)=>{
    assert.match(messages.at(-1).content,/已启用的附页（行动选项）.*备选行动尚未发生/);
    return result;
  });
  return {game,n,id,begin,write};
}

test('SQLite 草稿和正式回合保留附页，填表和下回历史只读取实际正文',async t=>{
  const {game,n,id,begin,write}=fixture(t);
  let d=await write(begin());
  assert.equal(d.body,'留在城中。');
  assert.equal(d.original,d.body);
  assert.deepEqual(n.get(id,d.id).wavePages,{before:[before],after});
  d=await n.run(id,d.id,{version:d.version},async (stage,messages)=>{
    assert.equal(stage,'extract');
    assert.equal(JSON.parse(messages.at(-1).content).body,d.body);
    assert.doesNotMatch(JSON.stringify(messages),/改道去河西|本轮记事|场景说明|不收录|wave_options/);
    return '{"summary":"留城"}';
  });
  const saved=n.accept(id,d.id,{version:d.version});
  assert.deepEqual(saved.result.wavePages,d.wavePages);
  assert.deepEqual(game.history(id).at(-1).wavePages,d.wavePages);
  assert.deepEqual(game.history(game.fork(id,saved.revision).id).at(-1).wavePages,d.wavePages);
  const ctx=n.context(id,begin().id);
  assert.deepEqual(ctx.recent,[{input:'看向城门。',body:d.body}]);
  assert.doesNotMatch(JSON.stringify(ctx),/改道去河西|本轮记事|场景说明/);
});

test('正文有变更时旧附页失效，原文保存和重试不会串楼，兼容无附页的草稿',async t=>{
  const {n,id,begin,write}=fixture(t);
  const first=await write(begin());
  const unchanged=n.edit(id,first.id,{version:first.version,body:first.body});
  assert.deepEqual(unchanged.wavePages,first.wavePages);
  const edited=n.edit(id,first.id,{version:unchanged.version,body:'离开城池。'});
  assert.ok(!('wavePages' in edited));
  const rerolled=await write(edited,'<wave_plan>换景<content>看雪。</content>');
  assert.deepEqual(rerolled.wavePages,{before:['<wave_plan>换景'],after:[]});
  const plain=await n.stage(id,first.id,{stage:'write',version:rerolled.version},async()=>'新正文。');
  assert.ok(!('wavePages' in plain));
  const custom=await write(await write(plain),'<content>无附页。</content><other>杂文</other>');
  assert.ok(!('wavePages' in custom));
  assert.equal((await write(custom,'无标签。')).body,'无标签。');
  await assert.rejects(write(begin(),'<content>没有结尾'),/缺少 <\/content>/);
});

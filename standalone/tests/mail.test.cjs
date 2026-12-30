'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { Game, catalog } = require('../game.cjs');
const { options } = require('../actions.cjs');
const { Narrator } = require('../narrative.cjs');
const { createServer } = require('../server.cjs');
const commerce = require('../commerce.cjs');

function tmpDir(t, prefix = 'hmi-mail-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function listen(t, server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

test('867 开局舰娘实控的所有城市与城镇均默认实行港区制，options 暴露地产改建状态与改建原因', async (t) => {
  const g = new Game(tmpDir(t));
  const save = g.create({});
  const sh = save.tables.strongholds;
  const shipgirlUrban = sh.filter(
    (s) => ['城市', '城镇'].includes(s.据点类型) && String(s.直属领主).includes('〔hm_')
  );
  assert.equal(shipgirlUrban.length, 15);
  for (const s of shipgirlUrban) {
    assert.equal(s.地产改建, '港区', s.据点名称 + ' 应为港区地产');
    assert.equal(commerce.system(s), '港区制', s.据点名称 + ' 应实行港区制');
  }
  const opt = options(save);
  assert.equal(opt.domains[0].settlement.estate, '港区');
  assert.equal(opt.domains[0].canReform, true);
  assert.equal(opt.domains[0].reformIssue, '');
  assert.equal(opt.domains[2].canReform, false);
  assert.match(opt.domains[2].reformIssue, /城市和城镇/);

  // 改行共和制再改建回港区制
  const r1 = await g.action(save.id, { key: 'ref-rep', base: 0, type: 'reform', rowId: 1, system: '共和制' });
  assert.equal(r1.result.estate, '无');
  assert.equal(options(g.read(save.id)).domains[0].settlement.estate, '无');
  const r2 = await g.action(save.id, { key: 'ref-port', base: 1, type: 'reform', rowId: 1, system: '港区制' });
  assert.equal(r2.result.estate, '港区');
  assert.match(r2.result.message, /地产改建为港区制/);
  assert.equal(options(g.read(save.id)).domains[0].settlement.estate, '港区');

  // 协理提督不可代领主改建，且返回清晰原因
  const adm = g.create({ role: 'admiral', siteCode: 's_jinchang', heroName: '沈砚', gender: '女' });
  const admOpt = options(adm);
  assert.equal(admOpt.domains[0].canReform, false);
  assert.match(admOpt.domains[0].reformIssue, /协理提督/);
});

test('NEOFORCE 实时书信 HTTP 全流程：初通来信、实时回信、主动来信、已读、上下文注入、分支与旧档恢复兼容', async (t) => {
  const dir = tmpDir(t);
  let calls = 0;
  const upstream = await listen(
    t,
    http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      calls += 1;
      const userContent = payload.messages[1].content;
      if (userContent.includes('incomingFromPlayer')) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    subject: '灵武回笺 · 河西近况',
                    body: '瓜州来讯已收悉。朔方军今晨刚点验完马政，灵武港区商栈一切安稳，若有急务可随时以 NEOFORCE 频段相告。',
                    statusNote: '正在灵武校场点验朔方骑卒',
                  }),
                },
              },
            ],
          })
        );
        return;
      }
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  subject: '主动简报 · 远港风声',
                  body: '趁今日风平浪静，顺手通过 NEOFORCE 信道给你捎去一份近况与角色简档。',
                  statusNote: '正巡视港区码头与账房',
                }),
              },
            },
          ],
        })
      );
    })
  );
  const endpoint = upstream + '/v1/chat/completions';
  const url = await listen(
    t,
    createServer({
      dir,
      models: {
        default: { endpoint, model: 'mock-mail', key: 'secret-key' },
      },
    })
  );

  async function api(route, data, expectedStatus = 200) {
    const res = await fetch(url + '/api' + route, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', 'x-hmi': '1' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const json = await res.json();
    assert.equal(res.status, expectedStatus, JSON.stringify(json));
    return json;
  }

  const health = await api('/health');
  assert(health.models.includes('mail'));

  const save = await api('/saves', {});
  const base = '/saves/' + save.id;

  // 1) 初次拉取信箱自动含 1 封主动欢迎来信（带角色简档）
  const box0 = await api(base + '/mail');
  assert.equal(box0.unreadTotal, 1);
  assert.equal(box0.messages.length, 1);
  assert.equal(box0.messages[0].proactive, true);
  assert(box0.messages[0].profile && box0.messages[0].profile.name);
  const names0 = box0.contacts.map((c) => c.name).sort();
  assert.deepEqual(names0, ['张赤城', '曹海圻', '朱邪鞍山']);
  assert(!names0.includes('列克星敦') && !names0.includes('Z1') && !names0.includes('标枪'));

  // 2) 给指定舰娘发实时信，不改变存档 revision
  const target = box0.contacts.find((c) => c.name === '朱邪鞍山') || box0.contacts[0];
  const sentRes = await api(base + '/mail/send', { contactId: target.id, body: '鞍山，灵武近来军务如何？' });
  assert.equal(sentRes.sent.direction, 'out');
  assert.equal(sentRes.reply.direction, 'in');
  assert.match(sentRes.reply.body, /朔方军/);
  assert.equal(sentRes.reply.profile.statusNote, '正在灵武校场点验朔方骑卒');
  assert.equal((await api(base)).revision, 0);
  assert.equal(calls, 1);

  // 3) 标记全部已读
  const readRes = await api(base + '/mail/read', {});
  assert.equal(readRes.unreadTotal, 0);

  // 4) 推进 1 天后触发主动来信
  await api(base + '/actions', { key: 'adv-1', base: 0, type: 'advance', days: 1 });
  const pulled = await api(base + '/mail/pull', { reason: 'advance' });
  assert.equal(pulled.created, true);
  assert.equal(pulled.aiGenerated, true);
  assert.equal(pulled.mailbox.unreadTotal, 1);

  // 同一版本再次自动 pull 不重复刷屏
  const pulledAgain = await api(base + '/mail/pull', { reason: 'advance' });
  assert.equal(pulledAgain.created, false);

  // 5) 叙事上下文注入近期往来书信摘要
  const draft = await api(base + '/drafts', { base: 1, input: '查阅灵武来笺' });
  const ctx = await api(base + '/drafts/' + draft.id + '/context');
  assert(Array.isArray(ctx.letters) && ctx.letters.length >= 2);
  assert(ctx.letters.some((l) => l.subject.includes('灵武回笺')));

  // 6) fork(0) 仅保留 rev<=0 的书信，不含 rev=1 的主动来信
  const forked = await api(base + '/fork', { revision: 0 });
  const forkBox = await api('/saves/' + forked.id + '/mail');
  assert(!forkBox.messages.some((m) => m.saveRevision > 0));
  assert(forkBox.messages.some((m) => m.subject.includes('灵武回笺')));

  // 7) 备份/恢复保留书信，且兼容无 mail 表的旧 .hmi 备份
  const g = new Game(dir);
  const bak1 = path.join(dir, 'with-mail.hmi');
  g.backup(save.id, bak1);
  const restored1 = g.restore(bak1);
  const restoredBox = await api('/saves/' + restored1.id + '/mail');
  assert.equal(restoredBox.messages.length, pulled.mailbox.messages.length);

  const bakLegacy = path.join(dir, 'legacy-no-mail.hmi');
  fs.copyFileSync(bak1, bakLegacy);
  const ldb = new DatabaseSync(bakLegacy);
  ldb.exec('DROP TABLE mail');
  ldb.close();
  const restoredLegacy = g.restore(bakLegacy);
  const legacyBox = await api('/saves/' + restoredLegacy.id + '/mail');
  assert.equal(legacyBox.messages.length, 1);
});

test('离线无模型时：发送实时书信返回 503，主动来信自动降级为角色简档短笺，抽卡新舰娘自动寄出报到短笺', async (t) => {
  const dir = tmpDir(t);
  const url = await listen(t, createServer({ dir, models: {} }));
  async function api(route, data, expectedStatus = 200) {
    const res = await fetch(url + '/api' + route, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', 'x-hmi': '1' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const json = await res.json();
    assert.equal(res.status, expectedStatus, JSON.stringify(json));
    return json;
  }
  const save = await api('/saves', {});
  const base = '/saves/' + save.id;
  const box0 = await api(base + '/mail');
  await api(base + '/mail/send', { contactId: box0.contacts[0].id, body: '测试离线发信' }, 503);

  // 圣建胡德后触发 draw 来信，离线自动降级为胡德的报到短笺 + 角色简档
  await api(base + '/actions', { key: 'draw-hood', base: 0, type: 'draw', pool: 'ship', id: 'wsg_Hood' });
  const drawPull = await api(base + '/mail/pull', { reason: 'draw' });
  assert.equal(drawPull.created, true);
  assert.equal(drawPull.aiGenerated, false);
  assert.equal(drawPull.letter.contactName, '胡德');
  assert.equal(drawPull.letter.profile.hull, '战巡');
  assert.match(drawPull.letter.body, /胡德/);
});

test('书信仅显示已认识人物：无地冒险者/陌生领主开局空信箱，圣建后接入新频段且赤城海圻不重复入池', async (t) => {
  const dir = tmpDir(t);
  const url = await listen(t, createServer({ dir, models: {} }));
  const { candidates } = require('../actions.cjs');
  async function api(route, data, expectedStatus = 200) {
    const res = await fetch(url + '/api' + route, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', 'x-hmi': '1' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const json = await res.json();
    assert.equal(res.status, expectedStatus, JSON.stringify(json));
    return json;
  }

  // 1) 张长春开局：赤城与海圻已在角色团，圣建池不再重复出现
  const cc = await api('/saves', {});
  assert.deepEqual(cc.tables.characters.map((c) => c.姓名), ['张赤城', '曹海圻']);
  const shipPool = candidates(cc, 'ship');
  assert(!shipPool.some((x) => x.id === 'wsg_Akagi' || x.id === 'wsg_HaiChi'));
  const ccBox = await api('/saves/' + cc.id + '/mail');
  assert.deepEqual(ccBox.contacts.map((c) => c.name).sort(), ['张赤城', '曹海圻', '朱邪鞍山']);

  // 2) 无地冒险者：开局无已认识舰娘，信箱为空且不强塞欢迎信；圣建后立刻解锁该舰娘频段
  const adv = await api('/saves', { role: 'adventurer', siteCode: 's_changan', wealthId: 'wealthy' });
  const advBox0 = await api('/saves/' + adv.id + '/mail');
  assert.equal(advBox0.contacts.length, 0);
  assert.equal(advBox0.messages.length, 0);
  assert.equal(advBox0.unreadTotal, 0);
  const emptyPull = await api('/saves/' + adv.id + '/mail/pull', { reason: 'auto' });
  assert.equal(emptyPull.created, false);

  await api('/saves/' + adv.id + '/actions', { key: 'adv-draw', base: 0, type: 'draw', pool: 'ship', id: 'wsg_Hood' });
  const advBox1 = await api('/saves/' + adv.id + '/mail');
  assert.deepEqual(advBox1.contacts.map((c) => c.name), ['胡德']);
  assert.equal(advBox1.messages.length, 1);
  assert.equal(advBox1.messages[0].contactName, '胡德');

  // 3) 按 867 设定校验其他领主初始联系人：伦道夫认识初夏；列克星敦开局无跨洲熟识
  const rand = await api('/saves', { role: 'lord', siteCode: 's_ghazza' });
  const randBox = await api('/saves/' + rand.id + '/mail');
  assert.deepEqual(randBox.contacts.map((c) => c.name), ['初夏']);

  const lex = await api('/saves', { role: 'lord', siteCode: 's_exeter' });
  const lexBox = await api('/saves/' + lex.id + '/mail');
  assert.equal(lexBox.contacts.length, 0);
});

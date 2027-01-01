import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import {
  CORE_CHARACTER_DNA,
  ROSTER_STATS,
  canonicalCharacterName,
  derivePoolNaiTag,
  extractMentionedCharacters,
  resolveCharacterDna,
  resolvePoolCharacter,
} from '../public/js/cg-dna.mjs';
import { buildCgRosterSource } from '../tools/build-cg-roster.mjs';
import {
  DEFAULT_NAI_ENDPOINT,
  isNaiV5Model,
  alignDim64,
  snapCoord,
  normalizeNaiEndpoint,
  isRelayEndpoint,
  maskNaiSecret,
  foldCharsForRelay,
  buildNaiRequestPayload,
  extractImageFromZip,
  decodeNaiResponse,
  generateNaiImage,
  readNaiConfig,
  saveNaiConfig,
  clearNaiConfig,
} from '../public/js/nai-client.mjs';
import {
  deterministicPlanCg,
  parseLineProtocolStoryboard,
  planChapterCg,
} from '../public/js/cg-planner.mjs';
import { createMemoryCgStore } from '../public/js/cg-store.mjs';
import { generateChapterCg, listSaveCgs, purgeSaveCgs } from '../public/js/cg-service.mjs';

// 构造标准 1x1 透明 PNG 字节流
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

function buildTestZip(filename, contentBytes, { deflate = false } = {}) {
  const nameBytes = new TextEncoder().encode(filename);
  const payload = deflate ? new Uint8Array(deflateRawSync(contentBytes)) : contentBytes;
  const method = deflate ? 8 : 0;

  const localHeader = new Uint8Array(30 + nameBytes.length);
  const lv = new DataView(localHeader.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(8, method, true);
  lv.setUint32(18, payload.length, true);
  lv.setUint32(22, contentBytes.length, true);
  lv.setUint16(26, nameBytes.length, true);
  localHeader.set(nameBytes, 30);

  const cdOffset = localHeader.length + payload.length;
  const cdHeader = new Uint8Array(46 + nameBytes.length);
  const cv = new DataView(cdHeader.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(10, method, true);
  cv.setUint32(20, payload.length, true);
  cv.setUint32(24, contentBytes.length, true);
  cv.setUint16(28, nameBytes.length, true);
  cv.setUint32(42, 0, true);
  cdHeader.set(nameBytes, 46);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, cdHeader.length, true);
  ev.setUint32(16, cdOffset, true);

  const total = new Uint8Array(localHeader.length + payload.length + cdHeader.length + eocd.length);
  total.set(localHeader, 0);
  total.set(payload, localHeader.length);
  total.set(cdHeader, cdOffset);
  total.set(eocd, cdOffset + cdHeader.length);
  return total;
}

test('V4 / V4.5 / V5 协议构造：V5 强制 karras、64 倍数对齐与坐标吸附', () => {
  assert.equal(isNaiV5Model('nai-diffusion-5-full'), true);
  assert.equal(isNaiV5Model('nai-diffusion-5-curated'), true);
  assert.equal(isNaiV5Model('nai-diffusion-4-5-full'), false);
  assert.equal(isNaiV5Model('nai-diffusion-4-full'), false);

  assert.equal(alignDim64(1200), 1216);
  assert.equal(alignDim64(820), 832);
  assert.equal(snapCoord(0.24), 0.3);
  assert.equal(snapCoord(0.88), 0.9);

  const v5 = buildNaiRequestPayload({
    scenePrompt: 'sunset over silk road fortress',
    characters: [
      { name: '张长春', prompt: '1girl, silver hair', center: { x: 0.27, y: 0.52 } },
      { name: '曹海圻', prompt: '1girl, dark brown hair', center: { x: 0.74, y: 0.48 } },
    ],
    config: {
      endpoint: DEFAULT_NAI_ENDPOINT,
      model: 'nai-diffusion-5-full',
      width: 1200,
      height: 820,
      steps: 28,
      scale: 5.5,
      sampler: 'k_euler_ancestral',
      noiseSchedule: 'native',
      stylePrefix: 'masterpiece, best quality',
      negativePrompt: 'lowres',
    },
    seed: 12345,
  });
  assert.equal(v5.relay, false);
  assert.equal(v5.payload.parameters.params_version, 4);
  assert.equal(v5.payload.parameters.noise_schedule, 'karras');
  assert.equal(v5.payload.parameters.width, 1216);
  assert.equal(v5.payload.parameters.height, 832);
  assert.equal(v5.payload.parameters.v4_prompt.use_coords, true);
  assert.equal(v5.payload.parameters.v4_prompt.use_order, true);
  assert.deepEqual(v5.payload.parameters.v4_prompt.caption.char_captions[0].centers, [{ x: 0.3, y: 0.5 }]);
  assert.deepEqual(v5.payload.parameters.v4_prompt.caption.char_captions[1].centers, [{ x: 0.7, y: 0.5 }]);
  assert.equal(v5.payload.parameters.v4_negative_prompt.legacy_uc, false);

  const v45 = buildNaiRequestPayload({
    scenePrompt: 'night harbor',
    config: {
      endpoint: DEFAULT_NAI_ENDPOINT,
      model: 'nai-diffusion-4-5-full',
      noiseSchedule: 'native',
      stylePrefix: 'masterpiece',
    },
    seed: 1,
  });
  assert.equal(v45.payload.parameters.noise_schedule, 'native');
});

test('中转域名 URL 归一与 foldCharsForRelay 角色并词', () => {
  assert.equal(normalizeNaiEndpoint('https://relay.example.com'), 'https://relay.example.com/ai/generate-image');
  assert.equal(normalizeNaiEndpoint('https://relay.example.com/v1'), 'https://relay.example.com/v1/ai/generate-image');
  assert.equal(normalizeNaiEndpoint('https://relay.example.com/custom/draw'), 'https://relay.example.com/custom/draw');
  assert.equal(isRelayEndpoint('https://relay.example.com/v1'), true);
  assert.equal(isRelayEndpoint('https://image.novelai.net/ai/generate-image'), false);

  const folded = foldCharsForRelay(
    'masterpiece, best quality, ancient fortress',
    [{ char_caption: '1girl, silver hair' }],
    'masterpiece, best quality'
  );
  assert.equal(folded, 'masterpiece, best quality, 1girl, silver hair, ancient fortress');

  const req = buildNaiRequestPayload({
    scenePrompt: 'ancient fortress',
    characters: [{ prompt: '1girl, silver hair' }],
    config: {
      endpoint: 'https://relay.example.com/v1',
      model: 'nai-diffusion-4-5-full',
      stylePrefix: 'masterpiece, best quality',
    },
    seed: 9,
  });
  assert.equal(req.relay, true);
  assert.equal(req.payload.input, 'masterpiece, best quality, 1girl, silver hair, ancient fortress');
  assert.equal(req.payload.parameters.v4_prompt.caption.char_captions.length, 1);
});

test('纯前端响应解码：支持 ZIP STORE、ZIP DEFLATE、直出 PNG 与 JSON b64_json', async () => {
  const zipStore = buildTestZip('image_0.png', TINY_PNG, { deflate: false });
  const resStore = await extractImageFromZip(zipStore);
  assert.equal(resStore.mime, 'image/png');
  assert.deepEqual(resStore.bytes, TINY_PNG);

  const zipDeflate = buildTestZip('image_0.png', TINY_PNG, { deflate: true });
  const resDeflate = await extractImageFromZip(zipDeflate);
  assert.equal(resDeflate.mime, 'image/png');
  assert.deepEqual(resDeflate.bytes, TINY_PNG);

  const pngRes = new Response(TINY_PNG, { headers: { 'content-type': 'image/png' } });
  const decodedPng = await decodeNaiResponse(pngRes);
  assert.equal(decodedPng.mime, 'image/png');
  assert.deepEqual(decodedPng.bytes, TINY_PNG);

  const b64 = Buffer.from(TINY_PNG).toString('base64');
  const jsonRes = new Response(JSON.stringify({ b64_json: b64 }), { headers: { 'content-type': 'application/json' } });
  const decodedJson = await decodeNaiResponse(jsonRes);
  assert.equal(decodedJson.mime, 'image/png');
  assert.deepEqual(decodedJson.bytes, TINY_PNG);
});

test('防重复扣费队列：按 Key 串行、手动优先、仅对 429 重试且 500 立即中止并脱敏密钥', async () => {
  const order = [];
  let active = 0;
  let maxActive = 0;
  const secretKey = 'pst-superSecretToken987654321';
  const makeFetch = (tag, delayMs) => async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    order.push(`start:${tag}`);
    await new Promise((r) => setTimeout(r, delayMs));
    order.push(`end:${tag}`);
    active -= 1;
    return new Response(TINY_PNG, { status: 200, headers: { 'content-type': 'image/png' } });
  };

  const cfg = { endpoint: 'http://127.0.0.1:9999/ai/generate-image', apiKey: secretKey, model: 'nai-diffusion-4-5-full' };
  const p1 = generateNaiImage({ scenePrompt: 'a', config: cfg, priority: 'auto', fetchImpl: makeFetch('first-auto', 30) });
  const p2 = generateNaiImage({ scenePrompt: 'b', config: cfg, priority: 'auto', fetchImpl: makeFetch('second-auto', 5) });
  const p3 = generateNaiImage({ scenePrompt: 'c', config: cfg, priority: 'manual', fetchImpl: makeFetch('manual-jump', 5) });
  await Promise.all([p1, p2, p3]);
  assert.equal(maxActive, 1);
  assert.deepEqual(order, [
    'start:first-auto', 'end:first-auto',
    'start:manual-jump', 'end:manual-jump',
    'start:second-auto', 'end:second-auto',
  ]);

  // 429 重试后成功
  let calls429 = 0;
  const slept = [];
  const res429 = await generateNaiImage({
    scenePrompt: 'retry ok',
    config: cfg,
    sleepImpl: async (ms) => { slept.push(ms); },
    fetchImpl: async () => {
      calls429 += 1;
      if (calls429 <= 2) return new Response('rate limited', { status: 429, headers: { 'retry-after': '1' } });
      return new Response(buildTestZip('out.png', TINY_PNG, { deflate: true }), { status: 200, headers: { 'content-type': 'application/x-zip-compressed' } });
    },
  });
  assert.equal(calls429, 3);
  assert.deepEqual(slept, [1000, 1000]);
  assert.deepEqual(res429.bytes, TINY_PNG);

  // 500 绝不重试，且错误消息脱敏 API Key
  let calls500 = 0;
  await assert.rejects(
    () => generateNaiImage({
      scenePrompt: 'fail500',
      config: cfg,
      fetchImpl: async () => {
        calls500 += 1;
        return new Response(`upstream error for Bearer ${secretKey}`, { status: 500 });
      },
    }),
    (err) => {
      assert.equal(calls500, 1);
      assert.match(err.message, /HTTP 500/);
      assert.ok(!err.message.includes(secretKey), '错误消息不得泄露 API Key');
      return true;
    }
  );
  assert.equal(maskNaiSecret(`bad ${secretKey}`, secretKey).includes(secretKey), false);
});

test('10 位核心角色 DNA 注入、副模型行协议解析、失败降级与独立存储隔离', async () => {
  assert.equal(Object.keys(CORE_CHARACTER_DNA).length, 10);
  assert.equal(canonicalCharacterName('赤城'), '张赤城');
  assert.equal(canonicalCharacterName('海圻'), '曹海圻');
  assert.equal(canonicalCharacterName('鞍山'), '朱邪鞍山');
  const cc = resolveCharacterDna('长春');
  assert.equal(cc.name, '张长春');
  assert.equal(cc.naiTag, 'changchun (warship girls r)');
  assert.match(cc.dna, /changchun \(warship girls r\)/);
  assert.match(cc.dna, /silver white long hair/);
  assert.equal(resolveCharacterDna('朱邪鞍山').naiTag, 'anshan (warship girls r)');
  assert.equal(resolveCharacterDna('Z1').naiTag, 'z1 leberecht maass (warship girls r)');
  assert.equal(resolveCharacterDna('曹海圻').naiTag, 'hai chi (warship girls r)');
  assert.equal(resolveCharacterDna('伦道夫').naiTag, '');
  assert.equal(resolveCharacterDna('初夏').naiTag, '');

  const mentions = extractMentionedCharacters('暮色中的瓜州城头，张长春与海圻并立，赤城拉弓远眺。');
  assert.deepEqual(mentions.map((m) => m.name).sort(), ['张长春', '张赤城', '曹海圻'].sort());

  const parsed = parseLineProtocolStoryboard([
    'CAPTION: 瓜州夜议',
    'SCENE: ancient chinese command hall, warm candlelight, map table',
    'CHAR: 长春 | standing by table, hand on sword hilt',
    'CHAR: 曹海圻 | pointing at sea chart, calm expression',
  ].join('\n'));
  assert.equal(parsed.caption, '瓜州夜议');
  assert.equal(parsed.characters.length, 2);
  assert.equal(parsed.characters[0].name, '张长春');
  assert.match(parsed.characters[0].prompt, /silver white long hair/);
  assert.match(parsed.characters[1].prompt, /twin golden dragons/);  

  // 副模型报错时自动确定性降级
  const degraded = await planChapterCg({
    body: '大雪落在酒泉城垛，张长春按刀望向北方。',
    location: '酒泉',
    useLlmPrompt: true,
    getModels: () => ({ default: { endpoint: 'https://example.invalid/v1/chat/completions', model: 'mock', key: 'k' } }),
    requestModelImpl: async () => { throw new Error('network down'); },
  });
  assert.equal(degraded.usedLlm, false);
  assert.match(degraded.scenePrompt, /snowfall/);
  assert.equal(degraded.characters[0].name, '张长春');

  // 独立存储保存与按 saveId 级联清理
  const memStore = createMemoryCgStore();
  const cfg = { endpoint: 'http://127.0.0.1:9999/ai/generate-image', apiKey: 'pst-testKey123456', model: 'nai-diffusion-4-5-full', useLlmPrompt: false };
  const saved = await generateChapterCg({
    saveId: 'save-alpha',
    revision: 3,
    entry: { body: '瓜州城外风沙漫卷，张长春勒马观阵。', date: '0867-01-02 09:00', summary: '瓜州观阵' },
    location: '瓜州',
    config: cfg,
    store: memStore,
    fetchImpl: async () => new Response(TINY_PNG, { status: 200, headers: { 'content-type': 'image/png' } }),
  });
  assert.equal(saved.saveId, 'save-alpha');
  assert.equal(saved.revision, 3);
  assert.equal((await listSaveCgs('save-alpha', { store: memStore })).length, 1);
  assert.equal(await purgeSaveCgs('save-alpha', { store: memStore }), 1);
  assert.equal((await listSaveCgs('save-alpha', { store: memStore })).length, 0);
});

test('三池（战舰少女R / 明日方舟 / 少女前线）全量自动映射、特例纠偏与跨池重名消歧', () => {
  // 校验生成的 cg-roster.mjs 与三大 JSON 源表严格同步
  const currentRoster = readFileSync(new URL('../public/js/cg-roster.mjs', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.equal(currentRoster, buildCgRosterSource());
  assert.equal(ROSTER_STATS.wsg, 679);
  assert.equal(ROSTER_STATS.ark, 437);
  assert.equal(ROSTER_STATS.gfl, 418);
  assert.equal(ROSTER_STATS.total, 1534);

  // 战舰少女R 特例与异型
  assert.equal(resolveCharacterDna('胡德').dna, '1girl, hood (warship girls r)');
  assert.equal(resolveCharacterDna('重庆').dna, '1girl, chongqing (warship girls r)');
  assert.equal(resolveCharacterDna('宁海').dna, '1girl, ning hai (warship girls r)');
  assert.equal(resolveCharacterDna('Z16').dna, '1girl, z16 friedrich eckoldt (warship girls r)');
  assert.equal(resolveCharacterDna('列克星敦(CV-16)').dna, '1girl, lexington (cv-16) (warship girls r)');

  // 明日方舟：撇号、异格、男干员、机械小车、联动原 IP
  assert.equal(resolveCharacterDna('阿米娅').dna, '1girl, amiya (arknights)');
  assert.equal(resolveCharacterDna('凯尔希').dna, "1girl, kal'tsit (arknights)");
  assert.equal(resolveCharacterDna('陈').dna, "1girl, ch'en (arknights)");
  assert.equal(resolveCharacterDna('假日威龙陈').dna, "1girl, ch'en the holungday (arknights)");
  assert.equal(resolveCharacterDna('维什戴尔').dna, "1girl, wis'adel (arknights)");
  assert.equal(resolveCharacterDna('鸿雪').dna, '1girl, pozyomka (arknights)');
  assert.equal(resolveCharacterDna('银灰').dna, '1boy, silverash (arknights)');
  assert.equal(resolveCharacterDna('玛恩纳').dna, '1boy, mlynar (arknights)');
  assert.equal(resolveCharacterDna('Lancet-2').dna, 'robot, lancet-2 (arknights)');
  assert.equal(resolveCharacterDna('玛露西尔').dna, '1girl, marcille donato');
  assert.equal(resolveCharacterDna('Oblivionis').dna, '1girl, togawa sakiko');

  // 少女前线：代号、连字符与中系/经典枪名纠偏
  assert.equal(resolveCharacterDna('HK416').dna, "1girl, hk416 (girls' frontline)");
  assert.equal(resolveCharacterDna('UMP45').dna, "1girl, ump45 (girls' frontline)");
  assert.equal(resolveCharacterDna('AR15').dna, "1girl, st ar-15 (girls' frontline)");
  assert.equal(resolveCharacterDna('M4SOPMODII').dna, "1girl, m4 sopmod ii (girls' frontline)");
  assert.equal(resolveCharacterDna('春田').dna, "1girl, springfield (girls' frontline)");
  assert.equal(resolveCharacterDna('莫辛-纳甘').dna, "1girl, mosin-nagant (girls' frontline)");
  assert.equal(resolveCharacterDna('95式').dna, "1girl, type 95 (girls' frontline)");
  assert.equal(resolveCharacterDna('汉阳造').dna, "1girl, hanyang type 88 (girls' frontline)");
  assert.equal(derivePoolNaiTag('gfl', 'tactics_K3'), "k3 (girls' frontline)");
  assert.equal(derivePoolNaiTag('gfl', 'tactics_K31'), "k31 (girls' frontline)");

  // 跨池重名消歧：通过存档【原型：...】区分 闪电(格里芬 vs 舰R) 与 德克萨斯(干员 vs 舰R)
  const saveWithGfl = {
    tables: {
      characters: [
        { 姓名: '闪电', 性别: '女', 在场状态: '在场', 过往经历: '0867-01-03 于瓜州，格里芬指名雇佣。【原型：tactics_OTs14】' },
        { 姓名: '德克萨斯（干员）', 性别: '女', 在场状态: '在场', 过往经历: '0867-01-04 于瓜州，罗德岛指名寻访。【原型：ark_Texas】' },
      ],
    },
  };
  assert.equal(resolveCharacterDna('闪电', { save: saveWithGfl }).dna, "1girl, ots-14 (girls' frontline)");
  assert.equal(resolveCharacterDna('德克萨斯', { save: saveWithGfl }).dna, '1girl, texas (arknights)');

  const saveWithWsg = {
    tables: {
      characters: [
        { 姓名: '闪电', 性别: '女', 在场状态: '在场', 过往经历: '0867-01-03 于瓜州，指名抽卡。【原型：wsg_Blyskawica】' },
      ],
    },
  };
  assert.equal(resolveCharacterDna('闪电', { save: saveWithWsg }).dna, '1girl, blyskawica (warship girls r)');
  assert.equal(resolvePoolCharacter('闪电', { poolHint: 'gfl' }).id, 'tactics_OTs14');

  // 正文提炼时，招募的带括号干员（如 德克萨斯（干员））在正文简称「德克萨斯」也能正确命中并输出方舟 Tag
  const extracted = extractMentionedCharacters('夜色下德克萨斯与闪电并肩走入行营。', { save: saveWithGfl });
  assert.deepEqual(extracted.map((x) => x.naiTag).sort(), ["ots-14 (girls' frontline)", 'texas (arknights)']);
});

test('NAI 配置本地读写、换地址清空旧密钥与 V5 调度锁定', () => {
  const bag = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (bag.has(k) ? bag.get(k) : null),
    setItem: (k, v) => bag.set(k, String(v)),
    removeItem: (k) => bag.delete(k),
  };
  try {
    saveNaiConfig({
      endpoint: 'https://relay-a.example.com',
      apiKey: 'pst-keyA123456',
      model: 'nai-diffusion-5-full',
      noiseSchedule: 'exponential',
    });
    const c1 = readNaiConfig();
    assert.equal(c1.endpoint, 'https://relay-a.example.com/ai/generate-image');
    assert.equal(c1.apiKey, 'pst-keyA123456');
    assert.equal(c1.noiseSchedule, 'karras');

    saveNaiConfig({ endpoint: 'https://relay-b.example.com' });
    const c2 = readNaiConfig();
    assert.equal(c2.endpoint, 'https://relay-b.example.com/ai/generate-image');
    assert.equal(c2.apiKey, '');

    clearNaiConfig();
    assert.equal(readNaiConfig().endpoint, DEFAULT_NAI_ENDPOINT);
  } finally {
    globalThis.localStorage = prev;
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probeModelList, requestModel } from './browser-model-request.mjs';

const url = 'https://models.invalid/v1/models';
const list = { label: '拉取模型', key: 'test-only', timeoutMs: 15000, onRetry: assert.fail };

test('列表读取中断仅重试一次，GET 不附加 JSON 头，禁用凭据与自动跳转', async t => {
  let attempts = 0, retries = 0;
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    assert.equal(target, url);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.deepEqual(options.headers, { authorization: 'Bearer test-only' });
    if (++attempts === 1) return new Response(new ReadableStream({
      start(controller) { controller.error(new TypeError('connection closed')); },
    }));
    return Response.json({ data: ['fixture'] });
  });
  const result = await requestModel(url, { ...list, onRetry: () => retries++ });
  assert.deepEqual(result.data.data, ['fixture']);
  assert.equal(attempts, 2);
  assert.equal(retries, 1);
});

test('带鉴权拉取失败后只在主动诊断时发送无密钥请求，诊断可读取 401', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    calls.push(options);
    if (options.headers?.authorization) throw new TypeError('Failed to fetch');
    return new Response('', { status: 401 });
  });
  const error = await requestModel(url, { ...list, onRetry() {} }).catch(err => err);
  assert.equal(calls.length, 2);
  assert.equal(error.probeUrl, url);
  assert.doesNotMatch(error.message, /被浏览器拦截|test-only/);
  const result = await probeModelList(error.probeUrl, new AbortController().signal);
  assert.match(result, /HTTP 401.*OPTIONS.*Authorization/);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].credentials, 'omit');
  assert.equal(calls[2].headers, undefined);
});

test('无效密钥在发送前报错，HTTP 错误、地址跳转和非 JSON 响应均不重发', async t => {
  const responses = [
    new Response('test-only', { status: 403 }),
    new Response(null, { status: 302 }),
    new Response('<html>test-only</html>'),
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => responses.shift());
  await assert.rejects(requestModel(url, { ...list, key: '测试密钥' }), /API Key/);
  assert.equal(fetch.mock.callCount(), 0);
  for (const match of [/HTTP 403/, /跳转/, /JSON/]) {
    await assert.rejects(requestModel(url, list), err => {
      assert.match(err.message, match);
      assert.doesNotMatch(err.message, /test-only/);
      return true;
    });
  }
  assert.equal(fetch.mock.callCount(), 3);
});

test('连接测试和正文 POST 失败后不会重复提交', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['content-type'], 'application/json');
    throw new TypeError('unreachable');
  });
  await assert.rejects(requestModel(url, { ...list, body: '{}', label: '测试' }), /测试未能读取响应/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('取消与超时分开处理，超时覆盖读取响应体的时间', async t => {
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => new Response(new ReadableStream({
    start(controller) {
      signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
    },
  })));
  const cancel = new AbortController();
  const pending = requestModel(url, { ...list, cancel: cancel.signal });
  cancel.abort();
  await assert.rejects(pending, /已取消/);
  await assert.rejects(requestModel(url, { ...list, timeoutMs: 20 }), /超时/);
});

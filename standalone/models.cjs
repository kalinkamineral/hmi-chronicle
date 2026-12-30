'use strict';
const stages = ['lore', 'plan', 'write', 'extract', 'world', 'mail'];
function configuration(env) {
  const profiles = {};
  for (const name of ['default', ...stages]) {
    const prefix = name === 'default' ? 'HMI_' : 'HMI_' + name.toUpperCase() + '_';
    const endpoint = env[prefix + 'ENDPOINT'] || env.HMI_ENDPOINT;
    const model = env[prefix + 'MODEL'] || env.HMI_MODEL;
    // Never forward the default key to a different endpoint.
    const key = env[prefix + 'KEY'] ?? (endpoint === env.HMI_ENDPOINT ? env.HMI_KEY : undefined);
    if (endpoint && model) profiles[name] = { endpoint, model, key };
  }
  return profiles;
}
function upstream(message) {
  throw Object.assign(Error(message), { status: 502 });
}
function valid(choice) {
  if (!choice) upstream('模型接口没有返回候选正文');
  if (choice.finish_reason && choice.finish_reason !== 'stop')
    upstream('模型未正常结束，请检查生成长度或上游限制');
}
async function readStream(response, emit) {
  let body = '',
    pending = '';
  const decoder = new TextDecoder();
  for await (const part of response.body) {
    pending += decoder.decode(part, { stream: true });
    if (pending.length > 2_000_000) upstream('模型数据帧过大');
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') return body;
      const data = JSON.parse(payload);
      if (data.usage && data.choices?.length === 0) continue;
      const choice = data.choices?.[0];
      valid(choice);
      const chunk = choice.delta?.content;
      if (typeof chunk === 'string' && chunk) {
        body += chunk;
        if (body.length > 40000) upstream('生成超出 40000 字');
        emit(chunk);
      }
    }
  }
  if (pending.trim() === 'data: [DONE]') return body;
  upstream('模型连接中断，未收到完整结束标记，未写入草稿');
}
function provider(models, emit) {
  return async (stage, messages, cancel, sampling) => {
    const profile = models[stage] ?? models.default;
    if (!profile)
      throw Object.assign(Error(`尚未配置 ${stage} 模型，请设置 HMI_ENDPOINT 和 HMI_MODEL`), { status: 503 });
    const { endpoint, key, model } = profile;
    let url;
    try {
      url = new URL(endpoint);
    } catch {
      upstream('模型接口地址格式无效');
    }
    if (url.username || url.password) upstream('请使用单独的 KEY 配置鉴权');
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    )
      upstream('非本机模型须使用 HTTPS');
    const headers = { 'content-type': 'application/json' };
    if (key) headers.authorization = 'Bearer ' + key;
    const stream = !!emit && stage === 'write';
    const signal = AbortSignal.any([cancel, AbortSignal.timeout(180000)]);
    try {
      const res = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        headers,
        body: JSON.stringify({ ...sampling, model, messages, stream }),
        signal,
      });
      if (!res.ok) {
        await res.body?.cancel();
        upstream(`模型 ${stage} 请求失败：HTTP ${res.status}`);
      }
      if (stream && res.headers.get('content-type')?.includes('text/event-stream'))
        return await readStream(res, emit);
      const choice = (await res.json()).choices?.[0];
      valid(choice);
      const content = choice.message?.content;
      if (typeof content !== 'string' || !content.trim()) upstream('模型未返回有效文本');
      return content;
    } catch (error) {
      if (error.status) throw error;
      if (signal.aborted) upstream('请求已取消或超过 180 秒');
      upstream(`模型 ${stage} 通信失败：${error.name}，请核对完整接口地址和返回格式`);
    }
  };
}
module.exports = { configuration, provider, stages };

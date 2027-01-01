// 只在 fetch 和读取响应体时判断网络故障。界面与数据处理中的异常不属于跨域错误。
const httpHints = {
  401: '请检查 API Key，换过接口后需要重新填写。',
  403: '请检查接口权限或服务商的访问限制。',
  404: '请核对接口地址和版本路径。',
  429: '请检查服务商的频率限制和剩余额度。',
};
const direct = { redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer' };

// 仅在用户主动检查时，比较同一地址不带 Authorization 的响应。结果不用于填充模型列表。
export async function probeModelList(url, signal) {
  let res;
  try {
    res = await fetch(url, { ...direct, signal, cache: 'no-store' });
  } catch (err) {
    if (signal.aborted) return '检查已中止或超时。';
    if (err.name !== 'TypeError') throw err;
    return '不带密钥也读不到响应。请换网络重试，并核对域名、HTTPS 证书和跨域设置。';
  }
  if (res.type === 'opaqueredirect') return '不带密钥时接口发生跳转，请核对服务商的最终 API 地址。';
  await res.body?.cancel();
  return `不带密钥可读到 HTTP ${res.status}，带密钥时读不到响应。请检查服务端是否允许 OPTIONS 预检和 Authorization 请求头，以及错误响应是否也允许跨域。`;
}

export async function requestModel(url, { label, key, body, timeoutMs, cancel, onRetry, readStream }) {
  if (/[^\x20-\x7e]/.test(key)) throw Error('API Key 中有换行、不可见字符或非英文符号，请重新复制密钥。');
  const headers = {};
  if (key) headers.authorization = `Bearer ${key}`;
  const list = body === undefined;
  if (!list) headers['content-type'] = 'application/json';
  const controller = new AbortController();
  const abort = () => controller.abort();
  const checkCancelled = () => {
    if (cancel?.aborted) throw Error(`${label}已取消。`);
    if (controller.signal.aborted) throw Error(`${label}超时（${timeoutMs / 1000} 秒），请检查网络或稍后再试。`);
  };
  checkCancelled();
  cancel?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  const options = {
    method: list ? 'GET' : 'POST', headers, body,
    ...direct, signal: controller.signal,
  };
  try {
    for (let attempt = 0; ; attempt++) {
      let received = false;
      try {
        const res = await fetch(url, options);
        received = true;
        if (res.type === 'opaqueredirect' || [301, 302, 303, 307, 308].includes(res.status)) {
          throw Error(`${label}遇到地址跳转。请填写服务商最终的 API 地址，密钥不会转发到跳转目标。`);
        }
        if (!res.ok) {
          await res.body?.cancel();
          const hint = httpHints[res.status] || (res.status >= 500 ? '服务端异常，请稍后再试。' : '');
          throw Error(`${label}失败（HTTP ${res.status}）。${hint}`);
        }
        if (readStream && res.headers.get('content-type')?.includes('text/event-stream')) {
          return { text: await readStream(res) };
        }
        return { data: await res.json(), status: res.status };
      } catch (err) {
        checkCancelled();
        if (err.name === 'SyntaxError') throw Error(`${label}未收到有效的 JSON，请核对 API 地址是否指向了网页。`);
        if (err.name !== 'TypeError') throw err;
        if (globalThis.navigator?.onLine === false) throw Error(`${label}失败，设备当前离线，请联网后再试。`);
        // 仅重试幂等的列表查询。两次共用一个超时上限，生成和测通绝不自动重发。
        if (list && attempt === 0) {
          onRetry();
          await new Promise(resolve => setTimeout(resolve, 600));
          checkCancelled();
          continue;
        }
        if (received) throw Error(`${label}已连接，但读取响应时中断。请检查网络或稍后重试。`);
        const hint = list ? '可手填模型名再点「测试连接」。' : '';
        const error = Error(`${label}未能读取响应。请检查网络、HTTPS 证书及服务商的跨域设置（CORS）。${hint}`);
        if (list && key && !new URL(url).search) error.probeUrl = url;
        throw error;
      }
    }
  } finally {
    clearTimeout(timer);
    cancel?.removeEventListener('abort', abort);
  }
}

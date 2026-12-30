import { applyDisplayRules } from './display-rules.mjs?v=f9ec0a55';
// 外部正则在独立线程内执行，超时由宿主终止，不能阻塞长卷。
self.onmessage = ({ data }) => {
  try { self.postMessage({text:applyDisplayRules(data)}); }
  catch (error) { self.postMessage({error:error.message}); }
};

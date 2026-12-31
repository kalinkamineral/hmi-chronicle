import { applyDisplayRules } from './display-rules.mjs?v=7fb4d5fa';
// 外部正则在独立线程内执行，超时由宿主终止，不能阻塞长卷。
self.onmessage = ({ data }) => {
  try { self.postMessage({text:applyDisplayRules(data)}); }
  catch (error) { self.postMessage({error:error.message}); }
};

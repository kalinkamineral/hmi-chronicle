import { applyDisplayRules } from './display-rules.mjs?v=bf7a177f';
// 外部正则在独立线程内执行，超时由宿主终止，不能阻塞长卷。
self.onmessage = ({ data }) => {
  const panels = new Map();
  try { self.postMessage({text:applyDisplayRules(data, panels), panels}); }
  catch (error) { self.postMessage({error:error.message}); }
};

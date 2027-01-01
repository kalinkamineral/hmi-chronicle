import { displayRules } from './display-rules.mjs?v=cc48c517';
import { displayMessage } from './message-display.mjs?v=cc48c517';
import { waveKind } from './wave-panels.mjs?v=cc48c517';
import { escapeHtml as esc } from './format.mjs?v=cc48c517';

const sample = `<style>
.dispatch{padding:16px;border:1px solid #b68b49;border-radius:6px;color:#f7ecd5;background:linear-gradient(125deg,#203546,#132433)}
.dispatch small{letter-spacing:.18em;color:#e3ba73}.dispatch h3{margin:4px 0 10px;border-bottom:1px solid #997547;padding-bottom:8px}.dispatch summary{margin-top:10px;color:#f0c888}
</style>
<section class="dispatch"><small>港区来信 · {{location}}</small>
<h3>致 {{user}}</h3>黄昏前，商队已抵瓜州。<details><summary>展开随信清单</summary>绢两匹，茶一篓。</details></section>`;

const waveSample = `<wave_plan>**场景**　暮色中的瓜州驿站。</wave_plan>
<content>
<wave_weather>当前天气：晴，微风
明天天气：多云
后天天气：小雨
大后天天气：晴</wave_weather>
马蹄声停在门外，驿卒递来一封沾着沙尘的信。
<wave_mind>**驿卒**
还好赶在落锁前到了。</wave_mind>
<wave_original>Eine Nachricht aus dem Westen.</wave_original>
<wave_translation>西边来的消息。</wave_translation>
</content>
<wave_options>1. **拆信**：在灯下展开来信。
2. **问路**：询问驿卒沿途的路况。</wave_options>
<wave_summary>黄昏｜瓜州｜驿卒送来了西边的信。</wave_summary>
<wave_parallel>**城门外**
商队正在收拢驮马。</wave_parallel>`;

export function displaySettings(el,{preset,lib,save,open,context}) {
  const target=preset||lib;
  const rules=target.displayRules || [];
  el.innerHTML=`<details class="display-settings" ${open?'open':''}><summary>对话美化 · ${lib.displayOff?'已关闭':`${rules.filter(r=>!r.disabled).length} 条显示正则`}</summary>
    <div class="prompt-item"><label><input data-enabled type="checkbox" ${lib.displayOff?'':'checked'}>启用正文渲染</label><button class="action-pill-btn" data-rules>仅导入美化</button><input type="file" accept=".json,application/json" data-rule-file hidden></div>
    <p>仅导入美化会替换${preset?'当前预设':'内置正文'}的 AI 输出显示正则，保留提示词和存档。支持酒馆预设或独立正则 JSON。</p>
    <div data-wave-info></div>
    <div data-rule-list></div>
    <div class="preset-links"><button class="action-pill-btn" data-example>填入示例</button><button class="action-pill-btn is-active" data-preview>预览美化</button></div>
    <textarea class="field-input" data-sample aria-label="试渲染正文" placeholder="粘贴模型正文、HTML 或带标签的文本"></textarea>
    <div class="prose-body" data-output></div>
    <small>酒馆助手兼容 · 只读当前消息、楼层编号、角色与地点。支持 HTML / CSS 和折叠卡片，正文内的脚本不会执行。独立脚本请在「正文助手」中启用。</small>
  </details>`;
  const $=s=>el.querySelector(s);
  let stop;
  function preview() {
    stop?.();
    const body=$('[data-sample]').value, output=$('[data-output]');
    output.replaceChildren();
    if (!body.trim()) {output.textContent='请填入示例或粘贴正文。';return;}
    if(lib.displayOff) {output.textContent=body;return;}
    stop=displayMessage(output,{body,id:0,last:0,...context,contentOnly:preset?.contentOnly,rules:target.displayRules||[]},true);
  }
  function renderRules() {
    const rows=target.displayRules || [];
    const wave=rows.some(r=>waveKind(r.replaceString));
    $('[data-wave-info]').textContent=wave?'已识别浪潮卡片，无需启用附带脚本。显示规则只美化已有标签。要生成行动选项、天气或记事，请在下方预设分组中勾选对应条目。':'';
    $('[data-example]').textContent=wave?'试读浪潮示例':'填入示例';
    $('summary').textContent='对话美化 · '+(lib.displayOff?'已关闭':`${rows.filter(r=>!r.disabled).length} 条显示正则`);
    $('[data-rule-list]').innerHTML=rows.map((r,i)=>`<label class="prompt-item"><span><input type="checkbox" data-rule="${i}" ${r.disabled?'':'checked'}>${esc(r.scriptName)}</span></label>`).join('') ||
      (preset && !preset.displayRules?'旧预设未保存显示规则。请用「仅导入美化」重新选择原文件。':'暂无显示正则，仍可渲染正文中的 HTML。');
  }
  function changed(msg) {
    if(!save(msg,true))return;
    renderRules();
    if($('[data-sample]').value)preview();
  }
  $('[data-enabled]').onchange=e=>{lib.displayOff=!e.target.checked;changed('正文显示方式已更新');};
  $('[data-rule-list]').onchange=e=>{target.displayRules[e.target.dataset.rule].disabled=!e.target.checked;changed('显示规则已更新');};
  $('[data-rules]').onclick=()=>$('[data-rule-file]').click();
  $('[data-rule-file]').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try {
      if(file.size>8*1024*1024)throw Error('文件超过 8 MiB');
      const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      const incoming=displayRules(data);
      if(!incoming.length)throw Error('文件中没有适用于 AI 输出的显示正则');
      if(target.displayRules?.length && !confirm('替换当前的显示正则？提示词与分组开关保持不变。'))return;
      target.displayRules=incoming;
      changed(`已读取 ${incoming.length} 条显示规则，提示词未改动`);
    } catch(error) {el.closest('.prompt-panel').querySelector('.prompt-status').textContent=`导入美化失败：${error.message}`;}
    finally{e.target.value='';}
  };
  $('[data-example]').onclick=()=>{
    $('[data-sample]').value=target.displayRules?.some(r=>waveKind(r.replaceString))?waveSample:sample;
    preview();
  };
  $('[data-preview]').onclick=preview;
  renderRules();
}

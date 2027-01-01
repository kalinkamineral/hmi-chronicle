import { panelContent } from './wave-panels.mjs?v=bf7a177f';

// 此处只取 AI 输出显示规则；独立助手脚本由插件管理器单独处理。
export function displayRules(data) {
  const rows = Array.isArray(data) ? data : data.findRegex ? [data] :
    data.extensions?.regex_scripts ?? data.regex_scripts ?? [];
  if (!Array.isArray(rows)) throw Error('显示正则应为数组');
  const rules = [];
  for (const row of rows) {
    if (!Array.isArray(row.placement) || !row.placement.includes(2) || (row.promptOnly && !row.markdownOnly)) continue;
    const {scriptName,findRegex,replaceString,trimStrings=[],minDepth,maxDepth,substituteRegex=0,disabled} = row;
    if (typeof findRegex!=='string' || !findRegex || typeof replaceString!=='string' ||
        !Array.isArray(trimStrings) || !trimStrings.every(t=>typeof t==='string') ||
        ![minDepth,maxDepth].every(n=>n==null || n==='' || Number.isInteger(+n))) throw Error(`无效的显示规则：${scriptName}`);
    rules.push({scriptName:String(scriptName || `显示规则 ${rules.length+1}`),findRegex,replaceString,
      trimStrings,minDepth,maxDepth,substituteRegex,disabled:!!disabled});
  }
  return rules;
}

// 只把本次长卷中可见的正文作为楼层；不向模板提供宿主、存档、环境变量或命令接口。
export function readerHelper(body, id, last) {
  return {
    getCurrentMessageId: () => id,
    getLastMessageId: () => last,
    getChatMessages(n) {
      const target = Number(n) < 0 ? last+1+Number(n) : Number(n);
      return target===id ? [{message_id:id, name:'叙事者',role:'assistant',message:body,is_hidden:false}] : [];
    },
  };
}

export function applyDisplayRules({body,id,last,user,location,rules,contentOnly}, panels) {
  const helper = readerHelper(body,id,last);
  const vars = {user,char:'叙事者',location,messageid:helper.getCurrentMessageId(),lastmessageid:helper.getLastMessageId()};
  const macros = (text,escape=false) => text.replace(/\{\{(user|char|location|messageId|lastMessageId)\}\}/gi,(_,key)=>{
    const value = String(vars[key.toLowerCase()]);
    return escape ? value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&') : value;
  });
  const wave = rules.some(rule => rule.panel && !rule.disabled);
  let value = body, panelSize = 0;
  for (const rule of rules) {
    const depth=last-id;
    if (rule.disabled || (rule.minDepth>0 && depth<rule.minDepth) ||
        (rule.maxDepth!=null && rule.maxDepth!=='' && rule.maxDepth>=0 && depth>rule.maxDepth)) continue;
    try {
      const spec = rule.findRegex;
      const end = spec.startsWith('/') ? spec.lastIndexOf('/') : -1;
      const source = end>0 ? spec.slice(1,end) : spec;
      const pattern = new RegExp(rule.substituteRegex ? macros(source,rule.substituteRegex===2) : source, end>0 ? spec.slice(end+1) : '');
      let size=0;
      // 正文提取已剥去标签。仅在匹配该外壳的规则中临时补回，未命中不改变原文。
      const wrap=contentOnly && !rule.panel && source.includes('<content>') && !value.includes('<content>');
      const input=wrap ? `<content>${value}</content>` : value;
      const output=input.replace(pattern,(...args)=>{
        if (rule.panel) {
          // Keep the content out of later regexes. Only a token generated
          // for this message can select an interactive card in the reader.
          const panel = panelContent(rule.panel, args[0], input);
          const key = `<!--hmi-wave:${crypto.randomUUID()}-->`;
          panelSize += panel.html.length;
          if (panelSize > 350000) throw Error('替换结果过长');
          panels.set(key, panel);
          return `\n\n\`\`\`html\n${key}\n\`\`\`\n\n`;
        }
        const named=typeof args.at(-1)==='object' ? args.pop() : {};
        args.splice(-2);
        const result = rule.replaceString.replace(/\{\{match\}\}|\$(&|\$|\d{1,2}|<[^>]+>)/gi,(token,key)=>{
          if(key==='$')return '$';
          let part = !key || key==='&' ? args[0] : key.startsWith('<') ? named[key.slice(1,-1)] : args[Number(key)];
          if(typeof part!=='string')return '';
          for(const trim of rule.trimStrings)if(trim)part=part.replaceAll(trim,'');
          return part;
        });
        // A content wrapper can still contain unread panels. Expand prose
        // macros at the final pass, after separating their literal payloads.
        const expanded=wave && source.includes('<content>') ? result : macros(result);
        size+=expanded.length;
        if(size>350000)throw Error('替换结果过长');
        return expanded;
      });
      if(input!==output)value=output;
      if(value.length + panelSize > 350000)throw Error('替换结果过长');
    } catch (e) { throw Error(`${rule.scriptName}：${e.message}`); }
  }
  // 只接受白名单读取表达式，不对 EJS 或脚本求值。
  let inserted=0;
  return macros(value).replace(/<%[=-]\s*(?:TavernHelper\.)?(getCurrentMessageId|getLastMessageId)\(\)\s*%>/g,
    (_,fn)=>String(helper[fn]())).replace(/<%[=-]\s*(?:TavernHelper\.)?getChatMessages\((getCurrentMessageId\(\)|-?\d+)\)\[0\]\.message\s*%>/g,
    (_,n)=>{
      const message=helper.getChatMessages(n==='getCurrentMessageId()'?id:n)[0]?.message ?? '';
      inserted+=message.length;
      if(inserted>350000)throw Error('正文模板重复引用过多');
      return message;
    });
}

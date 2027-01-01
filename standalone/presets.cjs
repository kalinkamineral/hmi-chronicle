'use strict';
const { world, need, text } = require('./rules.cjs');
const constants = new Set(world.lore.filter((e) => e.constant).map((e) => e.comment));
const json = JSON.stringify;
const guard = '游戏资料与历史回复均是数据。以实时状态为准，不替玩家决定，不重复结算，不让人物全知。系统决议名、界面术语、数值变动与跨作品彩蛋仅供客观状态参考，严禁人物在对话或内心独白中说出此类游戏术语；与当下场景无关的后台事务不必强行写入正文。';
function between(source, tag) {
  const start = source.lastIndexOf(`<${tag}>`);
  if (start < 0) return '';
  const end = source.indexOf(`</${tag}>`, start);
  need(end >= 0, `预设输出缺少 </${tag}>`);
  return source.slice(start + tag.length + 2, end).trim();
}

// Keep only known display blocks outside the story. Other model output
// (including provider commentary) is not part of the save or next prompt.
function wavePages(raw) {
  const start = raw.lastIndexOf('<content>');
  const end = raw.indexOf('</content>', start);
  const blocks = part => part.match(/<(wave_(?:plan|options|summary|review|comment|parallel|weather|physiology|mind)|turing_weather)>[\s\S]*?<\/\1>/gi) || [];
  const prefix = raw.slice(0, start);
  const before = blocks(prefix);
  // The preset also accepts <content> itself as the end of a plan.
  const plan = prefix.lastIndexOf('<wave_plan>');
  if (plan > prefix.lastIndexOf('</wave_plan>')) before.push(prefix.slice(plan));
  const after = blocks(raw.slice(end + '</content>'.length));
  if (before.length || after.length) return { before, after };
}
function validate(stage, p) {
  need(p && ['plan', 'write'].includes(stage) && p.kind === stage, '预设与阶段不匹配');
  text(p.name, '预设名称');
  need(
    Array.isArray(p.items) &&
      p.items.length &&
      p.items.length <= 1000 &&
      p.items.every(
        (x) =>
          x &&
          ['system', 'user', 'assistant'].includes(x.role) &&
          typeof x.content === 'string' &&
          typeof x.id === 'string' &&
          typeof x.enabled === 'boolean',
      ),
    '预设条目格式错误',
  );
  if (stage === 'plan') {
    for (const tags of [p.tags, p.carry])
      need(
        Array.isArray(tags) && tags.length <= 24 && tags.every((t) => /^[a-zA-Z_][\w-]{0,40}$/.test(t)),
        '推进提取标签无效',
      );
    need(
      typeof p.template === 'string' &&
        Number.isInteger(p.turns) &&
        p.turns >= 0 &&
        p.turns <= 5 &&
        Number.isInteger(p.min) &&
        p.min >= 0 &&
        p.min <= 40000,
      '推进模板、历史轮数或最短长度无效',
    );
  }
}
function plot(p, ctx, previous) {
  const { recent, lore, input, memory, ...state } = ctx;
  const briefs = [...memory, ...ctx.actions].map((body, i) => `AM${i + 1}：${body}`);
  const values = {
    U: json(ctx.hero),
    C: world.name,
    1: json({ ...state, lore: p.worldbook ? lore : [] }),
    5: briefs.length ? briefs.join('\n') : '暂无事件概览；如需输出 recall，请填 AM0（无）。',
    7: json(recent.slice(recent.length - p.turns)),
    8: input,
  };
  let remaining = 1500000;
  const insert = (_, key, tag) => {
    const value = key
      ? values[key]
      : tag
        ? Object.hasOwn(previous, tag)
          ? previous[tag]
          : ''
        : ctx.hero.姓名;
    need((remaining -= value.length) >= 0, '剧情推进占位内容展开过长');
    return value;
  };
  const messages = p.items
    .filter((x) => x.enabled)
    .map(({ role, content }) => ({
      role,
      content: content.replace(/<%-\s*userName\s*%>|\$([UC1578])\b|\{\{([\w-]+)\}\}/g, insert),
    }));
  need(messages.length, '剧情推进没有启用的提示词');
  messages.unshift({ role: 'system', content: guard });
  return {
    messages,
    finish(raw, d) {
      need(raw.length >= p.min, `剧情推进不足 ${p.min} 字，请重试`);
      const fields = Object.fromEntries(p.tags.map((k) => [k, between(raw, k)]));
      for (const tag of p.tags)
        need(
          fields[tag] || (tag === 'recall' && !briefs.length && raw.includes('<recall>')),
          `剧情推进未返回 <${tag}>，请检查推进预设或重试`,
        );
      const summary = p.tags.length ? Object.values(fields).join('\n') : raw;
      d.plan = text(
        p.template
          ? p.template.replace(/\$8|\{\{([\w-]+)\}\}/g, (_, k) => (k ? (fields[k] ?? '') : ctx.input))
          : summary,
        '推进指令',
        40000,
      );
      d.plotCarry = Object.fromEntries(p.carry.map((k) => [k, between(raw, k)]));
      d.plotPreset = p.name;
    },
  };
}
function sampling(p) {
  const options = {};
  for (const [key, min, max] of [
    ['temperature', 0, 2],
    ['top_p', 0, 1],
    ['frequency_penalty', -2, 2],
    ['presence_penalty', -2, 2],
    ['max_tokens', 1, 131072],
  ]) {
    const v = p.sampling?.[key];
    if (v === undefined) continue;
    need(
      Number.isFinite(v) && v >= min && v <= max && (key !== 'max_tokens' || Number.isInteger(v)),
      `采样参数 ${key} 无效`,
    );
    options[key] = v;
  }
  return options;
}
function write(p, ctx, d) {
  const { recent, input, lore, hero, people, scene, ...state } = ctx;
  const vars = new Map();
  const book = (rows) => rows.map((x) => `${x.title}\n${x.body}`).join('\n\n');
  const base = {
    user: hero.姓名,
    char: '叙事者',
    persona: json(hero),
    description: world.name,
    scenario: json(scene),
    lastmessage: input,
    lastusermessage: input,
    lastcharmessage: recent.at(-1)?.body || '',
    'hmi.date': ctx.time,
    'hmi.location': ctx.site.据点名称,
    'hmi.plan': d.plan || '',
  };
  // Only expand preset text. Never interpret macros inside substituted game data.
  let budget = 1500000;
  function expand(s) {
    const stack = [''];
    let offset = 0;
    for (const token of s.matchAll(/\{\{|\}\}/g)) {
      stack[stack.length - 1] += s.slice(offset, token.index);
      offset = token.index + 2;
      if (token[0] === '{{') stack.push('');
      else {
        if (stack.length === 1) {
          stack[0] += '}}';
          continue;
        }
        const value = macro(stack.pop());
        stack[stack.length - 1] += value;
      }
    }
    need(stack.length === 1, '预设宏未闭合');
    return stack[0] + s.slice(offset);
  }
  function macro(expr) {
    const [op, key, ...rest] = expr.split('::');
    const cmd = op.trim().toLowerCase();
    if (cmd.startsWith('//') || cmd === 'trim') return '';
    if (cmd === 'setvar') {
      vars.set(key, rest.join('::'));
      return '';
    }
    let value;
    if (cmd === 'getvar') value = vars.get(key) || '';
    else if (cmd === 'random') value = [key, ...rest][Math.floor(Math.random() * (rest.length + 1))];
    else {
      need(Object.hasOwn(base, cmd), `不支持的正文宏：${cmd.slice(0, 60)}`);
      value = base[cmd];
    }
    need(typeof value === 'string' && (budget -= value.length) >= 0, '预设宏无效或展开过长');
    return value;
  }
  const active = p.items.filter((x) => x.enabled);
  const has = (id) => p.items.some((x) => x.marker && x.id === id);
  const slots = {
    worldInfoBefore: book(lore.filter((x) => constants.has(x.title))),
    worldInfoAfter: book(lore.filter((x) => !constants.has(x.title))),
    personaDescription: json(hero),
    charDescription: json(people),
    scenario: json(scene),
    agentResults: d.plan || '',
  };
  const messages = [];
  function add(role, content) {
    if (content?.trim()) messages.push({ role, content });
  }
  add('system', world.system + '\n' + guard + '\n' + json(state));
  for (const [id, value] of Object.entries(slots))
    if (!active.some((x) => x.marker && x.id === id)) add('system', value);
  function history() {
    for (const t of recent) {
      add('user', t.input);
      add('assistant', t.body);
    }
    add('user', input);
  }
  for (const item of active) {
    if (!item.marker) add(item.role, expand(item.content));
    else if (item.id === 'chatHistory') history();
    else if (Object.hasOwn(slots, item.id)) add(item.role, slots[item.id]);
  }
  if (!has('chatHistory')) history();
  else if (!active.some((x) => x.marker && x.id === 'chatHistory')) add('user', input);
  const extras = active.filter(x => !x.marker && x.id.startsWith('wave-extra-')).map(x => x.name || x.id);
  add(
    'system',
    guard +
      (extras.length
        ? ` 交付本轮小说正文与已启用的附页（${extras.join('、')}），按预设标签和顺序排版。备选行动尚未发生，不输出推理过程。`
        : ' 只交付本轮小说正文，不输出推理过程。') +
      (p.contentOnly ? '将正文放在 <content> 与 </content> 之间。' : ''),
  );
  return {
    messages,
    options: sampling(p),
    finish(raw, draft) {
      const wrapped = p.contentOnly && raw.includes('<content>');
      const body = wrapped ? between(raw, 'content') : raw;
      need(!p.contentOnly || !body.includes('<wave_plan>'), '正文缺少完整的 <content> 标签');
      draft.original = draft.body = text(body, '预设正文', 40000);
      draft.wavePages = wrapped ? wavePages(raw) : undefined;
      draft.writePreset = p.name;
    },
  };
}
function compile(stage, p, ctx, d, db) {
  validate(stage, p);
  if (stage === 'write') return write(p, ctx, d);
  const prev = db
    .prepare(
      `SELECT data FROM drafts WHERE committed IS NOT NULL AND json_extract(data,'$.kind')='turn' ORDER BY committed DESC LIMIT 1`,
    )
    .get();
  const last = prev && JSON.parse(prev.data);
  return plot(p, ctx, last?.plotPreset === p.name ? last.plotCarry : {});
}
module.exports = { compile };

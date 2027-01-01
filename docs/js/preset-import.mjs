import { displayRules } from './display-rules.mjs?v=2febc390';
import { readPlugins } from './plugin-runtime.mjs?v=2febc390';
// Importing is inert; scripts must be explicitly enabled in the local reader.
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
function row(x, id, enabled = true) {
  const role = x.role?.toLowerCase() || 'system';
  check(
    typeof id === 'string' &&
      ['system', 'assistant', 'user'].includes(role) &&
      typeof (x.content ?? '') === 'string',
    '无效的预设条目或消息身份',
  );
  return { id, role, enabled, marker: !!x.marker, name: String(x.name || id), content: x.content ?? '' };
}
function groupsFrom(data) {
  const scripts = data.extensions?.tavern_helper?.scripts;
  if (!Array.isArray(scripts)) return {};
  for (const s of scripts) {
    const line = typeof s.content === 'string' && s.content.match(/^\s*const CONFIG = (\{[^\r\n]*\});\s*$/m);
    if (!line || !line[1].includes('"wave-')) continue;
    const c = JSON.parse(line[1]);
    const read = (groups) =>
      groups.map((g) => {
        check(
          typeof g.name === 'string' && Array.isArray(g.ids) && g.ids.every((i) => typeof i === 'string'),
          '控制台分组无效',
        );
        return { name: g.name, ids: g.ids };
      });
    return { groups: read(c.groups), exclusive: read(c.exclusive), descriptions: c.descriptions };
  }
  return {};
}
const tags = (s) =>
  (s || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
export function parsePresets(data, fileName) {
  return (Array.isArray(data) ? data : [data]).map((d) => {
    const name = String(d.name || fileName).trim();
    check(name && name.length <= 160, '预设名称无效');
    if (d.plotTasks || d.promptGroup) {
      const tasks = d.plotTasks?.filter((t) => t.enabled !== false) ?? [d];
      check(tasks.length === 1, '当前仅支持一个启用的推进任务');
      const t = tasks[0];
      check(t.promptGroup?.length, '缺少推进消息组');
      return {
        kind: 'plan',
        name,
        task: t.name,
        items: t.promptGroup.map((p, i) => row(p, `消息 ${i + 1}`, p.enabled !== false)),
        tags: tags(t.extractTags ?? d.extractTags),
        carry: tags(t.extractInjectTags ?? d.extractInjectTags),
        template: t.finalDirectiveTemplate || d.finalSystemDirective || '',
        worldbook: d.worldbookEnabled !== false,
        min: t.minLength ?? d.minLength ?? 0,
        turns: Math.min(d.contextTurnCount ?? 5, 5),
      };
    }
    check(
      Array.isArray(d.prompts) && Array.isArray(d.prompt_order),
      '请选择 ST Chat Completion 或数据库剧情推进 JSON',
    );
    const order = (d.prompt_order.find((o) => o.character_id === 100001) || d.prompt_order.at(-1))?.order;
    check(order?.length, '找不到提示词排列顺序');
    const byId = new Map(d.prompts.map((p) => [p.identifier, p]));
    const items = order.map((o) => {
      const p = byId.get(o.identifier);
      check(p, `缺少条目 ${o.identifier}`);
      check(!p.injection_position && !p.injection_trigger?.length, `尚不支持深度或条件注入：${p.name}`);
      return row(p, o.identifier, o.enabled ?? p.enabled ?? true);
    });
    const extra = groupsFrom(d);
    const { temperature, top_p, frequency_penalty, presence_penalty } = d;
    return {
      kind: 'write',
      name,
      items,
      ...extra,
      displayRules: displayRules(d),
      plugins: readPlugins(d.extensions?.tavern_helper?.scripts ?? []),
      contentOnly: !!extra.groups,
      sampling: { temperature, top_p, frequency_penalty, presence_penalty },
      suggestedMax: d.openai_max_tokens,
    };
  });
}

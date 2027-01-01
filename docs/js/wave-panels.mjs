import { escapeHtml as escape } from './format.mjs?v=bf7a177f';

// These templates read their payload from the current message, not from $1.
// Keep the original skin on the page. Only a reference to each matched
// panel goes through subsequent regexes, never its CSS, images or scripts.
export function waveKind(template) {
  return /<meta\s+name=["']wave-panel["']\s+content=["'](plan|options|summary|weather|phys|review|comment|parallel)["']/i
    .exec(template)?.[1].toLowerCase();
}

export function prepareRules(rules) {
  return rules.map((rule, index) => {
    const kind = waveKind(rule.replaceString);
    return kind ? { ...rule, replaceString: '', panel: { kind, index } } : rule;
  });
}

// An extracted story stays readable when switching presets or turning off
// individual panels. The original, unfiltered pages remain in the save.
export function waveBody(body, pages, rules) {
  if (!pages) return body;
  const enabled = new Set(rules.map(r => waveKind(r.replaceString)).filter(Boolean));
  if (!enabled.size) return body;
  if (enabled.has('phys')) enabled.add('physiology');
  if (rules.some(r => r.findRegex.includes('<wave_mind>'))) enabled.add('mind');
  const visible = part => part.filter(block => {
    const tag = /^<(?:wave|turing)_(\w+)>/i.exec(block);
    return tag && enabled.has(tag[1].toLowerCase());
  }).join('\n');
  const before = visible(pages.before), after = visible(pages.after);
  if (!before && !after) return body;
  const story = rules.some(r => r.findRegex.includes('<content>')) ? `<content>${body}</content>` : body;
  return [before, story, after].filter(Boolean).join('\n');
}

function inline(text) {
  return escape(text).replace(/`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g,
    (_, code, bold, italic) => code ? `<code>${code}</code>` : bold ? `<strong>${bold}</strong>` : `<em>${italic}</em>`);
}

function paragraphs(text) {
  return text.split(/\r?\n/).filter(line => line.trim()).map(line => {
    const heading = /^(#{1,4})\s+(.+)/.exec(line);
    const tag = heading ? `h${heading[1].length + 1}` : 'p';
    return `<${tag}>${inline(heading ? heading[2] : line)}</${tag}>`;
  }).join('');
}

function choices(text) {
  const rows = [];
  for (const line of text.replace(/([^\d\r\n])(?=\d+[.、)）]\s*\*\*[^*\n]+\*\*\s*[:：])/g, '$1\n').split(/\r?\n/)) {
    const m = /^\s*(\d+)(?:\s*[.、)）:：]\s*|\s+(?=\*\*[^*\n]+\*\*\s*[:：])|\s*$)(.*)/.exec(line);
    if (m) {
      if (+m[1] !== rows.length + 1) return paragraphs(text);
      rows.push(m[2]);
    } else if (rows.length) rows[rows.length-1] += '\n' + line;
    else return paragraphs(text);
  }
  const items = [];
  for (const row of rows) {
    const label = /^(?:\*\*([^*\n]+)\*\*\s*(?:[:：]|[—-]{1,2})|([^:：\n]{1,40})\s*[:：])\s*([\s\S]*)$/.exec(row.trim());
    const action = (label ? label[3] : row).trim();
    if (!action) return paragraphs(text);
    const n = items.length + 1;
    const disabled = /^(?:本场景)?不适用[。.!！]?$/.test(action) ? ' disabled' : '';
    items.push(`<li><button type="button" data-wave-choice="${n-1}"${disabled}><span data-wave-choice-number>${n}</span>` +
      `<span><span data-wave-choice-category>${label ? escape(label[1] || label[2]) : `行动 ${n}`}</span>` +
      `<span data-wave-action>${inline(action)}</span></span></button></li>`);
  }
  return `<ol data-wave-choices>${items.join('')}</ol>`;
}

function weather(text) {
  return text.split(/\r?\n/).map(line => {
    const day = /^\s*(当前|明天|后天|大后天)天气[：:]\s*(.+)/.exec(line);
    if (!day) return `<p>${escape(line)}</p>`;
    const icon = /雷/.test(day[2]) ? '⚡' : /雪/.test(day[2]) ? '❄' : /雨/.test(day[2]) ? '☂'
      : /阴|云|雾|沙尘/.test(day[2]) ? '☁' : /晴/.test(day[2]) ? '☀' : '';
    return `<div class="day">${icon}<div class="label">${day[1]}</div><b>${escape(day[2])}</b></div>`;
  }).join('');
}

function records(text) {
  return text.split(/\r?\n/).filter(line => line.trim()).map(line => {
    const cols = line.split('｜').map(col => escape(col.trim()));
    if (cols.length !== 7) return `<p>${escape(line)}</p>`;
    const [name, mode, anchor, cycle, duration, stage, progress] = cols;
    const steps = mode === '周期估算' ? ['经期','卵泡期','预计排卵期','黄体期'] :
      mode === '孕期' || mode === '产后' ? ['孕早期','孕中期','孕晚期','37周起','产后'] : [];
    const rail = steps.map(label => {
      const current = stage === label || (label === '经期' && stage.startsWith(label)) ||
        (label === '37周起' && /足月|过期妊娠/.test(stage));
      return `<li${current ? ' class="current" aria-current="step"' : ''}><span style="position:relative;background:var(--paper);width:1.6em">${current ? '●' : '○'}</span>${label}</li>`;
    }).join('');
    const dates = [['日序',anchor],['周期',cycle],['经期',duration]].filter(([,v]) => v && v !== '—');
    return `<section class="person"><div class="personhead"><strong>${name}</strong><span class="mode">${mode}</span></div>` +
      `<p class="fact"><b>${stage}</b> ${progress === '—' ? '' : progress}</p>` +
      (rail ? `<ol class="rail">${rail}</ol>` : '') +
      `<small class="muted">${dates.map(pair => pair.join(' ')).join(' · ')}</small></section>`;
  }).join('');
}

function storyLength(source) {
  const story = /<content>([\s\S]*?)<\/content>/i.exec(source)?.[1];
  if (!story) return 0;
  const prose = story.replace(/<(wave_(?!original)\w+|turing_weather|UpdateVariable)>[\s\S]*?<\/\1>/gi, '')
    .replace(/^>\s*\*\*🕰[^\n]*|<!--[\s\S]*?-->|<[^>\n]+>/gmu, '');
  return prose.match(/\p{Script=Han}|[\p{Script=Latin}\p{N}]+|[^\p{P}\p{S}\s]/gu)?.length || 0;
}

export function panelContent({ kind, index }, match, source) {
  const tag = kind === 'phys' ? 'wave_physiology' : kind === 'weather' ? '(?:wave|turing)_weather' : `wave_${kind}`;
  const block = new RegExp(`<${tag}>([\\s\\S]*?)(</${tag}>|$)`, 'i').exec(match);
  if (!block) throw Error(`没有找到对应的 ${kind} 标签`);
  const text = block[1].trim();
  const html = !text ? '<p>这一项没有文字。</p>' : kind === 'options' ? choices(text) :
    kind === 'weather' ? weather(text) : kind === 'phys' ? records(text) : paragraphs(text);
  const words = kind === 'plan' ? storyLength(source) : 0;
  return { kind, index, html, words, done: !!block[2] || (kind === 'plan' && /<content>/i.test(source)) };
}

// Restore the imported panel only inside the same sanitized, opaque card as
// ordinary HTML. Never evaluate its JS or put model text in the host DOM.
export function dressPanel({ kind, index, html, done, words }, rules) {
  const template = rules[index].replaceString;
  const phase = done ? '规划完成' + (words ? ` · 正文约${words}字` : '') : '正在构思';
  const shell = template.trim().replace(/^```html\s*|```$/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/@import\s+url\([^)]*\);/gi, '')
    .replace(/<div data-wave-action-tools>[\s\S]*?<\/div>\s*<\/div>/i, '')
    .replace('<span class="symbol" aria-hidden="true"></span>', `<span class="symbol" aria-hidden="true">${kind === 'weather' ? '☀' : '◐'}</span>`)
    .replace('data-wave-state="$2$3"', `data-wave-state="${done ? '/' : ''}"`)
    .replace(/<span data-wave-phase>[^<]*<\/span>/i, `<span data-wave-phase data-wave-${done ? 'done' : 'busy'}>${phase}</span>`);
  const slot = /(<div (?:data-wave-copy|class="body (?:weather|people)")>)[^<]*<\/div>/i;
  return slot.test(shell) ? shell.replace(slot, (_, start) => `${start}${html}</div>`)
    : `<small>未找到「${escape(rules[index].scriptName)}」模板的内容区，以下为附页原文。</small>${html}`;
}

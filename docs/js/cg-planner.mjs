// 分镜提示词策划器：支持副模型行协议写词 + 无模型/失败时确定性提取与核心舰娘 DNA 注入
import { canonicalCharacterName, extractMentionedCharacters, resolveCharacterDna } from './cg-dna.mjs?v=bf7a177f';

const SCENE_CUES = [
  { re: /雪|飞雪|霜|寒风|冰/, tag: 'snowfall, winter atmosphere, cold misty air' },
  { re: /雨|细雨|暴雨|阴雨/, tag: 'rain, wet stone ground, overcast sky' },
  { re: /夜|深夜|亥时|子时|月色|星夜|烛火|灯火/, tag: 'night, warm lantern light, moonlit sky, dramatic chiaroscuro' },
  { re: /黄昏|暮色|夕阳|残阳|落日/, tag: 'sunset, golden hour, warm orange sky, long shadows' },
  { re: /黎明|拂晓|清晨|晨雾|卯时/, tag: 'dawn, morning mist, soft golden sunrise' },
  { re: /戈壁|大漠|风沙|黄沙|敦煌|瓜州|酒泉|玉门|阳关|河西/, tag: 'silk road frontier, ancient chinese fortress town, vast desert hills in distance' },
  { re: /城头|城垛|城楼|关隘|城墙/, tag: 'ancient stone city battlements, fluttering banners' },
  { re: /议事|堂内|官署|书案|公文|地图|海图|沙盘/, tag: 'traditional wooden command hall interior, map table, scrolls, warm candlelight' },
  { re: /军营|大帐|营帐|校场|铁骑|战阵|出征/, tag: 'medieval military encampment, war banners, armored cavalry silhouettes' },
  { re: /港|海|船|舰|码头|沧海|浪/, tag: 'historic harbor, sea breeze, ocean horizon, naval flags' },
  { re: /茶|酒|宴|乐|琵琶|庭院|花/, tag: 'courtyard pavilion, warm festive lanterns, refined traditional interior' },
  { re: /寺|窟|佛|壁画|僧/, tag: 'ancient buddhist grottoes, carved cliffs, incense smoke' },
];

const ACTION_CUES = [
  { re: /按刀|拔刀|剑|刀柄/, tag: 'hand resting on sword hilt, poised stance' },
  { re: /拉弓|持弓|箭/, tag: 'holding bow, focused gaze' },
  { re: /海图|地图|沙盘|伏案|批阅/, tag: 'leaning over map table, reading scrolls, thoughtful expression' },
  { re: /笑|轻笑|微笑|含笑/, tag: 'gentle confident smile' },
  { re: /皱眉|沉吟|凝重|严肃|冷笑/, tag: 'serious determined expression' },
  { re: /远眺|望向|眺望|凭栏/, tag: 'looking into the distance, wind blowing hair' },
];

export function deterministicPlanCg({ body = '', summary = '', location = '', date = '', save = null } = {}) {
  const text = [summary, body].filter(Boolean).join('\n');
  const mentioned = extractMentionedCharacters(text, { save, max: 3 });

  const sceneTags = ['historic medieval eurasia', 'detailed background', 'cinematic composition'];
  for (const cue of SCENE_CUES) {
    if (cue.re.test(text) || cue.re.test(location)) {
      sceneTags.push(cue.tag);
    }
  }
  if (sceneTags.length <= 3) {
    sceneTags.push('ancient chinese courtyard, atmospheric lighting, dramatic clouds');
  }

  const sharedAction = ACTION_CUES.filter((c) => c.re.test(text)).slice(0, 2).map((c) => c.tag).join(', ');
  const characters = mentioned.map((ch, idx) => ({
    name: ch.name,
    prompt: [ch.dna, idx === 0 && sharedAction ? sharedAction : 'expressive posture, looking ahead'].filter(Boolean).join(', '),
  }));

  const caption = summary
    ? String(summary).slice(0, 36)
    : `${location || '河西行营'}${mentioned.length ? ` · ${mentioned.map((c) => c.name).join('、')}` : ''}`;

  return {
    caption,
    scenePrompt: [...new Set(sceneTags)].join(', '),
    characters,
    usedLlm: false,
  };
}

export function parseLineProtocolStoryboard(rawText, { save = null, fallback } = {}) {
  const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let scenePrompt = '';
  let caption = '';
  const charMap = new Map();

  for (const line of lines) {
    const sceneM = line.match(/^(?:SCENE|场景)[:：]\s*(.+)$/i);
    if (sceneM && !scenePrompt) {
      scenePrompt = sceneM[1].trim();
      continue;
    }
    const capM = line.match(/^(?:CAPTION|画题|标题)[:：]\s*(.+)$/i);
    if (capM && !caption) {
      caption = capM[1].trim().slice(0, 48);
      continue;
    }
    const charM = line.match(/^(?:CHAR|人物)[:：]\s*([^|｜:：]+)[|｜:：]\s*(.+)$/i);
    if (charM) {
      const canon = canonicalCharacterName(charM[1].trim());
      const extra = charM[2].trim();
      if (canon && !charMap.has(canon)) {
        const dnaInfo = resolveCharacterDna(canon, { save });
        charMap.set(canon, {
          name: canon,
          prompt: [dnaInfo?.dna, extra].filter(Boolean).join(', '),
        });
      }
    }
  }

  if (!scenePrompt) return null;
  const characters = charMap.size
    ? [...charMap.values()].slice(0, 3)
    : (fallback?.characters || []);

  return {
    caption: caption || fallback?.caption || '编年画卷',
    scenePrompt,
    characters,
    usedLlm: true,
  };
}

async function pickPlannerModel(getModelsFn) {
  try {
    const resolveFn = getModelsFn || (await import('./api.mjs?v=bf7a177f')).resolveModelsForEngine;
    const models = resolveFn();
    return models?.plan || models?.extract || models?.default || null;
  } catch {
    return null;
  }
}

export async function planChapterCg({
  body = '',
  summary = '',
  location = '',
  date = '',
  save = null,
  useLlmPrompt = true,
  signal,
  getModels,
  requestModelImpl,
} = {}) {
  const fallback = deterministicPlanCg({ body, summary, location, date, save });
  if (!useLlmPrompt) return fallback;

  const profile = await pickPlannerModel(getModels);
  if (!profile?.endpoint || !profile?.model) return fallback;

  const candidateNames = fallback.characters.map((c) => c.name).join('、') || '无特定人物';
  const snippet = String(body || '').slice(0, 1400);
  const systemPrompt = [
    '你是 NovelAI V4/V5 插画分镜师。根据中文小说段落输出严格的行协议，不要输出多余说明或代码块：',
    'CAPTION: <15字以内的中文画题>',
    'SCENE: <纯英文 Danbooru 场景、光影、氛围与镜头标签，逗号分隔，不写角色外貌>',
    'CHAR: <角色规范中文名> | <纯英文姿势、表情、视线与动作标签，不重复头发瞳色服装>',
    '最多输出 3 行 CHAR；若无人物则省略 CHAR。',
  ].join('\n');
  const userPrompt = [
    `地点：${location || '未知'}`,
    `时间：${date || '未知'}`,
    `候选人物：${candidateNames}`,
    '正文节选：',
    snippet,
  ].join('\n');

  try {
    const doRequest = requestModelImpl || (await import('./browser-model-request.mjs?v=bf7a177f')).requestModel;
    const { data } = await doRequest(profile.endpoint, {
      label: '分镜写词',
      key: profile.key || '',
      timeoutMs: 25000,
      cancel: signal,
      body: JSON.stringify({
        model: profile.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.4,
        max_tokens: 320,
      }),
    });
    const reply = String(data?.choices?.[0]?.message?.content || '').trim();
    const parsed = parseLineProtocolStoryboard(reply, { save, fallback });
    return parsed || fallback;
  } catch {
    return fallback;
  }
}

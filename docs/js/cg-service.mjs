// 生图 CG 统一门面服务：串起分镜策划、NovelAI 协议请求、独立 IndexedDB 持久化与事件广播
import { readNaiConfig, generateNaiImage, buildNaiRequestPayload } from './nai-client.mjs?v=bf7a177f';
import { planChapterCg, deterministicPlanCg } from './cg-planner.mjs?v=bf7a177f';
import { browserCgStore } from './cg-store.mjs?v=bf7a177f';

function emitCgChanged(detail = {}) {
  if (typeof globalThis.window !== 'undefined') {
    globalThis.window.dispatchEvent(new CustomEvent('hmi:cg-updated', { detail }));
  }
}

export async function listSaveCgs(saveId, { store = browserCgStore } = {}) {
  if (!saveId) return [];
  try {
    const metas = await store.listBySave(String(saveId));
    const thumbs = await Promise.all(metas.map((m) => store.getThumb(m.id)));
    return metas.map((m, i) => ({ ...m, thumbUrl: thumbs[i] || '' }));
  } catch {
    return [];
  }
}

export async function listAllCgs({ store = browserCgStore } = {}) {
  try {
    const metas = await store.listAll();
    const thumbs = await Promise.all(metas.map((m) => store.getThumb(m.id)));
    return metas.map((m, i) => ({ ...m, thumbUrl: thumbs[i] || '' }));
  } catch {
    return [];
  }
}

export async function getCgFullImage(id, { store = browserCgStore } = {}) {
  return store.getFullUrl(id);
}

export async function deleteCg(id, { store = browserCgStore } = {}) {
  await store.remove(id);
  emitCgChanged({ action: 'delete', id });
}

export async function purgeSaveCgs(saveId, { store = browserCgStore } = {}) {
  if (!saveId) return 0;
  try {
    const count = await store.purgeBySave(String(saveId));
    if (count > 0) emitCgChanged({ action: 'purge', saveId });
    return count;
  } catch {
    return 0;
  }
}

export function previewNaiPrompt({ body, summary = '', location = '瓜州', date = '', save = null, config = readNaiConfig() } = {}) {
  const plan = deterministicPlanCg({ body, summary, location, date, save });
  const built = buildNaiRequestPayload({
    scenePrompt: plan.scenePrompt,
    characters: plan.characters,
    config,
  });
  return {
    caption: plan.caption,
    scenePrompt: plan.scenePrompt,
    characters: plan.characters,
    baseCaption: built.payload.parameters.v4_prompt.caption.base_caption,
    negativePrompt: built.payload.parameters.negative_prompt,
    model: built.payload.model,
    noiseSchedule: built.payload.parameters.noise_schedule,
    relay: built.relay,
    endpoint: built.endpoint,
  };
}

export async function generateChapterCg({
  saveId,
  revision,
  entry,
  save = null,
  location = '',
  customScenePrompt = '',
  customNegativePrompt,
  customCharacters,
  priority = 'manual',
  signal,
  onStatus,
  config = readNaiConfig(),
  store = browserCgStore,
  fetchImpl,
} = {}) {
  if (!saveId) throw new Error('缺少存档编号，无法保存生图 CG');
  const body = String(entry?.body || '').trim();
  const summary = String(entry?.summary || '').trim();
  const date = String(entry?.date || '').trim();

  let plan;
  if (customScenePrompt && customScenePrompt.trim()) {
    const basePlan = deterministicPlanCg({ body, summary, location, date, save });
    plan = {
      caption: basePlan.caption,
      scenePrompt: customScenePrompt.trim(),
      characters: Array.isArray(customCharacters) ? customCharacters : basePlan.characters,
      usedLlm: false,
    };
  } else {
    onStatus?.(config.useLlmPrompt ? '正在梳理本回分镜与人物外观…' : '正在提取本回分镜与人物外观…');
    plan = await planChapterCg({
      body,
      summary,
      location,
      date,
      save,
      useLlmPrompt: config.useLlmPrompt,
      signal,
    });
  }

  const generated = await generateNaiImage({
    scenePrompt: plan.scenePrompt,
    negativePrompt: customNegativePrompt !== undefined ? customNegativePrompt : config.negativePrompt,
    characters: plan.characters,
    config,
    priority,
    signal,
    onStatus,
    ...(fetchImpl ? { fetchImpl } : {}),
  });

  const record = {
    id: `cg-${saveId}-r${revision}-${Date.now().toString(36)}`,
    saveId: String(saveId),
    revision: Number(revision) || 0,
    title: plan.caption || `第 ${revision} 纪画卷`,
    date,
    location,
    scenePrompt: plan.scenePrompt,
    baseCaption: generated.baseCaption,
    negativePrompt: generated.negativePrompt,
    characters: plan.characters,
    model: generated.model,
    width: generated.width,
    height: generated.height,
    seed: generated.seed,
    usedLlm: plan.usedLlm,
  };
  const saved = await store.save(record, generated.bytes, generated.mime);
  emitCgChanged({ action: 'save', saveId: String(saveId), revision: record.revision, id: saved.meta.id });
  return { ...saved.meta, thumbUrl: saved.thumbUrl, fullUrl: saved.fullUrl };
}

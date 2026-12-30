import { createArtQueries } from '../standalone-frontend/art-queries.mjs';

const headers = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
const error = (status, message) => Response.json({ error: message }, { status, headers: { ...headers, 'Cache-Control':'no-store' } });
const json = (data) => Response.json(data, { headers: { ...headers, 'Cache-Control':'public, max-age=600' } });
function variant(mode, w) {
  switch (mode) {
    case 'cg': return w > 0 && w <= 640 ? 'cg640' : 'cg1600';
    case 'avatar': return 'avatar112';
    case 'portrait': return 'portrait380';
    case 'full': return w > 0 && w <= 224 ? 'full224' : 'full1024';
  }
}

export function createGallery({ bootstrap, characters, gallery, paths, packs }) {
  const state = { ...bootstrap, serializedChars: new Map(Object.entries(characters)), gallery };
  async function image(url, env, ctx) {
    const p = url.searchParams;
    const mod = p.get('mod');
    const path = p.get('path')?.toLowerCase();
    const size = variant(p.get('mode') || 'cg', Number(p.get('w')));
    const location = paths[`${mod}/${path}`]?.[size];
    if (!location) return error(404, '没有对应的图片或规格');
    const [i, offset, length] = location;
    // Only the vetted index controls object selection and ranges. Collapse width aliases in the edge cache.
    const key = new Request(`${url.origin}/cache/867/${i}/${offset}/${length}`);
    const cache = caches.default;
    const hit = await cache.match(key);
    if (hit) return hit;
    const file = await env.ART.get(`gallery/867/${packs[i]}`, { range: { offset, length } });
    if (file?.range?.offset !== offset || file.range.length !== length) {
      await file?.body.cancel();
      throw Error('R2 range mismatch: ' + i + ':' + offset);
    }
    const buf = await file.arrayBuffer();
    const view = new DataView(buf);
    if (buf.byteLength !== length || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57454250) throw Error('Invalid WebP: ' + i + ':' + offset);
    const response = new Response(buf, { headers: { ...headers, 'Content-Type':'image/webp', 'Cache-Control':'public, max-age=86400' } });
    ctx.waitUntil(cache.put(key, response.clone()));
    return response;
  }
  async function get(url, env, ctx) {
    const p = url.searchParams;
    const imgUrl = (mod, path, mode, w) => `${url.origin}/mod-art/img?${new URLSearchParams({mod,path,mode,w})}`;
    const queries = createArtQueries(() => state, imgUrl);
    switch (url.pathname) {
      case '/mod-art/img': return image(url, env, ctx);
      case '/mod-art/bootstrap': {
        const result = { ...bootstrap };
        for (const k of ['siteCgs','regionCgs','eventCgs']) {
          result[k] = Object.fromEntries(Object.entries(bootstrap[k]).map(([id,cg]) => [id, {...cg, url:imgUrl(cg.mod,cg.path,'cg',1280)}]));
        }
        return json(result);
      }
      case '/mod-art/character': {
        const detail = queries.getCharacterDetail({id:p.get('id'), name:p.get('name')});
        return detail ? json(detail) : error(404, '未找到该角色立绘');
      }
      case '/mod-art/gallery': return json(queries.queryGallery({category:p.get('category') || 'loading_screens', q:p.get('q'), offset:p.get('offset'), limit:p.get('limit')}));
      default: return error(404, '未找到该资源');
    }
  }
  return {
    async fetch(request, env, ctx) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return error(405, '只读图库');
      try {
        const res = await get(new URL(request.url), env, ctx);
        return request.method === 'HEAD' ? new Response(null, res) : res;
      } catch (e) {
        console.error('Gallery request failed', e.message);
        return error(502, '在线图库读取失败，请稍后重试');
      }
    },
  };
}

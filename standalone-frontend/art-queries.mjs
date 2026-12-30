// 本机扫描与在线图库共用角色匹配、图鉴检索、分页和图片规格。
export function normalizeLookupName(name) {
  return String(name || '')
    .trim()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[·•\s]/g, '')
    .toLowerCase();
}

export function createArtQueries(ensureScanned, imgUrl) {
  function getCharacterDetail({ id = '', name = '' }) {
    const s = ensureScanned();
    let targetKey = String(id || '').trim().toLowerCase();
    if (!targetKey || !s.serializedChars.has(targetKey)) {
      const rawName = String(name || '').trim();
      const hit =
        s.lookupByName[rawName.toLowerCase()] ||
        s.lookupByName[normalizeLookupName(rawName)] ||
        s.lookupById[rawName.toLowerCase()];
      if (hit?.id) targetKey = hit.id.toLowerCase();
    }
    const rec = s.serializedChars.get(targetKey);
    if (!rec) return null;
    return {
      ...rec,
      skins: rec.skins.map((sk) => ({
        ...sk,
        normalUrl: sk.normal ? imgUrl(sk.mod, sk.normal, 'full', 1024) : '',
        normalPortraitUrl: sk.normal ? imgUrl(sk.mod, sk.normal, 'portrait', 380) : '',
        damagedUrl: sk.damaged ? imgUrl(sk.mod, sk.damaged, 'full', 1024) : '',
        damagedPortraitUrl: sk.damaged ? imgUrl(sk.mod, sk.damaged, 'portrait', 380) : '',
      })),
      oathCgs: rec.oathCgs.map((cg) => ({
        ...cg,
        thumbUrl: imgUrl(cg.mod, cg.path, 'cg', 640),
        fullUrl: imgUrl(cg.mod, cg.path, 'cg', 1600),
      })),
      letterCgs: rec.letterCgs.map((cg) => ({
        ...cg,
        thumbUrl: imgUrl(cg.mod, cg.path, 'cg', 640),
        fullUrl: imgUrl(cg.mod, cg.path, 'cg', 1600),
      })),
    };
  }

  function queryGallery({ category = 'loading_screens', q = '', offset = 0, limit = 36 }) {
    const s = ensureScanned();
    const kw = String(q || '').trim().toLowerCase();
    const safeOffset = Math.max(0, Number(offset) || 0);
    const safeLimit = Math.max(1, Math.min(80, Number(limit) || 36));

    if (category.startsWith('portraits_')) {
      const pool = category.slice('portraits_'.length);
      let list = [...s.serializedChars.values()].filter((c) => pool === 'all' || c.pool === pool);
      if (kw) {
        list = list.filter(
          (c) =>
            c.name.toLowerCase().includes(kw) ||
            c.id.toLowerCase().includes(kw) ||
            (c.nation && c.nation.toLowerCase().includes(kw)) ||
            (c.hull && c.hull.toLowerCase().includes(kw))
        );
      }
      const total = list.length;
      const items = list.slice(safeOffset, safeOffset + safeLimit).map((c) => ({
        type: 'character',
        id: c.id,
        name: c.name,
        pool: c.pool,
        nation: c.nation,
        hull: c.hull,
        skinCount: c.skinCount,
        oathCount: c.oathCount,
        letterCount: c.letterCount,
        thumbUrl: imgUrl(c.defaultMod, c.defaultPath, 'portrait', 340),
        fullUrl: imgUrl(c.defaultMod, c.defaultPath, 'full', 1024),
      }));
      return { category, total, offset: safeOffset, limit: safeLimit, items };
    }

    let list = Object.hasOwn(s.gallery, category) ? s.gallery[category] : [];
    if (kw) {
      list = list.filter(
        (item) => item.title.toLowerCase().includes(kw) || item.path.toLowerCase().includes(kw)
      );
    }
    const total = list.length;
    const items = list.slice(safeOffset, safeOffset + safeLimit).map((item) => ({
      type: 'cg',
      id: item.id,
      mod: item.mod,
      path: item.path,
      title: item.title,
      charId: item.charId || '',
      thumbUrl: imgUrl(item.mod, item.path, 'cg', 600),
      fullUrl: imgUrl(item.mod, item.path, 'cg', 1600),
    }));
    return { category, total, offset: safeOffset, limit: safeLimit, items };
  }

  return { getCharacterDetail, queryGallery };
}

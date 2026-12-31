// A classic script keeps the raw map usable from file:// as well as both servers.
const createTerrain = (() => {
  const version = document.currentScript.dataset.version || '';
  const side = 512;
  const parallel = 4;

  function coverage(level, width, height, cam, vw, vh) {
    const scale = level / cam.s;
    const left = -cam.x * scale, top = -cam.y * scale;
    const right = left + vw * scale, bottom = top + vh * scale;
    const pad = 64 * scale;
    const tiles = [];
    for (let y = Math.max(0, Math.floor((top - pad) / side) * side); y < Math.min(height, bottom + pad); y += side) {
      for (let x = Math.max(0, Math.floor((left - pad) / side) * side); x < Math.min(width, right + pad); x += side) {
        const visible = x < right && x + side > left && y < bottom && y + side > top;
        const distance = (x + side / 2 - (left + right) / 2) ** 2 + (y + side / 2 - (top + bottom) / 2) ** 2;
        tiles.push({ key: `${level}-${x / side}-${y / side}`, visible, distance, level, x, y });
      }
    }
    tiles.sort((a, b) => b.visible - a.visible || a.distance - b.distance);
    // Avoid reading a whole extra row/column along the edge of a wide display.
    return tiles.slice(0, tiles.filter(t => t.visible).length + 2);
  }

  return function createTerrain(base, atlas, minimap) {
    const { w, h } = atlas.terrainSize;
    const container = base.parentElement;
    const directory = atlas.terrainImage.slice(0, atlas.terrainImage.lastIndexOf('/') + 1);
    const loaded = new Map(), pending = new Map(), failed = new Set();
    const retries = new Map();
    let desired = new Map(), currentLevel = 0;
    const cacheSize = matchMedia('(pointer:coarse)').matches ? 12 : 18;
    base.onerror = () => {
      console.error('行旅图全览加载失败', base.src);
      base.onerror = null;
      base.src = minimap;
    };
    base.src = atlas.terrainImage + version;

    function discard(key, image) {
      pending.delete(key);
      image.removeAttribute('src');
    }

    function trim() {
      const limit = Math.max(desired.size, cacheSize);
      for (const [key, image] of loaded) {
        if (loaded.size <= limit) break;
        if (desired.has(key)) continue;
        image.remove();
        loaded.delete(key);
      }
    }

    function refreshLayers() {
      const waiting = [...desired.values()].some(t => t.visible && !loaded.has(t.key));
      for (const [key, image] of loaded) {
        const active = desired.has(key);
        // Old tiles can fill a hole, but never cover a decoded tile at the new resolution.
        const hidden = !active && (!waiting || image.hidden || Number(key[0]) === currentLevel);
        if (image.hidden !== hidden) image.hidden = hidden;
        const z = active ? '2' : '1';
        if (image.style.zIndex !== z) image.style.zIndex = z;
      }
    }

    function clearFailure(key) {
      clearTimeout(retries.get(key));
      retries.delete(key);
      failed.delete(key);
    }

    async function request(tile) {
      const { key, x, y, level } = tile;
      const img = new Image();
      pending.set(key, img);
      img.alt = '';
      img.draggable = false;
      img.className = 'terrain-tile';
      img.fetchPriority = tile.visible ? 'auto' : 'low';
      img.src = directory + key + '.webp' + version;
      try {
        await img.decode();
      } catch (error) {
        if (pending.get(key) !== img) return; // Left the view or paused.
        pending.delete(key);
        failed.add(key);
        // One retry per continuous visit. A persistent failure must not spin on each frame.
        if (!retries.has(key)) {
          retries.set(key, setTimeout(() => {
            failed.delete(key);
            pump();
          }, 700));
        }
        console.warn('行旅图瓦片加载失败，保留底图', img.src, error);
        pump();
        return;
      }
      if (pending.get(key) !== img) return;
      pending.delete(key);
      // Match the source pixel overlap in build-terrain-tiles.py, including partial edges.
      img.style.left = Math.max(0, x - 1) / level + 'px';
      img.style.top = Math.max(0, y - 1) / level + 'px';
      img.style.width = img.naturalWidth / level + 'px';
      img.style.height = img.naturalHeight / level + 'px';
      clearFailure(key);
      loaded.set(key, img);
      container.append(img);
      trim();
      refreshLayers();
      pump();
    }

    function pump() {
      for (const [key, tile] of desired) {
        if (pending.size >= parallel) break;
        if (!loaded.has(key) && !pending.has(key) && !failed.has(key)) request(tile);
      }
    }

    function pause() {
      desired.clear();
      for (const key of retries.keys()) clearFailure(key);
      for (const [key, img] of pending) discard(key, img);
    }

    window.addEventListener('online', () => {
      for (const key of retries.keys()) clearFailure(key);
      pump();
    });
    function update(cam, vw, vh, overview) {
      const density = cam.s * Math.min(devicePixelRatio, 1.5);
      const level = overview || density <= .55 ? 0 : density <= 1.25 ? 1 : 2;
      const next = level ? coverage(level, w * level, h * level, cam, vw, vh) : [];
      if (currentLevel === level && next.length === desired.size &&
          next.every(t => desired.get(t.key)?.visible === t.visible)) return;
      currentLevel = level;
      desired = new Map(next.map(tile => [tile.key, tile]));
      for (const key of retries.keys()) if (!desired.has(key)) clearFailure(key);
      for (const [key, img] of pending) if (!desired.has(key)) discard(key, img);
      refreshLayers();
      for (const key of desired.keys()) {
        const image = loaded.get(key);
        if (!image) continue;
        loaded.delete(key);
        loaded.set(key, image);
      }
      trim();
      pump();
    }
    return { update, pause };
  };
})();

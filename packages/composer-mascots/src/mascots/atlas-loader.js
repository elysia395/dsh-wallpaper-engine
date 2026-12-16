/**
 * packages/composer-mascots/src/mascots/atlas-loader.js
 *
 * 鉴权 fetch -> Blob objectURL -> Image 解码并缓存（卸载 / 重置时全部 revoke）。
 */

const mascotAtlasImageCache = new Map();
const mascotAtlasObjectUrls = new Set();
const mascotAtlasInflight = new Map();
let mascotAtlasEpoch = 0;

function resetMascotAtlasLifecycle() {
  mascotAtlasEpoch += 1;
}

async function loadMascotAtlasImage(harnessId, pack, signal) {
  const cleanId = String(harnessId || "").trim().toLowerCase();
  const cleanPack = pack === "seasonal" ? "seasonal" : "base";
  if (!cleanId) return null;
  const key = cleanPack + ":" + cleanId;
  if (mascotAtlasImageCache.has(key)) {
    return mascotAtlasImageCache.get(key);
  }
  if (mascotAtlasInflight.has(key)) {
    return mascotAtlasInflight.get(key);
  }
  if (typeof apiFetch !== "function" || typeof apiUrl !== "function") return null;

  const epochAtStart = mascotAtlasEpoch;
  const req = (async () => {
    try {
      const qs = "?harnessId=" + encodeURIComponent(cleanId) + (cleanPack === "seasonal" ? "&pack=seasonal" : "");
      const res = await apiFetch(apiUrl("/composer-mascots/atlas" + qs), {
        parse: false,
        signal,
      });
      const blob = res && res.ok && res.response && typeof res.response.blob === "function"
        ? await res.response.blob()
        : null;
      if (!blob) return null;
      if (epochAtStart !== mascotAtlasEpoch || (signal && signal.aborted)) return null;
      if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return null;
      const objUrl = URL.createObjectURL(blob);
      mascotAtlasObjectUrls.add(objUrl);
      const img = await new Promise((resolve) => {
        const el = new Image();
        el.decoding = "async";
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = objUrl;
      });
      if (!img || epochAtStart !== mascotAtlasEpoch) {
        mascotAtlasObjectUrls.delete(objUrl);
        try { URL.revokeObjectURL(objUrl); } catch { /* ignore */ }
        return null;
      }
      mascotAtlasImageCache.set(key, img);
      return img;
    } catch {
      return null;
    } finally {
      mascotAtlasInflight.delete(key);
    }
  })();

  mascotAtlasInflight.set(key, req);
  return req;
}

function disposeMascotAtlasAssets() {
  mascotAtlasEpoch += 1;
  mascotAtlasImageCache.clear();
  mascotAtlasInflight.clear();
  for (const u of mascotAtlasObjectUrls) {
    try { URL.revokeObjectURL(u); } catch { /* ignore */ }
  }
  mascotAtlasObjectUrls.clear();
}

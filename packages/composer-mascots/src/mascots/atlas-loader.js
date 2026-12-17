/**
 * packages/composer-mascots/src/mascots/atlas-loader.js
 *
 * 鉴权 fetch -> Blob objectURL -> Image 解码并缓存（卸载 / 重置时全部 revoke）。
 * in-flight 请求按订阅者计数：单个调用者 abort 只退出自己，所有订阅者都退出或 epoch
 * 重置时才中止底层请求；已 abort / 旧 epoch 的请求绝不复用给新订阅者。
 */

const mascotAtlasImageCache = new Map();
const mascotAtlasObjectUrls = new Set();
const mascotAtlasInflight = new Map();
let mascotAtlasEpoch = 0;

function abortMascotAtlasFlight(flight) {
  if (!flight || flight.settled) return;
  try {
    if (flight.controller) flight.controller.abort();
  } catch { /* ignore */ }
}

function resetMascotAtlasLifecycle() {
  mascotAtlasEpoch += 1;
  for (const flight of mascotAtlasInflight.values()) abortMascotAtlasFlight(flight);
  mascotAtlasInflight.clear();
}

function getMascotAtlasOrStartFlight(key, cleanId, cleanPack) {
  const epochAtStart = mascotAtlasEpoch;
  const existing = mascotAtlasInflight.get(key);
  if (
    existing &&
    existing.epoch === epochAtStart &&
    existing.activeWaiters > 0 &&
    !existing.settled &&
    !(existing.controller && existing.controller.signal && existing.controller.signal.aborted)
  ) {
    return existing;
  }
  if (existing) {
    abortMascotAtlasFlight(existing);
    if (mascotAtlasInflight.get(key) === existing) mascotAtlasInflight.delete(key);
  }
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const flight = {
    epoch: epochAtStart,
    controller,
    activeWaiters: 0,
    settled: false,
    promise: null,
  };
  flight.promise = (async () => {
    try {
      const qs = "?harnessId=" + encodeURIComponent(cleanId) + (cleanPack === "seasonal" ? "&pack=seasonal" : "");
      const res = await apiFetch(apiUrl("/composer-mascots/atlas" + qs), {
        parse: false,
        signal: controller ? controller.signal : undefined,
      });
      const blob = res && res.ok && res.response && typeof res.response.blob === "function"
        ? await res.response.blob()
        : null;
      if (!blob) return null;
      if (flight.epoch !== mascotAtlasEpoch) return null;
      if (controller && controller.signal.aborted) return null;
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
      if (!img || flight.epoch !== mascotAtlasEpoch || (controller && controller.signal.aborted)) {
        mascotAtlasObjectUrls.delete(objUrl);
        try { URL.revokeObjectURL(objUrl); } catch { /* ignore */ }
        return null;
      }
      mascotAtlasImageCache.set(key, img);
      return img;
    } catch {
      return null;
    } finally {
      flight.settled = true;
      if (mascotAtlasInflight.get(key) === flight) mascotAtlasInflight.delete(key);
    }
  })();
  mascotAtlasInflight.set(key, flight);
  return flight;
}

function loadMascotAtlasImage(harnessId, pack, signal) {
  const cleanId = String(harnessId || "").trim().toLowerCase();
  const cleanPack = pack === "seasonal" ? "seasonal" : "base";
  if (!cleanId) return Promise.resolve(null);
  const key = cleanPack + ":" + cleanId;
  if (mascotAtlasImageCache.has(key)) return Promise.resolve(mascotAtlasImageCache.get(key));
  if (signal && signal.aborted) return Promise.resolve(null);
  if (typeof apiFetch !== "function" || typeof apiUrl !== "function") return Promise.resolve(null);

  const flight = getMascotAtlasOrStartFlight(key, cleanId, cleanPack);
  flight.activeWaiters += 1;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (img) => {
      if (settled) return;
      settled = true;
      if (signal && typeof signal.removeEventListener === "function") {
        try { signal.removeEventListener("abort", onAbort); } catch { /* ignore */ }
      }
      resolve(img);
    };
    const onAbort = () => {
      flight.activeWaiters = Math.max(0, flight.activeWaiters - 1);
      if (flight.activeWaiters === 0 && !flight.settled) {
        if (mascotAtlasInflight.get(key) === flight) mascotAtlasInflight.delete(key);
        abortMascotAtlasFlight(flight);
      }
      finish(null);
    };
    if (signal && typeof signal.addEventListener === "function") {
      signal.addEventListener("abort", onAbort, { once: true });
      if (signal.aborted) {
        onAbort();
        return;
      }
    }
    flight.promise.then((img) => {
      if (signal && signal.aborted) {
        finish(null);
        return;
      }
      finish(img);
    });
  });
}

function disposeMascotAtlasAssets() {
  mascotAtlasEpoch += 1;
  for (const flight of mascotAtlasInflight.values()) abortMascotAtlasFlight(flight);
  mascotAtlasInflight.clear();
  mascotAtlasImageCache.clear();
  for (const u of mascotAtlasObjectUrls) {
    try { URL.revokeObjectURL(u); } catch { /* ignore */ }
  }
  mascotAtlasObjectUrls.clear();
}

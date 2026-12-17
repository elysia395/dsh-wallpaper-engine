/**
 * packages/seasonal/src/seasonal/assets-manifest.js
 *
 * DSH 鉴权静态资产安全加载器：
 *   严禁将 `/wallpaper-engine/...` URL 直接赋予 `<img>`（缺鉴权令牌会返回 403）。
 *   全部通过 `apiFetch(apiUrl(rel), { parse: false, signal })` 拉取 Blob -> objectURL，
 *   并在停用 / 卸载时统一 abort 与 revokeObjectURL（零泄漏）。
 */

const SEASONAL_FRAME_ASSET_PATHS = {
  "winter-frost-tr": "/seasonal/assets/frames/winter-frost-tr.webp",
  "winter-frost-bl": "/seasonal/assets/frames/winter-frost-bl.webp",
  "winter-snow-mounds": "/seasonal/assets/frames/winter-snow-mounds.webp",
  "winter-icicles": "/seasonal/assets/frames/winter-icicles.webp",
  "autumn-maple-pile": "/seasonal/assets/frames/autumn-maple-pile.webp",
  "autumn-maple-corner-tr": "/seasonal/assets/frames/autumn-maple-corner-tr.webp",
  "autumn-maple-corner-bl": "/seasonal/assets/frames/autumn-maple-corner-bl.webp",
  "spring-sakura-pile": "/seasonal/assets/frames/spring-sakura-pile.webp",
  "spring-sakura-corner-tr": "/seasonal/assets/frames/spring-sakura-corner-tr.webp",
  "spring-qingming-willow-tr": "/seasonal/assets/frames/spring-qingming-willow-tr.webp",
  "summer-dew-corner-tr": "/seasonal/assets/frames/summer-dew-corner-tr.webp",
  "festival-cny-corner-tr": "/seasonal/assets/frames/festival-cny-corner-tr.webp",
  "festival-cny-corner-bl": "/seasonal/assets/frames/festival-cny-corner-bl.webp",
  "festival-lantern-corner-tr": "/seasonal/assets/frames/festival-lantern-corner-tr.webp",
  "festival-lantern-corner-bl": "/seasonal/assets/frames/festival-lantern-corner-bl.webp",
  "festival-qingming-corner-bl": "/seasonal/assets/frames/festival-qingming-corner-bl.webp",
  "festival-dragonboat-corner-tr": "/seasonal/assets/frames/festival-dragonboat-corner-tr.webp",
  "festival-dragonboat-corner-bl": "/seasonal/assets/frames/festival-dragonboat-corner-bl.webp",
  "festival-qixi-corner-tr": "/seasonal/assets/frames/festival-qixi-corner-tr.webp",
  "festival-qixi-corner-bl": "/seasonal/assets/frames/festival-qixi-corner-bl.webp",
  "festival-midautumn-corner-tr": "/seasonal/assets/frames/festival-midautumn-corner-tr.webp",
  "festival-midautumn-corner-bl": "/seasonal/assets/frames/festival-midautumn-corner-bl.webp",
  "festival-doubleninth-corner-tr": "/seasonal/assets/frames/festival-doubleninth-corner-tr.webp",
  "festival-doubleninth-corner-bl": "/seasonal/assets/frames/festival-doubleninth-corner-bl.webp",
  "festival-newyear-corner-tr": "/seasonal/assets/frames/festival-newyear-corner-tr.webp",
  "festival-newyear-corner-bl": "/seasonal/assets/frames/festival-newyear-corner-bl.webp",
  "festival-valentines-corner-tr": "/seasonal/assets/frames/festival-valentines-corner-tr.webp",
  "festival-valentines-corner-bl": "/seasonal/assets/frames/festival-valentines-corner-bl.webp",
  "festival-easter-corner-tr": "/seasonal/assets/frames/festival-easter-corner-tr.webp",
  "festival-easter-corner-bl": "/seasonal/assets/frames/festival-easter-corner-bl.webp",
  "festival-halloween-corner-tr": "/seasonal/assets/frames/festival-halloween-corner-tr.webp",
  "festival-halloween-corner-bl": "/seasonal/assets/frames/festival-halloween-corner-bl.webp",
  "festival-christmas-corner-tr": "/seasonal/assets/frames/festival-christmas-corner-tr.webp",
  "festival-christmas-corner-bl": "/seasonal/assets/frames/festival-christmas-corner-bl.webp",
};

const SEASONAL_PROP_ASSET_PATHS = {
  "christmas-tree": "/seasonal/assets/props/christmas-tree.webp",
  "spring-lantern": "/seasonal/assets/props/spring-lantern.webp",
  "riddle-lantern": "/seasonal/assets/props/riddle-lantern.webp",
  "qingming-kite": "/seasonal/assets/props/qingming-kite.webp",
  "dragon-boat": "/seasonal/assets/props/dragon-boat.webp",
  "qixi-bridge": "/seasonal/assets/props/qixi-bridge.webp",
  "mid-autumn-moon": "/seasonal/assets/props/mid-autumn-moon.webp",
  "chongyang-chrysanthemum": "/seasonal/assets/props/chongyang-chrysanthemum.webp",
  "new-year-popper": "/seasonal/assets/props/new-year-popper.webp",
  "valentine-letter": "/seasonal/assets/props/valentine-letter.webp",
  "easter-basket": "/seasonal/assets/props/easter-basket.webp",
  "halloween-pumpkin": "/seasonal/assets/props/halloween-pumpkin.webp",
  "spring-chime": "/seasonal/assets/props/spring-chime.webp",
  "summer-watermelon": "/seasonal/assets/props/summer-watermelon.webp",
  "autumn-leaves-pile": "/seasonal/assets/props/autumn-leaves-pile.webp",
  "winter-snowman": "/seasonal/assets/props/winter-snowman.webp",
};

const FESTIVAL_FRAME_CORNER_ASSETS = {
  "spring-festival": { tr: "festival-cny-corner-tr", bl: "festival-cny-corner-bl" },
  "lantern-festival": { tr: "festival-lantern-corner-tr", bl: "festival-lantern-corner-bl" },
  qingming: { tr: "spring-qingming-willow-tr", bl: "festival-qingming-corner-bl" },
  "dragon-boat": { tr: "festival-dragonboat-corner-tr", bl: "festival-dragonboat-corner-bl" },
  qixi: { tr: "festival-qixi-corner-tr", bl: "festival-qixi-corner-bl" },
  "mid-autumn": { tr: "festival-midautumn-corner-tr", bl: "festival-midautumn-corner-bl" },
  "double-ninth": { tr: "festival-doubleninth-corner-tr", bl: "festival-doubleninth-corner-bl" },
  "new-year": { tr: "festival-newyear-corner-tr", bl: "festival-newyear-corner-bl" },
  valentines: { tr: "festival-valentines-corner-tr", bl: "festival-valentines-corner-bl" },
  easter: { tr: "festival-easter-corner-tr", bl: "festival-easter-corner-bl" },
  halloween: { tr: "festival-halloween-corner-tr", bl: "festival-halloween-corner-bl" },
  christmas: { tr: "festival-christmas-corner-tr", bl: "festival-christmas-corner-bl" },
};

const seasonalBlobUrls = new Map();
const seasonalBlobInflight = new Map();
const seasonalCanvasImages = new Map();
let seasonalAssetsDisposed = false;
let seasonalAssetsAbort = null;
const seasonalBlobListeners = new Set();

function resetSeasonalAssetLifecycle() {
  seasonalAssetsDisposed = false;
  if (typeof AbortController === "function") {
    seasonalAssetsAbort = new AbortController();
  }
}

function disposeSeasonalAssets() {
  seasonalAssetsDisposed = true;
  if (seasonalAssetsAbort) {
    try { seasonalAssetsAbort.abort(); } catch { /* ignore */ }
    seasonalAssetsAbort = null;
  }
  seasonalBlobInflight.clear();
  seasonalCanvasImages.clear();
  for (const objUrl of seasonalBlobUrls.values()) {
    try {
      if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objUrl);
      }
    } catch { /* ignore */ }
  }
  seasonalBlobUrls.clear();
  for (const cb of seasonalBlobListeners) {
    try { cb(); } catch { /* ignore */ }
  }
}

async function fetchSeasonalAssetBlobUrl(relPath) {
  if (!relPath || seasonalAssetsDisposed) return null;
  if (seasonalBlobUrls.has(relPath)) return seasonalBlobUrls.get(relPath);
  if (seasonalBlobInflight.has(relPath)) return seasonalBlobInflight.get(relPath);

  const p = (async () => {
    try {
      const res = await apiFetch(apiUrl(relPath), {
        parse: false,
        signal: seasonalAssetsAbort ? seasonalAssetsAbort.signal : undefined,
      });
      const blob = res && res.ok && res.response && typeof res.response.blob === "function"
        ? await res.response.blob()
        : null;
      if (seasonalAssetsDisposed || !blob) return null;
      if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return null;
      const objUrl = URL.createObjectURL(blob);
      seasonalBlobUrls.set(relPath, objUrl);
      for (const cb of seasonalBlobListeners) {
        try { cb(relPath, objUrl); } catch { /* ignore */ }
      }
      return objUrl;
    } catch {
      return null;
    } finally {
      seasonalBlobInflight.delete(relPath);
    }
  })();
  seasonalBlobInflight.set(relPath, p);
  return p;
}

function getSeasonalFrameAssetPath(id) {
  return SEASONAL_FRAME_ASSET_PATHS[id] || null;
}

function getSeasonalPropAssetPath(kind) {
  return SEASONAL_PROP_ASSET_PATHS[kind] || null;
}

function getSeasonalWelcomeTopperPath(festivalId, brandKey) {
  if (!festivalId) return null;
  return "/seasonal/assets/welcome-toppers/" + festivalId + "/" + (brandKey || "dsh") + ".webp";
}

function loadSeasonalCanvasImage(relPath, onReady) {
  if (!relPath || typeof Image === "undefined" || seasonalAssetsDisposed) return null;
  const cached = seasonalCanvasImages.get(relPath);
  if (cached) {
    if (cached.status === "loaded" && cached.image.naturalWidth > 0 && cached.image.naturalHeight > 0) {
      return cached.image;
    }
    if (cached.status === "loading" && onReady) cached.waiters.add(onReady);
    return null;
  }
  const image = new Image();
  image.decoding = "async";
  const entry = {
    image,
    status: "loading",
    waiters: new Set(onReady ? [onReady] : []),
  };
  seasonalCanvasImages.set(relPath, entry);
  const flush = (status) => {
    entry.status = status;
    const list = Array.from(entry.waiters);
    entry.waiters.clear();
    if (status === "loaded") {
      for (const fn of list) {
        try { fn(); } catch { /* ignore */ }
      }
    }
  };
  image.onload = () => flush("loaded");
  image.onerror = () => flush("error");

  const existingBlob = seasonalBlobUrls.get(relPath);
  if (existingBlob) {
    image.src = existingBlob;
    if (image.complete && image.naturalWidth > 0) {
      entry.status = "loaded";
      entry.waiters.clear();
      return image;
    }
    return null;
  }
  void fetchSeasonalAssetBlobUrl(relPath).then((objUrl) => {
    if (seasonalAssetsDisposed || !objUrl) {
      flush("error");
      return;
    }
    image.src = objUrl;
  });
  return null;
}

function useSeasonalBlobUrl(relPath) {
  const path = relPath || null;
  const [resolved, setResolved] = React.useState(() => ({
    path,
    url: path ? seasonalBlobUrls.get(path) || null : null,
  }));
  React.useEffect(() => {
    if (!path) { setResolved({ path: null, url: null }); return; }
    const cached = seasonalBlobUrls.get(path);
    if (cached) { setResolved({ path, url: cached }); return; }
    let cancelled = false;
    // Drop the previous asset immediately so a reused component never paints the old image.
    setResolved((prev) => (prev.path === path ? prev : { path, url: null }));
    void fetchSeasonalAssetBlobUrl(path).then((objUrl) => {
      if (!cancelled) setResolved({ path, url: objUrl || null });
    });
    return () => { cancelled = true; };
  }, [path]);
  // Render-time ownership check: even before the effect runs after a prop change, never
  // hand a blob URL belonging to a different asset path back to the caller.
  if (resolved.path === path) return resolved.url;
  return path ? seasonalBlobUrls.get(path) || null : null;
}

/**
 * packages/seasonal/src/seasonal/utils.js — 共享运行期 helper（避免子包内联扁平作用域命名碰撞）。
 */

function seasonalUseSyncStore(subscribeFn, getSnapshotFn) {
  if (typeof React !== "undefined" && typeof React.useSyncExternalStore === "function") {
    return React.useSyncExternalStore(subscribeFn, getSnapshotFn, getSnapshotFn);
  }
  const [val, setVal] = React.useState(() => getSnapshotFn());
  React.useEffect(() => {
    setVal(getSnapshotFn());
    return subscribeFn((next) => setVal(next));
  }, [subscribeFn, getSnapshotFn]);
  return val;
}

function seasonalIsLowPowerOrOccluded() {
  if (typeof document === "undefined") return true;
  if (document.hidden) return true;
  const root = document.documentElement;
  if (!root) return false;
  if (
    root.getAttribute("data-pmx-gpu") === "0" ||
    root.getAttribute("data-prismux-gpu") === "0" ||
    root.getAttribute("data-pmx-occluded") === "1" ||
    root.getAttribute("data-pmx-window-blurred") === "1" ||
    root.getAttribute("data-pmx-reduced-motion") === "1"
  ) {
    return true;
  }
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return true;
  }
  return false;
}

function seasonalIsDarkTheme() {
  if (typeof document === "undefined") return true;
  const body = document.body;
  const bodyMode = body && body.getAttribute ? body.getAttribute("data-we-theme-mode") : "";
  if (bodyMode === "light") return false;
  if (bodyMode === "dark" || bodyMode === "glass") return true;
  return document.documentElement.classList.contains("dark");
}

function seasonalClamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function seasonalObserveResizeArray(el, onResize) {
  if (!el || typeof ResizeObserver !== "function") return () => {};
  const ro = new ResizeObserver((entries) => {
    const mine = [];
    for (const entry of entries) {
      if (entry.target === el) mine.push(entry);
    }
    if (mine.length) onResize(mine);
  });
  ro.observe(el);
  return () => {
    try { ro.disconnect(); } catch { /* ignore */ }
  };
}

function seasonalObserveResize(el, onResize) {
  if (!el || typeof ResizeObserver !== "function") return () => {};
  const ro = new ResizeObserver((entries) => {
    for (const entry of entries) {
      if (entry.target === el) onResize(entry);
    }
  });
  ro.observe(el);
  return () => {
    try { ro.disconnect(); } catch { /* ignore */ }
  };
}

function seasonalSplitPresetLabel(raw) {
  const parts = String(raw || "").split(/\s*[·•]\s*/);
  if (parts.length >= 2) {
    return {
      title: parts[0].trim(),
      motif: parts.slice(1).join(" · ").trim() || null,
    };
  }
  return { title: String(raw || "").trim(), motif: null };
}

function seasonalReadIsMac() {
  try {
    const plat = (typeof navigator !== "undefined" && (navigator.platform || navigator.userAgent)) || "";
    return /mac/i.test(plat);
  } catch {
    return false;
  }
}

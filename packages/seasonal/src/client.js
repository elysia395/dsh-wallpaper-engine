/**
 * packages/seasonal/src/client.js —— 季节节气与节日系统子包浏览器半边入口（ADR-0014）。
 *
 * 严格零跨包 import：仅向主包消费显式键集；与 `packages/composer-mascots` 之间完全依靠
 * `window.__prismuxSeasonalSceneBridge` 全局交换总线和事件协作，互不知晓实现细节。
 */

const SEASONAL_HOST_REQUIRED = [];
for (const key of SEASONAL_HOST_REQUIRED) {
  if (!(key in host)) {
    throw new Error('[wallpaper-engine-seasonal] missing host bridge key: ' + key);
  }
}
const {
  React, ReactDOM, ReactDOMClient,
  apiUrl, apiFetch,
  weLocaleId, weOnLocaleChange,
  switchRow,
  registerPanelSection, registerLayerHooks,
  wallSidebarToggle,
} = host;

const SEASONAL_STYLE_TAG = "dsh-wallpaper-engine/seasonal";
const SEASONAL_ROW_POLL_MS = 3000;
const SEASONAL_CLOCK_POLL_MS = 60 * 1000;

function ensureSeasonalCss() {
  if (typeof document === "undefined") return null;
  let tag = document.querySelector("style[data-plugin-css=" + JSON.stringify(SEASONAL_STYLE_TAG) + "]");
  if (!tag) {
    tag = document.createElement("style");
    tag.dataset.plugin = "dsh-wallpaper-engine";
    tag.dataset.pluginCss = SEASONAL_STYLE_TAG;
    (document.head || document.documentElement).appendChild(tag);
  }
  if (tag.textContent !== CSS_SEASONAL) tag.textContent = CSS_SEASONAL;
  return tag;
}

function removeSeasonalCss() {
  if (typeof document === "undefined") return;
  const tag = document.querySelector("style[data-plugin-css=" + JSON.stringify(SEASONAL_STYLE_TAG) + "]");
  if (tag) tag.remove();
}

function parseSeasonalContextPercentText(rawText) {
  const text = String(rawText || "").trim();
  // Host ContextMeter 的按钮只有一个可见读数（如 "57%"）。必须整段匹配：
  // `[data-composer-stat]` 的 usage 药丸文本是 "340M tok · 缓存命中 99%"，
  // 旧正则的「抓第一个百分号」会把缓存命中率误当上下文占用。
  const m = /^(\d{1,3}(?:\.\d+)?)\s*%$/.exec(text);
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
}

function findSeasonalContextMeterPercent(root) {
  if (!root || typeof root.querySelectorAll !== "function") return null;
  let buttons = [];
  try { buttons = root.querySelectorAll("button"); } catch { return null; }
  for (const button of Array.from(buttons || [])) {
    if (!button) continue;
    // 统计药丸（activity / usage）都不是上下文仪表：跳过其内部按钮及自身。
    if (typeof button.closest === "function" && button.closest("[data-composer-stat]")) continue;
    const percent = parseSeasonalContextPercentText(button.textContent);
    if (percent !== null) return percent;
  }
  return null;
}

function parseComposerContextPercent(cardOrSeat) {
  if (typeof document === "undefined") return null;
  const scopes = [];
  const addScope = (el) => { if (el && scopes.indexOf(el) < 0) scopes.push(el); };
  addScope(cardOrSeat);
  addScope(typeof document.querySelector === "function" ? document.querySelector("[data-composer-seat]") : null);
  addScope(typeof document.querySelector === "function" ? document.querySelector("[data-composer-card]") : null);
  // Host 把 ContextMeter 与 composer.dock 统计药丸并列渲染；个别版本不在 seat/card 子树内，
  // 最后再限定在「非统计药丸、纯百分比按钮」内文档级找一次，绝不读取缓存命中率。
  addScope(typeof document.querySelectorAll === "function" ? document : null);
  for (const scope of scopes) {
    const percent = findSeasonalContextMeterPercent(scope);
    if (percent !== null) return percent;
  }
  return null;
}

let seasonalMounted = false;
let seasonalRowDisabled = false;
let seasonalProbeBusy = false;
let seasonalMisses = 0;
let seasonalRowTimer = 0;
let seasonalClockTimer = 0;
let seasonalDomObserver = null;
let seasonalScanRaf = 0;
let seasonalActiveCard = null;
let seasonalFrameHost = null;
let seasonalFrameRoot = null;
let seasonalOverlayHost = null;
let seasonalOverlayRoot = null;
let seasonalDisposed = false;
// Incremented on every runtime start/stop/dispose so awaited probes from an older lifecycle
// are ignored and cannot resurrect observers/intervals after teardown.
let seasonalLifecycleSeq = 0;
let seasonalLocaleUnsubscribe = null;

function ensureSeasonalLocaleSubscription() {
  if (seasonalLocaleUnsubscribe || typeof weOnLocaleChange !== "function") return;
  try {
    const off = weOnLocaleChange(() => { seasonalNotifyLocaleChange(); });
    seasonalLocaleUnsubscribe = typeof off === "function" ? off : () => {};
  } catch { seasonalLocaleUnsubscribe = null; }
}

function createReactRootSafe(container) {
  if (!container) return null;
  if (ReactDOMClient && typeof ReactDOMClient.createRoot === "function") {
    return ReactDOMClient.createRoot(container);
  }
  if (ReactDOM && typeof ReactDOM.createRoot === "function") {
    return ReactDOM.createRoot(container);
  }
  return {
    render: (node) => { if (ReactDOM && typeof ReactDOM.render === "function") ReactDOM.render(node, container); },
    unmount: () => { if (ReactDOM && typeof ReactDOM.unmountComponentAtNode === "function") ReactDOM.unmountComponentAtNode(container); },
  };
}

function unmountSlot(hostEl, rootObj) {
  if (rootObj) {
    try { rootObj.unmount(); } catch { /* ignore */ }
  }
  if (hostEl && hostEl.parentNode) {
    try { hostEl.parentNode.removeChild(hostEl); } catch { /* ignore */ }
  }
}

function isSeasonalDomConnected(el) {
  if (!el) return false;
  if (typeof el.isConnected === "boolean") return el.isConnected;
  return Boolean(el.parentNode) || true;
}

function isSeasonalParentAlive(el) {
  return Boolean(el && (typeof el.isConnected !== "boolean" || el.isConnected));
}

function sweepStaleSeasonalNodes(selectors, exceptEl) {
  if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
  const list = document.querySelectorAll(selectors);
  for (const el of list) {
    if (exceptEl && el === exceptEl) continue;
    try { el.remove(); } catch { /* ignore */ }
  }
}

function syncSeasonalDomMounts() {
  if (!seasonalMounted || seasonalRowDisabled || typeof document === "undefined" || !document.body) return;

  // 1. Composer card inner frame layer (z-index: 0, below composer buttons) + outer roof/prop layer
  const seat = document.querySelector("[data-composer-seat]");
  const card = (seat && seat.querySelector("[data-composer-card]")) || document.querySelector("[data-composer-card]");
  if (card && (typeof card.isConnected !== "boolean" || card.isConnected)) {
    if (
      seasonalActiveCard !== card ||
      !isSeasonalDomConnected(seasonalFrameHost) ||
      !isSeasonalDomConnected(seasonalOverlayHost)
    ) {
      unmountSlot(seasonalFrameHost, seasonalFrameRoot);
      unmountSlot(seasonalOverlayHost, seasonalOverlayRoot);
      sweepStaleSeasonalNodes("[data-pmx-seasonal-frame-host='1'], [data-pmx-seasonal-host='1']", null);
      seasonalActiveCard = card;
      if (typeof getComputedStyle === "function" && getComputedStyle(card).position === "static") {
        card.style.position = "relative";
      }
      seasonalFrameHost = document.createElement("div");
      seasonalFrameHost.className = "we-pmx-seasonal-frame-host";
      seasonalFrameHost.setAttribute("data-pmx-seasonal-frame-host", "1");
      card.insertBefore(seasonalFrameHost, card.firstChild);
      seasonalFrameRoot = createReactRootSafe(seasonalFrameHost);

      seasonalOverlayHost = document.createElement("div");
      seasonalOverlayHost.className = "we-pmx-seasonal-host-overlay";
      seasonalOverlayHost.setAttribute("data-pmx-seasonal-host", "1");
      card.appendChild(seasonalOverlayHost);
      seasonalOverlayRoot = createReactRootSafe(seasonalOverlayHost);

      if (seasonalFrameRoot) {
        seasonalFrameRoot.render(React.createElement(ComposerSeasonalFrameOverlay, { layer: "frame" }));
      }
      if (seasonalOverlayRoot) {
        seasonalOverlayRoot.render(
          React.createElement(React.Fragment, null,
            React.createElement(ComposerSeasonalFrameOverlay, { layer: "roof" }),
            React.createElement(ComposerSeasonalPropStage, null)
          )
        );
      }
    } else {
      sweepStaleSeasonalNodes("[data-pmx-seasonal-frame-host='1']", seasonalFrameHost);
      sweepStaleSeasonalNodes("[data-pmx-seasonal-host='1']", seasonalOverlayHost);
    }
  } else if (seasonalFrameHost || seasonalOverlayHost) {
    unmountSlot(seasonalFrameHost, seasonalFrameRoot);
    unmountSlot(seasonalOverlayHost, seasonalOverlayRoot);
    sweepStaleSeasonalNodes("[data-pmx-seasonal-frame-host='1'], [data-pmx-seasonal-host='1']", null);
    seasonalFrameHost = seasonalFrameRoot = null;
    seasonalOverlayHost = seasonalOverlayRoot = null;
    seasonalActiveCard = null;
  }

  // 3. Context usage percentage live scrape & sweep any legacy badge / welcome-topper hosts
  publishActiveContextPercent(parseComposerContextPercent(seat || card));
  sweepStaleSeasonalNodes("[data-pmx-seasonal-badge-host='1'], .we-pmx-seasonal-composer-badge-anchor, [data-pmx-seasonal-badge='1'], [data-pmx-welcome-topper-host='1']", null);
}

function isIrrelevantSeasonalMutation(mutation) {
  const target = mutation && mutation.target;
  const el = target && target.nodeType === 1 ? target : target && target.parentElement;
  if (!el || typeof el.closest !== "function") return false;
  if (el.closest("[data-pmx-seasonal-host='1'], [data-pmx-seasonal-frame-host='1'], [data-pmx-mascot-host='1']")) {
    return true;
  }
  if (el.closest("[data-chat-flow]") && !el.closest("[data-composer-seat]")) {
    return true;
  }
  if (mutation.type === "characterData" && !el.closest("[data-composer-seat], [data-composer-card], [data-composer-stat]")) {
    return true;
  }
  return false;
}

function scheduleSeasonalDomSync() {
  if (!seasonalMounted || seasonalRowDisabled || seasonalScanRaf) return;
  if (typeof requestAnimationFrame === "function") {
    seasonalScanRaf = requestAnimationFrame(() => {
      seasonalScanRaf = 0;
      syncSeasonalDomMounts();
    });
  } else {
    syncSeasonalDomMounts();
  }
}

function notifySeasonalBetaExtChanged() {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    try { window.dispatchEvent(new CustomEvent("we-beta-ext-state-changed")); } catch { /* ignore */ }
  }
}

function startSeasonalRuntime() {
  if (seasonalMounted) return;
  seasonalMounted = true;
  seasonalDisposed = false;
  seasonalLifecycleSeq += 1;
  ensureSeasonalRowTimer();
  ensureSeasonalLocaleSubscription();
  resetSeasonalAssetLifecycle();
  ensureSeasonalCss();
  installGlobalSeasonalBridge();
  // Only the first runtime of this module owns the host-config load; later restarts keep
  // in-memory config and must not race a fresh GET against a just-debounced PUT.
  if (!isSeasonalConfigLoaded()) void loadSeasonalHostConfig();

  syncSeasonalDomMounts();
  if (typeof MutationObserver === "function" && typeof document !== "undefined" && document.body) {
    seasonalDomObserver = new MutationObserver((mutations) => {
      if (seasonalActiveCard && isSeasonalDomConnected(seasonalFrameHost) && Array.isArray(mutations) && mutations.every(isIrrelevantSeasonalMutation)) {
        return;
      }
      scheduleSeasonalDomSync();
    });
    seasonalDomObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  if (typeof setInterval === "function" && !seasonalClockTimer) {
    seasonalClockTimer = setInterval(() => {
      if (!seasonalRowDisabled) refreshSeasonalClock(new Date());
    }, SEASONAL_CLOCK_POLL_MS);
  }
  notifySeasonalBetaExtChanged();
}

function stopSeasonalRuntime() {
  seasonalMounted = false;
  seasonalLifecycleSeq += 1;
  if (seasonalScanRaf && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(seasonalScanRaf);
    seasonalScanRaf = 0;
  }
  if (seasonalClockTimer && typeof clearInterval === "function") {
    clearInterval(seasonalClockTimer);
    seasonalClockTimer = 0;
  }
  if (seasonalDomObserver) {
    try { seasonalDomObserver.disconnect(); } catch { /* ignore */ }
    seasonalDomObserver = null;
  }
  unmountSlot(seasonalFrameHost, seasonalFrameRoot);
  unmountSlot(seasonalOverlayHost, seasonalOverlayRoot);
  sweepStaleSeasonalNodes(
    "[data-pmx-seasonal-frame-host='1'], [data-pmx-seasonal-host='1'], [data-pmx-seasonal-badge-host='1'], .we-pmx-seasonal-composer-badge-anchor, [data-pmx-seasonal-badge='1'], [data-pmx-welcome-topper-host='1']",
    null
  );
  seasonalFrameHost = seasonalFrameRoot = null;
  seasonalOverlayHost = seasonalOverlayRoot = seasonalActiveCard = null;
  uninstallGlobalSeasonalBridge();
  disposeSeasonalAssets();
  removeSeasonalCss();
  notifySeasonalBetaExtChanged();
}

async function probeSeasonalRowState() {
  if (seasonalProbeBusy || typeof apiFetch !== "function" || typeof apiUrl !== "function") return;
  if (typeof document !== "undefined" && document.hidden) return;
  seasonalProbeBusy = true;
  const lifecycleSeq = seasonalLifecycleSeq;
  const wasDisposed = seasonalDisposed;
  try {
    const res = await apiFetch(apiUrl("/seasonal-row-state"));
    if (wasDisposed || seasonalDisposed || lifecycleSeq !== seasonalLifecycleSeq) return;
    if (res && res.ok) {
      seasonalMisses = 0;
      if (seasonalRowDisabled) {
        seasonalRowDisabled = false;
        startSeasonalRuntime();
      }
    } else if (res && res.status === 404) {
      seasonalMisses += 1;
      if (seasonalMisses >= 2 && !seasonalRowDisabled) {
        seasonalRowDisabled = true;
        stopSeasonalRuntime();
      }
    }
  } catch { /* ignore transient host reload */ } finally {
    seasonalProbeBusy = false;
  }
}

function syncSeasonalLayer() {
  if (seasonalDisposed) return;
  ensureSeasonalRowTimer();
  if (seasonalRowDisabled) return;
  // Lightweight row polling stays alive, but disabling the atmosphere tears down the
  // heavyweight runtime (DOM observer, clock interval, React roots, bridge and CSS).
  if (!Boolean(getSeasonalBridgeState().config && getSeasonalBridgeState().config.enabled)) {
    if (seasonalMounted) stopSeasonalRuntime();
    return;
  }
  if (!seasonalMounted) startSeasonalRuntime();
  else scheduleSeasonalDomSync();
}

function disposeSeasonalLayer() {
  seasonalDisposed = true;
  seasonalLifecycleSeq += 1;
  if (seasonalRowTimer && typeof clearInterval === "function") {
    clearInterval(seasonalRowTimer);
    seasonalRowTimer = 0;
  }
  if (seasonalLocaleUnsubscribe) {
    try { seasonalLocaleUnsubscribe(); } catch { /* ignore */ }
    seasonalLocaleUnsubscribe = null;
  }
  stopSeasonalRuntime();
  if (typeof window !== "undefined" && window.__weSeasonalTeardown === disposeSeasonalLayer) {
    try { delete window.__weSeasonalTeardown; } catch { window.__weSeasonalTeardown = undefined; }
  }
}

function ensureSeasonalRowTimer() {
  if (seasonalRowTimer || seasonalDisposed) return;
  if (typeof setInterval !== "function") return;
  seasonalRowTimer = setInterval(() => { void probeSeasonalRowState(); }, SEASONAL_ROW_POLL_MS);
}

if (typeof window !== "undefined") {
  if (typeof window.__weSeasonalTeardown === "function") {
    try { window.__weSeasonalTeardown(); } catch { /* ignore */ }
  }
  window.__weSeasonalTeardown = disposeSeasonalLayer;
}
ensureSeasonalCss();
startSeasonalRuntime();
ensureSeasonalRowTimer();
ensureSeasonalLocaleSubscription();

registerPanelSection("appearance", "seasonal-atmosphere", {
  id: "seasonal-atmosphere",
  subTab: "beta",
  order: 120,
  get title() { return seasonalT("季节与节日氛围"); },
  isActive() {
    return !seasonalRowDisabled && Boolean(getSeasonalBridgeState().config.enabled);
  },
  render(ctx) {
    if (seasonalRowDisabled) return null;
    return React.createElement(SeasonalSettingsCard, { compact: Boolean(ctx && ctx.surface === "sidebar") });
  },
});

registerLayerHooks("seasonal", { sync: syncSeasonalLayer, dispose: disposeSeasonalLayer });

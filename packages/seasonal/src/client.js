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

function parseComposerContextPercent(cardOrSeat) {
  if (typeof document === "undefined") return null;
  const statEl = (cardOrSeat && cardOrSeat.querySelector("[data-composer-stat]"))
    || document.querySelector("[data-composer-seat] [data-composer-stat], [data-composer-stat]");
  if (!statEl) return null;
  const text = String(statEl.textContent || "");
  const m = /(\d{1,3}(?:\.\d+)?)\s*%/.exec(text);
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
}

let seasonalMounted = false;
let seasonalRowDisabled = false;
let seasonalProbeBusy = false;
let seasonalMisses = 0;
let seasonalRowTimer = 0;
let seasonalClockTimer = 0;
let seasonalDomObserver = null;
let seasonalScanRaf = 0;
let seasonalPanelRoot = null;
let seasonalPanelContainer = null;
let seasonalActiveCard = null;
let seasonalFrameHost = null;
let seasonalFrameRoot = null;
let seasonalOverlayHost = null;
let seasonalOverlayRoot = null;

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

  // 1. Floating control panel root on body
  if (!isSeasonalDomConnected(seasonalPanelContainer)) {
    sweepStaleSeasonalNodes("#we-pmx-seasonal-dialog-root", null);
    seasonalPanelContainer = document.createElement("div");
    seasonalPanelContainer.id = "we-pmx-seasonal-dialog-root";
    document.body.appendChild(seasonalPanelContainer);
    seasonalPanelRoot = createReactRootSafe(seasonalPanelContainer);
    if (seasonalPanelRoot) {
      seasonalPanelRoot.render(React.createElement(SeasonalControlPanelDialog, null));
    }
  } else {
    sweepStaleSeasonalNodes("#we-pmx-seasonal-dialog-root", seasonalPanelContainer);
  }

  // 2. Composer card inner frame layer (z-index: 0, below composer buttons) + outer roof/prop layer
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
  if (el.closest("[data-pmx-seasonal-host='1'], [data-pmx-seasonal-frame-host='1'], [data-pmx-mascot-host='1'], #we-pmx-seasonal-dialog-root")) {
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
  resetSeasonalAssetLifecycle();
  ensureSeasonalCss();
  installGlobalSeasonalBridge();
  void loadSeasonalHostConfig();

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
  unmountSlot(seasonalPanelContainer, seasonalPanelRoot);
  sweepStaleSeasonalNodes(
    "[data-pmx-seasonal-frame-host='1'], [data-pmx-seasonal-host='1'], [data-pmx-seasonal-badge-host='1'], .we-pmx-seasonal-composer-badge-anchor, [data-pmx-seasonal-badge='1'], [data-pmx-welcome-topper-host='1'], #we-pmx-seasonal-dialog-root",
    null
  );
  seasonalFrameHost = seasonalFrameRoot = null;
  seasonalOverlayHost = seasonalOverlayRoot = seasonalActiveCard = null;
  seasonalPanelContainer = seasonalPanelRoot = null;
  uninstallGlobalSeasonalBridge();
  disposeSeasonalAssets();
  removeSeasonalCss();
  notifySeasonalBetaExtChanged();
}

async function probeSeasonalRowState() {
  if (seasonalProbeBusy || typeof apiFetch !== "function" || typeof apiUrl !== "function") return;
  if (typeof document !== "undefined" && document.hidden) return;
  seasonalProbeBusy = true;
  try {
    const res = await apiFetch(apiUrl("/seasonal-row-state"));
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
  if (seasonalRowDisabled) return;
  if (!seasonalMounted) startSeasonalRuntime();
  else scheduleSeasonalDomSync();
}

function disposeSeasonalLayer() {
  if (seasonalRowTimer && typeof clearInterval === "function") {
    clearInterval(seasonalRowTimer);
    seasonalRowTimer = 0;
  }
  stopSeasonalRuntime();
  if (typeof window !== "undefined" && window.__weSeasonalTeardown === disposeSeasonalLayer) {
    try { delete window.__weSeasonalTeardown; } catch { window.__weSeasonalTeardown = undefined; }
  }
}

if (typeof window !== "undefined") {
  if (typeof window.__weSeasonalTeardown === "function") {
    try { window.__weSeasonalTeardown(); } catch { /* ignore */ }
  }
  window.__weSeasonalTeardown = disposeSeasonalLayer;
}
ensureSeasonalCss();
startSeasonalRuntime();
if (typeof setInterval === "function") {
  seasonalRowTimer = setInterval(() => { void probeSeasonalRowState(); }, SEASONAL_ROW_POLL_MS);
}

registerPanelSection("appearance", "seasonal-atmosphere", {
  id: "seasonal-atmosphere",
  subTab: "betaExt",
  order: 120,
  get title() { return seasonalT("季节与节气氛围"); },
  isActive() {
    return !seasonalRowDisabled && Boolean(getSeasonalBridgeState().config.enabled);
  },
  render(ctx) {
    if (seasonalRowDisabled) return null;
    return React.createElement(SeasonalSettingsCard, { compact: Boolean(ctx && ctx.surface === "sidebar") });
  },
});

registerLayerHooks("seasonal", { sync: syncSeasonalLayer, dispose: disposeSeasonalLayer });

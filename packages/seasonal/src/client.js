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
  registerPanelSection, registerExtensionModule, registerLayerHooks,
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

function findWelcomeBrandTarget() {
  if (typeof document === "undefined") return null;
  return document.querySelector(
    "[data-welcome-brand], [data-welcome-hero] [data-brand-logo], [data-slot='conversation.welcome'] svg"
  );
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
let seasonalActiveDock = null;
let seasonalActiveWelcome = null;
let seasonalOverlayHost = null;
let seasonalOverlayRoot = null;
let seasonalBadgeHost = null;
let seasonalBadgeRoot = null;
let seasonalWelcomeHost = null;
let seasonalWelcomeRoot = null;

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

function syncSeasonalDomMounts() {
  if (!seasonalMounted || seasonalRowDisabled || typeof document === "undefined" || !document.body) return;

  // 1. Floating control panel root on body
  if (!isSeasonalDomConnected(seasonalPanelContainer)) {
    seasonalPanelContainer = document.createElement("div");
    seasonalPanelContainer.id = "we-pmx-seasonal-dialog-root";
    document.body.appendChild(seasonalPanelContainer);
    seasonalPanelRoot = createReactRootSafe(seasonalPanelContainer);
  }
  if (seasonalPanelRoot) {
    seasonalPanelRoot.render(React.createElement(SeasonalControlPanelDialog, null));
  }

  // 2. Composer card roof & frame overlay
  const seat = document.querySelector("[data-composer-seat]");
  const card = (seat && seat.querySelector("[data-composer-card]")) || document.querySelector("[data-composer-card]");
  if (card && (typeof card.isConnected !== "boolean" || card.isConnected)) {
    if (seasonalActiveCard !== card || !isSeasonalDomConnected(seasonalOverlayHost)) {
      unmountSlot(seasonalOverlayHost, seasonalOverlayRoot);
      seasonalActiveCard = card;
      if (typeof getComputedStyle === "function" && getComputedStyle(card).position === "static") {
        card.style.position = "relative";
      }
      seasonalOverlayHost = document.createElement("div");
      seasonalOverlayHost.className = "we-pmx-seasonal-host-overlay";
      seasonalOverlayHost.setAttribute("data-pmx-seasonal-host", "1");
      card.appendChild(seasonalOverlayHost);
      seasonalOverlayRoot = createReactRootSafe(seasonalOverlayHost);
    }
    if (seasonalOverlayRoot) {
      seasonalOverlayRoot.render(
        React.createElement(React.Fragment, null,
          React.createElement(ComposerSeasonalFrameOverlay, { layer: "all" }),
          React.createElement(ComposerSeasonalPropStage, null)
        )
      );
    }
  } else if (seasonalOverlayHost) {
    unmountSlot(seasonalOverlayHost, seasonalOverlayRoot);
    seasonalOverlayHost = null;
    seasonalOverlayRoot = null;
    seasonalActiveCard = null;
  }

  // 3. Context usage percentage live scrape
  publishActiveContextPercent(parseComposerContextPercent(seat || card));

  // 4. Bottom dock seasonal status badge
  const dock = (seat && seat.querySelector("[data-composer-dock]")) || document.querySelector("[data-composer-dock]");
  if (dock && (typeof dock.isConnected !== "boolean" || dock.isConnected)) {
    if (seasonalActiveDock !== dock || !isSeasonalDomConnected(seasonalBadgeHost)) {
      unmountSlot(seasonalBadgeHost, seasonalBadgeRoot);
      seasonalActiveDock = dock;
      seasonalBadgeHost = document.createElement("span");
      seasonalBadgeHost.setAttribute("data-pmx-seasonal-badge-host", "1");
      dock.appendChild(seasonalBadgeHost);
      seasonalBadgeRoot = createReactRootSafe(seasonalBadgeHost);
    }
    if (seasonalBadgeRoot) {
      seasonalBadgeRoot.render(React.createElement(SeasonalStatusBarBadge, null));
    }
  } else if (seasonalBadgeHost) {
    unmountSlot(seasonalBadgeHost, seasonalBadgeRoot);
    seasonalBadgeHost = null;
    seasonalBadgeRoot = null;
    seasonalActiveDock = null;
  }

  // 5. Welcome hero topper
  const welcomeLogo = findWelcomeBrandTarget();
  const welcomeParent = welcomeLogo && welcomeLogo.parentElement;
  if (welcomeParent && (typeof welcomeParent.isConnected !== "boolean" || welcomeParent.isConnected)) {
    if (seasonalActiveWelcome !== welcomeParent || !isSeasonalDomConnected(seasonalWelcomeHost)) {
      unmountSlot(seasonalWelcomeHost, seasonalWelcomeRoot);
      seasonalActiveWelcome = welcomeParent;
      seasonalWelcomeHost = document.createElement("div");
      seasonalWelcomeHost.setAttribute("data-pmx-welcome-topper-host", "1");
      welcomeParent.insertBefore(seasonalWelcomeHost, welcomeLogo);
      seasonalWelcomeRoot = createReactRootSafe(seasonalWelcomeHost);
    }
    if (seasonalWelcomeRoot) {
      seasonalWelcomeRoot.render(React.createElement(SeasonalWelcomeTopper, { brandKey: "dsh" }));
    }
  } else if (seasonalWelcomeHost) {
    unmountSlot(seasonalWelcomeHost, seasonalWelcomeRoot);
    seasonalWelcomeHost = null;
    seasonalWelcomeRoot = null;
    seasonalActiveWelcome = null;
  }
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

function startSeasonalRuntime() {
  if (seasonalMounted) return;
  seasonalMounted = true;
  resetSeasonalAssetLifecycle();
  ensureSeasonalCss();
  installGlobalSeasonalBridge();
  void loadSeasonalHostConfig();

  syncSeasonalDomMounts();
  if (typeof MutationObserver === "function" && typeof document !== "undefined" && document.body) {
    seasonalDomObserver = new MutationObserver(() => scheduleSeasonalDomSync());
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
  unmountSlot(seasonalOverlayHost, seasonalOverlayRoot);
  unmountSlot(seasonalBadgeHost, seasonalBadgeRoot);
  unmountSlot(seasonalWelcomeHost, seasonalWelcomeRoot);
  unmountSlot(seasonalPanelContainer, seasonalPanelRoot);
  seasonalOverlayHost = seasonalOverlayRoot = seasonalActiveCard = null;
  seasonalBadgeHost = seasonalBadgeRoot = seasonalActiveDock = null;
  seasonalWelcomeHost = seasonalWelcomeRoot = seasonalActiveWelcome = null;
  seasonalPanelContainer = seasonalPanelRoot = null;
  uninstallGlobalSeasonalBridge();
  disposeSeasonalAssets();
  removeSeasonalCss();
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
}

ensureSeasonalCss();
startSeasonalRuntime();
if (typeof setInterval === "function") {
  seasonalRowTimer = setInterval(() => { void probeSeasonalRowState(); }, SEASONAL_ROW_POLL_MS);
}

registerPanelSection("appearance", "seasonal-atmosphere", {
  id: "seasonal-atmosphere",
  order: 120,
  get title() { return seasonalT("季节与节气氛围"); },
  render() {
    if (seasonalRowDisabled) return null;
    return renderSeasonalSettingsCard();
  },
});

registerExtensionModule("seasonal", SEASONAL_EXTENSION_MODULE);
registerLayerHooks("seasonal", { sync: syncSeasonalLayer, dispose: disposeSeasonalLayer });

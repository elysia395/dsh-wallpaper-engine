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
let seasonalActiveSidebarAnchor = null;
let seasonalActiveWelcome = null;
let seasonalFrameHost = null;
let seasonalFrameRoot = null;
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

function sweepStaleSeasonalNodes(selectors, exceptEl) {
  if (typeof document === "undefined") return;
  const list = document.querySelectorAll(selectors);
  for (const el of list) {
    if (exceptEl && el === exceptEl) continue;
    try { el.remove(); } catch { /* ignore */ }
  }
}

function findSidebarSettingsAnchor() {
  if (typeof document === "undefined") return null;
  const sidebar = document.querySelector("[data-slot='sidebar']");
  if (!sidebar) return null;
  const settingsSlot = sidebar.querySelector("[data-slot='sidebar.settings']");
  if (settingsSlot) {
    const area = settingsSlot.closest("[class*='settingsArea']") || settingsSlot.parentElement;
    if (area && area.parentElement) return area;
  }
  const settingsBtn = sidebar.querySelector(
    "button[aria-label*='设置'], button[aria-label*='Settings' i], button[title*='设置'], button[title*='Settings' i]"
  );
  if (settingsBtn) {
    const area = settingsBtn.closest("[class*='settingsArea'], [class*='footArea'] > div") || settingsBtn.parentElement;
    if (area && area.parentElement) return area;
  }
  return null;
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
  } else {
    sweepStaleSeasonalNodes("#we-pmx-seasonal-dialog-root", seasonalPanelContainer);
  }
  if (seasonalPanelRoot) {
    seasonalPanelRoot.render(React.createElement(SeasonalControlPanelDialog, null));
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
    } else {
      sweepStaleSeasonalNodes("[data-pmx-seasonal-frame-host='1']", seasonalFrameHost);
      sweepStaleSeasonalNodes("[data-pmx-seasonal-host='1']", seasonalOverlayHost);
    }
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
  } else if (seasonalFrameHost || seasonalOverlayHost) {
    unmountSlot(seasonalFrameHost, seasonalFrameRoot);
    unmountSlot(seasonalOverlayHost, seasonalOverlayRoot);
    sweepStaleSeasonalNodes("[data-pmx-seasonal-frame-host='1'], [data-pmx-seasonal-host='1']", null);
    seasonalFrameHost = seasonalFrameRoot = null;
    seasonalOverlayHost = seasonalOverlayRoot = null;
    seasonalActiveCard = null;
  }

  // 3. Context usage percentage live scrape
  publishActiveContextPercent(parseComposerContextPercent(seat || card));

  // 4. Left sidebar bottom settings-button-top seasonal status pill (sibling above settingsArea, strict click isolation)
  const sidebarAnchor = findSidebarSettingsAnchor();
  if (sidebarAnchor && isSeasonalParentAlive(sidebarAnchor.parentElement)) {
    if (seasonalActiveSidebarAnchor !== sidebarAnchor || !isSeasonalDomConnected(seasonalBadgeHost)) {
      unmountSlot(seasonalBadgeHost, seasonalBadgeRoot);
      sweepStaleSeasonalNodes("[data-pmx-seasonal-badge-host='1']", null);
      seasonalActiveSidebarAnchor = sidebarAnchor;
      seasonalBadgeHost = document.createElement("div");
      seasonalBadgeHost.className = "we-pmx-seasonal-sidebar-badge-row";
      seasonalBadgeHost.setAttribute("data-pmx-seasonal-badge-host", "1");
      sidebarAnchor.parentElement.insertBefore(seasonalBadgeHost, sidebarAnchor);
      seasonalBadgeRoot = createReactRootSafe(seasonalBadgeHost);
    } else {
      sweepStaleSeasonalNodes("[data-pmx-seasonal-badge-host='1']", seasonalBadgeHost);
    }
    if (seasonalBadgeRoot) {
      seasonalBadgeRoot.render(React.createElement(SeasonalStatusBarBadge, null));
    }
  } else if (seasonalBadgeHost) {
    unmountSlot(seasonalBadgeHost, seasonalBadgeRoot);
    sweepStaleSeasonalNodes("[data-pmx-seasonal-badge-host='1']", null);
    seasonalBadgeHost = seasonalBadgeRoot = null;
    seasonalActiveSidebarAnchor = null;
  }

  // 5. Welcome hero topper
  const welcomeLogo = findWelcomeBrandTarget();
  const welcomeParent = welcomeLogo && welcomeLogo.parentElement;
  if (welcomeParent && (typeof welcomeParent.isConnected !== "boolean" || welcomeParent.isConnected)) {
    if (seasonalActiveWelcome !== welcomeParent || !isSeasonalDomConnected(seasonalWelcomeHost)) {
      unmountSlot(seasonalWelcomeHost, seasonalWelcomeRoot);
      sweepStaleSeasonalNodes("[data-pmx-welcome-topper-host='1']", null);
      seasonalActiveWelcome = welcomeParent;
      seasonalWelcomeHost = document.createElement("div");
      seasonalWelcomeHost.setAttribute("data-pmx-welcome-topper-host", "1");
      welcomeParent.insertBefore(seasonalWelcomeHost, welcomeLogo);
      seasonalWelcomeRoot = createReactRootSafe(seasonalWelcomeHost);
    } else {
      sweepStaleSeasonalNodes("[data-pmx-welcome-topper-host='1']", seasonalWelcomeHost);
    }
    if (seasonalWelcomeRoot) {
      seasonalWelcomeRoot.render(React.createElement(SeasonalWelcomeTopper, { brandKey: "dsh" }));
    }
  } else if (seasonalWelcomeHost) {
    unmountSlot(seasonalWelcomeHost, seasonalWelcomeRoot);
    sweepStaleSeasonalNodes("[data-pmx-welcome-topper-host='1']", null);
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
  unmountSlot(seasonalFrameHost, seasonalFrameRoot);
  unmountSlot(seasonalOverlayHost, seasonalOverlayRoot);
  unmountSlot(seasonalBadgeHost, seasonalBadgeRoot);
  unmountSlot(seasonalWelcomeHost, seasonalWelcomeRoot);
  unmountSlot(seasonalPanelContainer, seasonalPanelRoot);
  sweepStaleSeasonalNodes(
    "[data-pmx-seasonal-frame-host='1'], [data-pmx-seasonal-host='1'], [data-pmx-seasonal-badge-host='1'], [data-pmx-welcome-topper-host='1'], #we-pmx-seasonal-dialog-root",
    null
  );
  seasonalFrameHost = seasonalFrameRoot = null;
  seasonalOverlayHost = seasonalOverlayRoot = seasonalActiveCard = null;
  seasonalBadgeHost = seasonalBadgeRoot = seasonalActiveSidebarAnchor = null;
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
  order: 120,
  get title() { return seasonalT("季节与节气氛围"); },
  render() {
    if (seasonalRowDisabled) return null;
    return React.createElement(SeasonalSettingsCard, null);
  },
});

registerExtensionModule("seasonal", SEASONAL_EXTENSION_MODULE);
registerLayerHooks("seasonal", { sync: syncSeasonalLayer, dispose: disposeSeasonalLayer });

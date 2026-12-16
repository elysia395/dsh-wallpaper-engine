/**
 * packages/composer-mascots/src/client.js —— 「屋檐像素灵宠」子包浏览器半边入口（ADR-0014）。
 *
 * 严格零跨包 import：仅向主包消费显式键集；与 `packages/seasonal` 之间完全依靠
 * `window.__prismuxSeasonalSceneBridge` 与 CustomEvent 运行时协作。
 */

const MASCOTS_HOST_REQUIRED = [];
for (const key of MASCOTS_HOST_REQUIRED) {
  if (!(key in host)) {
    throw new Error('[wallpaper-engine-composer-mascots] missing host bridge key: ' + key);
  }
}
const {
  React, ReactDOM, ReactDOMClient,
  apiUrl, apiFetch,
  weLocaleId, weOnLocaleChange,
  switchRow,
  registerPanelSection, registerLayerHooks,
  ABOUT_REPO_URL,
} = host;

const MASCOTS_STYLE_TAG = "dsh-wallpaper-engine/composer-mascots";
const MASCOTS_ROW_POLL_MS = 3000;

function ensureMascotsCss() {
  if (typeof document === "undefined") return null;
  let tag = document.querySelector("style[data-plugin-css=" + JSON.stringify(MASCOTS_STYLE_TAG) + "]");
  if (!tag) {
    tag = document.createElement("style");
    tag.dataset.plugin = "dsh-wallpaper-engine";
    tag.dataset.pluginCss = MASCOTS_STYLE_TAG;
    (document.head || document.documentElement).appendChild(tag);
  }
  if (tag.textContent !== CSS_COMPOSER_MASCOTS) tag.textContent = CSS_COMPOSER_MASCOTS;
  return tag;
}

function removeMascotsCss() {
  if (typeof document === "undefined") return;
  const tag = document.querySelector("style[data-plugin-css=" + JSON.stringify(MASCOTS_STYLE_TAG) + "]");
  if (tag) tag.remove();
}

function createMascotReactRootSafe(container) {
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

function unmountMascotSlot(hostEl, rootObj) {
  if (rootObj) {
    try { rootObj.unmount(); } catch { /* ignore */ }
  }
  if (hostEl && hostEl.parentNode) {
    try { hostEl.parentNode.removeChild(hostEl); } catch { /* ignore */ }
  }
}

function readComposerLiveSignals(seat, card) {
  if (typeof document === "undefined") {
    return { selectedModel: null, isWorking: false, isWaiting: false, hasTopDrawerOverlap: false, promptLength: 0, promptActive: false };
  }
  const scope = seat || card || document;
  const modelBtn = scope.querySelector("[data-model-selector], [data-composer-model], button[aria-haspopup='listbox'], button[aria-haspopup='menu']");
  const selectedModel = modelBtn ? String(modelBtn.getAttribute("data-model-id") || modelBtn.textContent || "").trim() : null;
  const runningEl = document.querySelector("[data-chat-running='1'], [data-composer-running='1'], [data-testid='stop-button'], button[aria-label*='Stop'], button[aria-label*='\u505c\u6b62']");
  const waitingEl = document.querySelector("[data-chat-waiting='1'], [data-permission-prompt='1']");
  const openDrawer = document.querySelector(".we-repo-panel.is-open, [data-we-sidebar='open']");
  const inputEl = scope.querySelector("textarea, [data-composer-input], [contenteditable='true']");
  const rawVal = inputEl ? String("value" in inputEl ? inputEl.value : inputEl.textContent || "") : "";
  const activeFocused = Boolean(inputEl && document.activeElement === inputEl);
  return {
    selectedModel: selectedModel || null,
    isWorking: Boolean(runningEl),
    isWaiting: Boolean(waitingEl),
    hasTopDrawerOverlap: Boolean(openDrawer),
    promptLength: rawVal.length,
    promptActive: activeFocused || rawVal.length > 0,
  };
}

let mascotsMounted = false;
let mascotsRowDisabled = false;
let mascotsProbeBusy = false;
let mascotsMisses = 0;
let mascotsRowTimer = 0;
let mascotsDomObserver = null;
let mascotsScanRaf = 0;
let mascotsActiveCard = null;
let mascotsOverlayHost = null;
let mascotsOverlayRoot = null;
let mascotsBoundInput = null;
let mascotsInputListener = null;

function detachMascotInputListener() {
  if (mascotsBoundInput && mascotsInputListener) {
    try {
      mascotsBoundInput.removeEventListener("input", mascotsInputListener);
      mascotsBoundInput.removeEventListener("focus", mascotsInputListener);
      mascotsBoundInput.removeEventListener("blur", mascotsInputListener);
    } catch { /* ignore */ }
  }
  mascotsBoundInput = null;
  mascotsInputListener = null;
}

function isMascotDomConnected(el) {
  if (!el) return false;
  if (typeof el.isConnected === "boolean") return el.isConnected;
  return Boolean(el.parentNode) || true;
}

function sweepStaleMascotHosts(exceptEl) {
  if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
  const stale = document.querySelectorAll("[data-pmx-mascot-host='1']");
  for (const el of stale) {
    if (exceptEl && el === exceptEl) continue;
    try { el.remove(); } catch { /* ignore */ }
  }
}

function syncMascotsDomMounts() {
  if (!mascotsMounted || mascotsRowDisabled || typeof document === "undefined" || !document.body) return;
  const seat = document.querySelector("[data-composer-seat]");
  const card = (seat && seat.querySelector("[data-composer-card]")) || document.querySelector("[data-composer-card]");
  if (card && (typeof card.isConnected !== "boolean" || card.isConnected)) {
    if (mascotsActiveCard !== card || !isMascotDomConnected(mascotsOverlayHost)) {
      unmountMascotSlot(mascotsOverlayHost, mascotsOverlayRoot);
      sweepStaleMascotHosts(null);
      mascotsActiveCard = card;
      if (typeof getComputedStyle === "function" && getComputedStyle(card).position === "static") {
        card.style.position = "relative";
      }
      mascotsOverlayHost = document.createElement("div");
      mascotsOverlayHost.className = "we-pmx-mascot-host-overlay";
      mascotsOverlayHost.setAttribute("data-pmx-mascot-host", "1");
      card.appendChild(mascotsOverlayHost);
      mascotsOverlayRoot = createMascotReactRootSafe(mascotsOverlayHost);
    } else {
      sweepStaleMascotHosts(mascotsOverlayHost);
    }
    const inputEl = (seat || card).querySelector("textarea, [data-composer-input], [contenteditable='true']");
    if (inputEl !== mascotsBoundInput) {
      detachMascotInputListener();
      if (inputEl) {
        mascotsBoundInput = inputEl;
        mascotsInputListener = () => scheduleMascotsDomSync();
        inputEl.addEventListener("input", mascotsInputListener);
        inputEl.addEventListener("focus", mascotsInputListener);
        inputEl.addEventListener("blur", mascotsInputListener);
      }
    }
    if (mascotsOverlayRoot) {
      const live = readComposerLiveSignals(seat, card);
      mascotsOverlayRoot.render(React.createElement(ComposerMascotRoofStage, {
        selectedModel: live.selectedModel,
        isWorking: live.isWorking,
        isWaiting: live.isWaiting,
        hasTopDrawerOverlap: live.hasTopDrawerOverlap,
        promptLength: live.promptLength,
        promptActive: live.promptActive,
        hidden: false,
      }));
    }
  } else if (mascotsOverlayHost) {
    detachMascotInputListener();
    unmountMascotSlot(mascotsOverlayHost, mascotsOverlayRoot);
    mascotsOverlayHost = null;
    mascotsOverlayRoot = null;
    mascotsActiveCard = null;
  }
}

function scheduleMascotsDomSync() {
  if (!mascotsMounted || mascotsRowDisabled || mascotsScanRaf) return;
  if (typeof requestAnimationFrame === "function") {
    mascotsScanRaf = requestAnimationFrame(() => {
      mascotsScanRaf = 0;
      syncMascotsDomMounts();
    });
  } else {
    syncMascotsDomMounts();
  }
}

function notifyMascotBetaExtChanged() {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    try { window.dispatchEvent(new CustomEvent("we-beta-ext-state-changed")); } catch { /* ignore */ }
  }
}

function startMascotsRuntime() {
  if (mascotsMounted) return;
  mascotsMounted = true;
  resetMascotAtlasLifecycle();
  ensureMascotsCss();
  void loadMascotManifestAndConfig();

  syncMascotsDomMounts();
  if (typeof MutationObserver === "function" && typeof document !== "undefined" && document.body) {
    mascotsDomObserver = new MutationObserver(() => scheduleMascotsDomSync());
    mascotsDomObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "data-chat-running", "data-composer-running"],
    });
  }
  notifyMascotBetaExtChanged();
}

function stopMascotsRuntime() {
  mascotsMounted = false;
  if (mascotsScanRaf && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(mascotsScanRaf);
    mascotsScanRaf = 0;
  }
  if (mascotsDomObserver) {
    try { mascotsDomObserver.disconnect(); } catch { /* ignore */ }
    mascotsDomObserver = null;
  }
  detachMascotInputListener();
  unmountMascotSlot(mascotsOverlayHost, mascotsOverlayRoot);
  sweepStaleMascotHosts(null);
  mascotsOverlayHost = mascotsOverlayRoot = mascotsActiveCard = null;
  disposeMascotAtlasAssets();
  removeMascotsCss();
  notifyMascotBetaExtChanged();
}

async function probeMascotsRowState() {
  if (mascotsProbeBusy || typeof apiFetch !== "function" || typeof apiUrl !== "function") return;
  if (typeof document !== "undefined" && document.hidden) return;
  mascotsProbeBusy = true;
  try {
    const res = await apiFetch(apiUrl("/composer-mascots-row-state"));
    if (res && res.ok) {
      mascotsMisses = 0;
      if (mascotsRowDisabled) {
        mascotsRowDisabled = false;
        startMascotsRuntime();
      }
    } else if (res && res.status === 404) {
      mascotsMisses += 1;
      if (mascotsMisses >= 2 && !mascotsRowDisabled) {
        mascotsRowDisabled = true;
        stopMascotsRuntime();
      }
    }
  } catch { /* ignore transient reload */ } finally {
    mascotsProbeBusy = false;
  }
}

function syncMascotsLayer() {
  if (mascotsRowDisabled) return;
  if (!mascotsMounted) startMascotsRuntime();
  else scheduleMascotsDomSync();
}

function disposeMascotsLayer() {
  if (mascotsRowTimer && typeof clearInterval === "function") {
    clearInterval(mascotsRowTimer);
    mascotsRowTimer = 0;
  }
  stopMascotsRuntime();
  if (typeof window !== "undefined" && window.__weMascotsTeardown === disposeMascotsLayer) {
    try { delete window.__weMascotsTeardown; } catch { window.__weMascotsTeardown = undefined; }
  }
}

if (typeof window !== "undefined") {
  if (typeof window.__weMascotsTeardown === "function") {
    try { window.__weMascotsTeardown(); } catch { /* ignore */ }
  }
  window.__weMascotsTeardown = disposeMascotsLayer;
}
ensureMascotsCss();
startMascotsRuntime();
if (typeof setInterval === "function") {
  mascotsRowTimer = setInterval(() => { void probeMascotsRowState(); }, MASCOTS_ROW_POLL_MS);
}

registerPanelSection("appearance", "composer-mascots", {
  id: "composer-mascots",
  subTab: "betaExt",
  order: 115,
  get title() { return mascotT("屋檐像素灵宠"); },
  isActive() {
    return !mascotsRowDisabled && Boolean(getMascotStoreSnapshot().config.enabled);
  },
  render() {
    if (mascotsRowDisabled) return null;
    return React.createElement(MascotsSettingsCard, null);
  },
});

registerLayerHooks("composer-mascots", { sync: syncMascotsLayer, dispose: disposeMascotsLayer });

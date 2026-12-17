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
  wallSidebarOpenTab,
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

function readComposerModelCandidate(scope) {
  if (!scope) return { selectedModel: null, canonicalHarnessId: null };
  let modelId = null;
  let providerId = null;
  let labelText = null;
  let ariaText = null;
  if (typeof scope.querySelectorAll === "function") {
    const dshNodes = scope.querySelectorAll("[data-model-id], [data-provider-id]");
    for (const el of dshNodes) {
      if (el && typeof el.closest === "function" && el.closest("[data-model-menu]")) continue;
      const mAttr = el.getAttribute("data-model-id");
      const pAttr = el.getAttribute("data-provider-id");
      const txt = el.textContent ? String(el.textContent).trim() : "";
      if (mAttr || pAttr) {
        modelId = mAttr ? String(mAttr).trim() : null;
        providerId = pAttr ? String(pAttr).trim() : null;
        labelText = txt || null;
        break;
      }
    }
  }
  if (!modelId && !labelText && typeof scope.querySelector === "function") {
    const pickerLabel = scope.querySelector("[data-chat-provider-model-picker-label], [data-chat-provider-model-picker]");
    if (pickerLabel) {
      modelId = pickerLabel.getAttribute("data-model-id") ? String(pickerLabel.getAttribute("data-model-id")).trim() : null;
      providerId = pickerLabel.getAttribute("data-provider-id") ? String(pickerLabel.getAttribute("data-provider-id")).trim() : null;
      labelText = pickerLabel.textContent ? String(pickerLabel.textContent).trim() : null;
      ariaText = pickerLabel.getAttribute("aria-label") || pickerLabel.getAttribute("title") || null;
    }
  }
  if (!modelId && !labelText && !ariaText && typeof scope.querySelector === "function") {
    const fallbackBtn = scope.querySelector("[data-model-selector], [data-composer-model], button[aria-haspopup='listbox'], button[aria-haspopup='menu']");
    if (fallbackBtn) {
      modelId = fallbackBtn.getAttribute("data-model-id") ? String(fallbackBtn.getAttribute("data-model-id")).trim() : null;
      providerId = fallbackBtn.getAttribute("data-provider-id") ? String(fallbackBtn.getAttribute("data-provider-id")).trim() : null;
      labelText = fallbackBtn.textContent ? String(fallbackBtn.textContent).trim() : null;
      ariaText = fallbackBtn.getAttribute("aria-label") || fallbackBtn.getAttribute("title") || null;
    }
  }
  const candidates = [modelId, labelText, ariaText, providerId].filter(Boolean);
  let matchedModel = null;
  for (const cand of candidates) {
    if (typeof resolveMascotIdFromModel === "function" && resolveMascotIdFromModel(cand)) {
      matchedModel = cand;
      break;
    }
  }
  return {
    selectedModel: matchedModel || modelId || labelText || ariaText || null,
    canonicalHarnessId: providerId || null,
  };
}

function readComposerLiveSignals(seat, card) {
  if (typeof document === "undefined") {
    return { selectedModel: null, canonicalHarnessId: null, isWorking: false, isWaiting: false, hasTopDrawerOverlap: false, promptLength: 0, promptActive: false };
  }
  const scope = seat || card || document;
  const modelInfo = readComposerModelCandidate(scope);
  const runningEl = document.querySelector("[data-chat-running]:not([data-chat-running='0']):not([data-chat-running='false']), [data-composer-running='1'], [data-composer-running='true'], [data-testid='stop-button'], button[aria-label*='Stop'], button[aria-label*='\u505c\u6b62']");
  // 当前 DSH 把「等用户处理」的界面标在真实挂载点上：审批、计划审阅、追问。旧版
  // data-chat-waiting / data-permission-prompt 在现行宿主并不存在，只留作兼容兜底。
  const waitingEl = document.querySelector("[data-approval-key], [data-plan-review-key], [data-question-key], [data-chat-waiting]:not([data-chat-waiting='0']):not([data-chat-waiting='false']), [data-permission-prompt]:not([data-permission-prompt='0']):not([data-permission-prompt='false'])");
  const openDrawer = document.querySelector(".we-repo-panel--open, .we-repo-panel.is-open, [data-we-sidebar='open']");
  const inputEl = scope.querySelector("textarea, [data-composer-input], [contenteditable='true']");
  const rawVal = inputEl ? String("value" in inputEl ? inputEl.value : inputEl.textContent || "") : "";
  const activeFocused = Boolean(inputEl && document.activeElement === inputEl);
  return {
    selectedModel: modelInfo.selectedModel,
    canonicalHarnessId: modelInfo.canonicalHarnessId,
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
let mascotsLastRenderProps = null;
let mascotsDisposed = false;
let mascotsStoreSubscriptionCleanup = null;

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
      mascotsLastRenderProps = null;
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
      const prev = mascotsLastRenderProps;
      const changed = !prev
        || prev.selectedModel !== live.selectedModel
        || prev.canonicalHarnessId !== live.canonicalHarnessId
        || prev.isWorking !== live.isWorking
        || prev.isWaiting !== live.isWaiting
        || prev.hasTopDrawerOverlap !== live.hasTopDrawerOverlap
        || prev.promptLength !== live.promptLength
        || prev.promptActive !== live.promptActive;
      if (changed) {
        mascotsLastRenderProps = live;
        mascotsOverlayRoot.render(React.createElement(ComposerMascotRoofStage, {
          selectedModel: live.selectedModel,
          canonicalHarnessId: live.canonicalHarnessId,
          isWorking: live.isWorking,
          isWaiting: live.isWaiting,
          hasTopDrawerOverlap: live.hasTopDrawerOverlap,
          promptLength: live.promptLength,
          promptActive: live.promptActive,
          hidden: false,
        }));
      }
    }
  } else if (mascotsOverlayHost) {
    detachMascotInputListener();
    unmountMascotSlot(mascotsOverlayHost, mascotsOverlayRoot);
    mascotsOverlayHost = null;
    mascotsOverlayRoot = null;
    mascotsActiveCard = null;
    mascotsLastRenderProps = null;
  }
}

function isIrrelevantMascotMutation(mutation) {
  const target = mutation && mutation.target;
  const el = target && target.nodeType === 1 ? target : target && target.parentElement;
  if (!el || typeof el.closest !== "function") return false;
  if (el.closest("[data-pmx-mascot-host='1'], [data-pmx-seasonal-host='1'], [data-pmx-seasonal-frame-host='1']")) {
    return true;
  }
  if (el.closest("[data-chat-flow]") && !el.closest("[data-composer-seat]")) {
    return true;
  }
  if (mutation.type === "characterData" && !el.closest("[data-composer-seat], [data-composer-card]")) {
    return true;
  }
  return false;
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

function isMascotConfigEnabled() {
  const snapshot = getMascotStoreSnapshot();
  return Boolean(snapshot && snapshot.config && snapshot.config.enabled);
}

function ensureMascotsRowTimer() {
  if (mascotsDisposed || mascotsRowTimer || typeof setInterval !== "function") return;
  mascotsRowTimer = setInterval(() => { void probeMascotsRowState(); }, MASCOTS_ROW_POLL_MS);
}

function clearMascotsRowTimer() {
  if (mascotsRowTimer && typeof clearInterval === "function") {
    try { clearInterval(mascotsRowTimer); } catch { /* ignore */ }
  }
  mascotsRowTimer = 0;
}

function startMascotsRuntime() {
  if (mascotsDisposed || mascotsRowDisabled || mascotsMounted) return;
  ensureMascotsRowTimer();
  kickMascotStoreLoad();
  const snapshot = getMascotStoreSnapshot();
  if (!snapshot || !snapshot.ready || !snapshot.config || !snapshot.config.enabled) return;
  mascotsMounted = true;
  resetMascotAtlasLifecycle();
  ensureMascotsCss();
  syncMascotsDomMounts();
  if (typeof MutationObserver === "function" && typeof document !== "undefined" && document.body) {
    mascotsDomObserver = new MutationObserver((mutations) => {
      if (mascotsActiveCard && isMascotDomConnected(mascotsOverlayHost) && Array.isArray(mutations) && mutations.every(isIrrelevantMascotMutation)) {
        return;
      }
      scheduleMascotsDomSync();
    });
    mascotsDomObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "data-chat-running", "data-composer-running", "data-approval-key", "data-plan-review-key", "data-question-key", "data-chat-waiting", "data-permission-prompt", "data-model-id", "data-provider-id"],
    });
  }
  notifyMascotBetaExtChanged();
}

function stopMascotsRuntime() {
  const wasMounted = mascotsMounted;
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
  mascotsOverlayHost = mascotsOverlayRoot = mascotsActiveCard = mascotsLastRenderProps = null;
  disposeMascotAtlasAssets();
  removeMascotsCss();
  if (wasMounted) notifyMascotBetaExtChanged();
}

function syncMascotsRuntimeWithConfig() {
  if (mascotsDisposed) return;
  ensureMascotsRowTimer();
  if (mascotsRowDisabled) {
    if (mascotsMounted) stopMascotsRuntime();
    return;
  }
  const snapshot = getMascotStoreSnapshot();
  if (snapshot && snapshot.ready && snapshot.config && snapshot.config.enabled) {
    startMascotsRuntime();
  } else if (mascotsMounted) {
    stopMascotsRuntime();
  }
}

async function probeMascotsRowState() {
  if (mascotsDisposed || mascotsProbeBusy || typeof apiFetch !== "function" || typeof apiUrl !== "function") return;
  if (typeof document !== "undefined" && document.hidden) return;
  mascotsProbeBusy = true;
  try {
    const res = await apiFetch(apiUrl("/composer-mascots-row-state"));
    if (mascotsDisposed) return;
    if (res && res.ok) {
      mascotsMisses = 0;
      if (mascotsRowDisabled) mascotsRowDisabled = false;
      ensureMascotsRowTimer();
      kickMascotStoreLoad();
      syncMascotsRuntimeWithConfig();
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
  if (mascotsDisposed) return;
  syncMascotsRuntimeWithConfig();
  if (mascotsMounted) scheduleMascotsDomSync();
}

function disposeMascotsLayer() {
  if (mascotsDisposed) return;
  mascotsDisposed = true;
  clearMascotsRowTimer();
  if (mascotsStoreSubscriptionCleanup) {
    try { mascotsStoreSubscriptionCleanup(); } catch { /* ignore */ }
    mascotsStoreSubscriptionCleanup = null;
  }
  stopMascotsRuntime();
  if (typeof disposeMascotStore === "function") disposeMascotStore();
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
mascotsStoreSubscriptionCleanup = subscribeMascotStore(() => { syncMascotsRuntimeWithConfig(); });
ensureMascotsRowTimer();
kickMascotStoreLoad();
syncMascotsRuntimeWithConfig();

registerPanelSection("appearance", "composer-mascots", {
  id: "composer-mascots",
  subTab: "beta",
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

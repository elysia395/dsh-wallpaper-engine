/**
 * packages/composer-mascots/src/mascots/store.js
 *
 * 1) 伴宠配置 & 目录单一内存 Store，经 `/composer-mascots/manifest` 与 `/composer-mascots/config` 持久化
 * 2) 纯运行时全局交换适配器：零静态 import 订阅 `window.__prismuxSeasonalSceneBridge`
 */

const VALID_MASCOT_SIZES = [48, 64, 80];
const MASCOT_LOCAL_OVERRIDE_KEY = "dsh-we:composer-mascot:override-harness";

const DEFAULT_MASCOT_CONFIG = {
  enabled: true,
  mode: "peek-first",
  sizePx: 64,
  positionXRatio: MASCOT_DEFAULT_POSITION_RATIO,
  overrideHarnessId: null,
  seasonalInteractionEnabled: true,
};

function readLocalOverrideHarnessId() {
  if (typeof window === "undefined") return null;
  try {
    return normalizeMascotOverrideHarnessId(window.localStorage.getItem(MASCOT_LOCAL_OVERRIDE_KEY));
  } catch {
    return null;
  }
}

function writeLocalOverrideHarnessId(value) {
  const normalized = normalizeMascotOverrideHarnessId(value);
  if (typeof window === "undefined") return;
  try {
    if (normalized === null) window.localStorage.removeItem(MASCOT_LOCAL_OVERRIDE_KEY);
    else window.localStorage.setItem(MASCOT_LOCAL_OVERRIDE_KEY, normalized);
  } catch { /* ignore */ }
}

function normalizeMascotConfig(raw, fallbackOverride) {
  const sizeCandidate = raw ? raw.sizePx : undefined;
  const sizePx = sizeCandidate === 48 || sizeCandidate === 64 || sizeCandidate === 80
    ? sizeCandidate
    : DEFAULT_MASCOT_CONFIG.sizePx;
  const mode = raw && raw.mode === "full" ? "full" : "peek-first";
  const enabled = raw && typeof raw.enabled === "boolean" ? raw.enabled : DEFAULT_MASCOT_CONFIG.enabled;
  const positionXRatio = clampMascotPositionRatio(
    raw && typeof raw.positionXRatio === "number" ? raw.positionXRatio : DEFAULT_MASCOT_CONFIG.positionXRatio
  );
  const hasExplicitOverride = raw !== null && raw !== undefined && Object.prototype.hasOwnProperty.call(raw, "overrideHarnessId");
  const overrideHarnessId = hasExplicitOverride
    ? normalizeMascotOverrideHarnessId(raw.overrideHarnessId)
    : normalizeMascotOverrideHarnessId(fallbackOverride || null);
  const seasonalInteractionEnabled = raw && typeof raw.seasonalInteractionEnabled === "boolean"
    ? raw.seasonalInteractionEnabled
    : DEFAULT_MASCOT_CONFIG.seasonalInteractionEnabled;
  return {
    enabled,
    mode,
    sizePx,
    positionXRatio,
    overrideHarnessId,
    seasonalInteractionEnabled,
  };
}

let mascotStoreState = {
  ready: false,
  defaultHarnessId: "claude",
  catalog: [],
  config: normalizeMascotConfig(DEFAULT_MASCOT_CONFIG, readLocalOverrideHarnessId()),
};
const mascotStoreListeners = new Set();

function emitMascotStore() {
  for (const listener of mascotStoreListeners) {
    try { listener(mascotStoreState); } catch { /* ignore */ }
  }
}

function getMascotStoreSnapshot() {
  return mascotStoreState;
}

function subscribeMascotStore(listener) {
  mascotStoreListeners.add(listener);
  return () => { mascotStoreListeners.delete(listener); };
}

async function loadMascotManifestAndConfig() {
  if (typeof apiFetch !== "function" || typeof apiUrl !== "function") return null;
  try {
    const [manifestRes, cfgRes] = await Promise.all([
      apiFetch(apiUrl("/composer-mascots/manifest")),
      apiFetch(apiUrl("/composer-mascots/config")),
    ]);
    const manifest = manifestRes && manifestRes.ok && manifestRes.data && manifestRes.data.manifest
      ? manifestRes.data.manifest
      : null;
    const rawCfg = cfgRes && cfgRes.ok && cfgRes.data && cfgRes.data.config ? cfgRes.data.config : null;
    const nextCfg = normalizeMascotConfig(rawCfg || DEFAULT_MASCOT_CONFIG, readLocalOverrideHarnessId());
    if (rawCfg && Object.prototype.hasOwnProperty.call(rawCfg, "overrideHarnessId")) {
      writeLocalOverrideHarnessId(nextCfg.overrideHarnessId);
    }
    const prevEnabled = Boolean(mascotStoreState.config && mascotStoreState.config.enabled);
    mascotStoreState = {
      ready: Boolean(manifest && Array.isArray(manifest.mascots)),
      defaultHarnessId: (manifest && manifest.defaultHarnessId) || "claude",
      catalog: (manifest && Array.isArray(manifest.mascots)) ? manifest.mascots : [],
      config: nextCfg,
    };
    emitMascotStore();
    if (prevEnabled !== Boolean(nextCfg.enabled) && typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
      try { window.dispatchEvent(new CustomEvent("we-beta-ext-state-changed")); } catch { /* ignore */ }
    }
    return mascotStoreState;
  } catch {
    return null;
  }
}

let mascotPersistQueue = Promise.resolve();

async function persistMascotConfigPatch(patch) {
  const prevEnabled = Boolean(mascotStoreState.config && mascotStoreState.config.enabled);
  const nextCfg = normalizeMascotConfig(
    { ...mascotStoreState.config, ...patch },
    mascotStoreState.config.overrideHarnessId
  );
  if (patch && Object.prototype.hasOwnProperty.call(patch, "overrideHarnessId")) {
    writeLocalOverrideHarnessId(nextCfg.overrideHarnessId);
  }
  mascotStoreState = { ...mascotStoreState, config: nextCfg };
  emitMascotStore();
  if (prevEnabled !== Boolean(nextCfg.enabled) && typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    try { window.dispatchEvent(new CustomEvent("we-beta-ext-state-changed")); } catch { /* ignore */ }
  }
  if (typeof apiFetch === "function" && typeof apiUrl === "function") {
    const payload = { ...nextCfg };
    mascotPersistQueue = mascotPersistQueue.then(async () => {
      try {
        await apiFetch(apiUrl("/composer-mascots/config"), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch { /* optimistic store kept on transient write failure */ }
    });
    await mascotPersistQueue;
  }
  return nextCfg;
}

// ============================================================================
// 跨包零 import 运行时交换：订阅 `window.__prismuxSeasonalSceneBridge`
// ============================================================================
const FALLBACK_SEASONAL_EXCHANGE_STATE = Object.freeze({
  available: false,
  snapshot: {
    active: false,
    season: { id: "spring" },
    solarTerm: { id: "lichun" },
    festival: null,
    badgeZh: "",
    badgeEn: "",
    propNameZh: "",
    propNameEn: "",
  },
  registeredProp: null,
  lastInteraction: null,
});

function readGlobalSeasonalBridge() {
  if (typeof window === "undefined") return null;
  const b = window.__prismuxSeasonalSceneBridge;
  return b && typeof b.getState === "function" && typeof b.subscribe === "function" ? b : null;
}

let cachedSeasonalExchangeState = FALLBACK_SEASONAL_EXCHANGE_STATE;
const seasonalExchangeListeners = new Set();
let unsubGlobalBridgeInner = null;
let bridgeEventsBound = false;

function refreshSeasonalExchangeSnapshot() {
  const bridge = readGlobalSeasonalBridge();
  if (!bridge) {
    cachedSeasonalExchangeState = FALLBACK_SEASONAL_EXCHANGE_STATE;
    return;
  }
  try {
    const raw = bridge.getState();
    cachedSeasonalExchangeState = {
      available: true,
      snapshot: (raw && raw.snapshot) || FALLBACK_SEASONAL_EXCHANGE_STATE.snapshot,
      registeredProp: (raw && raw.registeredProp) || null,
      lastInteraction: (raw && raw.lastInteraction) || null,
    };
  } catch {
    cachedSeasonalExchangeState = FALLBACK_SEASONAL_EXCHANGE_STATE;
  }
}

function notifySeasonalExchangeListeners() {
  refreshSeasonalExchangeSnapshot();
  for (const listener of seasonalExchangeListeners) {
    try { listener(cachedSeasonalExchangeState); } catch { /* ignore */ }
  }
}

function attachGlobalSeasonalBridgeSubscription() {
  if (unsubGlobalBridgeInner) {
    try { unsubGlobalBridgeInner(); } catch { /* ignore */ }
    unsubGlobalBridgeInner = null;
  }
  const bridge = readGlobalSeasonalBridge();
  if (bridge) {
    try {
      unsubGlobalBridgeInner = bridge.subscribe(() => notifySeasonalExchangeListeners());
    } catch { /* ignore */ }
  }
  notifySeasonalExchangeListeners();
}

function ensureSeasonalExchangeListenersBound() {
  if (bridgeEventsBound || typeof window === "undefined") return;
  bridgeEventsBound = true;
  window.addEventListener("prismux:seasonal-bridge-ready", attachGlobalSeasonalBridgeSubscription);
  window.addEventListener("prismux:seasonal-bridge-disposed", attachGlobalSeasonalBridgeSubscription);
  attachGlobalSeasonalBridgeSubscription();
}

function getSeasonalExchangeState() {
  ensureSeasonalExchangeListenersBound();
  return cachedSeasonalExchangeState;
}

function subscribeSeasonalExchange(listener) {
  ensureSeasonalExchangeListenersBound();
  seasonalExchangeListeners.add(listener);
  return () => { seasonalExchangeListeners.delete(listener); };
}

function registerActiveMascotViaExchange(active, instanceKey, harnessId) {
  const bridge = readGlobalSeasonalBridge();
  if (!bridge || typeof bridge.registerActiveMascot !== "function") return;
  try { bridge.registerActiveMascot(active, instanceKey, harnessId); } catch { /* ignore */ }
}

function interactSeasonalPropViaExchange(payload) {
  const bridge = readGlobalSeasonalBridge();
  if (!bridge || typeof bridge.interactWithProp !== "function") return null;
  try { return bridge.interactWithProp(payload); } catch { return null; }
}

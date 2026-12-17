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

const MASCOT_LOAD_RETRY_BASE_MS = 2000;
const MASCOT_LOAD_RETRY_MAX_MS = 30000;
const MASCOT_LOAD_RETRY_MAX_EXPONENT = 4;
const MASCOT_SAVE_RETRY_DELAYS_MS = [400, 1200, 3000];

function mascotStoreSetTimeout(fn, ms) {
  if (typeof window !== "undefined" && typeof window.setTimeout === "function") return window.setTimeout(fn, ms);
  if (typeof setTimeout === "function") return setTimeout(fn, ms);
  return 0;
}

function mascotStoreClearTimeout(id) {
  if (!id) return;
  if (typeof window !== "undefined" && typeof window.clearTimeout === "function") {
    window.clearTimeout(id);
    return;
  }
  if (typeof clearTimeout === "function") clearTimeout(id);
}

function mascotStoreSleep(ms) {
  return new Promise((resolve) => {
    const id = mascotStoreSetTimeout(resolve, ms);
    if (!id) resolve();
  });
}

let mascotStoreState = {
  ready: false,
  loadError: false,
  syncError: false,
  defaultHarnessId: "claude",
  catalog: [],
  config: normalizeMascotConfig(DEFAULT_MASCOT_CONFIG, readLocalOverrideHarnessId()),
};
let mascotStoreDisposed = false;
let mascotConfigMutationEpoch = 0;
let mascotConfigConfirmedEpoch = 0;
let mascotConfigDirty = false;
let mascotLoadGeneration = 0;
let mascotLoadInflight = false;
let mascotLoadComplete = false;
let mascotLoadRetryTimer = 0;
let mascotLoadFailureCount = 0;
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

function clearMascotLoadRetryTimer() {
  if (!mascotLoadRetryTimer) return;
  mascotStoreClearTimeout(mascotLoadRetryTimer);
  mascotLoadRetryTimer = 0;
}

function updateMascotStoreStatus(patch) {
  if (mascotStoreDisposed) return;
  let changed = false;
  for (const key of Object.keys(patch)) {
    if (mascotStoreState[key] !== patch[key]) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  mascotStoreState = { ...mascotStoreState, ...patch };
  emitMascotStore();
}

function scheduleMascotLoadRetry() {
  if (mascotStoreDisposed || mascotLoadComplete || mascotLoadRetryTimer) return;
  const exponent = Math.min(Math.max(0, mascotLoadFailureCount - 1), MASCOT_LOAD_RETRY_MAX_EXPONENT);
  const delay = Math.min(MASCOT_LOAD_RETRY_MAX_MS, MASCOT_LOAD_RETRY_BASE_MS * Math.pow(2, exponent));
  const timer = mascotStoreSetTimeout(() => {
    mascotLoadRetryTimer = 0;
    if (mascotStoreDisposed || mascotLoadComplete) return;
    void loadMascotManifestAndConfig();
  }, delay);
  if (timer) mascotLoadRetryTimer = timer;
}

function mascotSafeFetchJson(url) {
  try {
    if (typeof apiFetch !== "function") return Promise.resolve(null);
    return Promise.resolve(apiFetch(url)).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

/** 启动或行自愈时调用：已完成/在途/已排队重试都不重复发起。 */
function kickMascotStoreLoad() {
  if (mascotStoreDisposed || mascotLoadComplete || mascotLoadInflight) return;
  clearMascotLoadRetryTimer();
  void loadMascotManifestAndConfig();
}

async function loadMascotManifestAndConfig() {
  if (mascotStoreDisposed) return null;
  if (typeof apiUrl !== "function") return null;
  clearMascotLoadRetryTimer();
  const generation = ++mascotLoadGeneration;
  mascotLoadInflight = true;
  const mutationEpochAtStart = mascotConfigMutationEpoch;
  const confirmedEpochAtStart = mascotConfigConfirmedEpoch;
  try {
    const [manifestRes, cfgRes] = await Promise.all([
      mascotSafeFetchJson(apiUrl("/composer-mascots/manifest")),
      mascotSafeFetchJson(apiUrl("/composer-mascots/config")),
    ]);
    if (mascotStoreDisposed || generation !== mascotLoadGeneration) return null;

    const manifest = manifestRes && manifestRes.ok && manifestRes.data && manifestRes.data.manifest
      ? manifestRes.data.manifest
      : null;
    const manifestOk = Boolean(manifest && Array.isArray(manifest.mascots));
    const rawCfg = cfgRes && cfgRes.ok && cfgRes.data && cfgRes.data.config ? cfgRes.data.config : null;
    const configOk = Boolean(rawCfg && typeof rawCfg === "object" && !Array.isArray(rawCfg));
    // 只有在本次 GET 期间没有发生任何本地修改、没有未确认的保存、也没有写入确认时才采用服务端配置；
    // 迟到的 GET 不能覆盖用户刚改的乐观配置。
    const canApplyServerConfig = configOk &&
      !mascotConfigDirty &&
      mascotConfigMutationEpoch === mutationEpochAtStart &&
      mascotConfigConfirmedEpoch === confirmedEpochAtStart;
    const prevEnabled = Boolean(mascotStoreState.config && mascotStoreState.config.enabled);
    let nextCfg = mascotStoreState.config;
    if (canApplyServerConfig) {
      nextCfg = normalizeMascotConfig(rawCfg, readLocalOverrideHarnessId());
      if (Object.prototype.hasOwnProperty.call(rawCfg, "overrideHarnessId")) {
        writeLocalOverrideHarnessId(nextCfg.overrideHarnessId);
      }
    }
    const loadError = !(manifestOk && configOk);
    const nextState = {
      ...mascotStoreState,
      ready: manifestOk ? true : mascotStoreState.ready,
      defaultHarnessId: manifestOk ? ((manifest && manifest.defaultHarnessId) || "claude") : mascotStoreState.defaultHarnessId,
      catalog: manifestOk ? manifest.mascots : mascotStoreState.catalog,
      config: nextCfg,
      loadError,
    };
    const stateChanged = nextState.ready !== mascotStoreState.ready ||
      nextState.loadError !== mascotStoreState.loadError ||
      nextState.defaultHarnessId !== mascotStoreState.defaultHarnessId ||
      nextState.catalog !== mascotStoreState.catalog ||
      nextState.config !== mascotStoreState.config;
    mascotStoreState = nextState;
    if (stateChanged) emitMascotStore();
    if (prevEnabled !== Boolean(nextCfg.enabled) && typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
      try { window.dispatchEvent(new CustomEvent("we-beta-ext-state-changed")); } catch { /* ignore */ }
    }
    if (manifestOk && configOk) {
      mascotLoadComplete = true;
      mascotLoadFailureCount = 0;
    } else {
      mascotLoadFailureCount += 1;
      scheduleMascotLoadRetry();
    }
    return mascotStoreState;
  } catch {
    if (mascotStoreDisposed || generation !== mascotLoadGeneration) return null;
    mascotLoadFailureCount += 1;
    updateMascotStoreStatus({ loadError: true });
    scheduleMascotLoadRetry();
    return null;
  } finally {
    if (generation === mascotLoadGeneration) mascotLoadInflight = false;
  }
}

let mascotPersistQueue = Promise.resolve();

async function putMascotConfigWithRetry(payload) {
  for (let attempt = 0; attempt <= MASCOT_SAVE_RETRY_DELAYS_MS.length; attempt += 1) {
    if (mascotStoreDisposed) return false;
    let ok = false;
    try {
      const res = await apiFetch(apiUrl("/composer-mascots/config"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      ok = Boolean(res && res.ok);
    } catch {
      ok = false;
    }
    if (ok) return true;
    if (attempt >= MASCOT_SAVE_RETRY_DELAYS_MS.length || mascotStoreDisposed) return false;
    await mascotStoreSleep(MASCOT_SAVE_RETRY_DELAYS_MS[attempt]);
  }
  return false;
}

async function persistMascotConfigPatch(patch) {
  const prevEnabled = Boolean(mascotStoreState.config && mascotStoreState.config.enabled);
  const nextCfg = normalizeMascotConfig(
    { ...mascotStoreState.config, ...patch },
    mascotStoreState.config.overrideHarnessId
  );
  if (patch && Object.prototype.hasOwnProperty.call(patch, "overrideHarnessId")) {
    writeLocalOverrideHarnessId(nextCfg.overrideHarnessId);
  }
  mascotConfigMutationEpoch += 1;
  const mutationEpoch = mascotConfigMutationEpoch;
  mascotConfigDirty = true;
  mascotStoreState = { ...mascotStoreState, config: nextCfg, syncError: false };
  emitMascotStore();
  if (prevEnabled !== Boolean(nextCfg.enabled) && typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    try { window.dispatchEvent(new CustomEvent("we-beta-ext-state-changed")); } catch { /* ignore */ }
  }
  if (typeof apiFetch === "function" && typeof apiUrl === "function") {
    const payload = { ...nextCfg };
    mascotPersistQueue = mascotPersistQueue.then(async () => {
      const ok = await putMascotConfigWithRetry(payload);
      if (mascotStoreDisposed) return;
      if (mutationEpoch !== mascotConfigMutationEpoch) return;
      if (ok) {
        mascotConfigDirty = false;
        mascotConfigConfirmedEpoch = mutationEpoch;
        updateMascotStoreStatus({ syncError: false });
      } else {
        updateMascotStoreStatus({ syncError: true });
      }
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
  bridgeGeneration: 0,
  bridgeBaselineSeq: 0,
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
let seasonalExchangeBindingDisposed = false;
let seasonalBridgeGeneration = 0;
let seasonalBridgeBaselineSeq = 0;
let activeSeasonalBridgeIdentity = null;

function refreshSeasonalExchangeSnapshot() {
  if (seasonalExchangeBindingDisposed) {
    cachedSeasonalExchangeState = FALLBACK_SEASONAL_EXCHANGE_STATE;
    return;
  }
  const bridge = readGlobalSeasonalBridge();
  if (!bridge) {
    cachedSeasonalExchangeState = FALLBACK_SEASONAL_EXCHANGE_STATE;
    return;
  }
  try {
    const raw = bridge.getState();
    cachedSeasonalExchangeState = {
      available: true,
      bridgeGeneration: seasonalBridgeGeneration,
      bridgeBaselineSeq: seasonalBridgeBaselineSeq,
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
  if (seasonalExchangeBindingDisposed) return;
  if (unsubGlobalBridgeInner) {
    try { unsubGlobalBridgeInner(); } catch { /* ignore */ }
    unsubGlobalBridgeInner = null;
  }
  const bridge = readGlobalSeasonalBridge();
  if (bridge) {
    if (bridge !== activeSeasonalBridgeIdentity) {
      activeSeasonalBridgeIdentity = bridge;
      seasonalBridgeGeneration += 1;
      seasonalBridgeBaselineSeq = 0;
      try {
        const raw = bridge.getState();
        seasonalBridgeBaselineSeq = raw && raw.lastInteraction && typeof raw.lastInteraction.seq === "number"
          ? raw.lastInteraction.seq
          : 0;
      } catch { /* ignore */ }
    }
    try {
      unsubGlobalBridgeInner = bridge.subscribe(() => notifySeasonalExchangeListeners());
    } catch { /* ignore */ }
  } else {
    activeSeasonalBridgeIdentity = null;
    seasonalBridgeBaselineSeq = 0;
  }
  notifySeasonalExchangeListeners();
}

function ensureSeasonalExchangeListenersBound() {
  if (seasonalExchangeBindingDisposed || bridgeEventsBound || typeof window === "undefined") return;
  bridgeEventsBound = true;
  if (typeof window.addEventListener === "function") {
    window.addEventListener("prismux:seasonal-bridge-ready", attachGlobalSeasonalBridgeSubscription);
    window.addEventListener("prismux:seasonal-bridge-disposed", attachGlobalSeasonalBridgeSubscription);
  }
  attachGlobalSeasonalBridgeSubscription();
}

function disposeMascotSeasonalExchangeBinding() {
  if (seasonalExchangeBindingDisposed) return;
  seasonalExchangeBindingDisposed = true;
  if (unsubGlobalBridgeInner) {
    try { unsubGlobalBridgeInner(); } catch { /* ignore */ }
    unsubGlobalBridgeInner = null;
  }
  if (bridgeEventsBound && typeof window !== "undefined" && typeof window.removeEventListener === "function") {
    window.removeEventListener("prismux:seasonal-bridge-ready", attachGlobalSeasonalBridgeSubscription);
    window.removeEventListener("prismux:seasonal-bridge-disposed", attachGlobalSeasonalBridgeSubscription);
  }
  bridgeEventsBound = false;
  activeSeasonalBridgeIdentity = null;
  cachedSeasonalExchangeState = FALLBACK_SEASONAL_EXCHANGE_STATE;
  seasonalExchangeListeners.clear();
}

/** 子包卸载 / bundle teardown：清掉配置重试、桥监听与订阅，之后不再接受任何异步回调。 */
function disposeMascotStore() {
  if (mascotStoreDisposed) return;
  mascotStoreDisposed = true;
  mascotLoadGeneration += 1;
  clearMascotLoadRetryTimer();
  mascotLoadInflight = false;
  mascotStoreListeners.clear();
  disposeMascotSeasonalExchangeBinding();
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

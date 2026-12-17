/**
 * packages/seasonal/src/seasonal/scene-bridge.js
 *
 * 标准化跨包运行时交换桥梁（`window.__prismuxSeasonalSceneBridge`）：
 *   · 负责季节快照计算、上下文占用率堆积/压缩脉冲、`__prismuxSeasonalSceneBridge` 发布与注销
 *   · 与 `composer-mascots` 严格零静态 import，完全依赖全局桥接与 CustomEvent 完成交互协作
 *   · 与宿主配置端点 `/seasonal/config` 双向持久化
 */

const seasonalListeners = new Set();
let seasonalConfig = { ...DEFAULT_SEASONAL_ATMOSPHERE_CONFIG };
let seasonalSnapshot = resolveSeasonalSnapshot({ config: seasonalConfig });
let seasonalContextBuildup = {
  ratio: 0,
  contextPercent: null,
  compactionSeq: 0,
  lastDropDelta: 0,
};
let seasonalRegisteredProp = null;
let seasonalLastInteraction = null;
const seasonalActiveMascots = new Map();
let seasonalInteractionSeq = 0;
let seasonalGreetingCycleSeq = 0;
const seasonalInteractionCursors = new Map();
let seasonalStateCache = null;
let seasonalLiveContextPercent = null;
let seasonalPreviewContextPercent = null;
let seasonalPersistTimer = 0;
let seasonalPendingPersistConfig = null;
// Host config load gating: edits/persists are blocked until the persisted config has loaded,
// and a late GET must never overwrite a newer local edit (revision + request sequence guard).
let seasonalConfigLoaded = false;
let seasonalConfigRevision = 0;
let seasonalConfigLoadSeq = 0;
let seasonalConfigLoadRetryTimer = 0;
let seasonalConfigLoadRetryDelay = 0;
const SEASONAL_CONFIG_RETRY_BASE_MS = 1000;
const SEASONAL_CONFIG_RETRY_MAX_MS = 15000;

function resolveSeasonalActivePetHarnessId() {
  let latest = null;
  for (const harnessId of seasonalActiveMascots.values()) {
    if (harnessId && harnessId.trim().length > 0) latest = harnessId;
  }
  return latest;
}

function buildSeasonalBridgeState() {
  if (seasonalStateCache) return seasonalStateCache;
  seasonalStateCache = {
    config: seasonalConfig,
    snapshot: seasonalSnapshot,
    contextBuildup: seasonalContextBuildup,
    registeredProp: seasonalRegisteredProp,
    lastInteraction: seasonalLastInteraction,
    hasActivePet: seasonalActiveMascots.size > 0,
    activePetHarnessId: resolveSeasonalActivePetHarnessId(),
    greetingCycleSeq: seasonalGreetingCycleSeq,
    configLoaded: seasonalConfigLoaded,
  };
  return seasonalStateCache;
}

function emitSeasonalBridge() {
  seasonalStateCache = null;
  const next = buildSeasonalBridgeState();
  for (const listener of seasonalListeners) {
    try { listener(next); } catch { /* ignore */ }
  }
}

function getSeasonalBridgeState() {
  return buildSeasonalBridgeState();
}

function subscribeSeasonalBridge(listener) {
  seasonalListeners.add(listener);
  return () => { seasonalListeners.delete(listener); };
}

function isSeasonalConfigLoaded() {
  return seasonalConfigLoaded;
}

function sendSeasonalConfigPersist(cfg, keepalive) {
  if (typeof apiFetch !== "function" || typeof apiUrl !== "function") return;
  try {
    const pending = apiFetch(apiUrl("/seasonal/config"), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
      ...(keepalive ? { keepalive: true } : {}),
    });
    if (pending && typeof pending.catch === "function") {
      pending.catch(() => { /* 保存失败保持当前内存生效 */ });
    }
  } catch { /* 保存失败保持当前内存生效 */ }
}

/** Flush a pending debounced write immediately (used by teardown; keepalive survives unload). */
function flushSeasonalConfigPersist() {
  if (seasonalPersistTimer && typeof clearTimeout === "function") clearTimeout(seasonalPersistTimer);
  seasonalPersistTimer = 0;
  const cfg = seasonalPendingPersistConfig;
  seasonalPendingPersistConfig = null;
  if (!cfg) return;
  sendSeasonalConfigPersist(cfg, true);
}

function persistSeasonalConfigDebounced(cfg) {
  if (typeof apiFetch !== "function" || typeof apiUrl !== "function") return;
  if (seasonalPersistTimer && typeof clearTimeout === "function") clearTimeout(seasonalPersistTimer);
  seasonalPendingPersistConfig = cfg;
  seasonalPersistTimer = setTimeout(() => {
    seasonalPersistTimer = 0;
    const pending = seasonalPendingPersistConfig;
    seasonalPendingPersistConfig = null;
    if (pending) sendSeasonalConfigPersist(pending, false);
  }, 160);
}

function scheduleSeasonalConfigLoadRetry() {
  if (seasonalConfigLoadRetryTimer || typeof setTimeout !== "function") return;
  seasonalConfigLoadRetryDelay = seasonalConfigLoadRetryDelay > 0
    ? Math.min(SEASONAL_CONFIG_RETRY_MAX_MS, seasonalConfigLoadRetryDelay * 2)
    : SEASONAL_CONFIG_RETRY_BASE_MS;
  seasonalConfigLoadRetryTimer = setTimeout(() => {
    seasonalConfigLoadRetryTimer = 0;
    void loadSeasonalHostConfig();
  }, seasonalConfigLoadRetryDelay);
}

async function loadSeasonalHostConfig() {
  if (typeof apiFetch !== "function" || typeof apiUrl !== "function") return null;
  if (seasonalConfigLoadRetryTimer && typeof clearTimeout === "function") {
    clearTimeout(seasonalConfigLoadRetryTimer);
    seasonalConfigLoadRetryTimer = 0;
  }
  const seq = ++seasonalConfigLoadSeq;
  const startedRevision = seasonalConfigRevision;
  let res = null;
  try {
    res = await apiFetch(apiUrl("/seasonal/config"));
  } catch { res = null; }
  // A newer load or teardown superseded this request; ignore its response entirely.
  if (seq !== seasonalConfigLoadSeq) return null;
  if (!res || !res.ok || !res.data || !res.data.config) {
    if (!seasonalConfigLoaded) scheduleSeasonalConfigLoadRetry();
    return null;
  }
  const wasLoaded = seasonalConfigLoaded;
  seasonalConfigLoaded = true;
  seasonalConfigLoadRetryDelay = 0;
  if (seasonalConfigRevision !== startedRevision) {
    // The user edited while this GET was in flight: keep local state and make it win.
    persistSeasonalConfigDebounced(seasonalConfig);
    emitSeasonalBridge();
    return buildSeasonalBridgeState();
  }
  const state = updateSeasonalAtmosphereConfig(res.data.config, undefined, { skipPersist: true });
  if (!wasLoaded) {
    // Rebuild once more so listeners observe the true configLoaded transition even if the
    // config values themselves were unchanged (update returned the pre-load cached state).
    emitSeasonalBridge();
    return buildSeasonalBridgeState();
  }
  return state;
}

function updateSeasonalAtmosphereConfig(nextConfig, now, opts) {
  const persistRequested = !opts || !opts.skipPersist;
  // Never let a pre-load edit persist a defaults-based payload over the stored config.
  if (persistRequested && !seasonalConfigLoaded) return buildSeasonalBridgeState();
  const normalized = normalizeSeasonalAtmosphereConfig(nextConfig, DEFAULT_SEASONAL_ATMOSPHERE_CONFIG);
  const nextSnapshot = resolveSeasonalSnapshot({
    ...(now ? { now } : {}),
    config: normalized,
  });
  const unchanged =
    seasonalConfig.enabled === normalized.enabled &&
    seasonalConfig.festivalScope === normalized.festivalScope &&
    seasonalConfig.hemisphere === normalized.hemisphere &&
    seasonalConfig.previewOverride === normalized.previewOverride &&
    seasonalSnapshot.localDate.year === nextSnapshot.localDate.year &&
    seasonalSnapshot.localDate.month === nextSnapshot.localDate.month &&
    seasonalSnapshot.localDate.day === nextSnapshot.localDate.day &&
    (seasonalSnapshot.lunarDate && seasonalSnapshot.lunarDate.labelZh) === (nextSnapshot.lunarDate && nextSnapshot.lunarDate.labelZh) &&
    seasonalSnapshot.season.id === nextSnapshot.season.id &&
    seasonalSnapshot.solarTerm.id === nextSnapshot.solarTerm.id &&
    (seasonalSnapshot.festival && seasonalSnapshot.festival.id) === (nextSnapshot.festival && nextSnapshot.festival.id);
  if (unchanged) return buildSeasonalBridgeState();
  const enabledChanged = seasonalConfig.enabled !== normalized.enabled;
  seasonalConfig = normalized;
  seasonalSnapshot = nextSnapshot;
  emitSeasonalBridge();
  if (enabledChanged && typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    try { window.dispatchEvent(new CustomEvent("we-beta-ext-state-changed")); } catch { /* ignore */ }
  }
  if (persistRequested) {
    seasonalConfigRevision += 1;
    persistSeasonalConfigDebounced(normalized);
  }
  return buildSeasonalBridgeState();
}

function refreshSeasonalClock(now) {
  return updateSeasonalAtmosphereConfig(seasonalConfig, now || new Date(), { skipPersist: true });
}

function cycleSeasonalGreeting() {
  seasonalGreetingCycleSeq += 1;
  emitSeasonalBridge();
  return seasonalGreetingCycleSeq;
}

function applyEffectiveSeasonalContextPercent(normalized, options) {
  const nextRatio = normalized === null ? 0 : Math.min(1, normalized / 100);
  const prevRatio = seasonalContextBuildup.ratio;
  if (
    !(options && options.forceCompactionPulse) &&
    seasonalContextBuildup.contextPercent === normalized &&
    Math.abs(nextRatio - prevRatio) < 0.004
  ) {
    return;
  }
  const dropDelta = prevRatio - nextRatio;
  const compacted = Boolean(options && options.forceCompactionPulse) || (prevRatio >= 0.16 && dropDelta >= 0.12);
  seasonalContextBuildup = {
    ratio: nextRatio,
    contextPercent: normalized,
    compactionSeq: compacted ? seasonalContextBuildup.compactionSeq + 1 : seasonalContextBuildup.compactionSeq,
    lastDropDelta: compacted ? Math.max(0.12, dropDelta) : seasonalContextBuildup.lastDropDelta,
  };
  emitSeasonalBridge();
}

function publishActiveContextPercent(percent, options) {
  const normalized = typeof percent === "number" && Number.isFinite(percent)
    ? Math.max(0, Math.min(100, percent))
    : null;
  seasonalLiveContextPercent = normalized;
  if (seasonalPreviewContextPercent !== null && !(options && options.forceCompactionPulse)) return;
  applyEffectiveSeasonalContextPercent(normalized, options);
}

function setSeasonalPreviewContextPercent(percent, options) {
  const normalized = typeof percent === "number" && Number.isFinite(percent)
    ? Math.max(0, Math.min(100, percent))
    : null;
  seasonalPreviewContextPercent = normalized;
  applyEffectiveSeasonalContextPercent(normalized !== null ? normalized : seasonalLiveContextPercent, options);
}

function getSeasonalPreviewContextPercent() {
  return seasonalPreviewContextPercent;
}

function registerSeasonalRoofProp(prop) {
  const same =
    (seasonalRegisteredProp && seasonalRegisteredProp.propId) === (prop && prop.propId) &&
    (seasonalRegisteredProp && seasonalRegisteredProp.propKind) === (prop && prop.propKind) &&
    (seasonalRegisteredProp && seasonalRegisteredProp.anchorXRatio) === (prop && prop.anchorXRatio) &&
    (seasonalRegisteredProp && seasonalRegisteredProp.propWidthPx) === (prop && prop.propWidthPx) &&
    (seasonalRegisteredProp && seasonalRegisteredProp.stageWidthPx) === (prop && prop.stageWidthPx);
  if (same) return;
  seasonalRegisteredProp = prop;
  emitSeasonalBridge();
}

function registerActiveComposerMascot(active, instanceKey, petHarnessId) {
  const key = instanceKey || "default";
  const prevHas = seasonalActiveMascots.size > 0;
  const prevPet = resolveSeasonalActivePetHarnessId();
  if (active) {
    const cleanId = typeof petHarnessId === "string" && petHarnessId.trim().length > 0 ? petHarnessId.trim() : null;
    seasonalActiveMascots.set(key, cleanId);
  } else {
    seasonalActiveMascots.delete(key);
  }
  const nextHas = seasonalActiveMascots.size > 0;
  const nextPet = resolveSeasonalActivePetHarnessId();
  if (prevHas !== nextHas || prevPet !== nextPet) {
    emitSeasonalBridge();
  }
}

function triggerSeasonalPropInteraction(input) {
  if (!seasonalSnapshot.active) return null;
  const targetPropKind = (seasonalRegisteredProp && seasonalRegisteredProp.propKind) || seasonalSnapshot.propKind;
  const targetPropId = (input && input.propId) || (seasonalRegisteredProp && seasonalRegisteredProp.propId) || ("roof:" + targetPropKind);
  const effectivePetId = (input && input.petHarnessId !== undefined)
    ? input.petHarnessId
    : resolveSeasonalActivePetHarnessId();
  const sceneKey = seasonalSnapshot.festival
    ? ("festival:" + seasonalSnapshot.festival.id)
    : ("solar-term:" + seasonalSnapshot.solarTerm.id);
  const actor = (input && input.actor) || "user";
  const cursorKey = actor + ":" + (effectivePetId || "standalone") + ":" + sceneKey;
  const cursor = seasonalInteractionCursors.get(cursorKey) || 0;
  seasonalInteractionCursors.set(cursorKey, cursor + 1);

  const copy = resolveSeasonalInteractionCopy({
    snapshot: seasonalSnapshot,
    actor,
    petHarnessId: effectivePetId,
    cursor,
  });

  seasonalInteractionSeq += 1;
  const evt = {
    seq: seasonalInteractionSeq,
    timestampMs: Date.now(),
    propId: targetPropId,
    propKind: targetPropKind,
    actor,
    ...(effectivePetId !== null ? { petHarnessId: effectivePetId } : {}),
    resolvedPetId: copy.resolvedPetId,
    action: (input && input.action) || (actor === "pet" ? "play" : "tap"),
    messageZh: copy.messageZh,
    messageEn: copy.messageEn,
    actionLabelZh: copy.actionLabelZh,
    actionLabelEn: copy.actionLabelEn,
  };
  seasonalLastInteraction = evt;
  emitSeasonalBridge();
  return evt;
}

const PRISMUX_SEASONAL_BRIDGE_API = {
  version: 1,
  getState: getSeasonalBridgeState,
  subscribe: subscribeSeasonalBridge,
  interactWithProp: triggerSeasonalPropInteraction,
  registerActiveMascot: registerActiveComposerMascot,
  getPetAccessory: () => (seasonalSnapshot.active ? seasonalSnapshot.petAccessory : "none"),
};

function installGlobalSeasonalBridge() {
  if (typeof window === "undefined") return;
  window.__prismuxSeasonalSceneBridge = PRISMUX_SEASONAL_BRIDGE_API;
  try {
    if (typeof CustomEvent === "function") {
      window.dispatchEvent(new CustomEvent("prismux:seasonal-bridge-ready", { detail: PRISMUX_SEASONAL_BRIDGE_API }));
    }
  } catch { /* ignore */ }
}

function uninstallGlobalSeasonalBridge() {
  // Invalidate any in-flight GET before flushing so it cannot re-apply after teardown.
  seasonalConfigLoadSeq += 1;
  if (seasonalConfigLoadRetryTimer && typeof clearTimeout === "function") {
    clearTimeout(seasonalConfigLoadRetryTimer);
  }
  seasonalConfigLoadRetryTimer = 0;
  seasonalConfigLoadRetryDelay = 0;
  flushSeasonalConfigPersist();
  seasonalActiveMascots.clear();
  seasonalRegisteredProp = null;
  if (typeof window !== "undefined") {
    if (window.__prismuxSeasonalSceneBridge === PRISMUX_SEASONAL_BRIDGE_API) {
      delete window.__prismuxSeasonalSceneBridge;
    }
    try {
      if (typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent("prismux:seasonal-bridge-disposed"));
      }
    } catch { /* ignore */ }
  }
}

function computeSeasonalBuildupLevel(contextRatio) {
  const clamped = Number.isFinite(contextRatio) ? Math.max(0, Math.min(1, contextRatio)) : 0;
  return Math.min(1, 0.14 + Math.pow(clamped, 0.82) * 0.86);
}

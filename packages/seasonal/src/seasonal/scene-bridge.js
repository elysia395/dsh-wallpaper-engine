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
const seasonalControlPanelToggleListeners = new Set();
let seasonalPersistTimer = 0;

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

function persistSeasonalConfigDebounced(cfg) {
  if (typeof apiFetch !== "function" || typeof apiUrl !== "function") return;
  if (seasonalPersistTimer && typeof clearTimeout === "function") clearTimeout(seasonalPersistTimer);
  seasonalPersistTimer = setTimeout(() => {
    seasonalPersistTimer = 0;
    apiFetch(apiUrl("/seasonal/config"), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
    }).catch(() => { /* 保存失败保持当前内存生效 */ });
  }, 160);
}

async function loadSeasonalHostConfig() {
  if (typeof apiFetch !== "function" || typeof apiUrl !== "function") return null;
  try {
    const res = await apiFetch(apiUrl("/seasonal/config"));
    if (res && res.ok && res.data && res.data.config) {
      return updateSeasonalAtmosphereConfig(res.data.config, undefined, { skipPersist: true });
    }
  } catch { /* fallback defaults */ }
  return null;
}

function updateSeasonalAtmosphereConfig(nextConfig, now, opts) {
  const normalized = normalizeSeasonalAtmosphereConfig(nextConfig, DEFAULT_SEASONAL_ATMOSPHERE_CONFIG);
  const nextSnapshot = resolveSeasonalSnapshot({
    ...(now ? { now } : {}),
    config: normalized,
  });
  const unchanged =
    seasonalConfig.enabled === normalized.enabled &&
    seasonalConfig.intensity === normalized.intensity &&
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
  if (!opts || !opts.skipPersist) {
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

function requestToggleSeasonalControlPanel(action) {
  const act = action || "toggle";
  for (const listener of seasonalControlPanelToggleListeners) {
    try { listener(act); } catch { /* ignore */ }
  }
}

function subscribeSeasonalControlPanelToggle(listener) {
  seasonalControlPanelToggleListeners.add(listener);
  return () => { seasonalControlPanelToggleListeners.delete(listener); };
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
  if (seasonalPersistTimer && typeof clearTimeout === "function") {
    clearTimeout(seasonalPersistTimer);
    seasonalPersistTimer = 0;
  }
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

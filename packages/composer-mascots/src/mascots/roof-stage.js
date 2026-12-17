/**
 * packages/composer-mascots/src/mascots/roof-stage.js
 *
 * 屋檐像素灵宠主舞台（80x80 最近邻 HiDPI 帧图循环、横移定位、单击摸头与 5 连击 GitHub 求 Star 彩蛋、
 * 右键直达侧边栏 Beta 拓展、以及经全局交换总线协作季节道具互动）。
 */

const MASCOT_PET_BUBBLE_DURATION_MS = 4_200;

function resolveWalkFacingDirection(fromRatio, toRatio) {
  return toRatio < fromRatio ? "left" : "right";
}

function resolveMascotCanvasDrawPlan(input) {
  const flipHorizontal =
    (input.fsmState === "walking" || input.fsmState === "seasonal_play") &&
    input.facingDirection === "left";
  if (input.renderSpec.atlasPack === "seasonal" && input.seasonalImage) {
    return {
      image: input.seasonalImage,
      imageNaturalWidth: input.seasonalImage.naturalWidth,
      imageNaturalHeight: input.seasonalImage.naturalHeight,
      row: input.renderSpec.row,
      frameCount: resolveMascotAtlasColumns(input.seasonalImage.naturalWidth, input.renderSpec.frameCount),
      flipHorizontal,
    };
  }
  return {
    image: input.baseImage,
    imageNaturalWidth: input.baseImage.naturalWidth,
    imageNaturalHeight: input.baseImage.naturalHeight,
    row: input.renderSpec.atlasPack === "seasonal" ? MASCOT_ATLAS_ROWS.celebrate : input.renderSpec.row,
    frameCount: resolveMascotAtlasColumns(input.baseImage.naturalWidth, input.renderSpec.frameCount),
    flipHorizontal: input.renderSpec.atlasPack === "seasonal" ? flipHorizontal : false,
  };
}

function drawMascotCanvasFrame(ctx, plan, col) {
  const activeFrameCount = resolveMascotAtlasColumns(plan.imageNaturalWidth, plan.frameCount);
  const safeCol = ((col % activeFrameCount) + activeFrameCount) % activeFrameCount;
  const safeRow =
    typeof plan.imageNaturalHeight === "number" &&
    plan.imageNaturalHeight > 0 &&
    (plan.row + 1) * MASCOT_ATLAS_FRAME_PX > plan.imageNaturalHeight
      ? Math.min(MASCOT_ATLAS_ROWS.celebrate, Math.max(0, Math.floor(plan.imageNaturalHeight / MASCOT_ATLAS_FRAME_PX) - 1))
      : plan.row;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, MASCOT_ATLAS_FRAME_PX, MASCOT_ATLAS_FRAME_PX);
  ctx.imageSmoothingEnabled = false;
  if (plan.flipHorizontal) {
    ctx.translate(MASCOT_ATLAS_FRAME_PX, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(
    plan.image,
    safeCol * MASCOT_ATLAS_FRAME_PX,
    safeRow * MASCOT_ATLAS_FRAME_PX,
    MASCOT_ATLAS_FRAME_PX,
    MASCOT_ATLAS_FRAME_PX,
    0,
    0,
    MASCOT_ATLAS_FRAME_PX,
    MASCOT_ATLAS_FRAME_PX
  );
  ctx.restore();
}

function mountMascotCanvasLoop(input) {
  const ctx = input.canvas.getContext("2d");
  if (!ctx) return () => {};
  const drawPlan = resolveMascotCanvasDrawPlan({
    baseImage: input.baseImage,
    seasonalImage: input.seasonalImage,
    renderSpec: {
      atlasPack: input.atlasPack,
      row: input.row,
      frameCount: input.frameCount,
    },
    fsmState: input.fsmState,
    facingDirection: input.facingDirection,
  });
  let frameIndex = 0;
  drawMascotCanvasFrame(ctx, drawPlan, 0);
  if (input.animationSuspended || input.fps <= 0) {
    return () => {};
  }
  const intervalMs = Math.max(80, Math.round(1000 / input.fps));
  const timer = window.setInterval(() => {
    frameIndex = (frameIndex + 1) % drawPlan.frameCount;
    drawMascotCanvasFrame(ctx, drawPlan, frameIndex);
  }, intervalMs);
  return () => { window.clearInterval(timer); };
}

function getMascotStatusText(state) {
  switch (state) {
    case "working": return mascotT("工作中");
    case "waiting": return mascotT("等你回应");
    case "celebrate": return mascotT("刚完成");
    case "error": return mascotT("有点状况");
    case "sleep": return mascotT("小憩中");
    case "typing": return mascotT("正在倾听");
    case "pet": return mascotT("开心贴贴");
    case "walking": return mascotT("散步中");
    case "seasonal_play": return mascotT("玩耍中");
    default: return mascotT("在屋檐陪你");
  }
}

function ComposerMascotSpeechBubble(props) {
  const { message, actionLabel, accentColor, positionRatio, solemn } = props;
  const alignCls = positionRatio < 0.22 ? " is-left" : positionRatio > 0.65 ? " is-right" : " is-center";
  const accent = accentColor || "#3B82F6";
  return React.createElement("div", {
    role: "status",
    "aria-live": "polite",
    "data-pmx-pet-speech-bubble": "1",
    "data-pmx-pet-bubble-solemn": solemn ? "1" : "0",
    className: "we-pmx-mascot-bubble" + alignCls + (solemn ? " is-solemn" : "") + (mascotIsDarkTheme() ? "" : " is-light"),
    style: { borderColor: accent + "66" },
  },
    React.createElement("div", { className: "we-pmx-mascot-bubble-row" },
      React.createElement("span", {
        "aria-hidden": "true",
        className: "we-pmx-mascot-bubble-dot",
        style: { backgroundColor: accent },
      }),
      React.createElement("div", { className: "we-pmx-mascot-bubble-content" },
        actionLabel ? React.createElement("div", {
          "data-pmx-pet-bubble-action": "1",
          className: "we-pmx-mascot-bubble-action",
          style: { color: accent },
        }, (solemn ? "· " : "✦ ") + actionLabel) : null,
        React.createElement("div", { className: "we-pmx-mascot-bubble-msg" }, message)
      )
    ),
    React.createElement("span", {
      "aria-hidden": "true",
      "data-pmx-pet-bubble-pointer": "1",
      className: "we-pmx-mascot-bubble-pointer" + alignCls,
      style: { borderColor: accent + "66" },
    })
  );
}

function subscribeReducedMotion(cb) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function getReducedMotionSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function subscribeDocumentHidden(cb) {
  if (typeof document === "undefined") return () => {};
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
}
function getDocumentHiddenSnapshot() {
  return typeof document !== "undefined" ? Boolean(document.hidden) : false;
}
function subscribeWindowFocused(cb) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("focus", cb);
  window.addEventListener("blur", cb);
  return () => {
    window.removeEventListener("focus", cb);
    window.removeEventListener("blur", cb);
  };
}
function getWindowFocusedSnapshot() {
  return typeof document !== "undefined" && typeof document.hasFocus === "function" ? document.hasFocus() : true;
}

function ComposerMascotRoofStage(props) {
  const {
    selectedModel,
    canonicalHarnessId,
    isWorking,
    isWaiting,
    hasTopDrawerOverlap,
    promptLength,
    promptActive,
    hidden,
  } = props;

  const [, setLocTick] = React.useState(0);
  React.useEffect(() => (
    typeof weOnLocaleChange === "function"
      ? weOnLocaleChange(() => setLocTick((x) => x + 1))
      : undefined
  ), []);
  const isZh = mascotIsZh();
  const store = mascotUseSyncStore(subscribeMascotStore, getMascotStoreSnapshot);
  const seasonalExchange = mascotUseSyncStore(subscribeSeasonalExchange, getSeasonalExchangeState);
  const reducedMotion = mascotUseSyncStore(subscribeReducedMotion, getReducedMotionSnapshot);
  const documentHidden = mascotUseSyncStore(subscribeDocumentHidden, getDocumentHiddenSnapshot);
  const windowFocused = mascotUseSyncStore(subscribeWindowFocused, getWindowFocusedSnapshot);

  const [loadedAtlas, setLoadedAtlas] = React.useState(null);
  const [loadedSeasonalAtlas, setLoadedSeasonalAtlas] = React.useState(null);
  const [isTyping, setIsTyping] = React.useState(false);
  const [isSleeping, setIsSleeping] = React.useState(false);
  const [petActive, setPetActive] = React.useState(false);
  const [celebrateActive, setCelebrateActive] = React.useState(false);
  const [errorActive] = React.useState(false);
  const [switchHopActive, setSwitchHopActive] = React.useState(false);
  const [showHarnessBadge, setShowHarnessBadge] = React.useState(false);
  const [easterEggActive, setEasterEggActive] = React.useState(false);
  const [seasonalVisitRatio, setSeasonalVisitRatio] = React.useState(null);
  const [seasonalPhase, setSeasonalPhase] = React.useState("none");
  const [facingDirection, setFacingDirection] = React.useState("right");
  const [petBubble, setPetBubble] = React.useState(null);

  const mascotInstanceRef = React.useRef(null);
  if (!mascotInstanceRef.current) mascotInstanceRef.current = "dsh-mascot-" + Math.random().toString(36).slice(2, 8);
  const mascotInstanceKey = mascotInstanceRef.current;
  const stageRef = React.useRef(null);
  const anchorRef = React.useRef(null);
  const canvasRef = React.useRef(null);
  const dragRafRef = React.useRef(null);
  const previousPromptLengthRef = React.useRef(promptLength);
  const previousWorkingRef = React.useRef(isWorking);
  const previousHarnessIdRef = React.useRef(null);
  const previousSeasonalRowRef = React.useRef(undefined);
  const lastHandledInteractionSeqRef = React.useRef(
    seasonalExchange.lastInteraction ? seasonalExchange.lastInteraction.seq : 0
  );
  const petTimerRef = React.useRef(null);
  const petBubbleTimerRef = React.useRef(null);
  const easterTimerRef = React.useRef(null);
  const seasonalTimersRef = React.useRef([]);
  const homePositionRatioRef = React.useRef(store.config.positionXRatio);
  const seasonalVisitRatioRef = React.useRef(seasonalVisitRatio);
  const activeHarnessIdRef = React.useRef("deepseek");
  const latestInteractionSeqRef = React.useRef(
    seasonalExchange.lastInteraction ? seasonalExchange.lastInteraction.seq : 0
  );
  const easterTapTimestampsRef = React.useRef([]);
  const lastEasterTriggeredAtRef = React.useRef(0);
  const dragStateRef = React.useRef(null);
  const skipNextSyntheticClickRef = React.useRef(false);
  const previousBridgeGenerationRef = React.useRef(
    typeof seasonalExchange.bridgeGeneration === "number" ? seasonalExchange.bridgeGeneration : 0
  );
  const seasonalActivityEpochRef = React.useRef(0);
  const stageEnabledRef = React.useRef(false);
  const seasonalInteractionEnabledRef = React.useRef(false);
  const seasonalSceneActiveRef = React.useRef(false);

  React.useEffect(() => {
    homePositionRatioRef.current = store.config.positionXRatio;
    seasonalVisitRatioRef.current = seasonalVisitRatio;
  }, [store.config.positionXRatio, seasonalVisitRatio]);

  const clearSeasonalTimers = React.useCallback(() => {
    seasonalActivityEpochRef.current += 1;
    for (const id of seasonalTimersRef.current) window.clearTimeout(id);
    seasonalTimersRef.current = [];
  }, []);

  const scheduleSeasonalTimer = React.useCallback((cb, delayMs) => {
    const epochAtSchedule = seasonalActivityEpochRef.current;
    const id = window.setTimeout(() => {
      seasonalTimersRef.current = seasonalTimersRef.current.filter((x) => x !== id);
      if (epochAtSchedule !== seasonalActivityEpochRef.current) return;
      if (!stageEnabledRef.current || !seasonalInteractionEnabledRef.current) return;
      cb();
    }, delayMs);
    seasonalTimersRef.current.push(id);
  }, []);

  const cancelSeasonalActivity = React.useCallback((options) => {
    clearSeasonalTimers();
    setSeasonalPhase("none");
    if (!(options && options.keepVisitRatio)) setSeasonalVisitRatio(null);
    setFacingDirection("right");
  }, [clearSeasonalTimers]);

  const harnessResolution = resolveComposerMascotHarness({ selectedModel, canonicalHarnessId });
  const detectedHarnessId = harnessResolution.harnessId;
  const detectedHarnessLabel = harnessResolution.source === "model"
    ? harnessResolution.displayLabel
    : resolveMascotDisplayLabel(detectedHarnessId, store.catalog);
  const effectiveSelection = resolveEffectiveMascotSelection({
    detectedHarnessId,
    overrideHarnessId: store.config.overrideHarnessId,
    catalogEntries: store.catalog,
  });
  const activeHarnessId = effectiveSelection.effectiveHarnessId;
  const isMascotOverridden = effectiveSelection.isOverridden;
  const activeHarnessLabel = isMascotOverridden
    ? resolveMascotDisplayLabel(activeHarnessId, store.catalog)
    : detectedHarnessLabel;
  const targetAtlasEntry = resolveMascotAtlasTarget(activeHarnessId, store.catalog, store.defaultHarnessId);
  const targetAtlasHarnessId = targetAtlasEntry ? targetAtlasEntry.harnessId : null;

  const stageEnabled = !hidden && store.ready && store.config.enabled && targetAtlasHarnessId !== null;
  stageEnabledRef.current = stageEnabled;
  seasonalInteractionEnabledRef.current = Boolean(store.config.seasonalInteractionEnabled);
  seasonalSceneActiveRef.current = Boolean(seasonalExchange.snapshot && seasonalExchange.snapshot.active);

  React.useEffect(() => {
    if (stageEnabled) return;
    clearSeasonalTimers();
    setIsTyping(false);
    setIsSleeping(false);
    setPetActive(false);
    setCelebrateActive(false);
    setSwitchHopActive(false);
    setShowHarnessBadge(false);
    setEasterEggActive(false);
    setSeasonalPhase("none");
    setSeasonalVisitRatio(null);
    setFacingDirection("right");
    setPetBubble(null);
  }, [stageEnabled, clearSeasonalTimers]);

  // Base atlas fetch
  React.useEffect(() => {
    if (!stageEnabled || !targetAtlasHarnessId) return undefined;
    setLoadedAtlas((prev) => (prev && prev.harnessId === targetAtlasHarnessId ? prev : null));
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    void loadMascotAtlasImage(targetAtlasHarnessId, "base", ctrl ? ctrl.signal : undefined).then((img) => {
      if (!(ctrl && ctrl.signal.aborted) && img) {
        setLoadedAtlas({ harnessId: targetAtlasHarnessId, image: img });
      }
    });
    return () => { if (ctrl) ctrl.abort(); };
  }, [stageEnabled, targetAtlasHarnessId]);

  // Lazy-load 17-row seasonal atlas only when seasonal bridge is active
  const seasonalAtlasRequested =
    stageEnabled &&
    store.config.seasonalInteractionEnabled &&
    Boolean(seasonalExchange.snapshot && seasonalExchange.snapshot.active) &&
    Boolean(targetAtlasEntry && targetAtlasEntry.hasSeasonalAtlas);

  React.useEffect(() => {
    if (!seasonalAtlasRequested || !targetAtlasHarnessId) return undefined;
    setLoadedSeasonalAtlas((prev) => (prev && prev.harnessId === targetAtlasHarnessId ? prev : null));
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    void loadMascotAtlasImage(targetAtlasHarnessId, "seasonal", ctrl ? ctrl.signal : undefined).then((img) => {
      if (!(ctrl && ctrl.signal.aborted) && img) {
        setLoadedSeasonalAtlas({ harnessId: targetAtlasHarnessId, image: img });
      }
    });
    return () => { if (ctrl) ctrl.abort(); };
  }, [seasonalAtlasRequested, targetAtlasHarnessId]);

  // Typing settle & 5m sleep timers
  React.useEffect(() => {
    if (!stageEnabled) return undefined;
    const changed = promptLength !== previousPromptLengthRef.current;
    previousPromptLengthRef.current = promptLength;
    const timers = [];
    if (changed && promptActive) {
      timers.push(window.setTimeout(() => { setIsTyping(true); setIsSleeping(false); }, 0));
      timers.push(window.setTimeout(() => setIsTyping(false), MASCOT_TYPING_SETTLE_MS));
    } else if (!promptActive) {
      timers.push(window.setTimeout(() => setIsTyping(false), 0));
    }
    if (isWorking || isWaiting || petActive) {
      timers.push(window.setTimeout(() => setIsSleeping(false), 0));
    } else {
      timers.push(window.setTimeout(() => setIsSleeping(true), MASCOT_SLEEP_IDLE_MS));
    }
    return () => { for (const id of timers) window.clearTimeout(id); };
  }, [isWaiting, isWorking, petActive, promptActive, promptLength, stageEnabled]);

  // Working -> Celebrate pulse
  React.useEffect(() => {
    if (!stageEnabled) return undefined;
    const wasWorking = previousWorkingRef.current;
    previousWorkingRef.current = isWorking;
    if (wasWorking && !isWorking) {
      const t1 = window.setTimeout(() => setCelebrateActive(true), 0);
      const t2 = window.setTimeout(() => setCelebrateActive(false), MASCOT_CELEBRATE_DURATION_MS);
      return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
    }
    return undefined;
  }, [isWorking, stageEnabled]);

  // Harness change hop + pill
  React.useEffect(() => {
    if (!stageEnabled) return undefined;
    const prev = previousHarnessIdRef.current;
    previousHarnessIdRef.current = activeHarnessId;
    if (prev === null || prev === activeHarnessId) return undefined;
    const t0 = window.setTimeout(() => {
      setIsSleeping(false);
      setShowHarnessBadge(true);
      if (!reducedMotion) setSwitchHopActive(true);
    }, 0);
    const t1 = window.setTimeout(() => setSwitchHopActive(false), 280);
    const t2 = window.setTimeout(() => setShowHarnessBadge(false), MASCOT_HARNESS_BADGE_MS);
    return () => { window.clearTimeout(t0); window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [activeHarnessId, reducedMotion, stageEnabled]);

  const seasonalRow = resolveSeasonalAtlasActivityRow(seasonalExchange.snapshot);
  const activeSeasonalImage =
    loadedSeasonalAtlas && targetAtlasHarnessId && loadedSeasonalAtlas.harnessId === targetAtlasHarnessId
      ? loadedSeasonalAtlas.image
      : null;
  const hasLoadedSeasonalAtlas =
    store.config.seasonalInteractionEnabled &&
    Boolean(seasonalExchange.snapshot && seasonalExchange.snapshot.active) &&
    activeSeasonalImage !== null &&
    Boolean(loadedAtlas && loadedAtlas.harnessId === targetAtlasHarnessId);

  const walkingActive = seasonalPhase === "walk_to_prop" || seasonalPhase === "walk_home";
  const seasonalPlayActive = seasonalPhase === "play_at_prop" || seasonalPhase === "idle_showcase";
  const fsmState = deriveMascotFsmState({
    isWorking,
    isWaiting,
    isTyping: isTyping && promptActive,
    isSleeping,
    petActive,
    celebrateActive,
    errorActive,
    walkingActive,
    seasonalPlayActive,
  });

  const renderSpec = getMascotRenderSpec(fsmState, store.config.mode, reducedMotion, {
    hasSeasonalAtlas: hasLoadedSeasonalAtlas,
    seasonalRow,
  });
  const loadedAtlasImage = loadedAtlas && loadedAtlas.harnessId === targetAtlasHarnessId ? loadedAtlas.image : null;
  const hostGpuDisabled = typeof document !== "undefined" && (
    document.documentElement.getAttribute("data-pmx-gpu") === "0" ||
    document.documentElement.getAttribute("data-prismux-gpu") === "0"
  );
  const animationSuspended = hostGpuDisabled || shouldSuspendMascotAnimation({
    documentHidden,
    windowFocused,
    reducedMotion,
    hasTopDrawerOverlap,
    fps: renderSpec.fps,
  });

  const festivalId = seasonalExchange.snapshot && seasonalExchange.snapshot.festival
    ? seasonalExchange.snapshot.festival.id
    : "none";
  const termId = seasonalExchange.snapshot && seasonalExchange.snapshot.solarTerm
    ? seasonalExchange.snapshot.solarTerm.id
    : "lichun";
  const seasonalSceneKey = festivalId + ":" + termId;
  const canOwnSeasonalBubble =
    stageEnabled &&
    loadedAtlasImage !== null &&
    store.config.seasonalInteractionEnabled &&
    !hasTopDrawerOverlap;

  React.useEffect(() => {
    const generation = typeof seasonalExchange.bridgeGeneration === "number" ? seasonalExchange.bridgeGeneration : 0;
    const previousGeneration = previousBridgeGenerationRef.current;
    previousBridgeGenerationRef.current = generation;
    const attachedAfterAbsence = Boolean(seasonalExchange.available) && (
      previousGeneration === 0 || generation !== previousGeneration
    );
    if (attachedAfterAbsence) {
      const baseline = typeof seasonalExchange.bridgeBaselineSeq === "number"
        ? seasonalExchange.bridgeBaselineSeq
        : (seasonalExchange.lastInteraction ? seasonalExchange.lastInteraction.seq : 0);
      lastHandledInteractionSeqRef.current = Math.max(lastHandledInteractionSeqRef.current, baseline);
      latestInteractionSeqRef.current = Math.max(latestInteractionSeqRef.current, baseline);
    }
    activeHarnessIdRef.current = activeHarnessId;
    if (seasonalExchange.lastInteraction) {
      latestInteractionSeqRef.current = Math.max(
        latestInteractionSeqRef.current,
        seasonalExchange.lastInteraction.seq
      );
    }
  }, [
    activeHarnessId, seasonalExchange.available, seasonalExchange.bridgeBaselineSeq,
    seasonalExchange.bridgeGeneration, seasonalExchange.lastInteraction,
  ]);

  React.useEffect(() => {
    registerActiveMascotViaExchange(canOwnSeasonalBubble, mascotInstanceKey, activeHarnessId);
    return () => registerActiveMascotViaExchange(false, mascotInstanceKey);
  }, [activeHarnessId, canOwnSeasonalBubble, mascotInstanceKey, seasonalExchange.available]);

  const clearPetBubble = React.useCallback(() => {
    if (petBubbleTimerRef.current !== null) {
      window.clearTimeout(petBubbleTimerRef.current);
      petBubbleTimerRef.current = null;
    }
    setPetBubble(null);
  }, []);

  React.useEffect(() => {
    lastHandledInteractionSeqRef.current = Math.max(
      lastHandledInteractionSeqRef.current,
      latestInteractionSeqRef.current
    );
    const id = window.setTimeout(() => { clearPetBubble(); cancelSeasonalActivity(); }, 0);
    return () => window.clearTimeout(id);
  }, [activeHarnessId, cancelSeasonalActivity, clearPetBubble, seasonalSceneKey]);

  const showPetBubbleMessage = React.useCallback((input) => {
    setPetBubble(input);
    if (petBubbleTimerRef.current !== null) window.clearTimeout(petBubbleTimerRef.current);
    petBubbleTimerRef.current = window.setTimeout(() => {
      petBubbleTimerRef.current = null;
      setPetBubble((prev) => (prev && prev.seq === input.seq ? null : prev));
    }, MASCOT_PET_BUBBLE_DURATION_MS);
  }, []);

  // Cancel seasonal timers on interrupt
  React.useEffect(() => {
    if (seasonalPhase === "none") return undefined;
    const cancelAll =
      !stageEnabled ||
      !store.config.seasonalInteractionEnabled ||
      !(seasonalExchange.snapshot && seasonalExchange.snapshot.active) ||
      isWorking || isWaiting || errorActive;
    const cancelShowcase = seasonalPhase === "idle_showcase" && isTyping && promptActive;
    if (!cancelAll && !cancelShowcase) return undefined;
    const id = window.setTimeout(() => cancelSeasonalActivity(), 0);
    return () => window.clearTimeout(id);
  }, [
    cancelSeasonalActivity, errorActive, isTyping, isWaiting, isWorking, promptActive,
    seasonalExchange.snapshot, seasonalPhase, stageEnabled, store.config.seasonalInteractionEnabled,
  ]);

  const triggerSeasonalPlayWithProp = React.useCallback((action) => {
    const prop = seasonalExchange.registeredProp;
    if (
      !stageEnabledRef.current ||
      !store.config.seasonalInteractionEnabled ||
      !(seasonalExchange.snapshot && seasonalExchange.snapshot.active) ||
      !prop
    ) {
      return;
    }
    const startX = seasonalVisitRatioRef.current !== null ? seasonalVisitRatioRef.current : homePositionRatioRef.current;
    const stageWidthPx = (stageRef.current && stageRef.current.clientWidth) || prop.stageWidthPx || 640;
    const visitX = computeMascotPropVisitRatio({
      propAnchorXRatio: prop.anchorXRatio,
      propWidthPx: prop.propWidthPx,
      stageWidthPx,
      mascotSizePx: store.config.sizePx,
    });
    const petCenterAtVisit = visitX + store.config.sizePx / (2 * Math.max(240, stageWidthPx));
    clearSeasonalTimers();
    setIsSleeping(false);

    const canContinueSeasonalActivity = () => (
      stageEnabledRef.current &&
      seasonalInteractionEnabledRef.current &&
      seasonalSceneActiveRef.current
    );

    const startWalkHome = () => {
      if (!canContinueSeasonalActivity()) {
        cancelSeasonalActivity();
        return;
      }
      const homeX = homePositionRatioRef.current;
      if (reducedMotion || Math.abs(homeX - visitX) < 0.02) {
        setSeasonalVisitRatio(null);
        setSeasonalPhase("none");
        setFacingDirection("right");
        return;
      }
      setFacingDirection(resolveWalkFacingDirection(visitX, homeX));
      setSeasonalPhase("walk_home");
      setSeasonalVisitRatio(null);
      scheduleSeasonalTimer(() => {
        setSeasonalPhase("none");
        setFacingDirection("right");
      }, MASCOT_SEASONAL_WALK_MS);
    };

    const startPlayAtProp = () => {
      if (!canContinueSeasonalActivity()) {
        cancelSeasonalActivity();
        return;
      }
      setFacingDirection(resolveWalkFacingDirection(petCenterAtVisit, prop.anchorXRatio));
      setSeasonalPhase("play_at_prop");
      interactSeasonalPropViaExchange({
        propId: prop.propId,
        actor: "pet",
        petHarnessId: activeHarnessIdRef.current,
        action,
      });
      scheduleSeasonalTimer(startWalkHome, MASCOT_SEASONAL_PLAY_MS);
    };

    if (action === "drag-play" || reducedMotion || Math.abs(visitX - startX) < 0.02) {
      setSeasonalVisitRatio(visitX);
      setFacingDirection(resolveWalkFacingDirection(petCenterAtVisit, prop.anchorXRatio));
      setSeasonalPhase("play_at_prop");
      scheduleSeasonalTimer(() => {
        if (!canContinueSeasonalActivity()) {
          cancelSeasonalActivity();
          return;
        }
        interactSeasonalPropViaExchange({
          propId: prop.propId,
          actor: "pet",
          petHarnessId: activeHarnessIdRef.current,
          action,
        });
      }, 80);
      scheduleSeasonalTimer(startWalkHome, MASCOT_SEASONAL_PLAY_MS);
      return;
    }

    setFacingDirection(resolveWalkFacingDirection(startX, visitX));
    setSeasonalPhase("walk_to_prop");
    setSeasonalVisitRatio(visitX);
    scheduleSeasonalTimer(startPlayAtProp, MASCOT_SEASONAL_WALK_MS);
  }, [
    cancelSeasonalActivity, clearSeasonalTimers, reducedMotion, scheduleSeasonalTimer,
    seasonalExchange.registeredProp, seasonalExchange.snapshot,
    store.config.seasonalInteractionEnabled, store.config.sizePx,
  ]);

  // Bidirectional bridge interaction handling
  const latestInteraction = seasonalExchange.lastInteraction;
  React.useEffect(() => {
    if (!latestInteraction) return undefined;
    if (!canOwnSeasonalBubble) {
      // 伴宠明确让出气泡期间（关闭节气互动 / 抽屉遮挡 / 舞台停用）发生的互动只推进基线，
      // 恢复后不重放旧互动；仅图集仍在加载时保留这次互动，待就绪后正常响应。
      if (!stageEnabled || !store.config.seasonalInteractionEnabled || hasTopDrawerOverlap) {
        lastHandledInteractionSeqRef.current = Math.max(lastHandledInteractionSeqRef.current, latestInteraction.seq);
      }
      return undefined;
    }
    if (latestInteraction.seq <= lastHandledInteractionSeqRef.current) return undefined;
    lastHandledInteractionSeqRef.current = latestInteraction.seq;
    if (latestInteraction.actor === "pet") {
      const id = window.setTimeout(() => {
        showPetBubbleMessage({
          seq: latestInteraction.seq,
          harnessId: activeHarnessIdRef.current,
          sceneKey: seasonalSceneKey,
          messageZh: latestInteraction.messageZh,
          messageEn: latestInteraction.messageEn,
          actionLabelZh: latestInteraction.actionLabelZh,
          actionLabelEn: latestInteraction.actionLabelEn,
        });
      }, 0);
      return () => window.clearTimeout(id);
    }
    if (latestInteraction.actor === "user") {
      const canSummon =
        !isWorking && !isWaiting && !errorActive &&
        dragStateRef.current === null &&
        seasonalExchange.registeredProp !== null &&
        (seasonalPhase === "none" || seasonalPhase === "idle_showcase");
      const id = window.setTimeout(() => {
        if (canSummon) {
          triggerSeasonalPlayWithProp("user-summon");
        } else {
          showPetBubbleMessage({
            seq: latestInteraction.seq,
            harnessId: activeHarnessIdRef.current,
            sceneKey: seasonalSceneKey,
            messageZh: latestInteraction.messageZh,
            messageEn: latestInteraction.messageEn,
            actionLabelZh: null,
            actionLabelEn: null,
          });
        }
      }, 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [
    canOwnSeasonalBubble, errorActive, hasTopDrawerOverlap, isWaiting, isWorking, latestInteraction,
    seasonalExchange.registeredProp, seasonalPhase, seasonalSceneKey,
    showPetBubbleMessage, stageEnabled, store.config.seasonalInteractionEnabled, triggerSeasonalPlayWithProp,
  ]);

  // Autonomous seasonal patrol every 95s
  React.useEffect(() => {
    if (
      !stageEnabled || !store.config.seasonalInteractionEnabled ||
      !(seasonalExchange.snapshot && seasonalExchange.snapshot.active) ||
      !seasonalExchange.registeredProp || animationSuspended ||
      isWorking || isWaiting || isSleeping || reducedMotion
    ) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      if (dragStateRef.current !== null) return;
      triggerSeasonalPlayWithProp("autonomous-play");
    }, 95_000);
    return () => window.clearInterval(timer);
  }, [
    animationSuspended, isSleeping, isWaiting, isWorking, reducedMotion,
    seasonalExchange.registeredProp, seasonalExchange.snapshot, stageEnabled,
    store.config.seasonalInteractionEnabled, triggerSeasonalPlayWithProp,
  ]);

  // Idle showcase of 17-row seasonal animation
  React.useEffect(() => {
    if (
      !stageEnabled || !hasLoadedSeasonalAtlas || seasonalRow === null ||
      animationSuspended || isWorking || isWaiting || isSleeping ||
      (isTyping && promptActive) || reducedMotion
    ) {
      previousSeasonalRowRef.current = seasonalRow;
      return undefined;
    }
    const triggerShowcase = () => {
      if (dragStateRef.current !== null) return;
      setSeasonalPhase((cur) => {
        if (cur !== "none") return cur;
        scheduleSeasonalTimer(() => {
          setSeasonalPhase((latest) => (latest === "idle_showcase" ? "none" : latest));
        }, MASCOT_SEASONAL_IDLE_SHOWCASE_MS);
        return "idle_showcase";
      });
    };
    const prevRow = previousSeasonalRowRef.current;
    previousSeasonalRowRef.current = seasonalRow;
    let tPreview = null;
    if (prevRow !== undefined && prevRow !== seasonalRow) {
      tPreview = window.setTimeout(triggerShowcase, 120);
    }
    const tPeriodic = window.setInterval(triggerShowcase, 38_000);
    return () => {
      if (tPreview !== null) window.clearTimeout(tPreview);
      window.clearInterval(tPeriodic);
    };
  }, [
    animationSuspended, hasLoadedSeasonalAtlas, isSleeping, isTyping, isWaiting, isWorking,
    promptActive, reducedMotion, scheduleSeasonalTimer, seasonalRow, stageEnabled,
  ]);

  // Imperative 2D Canvas blit loop
  React.useEffect(() => {
    if (!stageEnabled || !loadedAtlasImage || !canvasRef.current) return undefined;
    return mountMascotCanvasLoop({
      canvas: canvasRef.current,
      baseImage: loadedAtlasImage,
      seasonalImage: activeSeasonalImage,
      atlasPack: renderSpec.atlasPack,
      row: renderSpec.row,
      frameCount: renderSpec.frameCount,
      fps: renderSpec.fps,
      fsmState,
      facingDirection,
      animationSuspended,
    });
  }, [
    activeSeasonalImage, animationSuspended, facingDirection, fsmState,
    loadedAtlasImage, renderSpec.atlasPack, renderSpec.fps, renderSpec.frameCount,
    renderSpec.row, stageEnabled,
  ]);

  React.useEffect(() => () => {
    if (dragRafRef.current !== null && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    if (petTimerRef.current !== null) window.clearTimeout(petTimerRef.current);
    if (petBubbleTimerRef.current !== null) window.clearTimeout(petBubbleTimerRef.current);
    if (easterTimerRef.current !== null) window.clearTimeout(easterTimerRef.current);
    clearSeasonalTimers();
  }, [clearSeasonalTimers]);

  if (!stageEnabled || !loadedAtlasImage) return null;

  const activePositionRatio = seasonalVisitRatio !== null
    ? seasonalVisitRatio
    : store.config.positionXRatio;
  const displaySizePx = store.config.sizePx;
  const statusLabel = getMascotStatusText(fsmState);
  const postureTranslatePercent = switchHopActive
    ? "-12%"
    : renderSpec.posture === "peek"
      ? "2%"
      : renderSpec.posture === "sleep"
        ? "2%"
        : "0%";

  const handleMascotClickReaction = () => {
    if (seasonalPhase === "idle_showcase") cancelSeasonalActivity();
    setIsSleeping(false);
    setPetActive(true);
    if (petTimerRef.current !== null) window.clearTimeout(petTimerRef.current);
    petTimerRef.current = window.setTimeout(() => {
      petTimerRef.current = null;
      setPetActive(false);
    }, MASCOT_PET_DURATION_MS);

    // 五连击彩蛋：打开本仓库 GitHub 页面并弹出「求 Star」气泡
    const nowMs = Date.now();
    const tap = recordMascotEasterTap(easterTapTimestampsRef.current, nowMs);
    easterTapTimestampsRef.current = tap.timestamps;
    if (tap.triggered && nowMs - lastEasterTriggeredAtRef.current >= MASCOT_EASTER_EGG_COOLDOWN_MS) {
      lastEasterTriggeredAtRef.current = nowMs;
      setEasterEggActive(true);
      if (easterTimerRef.current !== null) window.clearTimeout(easterTimerRef.current);
      easterTimerRef.current = window.setTimeout(() => {
        easterTimerRef.current = null;
        setEasterEggActive(false);
      }, 3_200);
      openMascotEasterUrlSafely(resolveMascotEasterEggUrl());
    }
  };

  const triggerMascotLeftClick = () => {
    handleMascotClickReaction();
  };

  const openMascotBetaExtensionsSidebar = () => {
    if (typeof wallSidebarOpenTab === "function") {
      try { wallSidebarOpenTab("appearance", "beta"); return; } catch { /* ignore */ }
    }
  };

  const clearAnchorDragStyles = () => {
    if (dragRafRef.current !== null && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    const anchorEl = anchorRef.current;
    if (!anchorEl) return;
    anchorEl.style.transform = "";
    if (anchorEl.classList) {
      anchorEl.classList.remove("is-dragging");
      if (!reducedMotion) anchorEl.classList.add("is-animated");
    }
  };

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    if (e.currentTarget && typeof e.currentTarget.setPointerCapture === "function") {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    const stageWidth = stageRef.current ? stageRef.current.clientWidth : 0;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startRatio: activePositionRatio,
      stageWidth,
      latestRatio: activePositionRatio,
      latestDeltaPx: 0,
      moved: false,
    };
  };

  const handlePointerMove = (e) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const stageWidth = drag.stageWidth || (stageRef.current ? stageRef.current.clientWidth : 0);
    if (stageWidth <= 0) return;
    drag.stageWidth = stageWidth;
    const deltaX = e.clientX - drag.startClientX;
    if (!drag.moved && Math.abs(deltaX) > 4) {
      drag.moved = true;
      if (seasonalPhase !== "none") cancelSeasonalActivity({ keepVisitRatio: true });
      const anchorEl = anchorRef.current;
      if (anchorEl && anchorEl.classList) {
        anchorEl.classList.remove("is-animated");
        anchorEl.classList.add("is-dragging");
      }
    }
    if (drag.moved) {
      const nextRatio = clampMascotPositionRatio(drag.startRatio + deltaX / stageWidth);
      drag.latestRatio = nextRatio;
      drag.latestDeltaPx = (nextRatio - drag.startRatio) * stageWidth;
      if (dragRafRef.current === null) {
        const scheduleRaf = typeof window.requestAnimationFrame === "function"
          ? window.requestAnimationFrame
          : (fn) => window.setTimeout(fn, 0);
        dragRafRef.current = scheduleRaf(() => {
          dragRafRef.current = null;
          const activeDrag = dragStateRef.current;
          const anchorEl = anchorRef.current;
          if (!activeDrag || !anchorEl) return;
          anchorEl.style.transform = "translate3d(" + activeDrag.latestDeltaPx.toFixed(1) + "px, 0, 0)";
        });
      }
    }
  };

  const handlePointerUp = (e) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (dragRafRef.current !== null && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    if (e.currentTarget && typeof e.currentTarget.hasPointerCapture === "function" && e.currentTarget.hasPointerCapture(e.pointerId)) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    if (drag.moved) {
      cancelSeasonalActivity();
      const committed = clampMascotPositionRatio(drag.latestRatio);
      const anchorEl = anchorRef.current;
      if (anchorEl) {
        anchorEl.style.left = (committed * 100).toFixed(2) + "%";
        anchorEl.style.transform = "";
      }
      void persistMascotConfigPatch({ positionXRatio: committed });
      const activeProp = seasonalExchange.registeredProp;
      const stageW = drag.stageWidth || (stageRef.current && stageRef.current.clientWidth) || (activeProp && activeProp.stageWidthPx) || 640;
      const scheduleRaf = typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame
        : (fn) => window.setTimeout(fn, 0);
      scheduleRaf(() => {
        if (!dragStateRef.current) clearAnchorDragStyles();
      });
      const petCenterRatio = committed + displaySizePx / (2 * Math.max(240, stageW));
      if (
        store.config.seasonalInteractionEnabled &&
        seasonalExchange.snapshot && seasonalExchange.snapshot.active &&
        activeProp &&
        Math.abs(petCenterRatio - activeProp.anchorXRatio) <= 0.16
      ) {
        triggerSeasonalPlayWithProp("drag-play");
      }
      skipNextSyntheticClickRef.current = true;
    } else {
      clearAnchorDragStyles();
      skipNextSyntheticClickRef.current = true;
      triggerMascotLeftClick();
    }
  };

  const handlePointerCancel = () => {
    dragStateRef.current = null;
    cancelSeasonalActivity();
    clearAnchorDragStyles();
  };

  const isSolemnQingming = Boolean(
    seasonalExchange.snapshot && seasonalExchange.snapshot.festival && seasonalExchange.snapshot.festival.tone === "solemn"
  );
  const showActivePetSpeechBubble =
    petBubble !== null &&
    petBubble.harnessId === activeHarnessId &&
    petBubble.sceneKey === seasonalSceneKey &&
    !hasTopDrawerOverlap &&
    !easterEggActive;

  const playModeAttr = seasonalPhase === "play_at_prop"
    ? "play_at_prop"
    : seasonalPhase === "idle_showcase"
      ? "idle_showcase"
      : "none";

  return React.createElement("div", {
    ref: stageRef,
    "data-composer-mascot-stage": "true",
    "data-composer-mascot-harness": activeHarnessId,
    "data-composer-mascot-detected-harness": detectedHarnessId,
    "data-composer-mascot-override": isMascotOverridden ? "true" : "false",
    "data-composer-mascot-state": fsmState,
    "data-composer-mascot-posture": renderSpec.posture,
    "data-composer-mascot-atlas-pack": renderSpec.atlasPack,
    "data-composer-mascot-facing": facingDirection,
    "data-composer-mascot-play-mode": playModeAttr,
    className: "we-pmx-mascot-stage" + (hasTopDrawerOverlap ? " is-hidden" : ""),
    style: { height: displaySizePx + "px" },
  },
    React.createElement("div", {
      ref: anchorRef,
      className: "we-pmx-mascot-anchor" + (!reducedMotion ? " is-animated" : ""),
      style: {
        left: (activePositionRatio * 100).toFixed(2) + "%",
        width: displaySizePx + "px",
        height: displaySizePx + "px",
      },
    },
      showActivePetSpeechBubble && petBubble ? React.createElement(ComposerMascotSpeechBubble, {
        key: petBubble.seq,
        message: isZh ? petBubble.messageZh : petBubble.messageEn,
        actionLabel: seasonalPhase === "play_at_prop"
          ? (isZh ? petBubble.actionLabelZh : petBubble.actionLabelEn)
          : null,
        accentColor: targetAtlasEntry ? targetAtlasEntry.accentColor : "#3B82F6",
        positionRatio: activePositionRatio,
        solemn: isSolemnQingming,
      }) : null,

      (showHarnessBadge || petActive || easterEggActive) && !showActivePetSpeechBubble && !hasTopDrawerOverlap
        ? React.createElement("div", {
            role: "status",
            "aria-live": "polite",
            "data-composer-mascot-easter": easterEggActive ? "github-star" : undefined,
            className: "we-pmx-mascot-status-pill" + (easterEggActive ? " is-easter" : "") + (mascotIsDarkTheme() ? "" : " is-light"),
          }, easterEggActive
            ? mascotT("✨ 求求啦！去 GitHub 点颗小星星 Star 一下吧～")
            : activeHarnessLabel + " · " + statusLabel)
        : null,

      !reducedMotion && renderSpec.showTypingDots && !hasTopDrawerOverlap && !showHarnessBadge && !petActive
        ? React.createElement("div", {
            "aria-hidden": "true",
            className: "we-pmx-mascot-typing-dots",
            style: { bottom: renderSpec.posture === "peek" ? "74%" : "96%" },
          },
            React.createElement("span", { className: "we-pmx-mascot-tdot" }),
            React.createElement("span", { className: "we-pmx-mascot-tdot is-d2" }),
            React.createElement("span", { className: "we-pmx-mascot-tdot is-d3" })
          )
        : null,

      renderSpec.showSleepZzz && !hasTopDrawerOverlap && !showHarnessBadge && !petActive
        ? React.createElement("span", {
            "aria-hidden": "true",
            className: "we-pmx-mascot-sleep-zzz",
          }, "zZ")
        : null,

      React.createElement("div", { className: "we-pmx-mascot-clip" },
        React.createElement("button", {
          type: "button",
          disabled: hasTopDrawerOverlap,
          "aria-label": activeHarnessLabel + " (" + statusLabel + ")",
          "data-composer-mascot-button": "true",
          onPointerDown: handlePointerDown,
          onPointerMove: handlePointerMove,
          onPointerUp: handlePointerUp,
          onPointerCancel: handlePointerCancel,
          onClick: (e) => {
            if (skipNextSyntheticClickRef.current) {
              skipNextSyntheticClickRef.current = false;
              return;
            }
            if (e && typeof e.detail === "number" && e.detail > 0) return;
            triggerMascotLeftClick();
          },
          onKeyDown: (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              skipNextSyntheticClickRef.current = true;
              triggerMascotLeftClick();
            } else if ((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") {
              e.preventDefault();
              openMascotBetaExtensionsSidebar();
            }
          },
          onContextMenu: (e) => {
            e.preventDefault();
            openMascotBetaExtensionsSidebar();
          },
          className: "we-pmx-mascot-btn",
          style: { transform: "translateY(" + postureTranslatePercent + ")" },
        },
          React.createElement("canvas", {
            ref: canvasRef,
            width: MASCOT_ATLAS_FRAME_PX,
            height: MASCOT_ATLAS_FRAME_PX,
            className: "we-pmx-mascot-canvas",
          })
        )
      )
    )
  );
}

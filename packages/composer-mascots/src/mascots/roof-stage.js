/**
 * packages/composer-mascots/src/mascots/roof-stage.js
 *
 * 屋檐像素灵宠主舞台（80x80 最近邻 HiDPI 帧图循环、横移定位、单击切换壁纸侧边栏、
 * 5 连击 GitHub 求 Star 彩蛋、以及经全局交换总线协作季节道具互动）。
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
    isWorking,
    isWaiting,
    hasTopDrawerOverlap,
    promptLength,
    promptActive,
    hidden,
  } = props;

  if (typeof weOnLocaleChange === "function") {
    const [, setLocTick] = React.useState(0);
    React.useEffect(() => weOnLocaleChange(() => setLocTick((x) => x + 1)), []);
  }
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
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [dragRatio, setDragRatio] = React.useState(null);
  const [seasonalVisitRatio, setSeasonalVisitRatio] = React.useState(null);
  const [seasonalPhase, setSeasonalPhase] = React.useState("none");
  const [facingDirection, setFacingDirection] = React.useState("right");
  const [petBubble, setPetBubble] = React.useState(null);

  const mascotInstanceKey = React.useId ? React.useId() : "dsh-mascot";
  const stageRef = React.useRef(null);
  const canvasRef = React.useRef(null);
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

  React.useEffect(() => {
    homePositionRatioRef.current = store.config.positionXRatio;
    seasonalVisitRatioRef.current = seasonalVisitRatio;
  }, [store.config.positionXRatio, seasonalVisitRatio]);

  const clearSeasonalTimers = React.useCallback(() => {
    for (const id of seasonalTimersRef.current) window.clearTimeout(id);
    seasonalTimersRef.current = [];
  }, []);

  const scheduleSeasonalTimer = React.useCallback((cb, delayMs) => {
    const id = window.setTimeout(() => {
      seasonalTimersRef.current = seasonalTimersRef.current.filter((x) => x !== id);
      cb();
    }, delayMs);
    seasonalTimersRef.current.push(id);
  }, []);

  const cancelSeasonalActivity = React.useCallback(() => {
    clearSeasonalTimers();
    setSeasonalPhase("none");
    setSeasonalVisitRatio(null);
    setFacingDirection("right");
  }, [clearSeasonalTimers]);

  const harnessResolution = resolveComposerMascotHarness({ selectedModel });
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

  // Base atlas fetch
  React.useEffect(() => {
    if (!stageEnabled || !targetAtlasHarnessId) return undefined;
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

  // Escape & outside pointer closes quick menu
  React.useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setMenuOpen(false); };
    const onDown = (e) => { if (stageRef.current && !stageRef.current.contains(e.target)) setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [menuOpen]);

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
  const loadedAtlasImage = loadedAtlas ? loadedAtlas.image : null;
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
    activeHarnessIdRef.current = activeHarnessId;
    latestInteractionSeqRef.current = seasonalExchange.lastInteraction
      ? seasonalExchange.lastInteraction.seq
      : latestInteractionSeqRef.current;
  }, [activeHarnessId, seasonalExchange.lastInteraction]);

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
      !store.config.seasonalInteractionEnabled ||
      !(seasonalExchange.snapshot && seasonalExchange.snapshot.active) ||
      isWorking || isWaiting || errorActive;
    const cancelShowcase = seasonalPhase === "idle_showcase" && isTyping && promptActive;
    if (!cancelAll && !cancelShowcase) return undefined;
    const id = window.setTimeout(() => cancelSeasonalActivity(), 0);
    return () => window.clearTimeout(id);
  }, [
    cancelSeasonalActivity, errorActive, isTyping, isWaiting, isWorking, promptActive,
    seasonalExchange.snapshot, seasonalPhase, store.config.seasonalInteractionEnabled,
  ]);

  const triggerSeasonalPlayWithProp = React.useCallback((action) => {
    const prop = seasonalExchange.registeredProp;
    if (!store.config.seasonalInteractionEnabled || !(seasonalExchange.snapshot && seasonalExchange.snapshot.active) || !prop) {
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

    const startWalkHome = () => {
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
    clearSeasonalTimers, reducedMotion, scheduleSeasonalTimer,
    seasonalExchange.registeredProp, seasonalExchange.snapshot,
    store.config.seasonalInteractionEnabled, store.config.sizePx,
  ]);

  // Bidirectional bridge interaction handling
  const latestInteraction = seasonalExchange.lastInteraction;
  React.useEffect(() => {
    if (!canOwnSeasonalBubble || !latestInteraction) return undefined;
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
    canOwnSeasonalBubble, errorActive, isWaiting, isWorking, latestInteraction,
    seasonalExchange.registeredProp, seasonalPhase, seasonalSceneKey,
    showPetBubbleMessage, triggerSeasonalPlayWithProp,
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
      if (dragStateRef.current !== null || menuOpen) return;
      triggerSeasonalPlayWithProp("autonomous-play");
    }, 95_000);
    return () => window.clearInterval(timer);
  }, [
    animationSuspended, isSleeping, isWaiting, isWorking, menuOpen, reducedMotion,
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
      if (dragStateRef.current !== null || menuOpen) return;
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
    menuOpen, promptActive, reducedMotion, scheduleSeasonalTimer, seasonalRow, stageEnabled,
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
    if (petTimerRef.current !== null) window.clearTimeout(petTimerRef.current);
    if (petBubbleTimerRef.current !== null) window.clearTimeout(petBubbleTimerRef.current);
    if (easterTimerRef.current !== null) window.clearTimeout(easterTimerRef.current);
    clearSeasonalTimers();
  }, [clearSeasonalTimers]);

  if (!stageEnabled || !loadedAtlasImage) return null;

  const activePositionRatio = dragRatio !== null
    ? dragRatio
    : seasonalVisitRatio !== null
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

    // 1. 轻按单击等价旧版悬挂吉祥物：展开 / 收起壁纸侧边栏
    if (typeof wallSidebarToggle === "function") {
      try { wallSidebarToggle(); } catch { /* ignore */ }
    }

    // 2. 五连击彩蛋：打开本仓库 GitHub 页面并弹出「求 Star」气泡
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

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    if (e.currentTarget && typeof e.currentTarget.setPointerCapture === "function") {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startRatio: activePositionRatio,
      moved: false,
    };
  };

  const handlePointerMove = (e) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const stageWidth = stageRef.current ? stageRef.current.clientWidth : 0;
    if (stageWidth <= 0) return;
    const deltaX = e.clientX - drag.startClientX;
    if (!drag.moved && Math.abs(deltaX) > 5) {
      drag.moved = true;
      setMenuOpen(false);
      if (seasonalPhase !== "none") cancelSeasonalActivity();
    }
    if (drag.moved) {
      setDragRatio(clampMascotPositionRatio(drag.startRatio + deltaX / stageWidth));
    }
  };

  const handlePointerUp = (e) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (e.currentTarget && typeof e.currentTarget.hasPointerCapture === "function" && e.currentTarget.hasPointerCapture(e.pointerId)) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    if (drag.moved) {
      const committed = clampMascotPositionRatio(dragRatio !== null ? dragRatio : drag.startRatio);
      setDragRatio(null);
      void persistMascotConfigPatch({ positionXRatio: committed });
      const activeProp = seasonalExchange.registeredProp;
      const stageW = (stageRef.current && stageRef.current.clientWidth) || (activeProp && activeProp.stageWidthPx) || 640;
      const petCenterRatio = committed + displaySizePx / (2 * Math.max(240, stageW));
      if (
        store.config.seasonalInteractionEnabled &&
        seasonalExchange.snapshot && seasonalExchange.snapshot.active &&
        activeProp &&
        Math.abs(petCenterRatio - activeProp.anchorXRatio) <= 0.16
      ) {
        triggerSeasonalPlayWithProp("drag-play");
      }
    } else {
      handleMascotClickReaction();
    }
  };

  const menuAlignRight = activePositionRatio > 0.55;
  const isSolemnQingming = Boolean(
    seasonalExchange.snapshot && seasonalExchange.snapshot.festival && seasonalExchange.snapshot.festival.tone === "solemn"
  );
  const showActivePetSpeechBubble =
    petBubble !== null &&
    petBubble.harnessId === activeHarnessId &&
    petBubble.sceneKey === seasonalSceneKey &&
    !hasTopDrawerOverlap &&
    !menuOpen &&
    !easterEggActive;

  const seasonalSnap = seasonalExchange.snapshot || {};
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
      className: "we-pmx-mascot-anchor" + (dragRatio === null && !reducedMotion ? " is-animated" : ""),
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

      renderSpec.showTypingDots && !hasTopDrawerOverlap && !showHarnessBadge && !petActive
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
          onPointerCancel: () => { dragStateRef.current = null; setDragRatio(null); },
          onContextMenu: (e) => { e.preventDefault(); setMenuOpen((prev) => !prev); },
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
      ),

      menuOpen && !hasTopDrawerOverlap ? React.createElement(ComposerMascotQuickMenu, {
        menuAlignRight,
        activeHarnessId,
        activeHarnessLabel,
        detectedHarnessLabel,
        detectedHarnessId,
        isMascotOverridden,
        catalog: store.catalog,
        config: store.config,
        seasonalActive: Boolean(seasonalSnap.active),
        seasonalBadgeZh: seasonalSnap.badgeZh || "",
        seasonalBadgeEn: seasonalSnap.badgeEn || "",
        seasonalPropNameZh: seasonalSnap.propNameZh || "",
        seasonalPropNameEn: seasonalSnap.propNameEn || "",
        registeredProp: seasonalExchange.registeredProp,
        onSelectAuto: () => {
          setIsSleeping(false);
          void persistMascotConfigPatch({ overrideHarnessId: null });
        },
        onSelectMascot: (hid) => {
          setIsSleeping(false);
          void persistMascotConfigPatch({ overrideHarnessId: hid });
        },
        onSelectMode: (mode) => { void persistMascotConfigPatch({ mode }); },
        onSelectSize: (sizePx) => { void persistMascotConfigPatch({ sizePx }); },
        onToggleSeasonal: () => {
          void persistMascotConfigPatch({ seasonalInteractionEnabled: !store.config.seasonalInteractionEnabled });
        },
        onPlayWithSeasonalProp: () => {
          setMenuOpen(false);
          triggerSeasonalPlayWithProp("manual-play");
        },
        onResetSpot: () => {
          setMenuOpen(false);
          cancelSeasonalActivity();
          void persistMascotConfigPatch({ positionXRatio: MASCOT_DEFAULT_POSITION_RATIO });
        },
        onRest: () => {
          setMenuOpen(false);
          cancelSeasonalActivity();
          setPetActive(false);
          setIsSleeping(true);
        },
      }) : null
    )
  );
}

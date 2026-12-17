/**
 * packages/composer-mascots/src/mascots/fsm.js —— 10 态伴宠状态机、图集规格与季节活动行映射。
 */

const MASCOT_ATLAS_ROWS = {
  idleStand: 0,
  typingStand: 1,
  working: 2,
  waiting: 3,
  celebrate: 4,
  error: 5,
  sleep: 6,
  peek: 7,
  pet: 8,
};

const MASCOT_SEASONAL_ATLAS_ROWS = {
  walk: 0,
  "season:spring": 1,
  "season:summer": 2,
  "season:autumn": 3,
  "season:winter": 4,
  "festival:spring-festival": 5,
  "festival:lantern-festival": 6,
  "festival:qingming": 7,
  "festival:dragon-boat": 8,
  "festival:qixi": 9,
  "festival:mid-autumn": 10,
  "festival:double-ninth": 11,
  "festival:new-year": 12,
  "festival:valentines": 13,
  "festival:easter": 14,
  "festival:halloween": 15,
  "festival:christmas": 16,
};

const MASCOT_SEASONAL_ATLAS_ROW_COUNT = 17;
const MASCOT_ATLAS_COLUMNS = 6;
const MASCOT_ATLAS_FRAME_PX = 80;
const MASCOT_SLEEP_IDLE_MS = 5 * 60 * 1000;
const MASCOT_TYPING_SETTLE_MS = 2_400;
const MASCOT_PET_DURATION_MS = 2_200;
const MASCOT_CELEBRATE_DURATION_MS = 3_200;
const MASCOT_ERROR_DURATION_MS = 4_500;
const MASCOT_HARNESS_BADGE_MS = 2_000;
const MASCOT_SEASONAL_WALK_MS = 680;
const MASCOT_SEASONAL_PLAY_MS = 2_800;
const MASCOT_SEASONAL_IDLE_SHOWCASE_MS = 4_200;
const MASCOT_MIN_POSITION_RATIO = 0.04;
const MASCOT_MAX_POSITION_RATIO = 0.84;
const MASCOT_DEFAULT_POSITION_RATIO = 0.72;

function clampMascotPositionRatio(ratio) {
  if (!Number.isFinite(ratio)) return MASCOT_DEFAULT_POSITION_RATIO;
  const clamped = Math.min(MASCOT_MAX_POSITION_RATIO, Math.max(MASCOT_MIN_POSITION_RATIO, ratio));
  return Math.round(clamped * 1000) / 1000;
}

/** 计算伴宠访问季节道具时贴紧道具左缘（左空间不足时落到右缘）的目标横坐标比例。 */
function computeMascotPropVisitRatio(input) {
  const stageW = typeof input.stageWidthPx === "number" && Number.isFinite(input.stageWidthPx) && input.stageWidthPx > 0
    ? Math.max(240, input.stageWidthPx)
    : 640;
  const propW = typeof input.propWidthPx === "number" && Number.isFinite(input.propWidthPx) && input.propWidthPx > 0
    ? Math.max(24, input.propWidthPx)
    : 60;
  const mascotW = Math.max(32, input.mascotSizePx);
  const gap = typeof input.gapPx === "number" && Number.isFinite(input.gapPx) ? Math.max(0, input.gapPx) : 2;
  const propCenterPx = input.propAnchorXRatio * stageW;
  const propLeftPx = propCenterPx - propW / 2;
  const propRightPx = propCenterPx + propW / 2;
  const minLeftPx = MASCOT_MIN_POSITION_RATIO * stageW;
  const maxLeftPx = Math.min(MASCOT_MAX_POSITION_RATIO * stageW, Math.max(minLeftPx, stageW - mascotW - 4));
  const leftSidePetLeftPx = propLeftPx - mascotW - gap;
  if (leftSidePetLeftPx >= minLeftPx) {
    return clampMascotPositionRatio(leftSidePetLeftPx / stageW);
  }
  const rightSidePetLeftPx = Math.min(maxLeftPx, propRightPx + gap);
  return clampMascotPositionRatio(rightSidePetLeftPx / stageW);
}

/** 从季节快照解析 17 行季节图集中的专属动画行（1..16），节日优先于基础季节。 */
function resolveSeasonalAtlasActivityRow(snapshot) {
  if (!snapshot || snapshot.active === false) return null;
  if (snapshot.festival && snapshot.festival.id) {
    const festivalKey = "festival:" + snapshot.festival.id;
    if (Object.prototype.hasOwnProperty.call(MASCOT_SEASONAL_ATLAS_ROWS, festivalKey)) {
      return MASCOT_SEASONAL_ATLAS_ROWS[festivalKey];
    }
  }
  if (snapshot.season && snapshot.season.id) {
    const seasonKey = "season:" + snapshot.season.id;
    if (Object.prototype.hasOwnProperty.call(MASCOT_SEASONAL_ATLAS_ROWS, seasonKey)) {
      return MASCOT_SEASONAL_ATLAS_ROWS[seasonKey];
    }
  }
  return null;
}

/** 优先级状态机：pet > error > waiting > working > celebrate > walking > seasonal_play > typing > sleep > idle。 */
function deriveMascotFsmState(inputs) {
  if (inputs.petActive) return "pet";
  if (inputs.errorActive) return "error";
  if (inputs.isWaiting) return "waiting";
  if (inputs.isWorking) return "working";
  if (inputs.celebrateActive) return "celebrate";
  if (inputs.walkingActive) return "walking";
  if (inputs.seasonalPlayActive) return "seasonal_play";
  if (inputs.isTyping) return "typing";
  if (inputs.isSleeping) return "sleep";
  return "idle";
}

function resolveMascotAtlasColumns(imageNaturalWidth, fallbackCols) {
  const fb = fallbackCols === undefined ? MASCOT_ATLAS_COLUMNS : fallbackCols;
  if (typeof imageNaturalWidth === "number" && Number.isFinite(imageNaturalWidth) && imageNaturalWidth >= MASCOT_ATLAS_FRAME_PX) {
    return Math.max(1, Math.floor(imageNaturalWidth / MASCOT_ATLAS_FRAME_PX));
  }
  const safeFallback = typeof fb === "number" && Number.isFinite(fb) && fb >= 1 ? Math.floor(fb) : MASCOT_ATLAS_COLUMNS;
  return Math.max(1, safeFallback);
}

function getMascotRenderSpec(state, mode, reducedMotion, options) {
  const peekFirst = mode === "peek-first";
  const seasonalReady = Boolean(options && options.hasSeasonalAtlas === true);
  const colsCandidate = options ? (options.frameCount !== undefined ? options.frameCount : options.cols) : undefined;
  const frameCount = typeof colsCandidate === "number" && Number.isFinite(colsCandidate) && colsCandidate >= 1
    ? Math.floor(colsCandidate)
    : MASCOT_ATLAS_COLUMNS;
  switch (state) {
    case "idle":
      return {
        state,
        atlasPack: "base",
        row: peekFirst ? MASCOT_ATLAS_ROWS.peek : MASCOT_ATLAS_ROWS.idleStand,
        frameCount,
        fps: reducedMotion ? 0 : 3.4,
        posture: peekFirst ? "peek" : "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
    case "typing":
      return {
        state,
        atlasPack: "base",
        row: peekFirst ? MASCOT_ATLAS_ROWS.peek : MASCOT_ATLAS_ROWS.typingStand,
        frameCount,
        fps: reducedMotion ? 0 : 4.5,
        posture: peekFirst ? "peek" : "stand",
        showTypingDots: !reducedMotion,
        showSleepZzz: false,
      };
    case "working":
      return {
        state,
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.working,
        frameCount,
        fps: reducedMotion ? 0 : 7.2,
        posture: "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
    case "waiting":
      return {
        state,
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.waiting,
        frameCount,
        fps: reducedMotion ? 0 : 4.2,
        posture: "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
    case "celebrate":
      return {
        state,
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.celebrate,
        frameCount,
        fps: reducedMotion ? 0 : 7.2,
        posture: "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
    case "error":
      return {
        state,
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.error,
        frameCount,
        fps: reducedMotion ? 0 : 5.5,
        posture: "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
    case "sleep":
      return {
        state,
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.sleep,
        frameCount,
        fps: 0,
        posture: "sleep",
        showTypingDots: false,
        showSleepZzz: true,
      };
    case "pet":
      return {
        state,
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.pet,
        frameCount,
        fps: reducedMotion ? 0 : 6.5,
        posture: "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
    case "walking":
      if (seasonalReady) {
        return {
          state,
          atlasPack: "seasonal",
          row: MASCOT_SEASONAL_ATLAS_ROWS.walk,
          frameCount,
          fps: reducedMotion ? 0 : 8.5,
          posture: "stand",
          showTypingDots: false,
          showSleepZzz: false,
        };
      }
      return {
        state,
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.celebrate,
        frameCount,
        fps: reducedMotion ? 0 : 7.2,
        posture: "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
    case "seasonal_play": {
      const candidateRow = options ? options.seasonalRow : null;
      if (
        seasonalReady &&
        typeof candidateRow === "number" &&
        Number.isInteger(candidateRow) &&
        candidateRow >= 1 &&
        candidateRow < MASCOT_SEASONAL_ATLAS_ROW_COUNT
      ) {
        return {
          state,
          atlasPack: "seasonal",
          row: candidateRow,
          frameCount,
          fps: reducedMotion ? 0 : 6.2,
          posture: "stand",
          showTypingDots: false,
          showSleepZzz: false,
        };
      }
      return {
        state,
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.celebrate,
        frameCount,
        fps: reducedMotion ? 0 : 7.2,
        posture: "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
    }
    default:
      return {
        state: "idle",
        atlasPack: "base",
        row: MASCOT_ATLAS_ROWS.idleStand,
        frameCount,
        fps: reducedMotion ? 0 : 3.4,
        posture: "stand",
        showTypingDots: false,
        showSleepZzz: false,
      };
  }
}

function shouldSuspendMascotAnimation(input) {
  return Boolean(
    input.documentHidden ||
    !input.windowFocused ||
    input.reducedMotion ||
    input.hasTopDrawerOverlap ||
    input.fps <= 0
  );
}

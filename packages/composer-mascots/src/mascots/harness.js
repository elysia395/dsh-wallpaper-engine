/**
 * packages/composer-mascots/src/mascots/harness.js
 *
 * 12 位模型身份识别、旧别名迁移、五连击 GitHub 求 Star 彩蛋检测，以及自包含 SVG 徽标。
 */

const MODEL_MASCOT_DISPLAY_NAMES = {
  claude: "Claude",
  gemini: "Gemini",
  gpt: "GPT",
  deepseek: "DeepSeek",
  glm: "GLM",
  qwen: "Qwen",
  grok: "Grok",
  minimax: "MiniMax",
  kimi: "Kimi",
  hunyuan: "Hunyuan",
  muse: "Muse",
  mimo: "MiMo",
};

const MASCOT_ACCENT_COLORS = {
  claude: "#D97757",
  gemini: "#5B8CFF",
  gpt: "#10A37F",
  deepseek: "#3B82F6",
  glm: "#06B6D4",
  qwen: "#22C55E",
  grok: "#F97316",
  minimax: "#F43F5E",
  kimi: "#6366F1",
  hunyuan: "#0EA5E9",
  muse: "#3B82F6",
  mimo: "#FF6900",
};

const LEGACY_MASCOT_ID_ALIASES = Object.freeze({
  "claude-code": "claude",
  antigravity: "gemini",
  agy: "gemini",
  codex: "gpt",
  openai: "gpt",
  dsh: "deepseek",
  zcode: "glm",
  qoder: "qwen",
  grokbuild: "grok",
  "muse-code": "muse",
  musecode: "muse",
  "muse-spark": "muse",
  llama: "muse",
});

const MASCOT_EASTER_EGG_TAP_THRESHOLD = 5;
const MASCOT_EASTER_EGG_TAP_WINDOW_MS = 2_200;
const MASCOT_EASTER_EGG_COOLDOWN_MS = 1_500;
const OVERRIDE_HARNESS_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,48}$/;

function resolveMascotEasterEggUrl() {
  return (typeof ABOUT_REPO_URL === "string" && ABOUT_REPO_URL)
    ? ABOUT_REPO_URL
    : "https://github.com/elysia395/dsh-wallpaper-engine";
}

function resolveCanonicalMascotModelId(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  if (Object.prototype.hasOwnProperty.call(MODEL_MASCOT_DISPLAY_NAMES, trimmed)) {
    return trimmed;
  }
  if (Object.prototype.hasOwnProperty.call(LEGACY_MASCOT_ID_ALIASES, trimmed)) {
    return LEGACY_MASCOT_ID_ALIASES[trimmed] || null;
  }
  return null;
}

function recordMascotEasterTap(previousTimestamps, nowMs, threshold, windowMs) {
  const th = threshold === undefined ? MASCOT_EASTER_EGG_TAP_THRESHOLD : threshold;
  const win = windowMs === undefined ? MASCOT_EASTER_EGG_TAP_WINDOW_MS : windowMs;
  const cutoff = nowMs - win;
  const active = previousTimestamps.filter((ts) => ts >= cutoff && ts <= nowMs);
  active.push(nowMs);
  if (active.length >= th) {
    return { timestamps: [], triggered: true };
  }
  return { timestamps: active, triggered: false };
}

function resolveMascotIdFromModel(selectedModel) {
  const raw = typeof selectedModel === "string" ? selectedModel.trim().toLowerCase() : "";
  if (!raw) return null;
  const pick = (harnessId) => ({
    harnessId,
    displayLabel: MODEL_MASCOT_DISPLAY_NAMES[harnessId],
  });
  if (/(?:claude|sonnet|opus|haiku)/u.test(raw)) return pick("claude");
  if (/(?:gemini|gemma|antigravity)/u.test(raw)) return pick("gemini");
  if (/(?:deepseek|\bdsh\b)/u.test(raw)) return pick("deepseek");
  if (/(?:minimax|abab)/u.test(raw)) return pick("minimax");
  if (/grok/u.test(raw)) return pick("grok");
  if (/(?:chatglm|glm|zcode)/u.test(raw)) return pick("glm");
  if (/(?:qwen|qwq|qoder)/u.test(raw)) return pick("qwen");
  if (/(?:^|[^a-z])kimi/u.test(raw)) return pick("kimi");
  if (/(?:hunyuan|混元|(?:^|[/:\s_.-])hy[0-9])/u.test(raw)) return pick("hunyuan");
  if (/(?:(?:^|[^a-z])(?:muse(?:$|[-_:\s/.0-9]|code|spark)|(?:code|tiny|meta-)?llama)|羊驼)/u.test(raw)) return pick("muse");
  if (/(?:(?:^|[^a-z])mimo|米莫)/u.test(raw)) return pick("mimo");
  if (/(?:gpt|codex|chatgpt|(?:^|[/:\s_-])o[134](?:$|[-._\s]))/u.test(raw)) return pick("gpt");
  if (/(?:^|[/:\s_-])anthropic(?:$|[/:\s_-])/u.test(raw)) return pick("claude");
  if (/(?:^|[/:\s_-])google(?:$|[/:\s_-])/u.test(raw)) return pick("gemini");
  if (/(?:^|[/:\s_-])openai(?:$|[/:\s_-])/u.test(raw)) return pick("gpt");
  if (/(?:^|[/:\s_-])xai(?:$|[/:\s_-])/u.test(raw)) return pick("grok");
  if (/(?:^|[/:\s_-])(?:zhipu|bigmodel)(?:$|[/:\s_-])/u.test(raw)) return pick("glm");
  if (/(?:^|[/:\s_-])(?:tongyi|dashscope)(?:$|[/:\s_-])/u.test(raw)) return pick("qwen");
  if (/(?:^|[/:\s_-])moonshot/u.test(raw)) return pick("kimi");
  if (/(?:^|[/:\s_-])tencent/u.test(raw)) return pick("hunyuan");
  if (/(?:^|[/:\s_-])meta(?:\/|-llama)/u.test(raw)) return pick("muse");
  if (/(?:(?:^|[/:\s_-])xiaomi|小米)/u.test(raw)) return pick("mimo");
  return null;
}

function resolveComposerMascotHarness(input) {
  const fromModel = resolveMascotIdFromModel(input && input.selectedModel);
  if (fromModel) {
    return {
      harnessId: fromModel.harnessId,
      displayLabel: fromModel.displayLabel,
      source: "model",
    };
  }
  const canonicalFallback = resolveCanonicalMascotModelId(
    (input && (input.canonicalHarnessId || input.driverKind || input.instanceId)) || ""
  );
  if (canonicalFallback) {
    return {
      harnessId: canonicalFallback,
      displayLabel: MODEL_MASCOT_DISPLAY_NAMES[canonicalFallback],
      source: "canonical",
    };
  }
  // DSH 宿主默认优先以 DeepSeek 形态伴随
  return {
    harnessId: "deepseek",
    displayLabel: MODEL_MASCOT_DISPLAY_NAMES.deepseek,
    source: "fallback",
  };
}

function resolveMascotDisplayLabel(harnessId, catalogEntries) {
  const canonical = resolveCanonicalMascotModelId(harnessId);
  if (canonical) return MODEL_MASCOT_DISPLAY_NAMES[canonical];
  const matched = Array.isArray(catalogEntries)
    ? catalogEntries.find((entry) => entry && entry.harnessId === String(harnessId || "").trim().toLowerCase())
    : null;
  if (matched && typeof matched.displayName === "string" && matched.displayName.trim()) {
    return matched.displayName.trim();
  }
  return String(harnessId || "DeepSeek");
}

function resolveMascotAtlasTarget(harnessId, catalogEntries, defaultHarnessId) {
  const normalizedTarget = resolveCanonicalMascotModelId(harnessId) || String(harnessId || "").trim().toLowerCase();
  const exactReady = catalogEntries.find((entry) => entry.harnessId === normalizedTarget && entry.hasAtlas);
  if (exactReady) return exactReady;
  const def = defaultHarnessId || "deepseek";
  const normalizedDefault = resolveCanonicalMascotModelId(def) || String(def).trim().toLowerCase();
  const fallbackDefault = catalogEntries.find((entry) => entry.harnessId === normalizedDefault && entry.hasAtlas);
  if (fallbackDefault) return fallbackDefault;
  return catalogEntries.find((entry) => entry.hasAtlas) || null;
}

function normalizeMascotOverrideHarnessId(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed === "auto") return null;
  if (!OVERRIDE_HARNESS_ID_PATTERN.test(trimmed)) return null;
  return resolveCanonicalMascotModelId(trimmed);
}

function resolveEffectiveMascotSelection(input) {
  const normalizedDetected = resolveCanonicalMascotModelId(input.detectedHarnessId) || input.detectedHarnessId;
  const normalizedOverride = normalizeMascotOverrideHarnessId(input.overrideHarnessId);
  if (normalizedOverride !== null) {
    const readyMatch = input.catalogEntries.find((entry) => entry.harnessId === normalizedOverride && entry.hasAtlas);
    if (readyMatch) {
      return {
        detectedHarnessId: normalizedDetected,
        effectiveHarnessId: readyMatch.harnessId,
        isOverridden: true,
      };
    }
  }
  return {
    detectedHarnessId: normalizedDetected,
    effectiveHarnessId: normalizedDetected,
    isOverridden: false,
  };
}

function openMascotEasterUrlSafely(url) {
  if (typeof window === "undefined") return;
  try {
    window.open(url, "_blank", "noopener,noreferrer");
  } catch { /* ignore popup blockers */ }
}

function mascotBrandDot(harnessId, sizePx) {
  const s = sizePx || 12;
  const color = MASCOT_ACCENT_COLORS[harnessId] || "#3B82F6";
  return React.createElement("span", {
    "aria-hidden": "true",
    className: "we-pmx-mascot-brand-dot",
    style: { width: s + "px", height: s + "px", backgroundColor: color },
  });
}

function mascotCheckSvg() {
  return React.createElement("svg", {
    "aria-hidden": "true",
    width: 12,
    height: 12,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.5,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  }, React.createElement("polyline", { points: "20 6 9 17 4 12" }));
}

function mascotResetSvg() {
  return React.createElement("svg", {
    "aria-hidden": "true",
    width: 12,
    height: 12,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
    React.createElement("path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }),
    React.createElement("path", { d: "M3 3v5h5" })
  );
}

function mascotMoonSvg() {
  return React.createElement("svg", {
    "aria-hidden": "true",
    width: 12,
    height: 12,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  }, React.createElement("path", { d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" }));
}

function mascotSparkleSvg() {
  return React.createElement("svg", {
    "aria-hidden": "true",
    width: 13,
    height: 13,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  }, React.createElement("path", { d: "M12 3l1.9 5.2L19 10l-5.1 1.8L12 17l-1.9-5.2L5 10l5.1-1.8L12 3Z" }));
}

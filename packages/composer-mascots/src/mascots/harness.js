/**
 * packages/composer-mascots/src/mascots/harness.js
 *
 * 12 位模型身份识别、旧别名迁移、五连击 GitHub 求 Star 彩蛋检测，以及 12 家官方品牌矢量 SVG 徽标。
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
  if (/(?:chatglm|glm|zcode|\bz-?ai\b)/u.test(raw)) return pick("glm");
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
  const canonicalRaw = (input && (input.canonicalHarnessId || input.driverKind || input.instanceId)) || "";
  const canonicalFallback = resolveCanonicalMascotModelId(canonicalRaw)
    || (resolveMascotIdFromModel(canonicalRaw) && resolveMascotIdFromModel(canonicalRaw).harnessId);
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

const MASCOT_CLAUDE_STARBURST_PATH =
  "m50.228 170.321 50.357-28.257.843-2.463-.843-1.361h-2.462l-8.426-.518-28.775-.778-24.952-1.037-24.175-1.296-6.092-1.297L0 125.796l.583-3.759 5.12-3.434 7.324.648 16.202 1.101 24.304 1.685 17.629 1.037 26.118 2.722h4.148l.583-1.685-1.426-1.037-1.101-1.037-25.147-17.045-27.22-18.017-14.258-10.37-7.713-5.25-3.888-4.925-1.685-10.758 7-7.713 9.397.649 2.398.648 9.527 7.323 20.35 15.75L94.817 91.9l3.889 3.24 1.555-1.102.195-.777-1.75-2.917-14.453-26.118-15.425-26.572-6.87-11.018-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0 82.05 1.426l4.472 3.888 6.61 15.101 10.694 23.786 16.591 32.34 4.861 9.592 2.592 8.879.973 2.722h1.685v-1.556l1.36-18.211 2.528-22.36 2.463-28.776.843-8.1 4.018-9.722 7.971-5.25 6.222 2.981 5.12 7.324-.713 4.73-3.046 19.768-5.962 30.98-3.889 20.739h2.268l2.593-2.593 10.499-13.934 17.628-22.036 7.778-8.749 9.073-9.657 5.833-4.601h11.018l8.1 12.055-3.628 12.443-11.342 14.388-9.398 12.184-13.48 18.147-8.426 14.518.778 1.166 2.01-.194 30.46-6.481 16.462-2.982 19.637-3.37 8.88 4.148.971 4.213-3.5 8.62-20.998 5.184-24.628 4.926-36.682 8.685-.454.324.519.648 16.526 1.555 7.065.389h17.304l32.21 2.398 8.426 5.574 5.055 6.805-.843 5.184-12.962 6.611-17.498-4.148-40.83-9.721-14-3.5h-1.944v1.167l11.666 11.406 21.387 19.314 26.767 24.887 1.36 6.157-3.434 4.86-3.63-.518-23.526-17.693-9.073-7.972-20.545-17.304h-1.36v1.814l4.73 6.935 25.017 37.59 1.296 11.536-1.814 3.76-6.481 2.268-7.13-1.297-14.647-20.544-15.1-23.138-12.185-20.739-1.49.843-7.194 77.448-3.37 3.953-7.778 2.981-6.48-4.925-3.436-7.972 3.435-15.749 4.148-20.544 3.37-16.333 3.046-20.285 1.815-6.74-.13-.454-1.49.194-15.295 20.999-23.267 31.433-18.406 19.702-4.407 1.75-7.648-3.954.713-7.064 4.277-6.286 25.47-32.405 15.36-20.092 9.917-11.6-.065-1.686h-.583L44.07 198.125l-12.055 1.555-5.185-4.86.648-7.972 2.463-2.593 20.35-13.999-.064.065Z";

const MASCOT_GEMINI_LOGO_PATH =
  "M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81Z";

const MASCOT_OPENAI_CODEX_PATH =
  "M252.794 108.802C289.191 99.0484 326.265 110.305 351.148 135.135C385.113 126.072 422.85 134.862 449.492 161.505C476.136 188.149 484.925 225.888 475.862 259.85V259.854C500.696 284.735 511.95 321.81 502.198 358.207C492.447 394.602 464.161 421.084 430.215 430.217C421.083 464.162 394.603 492.448 358.206 502.199C321.812 511.951 284.734 500.693 259.852 475.864C225.887 484.927 188.15 476.137 161.507 449.495C134.864 422.851 126.073 385.111 135.136 351.149C110.304 326.266 99.0496 289.192 108.801 252.795C118.552 216.4 146.84 189.918 180.784 180.785C189.917 146.841 216.396 118.553 252.794 108.802ZM374.292 407.145C374.292 411.271 372.092 415.086 368.517 417.148L283.723 466.102C302.487 480.585 327.555 486.459 352.217 479.852C386.997 470.532 410.068 439.312 410.555 405.006V317.717C410.555 315.08 409.125 312.621 406.843 311.303L374.292 292.509V407.145ZM251.868 415.897C248.296 417.959 243.893 417.959 240.317 415.897L155.526 366.942C152.366 390.436 159.811 415.08 177.866 433.136H177.863C203.325 458.594 241.896 462.962 271.85 446.232L347.449 402.586C349.735 401.268 351.148 398.8 351.148 396.163V358.579L251.868 415.897ZM368.602 220.628C366.319 219.309 363.474 219.318 361.191 220.637L328.641 239.431L427.921 296.749C431.496 298.811 433.697 302.627 433.697 306.752V404.661C455.622 395.654 473.244 376.881 479.851 352.218C489.169 317.442 473.668 281.85 444.201 264.274L368.602 220.628ZM177.303 206.34C155.377 215.348 137.756 234.122 131.148 258.783C121.832 293.561 137.331 329.153 166.799 346.727L242.398 390.373C244.68 391.692 247.525 391.684 249.807 390.366L282.357 371.572L183.078 314.253C179.504 312.189 177.303 308.375 177.303 304.251V206.34ZM259.849 279.145V331.858L305.5 358.213L351.15 331.858V279.145L305.5 252.789L259.849 279.145ZM327.276 144.9C308.512 130.418 283.445 124.543 258.782 131.15C224.002 140.471 200.931 171.691 200.445 205.995V293.286C200.445 295.923 201.875 298.381 204.158 299.7L236.707 318.493V203.856C236.707 199.731 238.909 195.916 242.483 193.853L327.276 144.9ZM433.137 177.867C407.675 152.407 369.103 148.038 339.149 164.769L263.55 208.415C261.265 209.734 259.852 212.202 259.852 214.838V252.423L359.132 195.105C362.703 193.041 367.108 193.041 370.682 195.105L455.473 244.06C458.635 220.567 451.189 195.922 433.135 177.867H433.137Z";

const MASCOT_DSH_FISH_PATH =
  "M22.9168 1.43018C22.6713 1.31018 22.5658 1.53918 22.4223 1.65519C22.3733 1.69269 22.3318 1.74169 22.2903 1.78669C21.9317 2.1697 21.5127 2.42121 20.9657 2.39121C20.1657 2.34621 19.4827 2.59771 18.8787 3.20973C18.7502 2.45521 18.3236 2.0047 17.6746 1.71569C17.3351 1.56568 16.9916 1.41518 16.7536 1.08867C16.5876 0.856163 16.5421 0.597155 16.4591 0.341647C16.4061 0.187643 16.3536 0.0301382 16.1761 0.00363739C15.9836 -0.0263635 15.9081 0.135141 15.8326 0.270145C15.5306 0.822162 15.4136 1.43018 15.4251 2.0462C15.4516 3.43174 16.0366 4.53527 17.1991 5.3203C17.3311 5.4103 17.3651 5.5003 17.3236 5.63181C17.2441 5.90231 17.1501 6.16482 17.0671 6.43533C17.0141 6.60784 16.9351 6.64584 16.7501 6.57033C16.1121 6.30383 15.5611 5.90931 15.074 5.4328C14.2475 4.63328 13.5 3.75075 12.568 3.05973C12.349 2.89822 12.13 2.74822 11.9034 2.60522C10.9524 1.68169 12.028 0.923165 12.277 0.833162C12.5375 0.739159 12.3675 0.41615 11.5259 0.42015C10.6844 0.42365 9.91439 0.705658 8.93286 1.08117C8.78935 1.13767 8.63835 1.17867 8.48384 1.21267C7.59332 1.04367 6.66829 1.00617 5.70226 1.11517C3.88321 1.31768 2.43016 2.1777 1.36213 3.64575C0.0790928 5.4103 -0.222916 7.41536 0.146595 9.50642C0.535106 11.7105 1.66014 13.535 3.38869 14.9616C5.18125 16.4406 7.24581 17.1657 9.60138 17.0266C11.0319 16.9441 12.6245 16.7526 14.421 15.2321C14.874 15.4576 15.3496 15.5476 16.1381 15.6151C16.7456 15.6716 17.3306 15.5851 17.7836 15.4911C18.4931 15.3411 18.4441 14.6841 18.1876 14.5636C16.1081 13.595 16.5646 13.9891 16.1496 13.67C17.2061 12.42 18.8202 10.1979 19.3182 7.17235C19.3672 6.83834 19.4297 6.36783 19.4222 6.09732C19.4182 5.93231 19.4562 5.86831 19.6447 5.84931C20.1657 5.78931 20.6712 5.64681 21.1357 5.3913C22.4833 4.65528 23.0268 3.44624 23.1548 1.9972C23.1738 1.77569 23.1508 1.54668 22.9168 1.43018ZM11.1749 14.4736C9.15936 12.889 8.18184 12.3675 7.77832 12.39C7.40081 12.4125 7.46881 12.8445 7.55182 13.126C7.63882 13.404 7.75182 13.5955 7.91033 13.8396C8.01983 14.0011 8.09533 14.2411 7.80083 14.4216C7.15181 14.8231 6.02327 14.2866 5.97027 14.2601C4.65673 13.4865 3.5587 12.4655 2.78467 11.069C2.03715 9.72493 1.60314 8.28289 1.53164 6.74384C1.51264 6.37233 1.62214 6.24082 1.99215 6.17332C2.47916 6.08332 2.98118 6.06432 3.46769 6.13582C5.52476 6.43633 7.27581 7.35586 8.74385 8.8129C9.58188 9.64243 10.2159 10.634 10.8689 11.6025C11.5634 12.631 12.3105 13.611 13.262 14.4146C13.598 14.6961 13.866 14.9101 14.1225 15.0681C13.349 15.1546 12.058 15.1731 11.1749 14.4746L11.1749 14.4736ZM12.141 8.25988C12.141 8.09488 12.273 7.96338 12.439 7.96338C12.4765 7.96338 12.5105 7.97088 12.541 7.98188C12.5825 7.99688 12.6205 8.01938 12.6505 8.05338C12.7035 8.10588 12.7335 8.18088 12.7335 8.25988C12.7335 8.42489 12.6015 8.55639 12.4355 8.55639C12.2695 8.55639 12.141 8.42489 12.141 8.25988ZM15.1415 9.79893C14.949 9.87793 14.7565 9.94544 14.5715 9.95294C14.2845 9.96794 13.9715 9.85143 13.8015 9.70893C13.5375 9.48742 13.3485 9.36342 13.2695 8.97691C13.2355 8.8119 13.2545 8.55639 13.2845 8.40989C13.3525 8.09438 13.277 7.89187 13.0545 7.70787C12.8735 7.55786 12.643 7.51636 12.39 7.51636C12.2955 7.51636 12.209 7.47486 12.1445 7.44136C12.039 7.38886 11.9519 7.25735 12.035 7.09585C12.0615 7.04335 12.19 6.91584 12.22 6.89334C12.5635 6.69784 12.9595 6.76184 13.326 6.90834C13.6655 7.04735 13.9225 7.30236 14.292 7.66287C14.6695 8.09838 14.7375 8.21838 14.9525 8.54539C15.1225 8.8009 15.277 9.06341 15.3831 9.36392C15.4471 9.55142 15.3641 9.70493 15.1415 9.79893Z";

const MASCOT_GLM_ZAI_PATH =
  "M12.105 2L9.927 4.953H.653L2.83 2h9.276zM23.254 19.048L21.078 22h-9.242l2.174-2.952h9.244zM24 2L9.264 22H0L14.736 2H24z";

const MASCOT_QWEN_MARK_PATH =
  "m140.93 85-16.35-28.33-1.93-3.34 8.66-15a3.323 3.323 0 0 0 0-3.34l-9.62-16.67c-.3-.51-.72-.93-1.22-1.22s-1.07-.45-1.67-.45H82.23l-8.66-15a3.33 3.33 0 0 0-2.89-1.67H51.43c-.59 0-1.17.16-1.66.45-.5.29-.92.71-1.22 1.22L32.19 29.98l-1.92 3.33H12.96c-.59 0-1.17.16-1.66.45-.5.29-.93.71-1.22 1.22L.45 51.66a3.323 3.323 0 0 0 0 3.34l18.28 31.67-8.66 15a3.32 3.32 0 0 0 0 3.34l9.62 16.67c.3.51.72.93 1.22 1.22s1.07.45 1.67.45h36.56l8.66 15a3.35 3.35 0 0 0 2.89 1.67h19.25a3.34 3.34 0 0 0 2.89-1.67l18.28-31.67h17.32c.6 0 1.17-.16 1.67-.45s.92-.71 1.22-1.22l9.62-16.67a3.323 3.323 0 0 0 0-3.34ZM51.44 3.33 61.07 20l-9.63 16.66h76.98l-9.62 16.66H45.67l-11.54-20zM57.21 120H22.58l9.63-16.67h19.25l-38.5-66.67h19.25l9.62 16.67L68.78 100l-11.55 20Zm61.59-33.34-9.62-16.67-38.49 66.67-9.63-16.67 9.63-16.66 26.94-46.67h23.1l17.32 30z";

const MASCOT_GROK_MARK_PATH =
  "M0.58392448,14.9254204 L0.8326,14.66295 C2.004465,13.42985 3.1678,12.2082 2.45814,10.48105 C1.50813,8.1701 2.061355,5.4619 3.820575,3.70057 C5.6495,1.8709 8.3431,1.40957 10.59295,2.336505 C11.0907,2.52161 11.5245,2.785025 11.86295,3.02993 L9.98425,3.89849 C8.235,3.163775 6.23115,3.66355 5.0081,4.88809 C3.354105,6.5426 3.019895,9.4117 4.95835,11.2656 L-0.335,15.99995 C-0.066496,15.62975 0.2538896,15.275934 0.58392448,14.9254204 Z M14.0391,2.288155 L16.33165,2.57749377e-12 L16.20795,0.172288 C14.4658,2.574355 13.6153,3.749045 14.29795,6.6879 C14.76445,8.68415 14.261,10.90255 12.63545,12.53005 C10.5861,14.58325 7.3066,15.0403 4.6059,13.19215 L6.48885,12.3193 C8.2125,12.99705 10.0983,12.69945 11.4536,11.34255 C12.80895,9.9856 13.1133,8.00925 12.4321,6.3647 C12.30265,6.05285 11.9144,5.97455 11.64275,6.1753 L6.102,10.27035 L14.0391,2.288155 Z";

const MASCOT_MINIMAX_WAVE_PATH =
  "M16.278 2c1.156 0 2.093.927 2.093 2.07v12.501a.74.74 0 00.744.709.74.74 0 00.743-.709V9.099a2.06 2.06 0 012.071-2.049A2.06 2.06 0 0124 9.1v6.561a.649.649 0 01-.652.645.649.649 0 01-.653-.645V9.1a.762.762 0 00-.766-.758.762.762 0 00-.766.758v7.472a2.037 2.037 0 01-2.048 2.026 2.037 2.037 0 01-2.048-2.026v-12.5a.785.785 0 00-.788-.753.785.785 0 00-.789.752l-.001 15.904A2.037 2.037 0 0113.441 22a2.037 2.037 0 01-2.048-2.026V18.04c0-.356.292-.645.652-.645.36 0 .652.289.652.645v1.934c0 .263.142.506.372.638.23.131.514.131.744 0a.734.734 0 00.372-.638V4.07c0-1.143.937-2.07 2.093-2.07zm-5.674 0c1.156 0 2.093.927 2.093 2.07v11.523a.648.648 0 01-.652.645.648.648 0 01-.652-.645V4.07a.785.785 0 00-.789-.78.785.785 0 00-.789.78v14.013a2.06 2.06 0 01-2.07 2.048 2.06 2.06 0 01-2.071-2.048V9.1a.762.762 0 00-.766-.758.762.762 0 00-.766.758v3.8a2.06 2.06 0 01-2.071 2.049A2.06 2.06 0 010 12.9v-1.378c0-.357.292-.646.652-.646.36 0 .653.29.653.646V12.9c0 .418.343.757.766.757s.766-.339.766-.757V9.099a2.06 2.06 0 012.07-2.048 2.06 2.06 0 012.071 2.048v8.984c0 .419.343.758.767.758.423 0 .766-.339.766-.758V4.07c0-1.143.937-2.07 2.093-2.07z";

const MASCOT_KIMI_DOT_PATH =
  "M21.846 0a1.923 1.923 0 110 3.846H20.15a.226.226 0 01-.227-.226V1.923C19.923.861 20.784 0 21.846 0z";
const MASCOT_KIMI_K_PATH =
  "M11.065 11.199l7.257-7.2c.137-.136.06-.41-.116-.41H14.3a.164.164 0 00-.117.051l-7.82 7.756c-.122.12-.302.013-.302-.179V3.82c0-.127-.083-.23-.185-.23H3.186c-.103 0-.186.103-.186.23V19.77c0 .128.083.23.186.23h2.69c.103 0 .186-.102.186-.23v-3.25c0-.069.025-.135.069-.178l2.424-2.406a.158.158 0 01.205-.023l6.484 4.772a7.677 7.677 0 003.453 1.283c.108.012.2-.095.2-.23v-3.06c0-.117-.07-.212-.164-.227a5.028 5.028 0 01-2.027-.807l-5.613-4.064c-.117-.078-.132-.279-.028-.381z";

const MASCOT_HUNYUAN_PATHS = {
  lightArc:
    "M12 0c.518 0 1.028.033 1.528.096A6.188 6.188 0 0112.12 12.28l-.12.001c-2.99 0-5.242 2.179-5.554 5.11-.223 2.086.353 4.412 2.242 6.146C3.672 22.1 0 17.479 0 12 0 5.373 5.373 0 12 0z",
  deepArc:
    "M5.286 5a2.438 2.438 0 01.682 3.38c-3.962 5.966-3.215 10.743 2.648 15.136C3.636 22.056 0 17.452 0 12c0-1.787.39-3.482 1.09-5.006.253-.435.525-.872.817-1.311A2.438 2.438 0 015.286 5z",
  cyanSwirl:
    "M12.98.04c.272.021.543.053.81.093.583.106 1.117.254 1.538.44 6.638 2.927 8.07 10.052 1.748 15.642a4.125 4.125 0 01-5.822-.358c-1.51-1.706-1.3-4.184.357-5.822.858-.848 3.108-1.223 4.045-2.441 1.257-1.634 2.122-6.009-2.523-7.506L12.98.039z",
  highlight:
    "M13.528.096A6.187 6.187 0 0112 12.281a5.75 5.75 0 00-1.71.255c.147-.905.595-1.784 1.321-2.501.858-.848 3.108-1.223 4.045-2.441 1.27-1.651 2.14-6.104-2.676-7.554.184.014.367.033.548.056z",
};

const MASCOT_MUSE_WAVE_PATH =
  "M5.91 3.869C6.777 3.869 7.396 4.546 7.396 5.607 7.396 6.669 7.225 7.626 6.941 9.659 6.738 11.084 6.389 13.258 6.243 14.162 6.523 13.628 7.178 12.378 7.294 12.144 8.666 9.375 10.096 6.901 10.508 6.246 11.054 5.372 11.535 5.021 12.278 5.021 12.664 5.022 13.124 5.217 13.352 5.477 13.66 5.829 13.725 6.398 13.714 7.019 13.698 7.97 13.574 9.486 13.405 11.177 13.33 11.929 13.185 13.466 13.087 14.496 13.965 12.925 15.591 10.035 16.246 9.025 16.817 8.146 17.392 7.579 18.164 7.579 18.83 7.579 19.651 8.05 19.603 9.302 19.531 11.149 19.264 15.174 19.143 16.979 19.96 15.79 21.033 14.029 21.436 13.367 21.842 12.698 22.26 12.157 22.894 12.139 23.544 12.12 23.979 12.562 23.999 13.244 24.019 13.927 23.612 14.694 23.072 15.565 22.486 16.511 21.831 17.523 21.033 18.468 20.236 19.413 19.502 20.131 18.384 20.131 17.382 20.131 16.677 19.465 16.628 18.246 16.602 17.607 16.723 16.234 16.814 15.16 16.92 13.917 17.048 12.717 17.137 11.923 16.256 13.535 14.402 16.912 13.568 18.23 12.752 19.52 12.355 19.974 11.493 19.975 10.631 19.975 10.253 19.354 10.241 18.42 10.227 17.407 10.988 11.324 11.246 9.297 10.828 10.191 9.801 12.385 9.157 13.69 8.534 14.953 7.489 17.135 6.73 18.393 6.184 19.298 5.57 19.975 4.66 19.975 3.75 19.975 3.236 19.363 3.236 18.379 3.236 17.395 3.521 15.756 3.827 13.723 3.98 12.739 4.155 11.667 4.352 10.53 4.496 9.708 4.746 8.26 4.9 7.371 4.2 8.461 2.941 10.423 2.558 11.014 2.131 11.671 1.749 12.15 1.115 12.15 0.416 12.15 0 11.605 0 10.971 0 10.337 0.322 9.848 0.846 8.988 1.518 7.883 2.726 6.377 3.388 5.586 4.168 4.654 4.947 3.869 5.91 3.869Z";

const MASCOT_MIMO_SQUIRCLE_PATH =
  "M12 0C8.016 0 4.756.255 2.493 2.516.23 4.776 0 8.033 0 12.012c0 3.98.23 7.235 2.494 9.497C4.757 23.77 8.017 24 12 24c3.983 0 7.243-.23 9.506-2.491C23.77 19.247 24 15.99 24 12.012c0-3.984-.233-7.243-2.502-9.504C19.234.252 15.978 0 12 0z";
const MASCOT_MIMO_LETTERS_PATH =
  "M4.906 7.405h5.624c1.47 0 3.007.068 3.764.827.746.746.827 2.233.83 3.676v4.54a.15.15 0 0 1-.152.147h-1.947a.15.15 0 0 1-.152-.148V11.83c-.002-.806-.048-1.634-.464-2.051-.358-.36-1.026-.441-1.72-.458H7.158a.15.15 0 0 0-.151.147v6.98a.15.15 0 0 1-.152.148H4.906a.15.15 0 0 1-.15-.148V7.554a.15.15 0 0 1 .15-.149zm12.131 0h1.949a.15.15 0 0 1 .15.15v8.892a.15.15 0 0 1-.15.148h-1.949a.15.15 0 0 1-.151-.148V7.554a.15.15 0 0 1 .151-.149zM8.92 10.948h2.046c.083 0 .15.066.15.147v5.352a.15.15 0 0 1-.15.148H8.92a.15.15 0 0 1-.152-.148v-5.352a.15.15 0 0 1 .152-.147Z";

let mascotBrandSvgSeq = 0;

function MascotBrandLogo({ harnessId, size = 15 }) {
  const idRef = typeof React.useRef === "function" ? React.useRef(null) : null;
  let idPrefix = idRef ? idRef.current : null;
  if (!idPrefix) {
    idPrefix = "we-mbrand-" + (++mascotBrandSvgSeq);
    if (idRef) idRef.current = idPrefix;
  }
  const canonical = resolveCanonicalMascotModelId(harnessId) || String(harnessId || "").trim().toLowerCase();
  const s = size || 15;
  const baseSvg = {
    width: s,
    height: s,
    style: { width: s + "px", height: s + "px", display: "block", flexShrink: 0 },
    preserveAspectRatio: "xMidYMid meet",
    "aria-hidden": "true",
    focusable: "false",
  };

  let svgEl = null;
  switch (canonical) {
    case "claude":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 256 257", fill: "#d97757" },
        React.createElement("path", { d: MASCOT_CLAUDE_STARBURST_PATH })
      );
      break;
    case "gemini": {
      const clipId = idPrefix + "-gem-clip";
      const baseGradId = idPrefix + "-gem-base";
      const redGradId = idPrefix + "-gem-red";
      const yellowGradId = idPrefix + "-gem-yellow";
      const greenGradId = idPrefix + "-gem-green";
      const blueGradId = idPrefix + "-gem-blue";
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 24 24", fill: "none" },
        React.createElement("defs", null,
          React.createElement("clipPath", { id: clipId }, React.createElement("path", { d: MASCOT_GEMINI_LOGO_PATH })),
          React.createElement("linearGradient", { id: baseGradId, x1: "4", y1: "4", x2: "22", y2: "20", gradientUnits: "userSpaceOnUse" },
            React.createElement("stop", { offset: "0%", stopColor: "#4285F4" }),
            React.createElement("stop", { offset: "50%", stopColor: "#3186FF" }),
            React.createElement("stop", { offset: "100%", stopColor: "#2678F6" })
          ),
          React.createElement("radialGradient", { id: redGradId, cx: "12", cy: "1.2", r: "10.2", gradientUnits: "userSpaceOnUse" },
            React.createElement("stop", { offset: "0%", stopColor: "#EA4335", stopOpacity: 1 }),
            React.createElement("stop", { offset: "46%", stopColor: "#EF5344", stopOpacity: 0.78 }),
            React.createElement("stop", { offset: "100%", stopColor: "#EA4335", stopOpacity: 0 })
          ),
          React.createElement("radialGradient", { id: yellowGradId, cx: "1.2", cy: "12", r: "9.8", gradientUnits: "userSpaceOnUse" },
            React.createElement("stop", { offset: "0%", stopColor: "#FBBC04", stopOpacity: 1 }),
            React.createElement("stop", { offset: "48%", stopColor: "#FCC934", stopOpacity: 0.8 }),
            React.createElement("stop", { offset: "100%", stopColor: "#FBBC04", stopOpacity: 0 })
          ),
          React.createElement("radialGradient", { id: greenGradId, cx: "12", cy: "22.8", r: "10.2", gradientUnits: "userSpaceOnUse" },
            React.createElement("stop", { offset: "0%", stopColor: "#34A853", stopOpacity: 1 }),
            React.createElement("stop", { offset: "46%", stopColor: "#46BA63", stopOpacity: 0.78 }),
            React.createElement("stop", { offset: "100%", stopColor: "#34A853", stopOpacity: 0 })
          ),
          React.createElement("radialGradient", { id: blueGradId, cx: "16.4", cy: "12", r: "10.6", gradientUnits: "userSpaceOnUse" },
            React.createElement("stop", { offset: "0%", stopColor: "#3186FF", stopOpacity: 0.94 }),
            React.createElement("stop", { offset: "52%", stopColor: "#4285F4", stopOpacity: 0.5 }),
            React.createElement("stop", { offset: "100%", stopColor: "#4285F4", stopOpacity: 0 })
          )
        ),
        React.createElement("g", { clipPath: "url(#" + clipId + ")" },
          React.createElement("rect", { x: 0, y: 0, width: 24, height: 24, fill: "url(#" + baseGradId + ")" }),
          React.createElement("rect", { x: 0, y: 0, width: 24, height: 24, fill: "url(#" + redGradId + ")" }),
          React.createElement("rect", { x: 0, y: 0, width: 24, height: 24, fill: "url(#" + greenGradId + ")" }),
          React.createElement("rect", { x: 0, y: 0, width: 24, height: 24, fill: "url(#" + yellowGradId + ")" }),
          React.createElement("rect", { x: 0, y: 0, width: 24, height: 24, fill: "url(#" + blueGradId + ")" })
        )
      );
      break;
    }
    case "gpt":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "100 100 411 411", fill: "currentColor" },
        React.createElement("path", { fillRule: "evenodd", clipRule: "evenodd", d: MASCOT_OPENAI_CODEX_PATH })
      );
      break;
    case "deepseek":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 23.16 17.04", fill: "#4176E6" },
        React.createElement("path", { d: MASCOT_DSH_FISH_PATH })
      );
      break;
    case "glm":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 24 24", fill: "none" },
        React.createElement("rect", {
          x: 1, y: 1, width: 22, height: 22, rx: 5.5,
          fill: "#1C1F2B", stroke: "rgba(148,163,184,0.45)", strokeWidth: 1,
        }),
        React.createElement("path", {
          transform: "translate(5.2, 5.2) scale(0.567)",
          d: MASCOT_GLM_ZAI_PATH, fill: "#FFFFFF", fillRule: "evenodd", clipRule: "evenodd",
        })
      );
      break;
    case "qwen":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 141.38 140", fill: "#6366F1" },
        React.createElement("path", { d: MASCOT_QWEN_MARK_PATH })
      );
      break;
    case "grok":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 16 16", fill: "currentColor" },
        React.createElement("path", { d: MASCOT_GROK_MARK_PATH })
      );
      break;
    case "minimax": {
      const gradId = idPrefix + "-minimax-grad";
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 24 24", fill: "none" },
        React.createElement("defs", null,
          React.createElement("linearGradient", { id: gradId, x1: "0%", x2: "100.182%", y1: "50.057%", y2: "50.057%" },
            React.createElement("stop", { offset: "0%", stopColor: "#E2167E" }),
            React.createElement("stop", { offset: "100%", stopColor: "#FE603C" })
          )
        ),
        React.createElement("path", { d: MASCOT_MINIMAX_WAVE_PATH, fill: "url(#" + gradId + ")", fillRule: "nonzero" })
      );
      break;
    }
    case "kimi":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 24 24", fill: "none" },
        React.createElement("path", { d: MASCOT_KIMI_DOT_PATH, fill: "#1783FF" }),
        React.createElement("path", { d: MASCOT_KIMI_K_PATH, fill: "currentColor" })
      );
      break;
    case "hunyuan":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 24 24", fill: "none" },
        React.createElement("circle", { cx: 12, cy: 12, r: 12, fill: "#0055E9" }),
        React.createElement("path", { d: MASCOT_HUNYUAN_PATHS.lightArc, fill: "#A8DFF5" }),
        React.createElement("path", { d: MASCOT_HUNYUAN_PATHS.deepArc, fill: "#0055E9" }),
        React.createElement("path", { d: MASCOT_HUNYUAN_PATHS.cyanSwirl, fill: "#00BCFF" }),
        React.createElement("path", { d: MASCOT_HUNYUAN_PATHS.highlight, fill: "#ECECEE" })
      );
      break;
    case "muse": {
      const gradId = idPrefix + "-muse-grad";
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 24 24", fill: "none" },
        React.createElement("defs", null,
          React.createElement("linearGradient", {
            id: gradId, gradientUnits: "userSpaceOnUse", x1: "31.979", x2: "5.981", y1: "26.171", y2: "-3.014",
          },
            React.createElement("stop", { offset: "25.5%", stopColor: "#0082FB" }),
            React.createElement("stop", { offset: "69.7%", stopColor: "#0064E0" }),
            React.createElement("stop", { offset: "100%", stopColor: "#0040DC" })
          )
        ),
        React.createElement("path", { d: MASCOT_MUSE_WAVE_PATH, fill: "url(#" + gradId + ")" })
      );
      break;
    }
    case "mimo":
      svgEl = React.createElement("svg", { ...baseSvg, viewBox: "0 0 24 24", fill: "none" },
        React.createElement("path", { d: MASCOT_MIMO_SQUIRCLE_PATH, fill: "#FF6900" }),
        React.createElement("path", { d: MASCOT_MIMO_LETTERS_PATH, fill: "#FFFFFF" })
      );
      break;
    default: {
      const color = MASCOT_ACCENT_COLORS[canonical] || "#3B82F6";
      svgEl = React.createElement("span", {
        "aria-hidden": "true",
        style: {
          width: Math.max(8, Math.round(s * 0.6)) + "px",
          height: Math.max(8, Math.round(s * 0.6)) + "px",
          borderRadius: "999px",
          backgroundColor: color,
          display: "inline-block",
        },
      });
    }
  }

  return React.createElement("span", {
    "aria-hidden": "true",
    "data-mascot-brand": canonical || "custom",
    className: "we-pmx-mascot-brand-logo",
    style: { width: s + "px", height: s + "px" },
  }, svgEl);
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

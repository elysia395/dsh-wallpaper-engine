/**
 * WebWallGL 渲染页（`/wallpaper-engine/scene-live/index.html` 加载的模块）。
 *
 * 渲染核心是 npm 依赖 `webwallgl`：宿主的 `/scene-live/engine/` 路由从依赖目录直出
 * `webwallgl.global.min.js`（见 packages/media-bridge/lib/routes/scene-serve.js），由 index.html 以经典脚本先行加载、
 * 挂到 `window.WebWallGL`。本页只做宿主适配这一层：
 *   · URL 协议：`type` / `src` / `mediaBase` / `fit` / `sceneFps` / `muted` /
 *     `renderDpr` / `vidscale` / `aa` / `mouseParallax` / `scriptTrust` / `autoq` / `bake`（`localAssets` 由库自己读；网页壁纸 iframe 的
 *     严格沙箱是库的缺省，`webSandbox=strict` 无需本页处理）；
 *   · 控制面 `window.__wp` 与观测面 `window.__wpStats`（src/live-layer.js、src/client.js 按名调用，
 *     缺一个方法只表现为壁纸不响应、没有报错）；
 *   · 诊断：库的每条诊断按 `${BASE}/diag?msg=…&lvl=…` 打到宿主（lib/routes/diag.js）——
 *     目标固定是本渲染页自己的前缀路径，不再跟着 mediaBase 打根 `/diag`；
 *   · 装配失败时把兜底页 `default-wallpaper/index.html` 挂上，失败要有可见落点。
 */
if (!globalThis.WebWallGL) throw new Error("WebWallGL 引擎未加载（./engine/webwallgl.global.min.js）");
const { createScene, httpSource, fileSource, createMediaSource } = globalThis.WebWallGL;

const params = new URLSearchParams(location.search);
const pageType = (params.get("type") || "scene").toLowerCase();

/**
 * 只放行「当前宿主同源」或「本机回环」的媒体地址。
 *
 * 本页是**同源非沙箱** frame，而 `src` / `mediaBase` 直接来自 URL（外部可控）：
 * 构造 `/scene-live/index.html?type=web&src=https://evil/&mediaBase=https://evil` 就能让
 * 渲染页加载任意外部页面（`reportDiag()` 固定打 `${BASE}/diag`，不再跟 mediaBase，
 * 所以诊断信标不再是一条外链通道）。
 * 场景载荷与网页载荷的真实来源只有两个：应用源（同源）与 127.0.0.1 的媒体源。
 * @param {string} rawUrl
 * @returns {boolean}
 */
/** 本页的源（`location.origin` 在个别宿主里缺省，用 href 兜底）。 */
function pageOrigin() {
  try {
    return location.origin || new URL(location.href).origin;
  } catch {
    return "";
  }
}

function isTrustedMediaUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl, location.href);
    if (pageOrigin() && u.origin === pageOrigin()) return true;
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.replace(/^\[|\]$/g, "");
    return host === "127.0.0.1" || host === "::1" || host === "localhost";
  } catch {
    return false;
  }
}

const pageSrc = isTrustedMediaUrl(params.get("src") || "") ? params.get("src") : "";
const pageMediaBase = isTrustedMediaUrl(params.get("mediaBase") || "") ? params.get("mediaBase") : "";
const FITS = new Set(["cover", "contain", "stretch"]);
const fitOf = (v) => (FITS.has(v) ? v : "cover");
// 抗锯齿档的白名单（#550）：与 webwallgl 的 `AntiAliasingMode` 逐字同集。本页**读不到**
// settings-schema.js（它经 /scene-live 原样直出，没有打包器）⇒ 这份表只能在这里再写一次；
// 真源与它的对账由 `test/verify-scene-live.mjs` 从引擎的 `types.d.ts` 现算（不手抄）。
// 缺省 / 未知值一律回落 `off`：旧引擎不认识 `aa` 时画面与升级前逐字节一致。
const ANTI_ALIASING_MODES = new Set(["off", "fxaa", "msaa2", "msaa4"]);
const antiAliasingOf = (v) => (ANTI_ALIASING_MODES.has(v) ? v : "off");
const pageAntiAliasing = antiAliasingOf(params.get("aa"));
// SceneScript 信任档：与 settings-schema 的 SCENE_SCRIPT_TRUST_VALUES / webwallgl 3.5
// 的 ScriptTrustMode 同集。本插件**兼容优先**：缺省 / 未知回落 trusted（与旧版行为一致；
// 用户可按壁纸显式传 isolated / off）。旧引擎不认识该参数照旧。
const SCRIPT_TRUST_MODES = new Set(["off", "isolated", "trusted"]);
const pageScriptTrust = SCRIPT_TRUST_MODES.has(params.get("scriptTrust")) ? params.get("scriptTrust") : "trusted";
// 把引擎的脚本信任 / 跳过 / 隔离失败诊断收在这里，供父页面心跳读取并提示用户。
const scriptState = { trust: pageScriptTrust, skipped: 0, warning: "" };
const MSAA_MODES = new Set(["msaa2", "msaa4"]);
// 请求档与真实生效档分开记账：HDR 场景的引擎批次会跳过 MSAA 目标（FXAA 仍工作在
// tonemap 之后），驱动/FBO 拒绝所请求的 MSAA 采样数时引擎也会回退 off。插件层不能
// 让下拉显示 msaa4 却实际没有抗锯齿 —— 这两种情况都自动改走 FXAA，并把原因留给
// __wp.getAntiAliasingStatus() 与诊断通道（#550 评审问题 1/3）。
let antiAliasingRequested = pageAntiAliasing;
let antiAliasingEffective = pageAntiAliasing;
let antiAliasingFallback = "";
let hdrSceneActive = false;
let msaaDriverBlocked = false;
let antiAliasingFallbackPending = false;

function effectiveAntiAliasingFor(mode) {
  if (MSAA_MODES.has(mode) && hdrSceneActive) return { effective: "fxaa", fallback: "hdr" };
  if (MSAA_MODES.has(mode) && msaaDriverBlocked) return { effective: "fxaa", fallback: "driver" };
  return { effective: mode, fallback: "" };
}

/** 把当前生效档热写到引擎；merge 当前 effective（而非重新归一化请求值）避免把自动画质
 *  已经降下来的后处理重新顶回 high。 */
function pushAntiAliasingToEngine() {
  try {
    const current = inst && typeof inst.getQuality === "function" ? inst.getQuality() : null;
    inst.setQuality({ ...(current && typeof current === "object" ? current : {}), antiAliasing: antiAliasingEffective });
  } catch (err) {
    reportDiag("antiAliasing hot update failed: " + String((err && err.message) || err), "warn");
  }
}

function applyAntiAliasingHot(mode) {
  antiAliasingRequested = antiAliasingOf(mode);
  const resolved = effectiveAntiAliasingFor(antiAliasingRequested);
  antiAliasingEffective = resolved.effective;
  antiAliasingFallback = resolved.fallback;
  pushAntiAliasingToEngine();
  return antiAliasingStatus();
}

function antiAliasingStatus() {
  return {
    requested: antiAliasingRequested,
    effective: antiAliasingEffective,
    fallback: antiAliasingFallback,
  };
}

/** 引擎诊断触发的安全回退：保持用户设置（requested）不变，实际先改走 FXAA。
 *  推迟到微任务，避免在引擎当前这帧的渲染/质量应用栈里重入 setQuality。 */
function onEngineDiagnostic(message, level) {
  let reason = "";
  if (typeof message === "string") {
    // 脚本未执行 / 隔离 Worker 受限或失败 —— 记下来给面板提示。
    // （消息文本来自 WebWallGL 3.5.0：script trust: <mode> / scripts disabled: skipped N /
    //  [isolated-script] ...；未知文本一律忽略，诊断照旧经 reportDiag 上报。）
    const trustMatch = /^script trust:\s*(off|isolated|trusted)\b/.exec(message);
    if (trustMatch) scriptState.trust = trustMatch[1];
    if (message.startsWith("scripts disabled: skipped")) {
      const n = Number(message.replace(/^scripts disabled: skipped\s*/, "").trim());
      scriptState.skipped = Number.isFinite(n) && n > 0 ? n : 0;
      // 引擎把“信任档关闭”和“已允许执行但脚本编译失败 / 无可用入口”都汇总成
      // skipped N；这里只记数量，面板必须结合 scriptState.trust 才能说清原因。
      if (scriptState.skipped > 0 && (level === "warn" || level === "error")) scriptState.warning = message;
    } else if (message.startsWith("[isolated-script]") && level !== "info") {
      scriptState.warning = message;
    }
    if (message.startsWith("hdr scene target:")) {
      hdrSceneActive = true;
      reason = "hdr";
    } else if (/^msaa: .*回退 off/.test(message)) {
      msaaDriverBlocked = true;
      reason = "driver";
    }
  }
  reportDiag(message, level);
  if (!reason || !MSAA_MODES.has(antiAliasingRequested) || antiAliasingFallback === reason) return;
  antiAliasingFallback = reason;
  antiAliasingEffective = "fxaa";
  if (antiAliasingFallbackPending) return;
  antiAliasingFallbackPending = true;
  Promise.resolve().then(() => {
    antiAliasingFallbackPending = false;
    if (!MSAA_MODES.has(antiAliasingRequested) || antiAliasingEffective !== "fxaa") return;
    pushAntiAliasingToEngine();
    reportDiag(
      `antiAliasing: ${antiAliasingRequested} → fxaa（${antiAliasingFallback === "hdr"
        ? "HDR 场景不支持 MSAA" : "驱动不支持所选 MSAA 采样数"}）`,
      "warn",
    );
  });
}

// 滤镜白名单：宿主只传 id，不让任意字符串进 style.filter（url() 可外链资源）。
const WALLPAPER_FILTERS = {
  none: "",
  blur: "blur(14px)",
  grayscale: "grayscale(1)",
  sepia: "sepia(0.75)",
  vivid: "saturate(1.6)",
  warm: "sepia(0.35) saturate(1.35) brightness(1.05)",
  cool: "sepia(0.25) hue-rotate(175deg) saturate(1.3) brightness(1.03)",
  invert: "invert(1)",
  brighten: "brightness(1.3)",
  darken: "brightness(0.72)",
  contrast: "contrast(1.35)",
};

const host = document.getElementById("wp");

let current = { type: pageType, src: pageSrc, mediaBase: pageMediaBase };

/**
 * 诊断上报的目标：**本插件自己的 `/diag`**（`${BASE}/diag`，见 lib/routes/diag.js）。
 *
 * 以前按 `{mediaBase origin}/diag` 打根路径：网页壁纸的 mediaBase 就是应用源，而根 `/diag`
 * 太通用 —— 别的插件先注册时，本插件的注册面容错会把撞名当成「旧安装残留」吞掉，
 * 渲染页最关键的那批告警就悄悄落到对方处理器里。
 * 这里从本模块 URL 退一级得到前缀路径：跟着挂载前缀走，不依赖 mediaBase，也不受
 * 自定义协议（`dsh-app://`）影响 —— 与客户端 liveLog 落进同一条路由、同一份环形缓冲。
 */
const DIAG_PATH = (() => {
  try {
    return new URL("../diag", import.meta.url).pathname;
  } catch {
    return "";
  }
})();

function reportDiag(msg, level) {
  if (!DIAG_PATH) return;
  const lvl = level === "error" || level === "warn" ? level : "info";
  const text = `scene ${current.src || "?"}: ${String(msg ?? "").slice(0, 500)}`;
  try {
    new Image().src = `${DIAG_PATH}?msg=${encodeURIComponent(text)}&lvl=${lvl}`;
  } catch {
    /* 诊断通道失败不影响渲染 */
  }
}

/** 网页壁纸来源：`src` 是完整入口 URL，project.json 与它同目录。 */
function webSource(entryUrl) {
  const dir = entryUrl.replace(/[?#].*$/, "").replace(/\/[^/]*$/, "");
  let project = null;
  return {
    key: dir,
    project() {
      // 类型以宿主为准：入口缺 project.json 或 type 写错时库会把它当场景装配
      project ??= fetch(`${dir}/project.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((p) => ({ ...(p && typeof p === "object" ? p : {}), type: "web" }));
      return project;
    },
    async webEntry() {
      return { url: entryUrl };
    },
    scenePkg() {
      return Promise.reject(new Error("网页壁纸没有 scene.pkg"));
    },
  };
}

function sourceOf(cfg) {
  if (cfg.type === "web") return cfg.src ? webSource(cfg.src) : null;
  if (!cfg.mediaBase || !cfg.src) return null;
  return httpSource(`${cfg.mediaBase.replace(/\/+$/, "")}/${cfg.src}`);
}

const inst = createScene(host, {
  fit: fitOf(params.get("fit")),
  fps: Number(params.get("sceneFps")) || 60,
  volume: params.get("muted") === "false" ? 1 : 0,
  renderDpr: Number(params.get("renderDpr")) || 0,
  videoTexScale: Number(params.get("vidscale")) || 0,
  // 抗锯齿（#550）：只在非 off 时传 `quality` —— 引擎缺省就是 off，省略这一段让
  // "没开 AA" 的建场参数与升级前逐字节相同（旧引擎也不认识这个键）。引擎的
  // autoQuality 只填**调用方没显式指定**的键 ⇒ 显式选定的档不会被自动降档改掉。
  ...(pageAntiAliasing === "off" ? {} : { quality: { antiAliasing: pageAntiAliasing } }),
  ...(params.get("autoq") === "0" ? { autoQuality: false } : {}),
  ...(params.get("bake") === "0" ? { bake: false } : {}),
  // SceneScript 信任档：3.5.0 起引擎默认 off，不传会把脚本静默跳过。
  // 本插件兼容优先：缺省传 trusted（与旧版一致）；用户可按壁纸显式传 isolated / off。
  scriptTrust: pageScriptTrust,
  onDiagnostic: onEngineDiagnostic,
});

// ── 网页壁纸就绪态（getState）：很多网页壁纸不靠 rAF 出帧，「iframe 已 load」才是就绪信号 ──
const webState = { loaded: false, error: null };
function watchWebFrame(frame) {
  // #598：网页壁纸作者页经常不写 overflow:hidden，iframe 内文档一溢出 Chromium 就画原生
  // 滚动条；透明壁纸层会把它透出来，且 .we-layer pointer-events:none 让用户点不动。
  // webwallgl 3.3.0 的 attachIframe 只设 sandbox，不给 scrolling=no ⇒ 插件这一侧在
  // MutationObserver 首次看到 iframe（load 之前）就补上，并在 load 后补一次兜底。
  if (typeof frame.setAttribute === "function") frame.setAttribute("scrolling", "no");
  if (frame.dataset.weWatched) return;
  frame.dataset.weWatched = "1";
  frame.addEventListener("load", () => {
    if (typeof frame.setAttribute === "function") frame.setAttribute("scrolling", "no");
    webState.loaded = true;
  });
  frame.addEventListener("error", () => {
    webState.error = "iframe error";
  });
}
new MutationObserver(() => {
  for (const f of host.querySelectorAll("iframe:not(.we-fallback)")) watchWebFrame(f);
}).observe(host, { childList: true, subtree: true });

// ── 兜底页 ──
let fallbackFrame = null;
let loadGeneration = 0;
let loadSettled = false;
// 当前装配的加载失败（成功开始新一次 loadCurrent 即清空）。场景以前只把错误写进诊断，
// 父页面看不到；网页的 webError 只服务 iframe 就绪判据。把它同时暴露到 getState，
// 父看护才能区分“加载失败，尚未渲染”与“渲染了但不出帧”，不再一律等到首帧预算。
let loadError = "";
// 装配看门狗：`load()` 既不 resolve 也不 reject（引擎挂死）时，装配失败没有任何落点 ——
// `loadSettled` 一直是 false，`inst.on("error")` 转发不了（那些 error 属于「正在装配的
// 这一次」，本来就是要交给 load() 的拒绝），于是既没有画面、也没有兜底页，只剩宿主的
// 占位图。宿主侧的首帧预算是 15s（src/live-layer.js 的 LIVE_FIRST_FRAME_MS），这里给
// 两倍余量：判挂死的前提是「远超任何合理的装配时间」，慢盘慢慢装配成功不算挂死。
const LOAD_HANG_MS = 30000;
let loadWatchdog = null;
function disarmLoadWatchdog() {
  if (loadWatchdog !== null) {
    clearTimeout(loadWatchdog);
    loadWatchdog = null;
  }
}
function clearFallback() {
  fallbackFrame?.remove();
  fallbackFrame = null;
  window.frameElement?.classList.remove("we-live-fallback-ready");
}
function showFallback() {
  if (fallbackFrame) return;
  loadSettled = false;
  disarmLoadWatchdog(); // 已经放弃这次装配：看门狗不必再喊一次
  try {
    inst.release();
  } catch {
    /* 已释放 */
  }
  const f = document.createElement("iframe");
  f.className = "we-fallback";
  f.setAttribute("sandbox", "allow-scripts");
  f.src = new URL("./default-wallpaper/index.html", import.meta.url).href;
  fallbackFrame = f;
  const generation = loadGeneration;
  f.addEventListener("load", () => {
    if (generation === loadGeneration && fallbackFrame === f && current.type === "scene") {
      window.frameElement?.classList.add("we-live-fallback-ready");
    }
  }, { once: true });
  host.appendChild(f);
}

function handleLoadError(err) {
  const message = String(err?.message ?? err);
  loadError = message.slice(0, 500);
  if (current.type === "web") webState.error = message;
  reportDiag(`装配失败：${message}`, "error");
  showFallback();
}
inst.on("error", (err) => {
  // 装配期间由 load() 接收当前装配的错误。旧画布仍可能发出全局 error。
  if (loadSettled) handleLoadError(err);
});

let volume = params.get("muted") === "false" ? 1 : 0;

function loadCurrent(source) {
  const generation = ++loadGeneration;
  loadSettled = false;
  loadError = "";
  disarmLoadWatchdog();
  clearFallback();
  webState.loaded = false;
  webState.error = null;
  const src = source ?? sourceOf(current);
  if (!src) {
    loadError = current.type === "web" ? "网页壁纸：缺少 src" : "场景壁纸缺少 mediaBase/src";
    reportDiag(loadError, "error");
    showFallback();
    return;
  }
  loadWatchdog = setTimeout(() => {
    loadWatchdog = null;
    // 只有「还在装配、且仍是当前这一代」才判挂死：装配成功（loadSettled）或已经换过
    // 壁纸 / 释放过渲染器（generation 变了）都不是这次装配的失败。
    if (generation !== loadGeneration || loadSettled) return;
    handleLoadError(new Error(`load() ${LOAD_HANG_MS}ms 未落定，按装配失败处理`));
  }, LOAD_HANG_MS);
  inst
    .load(src)
    .then(() => {
      if (generation !== loadGeneration) return;
      disarmLoadWatchdog();
      loadSettled = true;
      inst.setVolume(volume);
      syncSceneMouseParallax();
    })
    .catch((err) => {
      // 首帧超时可能只拒绝 load()，而旧壁纸的拒绝不能替换新画面。
      if (generation !== loadGeneration) return;
      disarmLoadWatchdog();
      if (!fallbackFrame) handleLoadError(err);
    });
}

// ── 媒体集成（Now Playing）：显示数据与控制面分开下发，但库只收一个 MediaSource ──
let mediaInit = null;
let mediaControls = null;
let mediaSrc = null;
function applyMedia(rebuild) {
  if (!mediaInit && !mediaControls) {
    mediaSrc = null;
    inst.setMedia(null);
    return;
  }
  // 宿主没在播时仍要保留控制面：空播点「播放」得打到真实播放器
  const init = mediaInit ?? { hasMedia: false };
  if (mediaSrc && !rebuild) {
    mediaSrc.set(init);
    return;
  }
  mediaSrc = createMediaSource(init, mediaControls ?? undefined);
  inst.setMedia(mediaSrc);
}

function applyFilter(id) {
  host.style.filter = WALLPAPER_FILTERS[id] ?? "";
}

// WebWallGL 3.5.1 在渲染和命中测试中共用相机偏移，但没有独立的鼠标影响热更 API。
// 只在运行时把影响系数置零。保留作者的相机开关、图层深度、指针输入及属性绑定，
// 也不将此临时值写入项目或用户属性。__scene 与抓帧页使用的是同一份运行时场景。
let sceneMouseParallax = params.get("mouseParallax") !== "0";
let mouseInfluenceOverride = null;

function restoreMouseInfluence() {
  const saved = mouseInfluenceOverride;
  mouseInfluenceOverride = null;
  if (!saved || saved.general.cameraparallaxmouseinfluence !== 0) return;
  if (saved.hadValue) saved.general.cameraparallaxmouseinfluence = saved.value;
  else delete saved.general.cameraparallaxmouseinfluence;
}

function syncSceneMouseParallax() {
  const general = !sceneMouseParallax && current.type === "scene" ? window.__scene?.general : null;
  if (general && mouseInfluenceOverride?.general === general && general.cameraparallaxmouseinfluence === 0) return;
  restoreMouseInfluence();
  if (!general || general.cameraparallax == null || Object.isFrozen(general)) return;
  mouseInfluenceOverride = {
    general,
    hadValue: Object.prototype.hasOwnProperty.call(general, "cameraparallaxmouseinfluence"),
    value: general.cameraparallaxmouseinfluence,
  };
  general.cameraparallaxmouseinfluence = 0;
}

window.__wpStats = {
  frame: () => inst.stats,
  script: () => ({ trust: scriptState.trust, skipped: scriptState.skipped, warning: scriptState.warning }),
};

// #270：渲染页自己的 rAF 间隔 —— 共享渲染主线程被 UI/玻璃占住的直接证据。
// 与主窗口的 stall 行按时间戳对齐：两边同时出现 ⇒ 整条渲染线程被占；只有主窗口有 ⇒
// 占用发生在 iframe 之外。节流 3s，避免一次风暴刷满诊断环形缓冲；页面不可见时不记
// （后台 rAF 被浏览器节流，那是假阳性）。
{
  let lastFrameAt = 0;
  let frameGapLoggedAt = 0;
  const watchFrameGap = (ts) => {
    requestAnimationFrame(watchFrameGap);
    // 恢复上下文或修改渲染分辨率会在同一文档重挂场景。复用现有帧回调，不另建轮询。
    if (!sceneMouseParallax) syncSceneMouseParallax();
    const gap = lastFrameAt ? ts - lastFrameAt : 0;
    lastFrameAt = ts;
    if (!gap || gap < 800 || document.visibilityState === "hidden") return;
    const at = Date.now();
    if (at - frameGapLoggedAt < 3000) return;
    frameGapLoggedAt = at;
    reportDiag("framegap=" + Math.round(gap) + "ms", "warn");
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(watchFrameGap);
}

window.__wp = {
  setWallpaper(cfg) {
    current = {
      type: String(cfg?.type || "scene").toLowerCase(),
      src: cfg?.src || "",
      mediaBase: cfg?.mediaBase ?? current.mediaBase,
    };
    if (cfg?.fit) inst.setFit(fitOf(cfg.fit));
    if (cfg?.sceneFps) inst.setFps(Number(cfg.sceneFps));
    if ("filter" in (cfg ?? {})) applyFilter(cfg.filter);
    loadCurrent();
  },
  pause() {
    inst.pause();
  },
  resume() {
    inst.resume();
  },
  setFit(fit) {
    inst.setFit(fitOf(fit));
  },
  setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    inst.setVolume(volume);
  },
  release() {
    loadGeneration++;
    loadSettled = false;
    disarmLoadWatchdog(); // 释放后这次装配不会再落定：看门狗喊出来的只是噪声
    inst.release();
  },
  restore() {
    if (fallbackFrame) loadCurrent();
    else {
      loadSettled = true;
      inst.restore();
    }
  },
  setRenderDpr(dpr) {
    inst.setRenderDpr(Number(dpr) || 0);
  },
  setSceneFps(fps) {
    inst.setFps(Number(fps) || 60);
  },
  setQuality(patch) {
    inst.setQuality(patch ?? {});
  },
  getQuality() {
    return inst.getQuality();
  },
  setAntiAliasing(mode) {
    return applyAntiAliasingHot(mode);
  },
  getAntiAliasingStatus() {
    return antiAliasingStatus();
  },
  setFilter(id) {
    applyFilter(id);
  },
  setSceneMouseParallax(enabled) {
    sceneMouseParallax = enabled !== false;
    syncSceneMouseParallax();
  },
  updateWebProps(wire) {
    const flat = {};
    for (const [k, w] of Object.entries(wire ?? {})) flat[k] = w && typeof w === "object" ? w.value : w;
    // 引擎根据 general 上的 user 绑定更新属性。先还原，再覆盖最新解析结果。
    restoreMouseInfluence();
    try {
      inst.setProperties(flat);
    } finally {
      if (!sceneMouseParallax) syncSceneMouseParallax();
    }
  },
  pushPointer(u, v, buttons, mods) {
    inst.pushPointer(u, v, buttons, mods);
  },
  pointerLeave() {
    inst.pointerLeave();
  },
  pushWheel(dx, dy, mode, mods) {
    inst.pushWheel(dx, dy, mode, mods);
  },
  loadSceneFile(file, project) {
    current = { ...current, type: "scene" };
    loadCurrent(fileSource(file, project));
  },
  setAudioBridge(fn) {
    // 桥返回 null 的帧由库回落内置模拟源；注销同样回落模拟源（不是静音）
    inst.setAudio(typeof fn === "function" ? { snapshot: () => fn() } : null);
  },
  capture(maxWidth) {
    // 3.2.0 起网页壁纸也能抓帧 —— 画面在 sandbox iframe 里，父页读不到它的 canvas，
    // 引擎经 iframe 内的 shim 在「作者刚画完那一拍」取像后回传 dataURL；没有位图可取时给 null
    // （纯 DOM / CSS 排版页、画布被跨源内容污染、shim 未注入或超时）。
    // 旧引擎没有 `captureAsync` ⇒ 回落下面这条只认场景画布的路径，行为与升级前一致。
    // 两种形态统一返回 Promise：调用方（src/live-layer/pointer.js）按异步落地处理。
    const limit = maxWidth && maxWidth > 0 ? maxWidth : 0;
    if (inst && typeof inst.captureAsync === "function") {
      try {
        // 引擎内自带 2s 超时；这里再吞一层异常，一律按「没有帧」处理（调用方回落作者预览图）。
        return Promise.resolve(inst.captureAsync(limit)).catch(() => null);
      } catch { return Promise.resolve(null); }
    }
    try {
      const src = inst.canvas instanceof HTMLCanvasElement ? inst.canvas : host.querySelector("canvas");
      if (!src || !src.width || !src.height) return Promise.resolve(null);
      if (!limit || src.width <= limit) return Promise.resolve(src.toDataURL("image/jpeg", 0.85));
      const off = document.createElement("canvas");
      off.width = limit;
      off.height = Math.max(1, Math.round(src.height * (limit / src.width)));
      const ctx = off.getContext("2d");
      if (!ctx) return Promise.resolve(src.toDataURL("image/jpeg", 0.85));
      ctx.drawImage(src, 0, 0, off.width, off.height);
      return Promise.resolve(off.toDataURL("image/jpeg", 0.85));
    } catch {
      // 画布被跨源内容污染时 toDataURL 会抛 SecurityError
      return Promise.resolve(null);
    }
  },
  getProperties() {
    return inst.getProperties() ?? null;
  },
  setMedia(init) {
    mediaInit = init && typeof init === "object" ? init : null;
    applyMedia(false);
  },
  setMediaControl(controls) {
    mediaControls = controls && typeof controls === "object" ? controls : null;
    applyMedia(true);
  },
  setOcclusion(payload) {
    inst.setOcclusion(payload ?? null);
  },
  getOcclusion() {
    return null;
  },
  getState() {
    const isWeb = current.type === "web";
    return {
      type: current.type || null,
      iframeLoaded: isWeb ? webState.loaded : null,
      webError: isWeb ? webState.error : null,
      loadError: loadError || null,
      paused: inst.paused === true,
      webFps: isWeb ? Math.round(inst.stats.fps || 0) : null,
    };
  },
};

// 遮挡桥（lib/webwallgl/occlusion-bridge.js，由宿主注入 index.html）的唯一入口：
// payload = { occluders, epoch, gen }，null = 清除。桥在本模块之前装好，未就绪时它会静默丢拍。
window.__weSetOcclusion = (payload) => {
  try {
    inst.setOcclusion(payload ?? null);
  } catch {
    /* 遮挡推送失败不影响渲染 */
  }
};

document.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("pagehide", () => {
  loadGeneration++;
  loadSettled = false;
  disarmLoadWatchdog();
  clearFallback();
  inst.destroy();
});

loadCurrent();

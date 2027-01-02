/**
 * 启动只认宿主设置加载后的第一次同步。用户已开始操作时不抢回页面，后台标签页、
 * 嵌入页与「减少动态效果」不自动播放。手动预览由面板按钮显式触发，走同一条管线。
 * 仅在播放或卡片挂载时观察行状态，二者共用一个探测器；无人观察时停止轮询。
 */
const BOOT_SKIP_KEYS = new Set(["Escape", " ", "Enter", "Spacebar"]);
let bootAttempted = false;
let bootRowEnabled = true;
let bootPreviewFailed = false;
let bootPlayback = null;
let bootWatchers = 0;
let bootStopPolling = null;
let bootPollEpoch = 0;

function notifyBootChange() {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function"
      && typeof CustomEvent === "function") {
      window.dispatchEvent(new CustomEvent("we-beta-ext-state-changed"));
    }
  } catch { /* 状态通知是增强，缺 CustomEvent 的环境不影响设置写入 */ }
}

function startBootRowPolling() {
  if (bootStopPolling) return;
  bootPollEpoch += 1;
  bootStopPolling = startRowPolling("/boot-animation-row-state", (enabled) => {
    if (bootRowEnabled === enabled) return;
    bootRowEnabled = enabled;
    if (!enabled) bootPlayback?.stop();
    notifyBootChange();
  }, { immediate: true, interval: () => bootPlayback ? 1000 : 3000 });
}

function watchBootRow() {
  bootWatchers++;
  startBootRowPolling();
  const epoch = bootPollEpoch;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    // dispose 或新一轮探测会推进 epoch：旧 watcher 的迟到释放不得停止新探测。
    if (epoch !== bootPollEpoch) return;
    if (bootWatchers > 0) bootWatchers -= 1;
    if (bootWatchers === 0) {
      bootStopPolling?.();
      bootStopPolling = null;
    }
  };
}

// require.asset 由 DSH 的模块加载器按当前部署前缀解析。旧版或自定义品牌缺图时
// 使用相同修订的随包图集，既不模拟点击新会话，也不访问外网。
async function decodeBootAtlas(image) {
  if (typeof require.asset === "function") {
    try {
      image.src = require.asset("plugins/@deepseek-ai/dsh-client-ui-brand-official/assets/breach-atlas-43c5305a3d4d.webp");
      await image.decode();
      if (image.naturalWidth === FW * 12 && image.naturalHeight === FH * 12) return;
    } catch { /* 继续使用本地备用图集。 */ }
  }
  if (bootPlayback?.image !== image) return;
  image.src = apiUrl("/boot-animation/breach-atlas.webp");
  await image.decode();
}

async function playBootAnimation(style, manual) {
  if (!bootRowEnabled || typeof document === "undefined" || !document.body || document.hidden
    || typeof Image === "undefined" || typeof requestAnimationFrame !== "function") return;
  bootPlayback?.stop();
  const image = new Image();
  // 遮罩会接住焦点；跳过/结束后把焦点还给原来的控件，避免焦点落在已移除的画布上。
  const previousFocus = typeof document.activeElement !== "undefined" ? document.activeElement : null;
  const releaseRow = watchBootRow();
  const capture = { capture: true };
  const session = { image, manual, stop };
  bootPlayback = session;
  let canvas, renderer, frame, timeout, started, resizePending = false;
  let resizeAt = 0;
  let paintedFrame = 0;

  function stop() {
    if (bootPlayback !== session) return;
    bootPlayback = null;
    if (frame !== undefined) cancelAnimationFrame(frame);
    clearTimeout(timeout);
    window.removeEventListener("keydown", onKey, capture);
    window.removeEventListener("pointerdown", onPointer, capture);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pagehide", stop);
    document.removeEventListener("visibilitychange", onVisibility);
    image.removeAttribute("src");
    if (canvas) {
      canvas.removeEventListener("click", stop);
      canvas.remove();
      canvas.width = canvas.height = 0;
    }
    renderer = null;
    releaseRow();
    if (previousFocus && previousFocus !== document.body && previousFocus.isConnected !== false
      && typeof previousFocus.focus === "function") {
      try { previousFocus.focus({ preventScroll: true }); } catch { /* 焦点恢复是增强，失败不影响清理 */ }
    }
  }
  function fail() {
    if (bootPlayback !== session) return;
    stop();
    if (manual) {
      bootPreviewFailed = true;
      notifyBootChange();
    }
  }
  function onKey(event) {
    // 只把明确的跳过键当作跳过：阻止默认行为，避免空格 / 回车穿透激活下方仍聚焦的按钮。
    if (!event || !BOOT_SKIP_KEYS.has(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    stop();
  }
  function onPointer(event) {
    // 图集仍在解码时已开始操作，放弃本次播放。画布上的点击交给 click，防止穿透。
    if (!canvas || event.target !== canvas) stop();
  }
  function onVisibility() { if (document.hidden) stop(); }
  function onResize() { resizePending = true; }
  function tick(now) {
    if (bootPlayback !== session) return;
    if (started === undefined) started = now;
    const elapsed = now - started;
    if (elapsed >= style.ms) { stop(); return; }
    try {
      // 高刷屏按时间采样，保持原片时长。掉帧时直接绘制当前帧，不追补过期画面。
      const nextFrame = Math.round(elapsed * 60 / 1000);
      let resized = false;
      if (resizePending && now - resizeAt >= 120) {
        // 拖拽窗口时合并 resize：静态天空重绘很贵，最多每 120ms 重建一次；其余帧沿用旧分辨率拉伸显示。
        renderer.resize();
        resizePending = false;
        resizeAt = now;
        resized = true;
      }
      if (resized || nextFrame !== paintedFrame) {
        renderer.draw(elapsed / style.ms);
        paintedFrame = nextFrame;
      }
      frame = requestAnimationFrame(tick);
    } catch { fail(); }
  }

  try {
    if (bootPreviewFailed && manual) {
      bootPreviewFailed = false;
      notifyBootChange();
    }
    window.addEventListener("keydown", onKey, capture);
    window.addEventListener("pointerdown", onPointer, capture);
    window.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", onVisibility);
    timeout = setTimeout(fail, manual ? 5000 : 1800);
    await decodeBootAtlas(image);
    if (bootPlayback !== session) return;
    clearTimeout(timeout);
    canvas = document.createElement("canvas");
    canvas.dataset.weBootAnimation = style.id;
    canvas.setAttribute("role", "button");
    canvas.setAttribute("aria-label", weT("跳过开机动画"));
    canvas.tabIndex = 0;
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:2147483647;cursor:pointer;pointer-events:auto;-webkit-app-region:no-drag";
    canvas.addEventListener("click", stop);
    renderer = createBootRenderer(canvas, style.index, image);
    renderer.draw(0);
    document.body.appendChild(canvas);
    // 画布已经声明 tabIndex / role=button；显示时把键盘焦点接过来，遮罩才能确实接住按键。
    if (typeof canvas.focus === "function") {
      try { canvas.focus({ preventScroll: true }); } catch { /* 焦点转移失败时仍可用鼠标 / Esc 跳过 */ }
    }
    window.addEventListener("resize", onResize);
    // 即使合成器停止派发帧，也不让遮罩无限期占用窗口。
    timeout = setTimeout(stop, style.ms + 1000);
    frame = requestAnimationFrame(tick);
  } catch { fail(); }
}

function syncBootAnimation() {
  if (bootPlayback && !bootPlayback.manual && !selection.bootAnimationEnabled) bootPlayback.stop();
  if (bootAttempted || !selection.hostLoaded) return;
  bootAttempted = true;
  if (!selection.bootAnimationEnabled || typeof window === "undefined"
    || window.top !== window || window.navigator?.userActivation?.hasBeenActive
    || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  void playBootAnimation(bootStyle(selection.bootAnimationStyle), false);
}

function disposeBootAnimation() {
  bootPlayback?.stop();
  bootWatchers = 0;
  bootPollEpoch += 1;
  bootStopPolling?.();
  bootStopPolling = null;
}

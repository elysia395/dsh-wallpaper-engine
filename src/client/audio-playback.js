/** 客户端的音频 / 播放桥助手（从 `src/client.js` 按族搬出，函数体逐字未改）。
 *
 * 契约：
 *   1) 本文件不 import —— 构建期由 scripts/build-client.mjs 内联在正文之前，与正文同处一个扁平作用域；
 *      函数体引用的 selection / clampNum / layerEl 等自由名由正文与其它内联模块提供。
 *   2) 搬移只改了"声明住哪"：本段文本与拆前 src/client.js 逐字节相同。
 *   3) 顶层状态（rotationAudioGate、sceneAudioEl、LAYER_KEY_FIELDS）初始化式只有字面量，
 *      两个 `let` 的赋值点都在本文件内；LAYER_KEY_FIELDS 只被层 key 比对读取。
 *   4) 音频闸的开关时机由正文的轮换流程决定：本文件只提供判定与写入函数，不在顶层执行动作。
 */
// 把期望音量写到元素上。muted 与 volume 必须成对设置：只设 volume=0 时部分
// 浏览器仍会在 seek/换源后出声，而只设 muted 会让音量滑块看起来没生效。
// 轮换音频闸生效期间，闸内（=正在淡入的新层）元素一律按 0 处理，见下方
// openRotationAudioGate。
function weApplyAudio(video) {
  if (!video) return;
  const v = isAudioGated(video) ? 0 : weAudioVolume();
  try {
    video.volume = v;
    video.muted = v <= 0;
  } catch { /* ignore */ }
}

// ── 轮换音频闸：BGM 等上一张完全退场后再起播 ─────────────────────────────
// 交叉渐变期间两层同时挂在 DOM 上，且旧层刻意保持播放（真交叉淡化）。若新层
// 立刻带音量起播，两层 BGM 会重叠整整 1.8s。这里在提交瞬间把**新层**所有音源
// 压到 0（<video>/<audio> 走 weApplyAudio 的闸判定，live iframe 走
// __wp.setVolume(0)，场景包 BGM 走 rotationAudioHold 只准备不播），等这次渐变
// 对应的旧层被移除（渐变结束）后再恢复：旧层音频在其可见期内照常出声，新层
// 音频严格晚于旧层退场。若用户在渐变中改音量，恢复时读的是最新值。
let rotationAudioGate = null; // { node, outgoing, released }
function rotationAudioHoldActive() {
  return Boolean(rotationAudioGate && !rotationAudioGate.released);
}
// 元素是否落在「正在淡入的新层」里（闸内 → 音量按 0）。
function isAudioGated(el) {
  const gate = rotationAudioGate;
  if (!gate || gate.released || !el || !gate.node) return false;
  try { return gate.node === el || (typeof gate.node.contains === "function" && gate.node.contains(el)); } catch { return false; }
}
function layerMediaEls(node) {
  if (!node || typeof node.querySelectorAll !== "function") return [];
  try { return Array.prototype.slice.call(node.querySelectorAll("video, audio")); } catch { return []; }
}
function muteNodeAudio(node) {
  for (const el of layerMediaEls(node)) {
    try { el.volume = 0; el.muted = true; } catch { /* ignore */ }
  }
}
function liveFrameOf(node) {
  try {
    return (node && typeof node.querySelector === "function") ? node.querySelector("iframe.we-live-iframe") : null;
  } catch { return null; }
}
function setLiveVolumeNow(frame, volume) {
  if (!frame) return false;
  try {
    const wp = frame.contentWindow && frame.contentWindow.__wp;
    if (!wp || typeof wp.setVolume !== "function") return false;
    wp.setVolume(volume);
    liveApplied.volume = volume; // 同步缓存：心跳 tick 不会再把旧值刷回去
    return true;
  } catch { return false; }
}
// 恢复（=旧层已退场）：新层音源按当前设置出声，场景包 BGM 此刻才起播。
function restoreNodeAudio(node) {
  // isConnected 只在**明确**为 false（已被替换/移除）时跳过：测试 mock 无此属性。
  if (node && node.isConnected !== false) {
    for (const el of layerMediaEls(node)) weApplyAudio(el);
    const live = liveFrameOf(node);
    if (live) { liveApplied.volume = null; applyLiveControls(live); }
  }
  // 场景包 BGM 的元素挂在 body 上（不在层内），它由 hold 标记压住 → 这里放行。
  try { syncSceneAudio(selection); } catch { /* ignore */ }
}
// 这次渐变的旧层退场了 → 放行新层音频。outgoingNode 不匹配说明闸属于别的
// 渐变（快速连切），交给对应那次。
function releaseRotationAudioGateFor(outgoingNode) {
  const gate = rotationAudioGate;
  if (!gate || gate.released) return;
  if (gate.outgoing !== outgoingNode) return;
  gate.released = true;
  rotationAudioGate = null;
  restoreNodeAudio(gate.node);
}
// 强制放行（手动切换 / 卸载）：不再等渐变，闸内层若已不在 DOM 上则只清闸。
function releaseRotationAudioGate() {
  const gate = rotationAudioGate;
  if (!gate) return;
  gate.released = true;
  rotationAudioGate = null;
  restoreNodeAudio(gate.node);
}

// ── 场景包内独立音频（scene-audio）────────────────────────────────────────
// 长安雪等场景把 BGM/音效以独立音频文件（mp3/ogg…）放在 scene.pkg 里，由 WE
// 运行时的音频组件播放；静帧路径**没有播放器**，不补这一步就是无声。这里用独立
// <audio> 元素补上：宿主 /scene-audio 路由抽出音频（最大者当 BGM），音量与
// 总开关复用视频壁纸同一套设置（默认 0 = 静音）。
// 与 sceneVideo 互斥：有内嵌 MP4 时视频自带音轨，避免双声道叠加。
let sceneAudioEl = null;
// 场景包 BGM 的 <audio> 拆机（禁用插件 / 切到无音频形态 / 卸载都要走这里）。
function stopSceneAudioEl() {
  if (!sceneAudioEl) return;
  try {
    sceneAudioEl.pause();
    sceneAudioEl.removeAttribute("src");
    sceneAudioEl.load();
    sceneAudioEl.remove();
  } catch { /* ignore */ }
  sceneAudioEl = null;
}
function syncSceneAudio(selLike) {
  const wantUrl = (selLike && selLike.type === "scene" && selLike.sceneAudioUrl
    && !selLike.sceneVideo
    // live 渲染心跳已过 → 包内音频由 WebWallGL 音频组件自播（音量走
    // __wp.setVolume），外置 <audio> 不启动，避免双声道叠加。
    && !selLike.sceneLiveActive)
    ? selLike.sceneAudioUrl : null;
  if (!wantUrl) {
    stopSceneAudioEl();
    return;
  }
  if (!sceneAudioEl) {
    sceneAudioEl = document.createElement("audio");
    sceneAudioEl.loop = true;
    sceneAudioEl.preload = "auto";
    sceneAudioEl.setAttribute("aria-hidden", "true");
    try { document.body.appendChild(sceneAudioEl); } catch { sceneAudioEl = null; return; }
  }
  weApplyAudio(sceneAudioEl);
  if (sceneAudioEl.getAttribute("data-src") !== wantUrl) {
    sceneAudioEl.setAttribute("data-src", wantUrl);
    sceneAudioEl.src = wantUrl;
    weApplyAudio(sceneAudioEl);
  }
  // 统一跟随有效播放态：用户暂停与一切自动暂停（隐藏 / 人离开 / 失焦 / 电池 /
  // 设置窗让路 / Linux 遮挡 / 软渲染只留静态帧）都要让外置 BGM 真的停。
  // 只停 rAF / 只退静态帧不会释放 Chromium 的 power blocker（`<audio>` 仍在播时系统照旧不睡）。
  if (!isEffectivelyPlaying()) {
    try { sceneAudioEl.pause(); } catch { /* ignore */ }
    return;
  }
  // 轮换音频闸：渐变期间新层的场景 BGM 只装好音源、不播 —— 旧层完全退场后
  // 由 releaseRotationAudioGateFor → syncSceneAudio 放行起播。
  if (rotationAudioHoldActive()) {
    try { sceneAudioEl.volume = 0; sceneAudioEl.muted = true; sceneAudioEl.pause(); } catch { /* ignore */ }
    return;
  }
  if (weAudioVolume() > 0) {
    const p = sceneAudioEl.play();
    if (p && typeof p.catch === "function") p.catch(() => { /* 自动播放被拦：用户点音乐开时再播 */ });
  } else {
    try { sceneAudioEl.pause(); } catch { /* ignore */ }
  }
}

// ── 原生视频停滞看门狗 ────────────────────────────────────────────────
// 浏览器偶尔会在后台恢复后留下假播放态：paused=false、ended=false、error=null，
// 但 readyState 停在 HAVE_CURRENT_DATA，currentTime 与已呈现帧数不再前进。此时
// applyVideoPlayback 的「标志正常就认为在播」会永久放过，界面还显示播放中。
// 只在前台、确实应播且画面已到手时计时；连续一段时间完全无进展才 load() 重载
// 同一媒体管线。重载尝试有退避与上限，持续稳定播放后才会清零重试历史。
const VIDEO_STALL_TICK_MS = 1000;
const VIDEO_STALL_AFTER_MS = 3000;
const VIDEO_STALL_RETRY_BACKOFF_MS = [5000, 15000];
const VIDEO_STALL_STABLE_MS = 15000;
const VIDEO_STALL_MAX_ATTEMPTS = 3;
// 1s 采样下，currentTime 至少真实前进 50ms 才算进展；小于此值的浮点微抖不能掩盖冻结。
const VIDEO_STALL_MIN_TIME_ADVANCE_S = 0.05;
const videoStallStates = new WeakMap();

function videoStallState(video) {
  let st = videoStallStates.get(video);
  if (!st) {
    st = { timer: null, lastTime: null, lastFrames: null, lastProgressAt: 0,
      healthySince: 0, attempts: 0, nextRetryAt: 0, exhausted: false, resumeAt: 0 };
    videoStallStates.set(video, st);
  }
  return st;
}

function videoStallRecoveryExhausted(video) {
  const st = video && videoStallStates.get(video);
  return Boolean(st && st.exhausted);
}

/** 用户显式点「播放」后的新一次机会：保留元素状态机，只重置本轮恢复额度与观察窗。 */
function resetVideoStallRecovery(video) {
  const st = videoStallStates.get(video);
  if (!st) return false;
  st.attempts = 0;
  st.nextRetryAt = 0;
  st.exhausted = false;
  st.healthySince = 0;
  resetVideoStallObservation(video);
  return true;
}

function videoStallSnapshot(video) {
  let time = 0;
  let frames = -1;
  try { const t = Number(video.currentTime); if (Number.isFinite(t)) time = t; } catch { /* ignore */ }
  try {
    if (typeof video.getVideoPlaybackQuality === "function") {
      const q = video.getVideoPlaybackQuality();
      if (q && Number.isFinite(q.totalVideoFrames)) frames = Number(q.totalVideoFrames);
    }
  } catch { /* 质量统计不可用就只比较时间 */ }
  return { time, frames };
}

function videoStallInActiveLayer(video) {
  try {
    if (typeof document === "undefined" || typeof document.getElementById !== "function") return true;
    const layer = document.getElementById(LAYER_ID);
    if (!layer) return false;
    return typeof layer.contains === "function" ? layer.contains(video) : true;
  } catch { return true; }
}

/**
 * 当前播放位置之后是否已有可播数据。正常缓冲欠载时 readyState 也会是 2、
 * paused 仍为 false，但 buffered 不会延伸到 currentTime 之后；把这种欠载
 * 当成"假播放态"去 load() 会丢弃缓冲、反而把卡顿拖长。
 */
function videoHasBufferedAhead(video) {
  try {
    const b = video && video.buffered;
    if (!b || typeof b.length !== "number" || typeof b.end !== "function") return false;
    const t = Number(video.currentTime) || 0;
    for (let i = 0; i < b.length; i += 1) {
      if (Number(b.end(i)) > t + 0.1) return true;
    }
    return false;
  } catch { return false; }
}

/** networkState === NETWORK_IDLE 时浏览器已停止取数：贴缓冲末端也交给看门狗；LOADING 的正常欠载仍跳过。 */
function videoStallIdleAtBufferEdge(video) {
  try { return Number(video.networkState) === 1; } catch { return false; }
}

/** 只有「应该播放、前台可见、有前瞻缓冲或已 IDLE 停取数」才是停滞候选；暂停/加载缓冲/切换中都不算。 */
function videoStallEligible(video) {
  if (!video || video.isConnected === false) return false;
  if (!videoStallInActiveLayer(video)) return false;
  if (typeof document !== "undefined" && document.hidden === true) return false;
  if (video.paused !== false || video.ended === true || video.error || video.seeking === true) return false;
  if (!(Number(video.readyState) >= 2)) return false;
  if (!videoHasBufferedAhead(video) && !videoStallIdleAtBufferEdge(video)) return false;
  try {
    if (typeof isEffectivelyPlaying === "function" && !isEffectivelyPlaying()) return false;
  } catch { return false; }
  return typeof video.load === "function";
}

function videoStallLog(text, level) {
  try { if (typeof liveLog === "function") liveLog("video-resume", text, level || "info"); } catch { /* ignore */ }
}

function videoStallSchedule(video, st) {
  if (st.timer !== null) return;
  const w = typeof window !== "undefined" ? window : null;
  const schedule = w && typeof w.setTimeout === "function" ? w.setTimeout.bind(w)
    : (typeof setTimeout === "function" ? setTimeout : null);
  if (!schedule) return;
  const id = schedule(() => {
    st.timer = null;
    if (videoStallStates.get(video) !== st) return;
    videoStallTick(video, st);
  }, VIDEO_STALL_TICK_MS);
  if (id !== undefined && id !== null) st.timer = id;
}

function stopVideoStallWatch(video) {
  const st = videoStallStates.get(video);
  if (!st) return;
  if (st.timer !== null) {
    try {
      const w = typeof window !== "undefined" ? window : null;
      if (w && typeof w.clearTimeout === "function") w.clearTimeout(st.timer);
      else if (typeof clearTimeout === "function") clearTimeout(st.timer);
    } catch { /* ignore */ }
    st.timer = null;
  }
  videoStallStates.delete(video);
}

function resetVideoStallObservation(video) {
  const st = videoStallStates.get(video);
  if (!st) return;
  st.lastTime = null;
  st.lastFrames = null;
  st.lastProgressAt = 0;
  st.healthySince = 0;
}

function armVideoStallWatch(video) {
  if (!video) return;
  const st = videoStallState(video);
  if (videoStallEligible(video) && st.lastTime === null) {
    const snap = videoStallSnapshot(video);
    st.lastTime = snap.time;
    st.lastFrames = snap.frames;
    st.lastProgressAt = Date.now();
  }
  videoStallSchedule(video, st);
}

function videoStallRecover(video, st, now, snap) {
  if (st.attempts >= VIDEO_STALL_MAX_ATTEMPTS) {
    if (!st.exhausted) {
      st.exhausted = true;
      videoStallLog("still stalled after " + VIDEO_STALL_MAX_ATTEMPTS + " load attempts; auto recovery stopped (ct="
        + snap.time.toFixed(3) + " rs=" + Number(video.readyState || 0) + ")", "warn");
      try { if (typeof syncVideoState === "function") syncVideoState(video); } catch { /* ignore */ }
    }
    return;
  }
  if (now < st.nextRetryAt) return;
  const attempt = st.attempts + 1;
  st.attempts = attempt;
  st.exhausted = false;
  const backoff = VIDEO_STALL_RETRY_BACKOFF_MS[Math.min(attempt - 1, VIDEO_STALL_RETRY_BACKOFF_MS.length - 1)];
  st.nextRetryAt = now + backoff;
  st.lastTime = null;
  st.lastFrames = null;
  st.lastProgressAt = now;
  st.healthySince = 0;
  if (snap.time > 0) st.resumeAt = snap.time;
  videoStallLog("no progress (ct=" + snap.time.toFixed(3) + " rs=" + Number(video.readyState || 0)
    + ") -> load() restart " + attempt + "/" + VIDEO_STALL_MAX_ATTEMPTS, "warn");
  try { video.load(); } catch { /* 下一次无进展仍会按退避重试，最终受上限约束 */ }
  try { applyVideoPlayback(video); } catch { /* ignore */ }
}

function videoStallTick(video, st) {
  if (!video || video.isConnected === false) { stopVideoStallWatch(video); return; }
  if (!videoStallEligible(video)) {
    // 暂停、隐藏、让路、换源或后台是故意不播：刷新基线，不能当成停滞。
    resetVideoStallObservation(video);
    videoStallSchedule(video, st);
    return;
  }
  const now = Date.now();
  const snap = videoStallSnapshot(video);
  if (st.healthySince > 0 && now - st.healthySince >= VIDEO_STALL_STABLE_MS) {
    st.attempts = 0;
    st.nextRetryAt = 0;
    st.exhausted = false;
  }
  if (st.lastTime === null) {
    st.lastTime = snap.time;
    st.lastFrames = snap.frames;
    st.lastProgressAt = now;
  } else {
    // 帧数增长最可靠；质量统计不可用时，只有超过阈值的时间推进才算，挡住 currentTime 微抖。
    const framesMoved = snap.frames >= 0 && st.lastFrames >= 0 && snap.frames !== st.lastFrames;
    const timeMoved = Math.abs(snap.time - st.lastTime) >= VIDEO_STALL_MIN_TIME_ADVANCE_S;
    const moved = framesMoved || timeMoved;
    if (moved) {
      if (st.exhausted) {
        st.exhausted = false;
        try { if (typeof syncVideoState === "function") syncVideoState(video); } catch { /* ignore */ }
      }
      st.lastTime = snap.time;
      st.lastFrames = snap.frames;
      st.lastProgressAt = now;
      if (st.healthySince === 0) st.healthySince = now;
    } else {
      st.healthySince = 0;
      if (st.lastProgressAt > 0 && now - st.lastProgressAt >= VIDEO_STALL_AFTER_MS) {
        videoStallRecover(video, st, now, snap);
      }
    }
  }
  if (videoStallStates.get(video) === st) videoStallSchedule(video, st);
}

function applyVideoPlayback(video) {
  if (!video) return;
  watchVideoState(video);
  weApplyAudio(video);
  if (!isEffectivelyPlaying()) {
    // 后台定时器可能被整段冻结：不能只靠下一次 tick 重置基线，否则回来后会把
    // 暂停期间不计时的时间误算成停滞。停止意图一出现就同步清观察窗。
    resetVideoStallObservation(video);
    try { video.pause(); } catch { /* ignore */ }
    syncVideoState(video);
    return;
  }
  if (!video.paused && !video.ended && !video.error) { syncVideoState(video); return; }
  if (playRefusalBlocks(video)) { syncVideoState(video); return; } // 等用户显式重试
  let p;
  try { p = video.play(); } catch { p = null; }
  if (!p || typeof p.then !== "function") { syncVideoState(video); return; }
  p.then(
    () => {
      if (video.dataset) delete video.dataset.wePlayRefused;
      weApplyAudio(video);
      syncVideoState(video);
    },
    (err) => {
      // 浏览器真的拒绝了这个 play()：如实记录性质，等用户重试（不要沉默）。
      if (video.dataset) video.dataset.wePlayRefused = (err && err.name) || "1";
      syncVideoState(video);
    },
  );
}

// ── 源元数据 + 抽帧转码（抽帧转码 / 帧率上限）────────────────────────────────
// 这一族的实现住在 **`src/wallpaper/video-layer.js`**（探测 → 决策 → 进度轮询 → 落地/回退；
// 构建期内联回本作用域，调用点无需改动）。它拥有 `selection.mediaInfo` / `transcodeState` /
// `transcodeProgress` 三个字段的写入权；依赖清点、入口与不变量见该文件头。
function codecLabel(codec) {
  return { avc1: "H.264", hvc1: "H.265", hev1: "H.265", av01: "AV1", vp09: "VP9", mp4v: "MPEG-4" }[codec] || codec;
}

// 层 key 分段名（wantKey 的拼装顺序，见下）：重建时只报变化的那几段，避免把整条
// 带 scene 令牌的 URL 打进日志 —— 「为什么会重建（重建 = 渲染页冷启动）」必须能答。
const LAYER_KEY_FIELDS = ["type", "url", "edge", "sceneVideo", "audio", "live"];
function keySegBrief(v) {
  const t = String(v == null ? "" : v);
  return t ? (t.length > 46 ? "…" + t.slice(-44) : t) : "∅";
}

/**
 * live-layer-watch.js — 实时管线的**看护 tick / 转移重试 / 抓帧回填**域。
 * （心跳读数、首帧预算、载荷账本与失败归因在同族 `live-layer/probe.js`。）
 *
 * 冷却与库存刷新共用一个代号，失效检查同时覆盖库存提交与重试回调。构建期由 scripts/build-client.mjs 按
 * INLINE_MODULES 顺序内联进同一工厂作用域（本模块排在组装点 src/live-layer.js 之前）。
 * 契约不变：不 import、无顶层可执行语句、只用扁平作用域里的自由名字；导出块只列本模块
 * 真声明过的名字（台架按文件 import 时靠它把名字挂回全局）。
 */
// ── live 心跳 ───────────────────────────────────────────────────────────────
// 1s tick 读渲染页 __wpStats.frame()（{fps, running}，最近 500ms 实测窗口）：
// - 首帧：running 且 fps>0 → 记 sceneLiveActive、iframe 淡入（we-live-on）、
//   音频互斥切换（停外置 <audio>）；
// - 首帧超时 → 失败；
// - 运行期：期望播放却连续 `LIVE_STALL_TICKS` 拍无帧（先单次 resume 自救）或页面失联 → 失败。
//
// 传输类软失败的自动重试：冷却 + 上限（都在会话内，不落盘）。
const LIVE_TRANSFER_RETRY_DELAY_MS = 45000;
const LIVE_TRANSFER_RETRY_LIMIT = 2;
// 重试前等库存刷新：本地 /inventory 正常是亚秒~秒级；请求挂住不能把软失败永久锁死
// （旧实现没有超时，retryNow 永不执行）。超时后保留软失败并重新排队，不消耗重试额度。
const LIVE_RETRY_INVENTORY_TIMEOUT_MS = 10000;
let liveWatch = null; // { frame, wid, timer, startedAt, hardAt, budget, firstFrame, stall, resumed, payload… }
let liveTransferRetryTimer = 0;
let liveTransferRetryTimerWid = ""; // 当前 45s 计时器属于哪张壁纸
// 每一轮重试调度/库存等待的代号：显式清理（重开开关）或新一轮调度会递增它。
// 在途的旧库存请求即使后来成功返回，也不能清掉同一壁纸新一轮的软失败或提前重建。
let liveTransferRetryGeneration = 0;
let liveTransferRetryWaitTimer = 0; // 在途库存刷新的 10s 等待上限（可被清理/新一轮作废）
const liveTransferAttempts = new Map(); // wid -> 传输类软失败的次数（成功即清零）

// ── #532 S3-2：tick 日志的 5s 最小间隔聚合 + 变更摘要 ────────────────────
// 旧行为：verbose 档下每秒一条 tick ⇒ 每条一个 /diag 像素请求（3600/h）。
// 新行为：任意两条 tick 记录的最小间隔**严格大于 5s**（`gap > LIVE_TICK_LOG_PERIOD_MS`）。
// 5s 是下限而不是恰好 5s：1s tick 拍下自然变成每 6s 一条，1h tick 请求 ≤600 条；
// 叠加 diag.js 的 60s 心跳（约 60/h）约 660/h，整体仍严格 < 720/h（#532 验收）。
// 仅 verbose 开启时统计/发送：默认关闭不在每秒热路径上做 liveStateBrief / tickKey /
// tickLog 计算。首次开启时 state.at 仍为 0 ⇒ 首拍立即记录。
// 窗口内出现的不同状态 key（playing/hold/hidden/focus/alive/first/held/softRender）
// 收集进 state.seen；下一发仍在主行展示最新值，并附 changed=1 / transient=[...] 保留
// 瞬时异常历史（例如短时 alive=false 后又恢复），避免旧实现只留 pendingChange 布尔值
// 而把它丢掉。变化不绕过最小间隔；两者都附加 (+N) = 本窗口内被合并的拍数。
// fps / running / served / load / stall 这类每拍都在动的读数不进变化键 —— 它们只会
// 被展示成当前值，不会自己触发立即记录。
const LIVE_TICK_LOG_PERIOD_MS = 5000; // #532 验收：最小间隔必须严格 >5s（恰好 5s 也抑制）
function liveTickLogKey(brief, alive, first, held, soft) {
  return String(brief || "") + "\u0001alive=" + (alive ? 1 : 0)
    + " first=" + (first ? 1 : 0) + " held=" + (held ? 1 : 0) + " soft=" + (soft ? 1 : 0);
}
// 纯函数：喂入上一条状态、当前时刻与当前变化键，返回是否该发、是否含状态变化、
// 被合并的拍数与下一状态（挂在 watch.tickLog 上；stopLiveWatch 置空 liveWatch 即丢）。
// 抑制条件 gap <= 5s（含恰好 5000ms）；gap > 5s 或时钟回拨（gap < 0）才发。
// 窗口内的变化记入 seen（去重），延迟到满足间隔的下一发拍作为 transient 输出。
function liveTickLogStep(state, now, key) {
  const s = state && typeof state === "object" && state.at > 0
    ? state : { at: 0, key: "", suppressed: 0, pendingChange: false };
  if (!s.at) {
    return { emit: true, changed: false, suppressed: 0, transient: [],
      state: { at: now, key, suppressed: 0, pendingChange: false, seen: [] } };
  }
  // 旧形状（没有 seen）按空历史兼容；旧 pendingChange=true 仍记成 changed。
  const seen = Array.isArray(s.seen) ? s.seen.slice() : [];
  if (key !== s.key && seen.indexOf(key) < 0) seen.push(key);
  const gap = now - s.at;
  if (gap >= 0 && gap <= LIVE_TICK_LOG_PERIOD_MS) {
    return {
      emit: false, changed: false, suppressed: 0,
      state: {
        at: s.at, key: s.key, suppressed: (Number(s.suppressed) || 0) + 1,
        pendingChange: s.pendingChange === true || key !== s.key, seen,
      },
    };
  }
  return {
    emit: true, changed: s.pendingChange === true || key !== s.key || seen.length > 0,
    suppressed: Number(s.suppressed) || 0, transient: seen,
    state: { at: now, key, suppressed: 0, pendingChange: false, seen: [] },
  };
}

// ── UI 受压时给实时渲染页降帧──────────────────────────────────────────
// 现场：大 dsh-context 页 + Scene 60fps + 液态玻璃 ⇒ 每次切页整窗卡 ~10s；
// 流式输出期间主线程出现 1.2s+ 停顿，宿主心跳告警「页面主线程可能卡死」，换视频壁纸即消失。
// 机制：scene 渲染页与 DSH UI 同源、跑在**同一个渲染主线程**（web 壁纸才是跨源沙箱的
// 独立进程），UI 的重活（大 DOM 挂载、流式渲染）会直接挤占壁纸的帧循环，反之亦然。
// 能立刻卸掉的负载就是壁纸帧率：检测到主线程停顿就把 `__wp.setSceneFps(15)` 压 30s，
// 安静期满自动回到用户选定的档位；期间再次停顿则续期。只压帧、不 pause、不重建层
// （`selection.sceneLiveFps` 不动 ⇒ 层键不变 ⇒ 不触发 iframe 重载）。
// 这是「下一次」的护栏，救不了已经发生的那一次冻结 —— 别把它说成根治。
// 逃生舱：`?we-live-guard=0`（与 we-ext-swap 同风格，只解析一次）。
const LIVE_GUARD_FPS = 15;
// 电池省电降档（#517）的实时渲染帧率上限：用 30 不用 15 —— #517 实测分层 puppet 重场景在 15fps
// 单帧预算内画不完、逐帧积压导致 GPU 100% / 功耗反升，30 才是稳定省电档。
const BATTERY_SAVER_MAX_FPS = 30;
const LIVE_GUARD_HOLD_MS = 30000;
const LIVE_GUARD_TICK_MS = 1500;      // 1s 心跳迟到 0.5s 以上 ⇒ 主线程被占
const LIVE_GUARD_LONG_TASK_MS = 1200; // PerformanceObserver longtask 门槛
// 玻璃关掉时也要留 stall 证据（对照实验）。不要只在 glass=on 时记 —— 否则
// 「关玻璃做对照，看 diag 里还有没有 stall」必然得到假阴性。
// 每行诊断 = 一个 /diag 像素请求 ⇒ 这条通路节流，被并掉的用 (+N) 带着计数。
const LIVE_GUARD_OFF_LOG_MS = 2000;
// LoAF（long-animation-frame）的门槛与 longtask 同量级 —— 两者都会进同一条 stall
// 行（`via=longtask|loaf`），靠 `liveGuardLastStallAt` 去重，避免一次停顿记两行。
const LIVE_GUARD_LOAF_MS = 1200;
let liveGuardOffLoggedAt = 0;
let liveGuardOffSuppressed = 0;
let liveGuardMutedLoggedAt = 0;      // record-only（隐藏 / 未播放）的节流时钟
let liveGuardMutedSuppressed = 0;
let liveGuardLastStallAt = 0;        // 最近一条 stall 行的时间戳（longtask / LoAF 去重）
let liveGuardLoafLast = null;        // { at, detail } —— 供随后的 longtask 行拼尾巴
let liveGuardUntil = 0;
let liveGuardApplied = 0;             // 当前拍渲染文档最近下发的目标 fps 镜像（0 = 尚未对齐）；实际值按 __wp 存在 liveFpsAppliedByWp
let liveFpsLimiterKind = "";          // 最近一次限帧来源（"" = 未限帧 / "guard" = UI 停顿降帧 / "saver" = 电池省电）
// 每个 __wp 控制面最近一次真正下发的目标 fps。reset/disarm 只清上面的“当前文档镜像”，
// 不能抹掉这份按文档记的事实：stopLiveWatch 会停心跳但保留 iframe，同一份 __wp 之后可能
// 被重新领养；若把它的实际帧率误当成 URL 里的用户基准档，就再也不会下发恢复值。
const liveFpsAppliedByWp = new WeakMap();
let liveGuardObserver = null;
let liveGuardLoafObserver = null;
let liveGuardDisabled;                // undefined = 未解析

function liveGuardIsDisabled() {
  if (liveGuardDisabled !== undefined) return liveGuardDisabled;
  liveGuardDisabled = false;
  try {
    if (typeof location !== "undefined" && location && typeof location.search === "string") {
      let raw = "";
      if (typeof URLSearchParams === "function") raw = new URLSearchParams(location.search).get("we-live-guard") || "";
      else { const m = /[?&]we-live-guard=([^&]*)/.exec(location.search); raw = m ? decodeURIComponent(m[1]) : ""; }
      liveGuardDisabled = String(raw).toLowerCase() === "0";
    }
  } catch { /* 解析异常：保持启用 */ }
  return liveGuardDisabled;
}

// 只在「玻璃真在算值」时降帧：整页代价来自 backdrop-filter 每帧重采样壁纸；
// 玻璃行关闭 / 皮肤让路态（glass.js 会摘掉门控属性）时没有这笔账，别误伤纯壁纸用户。
function liveGuardGlassOn() {
  try { return !!(document.body && document.body.hasAttribute("data-we-glass-page")); } catch { return false; }
}

// 纯决策（便于单测）：给定上一次的截止时刻、当前时刻、这一拍是否停顿。
// 返回 { until, start, stop }：start = 本次新进入降帧；stop = 本次退出降帧。
function liveGuardStep(prevUntil, now, stalled) {
  if (stalled) return { until: now + LIVE_GUARD_HOLD_MS, start: prevUntil <= now, stop: false };
  if (prevUntil > now) return { until: prevUntil, start: false, stop: false };
  return { until: 0, start: false, stop: prevUntil > 0 };
}

function liveGuardTargetFps() {
  const configured = Number(selection.sceneLiveFps) || 30;
  return Math.min(LIVE_GUARD_FPS, configured);
}

// 电池省电是否正在生效：只看 `pauseOnBattery === "saver"` 且当前未接电源（!charging）。
// 故意不读 autoPauseEnabled：saver 只限帧不暂停，不受「自动暂停」总开关管辖。
function batterySaverActive() {
  return Boolean(typeof selection !== "undefined" && selection
    && selection.pauseOnBattery === "saver"
    && typeof weBattery !== "undefined" && weBattery && !weBattery.charging);
}

function resetLiveFpsLedger() {
  liveGuardApplied = 0;
  liveFpsLimiterKind = "";
}

// 纯决策（零外部自由变量，便于行为级单测）：给定用户基准帧率、电池省电上限（0 = 不限）与
// liveGuard 停顿上限（0 = 不限），返回渲染页最终应有的帧率。两路限帧同时命中取更小值 ⇒
// 任一路恢复（如电池降帧中发生 UI 停顿后安静期满，或停顿降帧期间接回电源）都不会顶掉另一路仍生效的限帧。
function resolveLiveSceneFps(baseFps, saverCap, guardFps) {
  const base = Number(baseFps) || 30;
  let want = base;
  if (Number.isFinite(saverCap) && saverCap > 0) want = Math.min(want, saverCap);
  if (Number.isFinite(guardFps) && guardFps > 0) want = Math.min(want, guardFps);
  return want;
}

// 渲染页 setSceneFps 的**唯一写入点**（applyLiveControls 在每次 emit / syncLayers 与 1s 心跳时调用它，
// liveGuard 的开窗 / 到期 / 停看护路径也调它）：按 __wp 查 liveFpsAppliedByWp 去重 ⇒ 稳态零重复写，
// 两路限帧互不覆盖。全程只走 __wp.setSceneFps 热下发（引擎 FrameGate.setFps 保留节拍相位、不重置计量器），
// 不改 selection.sceneLiveFps ⇒ layerWantKey 不变 ⇒ 绝不重建 iframe；
// 也不碰 setRenderDpr（webwallgl 的 setRenderDpr 内部 remountCurrent 会重挂场景）。
function applyLiveGuardFps(frame, until, now) {
  if (!frame) return;
  const degraded = until > now && liveGuardGlassOn() && isEffectivelyPlaying();
  const saverOn = batterySaverActive();
  const limiterKind = degraded ? "guard" : (saverOn ? "saver" : "");
  const want = resolveLiveSceneFps(
    selection.sceneLiveFps,
    saverOn ? BATTERY_SAVER_MAX_FPS : 0,
    degraded ? liveGuardTargetFps() : 0,
  );
  if (!want) return;
  let wp;
  try { wp = frame.contentWindow && frame.contentWindow.__wp; } catch { return; }
  if (!wp || typeof wp.setSceneFps !== "function") return;
  // 以当前 __wp 实际曾经下发的目标为准。第一次见到的文档，其 URL 已带用户基准档，按基准起算；
  // 不能只看 liveGuardApplied 是否为 0：stopLiveWatch/disarm 会清那个全局镜像，但保活 iframe
  // 的同一份 __wp 仍可能停在上一轮的 saver/guard 目标（例如 30），接回电源必须真的写回 60。
  const baseline = Number(selection.sceneLiveFps) || 30;
  const applied = liveFpsAppliedByWp.has(wp) ? liveFpsAppliedByWp.get(wp) : baseline;
  if (want === applied) {
    // 没有下发动作，但当前文档镜像和限帧来源仍要跟上：例如用户基准就是 30 时，
    // saver 生效/退出都不改帧率，kind 不能继续误标为 "saver"。
    liveFpsAppliedByWp.set(wp, applied);
    liveGuardApplied = applied;
    liveFpsLimiterKind = limiterKind;
    return;
  }
  const prevKind = liveFpsLimiterKind;
  try {
    wp.setSceneFps(want);
    liveFpsAppliedByWp.set(wp, want);
    liveGuardApplied = want;
    liveFpsLimiterKind = limiterKind;
    // 电池省电诊断用独立事件名 battery-saver：lib/diag-trace.js 只对 event==='live-guard' 且 detail 含
    // stall= 的行做现场切片，保持 live-guard 取证流纯净（混进电池恢复行不会触发切片，但会干扰计数口径）。
    if (limiterKind === "guard") {
      reportClientDiag("live-guard",
        "fps=" + want + " hold=" + Math.ceil((until - now) / 1000) + "s reason=ui-stall");
    } else if (limiterKind === "saver") {
      reportClientDiag("battery-saver", "fps=" + want + " reason=battery-power");
    } else if (prevKind === "saver") {
      reportClientDiag("battery-saver", "fps=" + want + " restore");
    } else {
      reportClientDiag("live-guard", "fps=" + want + " restore");
    }
  } catch { /* 渲染页内部异常：下一拍再试 */ }
}

// 把主包记的"最后一段够得上成本的相位"拼进 stall 行。没有记录时写 last=none ——
// 这一格本身就是结论：长任务不在我们自己的同步路径里（宿主 DOM / React 提交）。
function livePerfSuffix() {
  try {
    const last = globalThis.__wePerf;
    if (!last || !last.name) return " last=none";
    const age = Math.max(0, Date.now() - Number(last.at || 0));
    return " last=" + last.name + ":" + last.ms + "ms@" + Math.round(age) + "ms";
  } catch { return " last=none"; }
}

// 停顿的归因尾巴：这一行是**心跳迟到**还是 **longtask / LoAF**，以及长任务长在
// iframe 还是宿主窗口。没有这一格，1.2s+ 的停顿只能停在
// 「共享渲染线程」这个定位上，分不出「往帧循环修」还是「往宿主 DOM 修」。
function liveStallMetaSuffix(meta) {
  try {
    if (!meta) return "";
    let s = "";
    if (meta.via) s += " via=" + meta.via;
    if (meta.attr) s += " attr=" + meta.attr;
    if (meta.lt) s += " lt=" + Math.round(Number(meta.lt) || 0);
    if (meta.loaf) s += " " + meta.loaf;
    return s;
  } catch { return ""; }
}

// longtask / LoAF 的 iframe-vs-window 归因。`containerType` 是规范里唯一直接的判据：
// 子文档里的长任务带 `containerType: "iframe"`（帧循环那一半），其余取值原样带出。
// **没有 attribution 时不写 attr**：那可能是顶层窗口的长任务，也可能是这个浏览器版本
// 拿不到归因 —— 两者分不开，就不硬判成 window（宁可缺一格，也不造一个假结论）。
function liveStallAttr(containerType) {
  const t = String(containerType || "");
  if (t === "iframe") return "iframe";
  if (t === "window" || t === "frame") return "window";
  return "";
}

// LoAF（long-animation-frame）比 trace 更省事：entry 自带「哪个脚本 / 函数」与
// style+layout 时长，不用装工具、不用开调试端口。只在 ≥ 门槛时才拼进尾巴。
function liveLoafDetail(entry) {
  try {
    const parts = [];
    const script = entry.scripts && entry.scripts[0];
    if (script) {
      const file = String(script.sourceURL || "").split("/").pop() || "";
      const fn = String(script.sourceFunctionName || "");
      if (file || fn) parts.push("fn=" + (file || "?") + (fn ? ":" + fn : ""));
      if (script.invoker) parts.push("inv=" + String(script.invoker));
    }
    const sl = entry.styleAndLayoutStart
      ? Math.round(Number(entry.startTime || 0) + Number(entry.duration || 0) - Number(entry.styleAndLayoutStart))
      : 0;
    if (sl > 0) parts.push("sl=" + sl + "ms");
    return parts.length ? "loaf=" + parts.join(" ") : "";
  } catch { return ""; }
}

// 记录一次主线程停顿：进入/续期降帧窗口。只在**新进入**时写一行诊断，续期不刷屏。
// #270 起分三态：可见 + 在播 + 玻璃开 ⇒ 照旧开窗降帧；其余（玻璃关 / 页面隐藏 /
// 壁纸未播放）⇒ **只留证据、不降帧**。后两条来自报告人 12-01 的指正：旧实现让仪表
// 在最该记的那一刻缺席，而「关玻璃做对照」在旧实现里必然得到假阴性。
function noteLiveStall(ms, frame, meta) {
  if (liveGuardIsDisabled()) return;
  const now = Date.now();
  const hidden = typeof document !== "undefined" && document.hidden === true;
  const playing = isEffectivelyPlaying();
  if (hidden || !playing) {
    // 只留证据：不碰 liveGuardUntil、不下发 fps。节流与玻璃关同规格，但计数分开 ——
    // 两种 record-only 现场是两组独立对照，混用计数会让其中一组被另一组吃掉。
    if (now - liveGuardMutedLoggedAt < LIVE_GUARD_OFF_LOG_MS) { liveGuardMutedSuppressed += 1; return; }
    const mergedMuted = liveGuardMutedSuppressed ? " (+" + liveGuardMutedSuppressed + ")" : "";
    liveGuardMutedLoggedAt = now;
    liveGuardMutedSuppressed = 0;
    liveGuardLastStallAt = now;
    reportClientDiag("live-guard",
      "stall=" + Math.round(ms) + "ms record-only hidden=" + (hidden ? 1 : 0)
      + " playing=" + (playing ? 1 : 0) + " glass=" + (liveGuardGlassOn() ? "on" : "off")
      + mergedMuted + livePerfSuffix() + liveStallMetaSuffix(meta));
    return;
  }
  if (!liveGuardGlassOn()) {
    // 玻璃关：这笔 backdrop-filter 的账不存在 ⇒ 不降帧、不动 liveGuardUntil；
    // 但**必须留一行**，否则「关玻璃做对照」永远得到假阴性。
    // 节流 + (+N) 计数：既保住次数证据，又不让一次主线程风暴把诊断环形缓冲刷满。
    if (now - liveGuardOffLoggedAt < LIVE_GUARD_OFF_LOG_MS) { liveGuardOffSuppressed += 1; return; }
    const merged = liveGuardOffSuppressed ? " (+" + liveGuardOffSuppressed + ")" : "";
    liveGuardOffLoggedAt = now;
    liveGuardOffSuppressed = 0;
    liveGuardLastStallAt = now;
    reportClientDiag("live-guard", "stall=" + Math.round(ms) + "ms glass=off" + merged + livePerfSuffix() + liveStallMetaSuffix(meta));
    return;
  }
  const step = liveGuardStep(liveGuardUntil, now, true);
  liveGuardUntil = step.until;
  if (step.start) {
    liveGuardLastStallAt = now;
    reportClientDiag("live-guard",
      "stall=" + Math.round(ms) + "ms glass=on → fps=" + liveGuardTargetFps() + " hold=" + (LIVE_GUARD_HOLD_MS / 1000) + "s" + livePerfSuffix() + liveStallMetaSuffix(meta));
  }
  applyLiveGuardFps(frame, step.until, now);
}

// 每拍调用：窗口未到期就续着，到期则恢复用户档位。
function liveGuardTick(frame) {
  if (liveGuardIsDisabled() || !liveGuardUntil) return;
  const now = Date.now();
  if (now < liveGuardUntil) { applyLiveGuardFps(frame, liveGuardUntil, now); return; }
  liveGuardUntil = 0;
  applyLiveGuardFps(frame, 0, now);
}

// longtask 补一条更早的信号：只靠 1s 心跳，短暂停顿要等下一拍才知道；能拿到
// PerformanceObserver 时把 ≥1.2s 的任务也记上（拿不到就静默退化，不影响主路径）。
// entry 自带 `attribution[].containerType` —— 这是唯一能**不用 trace** 就把停顿
// 分到「iframe 帧循环」还是「宿主窗口 DOM」的字段；旧实现只取了 duration 就扔掉。
function armLiveGuardLongTasks() {
  if (liveGuardObserver || liveGuardIsDisabled() || typeof PerformanceObserver !== "function") return;
  try {
    liveGuardObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry || entry.duration < LIVE_GUARD_LONG_TASK_MS) continue;
        const attribution = (entry.attribution && entry.attribution[0]) || null;
        const loaf = liveGuardLoafLast && Date.now() - liveGuardLoafLast.at < 1000 ? liveGuardLoafLast.detail : "";
        noteLiveStall(entry.duration, liveWatch && liveWatch.frame, {
          via: "longtask",
          lt: entry.duration,
          attr: liveStallAttr(attribution && attribution.containerType),
          loaf,
        });
      }
    });
    liveGuardObserver.observe({ entryTypes: ["longtask"] });
  } catch {
    try { if (liveGuardObserver) liveGuardObserver.disconnect(); } catch { /* ignore */ }
    liveGuardObserver = null;
  }
}

// LoAF（long-animation-frame）比 longtask 多给「哪个脚本 / 函数」与 style+layout 时长。
// 同一次停顿若已被 longtask 记过（1s 内）就只当它的尾巴，不再单独成行 —— 否则一次
// 停顿会在 diag 里出现两行，读的人反而分不清是几次。
function armLiveGuardLoaf() {
  if (liveGuardLoafObserver || liveGuardIsDisabled() || typeof PerformanceObserver !== "function") return;
  try {
    liveGuardLoafObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const blocking = Number(entry && entry.blockingDuration ? entry.blockingDuration : 0);
        if (!blocking || blocking < LIVE_GUARD_LOAF_MS) continue;
        const detail = liveLoafDetail(entry);
        liveGuardLoafLast = { at: Date.now(), detail };
        if (Date.now() - liveGuardLastStallAt < 1000) continue;
        noteLiveStall(blocking, liveWatch && liveWatch.frame, {
          via: "loaf", lt: blocking, attr: liveStallAttr(entry.containerType), loaf: detail,
        });
      }
    });
    liveGuardLoafObserver.observe({ type: "long-animation-frame" });
  } catch {
    try { if (liveGuardLoafObserver) liveGuardLoafObserver.disconnect(); } catch { /* ignore */ }
    liveGuardLoafObserver = null;
  }
}

function disarmLiveGuard() {
  for (const observer of [liveGuardObserver, liveGuardLoafObserver]) {
    if (!observer) continue;
    try { observer.disconnect(); } catch { /* ignore */ }
  }
  liveGuardObserver = null;
  liveGuardLoafObserver = null;
  liveGuardLoafLast = null;
  liveGuardUntil = 0;
  liveGuardApplied = 0;
  liveFpsLimiterKind = "";
}

// 宿主窗口模式（页面 URL 的 dsh-desktop-mode 参数；兼容模式为缺省值）。
function desktopWindowMode() {
  try {
    const m = new URLSearchParams(window.location.search).get("dsh-desktop-mode");
    return m === "extended" || m === "advanced" ? m : "compatibility";
  } catch { return "compatibility"; }
}

// A/B 逃生舱：extended 模式的「首帧后延迟换元」自救开关（与 dsh-desktop-mica /
// we-saturate 同风格，只解析一次并缓存）。
//   ?we-ext-swap=1 → 恢复换元（用于复验"启动期子框架合成层坏死"那个老问题）
//   缺省 / 垃圾值 → **不换元**（现行默认）
// 为什么默认关掉：换元后的新元素为防白闪被刻意摘掉 `we-live-on`（见 rebuildLiveFrame），
// 层随即回落垫底图（场景=静态帧、网页=作者预览图），而渲染页仍照旧出声。实机表现
// 「场景/网页壁纸都正常几秒后失效成静态、只有扩展模式、网页退成预览图」与 8000ms
// 定时器 + first-frame-ok 后正好 +8s 的 live-frame-rebuilt 日志逐条吻合 —— 前提
//（"启动期 iframe 永不上屏"）在当前 2.0.14 上已不成立，换元只剩破坏。
let extendedFrameSwap; // undefined = 未解析 · true = 换元 · false = 不换元
function useExtendedFrameSwap() {
  if (extendedFrameSwap !== undefined) return extendedFrameSwap;
  extendedFrameSwap = false;
  try {
    if (typeof location !== "undefined" && location && typeof location.search === "string") {
      let rawFlag = "";
      if (typeof URLSearchParams === "function") {
        rawFlag = new URLSearchParams(location.search).get("we-ext-swap") || "";
      } else {
        const m = /[?&]we-ext-swap=([^&]*)/.exec(location.search);
        rawFlag = m ? decodeURIComponent(m[1]) : "";
      }
      extendedFrameSwap = String(rawFlag).toLowerCase() === "1";
    }
  } catch { /* 解析异常：保持不换元（现行默认），绝不抛出 */ }
  return extendedFrameSwap;
}

// extended 模式下，启动期创建的 live iframe 合成层坏死（元素级红底都上不了
// 屏、文档 reload 与 reparent 均无效，实测 2.0.14；见 first-frame-ok 处的
// 注释）。唯一有效的自救是换一个全新元素：同 src 新帧由宿主在窗口稳定后重新
// 分配，合成恢复。只做一次（dataset 标记）。
// 两个硬约束（首轮实现漏掉后踩出的坑）：
// ① 只在 extended 触发——advanced 的帧合成正常，重建纯属误伤（切壁纸白闪 +
//    指针/音频接线全断）；
// ② 新元素不得拷贝 we-live-on：先隐藏装载，等它自己的 first-frame-ok 由首帧
//    门点亮（走标准淡入），否则加载中的空白 iframe 直接可见 = 闪白。
// 换元后同步改道三条接线：livePointerFrame（窗口 mousemove → pushPointer 的
// 目标）、startMediaSync（模块级 mediaTimer 闭包锁帧，不重发音频就永远断）、
// watch 状态（firstFrame/stall/startedAt 重走首帧门）。
let liveFrameRebuildTimer = 0;
function rebuildLiveFrame(frame, watch) {
  if (desktopWindowMode() !== "extended") return false;
  try {
    if (!frame || frame.dataset.weRebuilt === "1") return false;
    frame.dataset.weRebuilt = "1";
    const fresh = document.createElement("iframe");
    for (const a of frame.attributes) {
      try { fresh.setAttribute(a.name, a.value); } catch { /* ignore */ }
    }
    fresh.classList.remove("we-live-on"); // 场景活着再由首帧门点亮，杜绝白闪
    fresh.classList.remove("we-live-fallback-ready");
    fresh.dataset.weRebuilt = "1";
    if (frame.parentNode) frame.parentNode.replaceChild(fresh, frame);
    else if (frame.isConnected) frame.replaceWith(fresh);
    else return false;
    watch.frame = fresh;
    watch.firstFrame = false; // 新帧重走首帧门：alive 分支会补齐媒体接线/回放/回填
    watch.stall = 0;
    watch.startedAt = Date.now();
    // 新文档的第一帧还没确认：旧激活态不能沿用，否则指针注入 / 媒体桥会在新帧
    // 尚未证明自己活着时被放行。心跳的 alive 分支会在新帧真的出帧后重新置真。
    selection.sceneLiveActive = false;
    // 新 iframe 的 URL 只是旧属性的拷贝，可能早于用户改设置（例如关掉场景鼠标视差）。
    // 这里立刻重放一次当前控制面，并在文档加载完成后再重放一次：否则要等下一拍 1s
    // 心跳才会把「关闭」送到新文档，用户在这段时间移动鼠标仍会看到相机跟随。
    applyLiveControls(fresh);
    try {
      fresh.addEventListener("load", () => {
        if (!fresh.isConnected) return;
        applyLiveControls(fresh);
        ensureLivePointer(fresh);
      });
    } catch { /* ignore */ }
    ensureLivePointer(fresh); // livePointerFrame 闭包还指着被移除的旧元素
    startMediaSync(fresh);    // mediaTimer 闭包锁的是旧帧，音频/Now Playing 断供
    // 遮挡轮询的闭包同样锁旧 iframe；不重挂会让新帧永远收不到 pause/resume，
    // 旧镜像若停在全遮挡还会把新帧永久判成让路态。
    if (selection.type === "scene") startOcclusionPolling(fresh);
    liveLog("live-frame-rebuilt", "wid=" + watch.wid + " mode=extended"
      + " 启动期子框架合成层坏死 → 换新元素重挂同 src（指针/音频已改道）");
    return true;
  } catch { return false; }
}

function startLiveWatch(frame, wid) {
  stopLiveWatch();
  const watch = {
    frame, wid: String(wid || ""), timer: 0,
    startedAt: Date.now(),      // 会被"有正当理由的无帧"重置（暂停 / 传输在动）
    hardAt: Date.now(),         // 首次武装时刻，**从不重置**：预算的绝对上限
    budget: liveFirstFrameBudget(wid),
    payloadToken: String((selection.type === "scene" ? selection.sceneLiveSrc : selection.webLiveSrc) || ""),
    payload: null,              // 宿主账本最近一次读数（null = 未知）
    payloadUnseen: null,        // true = 账本明确说没见过这个 token（取包没到过宿主）
    payloadStart: null,         // 本看护窗口第一次成功采样的留底 {served, completed}
    payloadPrev: 0, payloadGrew: false, payloadPolling: false,
    loadingTicks: 0,
    firstFrame: false, stall: 0, resumed: false, heldPaused: 0, rearmed: false,
    tickLog: { at: 0, key: "", suppressed: 0, pendingChange: false }, // #532 S3-2：tick 日志聚合态
  };
  liveLog("watch-start", "wid=" + watch.wid + " 预算=" + watch.budget + "ms " + liveStateBrief());
  armLiveGuardLongTasks();
  armLiveGuardLoaf();
  watch.lastTick = Date.now();
  // 切回标签页时 setInterval 可能被节流了几分钟：这一跳算「刚醒」而不是「卡死」，
  // 否则回前台会白降 30s 帧率（回调执行时 document.hidden 已经是 false，拦不住）。
  watch.onVisible = () => { if (!document.hidden) watch.lastTick = Date.now(); };
  try { document.addEventListener("visibilitychange", watch.onVisible); } catch { watch.onVisible = null; }
  watch.timer = setInterval(() => {
    // rebuildLiveFrame 会换掉元素；每拍从 watch 取当前 iframe，不能再用启动时的闭包形参。
    const cur = watch.frame || frame;
    if (!cur.isConnected) { liveLog("watch-stop", "iframe 已从文档移除", "info", true); stopLiveWatch(); return; }
    // 心跳迟到 = 主线程被占：这一拍本身就是「UI 受压」的证据。
    const tickAt = Date.now();
    const tickGap = tickAt - (watch.lastTick || tickAt);
    watch.lastTick = tickAt;
    if (tickGap >= LIVE_GUARD_TICK_MS) noteLiveStall(tickGap, cur, { via: "heartbeat", lt: tickGap });
    // 先读统计、后下发控制：虽然 applyLiveControls 已去重（只在变化时
    // resume/pause），保持这个顺序让读数不受任何控制调用的副作用影响。
    const stats = liveStats(cur);
    applyLiveControls(cur);
    // 脚本被安全默认跳过 / 隔离失败 → 面板提示（只在该壁纸的提示变化时 emit）。
    try { noteLiveScriptState(cur, watch.wid); } catch { /* ignore */ }
    liveGuardTick(cur);
    const isWeb = selection.type === "web";
    // `__wp.getState()` 场景 / 网页都可用：loadError 是渲染页显式装配失败（如 scene.pkg 的
    // fetch 拒绝），不是“还没出帧”。网页仍沿用 iframeLoaded/webError 的就绪分型；场景只要
    // 没确认首帧就认这里的显式错误，下一拍就降级，不再拖到首帧预算耗尽误记 timeout。
    const wstate = liveStateOf(cur);
    const loadError = !watch.firstFrame && wstate && typeof wstate.loadError === "string"
      ? wstate.loadError : "";
    const alive = liveHeartbeatAlive(cur, stats, wstate, isWeb);
    // 软渲染兜底：首帧出来后探测一次 GPU 后端。软渲染（SwiftShader /
    // llvmpipe / 无 WebGL）撑不起实时 WebGL，继续跑会把整页拖死；这时 pause()
    // 渲染页、留住最后一帧当静态画面。用户关掉「软件渲染时暂停」即恢复旧行为。
    if (watch.firstFrame && !watch.softRender && liveSoftRenderProbeNow()
      && liveSoftRenderPauseOn()) {
      watch.softRender = true;
      watch.stall = 0;
      liveLog("soft-render-pause", "wid=" + watch.wid + " 检测到软件渲染（"
        + (liveSoftRenderName || weT("无 WebGL")) + "）→ 暂停实时渲染，保留最后一帧", "warn");
      // 探测发生在本拍 applyLiveControls 之后。同步更新播放账本，否则用户立刻关闭兜底时，
      // 账本仍以为页面在播，Web 的可达心跳也不会修复这次漏掉的 resume。
      applyLiveControls(cur);
      detachLivePointerListeners();
    }
    // 兜底暂停期间：无帧是预期行为，不计 stall / 不判失联（与暂停期同一条纪律）。
    if (watch.softRender && liveSoftRenderPauseOn()) { watch.stall = 0; watch.resumed = false; return; }
    // 渲染页明确记录了 iframe 加载错误 → 立即降级，不必等 15 秒超时。
    if (isWeb && wstate && wstate.iframeLoaded === false && wstate.webError) {
      liveFail("load", wstate.webError);
      return;
    }
    if (loadError) {
      liveFail("load", loadError);
      return;
    }
    // 隐藏期不再每秒打一条 tick（每次一条 `/diag` 像素请求）。看护逻辑
    // （stall / 首帧 / 失联）照旧跑，只是不上报 —— 前台切回时 onVisible 会重置窗口。
    // #532 S3-2：可见期也不再每秒一条 —— 任意两条最小间隔严格大于 5s（1s 拍下
    // 每 6s 一条，1h ≤600 条；加 60s 心跳约 660/h < 720/h）。仅 verbose 开启才做
    // 聚合计算，默认关闭时跳过 liveStateBrief/tickKey/state 更新（避免热路径白算）。
    // 窗口内不同的状态 key 收进 state.seen，下一发带最新值 + changed/transient 历史；
    // 变化不绕过间隔，合并拍数仍记成 (+N)。fps / running / served / load / stall
    // 这类每拍都动的读数不进变化键，只作为当前值展示。
    if (typeof document === "undefined" || !document.hidden) {
      if (liveDiagVerbose()) {
        const tickAtLog = Date.now();
        const brief = liveStateBrief();
        const tickKey = liveTickLogKey(brief, alive, watch.firstFrame, watch.heldPaused, watch.softRender);
        const tickLog = liveTickLogStep(watch.tickLog, tickAtLog, tickKey);
        watch.tickLog = tickLog.state;
        if (tickLog.emit) {
          liveLog("tick", () => brief + " fps=" + (stats ? Math.round(stats.fps * 10) / 10 : "null")
            + " running=" + (stats ? stats.running : "null") + " alive=" + alive
            + " first=" + watch.firstFrame + " stall=" + watch.stall + " held=" + watch.heldPaused
            + " load=" + watch.loadingTicks + " served=" + (watch.payload ? watch.payload.served : "?")
            + (tickLog.changed ? " changed=1" : "")
            + (Array.isArray(tickLog.transient) && tickLog.transient.length
              ? " transient=[" + tickLog.transient.map((k) => String(k).replace(/\u0001/g, " ")).join(" | ") + "]"
              : "")
            + (tickLog.suppressed > 0 ? " (+" + tickLog.suppressed + ")" : "")
            , "info", true);
        }
      }
    }
    if (!watch.firstFrame) {
      if (liveFrameHasContent(cur)) {
        noteLayerContent(cur.parentNode?.querySelector("div.we-live-poster"));
      }
      if (alive) {
        watch.firstFrame = true;
        selection.sceneLiveActive = true;
        cur.classList.add("we-live-on");
        // UI fps 探针按需开窗（见 probe.js 的 sampleUiFps）：这里不再起常驻 rAF 链，
        // 采样窗由 reportLiveFps 那一拍自己开。stopLiveWatch 仍调 stopUiFpsProbe
        // 收掉在途窗口。
        // live 真的出首帧 → 清掉准备期超时冷却。手动选择壁纸走的是建层路径、不经过
        // 准备链，所以不在这里清的话，一张「准备期超时过、实际跑得动 live」的壁纸会被
        // 轮换降级成 sceneVideo/静态帧直到页面关闭，而用户手动点开它却是活的。
        clearPrepareLiveTimeout(watch.wid);
        // 真的出过帧 = 这张壁纸跑得动：传输类软失败与它的重试计数一起清零。
        liveSessionFailures.delete(watch.wid);
        liveTransferAttempts.delete(watch.wid);
        liveLog("first-frame-ok", "wid=" + watch.wid + " 用时 " + (Date.now() - watch.startedAt) + "ms"
          + "（总 " + (Date.now() - watch.hardAt) + "ms，预算 " + watch.budget + "ms"
          + (watch.heldPaused ? weT("，暂停期跳过 {n} tick", { n: watch.heldPaused }) : "")
          + (watch.loadingTicks ? weT("，传输中 {n} tick", { n: watch.loadingTicks }) : "")
          + "，整包 " + ((watch.payload && watch.payload.size) || 0) + "B 完成 " + ((watch.payload && watch.payload.completed) || 0) + " 次）");
        try { syncSceneAudio(selection); emit(); } catch { /* ignore */ }
        // 网页壁纸：首帧稳定后抽一帧存到 host（下次加载/重启用它当占位图）。
        maybeCaptureLiveFrame(cur, selection);
        // 「壁纸属性」面板改过的值：网页壁纸随 HTML 种子到达（host 侧合并），
        // 场景壁纸没有种子通道 —— 就绪后在这里回放一次。
        applyStoredUserProps(selection);
        // 媒体桥接线：频谱（拉模式）与 Now Playing 转发。
        startMediaSync(cur);
        // GPU 抓帧回填静态帧缓存（best-effort，见 scheduleLiveFrameBackfill）。
        scheduleLiveFrameBackfill(cur);
        reportClientDiag("live-ready", "firstFrame ok");
        // ── extended 窗口模式：启动期子框架合成层坏死 workaround ──
        //（版本 2.0.14 / 内核 0.1.7-rc.1）：仅 extended 模式下，随页面启动创建的
        // live iframe 无论内容是否在画（toDataURL 有完整帧、GL 无报错），其合成层
        // 永远到不了屏幕——连元素级红底都不显示；而同 URL 的全新 iframe（哪怕含
        // WebGL 子画布）完全正常。兼容/advanced 模式无此问题（advanced 误触发
        // 重建会白闪 + 指针/音频接线全断，用户反馈）。场景链路本身已由
        // first-frame-ok 证明可用，此处把元素整个换成携带同一 src 的新元素：新帧
        // 由渲染进程新 allocations 承载，合成恢复。换元后重置首帧门，让下方
        // alive 分支对新元素再走一遍完整的同步链（媒体接线/属性回放/抓帧回填）。
        // dataset 标记保证只换一次。
        // 重建不在首帧瞬间执行：宿主窗口的合成环境在启动后数秒内仍未稳定
        // （首帧即换，4s 新帧照样坏死，实测），因此先起一次性定时器延后换元。
        // ⚠️ 该前提在当前 2.0.14 上已不成立：live 首帧能正常上屏，而换元把 `we-live-on`
        // 摘掉后层只剩下垫底图（正是"正常几秒后失效"的成因）⇒ **改为 opt-in**，缺省
        // 不换元（见 useExtendedFrameSwap）。
        if (desktopWindowMode() === "extended" && !liveFrameRebuildTimer && useExtendedFrameSwap()) {
          const cursed = cur;
          liveFrameRebuildTimer = setTimeout(() => {
            liveFrameRebuildTimer = 0;
            try {
              if (cursed.isConnected && watch.frame === cursed) rebuildLiveFrame(cursed, watch);
            } catch { /* ignore */ }
          }, 8000);
        }
      } else if (liveWatchdogHeld()) {
        // 主动暂停（失焦/隐藏/用户暂停）→ 是我们自己 applyLiveControls 把渲染页
        // pause() 掉的，而暂停中的渲染页 __wpStats.frame() 恒为 {fps:0,running:false}
        // —— 「无帧」是预期行为，不是失败信号：暂停期间不计时（每 tick 重新起算），
        // 恢复播放后再给满一个预算窗口。缺这条守卫时，轮换的**节点级领养**路径
        // （syncLayers 领养分支在同一个任务里就 applyLiveControls → pause）只要碰上
        // 失焦/隐藏/暂停，15s 后就会把这张壁纸持久记成「首帧超时」并降级回
        // sceneVideo/静态帧（要手动重开开关才能恢复）—— 而渲染页其实是好好的。
        // 运行期 stall 规则早就有同款守卫（见下），这里补齐对称性。
        watch.heldPaused += 1;
        watch.startedAt = Date.now();
        // 标签页隐藏且首帧还没出来：这份载荷是**纯负债** —— 隐藏页的 rAF 被冻结
        //（出帧物理上不可能），而它照样在按实例抢带宽/磁盘/解码器，抢的正是那个
        // **可见**实例（它同时卡在同一个预算里）。停掉载荷（about:blank 会中止在飞
        // 请求），层键不变、垫底图照旧，可见时由 armDeferredLiveFrame 补回 src。
        suspendLivePayload(cur, watch);
      } else {
        // 传输还在动吗 —— 只有宿主账本知道（渲染页 2.0.2 不上报下载进度）。
        // 有进展就与"暂停期"同等待遇：每拍重置计时，只受 hardAt 的绝对上限约束。
        pollLivePayload(watch);
        if (livePayloadFlowing(watch)) {
          watch.loadingTicks += 1;
          watch.startedAt = Date.now();
        }
        if (Date.now() - watch.hardAt > LIVE_FIRST_FRAME_MAX_MS
          || (!livePayloadFlowing(watch) && Date.now() - watch.startedAt > watch.budget)) {
          liveFail("timeout");
        }
      }
      return;
    }
    // 运行期：场景要求持续出帧；网页只要求渲染页可达（能读到 getState / stats，
    // 静止画面本身是正常状态，不是失联）。
    const responsive = isWeb ? Boolean(wstate || stats) : alive;
    if (responsive) {
      // 兜底自愈：这个标志的语义就是「渲染页活着且应在播」，看护心跳在这里的判据
      // （responsive / alive）比任何清零点都权威 —— 而全文件唯一的置真点是上面的
      // **首帧门**，它一辈子只走一次。于是同键重新 apply（领养分支不重载渲染页、
      // 也不重新武装首帧门）会把标志永久钉在 false：画面照播（`we-live-on` 类与
      // 垫底图早就是终态），可消费点全是提前 return —— `livePointerFlush` /
      // `livePointerSample` 挡住指针注入、`startMediaSync` 的 1s 拍挡住音频频谱与
      // Now Playing。用户看到的就是"壁纸有时候坏了，动一下鼠标没反应"。
      // 不在清零点上逐个补，是因为清零点分散（applySelection 三处 / stopLiveWatch）
      // 且各自都有"看起来正当"的理由；把语义的**唯一权威**放回心跳这一层，任何
      // 现在或将来漏掉的清零点都会被下一拍（≤1s）纠回来。
      // ⚠️ 分支进 `responsive`（上面那行），但**自愈本身**挂 `alive && isEffectivelyPlaying()`：
      // 场景暂停期 fps=0 ⇒ `alive` 恒为假，天然不自愈；**网页**的 `alive` 只问 iframe 加载
      // 与否（`iframeLoaded`），暂停期照样为真 —— 暂停语义必须由 `isEffectivelyPlaying()`
      // 补上，否则暂停期会把一个**故意暂停**的渲染页标成 active，指针注入与媒体桥白热。
      // 两头都对：真的在出帧才自愈，暂停/隐藏期不自愈，恢复播放后的第一拍再自愈
      // （延迟 ≤1s，用户无感）。
      // 判据里那第二个 `alive` 是**领养补挂那一跳的同名量**：只看本拍的本地
      // 读数（不读 `__wpStats`）⇒ 心跳这一层不依赖渲染页是否已 load 完。对可达但还没 load
      // 完的网页窗口，它与领养那边（`liveHeartbeatReady`）给出**同一个答案**，于是"标志被清
      // 了但没等到下一次 emit"的缝没有了：最迟下一拍补上。
      if (alive && isEffectivelyPlaying() && liveHeartbeatReady(cur, stats, wstate) && !selection.sceneLiveActive) {
        selection.sceneLiveActive = true;
        if (!watch.rearmed) {
          watch.rearmed = true;
          liveLog("live-rearm", "wid=" + watch.wid + " 心跳自愈（激活态被清后又恢复）", "info");
        }
      }
      watch.stall = 0;
      watch.resumed = false;
      // 帧率取证：每 5 秒一条（只上报，不做任何控制）——「限了 30 还卡」时
      // 这条能立刻分清是壁纸自身帧率低还是整页一起掉。
      watch.fpsTick = (watch.fpsTick || 0) + 1;
      if (watch.fpsTick % 5 === 0) reportLiveFps(watch, cur, stats, wstate);
      return;
    }
    if (liveWatchdogHeld()) { watch.stall = 0; watch.resumed = false; return; }
    watch.stall += 1;
    if (watch.stall === LIVE_STALL_TICKS && !watch.resumed) {
      // 单次自救：contextlost 恢复后渲染器可能停摆但未上报，先推一把。
      watch.resumed = true;
      liveLog("stall-rescue", "wid=" + watch.wid + " 连续 " + watch.stall + "s 无帧 → 试 resume()", "warn");
      try {
        const wp = cur.contentWindow && cur.contentWindow.__wp;
        if (wp) wp.resume();
      } catch { /* ignore */ }
      return;
    }
    if (watch.stall >= LIVE_STALL_TICKS * 2) liveFail("stall");
  }, 1000);
  liveWatch = watch;
  // 只向自有的场景渲染页发送桌面与页面遮挡。第三方 web 壁纸不能收到窗口或面板几何。
  // ⚠️ 必须在看护定时器之后建：两者同为 1s 周期，smoke 夹具按「第一个 1000ms 定时器」认看护。
  if (selection.type === "scene") startOcclusionPolling(frame);
}
function stopLiveWatch() {
  if (!liveWatch) return;
  try { clearInterval(liveWatch.timer); } catch { /* ignore */ }
  try { if (liveWatch.onVisible) document.removeEventListener("visibilitychange", liveWatch.onVisible); } catch { /* ignore */ }
  stopUiFpsProbe();
  // 被领养的帧可能带着上一轮的降帧值继续播（stop 只停心跳、iframe 保活）：
  // 先退出 UI 停顿降帧写回非 guard 目标（电池省电仍生效则保持省电上限），再清状态；teardown 路径上写一次也无害。
  applyLiveGuardFps(liveWatch.frame, 0, Date.now());
  disarmLiveGuard();
  stopMediaSync(liveWatch.frame);
  stopOcclusionPolling(); // 看护停 ⇒ 轮询停（1Hz 心跳断了渲染器会自清遮挡，别留孤儿定时器）
  liveWatch = null;
  // 只重置标志；音频互斥由调用方收敛 —— 重建（fps 切换）时若在这里拉起
  // 外置 <audio>，新一帧 live 又要立刻把它停掉，中间会闪一下双声道。
  selection.sceneLiveActive = false;
}

/**
 * 看护 / 首帧预算 / 载荷延迟共用的「这一拍不该出帧」判据：
 *   · 隐藏页：Chromium 冻结 rAF，出帧物理上不可能（与自动暂停开关无关，防误判失败）；
 *   · 其余：用户暂停或自动暂停（isEffectivelyPlaying 为假）。
 * 把 document.hidden 从 isEffectivelyPlaying() 里移出后，这里显式补回隐藏保护。
 */
function liveWatchdogHeld() {
  return (typeof document !== "undefined" && document.hidden === true) || !isEffectivelyPlaying();
}
// ── 载荷的延迟与暂停（"隐藏的实例不该拉 300MB"）──────────────────────────────
// 首帧**等于整包到齐**，而已知最坏形态是"多个实例同时拉同一份大包互相饿死"：
// 实测 3 个客户端实例在 5 秒内挂同一份 336MB 包，只有最后一个走完，可见那个实例
// 在 15s 时 `stats={"fps":0,"running":false}`（一帧都没出）→ 被判首帧超时并写进
// **全局**失败记忆。而隐藏/不播的实例本来也出不了帧（Chromium 对隐藏页冻结 rAF），
// 它的载荷是纯负债。于是两条对称的纪律：
//   · `liveFrameShouldDefer()` —— 建层时（createLiveFrame）就不赋 src，等"可见且应播"；
//   · `suspendLivePayload()`   —— 加载中途转隐藏：把 src 摘成 about:blank
//     （**会中止在飞请求**），留 `weLiveSrc` 待补。
// 两者都不动层键（层仍算 live）⇒ 不触发重建，垫底图全程在位；补回由
// `armDeferredLiveFrame` 在每次 syncLayers（可见性变化会 emit）里做，幂等。
function liveFrameDeferred(frame) {
  return Boolean(frame && frame.dataset && frame.dataset.weLiveSrc);
}
/** 建层时就该延迟吗（不该在"看不见 / 不该播"时拉载荷）。 */
function liveFrameShouldDefer() {
  return liveWatchdogHeld();
}
/**
 * 延迟的渲染页现在该加载了吗：可见且应播才赋 src。幂等（补过就没有 `weLiveSrc` 了）。
 * 返回是否真的补了 —— 调用点据此写诊断行。
 */
function armDeferredLiveFrame(frame) {
  if (!liveFrameDeferred(frame)) return false;
  if (liveWatchdogHeld()) return false;
  const url = frame.dataset.weLiveSrc;
  frame.dataset.weLiveSrc = "";
  try { frame.src = url; } catch { frame.dataset.weLiveSrc = url; return false; }
  liveLog("live-payload-arm", "延迟的渲染页开始加载（可见且应播；载荷 " + livePayloadSizeBrief() + "）", "info");
  return true;
}
/** 诊断用：从 inventory 里取当前壁纸的包体积（拿不到就 '?'）。 */
function livePayloadSizeBrief() {
  const entry = liveInventoryEntry(selection.id);
  const bytes = Number(entry && entry.scenePkgBytes) || 0;
  return bytes ? (Math.round(bytes / 1048576) + "MB") : "?";
}
/**
 * 隐藏中转隐藏：把还没出首帧的 live 载荷停掉（可见时补回）。
 * **只对"首帧未确认"的帧生效**：已经出过帧的渲染页留着（它不再拉载荷，只有显存），
 * 拆掉它反而会让切回来的那一刻重新下载整包。
 */
function suspendLivePayload(frame, watch) {
  if (!frame || !watch || watch.firstFrame) return false;
  if (typeof document === "undefined" || !document.hidden) return false; // 只有"真的隐藏"才停
  const url = frame.getAttribute && frame.getAttribute("src");
  if (!url || url === "about:blank") return false;
  frame.dataset.weLiveSrc = url;
  try { frame.src = "about:blank"; } catch { return false; }
  liveLog("live-payload-suspend", "wid=" + watch.wid + " 隐藏中且首帧未出 → 停掉载荷（可见时补回）", "info");
  stopLiveWatch();
  return true;
}

// 判定失败：按壁纸写入持久失败记忆或会话内软失败 → syncLayers key 变化重建为旧播放链
//（sceneVideo / 静态帧）→ 恢复外置音频互斥。本会话不再对该壁纸尝试 live，
// 直到用户重开「场景实时渲染」开关（显式重试入口，清空全部记忆）。
//
// **失败分级**（哪些进"所有窗口共用"的持久记忆、哪些只进本会话）：
//   · 传输类（`reason=timeout` 且归因是传输，见 liveFailCauseOf）＝ 这张壁纸渲染不出来的
//     **反证**（同一份包在别的实例 1–2s 就出帧了）⇒ 只进**会话内**软失败，
//     冷却后自动重试一次；绝不写共享设置（那会让一次饿死变成所有窗口的永久降级）。
//   · `stall`（运行期连续无帧）⇒ 同样只进会话内：失焦/被遮挡的窗口（Chromium 对
//     遮挡页冻结 rAF）也会"看起来"在无帧运行，而它跟传输停滞一样不是"这张壁纸
//     渲染不出来"的证据 —— 落盘就会把本机的其它窗口一起拉黑（实测：
//     focus=0 的窗口 stall 落盘后，正常窗口也变静态）。本会话内软失败 + 冷却重试。
//   · 渲染页显式加载失败（`reason=load`，如 scene.pkg 的 `Failed to fetch`）⇒ 也只记会话内
//     软失败：DSH/插件重启时旧媒体源端口会被关闭，下一次启动的新端口本来就能成功；把它
//     当成壁纸的永久失败会让「重启 DSH 后复发、重开开关才好」成真。重试有上限，
//     用尽后本会话停手，但绝不跨重启拉黑这张壁纸。
//   · 其余（首帧超时且确有本窗口的整包完成证据）⇒ 维持原语义：落盘记忆。
function liveFail(reason, detail) {
  const wid = liveWatch ? liveWatch.wid : String(selection.id || "");
  // 失败前抓一份现场：这是「为什么黑/为什么降级」唯一的事后证据（host 侧
  // /wallpaper-engine/diag-log 与渲染页自己的 reportDiag 对齐时间线）。
  const watched = liveWatch;
  const cause = reason === "timeout" ? liveFailCauseOf(watched) : "";
  const loadDetail = reason === "load" ? String(detail || "").slice(0, 220) : "";
  liveLog("liveFail", "reason=" + reason + (cause ? "/" + cause : "") + " wid=" + wid
    + (loadDetail ? " error=" + loadDetail : "")
    + " 运行时长=" + (watched ? Date.now() - watched.startedAt : 0) + "ms"
    + " 总时长=" + (watched ? Date.now() - watched.hardAt : 0) + "ms"
    + " 预算=" + (watched ? watched.budget : 0) + "ms"
    + " stats=" + JSON.stringify(watched ? liveStats(watched.frame) : null)
    + " 已确认首帧=" + Boolean(watched && watched.firstFrame)
    + " 暂停期跳过tick=" + (watched ? watched.heldPaused : 0)
    + " 传输中tick=" + (watched ? watched.loadingTicks : 0)
    + " 载荷=" + JSON.stringify(watched ? watched.payload : null)
    + " 媒体源=" + (resolveSceneMediaBase() || weT("(应用源)"))
    + " " + liveStateBrief()
    + " prepare超时计数=" + (prepareLiveTimeouts.get(String(wid)) || 0)
    + " 帧率档=" + selection.sceneLiveFps, "warn");
  stopLiveWatch();
  if (!wid) return;
  if (cause === "transfer" || reason === "stall" || reason === "load") {
    const attempts = (liveTransferAttempts.get(wid) || 0) + 1;
    liveTransferAttempts.set(wid, attempts);
    const softReason = reason === "load" ? "load" : (cause === "transfer" ? "transfer" : "stall");
    liveSessionFailures.set(wid, softReason);
    reportClientDiag("live-fail", "reason=" + (softReason === "stall" ? "stall-soft" : softReason));
    liveLog("liveFail-soft", "wid=" + wid + " " + (LIVE_FAIL_LABELS[softReason] || softReason)
      + " → 只记会话内、不写全局记忆"
      + (attempts <= LIVE_TRANSFER_RETRY_LIMIT ? weT("，冷却 {s}s 后自动重试", { s: Math.round(LIVE_TRANSFER_RETRY_DELAY_MS / 1000) }) : weT("，已达重试上限")), "warn");
    scheduleLiveTransferRetry(wid, attempts);
  } else {
    const map = Object.assign({}, selection.sceneLiveFailures || {});
    // 记原因而不是 true：设置面板会把它显示出来（用户能反馈「为什么黑」）
    map[wid] = reason === "stall" ? "stall" : "timeout";
    reportClientDiag("live-fail", "reason=" + reason);
    selection.sceneLiveFailures = map;
    // 记下"这条管线挣来了这份记忆"：下次启动才不会被 migrateStaleLiveFailures 当成陌生管线清掉。
    rememberLivePipeline();
    try { persistSelection(); } catch { /* ignore */ }
  }
  try { syncLayers(); } catch { /* ignore */ }
  try { syncSceneAudio(selection); } catch { /* ignore */ }
  try { emit(); } catch { /* ignore */ }
}
/**
 * 显式重试入口（面板重开「场景实时渲染」）用的清理：**会话内**的软失败与重试计数一起清零。
 *
 * 为什么必须是独立入口：`sceneLiveFailures` 是宿主持久化设置（面板那句 `setSetting` 清它），
 * 而传输类软失败住在**内存**里 —— 少了这一条，"重开开关可重试"这条逃生门对传输类失败
 * 不成立（页面上看不见它，它却仍然拦着 live，用户只能刷新页面）。
 */
function clearLiveSessionFailures() {
  liveSessionFailures.clear();
  liveTransferAttempts.clear();
  cancelLiveTransferRetryTimer();
  // 显式重试也是"重新挣一次记忆"的起点：把管线身份一并刷新，避免下一次启动又把这份
  // 清空后的状态当成"陌生管线"再清一遍（无害，但会多写一次盘与一次日志）。
  rememberLivePipeline();
}
/**
 * 各类软失败后的自动重试（会话内，不落盘）。
 *
 * 两条纪律：① **切走了就不重试**（不替用户在他已经不看的那张壁纸上花 300MB）；
 * ② **每次重试前先刷新库存** —— 载荷失败的常见成因不只是空串，还有宿主/插件重启后
 * `scene.pkg` 已经搬到新媒体源端口，而本页 inventory 仍粘着旧端口（本机实测：
 * 旧层还拿着 127.0.0.1:54654，服务端已换到新端口 → fetch 直接 Failed to fetch）。
 * 库存一刷新，`inventorySignature` 含 sceneMediaBase，层键随之变化 ⇒ 用新源重建。
 */
function scheduleLiveTransferRetry(wid, attempts) {
  const key = String(wid || "");
  if (!key || attempts > LIVE_TRANSFER_RETRY_LIMIT) return;
  if (typeof setTimeout !== "function") return;
  // 单槽计时器只能属于当前选中壁纸：A 失败后 45s 内切到 B，B 也软失败时不能因为
  // A 的旧计时器占着槽就丢掉 B 的重试；旧计时器本来也会在到点时因“已切走”空转。
  // 清掉旧的、重新计时 B —— 切走的壁纸按既有纪律不再后台重试。
  if (liveTransferRetryTimer && liveTransferRetryTimerWid === key) return;
  // 没有计时器不等于没有旧轮次：上一轮可能仍在等库存。开始新一轮前必须连它一起作废，
  // 否则旧响应会把本轮（重开开关后同 wid 的）新软失败当成自己的、提前清掉并重建。
  cancelLiveTransferRetryTimer();
  const generation = liveTransferRetryGeneration;
  liveTransferRetryTimerWid = key;
  liveTransferRetryTimer = setTimeout(() => {
    if (generation !== liveTransferRetryGeneration) return;
    liveTransferRetryTimer = 0;
    liveTransferRetryTimerWid = "";
    const stillCurrent = () => generation === liveTransferRetryGeneration
      && String(selection.id || "") === key && liveSessionFailures.has(key);
    if (!stillCurrent()) return;
    const finish = (refreshed, failure) => {
      if (!stillCurrent()) return;
      const invError = selection.inventory && selection.inventory.error;
      const bad = Boolean(failure || invError || (refreshed && refreshed.ok === false));
      if (bad) {
        const why = String(failure || invError || (refreshed && refreshed.superseded ? "superseded" : "inventory-error")).slice(0, 80);
        // 库存未刷新成功不能拿旧 sceneMediaBase 假装重试；保持软失败，并不加 attempts，
        // 下一轮先再刷新。若请求挂住，超时重排会让原代号失效，晚到结果不能再提交。
        liveLog("live-payload-retry", "wid=" + key + " 第 " + attempts + " 次软失败后库存刷新未就绪（" + why + "）→ 保持软失败，稍后再试", "warn");
        scheduleLiveTransferRetry(key, attempts);
        return;
      }
      liveSessionFailures.delete(key);
      const base = String((selection.inventory && selection.inventory.sceneMediaBase) || "");
      liveLog("live-payload-retry", "wid=" + key + " 第 " + attempts + " 次软失败 → 刷新媒体源后自动重试（base=" + base + "）", "info");
      try { syncLayers(); } catch { /* ignore */ }
      try { emit(); } catch { /* ignore */ }
    };
    let refreshed;
    try { if (typeof loadInventory === "function") refreshed = loadInventory({ silent: true, canCommit: stillCurrent }); }
    catch (err) { finish(null, err); return; }
    if (refreshed && typeof refreshed.then === "function") {
      let settled = false;
      const waitTimer = setTimeout(() => {
        if (settled || generation !== liveTransferRetryGeneration) return;
        settled = true;
        liveTransferRetryWaitTimer = 0;
        finish(null, "inventory-timeout");
      }, LIVE_RETRY_INVENTORY_TIMEOUT_MS);
      liveTransferRetryWaitTimer = waitTimer;
      const done = (res, err) => {
        if (settled || generation !== liveTransferRetryGeneration) return;
        settled = true;
        try { clearTimeout(waitTimer); } catch { /* ignore */ }
        if (liveTransferRetryWaitTimer === waitTimer) liveTransferRetryWaitTimer = 0;
        finish(err ? null : res, err);
      };
      refreshed.then((res) => done(res), (err) => done(null, err || "inventory-rejected"));
    } else finish(refreshed, null);
  }, LIVE_TRANSFER_RETRY_DELAY_MS);
}
/**
 * 显式重试 / 新壁纸接管单槽计时器时先取消旧计时器（句柄与归属必须一起清）；
 * 同时作废在途库存等待：清掉其超时计时器并递增 generation，迟到 Promise 的 done 会自行退出。
 */
function cancelLiveTransferRetryTimer() {
  if (liveTransferRetryTimer) { try { clearTimeout(liveTransferRetryTimer); } catch { /* ignore */ } }
  liveTransferRetryTimer = 0;
  liveTransferRetryTimerWid = "";
  if (liveTransferRetryWaitTimer) { try { clearTimeout(liveTransferRetryWaitTimer); } catch { /* ignore */ } }
  liveTransferRetryWaitTimer = 0;
  liveTransferRetryGeneration += 1;
}

// ── live GPU 抓帧回填静态帧缓存 ─────────────────────────────────────────────
// 渲染页的显示 canvas 在 DOM 内（data-webwallgl-gl 标记）且 WebGL2 上下文带
// preserveDrawingBuffer:true —— 父页面同源即可随时 toBlob 抓当前帧，无需渲染
// 页/上游配合。首帧确认后 2.5s（实时画面进稳态）HEAD 探测主帧（裸 URL，拿
// X-WE-GPU-W/H 算**面积**）：
// - 主帧面积 ≥ 画布×0.95（X-WE-GPU=1）→ 不动（cover 缩小显示，大帧无损失）；
// - 主帧缺失（404）、只有自定义画面（204 + X-WE-GPU=0）或明显偏小 ⇒ 抓帧 PUT
//   覆盖（升级，直写——宿主面积守卫兜底，见 /scene-frame-cache）。
// 失败路径会清 token，于是下一次 live 首帧（通常来自重新挂载）可以重试；
// 成功/被更大主帧挡下（409 frame-smaller）则保留 token，避免同一壁纸反复抓帧。
const LIVE_FRAME_BACKFILL_DELAY_MS = 2500;
// 主帧升级判定的面积容差（与宿主 GPU_FRAME_AREA_TOL 同值同义，两端独立部署）：
// 主帧面积 ≥ 画布 × 95% 视为"不比画布小"，保留 + cover 缩放，不抓新帧。
const GPU_FRAME_AREA_TOL = 0.05;
const LIVE_FRAME_BACKFILL_MIN_BYTES = 4096;
// 空帧门禁（内容判定）：体积不可靠 —— headless Chrome 实测全黑 PNG：
// 960×540=12KB / 1080p=44KB / 4K=165KB，全都远超任何固定的字节阈值。改为把
// canvas 降采样到 `LIVE_FRAME_SAMPLE` 见方看亮度分布：近全黑或几乎无对比度 → 判为
// 「还没渲染出画面」，放弃回填（宁可继续用自定义画面，也不要写一张坏帧被 409 永久固化）。
const LIVE_FRAME_SAMPLE = 64;
const LIVE_FRAME_LIT_RATIO = 0.02;   // 亮于阈值(12/255)的像素占比下限
const LIVE_FRAME_MIN_VARIANCE = 4;   // 亮度方差下限（纯色帧≈0）
const LIVE_FRAME_BYTES_PER_PX = 0.02; // 黑帧实测约 0.021 B/px，取作体积地板
function liveFrameLooksUsable(canvas, blob) {
  try {
    const w = Number(canvas.width) || 0;
    const h = Number(canvas.height) || 0;
    // 分辨率相关的体积地板：比固定 4KB 有意义（真实画面远高于此）。
    if (w > 0 && h > 0 && blob.size < Math.max(LIVE_FRAME_BACKFILL_MIN_BYTES, w * h * LIVE_FRAME_BYTES_PER_PX)) {
      return false;
    }
    if (!w || !h) return true; // 尺寸未知：退回调用方的基础体积闸
    const probe = document.createElement("canvas");
    probe.width = LIVE_FRAME_SAMPLE;
    probe.height = LIVE_FRAME_SAMPLE;
    // 读回画布（drawImage → getImageData）：像素留在 CPU 侧，免 GPU 同步回读与 Chrome 的
    // 「multiple readback」警告（与 theme-follow / underlay 的取样腿同一口径）。
    const ctx = probe.getContext && probe.getContext("2d", { willReadFrequently: true });
    if (!ctx || typeof ctx.drawImage !== "function" || typeof ctx.getImageData !== "function") return true;
    ctx.drawImage(canvas, 0, 0, LIVE_FRAME_SAMPLE, LIVE_FRAME_SAMPLE);
    const px = ctx.getImageData(0, 0, LIVE_FRAME_SAMPLE, LIVE_FRAME_SAMPLE).data;
    let lit = 0, sum = 0, sumSq = 0, n = 0;
    for (let i = 0; i + 3 < px.length; i += 4) {
      const lum = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
      sum += lum; sumSq += lum * lum; n++;
      if (lum > 12) lit++;
    }
    if (!n) return true;
    const mean = sum / n;
    const variance = sumSq / n - mean * mean;
    return lit / n >= LIVE_FRAME_LIT_RATIO && variance >= LIVE_FRAME_MIN_VARIANCE;
  } catch {
    return true; // 采样失败不阻断（基础体积闸已过）
  }
}
let liveFrameBackfill = { token: "", timer: 0 };
function cancelLiveFrameBackfill() {
  if (liveFrameBackfill.timer && typeof window !== "undefined" && typeof window.clearTimeout === "function") {
    try { window.clearTimeout(liveFrameBackfill.timer); } catch { /* ignore */ }
  }
  liveFrameBackfill = { token: "", timer: 0 };
}
// 抓一张实时画面回填 <key>_gpu.png。
// opts.force = 用户在面板上点了「重新截」：即使缓存里已有 GPU 帧也重抓一张，
// 且失败原因要**告诉用户**（后台自动回填是静默的）。仍然遵守原有的安全顺序：
// 先抓帧 + 过内容门禁，**成功之后**才清旧帧 —— 抓不到就原样保留，绝不留空槽。
function scheduleLiveFrameBackfill(frame, opts) {
  const force = Boolean(opts && opts.force);
  const src = selection.sceneFrameUrl || "";
  if (!src || src.indexOf("/scene-frame/") === -1 || !frame) {
    if (force) { gpuFrameUi.recapturing = false; gpuFrameUi.error = weT("拿不到实时画面（这个壁纸没有实时渲染）"); try { emit(); } catch { /* ignore */ } }
    return;
  }
  if (typeof window === "undefined" || typeof window.setTimeout !== "function") return;
  const token = String(src.split("/scene-frame/").pop() || "").split("?")[0];
  // force 要能打断「同一 token 已排队/在途」的去重（否则用户点了没反应）。
  if (!token || (!force && liveFrameBackfill.token === token)) return;
  cancelLiveFrameBackfill();
  liveFrameBackfill.token = token;
  const backfillWid = String(selection.id || "");
  // 本次是否因「存帧几何不符」而重抓（落地后据此刷新屏上静帧 + 留诊断痕迹）。
  let recaptured = false;
  let recaptureSize = "";
  let forceErrorLatched = false; // force 的"明示失败"一旦落账，成功路径不得擦掉
  // 手动重抓的失败原因要落到面板上（后台自动回填失败是静默的，只在 liveLog 留痕）。
  const forceFail = (msg) => {
    if (!force) return;
    liveLog("gpu-frame-recapture-fail", "wid=" + backfillWid + " " + msg);
    gpuFrameUi.recapturing = false;
    gpuFrameUi.error = msg;
    try { emit(); } catch { /* ignore */ }
  };
  liveFrameBackfill.timer = window.setTimeout(() => {
    liveFrameBackfill.timer = 0;
    (async () => {
      // 画布面积先于 HEAD：升级判定是「主帧面积 ≥ 我的画布面积」——基准取**抓帧
      // 用的那个 canvas**（存帧的 IHDR 就是它的尺寸）。canvas 读不到 ⇒ 面积未知
      // ⇒ 保守保留（无头/极简环境不写缓存，避免无休止重抓）。
      const win = frame.contentWindow;
      const doc = win && win.document;
      const canvas = doc && typeof doc.querySelector === "function"
        ? doc.querySelector("canvas[data-webwallgl-gl]") : null;
      const canvasW = canvas ? Number(canvas.width) || 0 : 0;
      const canvasH = canvas ? Number(canvas.height) || 0 : 0;
      const areaRef = canvasW > 0 && canvasH > 0 ? canvasW * canvasH : 0;
      const head = await apiHead(src);
      const hh = head.response;
      const hasGpu = Boolean(head.ok && hh && hh.headers
        && typeof hh.headers.get === "function" && hh.headers.get("x-we-gpu") === "1");
      // 主帧面积：宿主从 PNG 的 IHDR 读（X-WE-GPU-W/H）。缺失 = 未知几何 ⇒ 按
      // 「可能偏小」处理：抓一次，宿主面积守卫兜底（真比盘上小会被 409 拒掉，
      // 主帧毫发无损）——重抓一次必然收敛到正确状态。
      let masterArea = 0;
      if (hasGpu) {
        const gw = Number(hh.headers.get("x-we-gpu-w"));
        const gh = Number(hh.headers.get("x-we-gpu-h"));
        masterArea = Number.isFinite(gw) && gw > 0 && Number.isFinite(gh) && gh > 0 ? gw * gh : 0;
      }
      // **只升不降**：主帧面积 ≥ 我的画布（容差内）⇒ 保留（显示侧 cover 缩小，
      // 大帧缩小无损失）；主帧明显更小、缺失、或几何未知 ⇒ 抓我的尺寸覆盖（升级
      // —— 未知也敢抓，因为宿主面积守卫兜底：真比盘上小的帧会被 409 拒掉，主帧
      // 毫发无损，重抓一次必然收敛）。频繁调整窗口大小在这里零成本：形状变小
      // 根本不触发抓帧。force（「重新截」）一律重抓。
      const stale = force || (hasGpu && areaRef > 0
        && (masterArea <= 0 || masterArea < areaRef * (1 - GPU_FRAME_AREA_TOL)));
      // 主帧面积达标（≥ 画布×0.95）：无需抓帧，保留 token 免重复。
      if (hasGpu && !stale) return true; // 主帧面积达标：保留
      if (!hasGpu) {
        // 主帧缺失：首次回填（而非清写）。
        liveLog("gpu-frame-slot-missing", "wid=" + backfillWid + " 主帧缺失 → 抓帧回填", "info", true);
      } else if (stale && !force) {
        liveLog("gpu-frame-stale", "wid=" + backfillWid + " 主帧 "
          + Math.round(masterArea / 10000) + " 万px < 画布 "
          + Math.round(areaRef / 10000) + " 万px → 升级重抓");
      }
      if (!canvas || typeof canvas.toBlob !== "function") {
        if (force) forceFail(weT("拿不到实时画面（实时渲染没在运行，或渲染页还没画布）"));
        return false;
      }
      const blob = await new Promise((resolveBlob) => {
        try { canvas.toBlob(resolveBlob, "image/png"); } catch { resolveBlob(null); }
      });
      if (!blob || blob.size < LIVE_FRAME_BACKFILL_MIN_BYTES) {
        if (force) forceFail(weT("抓到的画面是空的（实时渲染还在启动中？稍等一两秒再试）"));
        return false;
      }
      // 内容门禁：黑帧/纯色帧判为未渲染 → 放弃（保留槽里原有的帧）。
      if (!liveFrameLooksUsable(canvas, blob)) {
        if (force) forceFail(weT("抓到的画面还没有内容（全黑/纯色）→ 已保留原来那张"));
        return false;
      }
      // 清旧帧只属于 **force**（用户要换内容）：且放在抓帧+门禁**之后**——先清后
      // 抓一旦抓帧失败就只剩空槽，比留旧帧更糟。自动升级路径**不清**：PUT 直写，
      // 宿主面积守卫保证小帧覆盖不掉大帧（409 frame-smaller = 别处有更大的帧，
      // 那就保留它），删这一步纯属多余。等面积覆盖放行 = force 在换内容。
      let clearedOld = true;
      if (force) {
        const del = await apiDelete("/scene-frame-cache/" + encodeURIComponent(token), { parse: true });
        // 只认 HTTP 层成败：200 + removed:false（本来就没有/已被并发清掉）也算清完。
        clearedOld = Boolean(del && del.ok);
        if (!clearedOld) {
          liveLog("gpu-frame-stale-keep", "wid=" + backfillWid + " 旧帧删除失败 → 仍尝试覆盖写", "info", true);
        }
      }
      const put = await apiFetch("/scene-frame-cache/" + encodeURIComponent(token), {
        method: "PUT",
        headers: { "Content-Type": "image/png" },
        body: blob,
      });
      // 200 写入成功 / 409 frame-smaller（盘上有更大的主帧，我的写入被守卫拒了）：
      // 两种都算「已定局」——409 时主帧在位且比我的大，显示侧只会更好，不必重试。
      const ok = Boolean(put && (put.ok || put.status === 409));
      // force 且旧帧没删掉且 PUT 被守卫拒了：用户要的"换一张"没发生，必须明示失败
      //（静默成功会让面板显示已重抓而画面纹丝不动）。
      if (ok && force && !clearedOld && put.status === 409) {
        forceErrorLatched = true;
        forceFail(weT("旧实时帧删不掉（被占用或宿主报错）→ 没有换成新抓的这张，可稍后重试"));
      }
      // 槽位内容刚被替换：留存里那份字节已不对应盘上这张帧，撤掉（下一次建层重新取、重新留）。
      if (ok && put.ok) {
        releaseFrameBytes(token);
        recaptured = true;
        recaptureSize = canvasW + "x" + canvasH;
      }
      if (!ok && force) forceFail(weT("写入失败（宿主返回 {status}）", { status: put && put.status }));
      return ok;
    })().then((settled) => {
      // 抓帧 + 上传是异步的（多 MB PNG 要 0.1–1s），期间用户可能已经切走：
      // 状态更新只对发起时那张壁纸有效 —— 否则会给**当前**壁纸打上「已有 GPU 帧」
      // 的假标记（面板提示错、30s 内被误判为 pinned）。host 侧写入
      // 仍落在 token 自己的槽位，下次回到这张壁纸时面板探测自然会读到。
      if (settled && force) {
        gpuFrameUi.recapturing = false;
        if (!forceErrorLatched) gpuFrameUi.error = ""; // 明示失败在屏：不得被成功路径擦掉
        try { emit(); } catch { /* ignore */ }
      }
      if (String(selection.id || "") !== backfillWid) return;
      if (settled) {
        // 缓存里已有（或刚写入）GPU 帧 → 面板提示「优先于全部档位」。
        markGpuFrameProbed(backfillWid, true);
        markGpuFramePin(token, true); // 该 token 槽位刚写入 GPU 帧：探测缓存同步生效，无需再探
        if (recaptured && !forceErrorLatched) {
          liveLog("gpu-frame-recaptured", "wid=" + backfillWid + " 已按当前视口重抓（" + recaptureSize + "）");
          // 屏上若正显示这张静帧（静态帧壁纸 / live 垫底 poster）→ 就地重挂取回新图。
          refreshStaticFrameNodes(token);
        }
        try { emit(); } catch { /* ignore */ }
        return;
      }
      // 未定局（拿不到画面、门禁判定未渲染、网络失败）→ 清 token 允许下次重试。
      if (liveFrameBackfill.token === token) liveFrameBackfill.token = "";
      if (force) forceFail(weT("这次没抓成（拿不到画面或写入失败）→ 原来那张没动"));
    }).catch(() => {
      if (liveFrameBackfill.token === token) liveFrameBackfill.token = "";
      forceFail(weT("抓帧过程出错 → 原来那张没动"));
    });
  }, LIVE_FRAME_BACKFILL_DELAY_MS);
}


export { startLiveWatch, stopLiveWatch, scheduleLiveFrameBackfill, cancelLiveFrameBackfill, clearLiveSessionFailures, liveWatch };

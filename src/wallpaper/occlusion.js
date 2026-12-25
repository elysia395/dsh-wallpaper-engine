/**
 * occlusion.js — 场景壁纸的遮挡投递。把宿主窗口和本页确定不透明的面板转换为画布
 * CSS 像素，交给 scene-live 的遮挡桥（`window.__weSetOcclusion`）统一分档。
 *
 * ══ 为什么轮询器住在客户端 ════════════════════════════════════════════════════
 * 桌面窗口快照的生产在宿主（lib/occlusion/，1Hz 心跳）；页面内遮挡直接从 DOM 采集，
 * 不依赖宿主接口，仅开页面增强时不请求 /occlusion。「渲染页在哪」只有客户端知道 ——
 * live iframe 是客户端建的，遮挡桥按 `e.source === window.parent` 认亲。客户端是
 * 唯一能同时摸到两头的角色：轮询宿主（apiJson）+ 投递渲染页（postMessage）。
 *
 * ══ 数据流与变换 ══════════════════════════════════════════════════════════════
 *   宿主快照 rects（自窗客户区像素，原点=壳窗左上）
 *     × scale = innerWidth / own.w        ← 画布 CSS 像素 ÷ 自窗像素
 *     → occluders（canvas-local CSS px）→ {__weLive:1, op:'setOcclusion',
 *       payload:{occluders, epoch, gen}} 投给 frame.contentWindow。
 *   同一拍采集页面内的可见面板。桌面后端不可用时仍可单独使用面板，两种来源都没有
 *   才 clear。只观察已采纳的面板及其祖先，布局变化先撤回旧矩形，下一拍再按新布局投递。
 *   不把玻璃、不规则裁剪、运动或变换中的画面当作遮挡，不对聊天消息做逐项测量。
 *
 * ══ 不变量 ════════════════════════════════════════════════════════════════════
 *   · **1Hz 与宿主心跳同频**：渲染器对 >3s 陈旧快照自动清遮挡，所以停轮询 = 停功能，
 *     不允许"偶尔发一帧"心态；文档隐藏（visibilitychange）时暂停是唯一例外 ——
 *     隐藏页的渲染器本来就被冻结，恢复可见时立即补一拍。
 *   · **网络失败退避**：桌面快照连挂 3 次把周期放宽到 5s，成功即回 1Hz（机检 B4）；
 *     仅开页面遮挡时不访问宿主，周期不受桌面接口失败影响；
 *   · **启用时每拍必投**：即使内容没变也重发（1 消息/秒）——渲染器按「最近一次收到的
 *     payload 时间」判陈旧（>3s 自动清遮挡），同内容抑制会让静止画面饿死自己；
 *   · **浏览器安全**：无 import/require/Node API（build 内联纪律，见
 *     scripts/build-client.mjs INLINE_MODULES）；网络只走 apiJson（零裸 fetch 棘轮）。
 */

var OCCLUSION_POLL_MS = 1000;        // 与宿主心跳同频（渲染器 3s 陈旧线 ⇒ 必须严格 ≤3s）
var OCCLUSION_BACKOFF_MS = 5000;     // 连续失败后的退避周期
var OCCLUSION_BACKOFF_AFTER = 3;     // 连续失败多少次后开始退避

var occlusionTimer = 0;
var occlusionFrame = null;
var occlusionInflight = null;
var occlusionFailures = 0;
var occlusionOnVis = null;           // visibilitychange 监听（启动时武装）
var occlusionPanelWatch = null;
// 仅开页面遮挡时的本地快照：没有桌面矩形，仍走同一套页面采集、并集与投递。
var LOCAL_PAGE_OCCLUSION_SNAPSHOT = {
  ok: 1, backend: 'none', epoch: '', gen: 0, own: null, rects: null,
};

/**
 * 启动轮询（幂等：先停旧的再开新的）。`frame` 是 scene-live iframe；
 * 非 scene 壁纸（web/视频/静态）由调用点（live-layer.startLiveWatch）把关不进来。
 */
function startOcclusionPolling(frame) {
  stopOcclusionPolling();
  occlusionFrame = frame;
  occlusionFailures = 0;
  occlusionOnVis = function () {
    // 隐藏期间渲染页被冻结，无需投递；恢复可见立即补一拍再回到常频。
    if (document.hidden) {
      stopOcclusionPanelWatch();
      return;
    }
    occlusionTick();
  };
  document.addEventListener('visibilitychange', occlusionOnVis);
  occlusionTimer = setInterval(occlusionTick, OCCLUSION_POLL_MS);
  occlusionTick();
}

/** 停止轮询并解绑（幂等）。不清渲染页侧遮挡 —— iframe 即将销毁/换源，无需消息。 */
function stopOcclusionPolling() {
  stopOcclusionPanelWatch();
  if (occlusionTimer) {
    clearInterval(occlusionTimer);
    occlusionTimer = 0;
  }
  if (occlusionOnVis) {
    document.removeEventListener('visibilitychange', occlusionOnVis);
    occlusionOnVis = null;
  }
  occlusionFrame = null;
  occlusionInflight = null;
  // 遮挡暂停的镜像也要复位：上一张壁纸若处于全遮挡，换壁纸后新视频会按这个旧 true
  // 被判「被遮挡」而暂停，直到下一次遮挡轮询（最多约 1–2s，含看门狗）才纠正。
  occlusionRendererPause = false;
  // op 基线一并复位：否则换壁纸后首拍 op 与上一会话终态相同 ⇒ 不留日志，
  // QA 对账在轮换场景丢首条证据。
  occlusionLastOp = null;
}

function occlusionPolicyEnabled() {
  return (typeof autoPauseEnabled === 'function' ? autoPauseEnabled() : true)
    && (typeof selection === 'undefined' || !selection || selection.pauseOnCovered === true);
}

// 可选性能增强：按页面内不透明面板（侧栏 / 底栏 / 对话框）降帧或暂停。DEFAULTS 基线关闭
// （在 PRESET_EXCLUDED_KEYS，新装也取 DEFAULTS）；只受自动暂停总开关与自己的开关管辖；
// 老的 pauseOnCovered 仍只管桌面窗口（Linux X11）。
function pageOcclusionOn() {
  return (typeof autoPauseEnabled === 'function' ? autoPauseEnabled() : true)
    && typeof selection !== 'undefined' && !!selection && selection.pageOcclusionEnabled === true;
}

function occlusionTick() {
  const frame = occlusionFrame;
  if (!frame || !frame.isConnected || occlusionInflight) return;
  if (document.hidden) return; // 隐藏页渲染器冻结；恢复时 visibilitychange 补拍
  const src = String(frame.src || '');
  if (!src || src === 'about:blank') return; // 延迟加载期：还没有渲染页可投递
  let targetOrigin = '*';
  try {
    const o = new URL(src).origin;
    if (o && o !== 'null') targetOrigin = o;
  } catch (e) { /* 畸形 src：保持 '*'，桥按 e.source 认亲 */ }
  // 开关关闭时保留轻量定时器以便恢复，但不再访问宿主，也不重复向已清空的帧发送消息。
  const hostOcclusionOn = occlusionPolicyEnabled();
  if (!hostOcclusionOn && !pageOcclusionOn()) {
    if (occlusionLastOp !== 'clearOcclusion') deliverOcclusionSnapshot(frame, null, targetOrigin);
    return;
  }
  // 只开页面遮挡：本地面板已经足够，不等、也不请求桌面快照接口。桌面接口失败
  // 不能连带停掉这条纯本地路径；同时把之前桌面快照的失败退避恢复成 1Hz 心跳。
  if (!hostOcclusionOn) {
    resetOcclusionBackoff();
    deliverOcclusionSnapshot(frame, LOCAL_PAGE_OCCLUSION_SNAPSHOT, targetOrigin);
    return;
  }
  const request = tryOcclusionFetch();
  occlusionInflight = request;
  request
    .catch(function () { return null; })
    .then(function (snap) {
      // 即使新会话复用同一 iframe，旧请求也不能解锁新请求或覆盖新的暂停状态。
      if (occlusionInflight !== request) return;
      occlusionInflight = null;
      if (frame !== occlusionFrame || !frame.isConnected || document.hidden || frame.src !== src) return;
      if (!snap || snap.ok !== 1) {
        // 网络失败退避：连挂 N 次放宽周期；成功即回常频。不投递 —— 渲染器的
        // 3s 陈旧线自会兜底，比乱发 clear 更诚实（旧遮挡还在就别假装没有）。
        // 但**镜像要跟着衰减**：失败 ≥3s 后渲染器已自回 run 全速，镜像若停在
        // true 会让看护豁免 stall/首帧预算（与真实状态单向漂移）。
        occlusionFailures++;
        if (occlusionFailures >= OCCLUSION_BACKOFF_AFTER) {
          if (occlusionFailures === OCCLUSION_BACKOFF_AFTER) {
            clearInterval(occlusionTimer);
            occlusionTimer = setInterval(occlusionTick, OCCLUSION_BACKOFF_MS);
          }
          stopOcclusionPanelWatch();
          occlusionRendererPause = false;
        }
        return;
      }
      resetOcclusionBackoff();
      deliverOcclusionSnapshot(frame, snap, targetOrigin);
    });
}

/** 桌面快照恢复（或切到只走本地页面采集）⇒ 清失败计数并把退避中的周期换回 1Hz。 */
function resetOcclusionBackoff() {
  const wasBacking = occlusionFailures >= OCCLUSION_BACKOFF_AFTER;
  occlusionFailures = 0;
  if (wasBacking && occlusionTimer) {
    clearInterval(occlusionTimer);
    occlusionTimer = setInterval(occlusionTick, OCCLUSION_POLL_MS);
  }
}

/** 宿主快照拉取。失败回 null（含非 2xx）——apiJson 不抛错，形状见 api-client。
 *  2s 看门狗：occlusionInflight 门闩在 fetch settle 前不放行，一个永不结算的请求
 *  （socket 半开、宿主挂起、休眠恢复）会把 1Hz 心跳**永久**饿死 —— 超时按失败计数
 *  走既有退避。AbortSignal 缺失（单测沙箱/老引擎）时退化为无超时，不阻塞功能。 */
function tryOcclusionFetch() {
  const opts = typeof AbortSignal !== 'undefined' && AbortSignal.timeout
    ? { signal: AbortSignal.timeout(2000) }
    : {};
  return apiJson('/occlusion', opts).then(function (res) {
    return res && res.ok ? res.data : null;
  });
}

// 只取内接矩形。向内取整保留抗锯齿边缘，无法解析的半径（如百分比）宁可不算。
function opaquePanelRect(panel, viewport) {
  let rect = viewport;
  for (let el = panel; el; el = el.parentElement) {
    const s = getComputedStyle(el);
    if (el.isConnected === false || s.display === 'none' || s.visibility !== 'visible'
      || s.contentVisibility === 'hidden' || Number(s.opacity) !== 1 || s.mixBlendMode !== 'normal'
      || (s.clip && s.clip !== 'auto')
      || [s.transform, s.rotate, s.scale, s.translate, s.filter, s.backdropFilter, s.clipPath, s.maskImage]
        .some((v) => v && v !== 'none')) return null;
    if (el === panel) {
      // CSSOM 的不透明 sRGB 使用 rgb()，含透明度的 rgba() 或带斜杠的 color() 一律放过。
      if (!/^(?:rgb\([\d.,\s]+\)|color\(srgb [\d.\s-]+\))$/.test(s.backgroundColor)
        || !['border-box', 'padding-box'].includes(s.backgroundClip)) return null;
    }
    if (el.getAnimations && el.getAnimations().some((a) => a.pending || a.playState === 'running')) return null;
    if (el !== panel && s.overflowX === 'visible' && s.overflowY === 'visible'
      && !/paint|content|strict/.test(s.contain)) continue;
    const b = el.getBoundingClientRect();
    if (![b.left, b.top, b.right, b.bottom].every(Number.isFinite)) return null;
    let inset = 0;
    for (const v of [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius,
      s.borderBottomRightRadius, s.borderLeftWidth, s.borderRightWidth, s.borderTopWidth, s.borderBottomWidth]) {
      if (!v || v === '0px') continue;
      if (!/^\d+(?:\.\d+)?px$/.test(v)) return null;
      inset = Math.max(inset, parseFloat(v));
    }
    const x = Math.ceil(b.left + inset), y = Math.ceil(b.top + inset);
    rect = clipRect([x, y, Math.floor(b.right - inset) - x, Math.floor(b.bottom - inset) - y], rect);
    if (!rect) return null;
  }
  return rect;
}

function stopOcclusionPanelWatch() {
  if (!occlusionPanelWatch) return;
  occlusionPanelWatch.disconnect();
  occlusionPanelWatch = null;
}

function collectOcclusionPanels(frame, snap, targetOrigin) {
  if (!pageOcclusionOn() || !frame.classList || !frame.classList.contains('we-live-on')
    || typeof MutationObserver !== 'function'
    || !(innerWidth > 0 && innerHeight > 0)) return [];
  // 用户暂停或已由设置窗、电池等条件暂停时，省掉整轮样式与布局读取。不能用
  // isEffectivelyPlaying()，它还含遮挡自身的结果，会让全遮挡的场景每秒反复恢复。
  if ((typeof selection !== 'undefined' && selection && selection.playing === false)
    || (typeof occlusionActive === 'function' && occlusionActive())) return [];
  const panels = document.querySelectorAll('[data-slot="sidebar"],[data-sidebar-right-panel][data-sidebar-right-open],[data-dsh-bottom-panel],[role="dialog"],dialog[open]');
  if (!panels.length) return [];
  const box = frame.getBoundingClientRect();
  const style = getComputedStyle(frame);
  if (Math.abs(box.left) > 0.5 || Math.abs(box.top) > 0.5
    || Math.abs(box.width - innerWidth) > 0.5 || Math.abs(box.height - innerHeight) > 0.5
    || style.transform !== 'none' || style.filter !== 'none') return [];
  const viewport = [0, 0, innerWidth, innerHeight];
  const nodes = new Set();
  const rects = [];
  for (const panel of panels) {
    let rect = opaquePanelRect(panel, viewport);
    // DSH 的侧栏底色也可能来自直接父列。只认同宽同位置的列，不能把整个 AppFrame 算进去。
    const parent = panel.parentElement;
    if (!rect && parent && panel.getAttribute('data-slot') === 'sidebar'
      && parent !== document.body && !parent.hasAttribute('data-we-titlebar-anchor')) {
      const a = panel.getBoundingClientRect(), b = parent.getBoundingClientRect();
      if (a.width > 0 && Math.abs(a.left - b.left) <= 1 && Math.abs(a.right - b.right) <= 1) {
        rect = opaquePanelRect(parent, viewport);
      }
    }
    if (!rect) continue;
    rects.push(rect);
    for (let el = panel; el; el = el.parentElement) nodes.add(el);
    // 给渲染器的矩形分解限制规模，隐藏的保活面板不占名额。
    if (rects.length === 16) break;
  }
  if (rects.length) watchOcclusionPanels(nodes, frame, snap, targetOrigin);
  return rects;
}

function watchOcclusionPanels(nodes, frame, snap, targetOrigin) {
  const prev = occlusionPanelWatch;
  if (prev && prev.frame === frame && prev.targetOrigin === targetOrigin
    && prev.nodes.size === nodes.size && [...nodes].every((el) => prev.nodes.has(el))) {
    prev.snap = snap;
    return;
  }
  stopOcclusionPanelWatch();
  // 不等下一次心跳才恢复被遮住的内容。只撤回页面部分，保留仍有效的桌面窗口矩形。
  const invalidate = () => {
    if (occlusionPanelWatch !== watch || frame !== occlusionFrame) return;
    stopOcclusionPanelWatch();
    if (frame.isConnected && !document.hidden) deliverOcclusionSnapshot(frame, watch.snap, targetOrigin, true);
  };
  const mutations = new MutationObserver(invalidate);
  // 纯 CSS 位移动画不一定改变尺寸。仅当遮挡面或其祖先移动时撤回，忽略消息内的动画。
  const onMotion = (event) => { if (nodes.has(event.target)) invalidate(); };
  const motionEvents = ['transitionrun', 'animationstart', 'scroll'];
  let initial = true;
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (!initial) invalidate();
    initial = false;
  }) : null;
  const watch = {
    nodes, frame, snap, targetOrigin,
    disconnect() {
      mutations.disconnect();
      if (resize) resize.disconnect();
      for (const name of motionEvents) document.removeEventListener(name, onMotion, true);
    },
  };
  occlusionPanelWatch = watch;
  for (const name of motionEvents) document.addEventListener(name, onMotion, { capture: true, passive: true });
  for (const el of nodes) {
    mutations.observe(el, { childList: true, attributes: true,
      attributeFilter: ['hidden', 'open', 'class', 'style', 'data-state', 'data-sidebar-right-open',
        'data-rightbar-fullscreen', 'data-we-glass-page', 'data-we-theme-mode', 'data-we-surface-runtime'] });
    if (resize) resize.observe(el);
  }
}

/** 桌面坐标按壳窗缩放，面板已经是 CSS 像素。两者分别可用，不依赖特定后端名。 */
function deliverOcclusionSnapshot(frame, snap, targetOrigin, hostOnly = false) {
  // 请求在途时也可能关闭开关，投递前再次核对。
  if (!snap || (!occlusionPolicyEnabled() && !pageOcclusionOn())) {
    stopOcclusionPanelWatch();
    occlusionRendererPause = false;
    deliverOcclusionOp(frame, 'clearOcclusion', null, '', snap && snap.gen, targetOrigin);
    return;
  }
  const hasHost = occlusionPolicyEnabled()
    && snap.own && snap.own.w > 0 && snap.own.h > 0 && Array.isArray(snap.rects);
  const scale = hasHost ? innerWidth / snap.own.w : 1;
  if (!(scale > 0)) return;
  let panels = [];
  if (!hostOnly) {
    try { panels = collectOcclusionPanels(frame, snap, targetOrigin); }
    catch { /* 换页时面板可能已移除，仍须投递有效的桌面快照。 */ }
  }
  if (!panels.length) stopOcclusionPanelWatch();
  if (!hasHost && !panels.length) {
    occlusionRendererPause = false;
    deliverOcclusionOp(frame, 'clearOcclusion', null, '', snap.gen, targetOrigin);
    return;
  }
  const occluders = [];
  const height = panels.length ? innerHeight : snap.own.h * scale;
  const bounds = [0, 0, innerWidth, height];
  if (hasHost) {
    for (const r of snap.rects) {
      const clipped = clipRect(r.map((v) => v * scale), bounds);
      if (clipped) occluders.push(clipped);
    }
  }
  occluders.push(...panels);
  const area = innerWidth * height;
  // 与渲染器共用可见率 ≤ 5% 的暂停阈值。不能把交叠面积算两遍，否则看护会漏报停滞。
  occlusionRendererPause = area > 0 && rectsUnionArea(occluders) >= area * 0.95;
  deliverOcclusionOp(frame, 'setOcclusion', occluders, hasHost ? snap.epoch : 'dom', snap.gen, targetOrigin);
}

/**
 * 投递。⚠️ **每拍都发，不做同内容抑制**：渲染器的陈旧判定读的是「最近一次收到的
 * payload 时间」，同内容抑制会让静止画面的 last-update 一路变陈 ⇒ >3s 被渲染器
 * 判陈旧自动清遮挡 —— 恰恰在最需要遮挡（画面没动）的时刻失效。1 消息/秒的成本
 * 远小于这个契约风险。
 */
let occlusionLastOp = null;
// 渲染器侧 pause 档的**客户端镜像**：最近一次成功快照的可见率 ≤ 0.05（与渲染器
// pause 阈值同口径）⇒ 看护心跳必须把这段视作"故意暂停"，否则帧计数会把遮挡暂停
// 误判成 stall/首帧超时，自动回退关闭实时渲染（实测事故：全遮挡下轮播换页必触发）。
let occlusionRendererPause = false;
function occlusionRendererPaused() {
  return occlusionRendererPause;
}
function deliverOcclusionOp(frame, op, occluders, epoch, gen, targetOrigin) {
  try {
    const payload = op === 'setOcclusion' ? { occluders: occluders, epoch: epoch, gen: gen } : null;
    frame.contentWindow.postMessage({ __weLive: 1, op: op, payload: payload }, targetOrigin);
    // QA 契约：客户端每次 op 切换（清↔设）留一行日志，走 liveLog → console +
    // host /diag 环形缓冲。逐拍 setOcclusion 不记录（1Hz 心跳是噪音不是事件）。
    if (op !== occlusionLastOp) {
      occlusionLastOp = op;
      if (typeof liveLog === "function") {
        liveLog("occlusion", function () {
          return "op=" + op + " gen=" + gen +
            " rects=" + (occluders ? occluders.length : "clear");
        }, "info");
      }
    }
  } catch (e) {
    // contentWindow 可能恰好在换源（about:blank 互斥）：丢这一拍，下一跳重发。
  }
}

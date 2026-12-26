/**
 * glass-layer.js —— 玻璃**行为层**（ADR-0016 第三刀）：主包 `src/effects.js` 里那批玻璃段
 * 的承接收（原段逐字搬来），经 `registerLayerHooks('glass', { sync, dispose })` 挂进主包的
 * 既有节拍：主包 `subscribe(applyEffects)` 同一条 emit 链上，注册表把本层 sync 也 subscribe
 * 上（src/client.js 的 attachLayer）⇒ **每次设置变动本函数重跑一次**，与搬迁前 applyEffects
 * 里的执行时机逐位等价（订阅序：syncLayers → applyEffects → fx → parallax → glass）。
 *
 * 与 fx / parallax 的层同形：sync 无参、现读 `selection`（host 键是活绑定）。
 * sync 幂等 —— 全部写入都是"按当前 selection 重算"的 setProperty / setAttribute，
 * 迟到注册（attacher 立刻补接 + emit）与重复 emit 都安全。
 *
 * 输入（全部经主 bundle 的显式键集，见 packages/glass/src/client.js 的 GLASS_HOST_REQUIRED）：
 *   selection                    ← 设置 store（活绑定）
 *   skinYieldActive()            ← 皮肤让路态（src/client.js）
 *   weClampSurfaceColor(...)     ← 染色地板钳制（src/effects.js 顶层共享，与 verify-readability 同源）
 *   glassColorOf(...)            ← 分主题取色（src/effects.js）
 *   GLASS_SATURATE / useLegacySaturateCoupling() ← 饱和耦合常量与 A/B 旧斜坡（src/client.js）
 * 兄弟文件（同工厂作用域，本包 client.build.json 的 inline[]）：
 *   glass.js（applyGlass / toRgbTriple）· glass-surfaces.js（经 glass-extra 间接）
 *   glass-extra.js（syncExtraGlassCss / disposeExtraGlassCss）
 *
 * detectSoftwareRender随之从主包 src/client.js 迁入：它是玻璃域的探测（软渲染 ⇒
 * backdrop-filter 被静默忽略），唯一消费者就是下面 sync 里的 data-we-glass-fallback 挂载，
 * 守卫（verify-softrender）按产物提取执行。
 */

// ── 软件光栅化探测 ─────────────────────────────────────────────────────────
// 某些第三方桌面外壳（增强 / 扩展窗口模式，通常是软件合成）里 `backdrop-filter`
// 被静默忽略：属性语法仍然被接受，所以 `@supports not (backdrop-filter: …)`
// 永远为真 —— 那条回退根本不会启用，玻璃面板就变成「过透」（全透）。因此这里做
// 运行时探测：真的去建一个 WebGL 上下文并读渲染器字符串，如果它是软件光栅器
// （或连上下文都建不出来），就把 body[data-we-glass-fallback] 挂上，让 CSS 用
// 既有的近不透明配方接管（见 CSS 里那一段）。
// 手动覆盖（用户排障 / 维护者无 GPU 环境复现）：
//   ?we-glassfallback=on|1  → 强制回退 · off|0 → 强制关闭 · 其他值 = 自动探测
// 只探测一次并缓存 —— 玻璃层 sync 每次设置变动都会读它。
// 全程 typeof 守卫 + try/catch：非浏览器 / 验证沙箱里绝不抛出，也绝不改变行为。
const SOFT_RENDER_RE = /swiftshader|software|llvmpipe|softpipe|microsoft basic render|angle \(software|stack-gl/i;
let glassRendererProbe;
function probeGlassRenderer() {
  if (glassRendererProbe) return glassRendererProbe;
  const result = { software: false, renderer: "" };
  glassRendererProbe = result;
  try {
    if (typeof document === "undefined" || !document
        || typeof document.createElement !== "function") return result;
    const canvas = document.createElement("canvas");
    let gl = null;
    try { gl = canvas?.getContext("webgl"); } catch { /* ignore */ }
    if (!gl) { try { gl = canvas?.getContext("experimental-webgl"); } catch { /* ignore */ } }
    // 连 WebGL 上下文都拿不到 → 没有硬件合成，backdrop-filter 必定不生效。
    if (!gl) { result.software = true; return result; }
    let renderer = "";
    let vendor = "";
    try {
      const dbg = typeof gl.getExtension === "function" && gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg && typeof gl.getParameter === "function") {
        renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "";
        vendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || "";
      }
      // 没有调试扩展（或被隐私设置屏蔽）时退回公开的 RENDERER / VENDOR。
      if (!renderer && typeof gl.getParameter === "function" && gl.RENDERER !== undefined) {
        renderer = gl.getParameter(gl.RENDERER) || "";
      }
      // VENDOR 只是同一判定的第二个可读串（实测：本仓库自带的 supreium-headless-gl
      // 是软件光栅器，但 RENDERER 只报裸 "ANGLE"，软件线索只出现在 VENDOR="stack-gl"，
      // 且它不暴露 WEBGL_debug_renderer_info）—— 浏览器硬件链路不会因此误判。
      if (!vendor && typeof gl.getParameter === "function" && gl.VENDOR !== undefined) {
        vendor = gl.getParameter(gl.VENDOR) || "";
      }
    } catch { /* 读不到渲染器字符串：不判定为软件渲染 */ }
    result.renderer = String(renderer);
    result.software = SOFT_RENDER_RE.test(result.renderer + " " + String(vendor));
    // 礼貌释放：只探测一次，但也不给页面永久占一个 WebGL 槽位。
    try {
      const lose = typeof gl.getExtension === "function" && gl.getExtension("WEBGL_lose_context");
      if (lose && typeof lose.loseContext === "function") lose.loseContext();
    } catch { /* ignore */ }
  } catch { /* 探测异常：保持 false（不改变既有行为） */ }
  return result;
}

let softRenderFallback;
function detectSoftwareRender() {
  if (softRenderFallback !== undefined) return softRenderFallback;
  try {
    if (typeof location !== "undefined" && location && typeof location.search === "string") {
      let raw = "";
      if (typeof URLSearchParams === "function") {
        raw = new URLSearchParams(location.search).get("we-glassfallback") || "";
      } else {
        const m = /[?&]we-glassfallback=([^&]*)/.exec(location.search);
        raw = m ? decodeURIComponent(m[1]) : "";
      }
      const flag = String(raw).toLowerCase();
      if (flag === "on" || flag === "1") return (softRenderFallback = true);
      if (flag === "off" || flag === "0") return (softRenderFallback = false);
    }
  } catch { return (softRenderFallback = false); }
  return (softRenderFallback = probeGlassRenderer().software);
}

// ── 移动布局（dsh-mobile）让路：composer 退回原生实底 ───────────────────────
// dsh-mobile 不重组 composer 的 DOM：它仍按 [data-composer-card] 寻址，只给中心列打标记
// 并重排层叠（.dshm-main { z-index: 1 }）。而玻璃配方里「输入卡只留 --we-glass-alpha
// （由 glass.js 写入；未写入时走 CSS 回退）透明板 + 霜层搬到 [data-composer-card]::before(z-index:-1)」的前提是
// **卡片自己建立层叠上下文** —— 移动布局下这个前提不成立，霜层沉到不透明面板背后，
// 输入框整块不可见。软渲染回退也兜不住：手机 GPU 报的是硬件 renderer，
// SOFT_RENDER_RE 永远不命中。
// 判据只认 dsh-mobile 自己写下的公开标记（不猜 CSS 模块哈希、不看 UA / pointer）：
// 命中即把 composer 走与 composerNative 同一条 CSS 通道退回原生实底，**不改写**设置值
// （面板开关仍是用户自己那一份，桌面端行为逐字节不变）。
const MOBILE_LAYOUT_SELECTOR = "[data-dsh-mobile-center],[data-dsh-mobile],.dshm-main";
function mobileLayoutActive() {
  try {
    if (typeof document === "undefined" || !document
        || typeof document.querySelector !== "function") return false;
    return document.querySelector(MOBILE_LAYOUT_SELECTOR) !== null;
  } catch { return false; }
}

// 最近一次 sync 的 selection：移动布局可能在玻璃首次 sync 之后才搭好（dsh-mobile 是
// 另一个插件，启动次序不保证），复查命中时用它重写同一道门，不必重跑整条玻璃管线。
let glassComposerSelection = null;
let mobileLayoutProbeScheduled = false;

/** 输入框原生挡的唯一写入口：用户开关与移动布局让路共用。 */
function syncComposerNativeGate(selection) {
  glassComposerSelection = selection;
  const yieldComposer = !!(selection && (selection.composerNative === true || mobileLayoutActive()));
  const skinYield = typeof skinYieldActive === "function" && skinYieldActive();
  if (yieldComposer && !skinYield) document.body.setAttribute("data-we-composer-native", "on");
  else document.body.removeAttribute("data-we-composer-native");
  // 短时限复查：只在"还没让路"时排一次（最多三次，间隔 900ms），命中 / 用尽即停。
  if (yieldComposer || mobileLayoutProbeScheduled
      || typeof window === "undefined" || typeof window.setTimeout !== "function") return;
  mobileLayoutProbeScheduled = true;
  const recheck = (left) => () => {
    // 主题切到浅 / 深（非玻璃态）后 applyGlass 已摘掉 data-we-glass-page；复查到此为止，
    // 否则用户开着移动布局、切回浅色主题时会被迟到的复查重新挂上门控属性。
    if (!document.body || !document.body.hasAttribute("data-we-glass-page")) {
      mobileLayoutProbeScheduled = false;
      return;
    }
    if (mobileLayoutActive()) {
      mobileLayoutProbeScheduled = false;
      syncComposerNativeGate(glassComposerSelection);
      return;
    }
    if (left > 1) window.setTimeout(recheck(left - 1), 900);
    else mobileLayoutProbeScheduled = false;
  };
  try { window.setTimeout(recheck(3), 600); } catch { mobileLayoutProbeScheduled = false; }
}

// ── 标题栏容器锚点：运行时探针，不写死宿主构建哈希─────────────────────
// 宿主 AppFrame 是那条整页 grid 容器的类名（随机哈希前缀 + 固定 local 名 frame），前缀是
// CSS-module 的构建哈希：宿主每换一次构建就可能变一次。写进选择器 ⇒ 宿主一升级，标题栏
// 玻璃（含软件渲染回退两条）就静默失效；而两道硬门都还成立 ⇒ 现场表现是「开关怎么点都
// 没反应」。锚点只能依赖宿主稳定属性或本插件运行时打的标记（本块）。
// 探针随玻璃层 sync 重跑（幂等）：开 ⇒ 只给当前顶栏容器打 [data-we-titlebar-anchor]，
// 旧节点残留一并摘掉；关 / 让路（skinYield）⇒ 全部摘掉（不在宿主 DOM 上留本插件的属性）。
const WE_TITLEBAR_FRAME_CLASS = /(?:^|\s)[A-Za-z0-9_-]*_frame(?:\s|$)/;

function weIsTitlebarFrame(el) {
  return !!(el && el.nodeType === 1 && typeof el.className === "string"
    && WE_TITLEBAR_FRAME_CLASS.test(el.className));
}

function findTitlebarFrame() {
  // ① 座位祖先链：顶栏容器是整页 grid 的根，侧栏列一定落在它里面（布局事实，与类名无关）。
  const seat = document.querySelector('[data-slot="sidebar"]');
  for (let el = seat && seat.parentElement; el && el !== document.body; el = el.parentElement) {
    if (weIsTitlebarFrame(el)) return el;
  }
  // ② 座位缺席时：扫所有 div，取「含侧栏或对话列」的那个 —— 仍只认宿主语义属性。
  for (const el of document.querySelectorAll("div[class]")) {
    if (weIsTitlebarFrame(el) && el.querySelector('[data-slot="sidebar"], [data-slot="conversation"]')) return el;
  }
  // ③ 语义座位全缺席时：只认单类名、_frame 收尾且宽度覆盖视口 70% 以上的元素。
  const viewport = (typeof window !== "undefined" && window && Number(window.innerWidth)) || 0;
  if (!viewport || !document.body || !document.body.children) return null;
  let best = null;
  let bestArea = 0;
  const consider = (el) => {
    if (!el || el.nodeType !== 1 || typeof el.className !== "string") return;
    if (!/^[A-Za-z0-9_-]+_frame$/.test(el.className)) return;
    const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (!rect || rect.width < viewport * 0.7) return;
    const area = rect.width * rect.height;
    if (area <= bestArea) return;
    best = el;
    bestArea = area;
  };
  for (const root of document.body.children) {
    consider(root);
    for (const child of root.children || []) consider(child);
  }
  return best;
}

/** 幂等：开 ⇒ 只给当前顶栏容器打标记（旧节点残留一并摘掉）；关 ⇒ 全部摘掉。 */
function syncTitlebarAnchor(on) {
  if (typeof document === "undefined" || !document
    || typeof document.querySelector !== "function"
    || typeof document.querySelectorAll !== "function") return;
  const frame = on ? findTitlebarFrame() : null;
  for (const el of document.querySelectorAll("[data-we-titlebar-anchor]")) {
    if (el !== frame) el.removeAttribute("data-we-titlebar-anchor");
  }
  if (frame && !frame.hasAttribute("data-we-titlebar-anchor")) {
    frame.setAttribute("data-we-titlebar-anchor", "");
  }
}

// ── 开屏不接管（glassBootHold）──────────────────────────────────────────
// 语义：启用后，启动的「开屏阶段」**不挂页面玻璃门**（交给 applyGlass 的 bootHold 选项），
// 让宿主开屏 / 第三方 boot 动画按原生亮度播完再上玻璃。放行条件二选一，先到先放：
//   ① 首次交互（pointerdown / keydown / touchstart）—— 用户动了就说明开屏已进入使用态；
//   ② GLASS_BOOT_HOLD_MAX_MS（10s）上限 —— 开屏动画不在我们的 DOM 契约里，不猜它的
//      结束标志；给一个硬上限，保证插件最晚 10s 一定接管，不会显得「装了没反应」。
// 放行后本页生命周期内不再回退（latch），并重跑一次 sync 把玻璃挂上。
// ⚠️ 只扣留**门控属性**，不动壁纸层：壁纸照常上，页面只是先保持宿主原生底色。
const GLASS_BOOT_HOLD_MAX_MS = 10000;
let glassBootHoldArmed = false;
let glassBootHoldReleased = false;
let glassBootHoldTimer = null;
const glassBootHoldOff = [];

function detachGlassBootHold() {
  if (glassBootHoldTimer) {
    try { clearTimeout(glassBootHoldTimer); } catch { /* ignore */ }
    glassBootHoldTimer = null;
  }
  for (const off of glassBootHoldOff.splice(0)) {
    try { off(); } catch { /* ignore */ }
  }
  glassBootHoldArmed = false;
}

function releaseGlassBootHold() {
  detachGlassBootHold();
  if (glassBootHoldReleased) return;
  glassBootHoldReleased = true;
  // 放行即重算：门控属性由 applyGlass 在本次 sync 里挂回去。
  try { applyGlassLayer(); } catch { /* 下一次设置变动仍会重算 */ }
}

function armGlassBootHold() {
  if (glassBootHoldArmed || glassBootHoldReleased) return;
  glassBootHoldArmed = true;
  try {
    if (typeof window === "undefined" || !window || typeof window.addEventListener !== "function") {
      // 非浏览器 / 验证沙箱：没有「开屏」，直接放行，绝不把玻璃扣在后台。
      glassBootHoldArmed = false;
      glassBootHoldReleased = true;
      return;
    }
    const onInteract = () => releaseGlassBootHold();
    for (const ev of ["pointerdown", "keydown", "touchstart"]) {
      window.addEventListener(ev, onInteract, { capture: true, passive: true, once: true });
      glassBootHoldOff.push(() => window.removeEventListener(ev, onInteract, { capture: true }));
    }
    glassBootHoldTimer = setTimeout(releaseGlassBootHold, GLASS_BOOT_HOLD_MAX_MS);
  } catch {
    glassBootHoldArmed = false;
    glassBootHoldReleased = true;
  }
}

/** 当前是否处于「开屏不接管」扣留期（顺带装好放行探针，幂等）。 */
function glassBootHoldActive(selection) {
  if (!selection || selection.glassBootHold !== true) return false;
  if (glassBootHoldReleased) return false;
  armGlassBootHold();
  return !glassBootHoldReleased;
}

/**
 * 玻璃层 sync。
 * 主包 emit ⇒ 本函数重跑：全局玻璃量 → 染色地板 → applyGlass 逐面釉层 → 额外补雾化 →
 * 思考块门控 → 胶囊 → 侧栏跟随 → 软渲染钩子。
 */
/**
 * 给 `document.body.style` 套一层「值没变就不写」的薄包装。
 *
 * 为什么需要：applyGlassLayer + applyGlass 每次 emit 都会按当前 selection 全量重算并写出
 * 约 50 个 `--we-*` 变量。即使值没变，`setProperty` 也会改写 style 属性 ⇒ 产生
 * MutationRecord ⇒ 玻璃表面观察者再排一轮（同步一遍 + 观察者一遍）。包装后只有真正变化的
 * 变量落盘，静止 emit 不再产生任何 style 变更。
 *
 * 判据桩 / 老引擎的 style 没有 `getPropertyValue` ⇒ 原样返回，行为与接线前逐字一致。
 */
function weDedupedStyle(raw) {
  if (!raw || typeof raw.getPropertyValue !== "function") return raw;
  return {
    setProperty(name, value, priority) {
      const next = String(value);
      const wantPriority = priority === undefined ? "" : String(priority);
      let current = "";
      let currentPriority = "";
      try { current = raw.getPropertyValue(name); } catch { /* 读不到就按没写过处理 */ }
      try {
        if (typeof raw.getPropertyPriority === "function") currentPriority = raw.getPropertyPriority(name) || "";
      } catch { /* 读不到 priority 时只比值 */ }
      if (current === next && currentPriority === wantPriority) return;
      if (wantPriority) raw.setProperty(name, next, wantPriority);
      else raw.setProperty(name, next);
    },
    removeProperty(name) {
      try { if (raw.getPropertyValue(name) === "") return ""; } catch { /* 读不到就照常删 */ }
      return raw.removeProperty(name);
    },
  };
}

/**
 * #532 S2-1：实时壁纸确实在动时，右侧栏的霜要让路给整机 GPU。
 *
 * 右栏的模糊由独立装饰叶的 backdrop-filter 承担；#532 的隔离测量显示，只要它在
 * 播放中的 4K 视频上方，GPU 成本就会抬一个台阶，去掉滤镜后回落，且缩小模糊半径
 * 没有同等效果。只在「设置显式开启 + 用户要播 + 当前画面真的在出帧」时成立：
 *   · liveGlassBlurYield：播放页「播放与节能」的专门开关；开关取自当前 profile
 *     （新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线），关时保留原磨砂；
 *   · 视频 / 场景内嵌 MP4：认 <video> 回写的真实播放态，并保留用户暂停意图的闸；
 *   · 场景 / 网页实时渲染：认首帧或心跳确认的 sceneLiveActive；
 *   · 图片、静态帧、暂停、自动播放被拒、尚未出首帧：维持原磨砂。
 * 只读当前 selection，不碰设置：让路的 CSS 只摘右侧 plate 的滤镜，面板自己的
 * 可读性地板、染色、渐变和左侧栏完全不动。由 applyGlassLayer 把它写成 body 门控，
 * 播放态每次 emit 都重新对时；玻璃行注销时随 disposeGlassLayer 摘除。
 */
function weRightSidebarBlurYields(selection) {
  const s = selection || {};
  if (s.liveGlassBlurYield !== true) return false;
  if (s.playing !== true || !s.url) return false;
  if (s.type === "video") return s.videoPlaying === true;
  if (s.type === "scene") {
    return s.sceneLiveActive === true
      || (Boolean(s.sceneVideo) && s.videoPlaying === true);
  }
  if (s.type === "web") return s.sceneLiveActive === true;
  return false;
}

/**
 * 内圆壳底板降霜（方案 A：与 #532 S2-1 同源同态）。
 *
 * 内圆模式（themeMode=glass + glassInnerCornersBeta）下，全视口单层外框底板
 * `[data-we-shell-backdrop="1"]` 带着 `inset:0` 的 backdrop-filter —— 对整屏背景
 * （含壁纸实时帧）逐帧取样模糊，模糊半径即 `--we-left-sidebar-blur`（glass.js 按左侧栏
 * 独立配置 / 全局解析后写入；取值来自当前 profile，新装为作者预设，DEFAULTS 是
 * 缺键/非法回退与重置基线，不是 CSS 变量的固定缺省）。
 * 实时壁纸在播时这块全屏模糊是 GPU 拉满的大头（隔离测量见 #532 同款结论：滤镜在
 * 播放中 4K 视频上方会抬一个台阶，摘掉回落的幅度远大于缩小半径）。
 *
 * 判据与 weRightSidebarBlurYields **逐条同源**（同一组「在播」事实，不重复发明）：
 *   · liveShellBlurYield：播放页「播放与节能」的专门开关；开关取自当前 profile
 *     （新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线）；
 *   · 视频 / 场景内嵌 MP4：认 <video> 回写的真实播放态，并保留用户暂停意图的闸；
 *   · 场景 / 网页实时渲染：认首帧或心跳确认的 sceneLiveActive；
 *   · 图片、静态帧、暂停、自动播放被拒、尚未出首帧：维持原磨砂。
 * 只读当前 selection。让路的 CSS 只摘底板的 backdrop-filter（见 glass-css.js 的
 * 同名门控），可读性地板（--we-readability-floor）与釉层保留 ⇒ 文字对比度不受影响。
 * 由 applyGlassLayer 把它写成 body 门控，播放态每次 emit 都重新对时；玻璃行注销时
 * 随 disposeGlassLayer 摘除。
 */
function weShellBlurYields(selection) {
  const s = selection || {};
  // 只有显式 true 才开启；bool 消毒：缺键 / 非布尔回退到 DEFAULTS（重置基线）。
  if (s.liveShellBlurYield !== true) return false;
  if (s.playing !== true || !s.url) return false;
  if (s.type === "video") return s.videoPlaying === true;
  if (s.type === "scene") {
    return s.sceneLiveActive === true
      || (Boolean(s.sceneVideo) && s.videoPlaying === true);
  }
  if (s.type === "web") return s.sceneLiveActive === true;
  return false;
}

function applyGlassLayer() {
  const s = weDedupedStyle(document.body.style);
  // Glass blur strength in px (0 disables the frosted-glass effect).
  s.setProperty("--we-blur", selection.blur + "px");
  // iOS liquid glass: the backdrop "colour melt" (saturation) is a CONSTANT
  // material property, DECOUPLED from the blur radius — the 玻璃 slider now
  // drives ONE thing (frost depth, --we-blur). Rationale: --we-saturate amplifies
  // whatever chroma the backdrop still carries, and blur is what smears the
  // residual wallpaper text into that chroma; the coupled ramp therefore
  // magnified exactly the signal the owner reads as 荧光/彩色鬼影, worst at the
  // top of the slider where the amplification met the most smearing. A flat value
  // kills the runaway at high radii while keeping the "wet glass" chroma lift at
  // every radius. GLASS_SATURATE is deliberately BELOW the stylesheet's own 1.8
  // fallback (what applies before this variable is first written), so the
  // steady-state glass is milder than the pre-write default rather than stronger.
  //   blur px:     0      15     30     45     60
  //   old:       1.15   1.57   1.99   2.41   2.83   (1.15 + blur*0.028)
  //   new:       1.30   1.30   1.30   1.30   1.30   (constant; 6.1x less chroma
  //                                                  amplification at 60px)
  // ?we-saturate=legacy restores the old coupled ramp byte-for-byte (A/B
  // escape hatch, see useLegacySaturateCoupling).
  s.setProperty("--we-saturate", useLegacySaturateCoupling()
    ? String(1.15 + selection.blur * 0.028)
    : String(GLASS_SATURATE));
  s.setProperty("--we-glass-brightness", "1.04");
  // - --we-glass-alpha: white-overlay alpha of the glass surfaces. The 玻璃透明
  //   度 slider semantics: higher = MORE transparent (clearer wallpaper shows
  //   through), lower = closer to solid. 0% → ~0.25 (frosted, solid-ish),
  //   60% → ~0.10 (轻霜 —— 染色地板下限不再让颜色在拉满端消失，旧值 0.03 会让
  //   玻璃色份额塌到 ~1%、只剩主题底色 = 用户报的"拉满变黑/变白")。
  const glassAlpha = Math.max(0.10, 0.25 - (selection.glassAlpha / 100) * 0.15);
  s.setProperty("--we-glass-alpha", String(glassAlpha));
  // ── ⚠️ 这个变量**不许删**：它没有 CSS 消费者（配方早改读下面钳制出来的
  // `--we-surface-tint-light/dark`），但 `test/compat-harness-pages.mjs` 把它当**页面观察量**
  // 断言（`getComputedStyle(body)` 读它、要求非空 + DSH 的设置窗口 token 与之同源）。那个
  // harness 不在任何 npm 脚本里（要浏览器页面）⇒ 无法在此验证改动它的结局 —— 先删写入 = 静默
  // 破坏一个未经验证的观察者。正确顺序：先把 harness 的观察点改成 `--we-surface-tint-light`，
  // 再删这里的写入；在那之前它由守卫第 ⑭ 组的 `OBSERVED_ONLY` 登记表**显式豁免**。
  //   那行注释说明了它为何暂时不能删。这里写**浅色那一侧**：它是这个色板的"基准色"，
  //   而观察者只要求非空。（改分主题取色后它仍是标量 —— 观察量的形状没变。）
  s.setProperty("--we-glass-color", glassColorOf(selection, "light"));
  // - 玻璃保真度（0–100；满档 = 完整红线）：取值来自当前 profile（新装为作者
  //   预设），DEFAULTS 是缺键/非法回退与重置基线。同一标量喂两处消费 —— styles.js
  //   的 --we-readability-floor（地板覆盖度）与 weClampSurfaceColor（釉色向原色
  //   的回退幅度）。两处必须同源，滑杆才是一个旋钮。
  const fidNum = Number(selection.glassFidelity);
  const glassFidelity = Number.isFinite(fidNum) ? Math.min(1, Math.max(0, fidNum / 100)) : 1;
  s.setProperty("--we-glass-fidelity", String(glassFidelity));
  // - 镜面高光强度（0–100；满档 = 接线前现状）：取值来自当前 profile（新装为
  //   作者预设），DEFAULTS 是缺键/非法回退与重置基线。只缩放釉光的两组变量 ——
  //   主块三档（--we-panel-sheen-*）与侧栏派生那一路（--we-sidebar-sheen）。
  //   100 ⇒ 1 = 与接线前逐值相同；0 = 两组归零，只留底与霜。
  const sheenNum = Number(selection.glassSheenStrength);
  const sheenScale = Number.isFinite(sheenNum) ? Math.min(1, Math.max(0, sheenNum / 100)) : 1;
  s.setProperty("--we-sheen-scale", String(sheenScale));
  // 宿主 Modal 遮罩浓度：0–100 ⇒ 0–1；CSS 侧按主题把 --dsw-alias-bg-mask-1
  // 的 alpha 乘上它（100 = 宿主原值浅 0.24 / 深 0.50，0 = 完全不遮）。
  const maskNum = Number(selection.settingsMaskStrength);
  const maskStrength = Number.isFinite(maskNum) ? Math.min(1, Math.max(0, maskNum / 100)) : 1;
  s.setProperty("--we-mask-strength", String(maskStrength));
  // - 染色地板：按主题把玻璃色钳制进可读亮度带，供样式表的
  //   --we-readability-base（地板层）与全部 frost 槽位消费 —— 对话框/侧栏等
  //   宿主表面由此拿到**用户的色相**而非主题白/黑，正文对比度判据不变。
  //   保真度 < 100 时釉色向原色线性回退（见 weClampSurfaceColor 第三参）。
  //   两侧各取自己那一半（glassColorOf），于是「深色单独设置」一开，
  //   同一份 settings 在浅/深两套配色下给出两个不同的釉色 —— 这正是本项的交付。
  const glassTintLight = glassColorOf(selection, "light");
  const glassTintDark = glassColorOf(selection, "dark");
  s.setProperty("--we-surface-tint-light", weClampSurfaceColor(glassTintLight, "light", glassFidelity));
  s.setProperty("--we-surface-tint-dark", weClampSurfaceColor(glassTintDark, "dark", glassFidelity));
  // RGB 三元组形式：给 rgba() 槽位用（消息气泡 / 输入框的白釉染色）。
  s.setProperty("--we-surface-tint-rgb-light", toRgbTriple(weClampSurfaceColor(glassTintLight, "light", glassFidelity)));
  s.setProperty("--we-surface-tint-rgb-dark", toRgbTriple(weClampSurfaceColor(glassTintDark, "dark", glassFidelity)));

  // ── 玻璃管线：取值解析 / 各面釉层变量 / 门控属性（glass.js）+ 运行期样式通道（glass-extra）。
  // 让路态（皮肤中心互操作）与三态非玻璃模式（light / dark）必须声明在 applyGlass 之前，
  // 避免 TDZ 以及确保切到浅色/深色原生模式时所有玻璃门控与装饰底板干净退场。
  const skinYield = typeof skinYieldActive === "function" && skinYieldActive();
  const domThemeMode = (typeof document !== "undefined" && document.body
    && typeof document.body.getAttribute === "function")
    ? document.body.getAttribute("data-we-theme-mode") : "";
  const liveThemeMode = (domThemeMode === "light" || domThemeMode === "dark" || domThemeMode === "glass")
    ? domThemeMode
    : selection.themeMode;
  const nonGlassMode = liveThemeMode === "light" || liveThemeMode === "dark";
  // 开屏不接管 —— 扣留期传 bootHold，让 applyGlass 整族门控先不挂（见上方机制注释）。
  const bootHold = glassBootHoldActive(selection) && !skinYield;
  applyGlass(selection, s, { bootHold });
  // #532 S2-1：开启 liveGlassBlurYield 且实时壁纸在播时，只摘右侧栏装饰叶的 backdrop-filter（见
  // weRightSidebarBlurYields / glass-css 的同名门控）。它只影响右侧这一块霜：
  // 可读性地板与染色仍在宿主面板自身上，左栏、静态壁纸、暂停态和软渲回退都不动。
  // 门必须随每次 emit 对时（videoPlaying / sceneLiveActive / 用户暂停都是瞬态）；
  // 用 body 属性而不是重跑表面几何，才能让播放/暂停切换只触发一次合成而不再强制布局。
  const rightBlurYields = !nonGlassMode && !skinYield && !bootHold
    && weRightSidebarBlurYields(selection);
  if (rightBlurYields) {
    if (!glassBodyAttrIs("data-we-right-blur-yield", "on")) {
      document.body.setAttribute("data-we-right-blur-yield", "on");
    }
  } else if (glassBodyAttrIs("data-we-right-blur-yield", "on")) {
    document.body.removeAttribute("data-we-right-blur-yield");
  }
  // 内圆壳底板降霜（方案 A）：与右栏降霜同源同态 —— 同一组实时播放判据，只摘全视口
  // 底板 `[data-we-shell-backdrop="1"]` 的 backdrop-filter（见 glass-css.js 同名门控）。
  // 只在「设置显式开启 + 非玻璃模式不算 + 画面真的在出帧」时挂门；每次 emit 与播放态
  // 对时（videoPlaying / sceneLiveActive / 用户暂停都是瞬态），注销由 disposeGlassLayer 摘除。
  // 设置窗让路（data-we-settings-yield）也要降霜：壁纸虽然被暂停了（sceneLiveActive 没了），
  // 但全屏遮罩/设置窗玻璃的 backdrop-filter 还在 → 实测 GPU 依旧 100%（2026-12-19）。
  // ⚠️ 它**不分内外圆**：外圆也有这两块 blur（用户实测 外圆+设置窗 同样 100%）——
  // 前一版把这一支收窄到 innerCornersOn 之后外圆又 100% 了（2026-12-19 回归）。
  // 只有显式开启 liveShellBlurYield 才走设置窗降霜（开关取自当前 profile：新装为
  // 作者预设，DEFAULTS 是缺键/非法回退与重置基线；用户没开它就是要保留磨砂，
  // 同时 CSS 的遮罩/设置窗降霜也共用 data-we-shell-blur-yield 门）。开屏扣留与皮肤让路仍不接管。
  const innerCornersOn = liveThemeMode === "glass" && selection.glassInnerCornersBeta === true;
  const settingsYieldBlur = liveThemeMode === "glass" && selection.liveShellBlurYield === true
    && glassBodyAttrIs("data-we-settings-yield", "1");
  const shellBlurYields = !nonGlassMode && !skinYield && !bootHold
    && ((innerCornersOn && weShellBlurYields(selection)) || settingsYieldBlur);
  if (shellBlurYields) {
    if (!glassBodyAttrIs("data-we-shell-blur-yield", "on")) {
      document.body.setAttribute("data-we-shell-blur-yield", "on");
    }
  } else if (glassBodyAttrIs("data-we-shell-blur-yield", "on")) {
    document.body.removeAttribute("data-we-shell-blur-yield");
  }
  // #629 设置窗遮罩模糊（默认关）：偏好门 = 允许设置窗遮罩沿用全局雾化；无门时 CSS 摘遮罩模糊。
  // 不改全局 --we-blur 与其他浮层的遮罩；浅/深色、开屏扣留、皮肤让路都不写。
  const settingsMaskBlur = selection.settingsMaskBlur === true
    && liveThemeMode === "glass" && !skinYield && !bootHold;
  if (settingsMaskBlur) {
    if (!glassBodyAttrIs("data-we-settings-mask-blur", "on")) {
      document.body.setAttribute("data-we-settings-mask-blur", "on");
    }
  } else if (glassBodyAttrIs("data-we-settings-mask-blur", "on")) {
    document.body.removeAttribute("data-we-settings-mask-blur");
  }
  if (nonGlassMode) {
    document.body.removeAttribute("data-we-composer-native");
    document.body.removeAttribute("data-we-code-banner-native");
    document.body.removeAttribute("data-we-code-banner-unstick");
    document.body.removeAttribute("data-we-thinking-native");
    document.body.removeAttribute("data-we-thinking-glass");
    document.body.removeAttribute("data-we-table-readability");
    document.body.removeAttribute("data-we-sidebar-follow");
    document.body.removeAttribute("data-we-left-sidebar-follow");
    document.body.removeAttribute("data-we-glass-fallback");
    syncTitlebarAnchor(false);
    disposeExtraGlassCss();
    disposeGlassOptics();
    // 非玻璃模式（浅色 / 深色）下玻璃 CSS 整组不生效，热路径镜像也没有消费者 ⇒ 连观察者
    // 一起收掉，避免停在宿主页面上空转。
    disposeGlassHotDom();
    return;
  }
  // 额外补雾化的选择器：玻璃面算完之后同步这条**运行期**样式通道。
  // 静态样式表是构建期常量（styles.js），而这份规则由设置拼出来 ⇒ 单独一个 <style>
  // 标签（见 glass-extra.js；空清单时它一条规则都不生成、标签也撤掉）。
  syncExtraGlassCss(selection);
  // 思考块液态玻璃：开关取自当前 profile（新装为作者预设，DEFAULTS 是缺键/非法
  // 回退与重置基线）；关时保持宿主黑底方便阅读。打开后 CSS 清掉思考条
  // 与推理面的实心底，切到会话同一套雾化。本门控仍在玻璃层就地写 ——
  // 它不是玻璃量，不进 applyGlass 的取值管线。
  // 三挡的第二半：正文原生挡（thinkingNative）。它**赢过**玻璃挡 —— 开着时不挂
  // data-we-thinking-glass（互斥在门控层保证，UI 的三挡分段只是维持两键一致）。
  // 原生挡的 CSS 语义见样式表「正文原生挡」块：正文子树（气泡 / markdown 家族）
  // 令牌退回宿主原生值，画布与输入框不碰。
  // 输入框原生挡：与 thinkingNative 独立 —— 这一挡只把 composer 退回原生。
  // dsh-mobile 移动布局下 composer 自动走同一条通道（卡片在移动层叠里不再建立
  // 层叠上下文，::before 霜层沉到不透明面板背后 ⇒ 输入框整块不可见），设置值不动。
  syncComposerNativeGate(selection);
  // 代码块吸顶条两挡：开关取自当前 profile（新装为作者预设，DEFAULTS 是缺键/非法
  // 回退与重置基线）；与 composerNative 同形 —— 只写门控属性，CSS 在 glass-css.js。
  if (selection.codeBannerNative && !skinYield) document.body.setAttribute("data-we-code-banner-native", "on");
  else document.body.removeAttribute("data-we-code-banner-native");
  if (selection.codeBannerUnstick && !skinYield) document.body.setAttribute("data-we-code-banner-unstick", "on");
  else document.body.removeAttribute("data-we-code-banner-unstick");
  if (selection.thinkingNative && !skinYield) document.body.setAttribute("data-we-thinking-native", "on");
  else document.body.removeAttribute("data-we-thinking-native");
  const thinkingGlass = selection.thinkingGlass && !selection.thinkingNative && !skinYield;
  if (thinkingGlass) document.body.setAttribute("data-we-thinking-glass", "on");
  else document.body.removeAttribute("data-we-thinking-glass");
  if (thinkingGlass && selection.tableReadability === true) document.body.setAttribute("data-we-table-readability", "on");
  else document.body.removeAttribute("data-we-table-readability");
  // 标题栏容器锚点：顶栏玻璃那一族 CSS 只认 [data-we-titlebar-anchor]，不再写死宿主
  // 构建哈希 —— 探针判据与理由见本文件 findTitlebarFrame 的注释。关掉标题栏玻璃 / 皮肤让路
  // = 这一面整组不生效，标记也一并摘掉（`&& !skinYield` 正是让路早退路径的摘锚点）。
  // 内圆模式下标题栏与左侧栏组成统一的「窗口外框」：只开其中一侧不算外框开启（与 applyGlass 同口径）。
  syncTitlebarAnchor(selection.titlebarGlass === true && !skinYield
    && (selection.glassInnerCornersBeta !== true || (selection.leftSidebarGlass === true && selection.titlebarGlass === true)));
  // 文字胶囊的两个变量（--we-inline-code-blur / --we-capsule-tint-rgb）已随 v10 三态
  // 搬进 `applyGlass` 的胶囊块（值要按 glassMode.capsule 解析，见 glass.js）。

  // dsh-better-sidebar 液态玻璃：一套独立于会话玻璃的细粒度控制（总开关 + 三个参数）。
  // 变量只作用于 [data-dsh-better-sidebar] 子树（CSS 见样式表）。
  // 跟随态（sidebarFollowGlobal；开关取自当前 profile，新装为作者预设，DEFAULTS 是
  // 缺键/非法回退与重置基线）的五条变量由 `applyGlass` 的 sidebar 块
  // **唯一写出**（不要在 applyGlass 之后又写一遍同一批变量 —— 两个写者各按一个键判断，顺序一换就静默改语义）。本层只挂下面这个属性：
  // 样式表用它决定"侧栏的釉"取共享那一份还是侧栏专用那一份。
  // 同 glass.js 的左栏：全透明是有壁纸才生效的偏好，无壁纸时右侧栏仍必须保持跟随态。
  const sidebarFullClearActive = selection.sidebarFullClear === true && document.body.hasAttribute("data-we-wallpaper");
  if (selection.sidebarGlass === true && selection.sidebarFollowGlobal === true && !skinYield && !sidebarFullClearActive) document.body.setAttribute("data-we-sidebar-follow", "on");
  else document.body.removeAttribute("data-we-sidebar-follow");

  // 软件渲染钩子（见本文件头部 detectSoftwareRender）：@supports 只做语法检查，软件
  // 合成下 backdrop-filter 被静默忽略时它依然为真，所以近不透明回退必须靠运行时
  // 探测来挂载。命中时 CSS（body[data-we-glass-fallback]）让面板/侧栏/内容面/
  // 弹层改用与 @supports 回退完全相同的配方，并显式 backdrop-filter: none。
  if (detectSoftwareRender()) document.body.setAttribute("data-we-glass-fallback", "1");
  else document.body.removeAttribute("data-we-glass-fallback");
  syncGlassOptics();
  // 消息热路径 :has() 的状态镜像：观察者只装一个，首轮全量扫描一次。
  syncGlassHotDom();
}

/**
 * 玻璃层 dispose。
 * 主包拆卸期对本层调用（attachLayer 的 unsubscribe 对面），卸载 / 禁用后 DOM 上不留玻璃态。
 */
function disposeGlassLayer() {
  disposeGlassOptics();
  // 热路径状态镜像随玻璃层一起退役：断开观察者并摘掉所有 data-we-* 标记，
  // 否则停用行 / HMR 卸载后宿主 DOM 上会留下没人再维护的属性。
  disposeGlassHotDom();
  const s = document.body.style;
  s.removeProperty("--we-blur");
  s.removeProperty("--we-saturate");
  s.removeProperty("--we-glass-brightness");
  s.removeProperty("--we-glass-alpha");
  s.removeProperty("--we-glass-color");
  s.removeProperty("--we-sheen-scale");
  s.removeProperty("--we-mask-strength");
  s.removeProperty("--we-surface-tint-light");
  s.removeProperty("--we-surface-tint-dark");
  s.removeProperty("--we-surface-tint-rgb-light");
  s.removeProperty("--we-surface-tint-rgb-dark");
  document.body.removeAttribute("data-we-glass-window");
  // 页面玻璃总锚点（glass.js 恒挂）：漏撤 ⇒ 插件禁用 / HMR 卸载后整页的玻璃
  // 令牌映射与对话栏那一族规则照旧生效（"插件已卸载，玻璃还在"）。与下面三个同批。
  document.body.removeAttribute("data-we-glass-page");
  document.body.removeAttribute("data-we-left-sidebar");
  document.body.removeAttribute("data-we-left-sidebar-follow");
  // 侧边栏四角圆角 / 直角（glass.js 的 applyGlass 写出）：同批清理 —— 漏撤 ⇒ 插件
  // 卸载 / 禁用后宿主侧栏仍停在上次的圆角上（"插件没了，侧栏还是圆的"）。
  document.body.removeAttribute("data-we-left-sidebar-radius");
  document.body.removeAttribute("data-we-right-sidebar-radius");
  document.body.removeAttribute("data-we-left-sidebar-square");
  document.body.removeAttribute("data-we-right-sidebar-square");
  s.removeProperty("--we-left-sidebar-radius");
  s.removeProperty("--we-right-sidebar-radius");
  // 标题栏液态玻璃门（与上面那个同批）：漏撤 ⇒ 插件卸载 / 禁用后，顶栏仍挂着玻璃底与
  // 雾化层，而壳层自己的不透明底色被压住 —— 表现为"插件没了，标题栏还是玻璃的"。
  document.body.removeAttribute("data-we-titlebar-glass");
  // 标题栏容器的锚点标记（挂在**宿主元素**上而非 body）：同批摘掉 —— 它是本插件
  // 打到宿主 DOM 上的属性，插件禁用 / HMR 卸载后不能留在页面上。
  if (typeof document !== "undefined" && document
      && typeof document.querySelectorAll === "function") {
    for (const el of document.querySelectorAll("[data-we-titlebar-anchor]")) el.removeAttribute("data-we-titlebar-anchor");
  }
  // 思考块液态玻璃门（引入）：同批的卸载残留口径 —— 漏撤 ⇒ 插件卸载后
  // 宿主思考条的规则组照旧生效。
  // 三挡的另一半（对话区原生挡）同批：漏撤 ⇒ 卸载后对话区令牌仍被钉回原生值。
  document.body.removeAttribute("data-we-thinking-glass");
  document.body.removeAttribute("data-we-thinking-native");
  document.body.removeAttribute("data-we-composer-native");
  document.body.removeAttribute("data-we-code-banner-native");
  document.body.removeAttribute("data-we-code-banner-unstick");
  document.body.removeAttribute("data-we-table-readability");
  // ⚠️ W5 新增的三个门控属性**也必须在这里撤掉**（与上面两个同批）：
  //    漏掉它们 ⇒ 插件被禁用 / HMR 卸载后，宿主 DOM 上仍留着 `data-we-glass-chat` /
  //    `data-we-glass-floaters`，而挂在这些属性上的规则组**照旧生效** ——
  //    表现为"插件已卸载，但玻璃还在"。这类残留只有卸载路径才暴露，日常切换看不出来。
  document.body.removeAttribute("data-we-glass-chat");
  document.body.removeAttribute("data-we-glass-floaters");
  document.body.removeAttribute("data-we-off-floaters");
  document.body.removeAttribute("data-we-off-thinking-trigger");
  document.body.removeAttribute("data-we-off-capsule");
  document.body.removeAttribute("data-we-sidebar-follow");
  document.body.removeAttribute("data-we-left-sidebar-follow");
  s.removeProperty("--we-sidebar-blur");
  s.removeProperty("--we-sidebar-saturate");
  s.removeProperty("--we-sidebar-sheen");
  s.removeProperty("--we-sidebar-color");
  s.removeProperty("--we-sidebar-tint");
  document.body.removeAttribute("data-we-sidebar-glass");
  document.body.removeAttribute("data-we-sidebar-fullclear");
  // #532 S2-1：实时壁纸的右栏降霜门与控制台的右栏状态同生共死；漏撤会让下一次
  // 重新启用误以为壁纸仍在播，右侧栏永远没有霜。
  document.body.removeAttribute("data-we-right-blur-yield");
  // 方案 A：内圆壳底板降霜门与右栏降霜门同批 —— 漏撤会让下一次重新启用误以为壁纸
  // 仍在播（挂在属性上的玻璃 CSS 规则照旧生效），全视口底板永远不降霜。
  document.body.removeAttribute("data-we-shell-blur-yield");
  // #629：设置窗遮罩模糊的偏好门随玻璃层注销；漏撤会让下一次启用读到一个陈旧属性。
  document.body.removeAttribute("data-we-settings-mask-blur");
  // 第三方表面实底底板门（与 glass.js 的 applyGlass 成对；漏撤 ⇒ 插件卸载后
  // 第三方插件的弹窗 / 框架层 / 吸顶条仍被拍成实底，宿主原生观感回不去）。
  document.body.removeAttribute("data-we-floater-solid");
  document.body.removeAttribute("data-we-glass-fallback"); // #95 软件渲染回退钩子随层注销
  s.removeProperty("--we-content-surface-alpha");
  s.removeProperty("--we-content-surface-color");
  // ⚠️ W2–W4 新增的**按面釉层变量**同样要撤（否则卸载后残留的变量值会继续被
  //    那几条规则读到 —— 与属性残留是同一类问题）。逐面列出，不用循环：
  //    它们分散在三个面、名字不同，显式列出比"一个前缀循环"更不容易漏。
  for (const v of [
    "--we-settings-window-blur", "--we-settings-window-alpha",
    "--we-left-sidebar-blur", "--we-left-sidebar-alpha", "--we-left-sidebar-fidelity",
    "--we-titlebar-blur", "--we-titlebar-alpha",
    "--we-floaters-blur", "--we-floaters-alpha",
    "--we-hovercard-blur", "--we-hovercard-alpha",
    // ⚠️ 对话栏那一族（`--we-chat-*`）**提交态就没在撤** —— 既有缺陷，本次一并补上：
    //    它们是对话栏专属釉层变量，卸载后残留同样会被那几条规则读到。
    //    （判据"清理对称性"把这一组和上面 6 个一起抓了出来。）
    "--we-chat-glass-fidelity", "--we-chat-surface-tint-light", "--we-chat-surface-tint-dark",
    "--we-chat-surface-tint-rgb-light", "--we-chat-surface-tint-rgb-dark",
  ]) s.removeProperty(v);
  // 额外补雾化通道：这一份是**运行期生成的** <style>，不在静态样式表里 ⇒
  // 必须显式撤标签（与上面那批 body 属性 / 变量成对，理由同"清理对称性"）。
  disposeExtraGlassCss();
  // 开屏不接管的探针 / 定时器同批撤除（插件禁用或 HMR 重挂后才重新计一轮）。
  detachGlassBootHold();
  glassBootHoldReleased = false;
}

export { applyGlassLayer, disposeGlassLayer, detectSoftwareRender, weRightSidebarBlurYields, weShellBlurYields };

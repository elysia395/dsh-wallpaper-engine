/**
 * live-layer-pointer.js — **指针注入 / 帧元素 / poster 与挂载**域。
 *
 * 构建期由 scripts/build-client.mjs 按
 * INLINE_MODULES 顺序内联进同一工厂作用域（本模块排在组装点 src/live-layer.js 之前）。
 * 契约不变：不 import、无顶层可执行语句、只用扁平作用域里的自由名字；导出块只列本模块
 * 真声明过的名字（台架按文件 import 时靠它把名字挂回全局）。
 */
// ── live 指针注入（视差/click 交互场景）────────────────────────────────────
// 壁纸层 pointer-events:none，鼠标事件由 DSH UI 消费；window 级 capture 监听
// 仍能收到全部 mousemove/mousedown/mouseup（capture 阶段先于任何元素），归一
// 化后经 __wp.pushPointer 注入渲染页 —— 视差 / cursor 脚本 / 粒子锁点等
// 指针消费方全部激活。协议同 webwallgl 上游包的 docs/INTEGRATION.md §4：u,v ∈ [0,1]、
// Y 朝下勿翻，buttons bit0=左键。Web 按事件收发，SceneScript 每个渲染帧才采样一次。
// 因此移动只留最新位置，按下和抬起须保留各自的坐标；场景按渲染页的实测 fps 排边沿
// （不能按目标 fps 猜：引擎没有帧计数 API，实测低于目标时以实测为准并留余量）。
// 只接收 DSH 窗口内的事件，窗口失焦时由 pointerLeave 清除按键。
let livePointerFrame = null;
let livePointerWp = null;
const livePointerPending = [];
let livePointerRaf = 0;
let livePointerButtons = 0;
let livePointerNextAt = 0;
let livePointerUninstall = null;

function livePointerAllowed() {
  if (selection.playbackMode !== "interactive") return false;
  if (typeof liveSoftRenderPauseOn === "function" && liveSoftRenderPauseOn()) return false;
  return typeof isEffectivelyPlaying !== "function" || isEffectivelyPlaying();
}
function livePointerTarget() {
  try { return livePointerFrame?.isConnected && livePointerFrame.contentWindow?.__wp; }
  catch { return null; }
}
// 场景边沿的等待时间。SceneScript 只在**真实完成渲染的帧**上采样按键，而引擎只给
// 500ms 窗口的实测 fps（__wpStats.frame().fps，没有帧计数）。目标 fps 只是上限：
// 实际帧率低于目标时按实测排期（min(目标, 实测)），并留 1.5x + 4ms 余量吸收采样
// 窗口滞后、rAF 与引擎渲染相位差和定时抖动。实测缺失（刚起步 / 慢到窗口内不足
// 两帧）时给 250ms 的保守窗口，宁可慢一拍也不吞掉 down→up。
function livePointerEdgeDelay() {
  const rawTarget = Number((typeof liveGuardApplied === "number" && liveGuardApplied) || selection.sceneLiveFps || 30);
  const target = Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : 30;
  let measured = 0;
  try {
    const stats = typeof liveStats === "function" && livePointerFrame ? liveStats(livePointerFrame) : null;
    const fps = stats && stats.running !== false ? Number(stats.fps) : 0;
    if (Number.isFinite(fps) && fps > 0) measured = fps;
  } catch { measured = 0; }
  if (!(measured > 0)) return 250;
  return Math.ceil(1000 / Math.min(target, measured) * 1.5) + 4;
}
// 失焦、暂停、切模式或换帧时一起取消尚未送达的输入。不能让旧页面的松手落进新页面，
// 也不能让 Web shim 在恢复后的第一次移动时把上次的按下补成点击。
function clearLivePointer() {
  if (livePointerRaf) {
    try { cancelAnimationFrame(livePointerRaf); } catch { /* ignore */ }
  }
  livePointerRaf = 0;
  livePointerPending.length = 0;
  livePointerButtons = 0;
  livePointerNextAt = 0;
  const wp = livePointerWp;
  livePointerWp = null;
  if (wp && wp === livePointerTarget()) {
    try { wp.pointerLeave?.(); } catch { /* ignore */ }
  }
}
function livePointerFlush(now = 0) {
  livePointerRaf = 0;
  const wp = livePointerWp;
  if (!livePointerAllowed() || !selection.sceneLiveActive || !wp || wp !== livePointerTarget()) {
    clearLivePointer();
    return;
  }
  try {
    while (livePointerPending.length && now >= livePointerNextAt) {
      const p = livePointerPending.shift();
      wp.pushPointer(p.u, p.v, p.buttons);
      livePointerButtons = p.buttons;
      if (p.edge && selection.type === "scene") {
        // 以渲染页实测帧率（不是目标 fps）排下一条边沿；actual < target 时也不会
        // 让 down 与 up 落进同一个真实渲染帧而被合并丢失。
        livePointerNextAt = now + livePointerEdgeDelay();
        break;
      }
    }
  } catch { clearLivePointer(); return; }
  if (livePointerPending.length) livePointerRaf = requestAnimationFrame(livePointerFlush);
}
function livePointerSample(e, buttons) {
  if (!livePointerAllowed() || !livePointerFrame || !selection.sceneLiveActive) return;
  if (!livePointerRaf) {
    const wp = livePointerTarget();
    if (livePointerWp && wp !== livePointerWp) clearLivePointer();
    if (!wp || typeof wp.pushPointer !== "function") return;
    livePointerWp = wp;
  }
  const last = livePointerPending[livePointerPending.length - 1];
  const edge = buttons !== (last ? last.buttons : livePointerButtons);
  if (last && !last.edge) livePointerPending.pop();
  // 卡顿时至多保留 8 次按键变化和最后一次移动。按键成对丢弃，避免恢复后长时间重放。
  if (edge && livePointerPending.length >= 8) livePointerPending.splice(0, 2);
  livePointerPending.push({
    u: Math.max(0, Math.min(1, e.clientX / (window.innerWidth || 1))),
    v: Math.max(0, Math.min(1, e.clientY / (window.innerHeight || 1))),
    buttons, edge,
  });
  if (!livePointerRaf) livePointerRaf = requestAnimationFrame(livePointerFlush);
}

// 只解绑 window 监听并清掉输入，帧字节缓存留到 fiber 卸载时释放。
function detachLivePointerListeners() {
  if (livePointerUninstall) livePointerUninstall();
  livePointerUninstall = null;
  clearLivePointer();
  livePointerFrame = null;
}
function ensureLivePointer(frame) {
  if (!livePointerAllowed()) {
    detachLivePointerListeners();
    return;
  }
  if (frame !== livePointerFrame || (livePointerWp && livePointerWp !== livePointerTarget())) clearLivePointer();
  livePointerFrame = frame;
  if (livePointerUninstall || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  const opts = { capture: true, passive: true };
  const bind = (name, handler) => {
    try {
      window.addEventListener(name, handler, opts);
      return () => { try { window.removeEventListener(name, handler, opts); } catch { /* ignore */ } };
    } catch { return null; }
  };
  const offs = [
    bind("mousemove", (e) => livePointerSample(e, e.buttons & 1)),
    bind("mousedown", (e) => { if (e.button === 0) livePointerSample(e, 1); }),
    bind("mouseup", (e) => { if (e.button === 0) livePointerSample(e, 0); }),
    // 捕获阶段也看得到子控件失焦，切换输入框时不能打断点击。
    bind("blur", (e) => { if (e.target === window) clearLivePointer(); }),
  ].filter(Boolean);
  livePointerUninstall = () => { for (const off of offs) off(); };
}
/** fiber 卸载 / 禁用时调用（幂等）：注销 window 监听 + 丢掉帧引用。 */
function disposeLivePointer() {
  detachLivePointerListeners();
  // 卸载/禁用时连同帧字节表一起收：表里每条是一份已解码的全分辨率位图 +
  // 一个 object URL，留着会活到页面关闭（上限 8 条，但这是纯浪费）。
  for (const entry of liveFrameBytes.values()) revokeFrameBytes(entry);
  liveFrameBytes.clear();
  for (const timer of liveFrameTimers.values()) { try { clearTimeout(timer); } catch { /* ignore */ } }
  liveFrameTimers.clear();
  liveFrameCommitted.clear();
}
function liveFrameEl() {
  try {
    const layer = document.getElementById(LAYER_ID);
    return layer ? layer.querySelector("iframe.we-live-iframe") : null;
  } catch {
    return null;
  }
}
// 帧**字节**的留存（URL → 一份可同步上屏的东西）。为什么不能只记 URL：把地址写进
// `background-image`，浏览器仍要从零走一遍取值 + 解码，于是同一张壁纸同一份文件，有时第一帧就是帧、
// 有时先是一块主题色纯色 —— 差别只在这一次浏览器来不来得及把它拿回来、解码出来。这一级记的就是
// 那个"来不来得及"：帧加载成功时把它的字节转成一个 object URL（拿不到时留那个已解码的 Image），
// 命中时同步写上屏 —— 画的是已经在本进程里的东西，关键路径上再没有网络与解码环节，于是同样的输入
// 必然得到同样的第一帧。
//
// **必须有界**（FRAME_BYTES_MAX）：一条 object URL 背后是一整帧的字节。不留上限的话，用户每看过
// 一张壁纸就多留一份，一整个会话下来就是"看过的张数 × 单帧体积"的常驻内存 —— 越用越多，且没有任何
// 一处在回收它。超上限即淘汰表头那一条（插入序最早的 = 最久没被用到的，见 paintFrame 的搬尾），
// 并 URL.revokeObjectURL 释放字节（只删记账不撤 object URL，那部分字节在页面关闭前都收不回来）。
//
// **只在真帧 URL 上留**（frameRank === 0 验收）：预览图不能进这张表 —— 它一旦进来，命中分支就会把
// 作者预览图当成"帧"直接上屏，把"帧可用时不得出现缩略图那一帧"那条契约从背面绕过去。
const FRAME_BYTES_MAX = 8;
const liveFrameBytes = new Map();
// 诊断面：留存表本体（排查"内存为什么涨"时，这是唯一能看出留存条数与当前留下哪几张的地方）。
// 只读用途，写它不会改变行为；不挂它就得为同一件事在别处再抄一份记账。
if (typeof window !== "undefined") {
  try { window.__weFrameBytes = liveFrameBytes; } catch { /* ignore */ }
}
function revokeFrameBytes(entry) {
  if (!entry || !entry.objectUrl) return;
  try {
    const api = typeof URL !== "undefined" ? URL : null;
    if (api && typeof api.revokeObjectURL === "function") api.revokeObjectURL(entry.objectUrl);
  } catch { /* ignore */ }
  entry.objectUrl = "";
}
function retainFrameBytes(src, img) {
  let api = null;
  try { api = typeof URL !== "undefined" ? URL : null; } catch { /* ignore */ }
  const existing = liveFrameBytes.get(src);
  if (existing) { revokeFrameBytes(existing); liveFrameBytes.delete(src); }
  const entry = { objectUrl: "", img: img || null };
  liveFrameBytes.set(src, entry);
  while (liveFrameBytes.size > FRAME_BYTES_MAX) {
    const oldest = liveFrameBytes.keys().next();
    if (oldest.done) break;
    revokeFrameBytes(liveFrameBytes.get(oldest.value));
    liveFrameBytes.delete(oldest.value);
  }
  // 字节的来源是**已经解码好的那个 Image**：画进 canvas 再取回 blob（只走本进程内存，不发新请求）。
  // 取不回来（无 canvas / 无 toBlob / 画布被跨源污染）时不记 object URL，命中时退回逐级探针那条路。
  if (!img || typeof document === "undefined" || typeof document.createElement !== "function") return;
  if (!api || typeof api.createObjectURL !== "function" || typeof Blob !== "function") return;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width || 0;
    canvas.height = img.naturalHeight || img.height || 0;
    if (!canvas.width || !canvas.height) return;
    const ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
    if (!ctx || typeof ctx.drawImage !== "function") return;
    ctx.drawImage(img, 0, 0);
    const toBlob = canvas.toBlob || canvas.webkitToBlob;
    if (typeof toBlob !== "function") return;
    toBlob.call(canvas, (blob) => {
      if (!blob) return;
      // 异步回来时这一条可能已被淘汰 / 已被换掉：那时不能再写进去（否则又是一条没人释放的 object URL）。
      if (liveFrameBytes.get(src) !== entry) return;
      let url;
      try { url = api.createObjectURL(blob); } catch { return; }
      entry.objectUrl = url;
    }, "image/png");
  } catch { /* ignore */ }
}
// 帧被删掉（用户清除 / 几何不符重抓 / 重新截图）时连同留存一起撤掉：留着就等于继续拿一份已经
// 不存在的帧上屏，屏上是错构图，而且那份字节在页面关闭前不会自己消失。
function releaseFrameBytes(token) {
  const key = String(token || "");
  if (!key) return;
  for (const src of [...liveFrameBytes.keys()]) {
    if (src.indexOf(key) === -1) continue;
    revokeFrameBytes(liveFrameBytes.get(src));
    liveFrameBytes.delete(src);
  }
}
// 从留存上屏（同步）：object URL 优先（写 `background-image`，与逐级探针同一条上屏通道，
// 定位/适应的样式一个字都不用改）；拿不到 object URL 的重宿主退回插入那个**已解码的 Image**
// 本身（元素进 DOM 即可绘制，同样不触发新的取值与解码）。
function paintFrame(poster, src) {
  const entry = liveFrameBytes.get(src);
  if (!entry) return false;
  // 命中 = 这一条**刚被用到**：把它移到表尾，淘汰侧（retainFrameBytes 的 while）才有
  // 「最早出表的是最久没被画过的那一条」这条语义。只读 `get` 不搬尾的话，淘汰顺序退化成
  // 插入顺序，常用的老条目会在"来回切少数几张 + 偶尔来一张新的"下被先淘汰掉。
  liveFrameBytes.delete(src);
  liveFrameBytes.set(src, entry);
  if (entry.objectUrl) {
    poster.dataset.weFrameSrc = src; // 诊断口径不变：记**屏上**那一级
    poster.style.backgroundImage = "url(" + entry.objectUrl + ")";
    return true;
  }
  if (!entry.img || typeof entry.img.cloneNode !== "function") return false;
  // 克隆而不是搬原元素：探针那个 Image 可能还挂在别处，搬走会把它从原位置抽掉。
  const copy = entry.img.cloneNode(false);
  if (copy.style) {
    copy.style.position = "absolute";
    copy.style.inset = "0";
    copy.style.width = "100%";
    copy.style.height = "100%";
    copy.style.objectFit = "cover";
  }
  try { copy.setAttribute("data-we-frame-src", src); } catch { /* ignore */ }
  copy.className = "we-media we-media--fit";
  poster.appendChild(copy);
  poster.dataset.weFrameSrc = src;
  return true;
}
/**
 * 自定义画面的地址。**必须经 `apiUrl`**：宿主把这一族挂在 `${BASE}/custom-frame`
 *（BASE = /wallpaper-engine），反代子路径部署还要再加挂载前缀；裸路径会被浏览器
 * 打到站点根，网页壁纸的档 4 与预览会整条 404。
 * 兼容未注入 apiUrl 的单测：回落 BASE 前缀。
 */
function customFrameSrc(wid) {
  const path = "/custom-frame/" + encodeURIComponent(String(wid || ""));
  return typeof apiUrl === "function" ? apiUrl(path) : "/wallpaper-engine" + path;
}

function buildLivePoster(sel) {
  const poster = document.createElement("div");
  poster.className = "we-media we-live-poster";
  // 底色兜底：壁纸没写 schemecolor 时用主题面板色打底 —— 无抽帧图、无主题色时
  // 加载期也必须是「一层安静的颜色」，不能是纯黑或透明。
  poster.style.backgroundColor = sel.schemeColor || "var(--dsw-alias-bg-layer-1, #101418)";
  // 垫底画面的来源（**唯一权威顺序**）：**实时抓帧 → 作者随包发布的工程预览图 → 主题色**。
  //   · 抓帧 = 场景的出图 URL（`?v=` 只剩 0 / 4 两档）或网页的 live 抽帧（见 maybeCaptureLiveFrame）；
  //   · 预览图**只作首帧前的占位**：新壁纸**第一次**激活时抓帧还不存在（要等这一轮 live 首帧
  //     回填），只试一级会 404 —— 而失败若「静默保留主题色」（`#101418`，近黑）就是一块黑屏。
  //   · 预览图是**作者随包发布的那张**，不是本插件合成的"猜图"（与 buildMedia 里 scene 静态
  //     img 的 onerror 回落同源）⇒ 不破「要么给真画面、要么诚实留空」那条裁定。
  // 顺序不能反：抓帧才是当前视口的真实构图，它一到就被顶掉；预览图只是"还没来得及出帧"的占位。
  // 网页壁纸的「出图来源」与场景同构：档 4 = 自定义画面（用户手导的截图），其余 = 实时抓帧。
  // 自定义档只在**真的有文件**时生效（没导过 ⇒ 仍走实时帧），避免用户切了档却看到空态。
  const wid = String(sel.id || "");
  const webCustom = sel.type === "web" && Number((sel.frameVariants || {})[wid]) === 4
    && Boolean((sel.customFrames || {})[wid]);
  const mediaFrame = sel.type === "web"
    ? (webCustom ? customFrameSrc(wid) : (sel.liveFrame || ""))
    : sel.url;
  const frameSrc = mediaFrame === sel.previewUrl ? null : mediaFrame;
  const candidates = [frameSrc, sel.previewUrl]
    .filter((s) => typeof s === "string" && s);
  if (!candidates.length) return poster;
  poster.dataset.weFrameSrc = candidates[0];
  // 与 prepareSceneStaticStage 同一约定：无 Image 的环境（headless 验收 /
  // 只给部分 DOM 的测试宿主）跳过预载，保留主题色兜底 —— 否则建 live 层时
  // 会直接抛 ReferenceError。
  if (typeof Image !== "function") return poster;
  // 第 1 级（实时帧）究竟是哪个候选：web 支没有 `liveFrame` 时**这一级不存在**（宿主发了这条
  // 字段，客户端却没有它的写入点 ⇒ web 的候选表里实际只剩预览图）。那种情况下不能把
  // `candidates[0]` 当成"实时帧已存在"记进来 —— 记下的会是缩略图，语义就假了。所以下面只认
  // 「rank 0 且确实等于实时帧 URL」的那一个。
  const frameRank = frameSrc && candidates[0] === frameSrc ? 0 : -1;
  // **图恒盖色**：`background-image` 永远画在同一元素的 `background-color` 之上，且全仓只有
  // 上面那一处写底色 ⇒ 这里不存在"谁遮谁"，只有两件事要定：**谁允许上屏**与**什么时候发请求**。
  // 上屏规则（**存在性闸门**，与请求解耦）：第 r 级只允许在比它更权威的每一级都**已判失败**
  // 之后上屏 —— 高权威级在飞 / 已就绪，低权威级一律不许上屏（缓存实时帧存在时，作者预览图
  // 一次都不该成为屏上那张，哪怕它先解码完）；高权威级判失败 ⇒ 已就绪的低权威级此刻补上
  // （它就是"这一级不存在"的兜底）；全部判失败 ⇒ 停在主题色兜底。级号越小越权威（见 candidates）。
  const loadedRank = candidates.map(() => ""); // 已就绪的候选（可能仍被更权威的级挡在屏外）
  const failedRank = candidates.map(() => false); // 每一级是否已**判失败**（=这一级不存在）
  const noneAbove = (rank) => {
    for (let i = 0; i < rank; i++) if (!failedRank[i]) return false; // 更权威的级未判失败 ⇒ 挡住
    return true;
  };
  // 这一层「已经有画面 / 已经判定没有画面」的**元素级**记账 —— 建层方在等这个信号
  //（见 syncLayers 的切层内容闸门）。窗口 = 探针发出 → 有图或被判无图，也就是屏上
  // 只有第 0 级纯色的那一段。
  const contentSettled = () => {
    poster.dataset.weContent = "ready";
    noteLayerContent(poster);
  };
  const applyRank = (rank) => {
    const src = loadedRank[rank];
    if (!src || !noneAbove(rank)) return;
    poster.dataset.weFrameSrc = src; // 记录**屏上**那一级（诊断：当前用的是哪一级）
    if (poster.isConnected) poster.style.backgroundImage = "url(" + src + ")";
    contentSettled();
  };
  const probeRank = (rank) => {
    const src = candidates[rank];
    const probe = new Image();
    probe.onload = () => {
      // 第 1 级加载成功 ⇒ 先留下可同步上屏的字节（见 liveFrameBytes），下一次建层就能同步上帧。
      // 其它级（作者预览图）**不留**：留了命中分支就会把预览图当成"帧"直接上屏。
      if (rank === frameRank) retainFrameBytes(src, probe);
      loadedRank[rank] = src;
      applyRank(rank);
    };
    probe.onerror = () => {
      // 判失败 = 这一级**不存在**：低权威级的上屏闸门因此打开（已经就绪的那一级立刻补上）。
      failedRank[rank] = true;
      for (let i = rank + 1; i < candidates.length; i++) applyRank(i);
      // 每一级都判失败、且一张都没上屏 ⇒「这张壁纸没有画面」这个结论已经确定，再等也不会有图：
      // 闸门必须放行，否则守着旧层的那个等待永远等不到信号。终点语义仍是主题色兜底。
      if (failedRank.every(Boolean) && !loadedRank.some(Boolean)) contentSettled();
    };
    probe.src = src;
  };
  if (frameRank === 0 && paintFrame(poster, frameSrc)) {
    // 字节命中：帧同步上屏，**探针一个都不发** —— 连"复核这一级还在不在"都不需要：字节已经在本
    // 进程里，此刻屏上那一张就是可用的。复核反而会把一份完好的帧撤下来退回缩略图。
  } else {
    // 图到手之前这一层不算「有画面」（垫底图此刻只有第 0 级底色）——先记账，出图或
    // 被判无图时由上面两处销账。
    poster.dataset.weContent = "pending";
    // 没有字节在手（首次激活 / 冷启动 / 清帧之后）⇒ 逐级**并行**发请求（退级不依赖彼此的成败、
    // 也不挡发请求），谁上屏仍由上面的存在性闸门说了算。帧这次成功了就在 onload 里留下字节，
    // 下一次建层走上面那条。
    for (let i = 0; i < candidates.length; i++) probeRank(i);
  }
  return poster;
}

// 页面加载后是否仍处于「重启恢复」阶段：true 期间首次挂载 live 会延迟（见
// buildMedia 的 liveBootDelay）；用户一旦有交互（点击/按键）立即置 false ——
// 手动切换壁纸必须即时反馈，不延迟。
let bootRestore = true;
// 两条一次性监听**随 fiber 注册/注销**（模块级监听器不挂 fiber ⇒ 会随 revision 重跑叠加，
// 用户一直没交互时它们就一直叠着；见上方 `installLiveDiagnostics` 的整段说明）。
// `once: true` 让它们在首次交互后自摘，注销时再兜一次。
function installLiveBootRestore() {
  const drop = () => { bootRestore = false; };
  const opts = { capture: true, passive: true, once: true };
  const target = typeof window === "undefined" ? null : window;
  let bound = [];
  if (target && typeof target.addEventListener === "function") {
    for (const ev of ["pointerdown", "keydown"]) {
      try { target.addEventListener(ev, drop, opts); bound.push(ev); } catch { /* ignore */ }
    }
  }
  return function () {
    for (const ev of bound) { try { target.removeEventListener(ev, drop, opts); } catch { /* ignore */ } }
    bound = [];
  };
}
// 延迟挂载（只作用于「重启恢复上次壁纸」那一档）：**延迟期照常开始加载** —— iframe 一赋
// `src` 就已经在拉 pkg / 解码纹理 / 编译 shader，这正是这一档存在的理由（让首帧先热起来，
// 上屏时才不至于慢）。延迟只决定**什么时候把它插进图层**。
//
// 两条不变量，缺哪条都会变成用户可见的卡顿：
//   ① **首帧就绪即挂载**：`liveBootDelay` 是**上限**而不是固定等待 —— 读到首帧就立刻换屏，
//      出帧快的壁纸不再白等满 N 秒；到上限仍未出帧也照挂（最坏情况与固定等待一致）。
//   ② **切走必须取消并释放**：未挂载的预热页是一个**正在跑**的渲染页，不是普通元素 ——
//      换壁纸时不显式终止（`src = about:blank`）它就会留在后台继续抢 CPU/GPU，与新壁纸的
//      启动叠在同一主线程上（用户反馈：延迟期切下一张会卡）。这与轮换准备期的 staging 探针
//      是同一条纪律（见 prepareSceneLiveStage 的 bail / 「准备期零驻留」）。
let liveMountPending = null; // { sel, frame, timer, deadline }
const LIVE_MOUNT_POLL_MS = 300;
function cancelLiveMount(reason) {
  const p = liveMountPending;
  if (!p) return;
  liveMountPending = null;
  if (p.timer) { try { clearTimeout(p.timer); } catch { /* ignore */ } }
  // 未挂载 ⇒ 显式中止在途加载并拆掉那个渲染页（WebGL context / rAF / 定时器一起消失）。
  // ⚠️ **分离态** iframe 上赋 `src` 不会提交导航（实测：预热页带着整个引擎常驻到
  // 会话结束 —— 本机一次泄漏 9 个 4K 引擎，把后续所有大包首帧拖到超时）——
  // 先隐身挂进文档让导航真实发生，提交后再把空壳移除。已连接的帧可能是别的路径
  // 刚领养的 live 层（见 mount 的轮换领养分支），保持原样绝不动它。
  try {
    if (p.frame && !p.frame.isConnected) {
      p.frame.style.cssText = "position:fixed;left:-99999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
      (document.body || document.documentElement).appendChild(p.frame);
      p.frame.src = "about:blank";
      setTimeout(() => { try { p.frame.remove(); } catch { /* ignore */ } }, 1000);
    }
  } catch { /* ignore */ }
  if (reason) liveLog("boot-mount-cancel", "wid=" + p.sel.id + " reason=" + reason);
}
/** 首帧是否已出来。场景与 startLiveWatch 的「活」判据同源（running 且 fps>0）；网页壁纸
 *  常无 rAF 打点，退化为「渲染页可达」（getState 可读）—— 与运行期 watchdog 同口径。 */
function liveFrameReady(frame, sel) {
  if (sel.type === "web") return Boolean(liveStateOf(frame));
  const st = liveStats(frame);
  return Boolean(st && st.running && st.fps > 0);
}
// ── 看护器「活着」的唯一判据──────────────────────────────────────
// 就绪分型（**两处看护**必须逐字共用，否则两只眼睛会对同一帧给出不同答案）：
//   · 场景：每帧都有 GL 提交 ⇒ 要求真出帧（`running && fps > 0`）；
//   · 网页：很多没有 rAF 打点（setTimeout 主循环 / 纯静态）⇒ 只要渲染页**可达**
//     （`getState` 可读，退一步信 `__wpStats`）就算活着 —— 按 fps 判定会把它们
//     误判失败并降级（实测：一直停在占位图，15 秒后黑屏）。
// 参数是**本拍的本地读数**（心跳 tick 与领养补挂都在手上），不是 frame：
// 于是它一次碰渲染页都不碰，调用方也不会为了问一句话多读一遍 `__wpStats`。
// 为什么抽出来：心跳自愈（startLiveWatch 的 tick）与领养补挂（syncLayers 的 adopt 分支）
// 原本各写各的等价判据 —— 心跳那边问 `alive`（只看 `iframeLoaded`），领养那边问
// `liveFrameReady`。对**可达但还没 load 完**的网页窗口两者答案不同：领养那一跳放行、
// 心跳那一拍却不算自愈，于是"清零点把标志清了、而自愈偏不认这帧"会一直悬着，直到
// 下一次 emit 才被补挂（可能永远等不到）。合成一处后，两边对同一帧的答案逐字相同。
function liveHeartbeatAlive(frame, stats, wstate, isWeb) {
  return isWeb
    ? (wstate ? wstate.iframeLoaded === true : Boolean(stats))
    : Boolean(stats && stats.running && stats.fps > 0);
}
/**
 * 领养补挂那一跳的类型就绪判据（与 `liveHeartbeatAlive` 同一函数体 —— 同名同义，
 * 别名只为在调用点读出自证）：它手上只有本拍的心跳读数，而 `liveFrameReady` 对网页
 * 要求 `getState` 可读 ⇒ 可达到底、但还没 load 完的窗口会恒判 false，自愈也就永远
 * 不认这帧。场景那边两者本来就同源（`running && fps > 0`），零行为差异。
 */
const liveHeartbeatReady = liveHeartbeatAlive;
function scheduleLiveMount(sel, frame, delayMs) {
  cancelLiveMount("replaced"); // 同一时刻只允许一个未上屏的预热页
  const entry = { sel, frame, timer: 0, deadline: Date.now() + delayMs };
  liveMountPending = entry;
  const mount = (viaIdle) => {
    if (liveMountPending !== entry) return; // 已被取消 / 被替换
    const layer = document.getElementById(LAYER_ID);
    if (selection.id !== sel.id || !liveRenderEnabled(selection) || !layer) { cancelLiveMount("stale"); return; }
    if (frame.isConnected) { liveMountPending = null; return; } // 已被别的路径挂上（轮换领养）
    // 层里已经有 live 页（轮换的节点级领养）：绝不再插第二个。
    if (layer.querySelector("iframe.we-live-iframe")) { cancelLiveMount("layer-has-live"); return; }
    liveMountPending = null;
    layer.appendChild(frame);
    // 延迟载荷的帧：挂上之后再问一次"现在能加载了吗"（挂载本身不 emit，
    // 否则它要等下一次无关的 syncLayers 才补 src）。
    armDeferredLiveFrame(frame);
    // ⚠️ 必须在这里补一次武装：`load` 回调只在 `isConnected` 时武装心跳，而延迟路径的文档
    //    很可能**在挂载之前**就 load 完了（那一刻 isConnected=false）⇒ 不补这一次，首帧确认
    //    永远不会发生、`we-live-on` 永远不加上、iframe 一直停在 opacity 0（只有垫底图）。
    //    startLiveWatch 自己会停掉上一个，重复武装是安全的。
    //    **延迟载荷的帧不在这里武装**（它还没有 src，武装了只会白烧一个预算窗口）：
    //    交给 load 回调 —— armDeferredLiveFrame 赋 src 之后它才会来。
    if (!liveFrameDeferred(frame)) { try { startLiveWatch(frame, sel.id); } catch { /* ignore */ } }
    liveLog("boot-mount", "wid=" + sel.id + (viaIdle ? " idle" : " ready"));
  };
  const tick = () => {
    if (liveMountPending !== entry) return;
    if (liveFrameReady(frame, sel)) { mount(false); return; } // ① 就绪即挂载，不等上限
    if (Date.now() >= entry.deadline) {
      // 到上限仍未出帧：仍走「等首屏空闲再挂」（最坏情况与固定等待那一版一致）。
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(() => mount(true), { timeout: 2000 });
      } else {
        setTimeout(() => mount(true), 300);
      }
      return;
    }
    entry.timer = setTimeout(tick, LIVE_MOUNT_POLL_MS);
  };
  entry.timer = setTimeout(tick, Math.min(LIVE_MOUNT_POLL_MS, delayMs)); // 首拍稍早：小 pkg 可能一帧内就绪
}

function createLiveFrame(sel) {
  const frame = document.createElement("iframe");
  const url = liveRenderUrl(sel);
  // **不该现在拉载荷就先不赋 src**（隐藏 / 用户暂停 / 省电暂停）：首帧等于整包到齐，
  // 而这样的实例根本出不了帧（Chromium 冻结隐藏页的 rAF），拉下来只会和**可见**那个
  // 实例抢带宽与解码器 —— 实测 3 个实例同时挂同一份 336MB 包，唯一走完的是最后那个，
  // 可见那个在 15s 时一帧都没出。层键仍算 live（`wantKey` 里没变）⇒ 不触发重建，
  // 垫底图照旧；补 src 由 armDeferredLiveFrame 在"可见且应播"时做（可见性变化会 emit）。
  if (liveFrameShouldDefer()) {
    frame.dataset.weLiveSrc = url;
    liveLog("live-payload-defer", "wid=" + (sel && sel.id) + " 隐藏/未播放中 → 先不加载载荷（可见时补）", "info", true);
  } else {
    frame.src = url;
  }
  frame.setAttribute("frameborder", "0");
  frame.setAttribute("scrolling", "no");
  // iframe 内音频（HTMLAudioElement / 网页壁纸的媒体）的自动播放授权。
  frame.setAttribute("allow", "autoplay");
  frame.className = "we-media we-iframe we-live-iframe";
  frame.addEventListener("load", () => {
    // onload 只说明文档加载完成（模块还在执行 / pkg 未拉取），真正「活」
    // 由心跳判定；文档若已被重建移除则直接放弃。
    // **延迟载荷的帧要跳过**：载荷暂停时我们把 src 摘成 about:blank（也会触发 load），
    // 那时武装心跳只会让看护对着一个空白页烧掉预算 → 15s 后误判首帧超时。
    if (frame.isConnected && !liveFrameDeferred(frame)) startLiveWatch(frame, sel.id);
  });
  return frame;
}

// 网页壁纸：抽一帧存到 host（`/live-frame/<token>`），之后每次加载/重启先用它占位。
// 两个入口：live 就绪 3 秒后的自动回填（maybeCaptureLiveFrame），与面板上的「重新截」
// （captureLiveFrameNow）。抓不到一律静默（占位逻辑不受影响）。
let liveFrameCapturedFor = "";
// 「清除」与在途抓帧的仲裁：每张壁纸一个单调计数。抓帧开始时记下，落地前比对；
// 清除时 +1 并取消已排的 3s 定时器 ⇒ 早于这次清除的抓帧一律作废。
const liveFrameEpoch = new Map();
const liveFrameTimers = new Map();
// 每个壁纸最近一次成功写入的序号；用于区分“清除后没有新成功帧”与“已有更新一帧落盘”。
let liveFrameCommitSeq = 0;
const liveFrameCommitted = new Map();
function liveFrameEpochOf(id) { return liveFrameEpoch.get(String(id || "")) || 0; }
function bumpLiveFrameEpoch(id) {
  const key = String(id || "");
  const next = (liveFrameEpoch.get(key) || 0) + 1;
  liveFrameEpoch.set(key, next);
  return next;
}
function uploadLiveFrame(frame, sel, epochAtStart) {
  if (!frame || !frame.isConnected) return Promise.resolve("aborted");
  // 暂停 / 未开始播放时抓到的是一张黑帧（引擎按「作者刚画完那一拍」取像）⇒ 宁可没有帧，
  // 让作者预览图继续顶着；重启后下一次播放会重新走这条链路。
  if (selection.playing === false) return Promise.resolve("paused");
  let pending;
  try {
    const wp = frame.contentWindow && frame.contentWindow.__wp;
    pending = wp && typeof wp.capture === "function" ? wp.capture(1920) : null;
  } catch (e) { reportClientDiag("live-capture-fail", String(e && e.message || e)); return Promise.resolve("failed:0"); }
  // 网页抓帧自 webwallgl 3.2.0 起改走 iframe 内的 shim，是**异步**的（旧引擎返回字符串，
  // 场景壁纸也还是同步兑现）⇒ 用 Promise.resolve 抹平两种形态，落地后再判一次身份。
  // 返回值用**原因字符串**而不是布尔：面板要能区分「没有画布」「被清除作废」「上传失败」，
  // 否则后两种都会被误报成第一种。
  const epoch = epochAtStart === undefined ? liveFrameEpochOf(sel.id) : epochAtStart;
  const commitKey = String(sel.id || "");
  const commitAtStart = liveFrameCommitted.get(commitKey) || 0;
  return Promise.resolve(pending).then((dataUrl) => {
    // 没有位图可取（纯 DOM/CSS 排版页、画布被跨源内容污染、shim 超时）：保持作者预览图。
    // 这是**正常边界**，不是故障 —— 不上报失败，也不影响占位逻辑。
    if (!dataUrl || dataUrl.indexOf("data:image/") !== 0) return "no-frame";
    // 异步落地时壁纸可能已经切走：身份校验必须在 await 之后再判一次。
    if (!frame.isConnected || selection.id !== sel.id) return "aborted";
    // 取像期间用户点了「清除实时帧」：这一帧已经作废（不写盘、不改主题色）。
    if (epoch !== liveFrameEpochOf(sel.id)) return "aborted";
    // 两跳都走统一出入口：`data:` URL 是**本地字节转换**（apiUrl 原样放行），POST 才是宿主 API。
    // ⚠️ 第一跳必须 `parse: false`：默认路径在 2xx 上 `response.json()` 会先吃掉 body 流，
    // 随后的 `response.blob()` 必抛 —— 帧上传链路会整条静默断掉（同封面那条）。
    // ⚠️ `apiFetch` 对非 2xx / 断网**不 reject**（resolve `{ ok:false }`）⇒ 两跳都必须判 ok，
    // 否则 4xx 也会被当成「已上传」，面板与诊断一起说谎。
    return apiFetch(dataUrl, { parse: false }).then((r) => {
      if (!r || !r.ok || !r.response || typeof r.response.blob !== "function") {
        return "failed:" + (r ? r.status : 0);
      }
      return r.response.blob().then((blob) => (blob ? blob : "failed:blob"));
    }).then((blob) => {
      if (typeof blob === "string") return blob;
      return apiFetch(sel.liveFrame, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      }).then((res) => {
        if (!res || !res.ok) return "failed:" + (res ? res.status : 0);
        const previousCommit = liveFrameCommitted.get(commitKey) || 0;
        // 清除发生在 POST **途中**：把刚写回来的那份再删掉，保证「清除」是终态
        //（否则用户会看到刚清掉的帧又冒出来）。
        if (epoch !== liveFrameEpochOf(sel.id)) {
          // 清除后已经有更新的一帧成功落盘：旧请求不能把它删掉。
          if (previousCommit > commitAtStart) return "aborted";
          return apiDelete(sel.liveFrame, { parse: true }).then(() => "aborted", () => "aborted");
        }
        // 本次是有效提交：登记为最新成功写入，供仍在途的旧请求判断要不要退让。
        liveFrameCommitted.set(commitKey, ++liveFrameCommitSeq);
        // 已切到别的壁纸：宿主里的帧文件留着，但旧帧不能改新壁纸的主题或 poster。
        if (selection.id !== sel.id) return "aborted";
        // 帧被换掉了：留存里那份字节属于正被替换掉的那一帧，撤掉（下一次建层按新帧重新留）。
        releaseFrameBytes(sel.liveFrame);
        // 就地换上刚抽的帧（当前会话立刻可见；下次加载由 host 缓存直接提供）。
        // 只在「实时画面」档写：档 4 是用户的自定义画面，抓帧不该把它盖掉。
        const variant = Number((selection.frameVariants || {})[String(sel.id)]) || 0;
        const layer = document.getElementById(LAYER_ID);
        const poster = layer && layer.querySelector(".we-live-poster");
        if (variant === 0 && poster && poster.style) {
          poster.dataset.weFrameApplied = "1";
          poster.style.backgroundImage = "url(" + sel.liveFrame + "?t=" + Date.now() + ")";
        }
        liveFramePreviewStamp = Date.now();
        reportClientDiag("live-capture", "uploaded");
        return "ok";
      });
    });
  }).catch((e) => { reportClientDiag("live-capture-fail", String(e && e.message || e)); return "failed:0"; });
}

function maybeCaptureLiveFrame(frame, sel) {
  if (sel.type !== "web" || !sel.liveFrame) return;
  if (liveFrameCapturedFor === String(sel.id)) return;
  const captureId = String(sel.id);
  liveFrameCapturedFor = captureId;
  const epoch = liveFrameEpochOf(captureId);
  liveFrameTimers.set(captureId, setTimeout(() => {
    liveFrameTimers.delete(captureId);
    uploadLiveFrame(frame, sel, epoch).then((reason) => {
      // 定时器到点时在暂停：这张壁纸的「本次会话内已抓过」标记必须放开，
      // 否则用户恢复播放后同会话里再也不会自动补抓。
      if (reason === "paused" && liveFrameCapturedFor === captureId) liveFrameCapturedFor = "";
    });
  }, 3000));
}

/**
 * 面板「重新截」：立刻抽一帧（不等 3 秒、也不受「每张只抓一次」的限制）。
 * 返回原因：ok / no-frame / paused / aborted / failed:<status>（面板据此给准确文案）。
 */
function captureLiveFrameNow(sel) {
  if (!sel || sel.type !== "web") return Promise.resolve("aborted");
  return uploadLiveFrame(liveFrameEl(), sel, liveFrameEpochOf(sel.id));
}



// 面板预览用的实时帧地址：**只在**抓帧 / 清除时换时间戳，而不是每次 render 都换 ——
// 后者会在每个 emit（拖滑杆）上触发一次 no-store 的网络取图 + 解码。
let liveFramePreviewStamp = Date.now();
function liveFramePreviewSrc(sel) {
  if (!sel || sel.type !== "web" || !sel.liveFrame) return "";
  const wid = String(sel.id || "");
  const custom = Number((sel.frameVariants || {})[wid]) === 4
    && Boolean((sel.customFrames || {})[wid]);
  const base = custom ? customFrameSrc(wid) : sel.liveFrame;
  return base + (base.indexOf("?") === -1 ? "?" : "&") + "t=" + liveFramePreviewStamp;
}

/** 导入 / 替换 / 清除自定义画面之后调用：同名 URL 的旧字节与预览戳都要作废。 */
function forgetCustomFrame(wid) {
  try { releaseFrameBytes(customFrameSrc(wid)); } catch { /* ignore */ }
  liveFramePreviewStamp = Date.now();
}

/** 「清除实时帧」之后调用：丢掉内存里那份字节 + 允许下一次进这张壁纸时重新自动抓一帧。 */
function forgetLiveFrame(sel) {
  const id = sel ? String(sel.id || "") : "";
  // 1) 作废所有在途抓帧（含已经排上但还没触发的 3s 自动回填）；
  // 2) 取掉定时器句柄（省一次无用的取像 + 一条会被拒的 POST）；
  // 3) 丢掉内存里那份已解码字节，否则同名 URL 命中它仍会同步上屏。
  if (id) bumpLiveFrameEpoch(id);
  if (id) liveFrameCommitted.delete(id);
  const pending = id ? liveFrameTimers.get(id) : null;
  if (pending) { clearTimeout(pending); liveFrameTimers.delete(id); }
  try { releaseFrameBytes(sel && sel.liveFrame ? sel.liveFrame : ""); } catch { /* ignore */ }
  if (sel && String(liveFrameCapturedFor) === String(sel.id)) liveFrameCapturedFor = "";
  liveFramePreviewStamp = Date.now();
}

export { liveFrameEl, buildLivePoster, captureLiveFrameNow, liveFramePreviewSrc, forgetLiveFrame, forgetCustomFrame, scheduleLiveMount, cancelLiveMount, createLiveFrame, installLiveBootRestore, livePointerFrame, bootRestore, disposeLivePointer };

/**
 * shell-cutout.js — 1:1 还原 Prismux 单层连续视口挖孔内圆角玻璃（Arc / AGY 2.0 架构）：
 *   1) 在壁纸层（z-index: -2）之上、宿主壳层之下渲染唯一的全视口单层外框底板
 *      `[data-we-shell-backdrop="1"]`；
 *   2) 经内联 SVG `<mask id="we-shell-cutout-mask">`（`maskUnits="userSpaceOnUse"`,
 *      `mask-mode: luminance`）将中心主工作区 `[data-we-stage-frame="1"]` 精确挖出一个
 *      `rx=14, ry=14`（向内缩进 0.5px 压在 `::after` 1px 光环正下方）的圆角画窗洞；
 *   3) 顶栏 + 左栏 + 右外框/跟随右栏 + 底边框 + 4 个凹角共享同一块 `backdrop-filter` 模糊核与
 *      釉层，彻底消除多面拼接造成的拐角色差与 0.5px 亚像素亮缝；
 *   4) 当右侧栏处于独立全透或独立自定义玻璃态时，SVG `<mask>` 同步为右侧栏挖出矩形洞，避免
 *      双层模糊叠加；但右侧栏全屏覆盖主工作区时，不再挖主画窗洞（也不挖右栏洞），让左侧栏与
 *      全屏右侧栏共用同一整块连续玻璃；
 *   4b) 非工作区页面（插件 / 插件市场 / 自动化任务 / 代码评审 / 更多等）找不到主画窗时，
 *      仍保留同一块全视口玻璃底板，只把主画窗洞降级为零个洞 —— 左侧栏与 Windows 顶栏的
 *      外壳玻璃不能随主内容区一起退场；
 *   5) 经 ResizeObserver + MutationObserver + CSS transition 60fps rAF 追踪，侧栏展开/折叠/
 *      拖拽与窗口缩放时挖孔零撕裂紧跟；
 *   6) Beta 底栏状态条模式（`data-we-beta-status-dock="on"`）下，按宿主语义锚点
 *      `[data-composer-dock]`（缺失时 `[data-composer-stat]`，再退纯几何）定位输入卡下方
 *      的统计行，把底部挖孔按它的顶沿收窄（`--we-stage-bottom-dock`），让该行落进底部
 *      连续玻璃外框。**不写死构建哈希类名**（同 `findWeStageFrameElement` 的不变量）；
 *   7) 对话区底部截断（`syncWeConversationCutoffRuntime`）：壁纸开启透底（`data-we-wallpaper`）
 *      或只开液态玻璃时页面玻璃透底（`data-we-glass-page`）导致宿主 `[data-composer-seat]`
 *      渐变失效时，优先以输入卡 `[data-composer-card]` 顶沿（缺失时回退
 *      `[data-composer-seat]` 顶沿）为裁切起止点，避免输入区上方透明留白区误切最后一行
 *      文字；并在卡顶沿下方以元素级渐进 `mask-image` 淡出 + 隐去落入卡内/卡下的消息块
 *      （不把 `mask-image` 或 `clip-path` 挂在整条消息流祖先上，从而不建全局 Backdrop Root，
 *      完整保留上方气泡与代码块的 `backdrop-filter` 模糊）。
 *
 * 契约：浏览器安全（无 import / require / Node API），顶层无宿主读取副作用。
 */

const WE_SHELL_CUTOUT_ROOT_ATTR = "data-we-shell-cutout";
const WE_SHELL_BACKDROP_ATTR = "data-we-shell-backdrop";
const WE_SHELL_CUTOUT_SVG_ATTR = "data-we-shell-cutout-svg";
const WE_CUTOUT_ACTIVE_ATTR = "data-we-cutout-active";
const WE_STAGE_FRAME_ATTR = "data-we-stage-frame";
const WE_SHELL_CUTOUT_MASK_ID = "we-shell-cutout-mask";
const WE_SHELL_CUTOUT_INSET_PX = 0.5;
const WE_SHELL_CUTOUT_RADIUS_PX = 14;
const WE_SHELL_CUTOUT_SVG_NS = "http://www.w3.org/2000/svg";
const WE_SHELL_CUTOUT_MAX_TRACK_MS = 650;

const WE_SHELL_LAYOUT_TRANSITION_PROPS = new Set([
  "all", "width", "min-width", "max-width", "height",
  "left", "right", "top", "bottom", "flex", "flex-basis",
  "margin", "margin-left", "margin-right", "padding",
  "padding-left", "padding-right", "grid-template-columns", "transform",
]);

let weShellCutoutHandle = null;

function weCutoutRound2(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function weCutoutRectVisible(rect, vw, vh) {
  if (!rect) return false;
  if (!Number.isFinite(rect.x) || !Number.isFinite(rect.y)
      || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return false;
  if (rect.width <= 1 || rect.height <= 1) return false;
  if (rect.x + rect.width <= 0 || rect.y + rect.height <= 0) return false;
  if (rect.x >= vw || rect.y >= vh) return false;
  return true;
}

/**
 * 纯几何求解器（1:1 复刻 Prismux computeShellCutoutGeometry）：
 * 计算视口内主画窗圆角挖洞（0.5px 亚像素内缩）与可选独立右侧栏矩形挖洞。
 * 门控已由调用方（内圆 Beta 是否开启）决定；只要视口有效，即使没有任何可见主画窗，
 * 仍返回 active:true 与零个洞，让外壳底板维持整块玻璃（不要把“无洞”当成“停用”）。
 */
function computeWeShellCutoutGeometry(input) {
  const vw = Number.isFinite(input.viewportWidth) ? Math.max(0, weCutoutRound2(input.viewportWidth)) : 0;
  const vh = Number.isFinite(input.viewportHeight) ? Math.max(0, weCutoutRound2(input.viewportHeight)) : 0;
  if (vw <= 0 || vh <= 0) {
    return { active: false, viewportWidth: 0, viewportHeight: 0, stageHoles: [], rightSidebarHoles: [], signature: "inactive" };
  }
  const rawRadius = typeof input.stageRadiusPx === "number" && Number.isFinite(input.stageRadiusPx)
    ? Math.max(0, input.stageRadiusPx) : WE_SHELL_CUTOUT_RADIUS_PX;
  const rawInset = typeof input.insetPx === "number" && Number.isFinite(input.insetPx)
    ? Math.max(0, input.insetPx) : WE_SHELL_CUTOUT_INSET_PX;
  const rightSidebarFullscreen = input.rightSidebarFullscreen === true;

  const stageHoles = [];
  if (!rightSidebarFullscreen) {
    const stageRects = Array.isArray(input.stageRects) ? input.stageRects : [];
    for (let i = 0; i < stageRects.length; i++) {
      const rect = stageRects[i];
      if (!weCutoutRectVisible(rect, vw, vh)) continue;
      const inset = Math.min(rawInset, rect.width / 2, rect.height / 2);
      const x = weCutoutRound2(rect.x + inset);
      const y = weCutoutRound2(rect.y + inset);
      const width = weCutoutRound2(Math.max(0, rect.width - inset * 2));
      const height = weCutoutRound2(Math.max(0, rect.height - inset * 2));
      if (width <= 0 || height <= 0) continue;
      const adjR = rawRadius > 0 ? Math.max(0, rawRadius - inset) : 0;
      const r = weCutoutRound2(Math.max(0, Math.min(adjR, width / 2, height / 2)));
      stageHoles.push({ x, y, width, height, rx: r, ry: r });
    }
  }

  const rightSidebarHoles = [];
  if (!rightSidebarFullscreen && input.rightSidebarSeparate && Array.isArray(input.rightSidebarRects)) {
    for (let i = 0; i < input.rightSidebarRects.length; i++) {
      const rect = input.rightSidebarRects[i];
      if (!weCutoutRectVisible(rect, vw, vh)) continue;
      rightSidebarHoles.push({
        x: weCutoutRound2(rect.x),
        y: weCutoutRound2(rect.y),
        width: weCutoutRound2(rect.width),
        height: weCutoutRound2(rect.height),
      });
    }
  }

  const stageSig = stageHoles.map((h) => [h.x, h.y, h.width, h.height, h.rx, h.ry].join(",")).join(";");
  const rightSig = rightSidebarHoles.map((r) => [r.x, r.y, r.width, r.height].join(",")).join(";");
  return {
    active: true,
    viewportWidth: vw,
    viewportHeight: vh,
    stageHoles,
    rightSidebarHoles,
    signature: (rightSidebarFullscreen ? "fullscreen:" : "active:") + vw + "x" + vh + "|s:" + stageSig + "|r:" + rightSig,
  };
}

function weCreateSvgEl(doc, tag) {
  if (typeof doc.createElementNS === "function") return doc.createElementNS(WE_SHELL_CUTOUT_SVG_NS, tag);
  return doc.createElement(tag);
}

const WE_STAGE_PRIMARY_ANCHOR_SELECTOR =
  '[data-slot="conversation"], [data-slot="conversation.view"], [data-chat-flow], [data-slot="main.content"]';
const WE_STAGE_FALLBACK_ANCHOR_SELECTOR =
  '[data-slot="main.conversation"], [data-conversation-region], [data-composer-seat]';

function findWeStageFrameFromAnchor(doc, anchor, frameRoot) {
  if (!anchor) return null;
  let best = null;
  for (let el = anchor; el && el !== doc.body && el !== doc.documentElement; el = el.parentElement) {
    if (el === frameRoot) break;
    if (el.nodeType !== 1) continue;
    let st = null;
    try { st = typeof getComputedStyle === "function" ? getComputedStyle(el) : null; } catch { /* ignore */ }
    if (st && (st.display === "contents" || st.display === "none" || st.visibility === "hidden")) continue;
    if (typeof el.querySelector === "function") {
      if (el.querySelector('[data-slot="sidebar"]') || el.querySelector("[data-sidebar-right-panel]")) break;
    }
    const rect = typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
    if (!rect || rect.width < 220 || rect.height < 180) continue;
    best = el;
  }
  return best;
}

/**
 * 运行时探针：精准定位 DSH 中间主工作区画窗（绝不写死构建哈希类名）。
 * 优先从活跃对话流锚点向上回溯；若处于无对话流的新会话空态，则回退至
 * `[data-slot="main.conversation"]` / `[data-conversation-region]` / `[data-composer-seat]`，
 * 回溯至 AppFrame 内、不含左/右侧栏的最高层可见内容列容器。
 */
/**
 * 兜底：非对话页面（插件 / 插件市场 / 自动化任务 / 代码评审 / 更多 等）没有对话区锚点，
 * `findWeStageFrameElement` 的锚点回溯全都找不到时先尝试这里找主内容列作画窗。
 * 即便这里也返回 null，几何求解器仍保持 active:true 且不挖洞：左侧栏与 Windows 顶栏的
 * 外壳玻璃继续挂 [data-we-shell-cutout="1"]，不因主工作区缺失而整体退场。
 *
 * 这几页仍然有主内容列（宿主 frame 的子列）。用 `[data-we-titlebar-anchor]`（我们自己写的
 * 稳定运行时锚点，glass-layer 探针挂的）作根，在它的**直接子列**里挑「最大的、不包含
 * sidebar / 右侧栏的那一列」作主画窗 —— 与对话页的 stage-frame 是同一个宿主列元素
 * （对话页那一列就是 `[data-we-stage-frame="1"]` 指的同一个 `…_centerCol`）。
 * 绝不写死构建哈希类名。
 */
function findWeStageFrameColumnFallback(doc, frameRoot) {
  if (!doc || !frameRoot || !frameRoot.children) return null;
  let best = null;
  let bestArea = 0;
  const kids = frameRoot.children;
  for (let i = 0; i < kids.length; i++) {
    const el = kids[i];
    if (!el || el.nodeType !== 1) continue;
    // 侧栏有时直接挂在 frame 下，querySelector 只查后代，会漏掉子列自身。
    if (el.getAttribute("data-slot") === "sidebar" || el.getAttribute("data-sidebar-right-panel") !== null) continue;
    if (typeof el.querySelector === "function") {
      if (el.querySelector('[data-slot="sidebar"]') || el.querySelector("[data-sidebar-right-panel]")) continue;
    }
    // 排除浮层 / 手柄（绝对定位、pointer-events:none 的 overlayLayer / handle 也占满了 frame 的
    // 一块大矩形，但**不是**主内容列 —— 实测它们会以更大面积抢走 best）。
    let st = null;
    try { st = typeof getComputedStyle === "function" ? getComputedStyle(el) : null; } catch { /* ignore */ }
    if (st) {
      if (st.position === "absolute" || st.position === "fixed") continue;
      if (st.pointerEvents === "none") continue;
      if (st.display === "none" || st.visibility === "hidden" || st.display === "contents") continue;
    }
    const rect = typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
    if (!rect || rect.width < 220 || rect.height < 180) continue;
    const area = rect.width * rect.height;
    if (area > bestArea) { bestArea = area; best = el; }
  }
  return best;
}

function findWeStageFrameElement(doc) {
  if (!doc || typeof doc.querySelector !== "function") return null;
  const frameRoot = doc.querySelector("[data-we-titlebar-anchor]");
  const primary = doc.querySelector(WE_STAGE_PRIMARY_ANCHOR_SELECTOR);
  const fromPrimary = findWeStageFrameFromAnchor(doc, primary, frameRoot);
  if (fromPrimary) return fromPrimary;
  const fallback = doc.querySelector(WE_STAGE_FALLBACK_ANCHOR_SELECTOR);
  const fromFallback = findWeStageFrameFromAnchor(doc, fallback, frameRoot);
  if (fromFallback) return fromFallback;
  // 非对话页面（插件 / 插件市场 / 自动化任务 / 代码评审 / 更多 等）：锚点全无 ⇒ 用 frame 子列兜底。
  return findWeStageFrameColumnFallback(doc, frameRoot);
}

function syncWeCutoutAttr(el, name, value) {
  if (!el || el.getAttribute(name) === value) return;
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
}

function syncWeCutoutChromeAttrs(doc, active) {
  if (!doc || typeof doc.querySelectorAll !== "function") return;
  const rightSeparate = isWeRightSidebarSeparate();
  if (doc.body) {
    if (active && rightSeparate) doc.body.setAttribute("data-we-right-separate", "1");
    else doc.body.removeAttribute("data-we-right-separate");
  }
  const leftEl = active ? doc.querySelector('div:has(> [data-slot="sidebar"])') : null;
  const titleEl = active ? doc.querySelector("[data-we-titlebar-anchor]") : null;
  const leftPlateEl = active ? doc.querySelector('[data-we-surface-plate="left-sidebar"]') : null;
  const rightPlateEl = (active && !rightSeparate)
    ? doc.querySelector('[data-we-surface-plate="right-sidebar"]')
    : null;
  const rightEl = (active && !rightSeparate)
    ? doc.querySelector("[data-sidebar-right-panel][data-sidebar-right-open]")
    : null;
  const existing = doc.querySelectorAll("[data-we-cutout-chrome]");
  for (let i = 0; i < existing.length; i++) {
    const el = existing[i];
    if (el !== leftEl && el !== titleEl && el !== leftPlateEl && el !== rightPlateEl && el !== rightEl) {
      el.removeAttribute("data-we-cutout-chrome");
    }
  }
  if (leftEl) leftEl.setAttribute("data-we-cutout-chrome", "left");
  if (titleEl) titleEl.setAttribute("data-we-cutout-chrome", "titlebar");
  if (leftPlateEl) leftPlateEl.setAttribute("data-we-cutout-chrome", "plate");
  if (rightPlateEl) rightPlateEl.setAttribute("data-we-cutout-chrome", "plate");
  if (rightEl) rightEl.setAttribute("data-we-cutout-chrome", "right");
}

function syncWeStageFrameAttr(doc, active) {
  syncWeCutoutChromeAttrs(doc, active);
  if (!doc || typeof doc.querySelectorAll !== "function") return null;
  const target = active ? findWeStageFrameElement(doc) : null;
  const existing = doc.querySelectorAll("[" + WE_STAGE_FRAME_ATTR + "]");
  for (let i = 0; i < existing.length; i++) {
    if (existing[i] !== target) {
      existing[i].removeAttribute(WE_STAGE_FRAME_ATTR);
      existing[i].removeAttribute("data-we-right-open");
      existing[i].removeAttribute("data-we-has-bottom-dock");
      if (existing[i].style && typeof existing[i].style.removeProperty === "function") {
        existing[i].style.removeProperty("--we-stage-bottom-dock");
      }
    }
  }
  if (!target) {
    const oldDocks = doc.querySelectorAll("[data-we-beta-status-dock-bar]");
    for (let i = 0; i < oldDocks.length; i++) oldDocks[i].removeAttribute("data-we-beta-status-dock-bar");
  }
  if (target) {
    if (target.getAttribute(WE_STAGE_FRAME_ATTR) !== "1") target.setAttribute(WE_STAGE_FRAME_ATTR, "1");
    const rightOpen = Boolean(doc.querySelector("[data-sidebar-right-panel][data-sidebar-right-open]"));
    if (rightOpen) target.setAttribute("data-we-right-open", "1");
    else target.removeAttribute("data-we-right-open");
  }
  return target;
}

function isWeRightSidebarSeparate() {
  // Beta 单层挖孔模式下右侧栏始终统一并入单层外框，不单独拆分（侧栏独立参数保留但 Beta 下不生效）。
  return false;
}

/**
 * 右栏全屏是当前会话的呈现态，认宿主 AppFrame 上唯一的 data-rightbar-fullscreen。
 * 不能按 per-session 面板的 data-sidebar-right-panel / data-sidebar-right-open 猜：宿主会保留非当前会话的旧面板，
 * 其 open 属性仍可能残留（#459 的 :has 全域误判根因）。
 */
function isWeRightSidebarFullscreen(doc) {
  return !!(doc && typeof doc.querySelector === "function" && doc.querySelector("[data-rightbar-fullscreen]"));
}

function installWeShellCutout(doc) {
  const targetDoc = doc || (typeof document !== "undefined" ? document : null);
  if (!targetDoc || !targetDoc.documentElement || !targetDoc.body) {
    return { syncNow: () => null, dispose: () => {} };
  }
  const html = targetDoc.documentElement;
  const body = targetDoc.body;
  const win = targetDoc.defaultView || (typeof window !== "undefined" ? window : null);

  // 清除任何残留实例（HMR / 重复挂载）
  try {
    const stale = body.querySelectorAll("[" + WE_SHELL_BACKDROP_ATTR + '="1"], [' + WE_SHELL_CUTOUT_SVG_ATTR + '="1"]');
    for (let i = 0; i < stale.length; i++) stale[i].remove();
  } catch { /* ignore */ }

  // 1) 构建内联 SVG <mask>（绝不用 display:none，否则 Chromium 无法查找 #mask）
  const svgEl = weCreateSvgEl(targetDoc, "svg");
  svgEl.setAttribute("aria-hidden", "true");
  svgEl.setAttribute(WE_SHELL_CUTOUT_SVG_ATTR, "1");
  svgEl.setAttribute("width", "0");
  svgEl.setAttribute("height", "0");
  svgEl.style.position = "fixed";
  svgEl.style.top = "0";
  svgEl.style.left = "0";
  svgEl.style.width = "0";
  svgEl.style.height = "0";
  svgEl.style.overflow = "hidden";
  svgEl.style.pointerEvents = "none";

  const defsEl = weCreateSvgEl(targetDoc, "defs");
  const maskEl = weCreateSvgEl(targetDoc, "mask");
  maskEl.setAttribute("id", WE_SHELL_CUTOUT_MASK_ID);
  maskEl.setAttribute("maskUnits", "userSpaceOnUse");
  maskEl.setAttribute("maskContentUnits", "userSpaceOnUse");
  maskEl.setAttribute("x", "0");
  maskEl.setAttribute("y", "0");
  maskEl.setAttribute("width", "0");
  maskEl.setAttribute("height", "0");

  const baseRectEl = weCreateSvgEl(targetDoc, "rect");
  baseRectEl.setAttribute("x", "0");
  baseRectEl.setAttribute("y", "0");
  baseRectEl.setAttribute("width", "0");
  baseRectEl.setAttribute("height", "0");
  baseRectEl.setAttribute("fill", "#ffffff");
  maskEl.appendChild(baseRectEl);
  defsEl.appendChild(maskEl);
  svgEl.appendChild(defsEl);

  // 2) 构建唯一全视口单层外框底板（位于 z-index:-1，壁纸层之上、应用根之下）
  const backdropEl = targetDoc.createElement("div");
  backdropEl.setAttribute("aria-hidden", "true");
  backdropEl.setAttribute(WE_SHELL_BACKDROP_ATTR, "1");
  backdropEl.setAttribute(WE_CUTOUT_ACTIVE_ATTR, "0");
  const maskRef = "url(#" + WE_SHELL_CUTOUT_MASK_ID + ")";
  backdropEl.style.setProperty("-webkit-mask-image", maskRef);
  backdropEl.style.setProperty("mask-image", maskRef);
  backdropEl.style.setProperty("mask-mode", "luminance");

  body.appendChild(svgEl);
  body.appendChild(backdropEl);

  let disposed = false;
  let pendingRaf = 0;
  let transitionRaf = 0;
  let transitionDeadline = 0;
  let activeTransitions = 0;
  let lastSignature = "";
  let cachedStageEl = null;
  const observedTargets = typeof Set === "function" ? new Set() : null;
  let resizeObserver = null;
  let bodyObserver = null;
  const stageHolePool = [];
  const rightHolePool = [];

  const scheduleFrame = (cb) => {
    if (win && typeof win.requestAnimationFrame === "function") return win.requestAnimationFrame(cb);
    if (typeof requestAnimationFrame === "function") return requestAnimationFrame(cb);
    return setTimeout(() => cb(Date.now()), 16);
  };
  const cancelFrame = (id) => {
    if (!id) return;
    if (win && typeof win.cancelAnimationFrame === "function") win.cancelAnimationFrame(id);
    else if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
    else clearTimeout(id);
  };

  function ensureObserved(el) {
    if (!resizeObserver || !observedTargets || !el || observedTargets.has(el)) return;
    try {
      resizeObserver.observe(el);
      observedTargets.add(el);
    } catch { /* ignore */ }
  }

  /**
   * 摘掉已经从文档里移除的观察目标。宿主若在切会话时重建 stage / 底栏节点，
   * 旧节点会被 ResizeObserver 强引用到插件 dispose；这里按 isConnected 收口，
   * 对稳定复用的节点是 no-op（测试替身没有 isConnected 时也不动）。
   */
  function pruneObserved() {
    if (!resizeObserver || !observedTargets) return;
    for (const el of observedTargets) {
      if (el && el.isConnected === false) {
        try { resizeObserver.unobserve(el); } catch { /* ignore */ }
        observedTargets.delete(el);
      }
    }
  }

  function applyHolePool(pool, holes, withRadius) {
    while (pool.length < holes.length) {
      const r = weCreateSvgEl(targetDoc, "rect");
      r.setAttribute("fill", "#000000");
      maskEl.appendChild(r);
      pool.push(r);
    }
    while (pool.length > holes.length) {
      const popped = pool.pop();
      if (popped && typeof popped.remove === "function") popped.remove();
    }
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i];
      const rectEl = pool[i];
      rectEl.setAttribute("x", String(h.x));
      rectEl.setAttribute("y", String(h.y));
      rectEl.setAttribute("width", String(h.width));
      rectEl.setAttribute("height", String(h.height));
      if (withRadius) {
        rectEl.setAttribute("rx", String(h.rx));
        rectEl.setAttribute("ry", String(h.ry));
      } else {
        rectEl.removeAttribute("rx");
        rectEl.removeAttribute("ry");
      }
    }
  }

/**
 * 探测主画窗底部的两类「底部连续区」收窄：
 *   ① dsh-better-sidebar 的底部工作台 [data-dsh-bottom-panel]（DSH 0.3+ 的「底部面板」）：
 *      它绝对定位在视口底部、横跨中栏；打开时宿主把中栏（含输入区）往上推，但本插件的
 *      主画窗列 [data-we-stage-frame] 是它外层的列，矩形不会跟着缩 ⇒ 挖孔仍然盖住整段
 *      底部，面板透明后露出来的是**没有外壳玻璃**的壁纸。这里按面板顶沿把挖孔收窄
 *      （--we-stage-bottom-dock），挖孔以下就归单层外壳玻璃负责；面板自身材质由 prismux.js 摘除。
 *      旧版 DSH / 没装 better-sidebar / 没这个元素 / 面板收起（几何在 stage 底沿之外或
 *      visibility:hidden）⇒ panelTrimPx 恒 0，正常回退到旧行为。
 *   ② 状态统计条：仅在开启 `data-we-beta-status-dock="on"` 时按旧逻辑收到统计行顶沿。
 * 返回 { seatEl, dockEl, trimPx, dockTrimPx, panelEl, panelTrimPx }；trimPx = 两者较大值。
 */
function measureWeStageBottomDock(doc, stageEl, stageRect) {
  const empty = { seatEl: null, dockEl: null, trimPx: 0, dockTrimPx: 0, panelEl: null, panelTrimPx: 0 };
  if (!doc || !stageEl || !stageRect) return empty;
  const body = doc.body;
  if (!body || typeof body.getAttribute !== "function") return empty;
  const seatEl = typeof stageEl.querySelector === "function"
    ? stageEl.querySelector("[data-composer-seat]")
    : null;
  if (!seatEl) return empty;
  const cardEl = typeof seatEl.querySelector === "function"
    ? seatEl.querySelector("[data-composer-card]")
    : null;
  const cardRect = cardEl && typeof cardEl.getBoundingClientRect === "function"
    ? cardEl.getBoundingClientRect()
    : null;

  // ① 底部工作台（dsh-better-sidebar 的 [data-dsh-bottom-panel]）。旧版没有该元素 ⇒ 恒 0。
  let panelEl = null;
  let panelTrimPx = 0;
  let panel = null;
  try {
    panel = typeof doc.querySelector === "function" ? doc.querySelector("[data-dsh-bottom-panel]") : null;
  } catch { /* ignore */ }
  if (panel && typeof panel.getBoundingClientRect === "function") {
    let panelVisible = true;
    try {
      const pst = typeof getComputedStyle === "function" ? getComputedStyle(panel) : null;
      if (pst && (pst.visibility === "hidden" || pst.display === "none")) panelVisible = false;
    } catch { /* ignore */ }
    const pr = panelVisible ? panel.getBoundingClientRect() : null;
    // 只认「顶沿已经进入画窗」—— 开合动画是 translateY 滑入/滑出，动画期间面板底沿还在
    // 视口之下（rect.bottom > stage 底沿）是正常形态，不能用它做否决条件（否则整段动画
    // 都不收窄、结束时才一次性跳到位 → 玻璃闪现）。收起态顶沿在画窗底沿之下，自然被
    // pr.top < stageRect.bottom - 8 挡掉。
    if (pr && pr.width > 1 && pr.height > 1
      && pr.top > stageRect.top + 160 && pr.top < stageRect.bottom - 8) {
      const trim = Math.max(0, Math.round(stageRect.bottom - pr.top));
      // 工作台高度可拖到很高（上限约 视口 - CONVERSATION_MIN）：只保留画窗至少 180px。
      if (trim >= 8 && (stageRect.height - trim) >= 180) {
        panelEl = panel;
        panelTrimPx = trim;
      }
    }
  }

  // ② 状态统计条（旧逻辑）：仅在 data-we-beta-status-dock="on" 时参与。
  // 找 dock：先认宿主**语义锚点**（不写死构建哈希类名 —— 见文件头 findWeStageFrameElement
  // 的不变量）。`[data-composer-dock]` 是宿主 InputBar 里包住 renderSlot 与 ContextMeter 的
  // 那一行（DSH 0.2.x 实测存在）；`[data-composer-stat]` 是行内的统计控件，锚点消失时可以
  // 从它向上取一行。最后才退到纯几何扫描（后代、排除输入卡子树、取卡下方高度 14–64 的一行）。
  let dockEl = null;
  let dockTrimPx = 0;
  if (body.getAttribute("data-we-beta-status-dock") === "on") {
    dockEl = findComposerDockByAnchor(seatEl, cardEl, stageEl);
    if (!dockEl) dockEl = findComposerDockByGeometry(seatEl, stageEl, cardEl, cardRect, stageRect);
    if (dockEl && typeof dockEl.getBoundingClientRect === "function") {
      const dockRect = dockEl.getBoundingClientRect();
      if (dockRect && dockRect.height >= 6 && dockRect.height <= 64
        && dockRect.top > stageRect.top + 160 && dockRect.bottom <= stageRect.bottom + 8) {
        let cutY = Math.round(dockRect.top - 1);
        if (cardRect && cutY < cardRect.bottom) cutY = Math.round(dockRect.top);
        const trim = Math.max(0, Math.round(stageRect.bottom - cutY));
        if (trim >= 8 && trim <= 68 && (stageRect.height - trim) >= 180) dockTrimPx = trim;
      }
    }
  }

  return {
    seatEl,
    dockEl,
    trimPx: Math.max(panelTrimPx, dockTrimPx),
    dockTrimPx,
    panelEl,
    panelTrimPx,
  };
}

/** dock 的语义锚点（宿主 data-* 契约，见 measureWeStageBottomDock 上方注释）。 */
const WE_BOTTOM_DOCK_ANCHOR_SELECTORS = ["[data-composer-dock]", "[data-composer-stat]"];

/**
 * 用宿主语义锚点找底部 dock 行；找不到返回 null。
 * 优先级：`[data-composer-dock]`（整行容器）> `[data-composer-stat]`（行内控件，向上取一行）。
 * 排除输入卡本身及其祖先，避免把 composer 卡当成 dock。
 */
function findComposerDockByAnchor(seatEl, cardEl, stageEl) {
  if (!seatEl || typeof seatEl.querySelector !== "function") return null;
  const containsCard = (el) => Boolean(
    cardEl && el && typeof el.contains === "function" && el.contains(cardEl));
  for (let i = 0; i < WE_BOTTOM_DOCK_ANCHOR_SELECTORS.length; i++) {
    const anchor = seatEl.querySelector(WE_BOTTOM_DOCK_ANCHOR_SELECTORS[i]);
    if (!anchor || anchor === cardEl || containsCard(anchor)) continue;
    if (i === 0) return anchor;
    // `[data-composer-stat]` 是行内控件：向上取第一个「卡下方一行」（高度 6–64）的祖先。
    let cur = anchor.parentElement;
    let row = null;
    while (cur && cur !== seatEl && cur !== stageEl) {
      if (containsCard(cur)) break;
      const r = typeof cur.getBoundingClientRect === "function" ? cur.getBoundingClientRect() : null;
      if (r && r.height >= 6 && r.height <= 64) row = cur;
      cur = cur.parentElement;
    }
    if (row) return row;
  }
  return null;
}

/**
 * 几何回退：遍历座位后代（排除输入卡子树），取输入卡下方、高度 14–64、带文字的最上一行。
 * 只在语义锚点缺失时走这条；有锚点时不要宽扫，避免每次 rAF 都多付一次 DOM 遍历。
 */
function findComposerDockByGeometry(seatEl, stageEl, cardEl, cardRect, stageRect) {
  if (!seatEl || !seatEl.children) return null;
  const maxNodes = 400;
  const stack = [seatEl];
  let best = null;
  let seen = 0;
  while (stack.length && seen < maxNodes) {
    const node = stack.pop();
    const kids = node && node.children;
    if (!kids) continue;
    for (let i = 0; i < kids.length; i++) {
      const el = kids[i];
      if (!el || el === cardEl || el === stageEl) continue;
      if (cardEl && typeof el.contains === "function" && el.contains(cardEl)) continue;
      seen += 1;
      if (seen > maxNodes) break;
      const r = typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
      if (r && r.height >= 14 && r.height <= 64
        && String(el.textContent || "").trim()
        && (!cardRect || r.top >= cardRect.bottom - 2)
        && r.top > stageRect.top + 160 && r.bottom <= stageRect.bottom + 8) {
        if (!best || r.top < best.top) best = { el, top: r.top };
      }
      if (el.children) stack.push(el);
    }
  }
  return best ? best.el : null;
}

  function syncBetaStatusDockAttrs(stageEl, dockEl, active) {
    if (typeof targetDoc.querySelectorAll === "function") {
      const prev = targetDoc.querySelectorAll("[data-we-beta-status-dock-bar]");
      for (let i = 0; i < prev.length; i++) {
        if (!active || prev[i] !== dockEl) prev[i].removeAttribute("data-we-beta-status-dock-bar");
      }
    }
    if (active && stageEl && dockEl) {
      if (stageEl.getAttribute("data-we-has-bottom-dock") !== "1") stageEl.setAttribute("data-we-has-bottom-dock", "1");
      if (dockEl.getAttribute("data-we-beta-status-dock-bar") !== "1") dockEl.setAttribute("data-we-beta-status-dock-bar", "1");
    } else if (stageEl) {
      stageEl.removeAttribute("data-we-has-bottom-dock");
    }
  }

  function syncNow() {
    if (disposed) return null;
    const stageEl = syncWeStageFrameAttr(targetDoc, true);
    cachedStageEl = stageEl;
    if (stageEl) ensureObserved(stageEl);

    const vw = (win && Number(win.innerWidth)) || Number(html.clientWidth) || 0;
    const vh = (win && Number(win.innerHeight)) || Number(html.clientHeight) || 0;

    const stageRects = [];
    if (stageEl && typeof stageEl.getBoundingClientRect === "function") {
      const b = stageEl.getBoundingClientRect();
      const dockInfo = measureWeStageBottomDock(targetDoc, stageEl, b);
      if (dockInfo.seatEl) ensureObserved(dockInfo.seatEl);
      if (dockInfo.dockEl) ensureObserved(dockInfo.dockEl);
      if (dockInfo.panelEl) ensureObserved(dockInfo.panelEl);
      // better-sidebar 的底部工作台靠中栏列 [data-dsh-center-col] 的 margin-bottom 过渡来
      // 推挤中栏；观察它（以及面板自身）才能在开合过渡与拖拽改高时逐帧跟随重算挖孔。
      try {
        const centerCol = typeof targetDoc.querySelector === "function"
          ? targetDoc.querySelector("[data-dsh-center-col]")
          : null;
        if (centerCol) ensureObserved(centerCol);
      } catch { /* ignore */ }
      const bottomDockPx = dockInfo.trimPx;
      syncBetaStatusDockAttrs(stageEl, dockInfo.dockEl, dockInfo.dockTrimPx > 0);
      stageRects.push({ x: b.left, y: b.top, width: b.width, height: Math.max(0, b.height - bottomDockPx) });
      if (stageEl.style && typeof stageEl.style.setProperty === "function") {
        if (bottomDockPx > 0) stageEl.style.setProperty("--we-stage-bottom-dock", bottomDockPx + "px");
        else stageEl.style.removeProperty("--we-stage-bottom-dock");
      }
    }

    const rightSidebarRects = [];
    const rightEl = targetDoc.querySelector("[data-sidebar-right-panel][data-sidebar-right-open]");
    if (rightEl) {
      ensureObserved(rightEl);
      if (typeof rightEl.getBoundingClientRect === "function") {
        const rb = rightEl.getBoundingClientRect();
        rightSidebarRects.push({ x: rb.left, y: rb.top, width: rb.width, height: rb.height });
      }
    }

    const leftEl = targetDoc.querySelector('div:has(> [data-slot="sidebar"])');
    if (leftEl) ensureObserved(leftEl);
    // 每次同步都收口一次：几何没变（下面会早退）也要把断开的旧节点摘掉。
    pruneObserved();

    let radiusPx = WE_SHELL_CUTOUT_RADIUS_PX;
    try {
      const rawR = typeof getComputedStyle === "function"
        ? getComputedStyle(body).getPropertyValue("--we-inner-stage-radius")
        : "";
      const parsed = parseFloat(String(rawR || "").trim());
      if (Number.isFinite(parsed) && parsed >= 0) radiusPx = parsed;
    } catch { /* ignore */ }

    const geom = computeWeShellCutoutGeometry({
      viewportWidth: vw,
      viewportHeight: vh,
      stageRects,
      stageRadiusPx: radiusPx,
      insetPx: WE_SHELL_CUTOUT_INSET_PX,
      rightSidebarFullscreen: isWeRightSidebarFullscreen(targetDoc),
      rightSidebarSeparate: isWeRightSidebarSeparate(),
      rightSidebarRects,
    });

    // 页面切换可能只重置外壳标记。签名仅用于复用 SVG 几何，不能跳过底板恢复。
    syncWeCutoutAttr(backdropEl, WE_CUTOUT_ACTIVE_ATTR, geom.active ? "1" : "0");
    syncWeCutoutAttr(body, WE_SHELL_CUTOUT_ROOT_ATTR, geom.active ? "1" : null);
    if (geom.signature === lastSignature) return geom;
    lastSignature = geom.signature;

    if (!geom.active) {
      body.removeAttribute("data-we-right-separate");
      return geom;
    }

    const wStr = String(geom.viewportWidth);
    const hStr = String(geom.viewportHeight);
    maskEl.setAttribute("width", wStr);
    maskEl.setAttribute("height", hStr);
    baseRectEl.setAttribute("width", wStr);
    baseRectEl.setAttribute("height", hStr);
    applyHolePool(stageHolePool, geom.stageHoles, true);
    applyHolePool(rightHolePool, geom.rightSidebarHoles, false);

    return geom;
  }

  function scheduleSync() {
    if (disposed || pendingRaf) return;
    pendingRaf = scheduleFrame(() => {
      pendingRaf = 0;
      syncNow();
    });
  }

  function stopTransitionLoop() {
    if (transitionRaf) {
      cancelFrame(transitionRaf);
      transitionRaf = 0;
    }
    transitionDeadline = 0;
  }

  function tickTransitionLoop() {
    transitionRaf = 0;
    if (disposed) return;
    syncNow();
    if (activeTransitions > 0 && Date.now() < transitionDeadline) {
      transitionRaf = scheduleFrame(tickTransitionLoop);
    } else {
      activeTransitions = 0;
      transitionDeadline = 0;
    }
  }

  function isShellLevelTransitionTarget(target) {
    // 只有壳级元素（stage 自身或它的祖先）的 transform 才可能移动挖孔。
    // 叶子级别的 hover 缩放 / 页签胶囊平移也会发 transitionrun，但它们不会改变
    // stage 的几何 —— 为它们起 650ms 的逐帧 sync 纯属白跑。
    if (!target || !cachedStageEl) return true;
    try {
      if (target === cachedStageEl) return true;
      return typeof target.contains === "function" && target.contains(cachedStageEl);
    } catch { return true; }
  }

  function transitionTargetHasAttr(target, attr) {
    try {
      return Boolean(target && typeof target.getAttribute === "function" && target.getAttribute(attr) !== null);
    } catch { return false; }
  }

  function isLayoutTransition(ev) {
    const prop = ev && typeof ev.propertyName === "string" ? ev.propertyName.toLowerCase() : "";
    if (!prop) return true;
    const target = ev && ev.target;
    if (prop === "transform") {
      // dsh-better-sidebar 底部工作台开合走 translateY 过渡：面板自身的 transform 不改变
      // border-box（ResizeObserver 不触发），但它的可见顶沿在动 ⇒ 必须进逐帧跟踪回路，
      // 否则玻璃只在过渡结束的某个偶然同步点才跳到位（用户实测：关闭时滞后数秒才闪现）。
      return isShellLevelTransitionTarget(target)
        || transitionTargetHasAttr(target, "data-dsh-bottom-panel")
        || transitionTargetHasAttr(target, "data-dsh-center-col");
    }
    // 底部工作台推挤中栏的 margin-bottom 过渡（宿主 layout.css），同样要逐帧跟随。
    if (prop === "margin-bottom" || prop === "margin-top") {
      return transitionTargetHasAttr(target, "data-dsh-center-col")
        || transitionTargetHasAttr(target, "data-dsh-bottom-panel");
    }
    return WE_SHELL_LAYOUT_TRANSITION_PROPS.has(prop);
  }

  const onTransitionStart = (ev) => {
    if (disposed || !isLayoutTransition(ev)) return;
    activeTransitions += 1;
    transitionDeadline = Date.now() + WE_SHELL_CUTOUT_MAX_TRACK_MS;
    if (!transitionRaf) transitionRaf = scheduleFrame(tickTransitionLoop);
  };

  const onTransitionEnd = (ev) => {
    if (disposed || !isLayoutTransition(ev)) return;
    activeTransitions = Math.max(0, activeTransitions - 1);
    scheduleSync();
    if (activeTransitions === 0) stopTransitionLoop();
  };

  const onWindowResize = () => scheduleSync();

  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(() => scheduleSync());
    ensureObserved(html);
  }

  if (typeof MutationObserver === "function") {
    bodyObserver = new MutationObserver((mutations) => {
      if (disposed) return;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        const t = m.target;
        if (t === svgEl || t === defsEl || t === maskEl || t === backdropEl) continue;
        // 只忽略消息流内部的高频变化；不能跳过整个 stage，否则 composer seat/dock
        // 的增删替换会被漏掉，底部挖孔尺寸停在旧值。
        const targetEl = t && t.nodeType === 1 ? t : (t && t.parentElement);
        if (targetEl && typeof targetEl.closest === "function" && targetEl.closest("[data-chat-flow]")) {
          continue;
        }
        scheduleSync();
        return;
      }
    });
    try {
      bodyObserver.observe(body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-rightbar-fullscreen", "data-sidebar-right-panel", "data-sidebar-right-open", "data-sidebar-collapsed", "data-we-titlebar-anchor", "data-ds-dark-theme", "data-we-glass-page", "data-we-theme-mode", "data-we-inner-corners-beta", "data-we-beta-status-dock"],
      });
    } catch { /* ignore */ }
  }

  if (win && typeof win.addEventListener === "function") {
    win.addEventListener("resize", onWindowResize, { passive: true });
  }
  if (typeof targetDoc.addEventListener === "function") {
    targetDoc.addEventListener("transitionrun", onTransitionStart, { passive: true });
    targetDoc.addEventListener("transitionend", onTransitionEnd, { passive: true });
    targetDoc.addEventListener("transitioncancel", onTransitionEnd, { passive: true });
  }

  syncNow();
  scheduleSync();

  return {
    syncNow,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelFrame(pendingRaf);
      pendingRaf = 0;
      stopTransitionLoop();
      if (resizeObserver) { try { resizeObserver.disconnect(); } catch { /* ignore */ } resizeObserver = null; }
      if (observedTargets) observedTargets.clear();
      if (bodyObserver) { try { bodyObserver.disconnect(); } catch { /* ignore */ } bodyObserver = null; }
      if (win && typeof win.removeEventListener === "function") win.removeEventListener("resize", onWindowResize);
      if (typeof targetDoc.removeEventListener === "function") {
        targetDoc.removeEventListener("transitionrun", onTransitionStart);
        targetDoc.removeEventListener("transitionend", onTransitionEnd);
        targetDoc.removeEventListener("transitioncancel", onTransitionEnd);
      }
      try { backdropEl.remove(); } catch { /* ignore */ }
      try { svgEl.remove(); } catch { /* ignore */ }
      syncWeStageFrameAttr(targetDoc, false);
      body.removeAttribute(WE_SHELL_CUTOUT_ROOT_ATTR);
      body.removeAttribute("data-we-right-separate");
      stageHolePool.length = 0;
      rightHolePool.length = 0;
    },
  };
}

function syncWeShellCutoutRuntime(enabled) {
  if (!enabled) {
    disposeWeShellCutoutRuntime();
    return;
  }
  if (typeof document === "undefined" || !document.body) return;
  if (!weShellCutoutHandle) {
    weShellCutoutHandle = installWeShellCutout(document);
  } else {
    weShellCutoutHandle.syncNow();
  }
}

function disposeWeShellCutoutRuntime() {
  if (!weShellCutoutHandle) return;
  try { weShellCutoutHandle.dispose(); } catch { /* ignore */ }
  weShellCutoutHandle = null;
}

// ── 对话区底部截断（壁纸或页面玻璃透底时把消息流底沿裁切点贴齐输入卡顶沿并渐进淡出）─
// 背景：宿主把 [data-composer-seat]（透明顶距 + [data-composer-card] + 底栏状态行）作为
// position:sticky; bottom:0 放在 [data-conversation-scroll] 内部，并用「透明 →
// --dsw-alias-bg-base」渐变遮盖滚到输入框背后的历史消息；壁纸开启或只开液态玻璃（页面玻璃
// 总锚点 data-we-glass-page 生效）后 --dsw-alias-bg-base 置为 transparent（且座位禁止铺灰条
// 底板），消息流会一路渲染到输入卡背后并压住底栏状态条。
// 此前用 [data-composer-seat] 顶沿作硬 clip-path 存在两处问题（#560）：
//   1) 座位顶部在 [data-composer-card] 上方留有 ~16–32px 透明缓冲带，按座位顶沿裁切会在
//      输入框上方悬空硬切，导致最后一行文字在输入卡之上被截断或凭空消失；
//   2) 把整条 clip-path / mask-image 挂在消息流外层容器上会让外层成为 Backdrop Root，
//      破坏内部气泡与代码块的 backdrop-filter 模糊，且硬切线观感生硬。
// 现在的方案：
//   · 裁切点位：优先取 [data-composer-seat] 内可见的 [data-composer-card] 顶沿（缺失或
//     不可见时回退 [data-composer-seat] 顶沿），保证输入卡上方可见区域 100% 完整不被误切；
//   · 渐进隐藏：在卡顶沿起算 WE_CONVERSATION_CUTOFF_FADE_PX（默认 32px，按卡高收窄）内，
//     只递归下行穿过透明布局壳，对实际跨越渐隐带/落入其下的叶块或气泡面施加元素级
//     mask-image 线性渐隐与全遮；上方其余气泡/代码块完全不带 mask，backdrop-filter 零损失，
//     且滚到底、hero/settling 空态、透明化门撤除与卸载时按浏览器规范化读回值无痕还原。
const WE_CONVERSATION_CUTOFF_FADE_PX = 32;
const WE_CONVERSATION_CUTOFF_FULLY_HIDDEN_MASK =
  "linear-gradient(to bottom, rgba(0, 0, 0, 0) 0px, rgba(0, 0, 0, 0) 100%)";
const WE_CONVERSATION_CUTOFF_ATOMIC_TAGS = new Set([
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "PRE", "CODE",
  "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TH", "TD",
  "BLOCKQUOTE", "HR", "IMG", "SVG", "VIDEO", "CANVAS", "IFRAME",
  "BUTTON", "INPUT", "TEXTAREA", "SELECT", "A", "SPAN", "STRONG", "EM",
]);
const WE_CONVERSATION_CUTOFF_ATOMIC_ATTRS = [
  "data-vcp-reasoning",
  "data-changed-files",
  "data-presented-file",
  "data-plan-card",
  "data-turn-trigger",
  "data-vcp-rawhtml",
  "data-terminal",
  "data-diff",
  "data-read",
  "data-composer-card",
];

let weConversationCutoffHandle = null;
// #604：页面透明化不只来自实际壁纸——只开液态玻璃（data-we-glass-page）时宿主同样把输入区
// 底色透明化。页面玻璃总锚点由独立子包按主题切换 / 让路 / 行开关动态挂摘，主包的
// setWallpaperActive 看不到这些变化；这里在 fiber 存活期守 body 的单个属性（不扫子树），
// 让底部裁切运行时跟着「壁纸 OR 页面玻璃」这个统一的透明化门启停。
let weConversationCutoffGlassWatch = null;

function weConversationCutoffSurfaceActive(doc) {
  const b = doc && doc.body;
  if (!b || typeof b.hasAttribute !== "function") return false;
  return b.hasAttribute("data-we-wallpaper") || b.hasAttribute("data-we-glass-page");
}

function syncWeConversationCutoffForSurface() {
  const active = weConversationCutoffSurfaceActive(typeof document !== "undefined" ? document : null);
  const clipOn = typeof selection !== "undefined" && selection && selection.chatBottomClip !== false;
  syncWeConversationCutoffRuntime(Boolean(active && clipOn));
}

function armWeConversationCutoffSurfaceWatch() {
  if (weConversationCutoffGlassWatch) return;
  if (typeof document === "undefined" || !document.body) return;
  if (typeof MutationObserver !== "function") return;
  const watch = new MutationObserver(() => {
    syncWeConversationCutoffForSurface();
  });
  try {
    watch.observe(document.body, { attributes: true, attributeFilter: ["data-we-glass-page"] });
    weConversationCutoffGlassWatch = watch;
  } catch {
    try { watch.disconnect(); } catch { /* ignore */ }
  }
}

function disarmWeConversationCutoffSurfaceWatch() {
  if (!weConversationCutoffGlassWatch) return;
  try { weConversationCutoffGlassWatch.disconnect(); } catch { /* ignore */ }
  weConversationCutoffGlassWatch = null;
}

function weReadInlineProp(el, prop) {
  try {
    if (el && el.style && typeof el.style.getPropertyValue === "function") {
      return el.style.getPropertyValue(prop) || "";
    }
  } catch { /* ignore */ }
  return "";
}

function weReadInlinePriority(el, prop) {
  try {
    if (el && el.style && typeof el.style.getPropertyPriority === "function") {
      return el.style.getPropertyPriority(prop) || "";
    }
  } catch { /* ignore */ }
  return "";
}

function weSafeComputedStyle(el) {
  try {
    return el && typeof getComputedStyle === "function" ? getComputedStyle(el) : null;
  } catch {
    return null;
  }
}

function weIsVisibleRect(el, rect, computedStyle) {
  if (!el || !rect) return false;
  if (!Number.isFinite(rect.top) || !Number.isFinite(rect.bottom)
    || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return false;
  if (rect.width <= 1 || rect.height <= 1) return false;
  const st = computedStyle !== undefined ? computedStyle : weSafeComputedStyle(el);
  if (st && (st.display === "none" || st.visibility === "hidden")) return false;
  return true;
}

function weElementContains(ancestor, node) {
  if (!ancestor || !node) return false;
  if (ancestor === node) return true;
  return typeof ancestor.contains === "function" && ancestor.contains(node);
}

function weCutoffRound1(value) {
  return Math.round(value * 10) / 10;
}

function weCutoffRound3(value) {
  return Math.round(value * 1000) / 1000;
}

function weIsCutoffAtomicSurface(el) {
  if (!el) return true;
  if (el.tagName && WE_CONVERSATION_CUTOFF_ATOMIC_TAGS.has(String(el.tagName).toUpperCase())) {
    return true;
  }
  const cls = typeof el.className === "string" ? el.className : "";
  if (cls && (cls.indexOf("md-code-block") >= 0 || cls.indexOf("_bubble_") >= 0)) return true;
  if (typeof el.getAttribute === "function" && el.getAttribute("data-slot") === "tool.call.toolview") {
    return true;
  }
  if (typeof el.hasAttribute === "function") {
    for (let i = 0; i < WE_CONVERSATION_CUTOFF_ATOMIC_ATTRS.length; i++) {
      if (el.hasAttribute(WE_CONVERSATION_CUTOFF_ATOMIC_ATTRS[i])) return true;
    }
  }
  return false;
}

function weCutoffHasDirectText(el) {
  const nodes = el && el.childNodes;
  if (!nodes || !nodes.length) return false;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n && n.nodeType === 3 && String(n.textContent || "").trim().length > 0) return true;
  }
  return false;
}

function weCutoffHasOwnPaint(st) {
  if (!st) return false;
  const bf = st.backdropFilter || st.webkitBackdropFilter || "";
  if (bf && bf !== "none") return true;
  const bi = st.backgroundImage || "";
  if (bi && bi !== "none") return true;
  const bg = st.backgroundColor || "";
  if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") return true;
  const sides = ["Top", "Bottom", "Left", "Right"];
  for (let i = 0; i < sides.length; i++) {
    const side = sides[i];
    const bStyle = st["border" + side + "Style"];
    if (bStyle && bStyle !== "none") {
      const bw = parseFloat(st["border" + side + "Width"]);
      if (Number.isFinite(bw) && bw > 0) return true;
    }
  }
  return false;
}

/**
 * 在单个 [data-conversation-scroll] 内查找需要底部截断的内容容器、[data-composer-seat] 与 [data-composer-card]。
 */
function findWeConversationCutoffEntry(scrollerEl) {
  if (!scrollerEl || typeof scrollerEl.querySelector !== "function") return null;
  const contentEl = (typeof scrollerEl.closest === "function" && scrollerEl.closest("[data-conversation-content]"))
    || scrollerEl.querySelector("[data-conversation-content]")
    || null;
  if (contentEl && typeof contentEl.getAttribute === "function") {
    const phase = contentEl.getAttribute("data-content-phase");
    if (phase === "hero" || phase === "settling") return null;
  }
  const seatEl = scrollerEl.querySelector("[data-composer-seat]");
  if (!seatEl) return null;

  let targetEl = null;
  const flowEl = scrollerEl.querySelector("[data-chat-flow]");
  if (flowEl && !weElementContains(seatEl, flowEl)) {
    const overscrollEl = typeof flowEl.closest === "function"
      ? flowEl.closest("[data-conversation-overscroll]")
      : null;
    if (overscrollEl && weElementContains(scrollerEl, overscrollEl) && !weElementContains(overscrollEl, seatEl)) {
      targetEl = overscrollEl;
    } else if (flowEl.parentElement && flowEl.parentElement !== scrollerEl
      && weElementContains(scrollerEl, flowEl.parentElement) && !weElementContains(flowEl.parentElement, seatEl)) {
      targetEl = flowEl.parentElement;
    } else {
      targetEl = flowEl;
    }
  } else {
    const overlayEl = scrollerEl.querySelector("[data-conversation-composer-overlay]");
    if (overlayEl && !weElementContains(seatEl, overlayEl) && !weElementContains(overlayEl, seatEl)) {
      let cand = overlayEl;
      for (let p = overlayEl.parentElement; p && p !== scrollerEl; p = p.parentElement) {
        if (weElementContains(p, seatEl)) break;
        const st = weSafeComputedStyle(p);
        const disp = st ? st.display : "";
        if (disp !== "contents") cand = p;
      }
      targetEl = cand;
    }
  }
  if (!targetEl || weElementContains(targetEl, seatEl) || weElementContains(seatEl, targetEl)) return null;
  const cardCandidate = typeof seatEl.querySelector === "function"
    ? seatEl.querySelector("[data-composer-card]")
    : null;
  const cardEl = (cardCandidate && !weElementContains(cardCandidate, targetEl) && !weElementContains(targetEl, cardCandidate))
    ? cardCandidate
    : null;
  return { scrollerEl, targetEl, seatEl, cardEl, flowEl };
}

function findWeConversationCutoffTargets(doc) {
  if (!doc || typeof doc.querySelectorAll !== "function") return [];
  const scrollers = doc.querySelectorAll("[data-conversation-scroll]");
  const out = [];
  for (let i = 0; i < scrollers.length; i++) {
    const entry = findWeConversationCutoffEntry(scrollers[i]);
    if (entry) out.push(entry);
  }
  return out;
}

/**
 * 计算对话区底部渐进裁切带（优先以可见的 [data-composer-card] 顶沿为起点，
 * 缺省时回退 [data-composer-seat] 顶沿）。
 * 返回 { cutPx, fadeStartY, fadeEndY, fadePx }；cutPx === 0 表示无需裁切。
 */
function computeWeConversationCutoffBand(scrollerRect, targetRect, seatRect, cardRect) {
  const empty = { cutPx: 0, fadeStartY: 0, fadeEndY: 0, fadePx: 0 };
  if (!scrollerRect || !targetRect || !seatRect) return empty;
  if (!Number.isFinite(scrollerRect.top) || !Number.isFinite(scrollerRect.height)
    || !Number.isFinite(targetRect.bottom) || !Number.isFinite(targetRect.height)
    || !Number.isFinite(seatRect.top) || !Number.isFinite(seatRect.height)) {
    return empty;
  }
  const hasCard = Boolean(
    cardRect
    && Number.isFinite(cardRect.top)
    && Number.isFinite(cardRect.bottom)
    && Number.isFinite(cardRect.height)
    && cardRect.height > 1
    && cardRect.top >= seatRect.top - 4
    && cardRect.top < (Number.isFinite(seatRect.bottom) ? seatRect.bottom : seatRect.top + seatRect.height)
  );
  const anchorRect = hasCard ? cardRect : seatRect;
  if (scrollerRect.height <= 1 || targetRect.height <= 1 || anchorRect.height <= 1) return empty;
  if (anchorRect.top <= scrollerRect.top + 40) return empty;
  const fadeStartY = Math.floor(anchorRect.top);
  const cutPx = Math.ceil(targetRect.bottom - fadeStartY);
  if (cutPx <= 0) return { cutPx: 0, fadeStartY, fadeEndY: fadeStartY, fadePx: 0 };
  const maxFade = Math.max(8, Math.floor(anchorRect.height * 0.55));
  const fadePx = Math.min(WE_CONVERSATION_CUTOFF_FADE_PX, maxFade);
  return { cutPx, fadeStartY, fadeEndY: fadeStartY + fadePx, fadePx };
}

/**
 * 计算内容容器底边相对裁切锚点顶沿超出的像素数；返回 0 表示无需裁切。
 */
function computeWeConversationBottomCutPx(scrollerRect, targetRect, seatRect, cardRect) {
  return computeWeConversationCutoffBand(scrollerRect, targetRect, seatRect, cardRect).cutPx;
}

function computeWeConversationCutoffMask(rect, fadeStartY, fadeEndY) {
  if (!rect || rect.top >= fadeEndY - 0.5) return WE_CONVERSATION_CUTOFF_FULLY_HIDDEN_MASK;
  const startLocal = weCutoffRound1(fadeStartY - rect.top);
  const endLocal = weCutoffRound1(Math.max(0.5, fadeEndY - rect.top));
  if (startLocal > 0) {
    return "linear-gradient(to bottom, rgb(0, 0, 0) " + startLocal + "px, rgba(0, 0, 0, 0) " + endLocal + "px)";
  }
  const span = Math.max(1, fadeEndY - fadeStartY);
  const a0 = weCutoffRound3(Math.max(0, Math.min(1, 1 - (rect.top - fadeStartY) / span)));
  if (a0 <= 0.005) return WE_CONVERSATION_CUTOFF_FULLY_HIDDEN_MASK;
  return "linear-gradient(to bottom, rgba(0, 0, 0, " + a0 + ") 0px, rgba(0, 0, 0, 0) " + endLocal + "px)";
}

function findWeCutoffChildIndices(children, fadeStartY) {
  const len = children ? children.length : 0;
  if (len === 0) return null;
  if (len <= 48) return { start: 0, end: len, linear: true };
  let lo = 0;
  let hi = len - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const node = children[mid];
    const r = node && typeof node.getBoundingClientRect === "function"
      ? node.getBoundingClientRect()
      : null;
    if (!r || !Number.isFinite(r.bottom) || !Number.isFinite(r.height) || r.height <= 1) {
      return { start: 0, end: len, linear: true };
    }
    if (r.bottom <= fadeStartY + 0.5) lo = mid + 1;
    else hi = mid;
  }
  return { start: Math.max(0, lo - 2), end: len, linear: false };
}

function collectWeCutoffPaintOps(el, seatEl, fadeStartY, fadeEndY, limitBottomY, seen, ops) {
  if (!el || el.nodeType !== 1 || el === seatEl || weElementContains(el, seatEl) || weElementContains(seatEl, el)) {
    return;
  }
  const st = weSafeComputedStyle(el);
  if (st && (st.display === "none" || st.visibility === "hidden")) return;
  if (st && st.display === "contents") {
    const kids = el.children;
    if (!kids || !kids.length) return;
    for (let i = 0; i < kids.length; i++) {
      collectWeCutoffPaintOps(kids[i], seatEl, fadeStartY, fadeEndY, limitBottomY, seen, ops);
    }
    return;
  }
  if (typeof el.getBoundingClientRect !== "function") return;
  const rect = el.getBoundingClientRect();
  if (!weIsVisibleRect(el, rect, st)) return;
  if (rect.bottom <= fadeStartY + 0.5) return;
  if (rect.top >= limitBottomY) return;
  if (rect.top >= fadeEndY - 0.5) {
    ops.push({ el, mask: WE_CONVERSATION_CUTOFF_FULLY_HIDDEN_MASK });
    if (seen) seen.add(el);
    return;
  }
  const kids = el.children;
  const canDescend = Boolean(
    kids && kids.length > 0
    && !weIsCutoffAtomicSurface(el)
    && !weCutoffHasDirectText(el)
    && !weCutoffHasOwnPaint(st)
  );
  if (canDescend) {
    const range = findWeCutoffChildIndices(kids, fadeStartY);
    if (!range) return;
    let consecutiveAfter = 0;
    for (let i = range.start; i < range.end; i++) {
      const child = kids[i];
      if (!range.linear && child && typeof child.getBoundingClientRect === "function") {
        const cr = child.getBoundingClientRect();
        if (cr && Number.isFinite(cr.top) && cr.height > 1 && cr.top >= limitBottomY) {
          consecutiveAfter += 1;
          if (consecutiveAfter >= 2) break;
          continue;
        }
        consecutiveAfter = 0;
      }
      collectWeCutoffPaintOps(child, seatEl, fadeStartY, fadeEndY, limitBottomY, seen, ops);
    }
    return;
  }
  ops.push({ el, mask: computeWeConversationCutoffMask(rect, fadeStartY, fadeEndY) });
  if (seen) seen.add(el);
}

function installWeConversationCutoff(doc) {
  const targetDoc = doc || (typeof document !== "undefined" ? document : null);
  if (!targetDoc || !targetDoc.documentElement || !targetDoc.body) {
    return { syncNow: () => {}, dispose: () => {} };
  }
  const body = targetDoc.body;
  const win = targetDoc.defaultView || (typeof window !== "undefined" ? window : null);

  let disposed = false;
  let pendingRaf = 0;
  const writtenTargets = typeof WeakMap === "function" ? new WeakMap() : null;
  let entryTargets = typeof WeakMap === "function" ? new WeakMap() : null;
  const activeTargets = typeof Set === "function" ? new Set() : null;
  const observedTargets = typeof Set === "function" ? new Set() : null;
  let resizeObserver = null;
  let bodyObserver = null;
  const subtreeObservers = [];

  const scheduleFrame = (cb) => {
    if (win && typeof win.requestAnimationFrame === "function") return win.requestAnimationFrame(cb);
    if (typeof requestAnimationFrame === "function") return requestAnimationFrame(cb);
    return setTimeout(cb, 16);
  };
  const cancelFrame = (id) => {
    if (!id) return;
    if (win && typeof win.cancelAnimationFrame === "function") win.cancelAnimationFrame(id);
    else if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
    else clearTimeout(id);
  };

  function ensureObserved(el) {
    if (!resizeObserver || !observedTargets || !el || observedTargets.has(el)) return;
    try {
      resizeObserver.observe(el);
      observedTargets.add(el);
    } catch { /* ignore */ }
  }

  function pruneObserved() {
    if (!resizeObserver || !observedTargets) return;
    for (const el of observedTargets) {
      if (el && el.isConnected === false) {
        try { resizeObserver.unobserve(el); } catch { /* ignore */ }
        observedTargets.delete(el);
      }
    }
  }

  function ensureSubtreeObserved(rootEl) {
    if (!rootEl || typeof MutationObserver !== "function") return;
    for (let i = 0; i < subtreeObservers.length; i++) {
      if (subtreeObservers[i].rootEl === rootEl) return;
    }
    const observer = new MutationObserver(() => {
      if (!disposed) scheduleSync();
    });
    try {
      // mask 已细到叶级：类型/背景/结构变化可能不改外层尺寸，不能只看四个外层的 RO。
      observer.observe(rootEl, { childList: true, subtree: true, attributes: true });
      subtreeObservers.push({ rootEl, observer });
    } catch { /* ignore */ }
  }

  function pruneSubtreeObservers() {
    for (let i = subtreeObservers.length - 1; i >= 0; i--) {
      const item = subtreeObservers[i];
      if (item.rootEl && item.rootEl.isConnected === false) {
        try { item.observer.disconnect(); } catch { /* ignore */ }
        subtreeObservers.splice(i, 1);
      }
    }
  }

  function drainSubtreeObservations() {
    // 本轮 syncNow 自己写入的 inline style 也属于 subtree mutation：同步结束后丢弃已消费的记录，
    // 避免每次写字都再排一个下一帧的重复重算。真实 MutationObserver 才有 takeRecords。
    for (let i = 0; i < subtreeObservers.length; i++) {
      try {
        if (typeof subtreeObservers[i].observer.takeRecords === "function") {
          subtreeObservers[i].observer.takeRecords();
        }
      } catch { /* ignore */ }
    }
  }

  function restoreOne(el) {
    if (!el || !el.style || !writtenTargets) return;
    const rec = writtenTargets.get(el);
    if (!rec) return;
    const curMask = weReadInlineProp(el, "mask-image");
    const curWebkitMask = weReadInlineProp(el, "-webkit-mask-image");
    try {
      // 两个属性分别判断：外部只改其中一个时，仍应回收另一个由本插件写入的值。
      if (curMask === rec.writtenMask) {
        if (typeof el.style.removeProperty === "function") el.style.removeProperty("mask-image");
        if (rec.beforeMask && typeof el.style.setProperty === "function") {
          el.style.setProperty("mask-image", rec.beforeMask, rec.beforeMaskPriority);
        }
      }
      if (curWebkitMask === rec.writtenWebkitMask) {
        if (typeof el.style.removeProperty === "function") el.style.removeProperty("-webkit-mask-image");
        if (rec.beforeWebkitMask && typeof el.style.setProperty === "function") {
          el.style.setProperty("-webkit-mask-image", rec.beforeWebkitMask, rec.beforeWebkitMaskPriority);
        }
      }
    } catch { /* ignore */ }
    writtenTargets.delete(el);
    if (activeTargets) activeTargets.delete(el);
  }

  function restoreAll() {
    if (activeTargets) {
      for (const el of Array.from(activeTargets)) restoreOne(el);
      activeTargets.clear();
    }
    if (typeof WeakMap === "function") entryTargets = new WeakMap();
  }

  function restoreEntryTargets(targetEl) {
    if (!entryTargets || !targetEl) return;
    const prevSet = entryTargets.get(targetEl);
    if (!prevSet) return;
    for (const el of prevSet) restoreOne(el);
    entryTargets.delete(targetEl);
  }

  function applyMaskPaint(el, mask) {
    if (!el || !el.style || typeof el.style.setProperty !== "function") return false;
    let rec = writtenTargets ? writtenTargets.get(el) : null;
    if (!rec) {
      rec = {
        beforeMask: weReadInlineProp(el, "mask-image"),
        beforeMaskPriority: weReadInlinePriority(el, "mask-image"),
        beforeWebkitMask: weReadInlineProp(el, "-webkit-mask-image"),
        beforeWebkitMaskPriority: weReadInlinePriority(el, "-webkit-mask-image"),
        writtenMask: "",
        writtenWebkitMask: "",
        writtenMaskRaw: "",
        writtenWebkitMaskRaw: "",
      };
      if (writtenTargets) writtenTargets.set(el, rec);
    }
    if (activeTargets) activeTargets.add(el);
    if (rec.writtenMaskRaw !== mask || rec.writtenWebkitMaskRaw !== mask
      || weReadInlineProp(el, "mask-image") !== rec.writtenMask
      || weReadInlineProp(el, "-webkit-mask-image") !== rec.writtenWebkitMask) {
      el.style.setProperty("-webkit-mask-image", mask);
      el.style.setProperty("mask-image", mask);
      rec.writtenMaskRaw = mask;
      rec.writtenWebkitMaskRaw = mask;
      rec.writtenMask = weReadInlineProp(el, "mask-image") || mask;
      rec.writtenWebkitMask = weReadInlineProp(el, "-webkit-mask-image") || mask;
    }
    return true;
  }

  function applyEntry(entry, globalSeen) {
    const { scrollerEl, targetEl, seatEl, cardEl } = entry;
    ensureObserved(scrollerEl);
    ensureObserved(targetEl);
    ensureObserved(seatEl);
    if (cardEl) ensureObserved(cardEl);
    ensureSubtreeObserved(targetEl);
    if (typeof scrollerEl.getBoundingClientRect !== "function"
      || typeof targetEl.getBoundingClientRect !== "function"
      || typeof seatEl.getBoundingClientRect !== "function") {
      restoreEntryTargets(targetEl);
      return false;
    }
    const scrollerRect = scrollerEl.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    const seatRect = seatEl.getBoundingClientRect();
    if (!weIsVisibleRect(scrollerEl, scrollerRect)
      || !weIsVisibleRect(targetEl, targetRect)
      || !weIsVisibleRect(seatEl, seatRect)) {
      restoreEntryTargets(targetEl);
      return false;
    }
    let cardRect = null;
    if (cardEl && typeof cardEl.getBoundingClientRect === "function") {
      const cr = cardEl.getBoundingClientRect();
      if (weIsVisibleRect(cardEl, cr)) cardRect = cr;
    }
    const band = computeWeConversationCutoffBand(scrollerRect, targetRect, seatRect, cardRect);
    if (band.cutPx <= 0) {
      restoreEntryTargets(targetEl);
      return false;
    }
    const scrollerBottom = Number.isFinite(scrollerRect.bottom)
      ? scrollerRect.bottom
      : (scrollerRect.top + scrollerRect.height);
    const seatBottom = Number.isFinite(seatRect.bottom)
      ? seatRect.bottom
      : (seatRect.top + seatRect.height);
    const limitBottomY = Math.max(scrollerBottom, seatBottom, band.fadeEndY + 1);
    const localSeen = typeof Set === "function" ? new Set() : null;
    const ops = [];
    collectWeCutoffPaintOps(targetEl, seatEl, band.fadeStartY, band.fadeEndY, limitBottomY, localSeen, ops);
    for (let i = 0; i < ops.length; i++) {
      if (applyMaskPaint(ops[i].el, ops[i].mask) && globalSeen) globalSeen.add(ops[i].el);
    }
    if (entryTargets) {
      const prevSet = entryTargets.get(targetEl);
      if (prevSet && localSeen) {
        for (const oldEl of prevSet) {
          if (!localSeen.has(oldEl)) restoreOne(oldEl);
        }
      }
      if (localSeen && localSeen.size > 0) entryTargets.set(targetEl, localSeen);
      else entryTargets.delete(targetEl);
    }
    return ops.length > 0;
  }

  function syncNow() {
    if (disposed) return;
    pruneObserved();
    pruneSubtreeObservers();
    if (!weConversationCutoffSurfaceActive(targetDoc)) {
      restoreAll();
      drainSubtreeObservations();
      return;
    }
    const entries = findWeConversationCutoffTargets(targetDoc);
    const seen = typeof Set === "function" ? new Set() : null;
    for (let i = 0; i < entries.length; i++) {
      applyEntry(entries[i], seen);
    }
    if (activeTargets && seen) {
      for (const el of Array.from(activeTargets)) {
        if (!seen.has(el)) restoreOne(el);
      }
    }
    drainSubtreeObservations();
  }

  function scheduleSync() {
    if (disposed || pendingRaf) return;
    pendingRaf = scheduleFrame(() => {
      pendingRaf = 0;
      syncNow();
    });
  }

  const onScroll = (ev) => {
    if (disposed) return;
    const t = ev && ev.target;
    if (!t || t.nodeType !== 1) return;
    if (typeof t.hasAttribute === "function" && t.hasAttribute("data-conversation-scroll")) {
      if (!weConversationCutoffSurfaceActive(targetDoc)) {
        restoreAll();
        return;
      }
      scheduleSync();
      return;
    }
    // 兼容内层滚动容器（如 0.2 的 [data-conversation-composer-overlay] 或嵌套滚动包装）：
    // 排除输入座位内部的草稿滚动，且仅当事件目标确实包着对话流或覆盖视图时同步。
    if (typeof t.closest === "function" && !t.closest("[data-composer-seat]")) {
      const outerScroller = t.closest("[data-conversation-scroll]");
      if (outerScroller && (
        (typeof t.hasAttribute === "function" && t.hasAttribute("data-conversation-composer-overlay"))
        || (typeof t.querySelector === "function" && t.querySelector("[data-chat-flow], [data-conversation-composer-overlay]"))
      )) {
        if (!weConversationCutoffSurfaceActive(targetDoc)) {
          restoreAll();
          return;
        }
        scheduleSync();
      }
    }
  };

  const onResize = () => scheduleSync();

  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(() => scheduleSync());
    ensureObserved(targetDoc.documentElement);
  }

  if (typeof MutationObserver === "function") {
    bodyObserver = new MutationObserver((mutations) => {
      if (disposed) return;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        const t = m && m.target;
        // 消息流内部的细粒度变更由 applyEntry 注册的 target 子树 observer 接住（rAF 合帧）；
        // 这里继续跳过，避免同一条记录被 body 级与子树级两条链路各排一次。
        if (t && t.nodeType === 1 && typeof t.closest === "function" && t.closest("[data-chat-flow]")) continue;
        scheduleSync();
        return;
      }
    });
    try {
      bodyObserver.observe(body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-content-phase", "data-we-wallpaper", "data-we-glass-page"],
      });
    } catch { /* ignore */ }
  }

  if (win && typeof win.addEventListener === "function") {
    win.addEventListener("scroll", onScroll, { capture: true, passive: true });
    win.addEventListener("resize", onResize, { passive: true });
  }

  syncNow();

  return {
    syncNow,
    scheduleSync,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelFrame(pendingRaf);
      pendingRaf = 0;
      if (resizeObserver) { try { resizeObserver.disconnect(); } catch { /* ignore */ } resizeObserver = null; }
      if (observedTargets) observedTargets.clear();
      if (bodyObserver) { try { bodyObserver.disconnect(); } catch { /* ignore */ } bodyObserver = null; }
      while (subtreeObservers.length > 0) {
        const item = subtreeObservers.pop();
        try { item.observer.disconnect(); } catch { /* ignore */ }
      }
      if (win && typeof win.removeEventListener === "function") {
        win.removeEventListener("scroll", onScroll, { capture: true });
        win.removeEventListener("resize", onResize);
      }
      restoreAll();
    },
  };
}

function syncWeConversationCutoffRuntime(enabled) {
  // #585：设置窗打开时壁纸让路暂停，但对话裁切此前仍常驻观察者并继续在每帧重算、写宿主
  // 消息子树的 mask。模态窗的布局/退场动画恰好会触发它，而让路期间裁切本身没有收益。
  // 让路时走与 chatBottomClip=false 相同的完整卸载（断观察者 / 取消 rAF / 恢复原样式）；
  // 关窗后 settings-yield 会 emit，届时再重建。拿不到 settingsYieldActive 的旧夹具按不让路。
  const settingsYielded = typeof settingsYieldActive === "function" && settingsYieldActive();
  if (!enabled || settingsYielded) {
    disposeWeConversationCutoffRuntime();
    return;
  }
  if (typeof document === "undefined" || !document.body) return;
  if (!weConversationCutoffHandle) {
    weConversationCutoffHandle = installWeConversationCutoff(document);
  } else if (typeof weConversationCutoffHandle.scheduleSync === "function") {
    // emit() 链路（滑杆拖动 / 开关切换 / 样式变换）会反复触发 setWallpaperActive(true)；
    // 这里只排下一帧的 rAF（同帧多次调用合并成一次），不在 emit 调用栈里做同步布局读取。
    weConversationCutoffHandle.scheduleSync();
  }
}

function disposeWeConversationCutoffRuntime() {
  if (!weConversationCutoffHandle) return;
  try { weConversationCutoffHandle.dispose(); } catch { /* ignore */ }
  weConversationCutoffHandle = null;
}

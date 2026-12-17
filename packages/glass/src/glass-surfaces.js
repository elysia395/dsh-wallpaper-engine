/**
 * glass-surfaces.js — 表面策略与可撤销运行管理。
 * 参数沿用 glass.js 写出的变量；只给已验证页面区域放置根级背景叶节点。
 * 不改变共享祖先的定位、层叠、滤镜或宿主内容树；不安全的区域完整保留原生背景。
 * 额外选择器仅借用原生已有的定位/层叠上下文，不为其制造上下文。
 * sync/dispose 经 glass-extra 接入既有 effects 生命周期；静止时不安排循环帧。
 */
function weResolveSurface(id, selection, facts) {
  const native = (reason) => ({ mode: "native", reason });
  if (selection && selection.glassSurfacePolicy && selection.glassSurfacePolicy[id] === "native") return native("policy-native");
  if (facts.preserve) return native("preserve");
  if (!facts.enabled) return native("disabled");
  if (!facts.visible) return native("hidden");
  if (facts.nativeBlur) return native("native-blur");
  if (facts.occupied) return native("carrier-busy");
  if (id === "content") return { mode: "content", reason: "known-canvas" };
  if (id === "settings-window" || id === "declared") return facts.safeLocal
    ? { mode: "local", reason: "native-context" } : native("unsafe-local-carrier");
  if (id === "extra") {
    // 拒绝次序不放宽：unsafe-local-carrier 仍先于软渲档 —— 非安全上下文照旧完整原生。
    if (!facts.safeLocal) return native("unsafe-local-carrier");
    // 软渲档显式回退（G6）：resolver 打出 extra-fallback 标记 ⇒ glass-extra 的无霜
    // 不透明底色规则（body[data-we-glass-fallback] 组）才有着力点；非安全上下文不进这里。
    if (facts.software) return { mode: "extra-fallback", reason: "software-fallback" };
    return { mode: "local", reason: "native-context" };
  }
  if (!facts.safeRoot) return native("unsafe-root-geometry");
  return { mode: facts.software ? "plate" : "root", reason: facts.software ? "software-fallback" : "page-region" };
}

let weSurfaceRuntime = null;
const WE_SURFACE_MARKER = "data-we-surface-runtime";
// 浮层实底底板**不得命中**的宿主面标记。与 WE_SURFACE_MARKER 分开是为了覆盖
// 「保留原生」档 —— 那一档 weSurfaceUnmark 会把 data-we-surface-runtime 摘掉，
// 于是仅靠 :not([data-we-surface-runtime]) 挡不住设置窗（实测：底色被从宿主面板色
// rgb(30,31,38) 改成插件的 --we-readability-base）。本标记只在**本插件认领的宿主面
// 是 ARIA 浮层**时打上，且不随 native 摘除 —— 它表达的是"这是宿主自己的对话框，
// 不是第三方浮层"，与玻璃开不开无关。
const WE_HOST_FLOATER_MARKER = "data-we-host-dialog";
// 不随模块实例重置的页面级登记：HMR / 行重挂后的新实例靠它找到并拆掉旧实例
// 观察者与装饰根，避免同一 target 被多份 backdrop-filter 同时认领。
const WE_SURFACE_RUNTIME_KEY = "__dshWallpaperGlassSurfaceRuntime";
// 回到可见后的"单轮闸"。窗口内的所有刷新入口（visibilitychange / resize 回调 /
// ResizeObserver / mutation / emit 链）共用**一轮**，而且这一轮延后到空闲执行 ——
// 回到前台的第一帧不做同步几何测量。每次切回都重跑 3–4 轮会叠加出秒级冻结
// （52k 节点 DOM 上一轮强制布局就要 0.6–0.78s）。
const WE_VISIBLE_GATE_MS = 1500;
// 闸内那一轮的延迟上限：requestIdleCallback 拿不到空闲就按这个超时兜底，
// 再由窗口结束时的定时器（WE_VISIBLE_GATE_MS）补最后一个保险。
const WE_VISIBLE_IDLE_MS = 500;
// 动画 / 过渡事件（transitionrun / transitionend / animationstart / animationend）的合并入口。
// 只接受**与玻璃面相关**的事件（见 weAnimationEventRelevant）：事件 target 与任一 record
// target 构成祖先/后代关系（含面本身；面祖先上的 frame 过渡也算），或落在装饰根子树内。
// 预期效果：无关宿主动画（消息淡入、悬停反馈、脉冲）刷新 0 次，空闲不再被它们拉起；
// 相关孤立事件（如侧栏开合过渡）即时一轮并进入 moving 逐帧跟随（不牺牲实时效果）；
// 相关事件风暴合并到最多 2 轮/秒（1 轮/500ms）：窗口内重复事件只留一个尾随定时器，
// 到窗口结束合并补一轮（与已有 frame / timer 去重）。跟随循环的续帧不走这个入口。
const WE_ANIMATION_COALESCE_MS = 500;
// 无 role 浮层的**可声明实底锚点**。只在「用户显式声明的额外选择器」这一组
// 生效：resolver 判这块面无法安全玻璃化（退回原生）时，给它一个本插件自己的稳定
// 锚点，CSS 侧据此补实底 —— 否则这类面是「半透明且没有霜」，背后内容直接透上来。
// 刻意不按类名/结构猜第三方面：锚点由声明产生，没声明的面继续维持原生观感。
const WE_SOLID_MARKER = "data-we-solid-base";
//  的近不透明兜底原挂「视口宽度 < 1100px」，宽度不是「模糊能不能用」的判据
// （实测 840px 展开态仍是普通 grid 列、底板 blur 正常，却被刷成不透明板）。
// 现在只在这一列**可见、但 resolver 判 unsafe-root-geometry**（抽屉 transform / 祖先裁剪 /
// fixed 覆盖层：根级装饰叶的 backdrop-filter 采样不到内容）时打这个标记，CSS 侧
// （glass-css.js 左栏块末尾）据此补 92% 可读底；几何恢复安全立刻摘掉。
const WE_LEFT_SOLID_MARKER = "data-we-left-sidebar-solid";

function weSurfaceOwnNode(node) {
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  return !!(el && el.closest && el.closest("[data-we-surface-root], style[data-plugin-css]"));
}

function weSurfaceUnmark(record) {
  // 摘除判值用本 record 实际写过的标记值（markValue），不能假定它等于 record.id：
  // 软渲档把 extra 面标记跟走为 "extra-fallback"，按 id 判会永久摘不掉。
  const markValue = record.markValue || record.id;
  if (record.marked && record.target.getAttribute(WE_SURFACE_MARKER) === markValue) {
    if (record.before === null) record.target.removeAttribute(WE_SURFACE_MARKER);
    else record.target.setAttribute(WE_SURFACE_MARKER, record.before);
  }
  for (const [node, before] of record.layouts || []) {
    if (node.getAttribute("data-we-layout-runtime") !== record.id) continue;
    if (before === null) node.removeAttribute("data-we-layout-runtime");
    else node.setAttribute("data-we-layout-runtime", before);
  }
  record.layouts = new Map();
  record.marked = false;
  // 左栏可读底标记同样随记录退役/换面一起摘（不能只靠下一轮 refresh 的条件分支）。
  weSurfaceLeftUnsolid(record);
  // 实底锚点与 markValue 同生命周期 —— 退回原生/退出枚举/重挂时必须还原，
  // 否则用户把选择器删掉后那块面仍带着实底（且下次声明会读到错的 before 值）。
  if (record.solidBefore !== undefined) {
    if (record.solidBefore === null) record.target.removeAttribute(WE_SOLID_MARKER);
    else record.target.setAttribute(WE_SOLID_MARKER, record.solidBefore);
    record.solidBefore = undefined;
  }
  if (record.plate) record.plate.remove();
  record.plate = null;
}

/** 给「声明了、但只能退回原生」的 extra 面打实底锚点（幂等；before 只记第一次）。 */
function weSurfaceSolid(record) {
  if (record.solidBefore !== undefined) return;
  record.solidBefore = record.target.getAttribute(WE_SOLID_MARKER);
  record.target.setAttribute(WE_SOLID_MARKER, "extra");
}

/** 摘掉实底锚点并还原声明前的值（回到可玻璃化的档位时用）。 */
function weSurfaceUnsolid(record) {
  if (record.solidBefore === undefined) return;
  if (record.solidBefore === null) record.target.removeAttribute(WE_SOLID_MARKER);
  else record.target.setAttribute(WE_SOLID_MARKER, record.solidBefore);
  record.solidBefore = undefined;
}

/** 给「可见、但几何不安全」的左栏打近不透明可读底标记（幂等；before 只记第一次）。 */
function weSurfaceLeftSolid(record) {
  if (record.leftSolidBefore !== undefined) return;
  record.leftSolidBefore = record.target.getAttribute(WE_LEFT_SOLID_MARKER);
  record.target.setAttribute(WE_LEFT_SOLID_MARKER, "on");
}

/** 摘掉左栏可读底标记并还原写入前的值（几何恢复安全 / 记录退役时用）。 */
function weSurfaceLeftUnsolid(record) {
  if (record.leftSolidBefore === undefined) return;
  if (record.leftSolidBefore === null) record.target.removeAttribute(WE_LEFT_SOLID_MARKER);
  else record.target.setAttribute(WE_LEFT_SOLID_MARKER, record.leftSolidBefore);
  record.leftSolidBefore = undefined;
}

function weSurfaceGeometry(target, id, owned) {
  const win = target.ownerDocument.defaultView;
  const style = win.getComputedStyle(target), rect = target.getBoundingClientRect();
  // 合成微推（client.js nudgeGlassPlateLayers）会在宿主右栏面板上做两帧
  // translateZ(0)/will-change；这两帧内只对 target 自身豁免，否则 safeRoot 被自家
  // 微推判死，行切换后右栏退回纯色。data-we-nudge 由微推会话成对写入/摘除，不常驻。
  const nudged = typeof target.hasAttribute === "function" && target.hasAttribute("data-we-nudge");
  const visible = target.isConnected && rect.width > 0 && rect.height > 0
    && style.display !== "none" && style.visibility === "visible" && Number(style.opacity) > 0;
  const nativeBlur = [style.backdropFilter, style.webkitBackdropFilter].some(v => v && v !== "none");
  const root = target.ownerDocument.documentElement;
  const rootStyle = root && win.getComputedStyle(root);
  // 根平移同时作用于宿主与装饰叶；在共同坐标系内验界，不把哈气位移误判为越界。
  const translated = rootStyle && rootStyle.translate && rootStyle.translate !== "none";
  const origin = translated ? root.getBoundingClientRect() : { left: 0, top: 0 };
  const x = translated ? origin.left + (win.scrollX || 0) : 0;
  const y = translated ? origin.top + (win.scrollY || 0) : 0;
  let safeRoot = visible && rect.left >= x && rect.top >= y
    && rect.right <= x + win.innerWidth + 1 && rect.bottom <= y + win.innerHeight + 1;
  // 宿主明确声明的 push/fullscreen 才进入右栏安全几何路径；未知模式继续原生回退。
  if (id === "right-sidebar" && !['push', 'fullscreen'].includes(target.getAttribute("data-sidebar-right-panel"))) safeRoot = false;
  // ── 正在跑的有限动画 / 过渡 ≠ 不安全 ──────────────────────────────────────
  // 宿主开合右栏时在**整个 frame** 上做 `grid-template-columns` 过渡
  // （AppFrame.module.css：`.frame[data-animating]{transition:grid-template-columns …}`），
  // 而 frame 是左右两侧栏共同的祖先。旧判据把"祖先链上有任何 getAnimations()"当成
  // unsafeRoot ⇒ 动画期间两侧玻璃同时退回原生、底板被撤掉、动画结束才回来
  // （用户原话："侧边栏弹出时会出现丢失左右两侧的玻璃效果…只出现在过程中"）。
  // 口径改为：**有限**的动画/过渡 ⇒ 记录 moving，逐帧跟住载体几何（见 weSurfaceRefresh
  // 末尾的 follow 调度）；无限动画不跟（防常驻 rAF）、静态 transform 仍不安全。
  // 这条通用口径覆盖「该侧栏直接所属网格的列宽过渡 + html 纯 translate」
  // 窄豁免：窄豁免只管放行，不管几何，过渡期间底板会停在起点；统一由 moving
  // 驱动 follow 循环，左栏（没有 data-rightbar-col 锚）也能一并覆盖。
  let moving = false;
  for (let el = target; el; el = el.parentElement) {
    if (!el.getAnimations) continue;
    const finite = el.getAnimations().filter((a) => {
      if (a.playState !== "running" && a.playState !== "pending") return false;
      const timing = a.effect && typeof a.effect.getComputedTiming === "function" ? a.effect.getComputedTiming() : null;
      return !timing || Number.isFinite(timing.endTime);
    });
    if (finite.length) { moving = true; break; }
  }
  for (let el = target; safeRoot && el; el = el.parentElement) {
    const cs = win.getComputedStyle(el);
    // 正在做**有限** transform 动画时才放行 transform（几何由 follow 循环跟住）；
    // 静态 / 无动画 / 无限旋转的 transform 仍按旧纪律回退原生（守卫有负对照）。
    const running = el.getAnimations
      ? el.getAnimations().filter((a) => a.playState === "running" || a.playState === "pending")
      : [];
    const transformMotion = running.some((a) => {
      const timing = a.effect && typeof a.effect.getComputedTiming === "function" ? a.effect.getComputedTiming() : null;
      if (timing && !Number.isFinite(timing.endTime)) return false;
      return a.transitionProperty === "transform"
        || (a.effect && typeof a.effect.getKeyframes === "function"
            && a.effect.getKeyframes().some((k) => k.transform !== undefined));
    });
    const ownNudge = nudged && el === target;
    if (Number(cs.opacity) < 1 || (cs.transform !== "none" && !transformMotion && !ownNudge) || cs.perspective !== "none"
      || cs.filter !== "none" || (cs.backdropFilter && cs.backdropFilter !== "none")
      || cs.isolation === "isolate" || cs.mixBlendMode !== "normal" || cs.contain !== "none"
      || (!ownNudge && /transform|filter|opacity|perspective|contain/.test(cs.willChange))
      // 根平移（哈气/抖动）同时作用于宿主与装饰叶，weSurfaceRefresh 会换算到叶本地坐标，
      // 因此根自身不算"静态 transform"；其余元素上的静态 transform 仍一律不安全。
      || [el === root ? "none" : cs.translate, cs.rotate, cs.scale].some(v => v && v !== "none")
      || el.closest('[role="dialog"], dialog, [aria-modal="true"]')) safeRoot = false;
    if (el !== target && (el.scrollTop || el.scrollLeft || /auto|scroll/.test(cs.overflow + cs.overflowX + cs.overflowY))) safeRoot = false;
    const clip = el.getBoundingClientRect();
    // 亚像素容差：`getBoundingClientRect()` 返回的是分数值，布局取整会让"贴合同一
    // 网格边缘"的两个盒子差出零点几像素。实测（DPR 1.25）宿主 AppFrame 右边缘 =
    // 1281.5999755859375、右栏面板右边缘 = 1281.6000366210938，相差 0.000061px；
    // 严格 `>` 于是把右栏判成"被祖先裁掉" ⇒ safeRoot 恒假 ⇒ 永不认领 ⇒ 右栏退回
    // `--we-panel-color` 实色（非全屏下玻璃丢失，且是确定性的、不会自愈）。
  // 视口边界那一条带 +1 的同款容差；裁剪这一条也要带。取 0.5 CSS px：
    // 真被裁掉半像素以上才判不安全，浮点/取整噪声一律放过。
    const CLIP_EPSILON = 0.5;
    if (el !== target && /hidden|clip/.test(cs.overflow + cs.overflowX + cs.overflowY)
      && (rect.left < clip.left - CLIP_EPSILON || rect.top < clip.top - CLIP_EPSILON
        || rect.right > clip.right + CLIP_EPSILON || rect.bottom > clip.bottom + CLIP_EPSILON)) safeRoot = false;
  }
  const pseudo = ["extra", "settings-window", "declared"].includes(id) ? win.getComputedStyle(target, "::before") : null;
  return {
    visible, safeRoot, nativeBlur, rect, radius: style.borderRadius, moving,
    safeLocal: style.position !== "static" && style.zIndex !== "auto" && Number(style.opacity) === 1
      && style.filter === "none" && style.transform === "none" && style.isolation !== "isolate",
    occupied: !!(pseudo && pseudo.content !== "none" && pseudo.content !== "normal"
      && !(owned && pseudo.content === '\"\"')),
    preserve: !!target.closest("[data-we-surface-preserve]"),
  };
}

/**
 * 从「在布局里且展开」的右栏面板中挑出**前景**那一份。
 * fullscreen 与 push 并存是宿主 fullscreen 模式的常态：fullscreen 是宿主明确声明的前景
 * dock 模式（glass-css 里有专门的抬升规则），优先认领它；没有 fullscreen 时才接受唯一
 * 一份 push。多份同模式同时展开 ⇒ 判不出前景，返回 null 保守退回原生。
 */
function weSurfaceRightFront(open) {
  if (!open.length) return null;
  const fullscreen = open.filter((panel) => panel.getAttribute("data-sidebar-right-panel") === "fullscreen");
  if (fullscreen.length === 1) return fullscreen[0];
  if (!fullscreen.length && open.length === 1) return open[0];
  return null;
}

/**
 * 动画 / 过渡事件是否与玻璃面相关（以事件 target 为锚）。
 * 相关 = target 与任一 record target（state.records 的键，含 disabled 面，不按 enabled 过滤）
 * 构成祖先/后代关系（target 是面的后代、target 就是面、面是 target 的祖先），
 * 或 target 落在装饰根（state.root / plate）子树内（装饰根自身动画也要刷新）。
 * 侧栏开合时宿主在 frame（面的祖先）上过渡 grid 列宽 ⇒ 算相关、立即一轮并进入 moving 跟随。
 * 其余宿主子树上的 hover / 淡入 / 脉冲一律忽略（空闲时不再被无关动画拉起刷新）。
 */
function weAnimationEventRelevant(state, target) {
  if (!target) return false;
  for (let el = target; el; el = el.parentElement) {
    if (state.records.has(el) || el === state.root) return true;
  }
  for (const surface of state.records.keys()) {
    for (let el = surface.parentElement; el; el = el.parentElement) if (el === target) return true;
  }
  return false;
}

function weSurfaceCandidates(state) {
  const entries = new Map(), doc = state.doc;
  const add = (target, id, enabled) => {
    if (!entries.has(target) && !weSurfaceOwnNode(target)) entries.set(target, { target, id, enabled });
  };
  const left = doc.querySelectorAll('div:has(> [data-slot="sidebar"])');
  // 唯一宿主区域才可认领；双侧栏/嵌套未知布局不猜测。
  for (const target of left) add(target, "left-sidebar", left.length === 1 && state.selection.leftSidebarGlass === true);
  const right = doc.querySelectorAll("[data-sidebar-right-panel]");
  // ⚠️ 宿主会为**每个被保留的会话**各渲染一份右栏面板（ui-sidebar-right 的 RightbarRoot
  //    按 useViews() 逐会话挂一份 SidebarPanel，非当前会话那份由 `.session[hidden]` 包住），
  //    所以 DOM 里常年有多份 [data-sidebar-right-panel]，但**真正参与布局的只有当前会话那份**。
  //    旧判据数的是 NodeList 长度 ⇒ 用户只要开过第二个会话的右栏，接管资格就永远为假，
  //    右侧栏整块退回原生不透明底（"我的右侧侧边栏玻璃效果被改没了"）。
  //    判据改成"在布局里的面板中，**展开的**恰好一份"：hidden 子树的兄弟不参与，
  //    可见但未展开的其他面板（fullscreen/push 或旧会话残留）也不否定当前展开的那份。
  // **不要用 getClientRects() 判"是否在布局里"** —— 每个面板一次全文档强制重排，
  // 52k 节点 DOM 实测 0.6–0.9s（回到前台时一轮里跑 4–6 次 ⇒ 整页冻 2s+）。
  // 宿主对"真正展开"的那份打 data-sidebar-right-open，保留的旧会话整棵在 [hidden] 里；
  // 两条都是 O(1) 的属性/树判据，不触发布局。收起但仍可见的面板本来就不在 rightOpen 里。
  const rightLive = [...right].filter((panel) => !panel.closest("[hidden]"));
  const rightOpen = rightLive.filter((panel) => panel.hasAttribute("data-sidebar-right-open"));
  // fullscreen 与 push **可能同时展开**（宿主在 fullscreen 下保留 push 面板，两份都带
  // open）⇒ 旧判据「恰好一份」直接落空，fullscreen 面板一块玻璃都拿不到（plate/runtime 都
  // 不生成）。改成「从展开的面板里挑出前景那一份」：fullscreen 优先，其次唯一 push；多份同
  // 模式展开仍判不出前景 ⇒ 保守退回原生。认领后 CSS 侧的 [data-we-surface-runtime=
  // right-sidebar] 规则照旧按被认领的那份生效。
  const rightFront = weSurfaceRightFront(rightOpen);
  for (const target of right) {
    add(target, "right-sidebar", target === rightFront && state.selection.sidebarGlass === true);
  }
  for (const target of doc.querySelectorAll('[role="dialog"]:has([data-slot="settings.section"])')) {
    add(target, "settings-window", doc.body.hasAttribute("data-we-glass-window"));
    // 这是**宿主自己的**对话框，不是第三方浮层 ⇒ 浮层实底底板规则必须让路。
    // 用独立标记而不是 data-we-surface-runtime：后者在「保留原生」档会被摘掉
    // （见 WE_HOST_FLOATER_MARKER 处的说明），而这条排除在全部档位下都要成立。
    // 值已经是对的就不再 setAttribute —— 重复写同一个属性同样会让样式失效，
    // 而这段在几何读相之前（每轮都会跑到）。
    if (target.getAttribute(WE_HOST_FLOATER_MARKER) !== "settings-window") target.setAttribute(WE_HOST_FLOATER_MARKER, "settings-window");
  }
  for (const target of doc.querySelectorAll('[data-we-surface="v1"]')) add(target, "declared", true);
  // ⚠️ 阅读文件页（`[data-document-preview]`，宿主 dsh-client-ui-sidebar-documentpreview 的
  // TextPreview 根节点）也是**内容面**：它必须在这一组里 ⇒ 否则「内容面透明度 / 内容面底色」
  // 在那一页不生效（用户以为设置被删了）。
  // 与上面同一条纪律：只认在布局里的面板，hidden 子树里保留的旧会话不参与。
  for (const panel of rightLive) {
    if (!panel.hasAttribute("data-sidebar-right-open")) continue;
    for (const target of panel.querySelectorAll(".cm-editor,.xterm,[data-document-preview]"))
      add(target, "content", state.selection.sidebarGlass === true);
  }
  for (const selector of state.selectors) {
    for (const target of doc.querySelectorAll(selector)) {
      if (entries.size >= 32) break;
      if (target !== doc.body && target !== doc.documentElement) add(target, "extra", true);
    }
  }
  return entries;
}

/**
 * 候选面集合与当前记录是否完全一致（只看 target / id / enabled，**不读几何**）。
 * 回到可见后的"验证轮"用它决定能不能整轮跳过：集合没变 ⇒ 上一轮的结论仍然成立。
 */
function weSurfaceSameCandidates(state) {
  let entries;
  try { entries = weSurfaceCandidates(state); } catch { return false; }
  if (entries.size !== state.records.size) return false;
  for (const [target, entry] of entries) {
    const record = state.records.get(target);
    if (!record || record.id !== entry.id || record.enabled !== entry.enabled) return false;
  }
  return true;
}

function weSurfaceLayouts(record) {
  for (const [node, before] of record.layouts || []) {
    if (node.getAttribute("data-we-layout-runtime") === record.id) {
      if (before === null) node.removeAttribute("data-we-layout-runtime");
      else node.setAttribute("data-we-layout-runtime", before);
    }
  }
  record.layouts = new Map();
  const selector = record.id === "settings-window" ? '[data-slot="settings.section"]' : '[data-we-surface-layout]';
  for (const node of record.target.querySelectorAll(selector)) {
    if (node.closest('[data-we-surface-preserve]')) continue;
    const owner = node.closest('[data-we-surface="v1"]');
    if (record.id === "declared" ? owner !== record.target : owner !== null) continue;
    const before = node.getAttribute("data-we-layout-runtime");
    if (before !== null) continue;
    record.layouts.set(node, before);
    node.setAttribute("data-we-layout-runtime", record.id);
  }
}

function weSurfaceModalState(state) {
  const blocked = [...state.doc.querySelectorAll('[aria-modal="true"],dialog[open],[role="alertdialog"]')].some(node => {
    if (node.closest('.we-picker__modal,.we-preset-intro,[data-we-owned-modal]')) return false;
    const style = state.win.getComputedStyle(node), rect = node.getBoundingClientRect();
    return style.display !== "none" && style.visibility === "visible" && Number(style.opacity) > 0 && rect.width > 0 && rect.height > 0;
  });
  const body = state.doc.body;
  if (blocked && !body.hasAttribute("data-we-modal-blocked")) { body.setAttribute("data-we-modal-blocked", ""); state.modalOwned = true; }
  if (!blocked && state.modalOwned) { body.removeAttribute("data-we-modal-blocked"); state.modalOwned = false; }
}

function weSurfaceRefresh(state, opts) {
  if (state !== weSurfaceRuntime || state.doc.hidden) return;
  if (!state.doc.body.hasAttribute("data-we-glass-page")) { disposeGlassSurfaces(); return; }
  // 回到可见后的那一轮先看隐藏期间页面到底变没变。干净 ⇒ 装饰根、标记、底板
  // 都还在原位（隐藏时不再拆），这一轮无事可做：**不读几何、不写 DOM**，因此不会触发
  // 那次 0.6–0.8s 的全文档布局。变脏（隐藏期间真被改过 / 窗口尺寸变了）才走完整一轮。
  // 「隐藏前还没来得及跑完的变更」只做一次**结构核对**（候选面集合，不读几何）：
  // 集合没变就跳过，变了才实测 —— 这一路覆盖"改完立刻切走"的时序。
  // `lastRefreshAt` 是「这个 runtime 至少完整跑过一轮」的证据。没有它时跳过
  // 会把「首次加载就在隐藏标签页、从未装饰过」当成干净状态 ⇒ 回到可见后一个面都没有。
  // `resumeForce` 是隐藏瞬间还没跑完的**结构**变更（geomDirty），它可能只改尺寸、不改
  // 候选面集合，不能降级成候选集核对。
  if (opts && opts.resume && !state.geomDirty && !state.resumeForce && state.lastRefreshAt) {
    if (!state.needsVerify || weSurfaceSameCandidates(state)) {
      state.needsVerify = false;
      state.dirty = false;
      state.resumeSkipped = (state.resumeSkipped || 0) + 1;
      return;
    }
  }
  if (opts && opts.resume) state.resumeFull = (state.resumeFull || 0) + 1;
  state.needsVerify = false;
  // 装饰根可能被另一份模块实例的 prune/清理摘掉；记录表里的 plate 还会指向断开的
  // 旧节点，必须把 root+plate 一起作废，下面才会重建（marker 保留即可重新挂）。
  if (state.root && !state.root.isConnected) {
    state.root = null;
    for (const record of state.records.values()) record.plate = null;
  }
  weSurfaceModalState(state);
  const entries = weSurfaceCandidates(state), win = state.win;
  for (const [target, record] of state.records) {
    if (!entries.has(target)) { weSurfaceUnmark(record); state.records.delete(target); }
  }
  // ── 读/写分相 ───────────────────────────────────────────────────────────
  // `weSurfaceGeometry` 每轮要沿祖先链做 getComputedStyle + 对目标 getBoundingClientRect；
  // 原来紧跟着在同一个循环里写 marker / plate 样式 ⇒ 下一轮读又被自己的写强制布局。
  // trace启动期 6 次 sync 的几何测量全是这种「读—写—读」抖动。
  // 先把失配记录摘掉、把所有 target 的几何一次读完（本段不做任何 DOM 写），
  // 写完的循环再统一写 —— 读阶段不会被自己的写打断。
  for (const [target, entry] of entries) {
    const record = state.records.get(target);
    if (record && record.id !== entry.id) { weSurfaceUnmark(record); state.records.delete(target); }
  }
  const factsByTarget = new Map();
  for (const [target, entry] of entries) {
    let record = state.records.get(target);
    if (!record) {
      record = { ...entry, before: target.getAttribute(WE_SURFACE_MARKER), marked: false, plate: null };
      state.records.set(target, record);
    }
    // 未启用的面（多会话保留的隐藏右栏、非当前侧栏等）：resolver 第一条就回 native，
    // 不必量几何。weSurfaceGeometry 要沿祖先链做 getComputedStyle + getBoundingClientRect
    // + getAnimations，成本随「保留的会话数」线性增长 —— 这些面每轮都在付却什么都不影响。
    if (!entry.enabled) {
      factsByTarget.set(target, { enabled: false, preserve: false });
      continue;
    }
    factsByTarget.set(target, weSurfaceGeometry(target, entry.id, record.marked));
  }
  const observed = new Set();
  let moving = false;
  // 根叶的矩形每轮只读一次。不要在**逐面写 plate 样式的循环里**读
  // getBoundingClientRect —— 上一面的写会把下一面的读逼成一次全文档重排（读-写-读抖动）。
  // 根叶是固定整页节点，几何只在 resize / 页面滚动时变；缓存到本轮结束即可。
  let rootOrigin = state.root ? state.root.getBoundingClientRect() : null;
  for (const [target, entry] of entries) {
    const record = state.records.get(target);
    const facts = factsByTarget.get(target);
    if (facts.moving) moving = true;
    facts.enabled = entry.enabled;
    facts.software = state.doc.body.hasAttribute("data-we-glass-fallback")
      || !(win.CSS && (win.CSS.supports("backdrop-filter", "blur(1px)") || win.CSS.supports("-webkit-backdrop-filter", "blur(1px)")));
    const resolved = record.before !== null && !record.marked ? { mode: "native", reason: "foreign-owner" }
      : weResolveSurface(entry.id, state.selection, facts);
    Object.assign(record, resolved);
    if (resolved.mode === "native") {
      weSurfaceUnmark(record);
      // 显式声明过的额外面若只能退回原生，至少要可读 —— 打实底锚点让 CSS 补底。
      if (entry.id === "extra") weSurfaceSolid(record);
      // 左栏：几何不安全 ⇒ 玻璃画不出来，但这一列仍然可见 ⇒ 补近不透明可读底（沿用既有政策）。
      // 其余 native 理由（hidden / disabled / native-blur / carrier-busy / policy-native）
      // 各有自己的归宿，不能统一刷底色。
      if (entry.id === "left-sidebar" && resolved.reason === "unsafe-root-geometry") weSurfaceLeftSolid(record);
    } else {
      weSurfaceUnsolid(record);
      weSurfaceLeftUnsolid(record);
      // 标记值跟走 resolver（t9-001）：软渲档把 extra 面标记从 "extra" 切到
      // "extra-fallback"，解除时切回；weSurfaceUnmark 按 record.markValue 判摘。
      // 不跟走时软渲专属 CSS 规则（:where([data-we-surface-runtime="extra-fallback"])）
      // 永不匹配，无霜不透明可读底色落空。
      const markValue = resolved.mode === "extra-fallback" ? "extra-fallback" : entry.id;
      if (!record.marked) {
        target.setAttribute(WE_SURFACE_MARKER, markValue);
        record.markValue = markValue;
        record.marked = true;
      } else if (target.getAttribute(WE_SURFACE_MARKER) !== markValue) {
        target.setAttribute(WE_SURFACE_MARKER, markValue);
        record.markValue = markValue;
      }
      if (entry.id === "settings-window" || entry.id === "declared") weSurfaceLayouts(record);
      // extra/extra-fallback 只借用目标原生定位/层叠上下文的 ::before，不建 plate
      // （契约：不为其制造上下文/节点；plate 属于页面区域根叶形态）。
      if (resolved.mode !== "local" && resolved.mode !== "content" && entry.id !== "extra") {
        if (!state.root) {
          state.root = state.doc.createElement("div");
          state.root.setAttribute("data-we-surface-root", "v1");
          state.root.setAttribute("aria-hidden", "true");
          state.root.setAttribute("inert", "");
          state.doc.body.appendChild(state.root);
        }
        if (!record.plate) {
          record.plate = state.doc.createElement("div");
          record.plate.setAttribute("data-we-surface-plate", entry.id);
          state.root.appendChild(record.plate);
        }
        const r = facts.rect;
        if (!rootOrigin) rootOrigin = state.root.getBoundingClientRect();
        const origin = rootOrigin;
        // 共同根平移已经作用于装饰叶，viewport 测量须换算到该叶的本地坐标。
        // 只维护几何属性；cssText 会清掉联动持有的 clip-path，造成展开中漏底。
        const geometry = { left: (r.left - origin.left) + "px", top: (r.top - origin.top) + "px",
          width: r.width + "px", height: r.height + "px", borderRadius: facts.radius };
        for (const [name, value] of Object.entries(geometry)) {
          if (record.plate.style[name] !== value) record.plate.style[name] = value;
        }
      }
    }
    for (let el = target; el; el = el.parentElement) observed.add(el);
  }
  for (const el of state.observed) if (!observed.has(el)) state.resize.unobserve(el);
  for (const el of observed) if (!state.observed.has(el)) state.resize.observe(el);
  state.observed = observed;
  if (state.root && !state.root.children.length) { state.root.remove(); state.root = null; }
  // ── 动画跟随（宿主开合侧栏时的 grid-template-columns 过渡）──────────────────
  // 过渡期间目标的 border-box 尺寸可能不变、只是位置在动（右栏贴着右边缘，
  // 轨道加宽时它整体平移）⇒ ResizeObserver 不会触发。既然已经决定"有限动画期间
  // 继续接管"，就必须逐帧重算载体矩形，否则底板会停在动画开始时的位置。
  // ⚠️ 只在真有 running/pending 的**有限**动画时才续帧；静止后立即停（守卫
  //    「静止不持续安排帧扫描」有断言），并有 MAX_FOLLOW_FRAMES 兜底防死循环。
  state.moving = moving;
  // 本轮 refresh 的完成时刻（P2 的合并窗口 / P3 的大页面节流都读它）。
  state.lastRefreshAt = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  // 本轮已经实测过 ⇒ 脏标记清零，同时把节点数记下来（schedule 的大 DOM 判据读它，
  // 不再每次调度都走一遍 getElementsByTagName("*")）。
  state.dirty = false;
  state.geomDirty = false;
  state.resumeForce = false;
  // 静态 DOM 桩（守卫/兼容 harness）不一定实现 getElementsByTagName ⇒ 拿不到就记 0，
  // 判据退回"不是超大 DOM"，且不抛错。
  state.nodeCount = typeof state.doc.getElementsByTagName === "function"
    ? state.doc.getElementsByTagName("*").length : 0;
  if (moving && state.followFrames < 600) {
    state.followFrames += 1;
    state.schedule();
  } else {
    state.followFrames = 0;
  }
  // 每次 refresh 都收口：旧实例/旧轮次留下的根与 plate 一律只留当前 state.root
  // 那一份。多层同几何 plate 的 backdrop-filter 会叠加 saturate/brightness/contrast，
  // 观感就是“右栏对应位置壁纸对比度/饱和度异常”。
  pruneGlassSurfaces();
}

/** 只保留当前 state.root 及其 plate；顺手清掉上一版微推泄漏的、没有 data-we-nudge
 *  归属的 translateZ(0)+will-change 内联样式（否则 safeRoot 会被永远判死）。 */
function pruneGlassSurfaces() {
  if (typeof document === "undefined" || !document.body) return;
  // keep 必须取**页面级登记**里的 owner：HMR/行重挂后的旧实例也被调用方（探测/微推）
  // 调进 prune，它的模块变量 weSurfaceRuntime 可能是 null；若按模块变量算 keep，
  // 旧实例会把当前实例的装饰根当孤儿删掉，留下“有 marker 但没有 plate”的纯色右栏。
  const shared = document[WE_SURFACE_RUNTIME_KEY];
  const owner = shared && shared.doc === document ? shared : weSurfaceRuntime;
  const keep = owner && owner.root && owner.root.isConnected ? owner.root : null;
  for (const node of document.querySelectorAll("[data-we-surface-root]")) {
    if (node !== keep) node.remove();
  }
  for (const plate of document.querySelectorAll("[data-we-surface-plate]")) {
    if (keep === null || !keep.contains(plate)) plate.remove();
  }
  for (const el of document.querySelectorAll("[data-sidebar-right-panel]")) {
    if (el.hasAttribute("data-we-nudge")) continue;
    const style = el.style;
    if (/^translateZ\(0(?:px)?\)$/i.test(style.transform) && style.willChange === "transform") {
      style.removeProperty("transform");
      style.removeProperty("will-change");
    }
  }
}

/**
 * 只挑出**影响表面解析结果**的那几个输入。
 * 其余设置（颜色 / 模糊 / 透明度 / 滑杆）只改 CSS 变量，不改变哪块面被认领、用哪一档，
 * 因此 emit 链上重复推同样的表面输入时，闸内那一轮可以整轮跳过（连几何都不读）。
 */
function weSurfaceSignature(selection) {
  const s = selection || {};
  return JSON.stringify([s.glassSurfacePolicy || null, s.sidebarGlass === true,
    s.leftSidebarGlass === true, s.extraGlassSelectors || ""]);
}

/** 清掉闸的两种定时器（状态对象复用 / 卸载 / 隐藏时都要清，否则会跑死轮）。 */
function clearGateTimers(state) {
  if (!state) return;
  try { if (state.gateTimer) state.win.clearTimeout(state.gateTimer); } catch { /* ignore */ }
  try {
    if (state.idleHandle && typeof state.win.cancelIdleCallback === "function") state.win.cancelIdleCallback(state.idleHandle);
  } catch { /* ignore */ }
  state.gateTimer = 0; state.idleHandle = 0;
}

function syncGlassSurfacesCore(selection) {
  if (typeof document === "undefined" || !document.body || !document.defaultView) return;
  const win = document.defaultView;
  // 缺少可验证的几何能力就保留原生，不走定时轮询。
  if (!win.ResizeObserver || !win.MutationObserver || !win.requestAnimationFrame) return;
  if (!document.body.hasAttribute("data-we-glass-page")) { disposeGlassSurfaces(); return; }
  pruneGlassSurfaces();
  // 同一页面可能因为 HMR / 行重挂而出现**多份本模块实例**：每份都有自己的
  // weSurfaceRuntime。仅靠模块内变量清不掉其他实例的根，backdrop-filter 会一层层
  // 叠加（实测 9 个同几何右栏 plate ⇒ 饱和度/对比度爆表）。共享 document 上的
  // 运行时登记 + 每轮 prune 是跨实例的唯一收口。
  const shared = document[WE_SURFACE_RUNTIME_KEY];
  if (shared !== undefined && shared !== weSurfaceRuntime) {
    if (shared && shared.doc === document) {
      try { disposeSurfaceState(shared); } catch { /* 下一轮 prune 兜底 */ }
    } else {
      try { delete document[WE_SURFACE_RUNTIME_KEY]; } catch { /* ignore */ }
    }
  }
  let state = weSurfaceRuntime;
  if (state && state.doc !== document) { disposeGlassSurfaces(); state = null; }
  if (!state) {
    // 行级开关不会重载页面：上个实例/上一轮状态若留下装饰根或运行标记，先清掉，
    // 否则新一轮会叠出第二层 backdrop-filter 底板（右栏最明显，刷新才恢复）。
    for (const node of document.querySelectorAll('[data-we-surface-root]')) node.remove();
    for (const node of document.querySelectorAll('[data-we-surface-runtime]')) node.removeAttribute('data-we-surface-runtime');
    for (const node of document.querySelectorAll('[data-we-host-dialog]')) node.removeAttribute('data-we-host-dialog');
    for (const node of document.querySelectorAll('[data-we-solid-base]')) node.removeAttribute('data-we-solid-base');
    for (const node of document.querySelectorAll('[data-we-left-sidebar-solid]')) node.removeAttribute('data-we-left-sidebar-solid');
    for (const node of document.querySelectorAll('[data-we-layout-runtime]')) node.removeAttribute('data-we-layout-runtime');
    state = { doc: document, win, selection, selectors: [], records: new Map(), observed: new Set(), root: null,
      frame: null, timer: 0, cosmeticTimer: 0, scrollTimer: 0, animationTimer: 0, gateTimer: 0, idleHandle: 0,
      lastAnimationScheduleAt: Number.NEGATIVE_INFINITY, gateDone: false, dirty: false,
      geomDirty: false, needsVerify: false, resumeForce: false, resumeSkipped: 0,
      nodeCount: 0, viewport: null, surfaceSignature: "", lastRefreshAt: 0, visibleAt: 0,
      moving: false, followFrames: 0, listeners: [] };
    weSurfaceRuntime = state;
    try { document[WE_SURFACE_RUNTIME_KEY] = state; } catch { /* ignore */ }
    const nowMs = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
    const clearGate = () => {
      if (state.gateTimer) { win.clearTimeout(state.gateTimer); state.gateTimer = 0; }
      if (state.idleHandle) {
        try { if (typeof win.cancelIdleCallback === "function") win.cancelIdleCallback(state.idleHandle); } catch { /* ignore */ }
        state.idleHandle = 0;
      }
    };
    // 闸内**唯一**的那一轮。延后到空闲跑（最迟 WE_VISIBLE_IDLE_MS）；
    // requestIdleCallback 在没有渲染机会时不保证触发，所以再加一个窗口结束时的兜底定时器
    // —— 两个入口靠 clearGate + gateDone 保证只真正开跑一次。
    state.scheduleGatedRound = () => {
      if (state !== weSurfaceRuntime || state.doc.hidden) return;
      if (state.frame !== null || state.timer || state.gateTimer || state.gateDone) return;
      const run = () => {
        clearGate();
        if (state !== weSurfaceRuntime || state.doc.hidden) { state.gateDone = true; return; }
        state.frame = win.requestAnimationFrame(() => {
          state.frame = null;
          state.gateDone = true;
          weSurfaceRefresh(state, { resume: true });
        });
      };
      if (typeof win.requestIdleCallback === "function") state.idleHandle = win.requestIdleCallback(run, { timeout: WE_VISIBLE_IDLE_MS });
      state.gateTimer = win.setTimeout(run, WE_VISIBLE_GATE_MS);
    };
    // 闸内那一轮已经跑过、之后又来了新变更 ⇒ 窗口结束时补**一轮**普通刷新（不叠加更多）。
    state.scheduleTrailingRound = () => {
      if (state !== weSurfaceRuntime || state.doc.hidden || state.timer || state.frame !== null) return;
      const wait = Math.max(16, WE_VISIBLE_GATE_MS - (nowMs() - state.visibleAt));
      state.timer = win.setTimeout(() => { state.timer = 0; state.schedule(); }, wait);
    };
    // 回到可见的"早到"入口。第一个渲染步里 ResizeObserver / 滚动 / mutation 的回调
    // 可能**早于** visibilitychange 事件到达（实测：RO 先回调 ⇒ 触发一次未受闸的同步刷新，
    // 单次 625ms）。所以用 doc.hidden + suspended 判"刚回来"，不等事件。
    state.noteVisible = () => {
      if (state.doc.hidden) { state.suspended = true; return false; }
      if (!state.suspended) return false;
      state.suspended = false;
      state.visibleAt = nowMs();
      state.gateDone = false;
      // 隐藏期间窗口尺寸变了（拖动 / 分屏 / 系统缩放）⇒ 缓存几何作废，闸内那一轮必须实测。
      if (state.viewport && (state.viewport.w !== win.innerWidth || state.viewport.h !== win.innerHeight)) {
        state.dirty = true;
        state.geomDirty = true;
      }
      state.scheduleGatedRound();
      return true;
    };
    state.schedule = () => {
      if (state !== weSurfaceRuntime || state.doc.hidden || state.frame !== null || state.timer) return;
      state.noteVisible();
      const now = nowMs();
      // 回到可见后的单轮闸。若 visibilitychange / resize 回调 /
      // ResizeObserver / mutation 各自排一整轮，每轮都要为上一轮的写补一次全文档布局
      // （52k 节点 0.6–0.78s）⇒ 3–4 轮叠出 1.5–3.5s 冻结。所以它们并到同一轮，
      // 而这一轮延后到空闲执行，第一帧不做同步几何测量。
      if (state.visibleAt && now - state.visibleAt < WE_VISIBLE_GATE_MS) {
        if (state.gateDone) state.scheduleTrailingRound();
        else state.scheduleGatedRound();
        return;
      }
      // 超大 DOM（>20k 节点）静止时，单次 refresh 本身就要几百 ms。把两次刷新的
      // 间隔压到 ≥300ms（多余的调用并进同一个定时器），动画跟随与用户操作路径不受影响。
      // 节点数用上一轮算好的 state.nodeCount —— 不要在每次 schedule 都重算
      // getElementsByTagName("*")，在 52k 节点上本身就是笔可观的同步开销。
      const huge = !state.moving && state.nodeCount > 20000;
      if (huge && state.lastRefreshAt && now - state.lastRefreshAt < 300) {
        state.timer = win.setTimeout(() => { state.timer = 0; state.schedule(); }, Math.max(16, 300 - (now - state.lastRefreshAt)));
        return;
      }
      state.frame = win.requestAnimationFrame(() => { state.frame = null; weSurfaceRefresh(state); });
    };
    // 动画 / 过渡事件入口：先按相关性过滤（见 weAnimationEventRelevant），再做 500ms 合并。
    // 无关宿主元素（hover / 淡入 / 脉冲）的动画事件直接忽略 ⇒ 空闲刷新 0 次；
    // 首轮前还没有任何面与装饰根（records 空且无 root）时也跳过，避免空刷新。
    // · 相关、窗口外（含首次）⇒ 立即走 schedule()：下一帧 refresh 能读到 getAnimations 的
    //   running，进而进入 moving 逐帧跟随（侧栏开合等实时效果不降级）。
    // · 相关、窗口内重复 ⇒ 不逐个排轮，只留一个尾随定时器；到窗口结束合并补一轮，
    //   并把它作为下一个窗口的起点（相关事件风暴最多 2 轮/秒）。
    // 单个孤立相关事件没有窗口内重复 ⇒ 不会多出尾随刷新；跟随循环的续帧走 schedule()，不经过这里。
    state.scheduleAnimation = (event) => {
      if (state !== weSurfaceRuntime || state.doc.hidden) return;
      if (state.records.size === 0 && !state.root) return;
      if (!weAnimationEventRelevant(state, event && event.target)) return;
      const now = nowMs();
      const since = now - state.lastAnimationScheduleAt;
      if (since < WE_ANIMATION_COALESCE_MS) {
        if (state.animationTimer) return;
        state.animationTimer = win.setTimeout(() => {
          state.animationTimer = 0;
          if (state !== weSurfaceRuntime || state.doc.hidden) return;
          state.lastAnimationScheduleAt = nowMs();
          state.schedule();
        }, WE_ANIMATION_COALESCE_MS - since);
        return;
      }
      state.lastAnimationScheduleAt = now;
      state.schedule();
    };
    // 只有**真的改了几何/结构**的入口才记脏（resize / 滚动 / 观察者 / mutation）。
    // 动画起落只是"可能要跟帧"的信号，不记脏 —— 否则回到可见后页面里随便一个 CSS 过渡
    // 起落都会把闸内那一轮从"跳过"变成一次 0.6–0.8s 的全文档布局（实测就是这么回退的）。
    state.markDirtyAndSchedule = () => { state.dirty = true; state.geomDirty = true; state.schedule(); };
    state.resize = new win.ResizeObserver(() => { state.dirty = true; state.geomDirty = true; state.schedule(); });
    state.mutations = new win.MutationObserver(changes => {
      const selectors = ['div:has(> [data-slot="sidebar"])', '[data-sidebar-right-panel]', '[data-we-surface]', '[data-we-surface-layout]', '[data-we-surface-root]', '[data-slot="settings.section"]', '[role="dialog"]', '[aria-modal]', 'dialog', '[role="alertdialog"]', '.cm-editor', '.xterm', ...state.selectors].join(",");
      // 装饰根即使是本插件节点也要能触发刷新：另一份模块实例刚插进来的孤儿根
      // 必须被 prune 掉，否则多层 backdrop-filter 会叠加成“滤镜爆表”。
      const relevant = node => node && node.nodeType === 1
        && (node.matches('[data-we-surface-root]') || (!weSurfaceOwnNode(node)
          && (node.matches(selectors) || node.querySelector(selectors))));
      // 流式输出会持续改 class/style。这些"化妆"变更 300ms 去抖，避免每帧排一次
      // 全量 refresh；结构变更（增删节点 / 宿主锚点属性 / 记录目标本身）仍然立即排。
      let hit = false, cosmetic = true;
      for (const change of changes) {
        if (weSurfaceOwnNode(change.target)) continue;
        if (change.type === "childList") {
          if ([...change.addedNodes, ...change.removedNodes].some(relevant)) { hit = true; cosmetic = false; break; }
          continue;
        }
        // body / documentElement 的 style 变更多数是本插件自己写 CSS 变量（applyGlass 每次
        // emit 全量重写）。它们不改变表面归属或几何，按化妆变更 300ms 去抖；否则每次 emit
        // 都会「同步测一遍 + observer 再排一遍」，第二遍纯属自激。
        const bodyStyleOnly = change.attributeName === "style"
          && (change.target === state.doc.body || change.target === state.doc.documentElement);
        const structural = !bodyStyleOnly && (change.target === state.doc.body || change.target === state.doc.documentElement
          || change.attributeName === "data-we-surface-preserve" || change.attributeName === "data-we-surface-layout"
          || [...state.records.keys()].some(el => el === change.target || change.target.contains(el))
          || change.target.matches(selectors));
        if (structural) { hit = true; cosmetic = false; break; }
        if (change.attributeName === "class" || change.attributeName === "style") hit = true;
      }
      if (!hit) return;
      // 无论结构还是化妆变更都先把 runtime 记脏：闸内那一轮要靠它判断"隐藏期间到底变没变"。
      // 但只有结构变更才算"几何真相可能变了"（geomDirty）—— class/style 的化妆变更只影响外观，
      // 观察到它的那一轮里可以先用候选面集合核对、不重测几何（否则每次切回都要付一次全量布局）。
      state.dirty = true;
      if (!cosmetic) state.geomDirty = true;
      if (state.doc.hidden) state.mutationsWhileHidden = (state.mutationsWhileHidden || 0) + 1;
      if (cosmetic) {
        if (!state.cosmeticTimer) {
          state.cosmeticTimer = win.setTimeout(() => { state.cosmeticTimer = 0; state.schedule(); }, 300);
        }
        return;
      }
      state.schedule();
    });
    state.mutations.observe(document.documentElement, { subtree: true, childList: true, attributes: true,
      attributeFilter: ["class", "style", "hidden", "open", "data-sidebar-right-open", "data-sidebar-right-panel",
        "data-we-surface", "data-we-surface-layout", "data-we-surface-preserve", "role", "aria-modal", "data-we-glass-window", "data-we-glass-page", "data-we-glass-fallback", "data-ds-dark-theme", "data-dsh-skin"] });
    const listen = (target, name, callback, options) => {
      target.addEventListener(name, callback, options); state.listeners.push(() => target.removeEventListener(name, callback, options));
    };
    // resize / scroll 是几何真相变了 ⇒ 记脏（闸内那一轮必须实测）；
    // transition / animation 的起落只是"有限动画在跑"的信号 ⇒ 只排帧，不记脏。
    // scroll 单独走 trailing 节流：window capture 会收到**所有**滚动容器（对话流、代码块、
    // 右栏列表）。内层滚动通常不改变固定面板的几何，而 refresh 要跑整文档 :has + 逐面几何；
    // 逐帧刷新会让长对话滚动持续掉帧。150ms 的尾随节流已经远快于肉眼可感的错位。
    listen(win, "resize", state.markDirtyAndSchedule, { capture: true, passive: true });
    listen(win, "scroll", () => {
      state.dirty = true;
      state.geomDirty = true;
      if (state.scrollTimer) return;
      state.scrollTimer = win.setTimeout(() => {
        state.scrollTimer = 0;
        state.schedule();
      }, 150);
    }, { capture: true, passive: true });
    for (const event of ["transitionrun", "transitionend", "animationstart", "animationend"])
      listen(win, event, state.scheduleAnimation, { capture: true, passive: true });
    listen(document, "visibilitychange", () => {
      if (document.hidden) {
        if (state.frame !== null) win.cancelAnimationFrame(state.frame);
        state.frame = null;
        if (state.timer) { win.clearTimeout(state.timer); state.timer = 0; }
        if (state.cosmeticTimer) { win.clearTimeout(state.cosmeticTimer); state.cosmeticTimer = 0; }
        if (state.scrollTimer) { win.clearTimeout(state.scrollTimer); state.scrollTimer = 0; }
        if (state.animationTimer) { win.clearTimeout(state.animationTimer); state.animationTimer = 0; }
        state.lastAnimationScheduleAt = Number.NEGATIVE_INFINITY;
        clearGate();
        state.gateDone = false;
        // 隐藏时**不再拆装饰根、不摘标记、不断开 ResizeObserver**。
        // 不要在这里摘掉 18 个面的标记并 remove() 装饰根 —— 这些 DOM 改动让布局变脏，
        // 回到前台的第一笔几何读必须为整份 52k 节点的文档补一次布局（0.6–0.78s/轮）。
        // 保留原状 ⇒ 回到前台这一帧只做合成、零布局；隐藏期间本来就不渲染，
        // 留着这些节点不产生 GPU 开销。真正需要重测时由闸内那一轮兜底。
        // 隐藏前还没跑完的变更 ⇒ 回到前台时先做结构核对（见 weSurfaceRefresh 的 resume 分支）。
        state.needsVerify = state.dirty;
        state.resumeForce = state.geomDirty;
        state.dirty = false;
        state.geomDirty = false;
        state.viewport = { w: win.innerWidth, h: win.innerHeight };
        state.suspended = true;
      } else {
        state.suspended = true; // 先置起，让 noteVisible 走"刚回来"分支（事件可能已晚于观察者回调）
        state.noteVisible();
      }
    });
  }
  state.selection = selection || {};
  const nextSignature = weSurfaceSignature(state.selection);
  // 隐藏期间表面输入变了（策略 / 侧栏开关 / 额外选择器）。这些输入不进候选面
  // 集合，只做候选集核对会把变化当成"干净"跳过；这里直接记脏，恢复时跑完整一轮。
  if (state.doc.hidden && nextSignature !== state.surfaceSignature) {
    state.dirty = true;
    state.geomDirty = true;
  }
  state.surfaceSignature = nextSignature;
  const list = typeof sanitizeExtraGlassSelectors === "function" ? sanitizeExtraGlassSelectors(state.selection.extraGlassSelectors) : "";
  state.selectors = (list ? list.split(", ") : []).filter(selector => {
    try { document.querySelector(selector); return true; } catch { return false; }
  });
  if (state.frame !== null) { win.cancelAnimationFrame(state.frame); state.frame = null; }
  if (state.timer) { win.clearTimeout(state.timer); state.timer = 0; }
  if (state.cosmeticTimer) { win.clearTimeout(state.cosmeticTimer); state.cosmeticTimer = 0; }
  if (state.scrollTimer) { win.clearTimeout(state.scrollTimer); state.scrollTimer = 0; }
  if (state.animationTimer) { win.clearTimeout(state.animationTimer); state.animationTimer = 0; }
  clearGateTimers(state);
  weSurfaceRefresh(state);
}

function disposeGlassSurfaces() {
  const state = weSurfaceRuntime;
  if (state) {
    weSurfaceRuntime = null;
    disposeSurfaceState(state);
  }
  // state 缺失也要兜底扫一遍：HMR/行重挂可能留下另一份实例的根与标记，
  // 不扫掉就会在下次启用时叠成多层滤镜。
  if (typeof document !== "undefined" && document.body) {
    for (const node of document.querySelectorAll("[data-we-surface-root]")) node.remove();
    for (const node of document.querySelectorAll(`[${WE_SURFACE_MARKER}]`)) node.removeAttribute(WE_SURFACE_MARKER);
    for (const node of document.querySelectorAll(`[${WE_HOST_FLOATER_MARKER}]`)) node.removeAttribute(WE_HOST_FLOATER_MARKER);
    for (const node of document.querySelectorAll(`[${WE_SOLID_MARKER}]`)) node.removeAttribute(WE_SOLID_MARKER);
    for (const node of document.querySelectorAll(`[${WE_LEFT_SOLID_MARKER}]`)) node.removeAttribute(WE_LEFT_SOLID_MARKER);
    for (const node of document.querySelectorAll("[data-we-layout-runtime]")) node.removeAttribute("data-we-layout-runtime");
    try { delete document[WE_SURFACE_RUNTIME_KEY]; } catch { /* ignore */ }
  }
}

function disposeSurfaceState(state) {
  if (!state) return;
  try { if (state.timer) (state.win || window).clearTimeout(state.timer); } catch { /* ignore */ }
  try { if (state.cosmeticTimer) (state.win || window).clearTimeout(state.cosmeticTimer); } catch { /* ignore */ }
  try { if (state.scrollTimer) (state.win || window).clearTimeout(state.scrollTimer); } catch { /* ignore */ }
  try { if (state.animationTimer) (state.win || window).clearTimeout(state.animationTimer); } catch { /* ignore */ }
  clearGateTimers(state);
  state.timer = 0; state.cosmeticTimer = 0; state.scrollTimer = 0;
  state.animationTimer = 0; state.lastAnimationScheduleAt = Number.NEGATIVE_INFINITY;
  try { if (state.doc[WE_SURFACE_RUNTIME_KEY] === state) delete state.doc[WE_SURFACE_RUNTIME_KEY]; } catch { /* ignore */ }
  if (state.frame !== null && state.win) state.win.cancelAnimationFrame(state.frame);
  try { state.mutations.disconnect(); } catch { /* ignore */ }
  try { state.resize.disconnect(); } catch { /* ignore */ }
  if (state.modalOwned) state.doc.body.removeAttribute("data-we-modal-blocked");
  for (const stop of state.listeners) stop();
  for (const record of state.records.values()) weSurfaceUnmark(record);
  if (state.root) state.root.remove();
  // 兜底：记录表与 DOM 万一不同步（行级开关不重载页面，旧实例可能先被清空状态），
  // 仍要把运行标记与装饰根全部摘掉；否则回注样式后会多出一层旧滤镜。
  for (const node of state.doc.querySelectorAll('[data-we-surface-root]')) node.remove();
  for (const node of state.doc.querySelectorAll(`[${WE_SURFACE_MARKER}]`)) node.removeAttribute(WE_SURFACE_MARKER);
  for (const node of state.doc.querySelectorAll(`[${WE_SOLID_MARKER}]`)) node.removeAttribute(WE_SOLID_MARKER);
  for (const node of state.doc.querySelectorAll(`[${WE_LEFT_SOLID_MARKER}]`)) node.removeAttribute(WE_LEFT_SOLID_MARKER);
  for (const node of state.doc.querySelectorAll('[data-we-layout-runtime]')) node.removeAttribute('data-we-layout-runtime');
  state.records.clear(); state.observed.clear();
}

/** 高级兼容信息的数据源：不含宿主文本、DOM 引用或任意样式值。 */
function weGlassSurfaceStatus() {
  return weSurfaceRuntime ? [...weSurfaceRuntime.records.values()].map(({ id, mode, reason }) => ({ id, mode, reason })) : [];
}

// 把整段表面同步的耗时记进主包的相位记录（跨 bundle 走 globalThis）。
// 表面同步是已知最贵的一段（getClientRects / 观察者重建），stall 行靠它二分。
function syncGlassSurfaces(selection, opts) {
  const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
  // 回到可见后的闸窗口内，**所有**入口都不做同步 refresh（不只是 emit 链）：
  //   · 表面输入没变 ⇒ 表面本来就是对的（装饰根与标记在隐藏时也不再被拆），连一轮都不排；
  //   · 表面输入变了 ⇒ 只把新输入写进 runtime，交给闸内那一轮（不在这里同步测几何）。
  // 窗口外保持原来的同步语义 —— 行切换、显式 resync 等调用点都依赖"函数返回时表面已更新"。
  const state = weSurfaceRuntime;
  if (state) state.noteVisible();
  const gateOpen = state && !state.doc.hidden && state.visibleAt && now() - state.visibleAt < WE_VISIBLE_GATE_MS;
  if (gateOpen) {
    const signature = weSurfaceSignature(selection);
    if (signature === state.surfaceSignature) {
      // 输入一模一样：要么闸内那一轮还没跑（排上它），要么已经跑过了（什么都不用做）。
      if (!(state.lastRefreshAt >= state.visibleAt)) { try { state.scheduleGatedRound(); return; } catch { /* 落到下面同步跑 */ } }
      else return;
    } else {
      state.surfaceSignature = signature;
      state.selection = selection || {};
      try {
        const list = typeof sanitizeExtraGlassSelectors === "function" ? sanitizeExtraGlassSelectors(state.selection.extraGlassSelectors) : "";
        state.selectors = (list ? list.split(", ") : []).filter(selector => {
          try { document.querySelector(selector); return true; } catch { return false; }
        });
      } catch { /* 选择器清洗失败就沿用上一份，闸内那一轮仍会跑 */ }
      state.dirty = true;
      // 闸内那一轮如果已经跑过，`scheduleGatedRound()` 会因为 gateDone 直接
      // 返回 ⇒ 这次输入变化被吞到下一次外部事件。交给 `schedule()`：gateDone 时会补尾轮，
      // 没跑过时仍排闸内那一轮。
      try { state.schedule(); return; } catch { /* 排队失败就按原路径同步跑 */ }
    }
  }
  const t0 = now();
  try {
    return syncGlassSurfacesCore(selection);
  } finally {
    try {
      const mark = globalThis.__wePerfMark;
      if (typeof mark === "function") mark("glass-surfaces", now() - t0);
    } catch { /* 打点是增强，失败不影响表面同步 */ }
  }
}

export { weResolveSurface, syncGlassSurfaces, disposeGlassSurfaces, pruneGlassSurfaces, weGlassSurfaceStatus };

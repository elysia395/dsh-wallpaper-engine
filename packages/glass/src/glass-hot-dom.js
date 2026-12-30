/**
 * glass-hot-dom.js —— 消息热路径的 :has() 状态镜像。
 *
 * ## 为什么要有这个文件
 * 玻璃样式表里有一批规则只能写成 `X:has(> 锚点)` / `X:has(锚点)`。Chromium 对
 * `:has()` 采用子树失效（subtree invalidation）：长会话流式输出时，每一帧的 DOM
 * 变更都会沿祖先链重新求值这些规则，实测一次样式重算 40–51 ms（
 * 对照实验：删掉全部 `:has(` 规则后降到 1.6–4.2 ms）。
 *
 * 这里把「消息热路径上的结构事实」在插件侧维护成 `data-we-*` 属性，`glass-css.js`
 * 改用普通属性选择器匹配。属性只在判据真正翻转时写一次；流式 token 更新只新增
 * 文本节点，连观察者回调都会在元素判定那一步直接返回。
 *
 * ## 判据写法（`weHotWant*`）
 * 每条判据**只向下看**这个元素自己的子树/直接子元素，因此可以单独重判：
 * `weHotRecheck(el)` 只决定 `el` 该不该带某个标记，`weHotMark(root)` 在新增子树里
 * 找锚点后一律交给它，`weHotClear(root)` 只负责把子树里的旧标记摘干净。
 *
 * ## 变更处理
 * 观察者按记录类型分流：
 *   · 纯文本 `childList`（流式 token）⇒ 直接跳过，零工作；
 *   · 新增元素 ⇒ 扫新增子树（`weHotScan`）＋ 目标元素 2 层祖先定点重判；
 *   · 移除元素 ⇒ 目标元素 6 层祖先定点重判（**不扫任何子树**：被删节点连同标记一起
 *     消失，只有祖先上的标记可能过期）。旧实现把祖先爬到最高一层再整棵重扫 ——
 *     一次吸顶条卸载就会重扫整个会话容器；
 *   · 设置窗开合（`[data-slot="settings.section"]` 的增删）⇒ 重算 body 上的底色清除标记；
 *     该标记由 `syncGlassHotDom()` 每轮按 `selection.glassSettingsWindowClear` 与设置窗
 *     DOM 现算，不再依赖 `.we-picker` 是否挂载：切到 DSH 其它设置页时效果保持。
 *
 * ## 覆盖范围（只收消息热路径 + body 级判据）
 *   · `[data-chat-flow]` / `[data-slot="conversation.view"]` 内的代码块吸顶条、
 *     表格包装、Bash 工具卡、VCP 代码块、会话预览行；
 *   · 「透明设置窗底色」的设置窗本体底色清除 —— 不要用 `body:has(设置窗里的 picker)` 判据 ——
 *     subject 同样是 body，这里镜像成 `body[data-we-settings-window-bg-clear]`。
 *
 * ## 刻意不处理的 :has()
 * 设置窗口（`[role="dialog"]:has([data-slot="settings.section"])`）、改动预览
 * 浮层（`span[class*="_portal"]:has(...)`）与 `.we-layer:has(...)` 不在消息更新的
 * 祖先链上：它们的 subject 是对话框 / portal / 壁纸层，聊天流里的
 * 节点变更不是它们的后代。把它们一并改写成运行时标记只会扩大生命周期面，换不来
 * 这条热路径的收益。左栏座位与 AppFrame 的 :has() 不需要标记，但前面必须先收窄候选
 * （判据见 verify-glass-hot-path.mjs，#659）。
 *
 * ## 生命周期
 * `applyGlassLayer()` 每轮 emit 调用一次 `syncGlassHotDom()`（幂等：观察者只装
 * 一个、首轮全量扫描一次）；`disposeGlassLayer()` 调用 `disposeGlassHotDom()`
 * 断开观察者并摘掉全部标记 —— 玻璃行停用 / HMR 卸载后宿主 DOM 不留插件属性。
 *
 * 浏览器安全：无 import / require；顶层只有常量、let 与函数声明，没有顶层可执行
 * 语句（构建期内联进玻璃 bundle 的同一工厂作用域）。
 */

// 消息热路径的镜像属性（`data-we-*` 是我们自己的命名空间，见 docs/CODE-STRUCTURE.md §13）。
const WE_HOT_CODE_BANNER_WRAP = "data-we-code-banner-wrap";
const WE_HOT_CODE_BANNER_BLOCK = "data-we-code-banner-block";
const WE_HOT_TABLE_WRAP = "data-we-table-wrap";
const WE_HOT_TOOL_BASH = "data-we-tool-bash";
const WE_HOT_VCP_CODE = "data-we-vcp-code";
const WE_HOT_PREVIEW_PROMPT = "data-we-preview-prompt";
// 设置窗底色清除不要用 `body:has(设置窗里的 .we-picker[...])` —— subject 是 body，同样落进
// 整页失效面，而且切到其它设置页时 picker 一卸载就会失效。这里按「开关 + 设置窗仍在」
// 镜像到 body，透明底色即可覆盖整个 DSH 设置窗。
const WE_HOT_SETTINGS_BG_CLEAR = "data-we-settings-window-bg-clear";
const WE_HOT_SETTINGS_SECTION_SEL = "[data-slot='settings.section']";

const WE_HOT_MARKER_ATTRS = [
  WE_HOT_CODE_BANNER_WRAP,
  WE_HOT_CODE_BANNER_BLOCK,
  WE_HOT_TABLE_WRAP,
  WE_HOT_TOOL_BASH,
  WE_HOT_VCP_CODE,
  WE_HOT_PREVIEW_PROMPT,
  WE_HOT_SETTINGS_BG_CLEAR,
];

// 只有这些锚点出现/消失时才需要重扫**新增**子树；普通文本节点与无关元素直接跳过。
const WE_HOT_ANCHOR_SELECTOR = [
  "[data-code-block-banner]",
  "table",
  "[data-sample='bash']",
  "[data-vcp-rawhtml]",
  "[class*='_preview']",
  WE_HOT_SETTINGS_SECTION_SEL,
].join(",");

let weHotObserver = null;
let weHotScanPending = true;
// 装过标记才需要摘：玻璃整行关闭时 applyGlassLayer 每轮 emit 都会走 dispose，
// 没装过就直接返回，别每次都做 7 趟全文档查询。
let weHotArmed = false;

/** 写/摘一个标记（同值不重复写：重复写同样会产生 MutationRecord）。 */
function weHotAttr(el, name, on) {
  try {
    if (!el || el.nodeType !== 1 || typeof el.getAttribute !== "function") return;
    const present = el.getAttribute(name) !== null;
    if (on && !present) el.setAttribute(name, "");
    else if (!on && present) el.removeAttribute(name);
  } catch { /* 假 DOM / 极老引擎：这一枚标记失败不影响其余 */ }
}

function weHotMatches(el, selector) {
  try { return !!(el && el.nodeType === 1 && typeof el.matches === "function" && el.matches(selector)); }
  catch { return false; }
}

function weHotClosest(el, selector) {
  try { return el && typeof el.closest === "function" ? el.closest(selector) : null; }
  catch { return null; }
}

function weHotQuery(root, selector) {
  try { return root && typeof root.querySelector === "function" ? root.querySelector(selector) : null; }
  catch { return null; }
}

function weHotChildren(el) {
  const out = [];
  try { if (el && el.children) for (const child of el.children) out.push(child); }
  catch { /* 同上 */ }
  return out;
}

/** 在 root（Element / Document / DocumentFragment）内按选择器取元素；root 自身也算。 */
function weHotElements(root, selector) {
  const out = [];
  try {
    if (weHotMatches(root, selector)) out.push(root);
    if (root && typeof root.querySelectorAll === "function") {
      for (const el of root.querySelectorAll(selector)) out.push(el);
    }
  } catch { /* 选择器不支持时按空集处理 */ }
  return out;
}

/** 先摘掉 root 范围内所有热路径标记，再按当前 DOM 重新打 —— 删除节点后的残留也一并收掉。 */
function weHotClear(root) {
  if (!root) return;
  try {
    for (const attr of WE_HOT_MARKER_ATTRS) {
      if (weHotMatches(root, "[" + attr + "]") && typeof root.removeAttribute === "function") root.removeAttribute(attr);
      if (typeof root.querySelectorAll !== "function") continue;
      for (const el of root.querySelectorAll("[" + attr + "]")) el.removeAttribute(attr);
    }
  } catch { /* 清理失败下一轮重扫再收 */ }
}

// ── 判据（每一条只看 el 自己的子树/直接子元素，可以单独重判）─────────────────────

/** 代码块吸顶条载体：`.md-code-block` 的直接子元素，且直接子元素里有 banner。 */
function weHotWantBannerWrap(el) {
  if (!weHotMatches(el.parentElement, ".md-code-block")) return false;
  return weHotChildren(el).some((child) => weHotMatches(child, "[data-code-block-banner]"));
}

/** `.md-code-block` 自己：直接子元素里有「装着 banner 的载体」（@supports 裁切动画用）。 */
function weHotWantBannerBlock(el) {
  if (!weHotMatches(el, ".md-code-block")) return false;
  return weHotChildren(el).some((child) => weHotWantBannerWrap(child));
}

/** Markdown 表格包装：等价于 `div:has(> table:only-child)`（`:only-child` 只看元素兄弟）。 */
function weHotWantTableWrap(el) {
  if (!weHotMatches(el, "div")) return false;
  // 只判断是否独生。把整张壁纸网格的子元素复制进数组会让批量挂载退化为平方开销。
  const children = el.children;
  if (!children || children.length !== 1 || !weHotMatches(children[0], "table")) return false;
  return !!weHotClosest(el, "[data-chat-flow]");
}

/** Bash 工具卡：`[data-sample="bash"]` 与 TerminalBlock 是同一个 .card 下的兄弟。 */
function weHotWantToolBash(el) {
  if (!weHotMatches(el, "[data-slot='tool.call.toolview']")) return false;
  return !!weHotQuery(el, "[data-sample='bash']");
}

/** VCP 代码块的结构判据：div > pre > code 且有 div > button[title="复制代码"]。 */
function weHotIsVcpCodeBox(box) {
  let hasPreCode = false;
  let hasCopyButton = false;
  for (const child of weHotChildren(box)) {
    if (weHotMatches(child, "pre")
      && weHotChildren(child).some((node) => weHotMatches(node, "code"))) hasPreCode = true;
    if (weHotMatches(child, "div")) {
      for (const button of weHotChildren(child)) {
        if (weHotMatches(button, "button[title='\u590D\u5236\u4EE3\u7801']")) hasCopyButton = true;
      }
    }
  }
  return hasPreCode && hasCopyButton;
}

/** VCP 直出代码块：`[data-vcp-rawhtml] > div > div` 且结构满足上面的组合判据。 */
function weHotWantVcpCode(el) {
  if (!weHotMatches(el, "div")) return false;
  const outer = el.parentElement;
  if (!weHotMatches(outer, "div") || !weHotMatches(outer.parentElement, "[data-vcp-rawhtml]")) return false;
  return weHotIsVcpCodeBox(el);
}

/** 会话预览行：`[class*="_preview"]:has(> [class*="_previewPrompt"])`。 */
function weHotWantPreviewPrompt(el) {
  if (!weHotMatches(el, "[class*='_preview']")) return false;
  if (!weHotClosest(el, "[data-slot='conversation.view']")) return false;
  return weHotChildren(el).some((child) => weHotMatches(child, "[class*='_previewPrompt']"));
}

/** 透明设置窗底色是否生效：开关打开，且 DSH 设置窗（任意分区）当前存在。 */
function weHotSettingsWindowBgClearOn() {
  if (typeof selection === "undefined" || !selection || selection.glassSettingsWindowClear !== true) return false;
  const section = weHotQuery(typeof document !== "undefined" ? document : null, WE_HOT_SETTINGS_SECTION_SEL);
  return !!section && !!weHotClosest(section, "[role='dialog']");
}

/**
 * 只重判 `el` 自己该带哪些标记（O(el 的直接子元素)，不扫子树、不动上下级）。
 * 每个判据的第一道门都是一次 `matches`，绝大多数元素在第一条就返回。
 */
function weHotRecheck(el) {
  if (!el || el.nodeType !== 1) return;
  weHotAttr(el, WE_HOT_CODE_BANNER_WRAP, weHotWantBannerWrap(el));
  weHotAttr(el, WE_HOT_CODE_BANNER_BLOCK, weHotWantBannerBlock(el));
  weHotAttr(el, WE_HOT_TABLE_WRAP, weHotWantTableWrap(el));
  weHotAttr(el, WE_HOT_TOOL_BASH, weHotWantToolBash(el));
  weHotAttr(el, WE_HOT_VCP_CODE, weHotWantVcpCode(el));
  weHotAttr(el, WE_HOT_PREVIEW_PROMPT, weHotWantPreviewPrompt(el));
  if (typeof document !== "undefined" && el === document.body) {
    weHotAttr(el, WE_HOT_SETTINGS_BG_CLEAR, weHotSettingsWindowBgClearOn());
  }
}

/** 同批只重判一次相同节点。删除比新增多看几层，遇到已检查的节点仍须向上走。 */
function weHotRecheckChain(node, depth, checked) {
  let el = node;
  for (let i = 0; el && i < depth; i += 1, el = el.parentElement) {
    if (el.nodeType !== 1 || checked.has(el)) continue;
    checked.add(el);
    weHotRecheck(el);
  }
}

/**
 * 扫描 root 子树并重写热路径标记。
 * 注意：只处理**结构锚点**，不读样式 / 布局；一个消息行内命中的元素个数是常数级。
 */
function weHotMark(root) {
  if (!root || (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11)) return;

  // 代码块吸顶条：宿主真实 sticky 载体是 .md-code-block 的直接子元素 `.bannerWrap`，
  // 它里面才是 `[data-code-block-banner]`。标记直接打在载体上，不依赖类名哈希。
  for (const banner of weHotElements(root, "[data-code-block-banner]")) {
    const wrap = banner.parentElement;
    if (!wrap) continue;
    weHotRecheck(wrap);
    weHotRecheck(wrap.parentElement);
  }

  for (const table of weHotElements(root, "table")) weHotRecheck(table.parentElement);

  // Bash 工具卡：判据是「toolview 的后代里有 bash sample」，从 sample 往上认领工具卡根。
  for (const sample of weHotElements(root, "[data-sample='bash']")) {
    const toolview = weHotClosest(sample, "[data-slot='tool.call.toolview']");
    if (toolview) weHotRecheck(toolview);
  }

  // VCP 直出代码块：结构 = [data-vcp-rawhtml] > div > div（两个 :has 的组合）。
  const vcpRoots = weHotElements(root, "[data-vcp-rawhtml]");
  const vcpOwner = root.nodeType === 1 ? weHotClosest(root, "[data-vcp-rawhtml]") : null;
  if (vcpOwner && !vcpRoots.includes(vcpOwner)) vcpRoots.push(vcpOwner);
  for (const vcp of vcpRoots) {
    for (const outer of weHotChildren(vcp)) {
      if (!weHotMatches(outer, "div")) continue;
      for (const box of weHotChildren(outer)) {
        if (weHotMatches(box, "div")) weHotRecheck(box);
      }
    }
  }

  // 会话预览行：锚点可能新增在 preview 内部（prompt 直接子元素），也可能整棵 preview 新增。
  for (const candidate of weHotElements(root, "[class*='_preview'], [class*='_previewPrompt']")) {
    const preview = weHotMatches(candidate, "[class*='_previewPrompt']") ? candidate.parentElement : candidate;
    if (preview) weHotRecheck(preview);
  }

  if (weHotElements(root, WE_HOT_SETTINGS_SECTION_SEL).length) {
    weHotAttr(typeof document !== "undefined" ? document.body : null, WE_HOT_SETTINGS_BG_CLEAR, weHotSettingsWindowBgClearOn());
  }
}

function weHotScan(root) {
  if (!root || (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11)) return;
  weHotClear(root);
  weHotMark(root);
}

/** 被删掉的子树里是否可能含有热路径锚点（不含则无需重扫，避免每次文本替换都扫消息行）。 */
function weHotSubtreeMayMatter(node) {
  if (!node || node.nodeType !== 1) return false;
  try {
    return weHotMatches(node, WE_HOT_ANCHOR_SELECTOR)
      || (typeof node.querySelector === "function" && !!node.querySelector(WE_HOT_ANCHOR_SELECTOR));
  } catch { return false; }
}

/** 被增删的子树里是否可能含设置窗分区（设置窗开合要重判 body 标记）。 */
function weHotContainsSettingsWindow(node) {
  if (!node || node.nodeType !== 1) return false;
  try {
    return weHotMatches(node, WE_HOT_SETTINGS_SECTION_SEL) || !!weHotQuery(node, WE_HOT_SETTINGS_SECTION_SEL);
  } catch { return false; }
}

/** 记录里只要全是文本节点，就说明这次是流式输出 —— 直接跳过，不碰 DOM。 */
function weHotHasElementNodes(nodes) {
  for (const node of nodes || []) if (node && node.nodeType === 1) return true;
  return false;
}

/** 安装观察者并做首轮全量扫描（幂等；每轮 emit 都会调用）。 */
function syncGlassHotDom() {
  if (typeof document === "undefined" || !document.documentElement) return;
  if (weHotScanPending) {
    weHotScanPending = false;
    weHotScan(document);
  }
  weHotArmed = true;
  // 开关值 / 设置窗 DOM 任一变化都重算；不再由 picker 的属性翻转驱动。
  if (typeof document !== "undefined" && document.body) {
    weHotAttr(document.body, WE_HOT_SETTINGS_BG_CLEAR, weHotSettingsWindowBgClearOn());
  }
  if (weHotObserver || typeof MutationObserver !== "function") return;
  try {
    weHotObserver = new MutationObserver((changes) => {
      let settingsDirty = false;
      const checked = new Set();
      const scopes = [];
      for (const change of changes || []) {
        if (!change) continue;
        if (change.type !== "childList") continue;
        const added = change.addedNodes || [];
        const removed = change.removedNodes || [];
        // 纯文本变化（流式 token）不产生任何标记，直接返回。
        if (!weHotHasElementNodes(added) && !weHotHasElementNodes(removed)) continue;
        for (const node of added) if (weHotContainsSettingsWindow(node)) settingsDirty = true;
        for (const node of removed) if (weHotContainsSettingsWindow(node)) settingsDirty = true;
        // 祖先上的标记（吸顶条载体 / 代码块 / 工具卡 / 预览 / body）只做定点重判：
        // 新增的子树会被 weHotScan 扫到，所以 2 层就够；删除时子树已经没了，要靠祖先链收标记。
        weHotRecheckChain(change.target, removed.length ? 6 : 2, checked);
        for (const node of added) {
          if (weHotSubtreeMayMatter(node) && !scopes.some((scope) => scope !== node && scope.contains(node))) {
            scopes.push(node);
          }
        }
      }
      if (settingsDirty && !checked.has(document.body)) weHotRecheck(document.body);
      for (const scope of scopes) weHotScan(scope);
    });
    // childList only：结构镜像；不观察 class/style/attributes —— 流式输出不产生这些写入，
    // 透明设置窗的开关与开合由 syncGlassHotDom 的现算 + 设置窗分区增删驱动。
    weHotObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch {
    try { if (weHotObserver) weHotObserver.disconnect(); } catch { /* ignore */ }
    weHotObserver = null;
  }
}

/** 断开观察者并摘掉全部热路径标记（行停用 / 插件卸载 / HMR 重挂共用）。 */
function disposeGlassHotDom() {
  const hadObserver = !!weHotObserver;
  try { if (weHotObserver) weHotObserver.disconnect(); } catch { /* ignore */ }
  weHotObserver = null;
  weHotScanPending = true;
  // 没装过标记（玻璃整行没启用过）就没有可摘的东西 —— 别每轮 emit 都跑 7 趟全文档查询。
  if (!hadObserver && !weHotArmed) return;
  weHotArmed = false;
  if (typeof document === "undefined" || !document.body) return;
  for (const attr of WE_HOT_MARKER_ATTRS) {
    try {
      for (const el of document.querySelectorAll("[" + attr + "]")) el.removeAttribute(attr);
    } catch { /* ignore */ }
  }
}

export {
  syncGlassHotDom,
  disposeGlassHotDom,
};

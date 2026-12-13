/**
 * glass-hot-dom.js —— 消息热路径的 :has() 状态镜像（issue #531）。
 *
 * ## 为什么要有这个文件
 * 玻璃样式表里有一批规则只能写成 `X:has(> 锚点)` / `X:has(锚点)`。Chromium 对
 * `:has()` 采用子树失效（subtree invalidation）：长会话流式输出时，每一帧的 DOM
 * 变更都会沿祖先链重新求值这些规则，实测一次样式重算 40–51 ms（issue #531 的
 * 对照实验：删掉全部 `:has(` 规则后降到 1.6–4.2 ms）。
 *
 * 这里把「消息热路径上的结构事实」在插件侧维护成 `data-we-*` 属性，`glass-css.js`
 * 改用普通属性选择器匹配。属性只在锚点被加入/移除时写一次；流式 token 更新只
 * 命中 `childList` 里的文本节点，不触发任何属性写入，也不再让样式引擎做子树求值。
 *
 * ## 覆盖范围（只收消息热路径 + body 级判据）
 *   · `[data-chat-flow]` / `[data-slot="conversation.view"]` 内的代码块吸顶条、
 *     表格包装、Bash 工具卡、VCP 代码块、会话预览行；
 *   · #508「透明设置窗底色」的遮罩清零原来是 `body:has(设置窗里的 picker)` ——
 *     subject 同样是 body，这里把同一事实镜像成 `body[data-we-settings-window-mask-clear]`。
 *
 * ## 刻意不处理的 :has()
 * 设置窗口（`[role="dialog"]:has([data-slot="settings.section"])`）、改动预览
 * 浮层（`span[class*="_portal"]:has(...)`）、左栏座位
 * （`div:has(> [data-slot="sidebar"])`）与 `.we-layer:has(...)` 不在消息更新的
 * 祖先链上：它们的 subject 是对话框 / portal / 左栏父元素 / 壁纸层，聊天流里的
 * 节点变更不是它们的后代。把它们一并改写成运行时标记只会扩大生命周期面，换不来
 * 这条热路径的收益（取舍依据见 issue #531 的「建议修复」与本次 PR 说明）。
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
// #508 的遮罩清零规则原本是 `body:has(设置窗里的 .we-picker[data-we-settings-window-clear])` ——
// subject 是 body，同样落进 #531 的整页失效面。这里把「设置窗里存在该 picker」镜像到 body。
const WE_HOT_SETTINGS_MASK_CLEAR = "data-we-settings-window-mask-clear";

const WE_HOT_MARKER_ATTRS = [
  WE_HOT_CODE_BANNER_WRAP,
  WE_HOT_CODE_BANNER_BLOCK,
  WE_HOT_TABLE_WRAP,
  WE_HOT_TOOL_BASH,
  WE_HOT_VCP_CODE,
  WE_HOT_PREVIEW_PROMPT,
  WE_HOT_SETTINGS_MASK_CLEAR,
];

// 只有这些锚点出现/消失时才需要重扫；普通文本节点与无关元素直接跳过。
const WE_HOT_ANCHOR_SELECTOR = [
  "[data-code-block-banner]",
  "table",
  "[data-sample='bash']",
  "[data-vcp-rawhtml]",
  "[class*='_preview']",
  "[data-we-settings-window-clear]",
].join(",");

let weHotObserver = null;
let weHotScanPending = true;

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

/** VCP 代码块的结构判据：div > pre > code 且有 div > button[title="复制代码"]。 */
function weHotIsVcpCodeBox(box) {
  let hasPreCode = false;
  let hasCopyButton = false;
  for (const child of weHotChildren(box)) {
    if (weHotMatches(child, "pre") && weHotMatches(child.firstElementChild, "code")) hasPreCode = true;
    if (weHotMatches(child, "div")) {
      for (const button of weHotChildren(child)) {
        if (weHotMatches(button, "button[title='\u590D\u5236\u4EE3\u7801']")) hasCopyButton = true;
      }
    }
  }
  return hasPreCode && hasCopyButton;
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
    if (!wrap || !weHotMatches(wrap.parentElement, ".md-code-block")) continue;
    weHotAttr(wrap, WE_HOT_CODE_BANNER_WRAP, true);
    weHotAttr(wrap.parentElement, WE_HOT_CODE_BANNER_BLOCK, true);
  }

  // Markdown 表格包装：等价于 `div:has(> table:only-child)`（`:only-child` 只看元素兄弟）。
  for (const table of weHotElements(root, "table")) {
    const wrap = table.parentElement;
    if (!weHotMatches(wrap, "div")) continue;
    if (wrap.children && wrap.children.length === 1 && wrap.firstElementChild === table
      && weHotClosest(wrap, "[data-chat-flow]")) {
      weHotAttr(wrap, WE_HOT_TABLE_WRAP, true);
    }
  }

  // Bash 工具卡：`[data-sample="bash"]` 与 TerminalBlock 是同一个 .card 下的兄弟，
  // 不能写成后代选择器 ⇒ 在工具卡根元素上做镜像。
  for (const sample of weHotElements(root, "[data-sample='bash']")) {
    const toolview = weHotClosest(sample, "[data-slot='tool.call.toolview']");
    if (toolview) weHotAttr(toolview, WE_HOT_TOOL_BASH, true);
  }

  // VCP 直出代码块：结构 = [data-vcp-rawhtml] > div > div（两个 :has 的组合）。
  const vcpRoots = weHotElements(root, "[data-vcp-rawhtml]");
  const vcpOwner = root.nodeType === 1 ? weHotClosest(root, "[data-vcp-rawhtml]") : null;
  if (vcpOwner && !vcpRoots.includes(vcpOwner)) vcpRoots.push(vcpOwner);
  for (const vcp of vcpRoots) {
    for (const outer of weHotChildren(vcp)) {
      if (!weHotMatches(outer, "div")) continue;
      for (const box of weHotChildren(outer)) {
        if (weHotMatches(box, "div") && weHotIsVcpCodeBox(box)) weHotAttr(box, WE_HOT_VCP_CODE, true);
      }
    }
  }

  // 会话预览行：`[class*="_preview"]:has(> [class*="_previewPrompt"])`。
  // 锚点可能新增在 preview 内部（prompt 直接子元素），也可能整棵 preview 新增。
  const previewCandidates = weHotElements(root, "[class*='_preview'], [class*='_previewPrompt']");
  for (const candidate of previewCandidates) {
    const preview = weHotMatches(candidate, "[class*='_previewPrompt']") ? candidate.parentElement : candidate;
    if (!weHotMatches(preview, "[class*='_preview']")) continue;
    if (!weHotClosest(preview, "[data-slot='conversation.view']")) continue;
    if (weHotChildren(preview).some((child) => weHotMatches(child, "[class*='_previewPrompt']"))) {
      weHotAttr(preview, WE_HOT_PREVIEW_PROMPT, true);
    }
  }

  // #508 透明设置窗底色：body 级遮罩清零判据。宿主设置窗里挂着插件 picker 且它带
  // `data-we-settings-window-clear` 时，把同一事实镜像到 body（CSS 用普通属性选择器）。
  const maskClearPickers = weHotElements(root, ".we-picker[data-we-settings-window-clear]");
  for (const picker of maskClearPickers) {
    const dialog = weHotClosest(picker, "[role='dialog']");
    if (!dialog) continue;
    if (!weHotClosest(picker, "[data-slot='settings.section']")) continue;
    weHotAttr(document.body, WE_HOT_SETTINGS_MASK_CLEAR, true);
    break;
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

/** 同一批 MutationRecord 里的 scope 去重：祖先 scope 覆盖后代，避免重复扫描。 */
function weHotScopesFromChanges(changes) {
  const scopes = [];
  const add = (scope) => {
    if (!scope || scope.nodeType !== 1) return;
    for (const existing of scopes) {
      try {
        if (existing === scope || (existing.contains && existing.contains(scope))) return;
      } catch { /* ignore */ }
    }
    for (let i = scopes.length - 1; i >= 0; i -= 1) {
      try {
        if (scope.contains && scope.contains(scopes[i])) scopes.splice(i, 1);
      } catch { /* ignore */ }
    }
    scopes.push(scope);
  };
  for (const change of changes || []) {
    if (!change || change.type !== "childList") continue;
    const added = change.addedNodes || [];
    for (let i = 0; i < added.length; i += 1) {
      if (weHotSubtreeMayMatter(added[i])) add(added[i]);
    }
    const removed = change.removedNodes || [];
    let removedMatters = false;
    for (let i = 0; i < removed.length; i += 1) {
      if (weHotSubtreeMayMatter(removed[i])) { removedMatters = true; break; }
    }
    if (removedMatters) {
      // 标记可能挂在被删节点的**祖先**上（code-banner-block 在 .md-code-block、
      // preview-prompt 在 preview 根）⇒ 把 target 和最近几层祖先都纳入重扫，
      // 否则子锚点消失后祖先上的旧标记会留在 DOM 上。
      let node = change.target;
      for (let depth = 0; node && depth < 6; depth += 1, node = node.parentElement) {
        if (node.nodeType === 1) add(node);
      }
    }
  }
  return scopes;
}

/** 安装观察者并做首轮全量扫描（幂等；每轮 emit 都会调用）。 */
function syncGlassHotDom() {
  if (typeof document === "undefined" || !document.documentElement) return;
  if (weHotScanPending) {
    weHotScanPending = false;
    weHotScan(document);
  }
  if (weHotObserver || typeof MutationObserver !== "function") return;
  try {
    weHotObserver = new MutationObserver((changes) => {
      const scopes = weHotScopesFromChanges(changes);
      for (const scope of scopes) weHotScan(scope);
    });
    // 只观察结构变化；不观察 class/style —— 流式输出的文本更新不产生属性写入，
    // 也不该让这个镜像层参与每一帧的样式抖动。
    weHotObserver.observe(document.documentElement, { childList: true, subtree: true });
  } catch {
    try { if (weHotObserver) weHotObserver.disconnect(); } catch { /* ignore */ }
    weHotObserver = null;
  }
}

/** 断开观察者并摘掉全部热路径标记（行停用 / 插件卸载 / HMR 重挂共用）。 */
function disposeGlassHotDom() {
  try { if (weHotObserver) weHotObserver.disconnect(); } catch { /* ignore */ }
  weHotObserver = null;
  weHotScanPending = true;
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

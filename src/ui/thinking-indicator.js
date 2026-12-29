/**
 * thinking-indicator.js — 参考 @huanlin/dsh-plugin-prts-neuron 的 DSH 原生思考态覆盖 +
 * Prismux 思考态动图（Thinking Indicator）定制卡片：
 *   1) 精准锁定 DSH `ui-chat` 运行状态行 `[data-chat-running]`，绝不误伤任意祖先或兄弟节点；
 *   2) 图标替换严格遵循 prts-neuron 契约：在 `row.querySelector("svg")?.parentElement` 前插入
 *      独立 `img[data-we-thinking-icon]` 并隐藏原生图标盒（React 更新原节点时不会碰它）；
 *      采用 16px 布局盒 + transform 缩放 + 左右安全边距，保留 22px 行高不抖动、不遮字；
 *   3) 文案替换严格遵循 prts-neuron 契约：经 TreeWalker 同步改写可见文本节点与 TextShimmer
 *      的 `[data-shimmer-text]` 装饰层，原地轮播 DeepSeek 大肥鱼热词并保留「，用时 X 秒…」后缀，
 *      零重影、零多余浮条，停用/恢复时完整还原；当 `window.__prismuxSeasonalSceneBridge` 处于
 *      元旦（`new-year`）或春节（`spring-festival`）激活态时，零耦合自动切入大肥鱼新年贺岁词库；
 *   4) 内置默认蓝鲸女仆（大肥鱼娘）HiDPI 图标与拖拽上传自定义 GIF/PNG/WebP（≤ 15MB）。
 *
 * 契约：浏览器安全（无 import / require），构建期内联至主包工厂作用域。
 */

const THINKING_GIF_ROUTE = "/wallpaper-engine/thinking-gif";
const THINKING_DEFAULT_URL = "/wallpaper-engine/thinking-gif/default?v=gif2";
const THINKING_GIF_MAX_BYTES = 15 * 1024 * 1024;
const THINKING_ALLOWED_TYPES = ["image/gif", "image/png", "image/webp"];
const THINKING_QUOTE_INTERVAL_MS = 3600;
const THINKING_ROW_SELECTOR = "[data-chat-running]";
const THINKING_SHIMMER_ATTR = "data-shimmer-text";
const THINKING_ICON_ATTR = "data-we-thinking-icon";
const THINKING_ORIG_ICON_ATTR = "data-we-thinking-orig-icon";
// DSH ui-chat 原生中文运行状态标签（DOM 协议匹配串，非 UI 展示文案，固定 Unicode 码点）。
const THINKING_SOURCE_LABEL_ZH = "\u6df1\u5ea6\u6c42\u7d22\u4e2d";
const THINKING_SOURCE_LABELS = [THINKING_SOURCE_LABEL_ZH, "Deep diving", "Thinking"];
const THINKING_NEW_YEAR_FESTIVALS = ["new-year", "spring-festival"];
const THINKING_SIZE_PRESETS = [
  { px: 28, get label() { return weT("精致 28px"); } },
  { px: 36, get label() { return weT("推荐 36px"); } },
  { px: 44, get label() { return weT("醒目 44px"); } },
];

/**
 * 零耦合读取季节子包全局交换桥（`window.__prismuxSeasonalSceneBridge`）：
 * 仅在季节氛围开启且命中元旦（`new-year`）或春节（`spring-festival`）时返回对应节日 ID；
 * 未装季节子包、氛围关闭或桥异常时一律安静回落 `null`。
 */
function readThinkingSeasonalFestival() {
  if (typeof window === "undefined") return null;
  try {
    const bridge = window.__prismuxSeasonalSceneBridge;
    if (!bridge || typeof bridge.getState !== "function") return null;
    const state = bridge.getState();
    const snap = state && state.snapshot;
    const id = snap && snap.active && snap.festival && typeof snap.festival.id === "string"
      ? snap.festival.id
      : null;
    return id && THINKING_NEW_YEAR_FESTIVALS.indexOf(id) !== -1 ? id : null;
  } catch {
    return null;
  }
}

/** 常规大肥鱼思考态轮播语录（全部经 weT 包装，支持中英双语切换）。 */
function getDefaultThinkingWhaleQuotes() {
  return [
    weT("deep... deep... 正在深潜求索中"),
    weT("大肥鱼甩尾思考中，莫催莫催"),
    weT("吃白饭的大肥鱼正在努力干活中…"),
    weT("大肥鱼干完两碗大白饭，正在蓄力思考"),
    weT("就吃一碗白饭而已，这就给你写代码"),
    weT("大肥鱼吐泡泡中，算力全开"),
    weT("正在呼叫梁总借点显存…"),
    weT("服务器繁忙？才没有，本鱼在憋大招"),
    weT("大肥鱼翻身中，灵感正在上浮"),
    weT("大肥鱼啃着白饭狂算 Token 中"),
    weT("R1 脑回路狂转中，正在打捞最优解"),
    weT("再添半碗白饭，最优解马上端上来"),
    weT("正在狂嚼 Token，马上吐出答案"),
    weT("深海声呐扫描中，锁定目标代码"),
    weT("鱼脑过载警告，但问题不大！"),
  ];
}

/** 元旦与春节共用的大肥鱼贺岁核心语录。 */
function getThinkingNewYearSharedQuotes() {
  return [
    weT("正在给梁总拜年顺便借点新年显存…"),
    weT("岁末扫雷中，把 Bug 统统拦在旧年外…"),
    weT("新年第一锅饺子下锅，最优解马上端上来！"),
    weT("大肥鱼新年加餐两碗白饭，算力满格中"),
    weT("辞旧迎新蓄力中，本鱼今年不喊服务器繁忙"),
  ];
}

/** 按新年节日 ID 返回对应贺岁词库；非新年返回 null。 */
function getThinkingNewYearFestivalQuotes(festivalId) {
  if (festivalId === "spring-festival") {
    return [
      weT("大肥鱼啃着年夜饭狂算 Token 中…"),
      ...getThinkingNewYearSharedQuotes(),
      weT("红包还没抢够，大肥鱼边吐泡泡边赶工中"),
      weT("贴好门神防报错，R1 脑回路喜庆狂转中"),
      weT("屋檐红灯笼一亮，大肥鱼立刻算力全开"),
      weT("新春讨个压岁算力，这就给你吐出最优解"),
    ];
  }
  if (festivalId === "new-year") {
    return [
      ...getThinkingNewYearSharedQuotes(),
      weT("香槟泡泡与大肥鱼齐飞，灵感疯狂上浮中"),
      weT("新岁深潜模式已开启，正在打捞开门红代码"),
      weT("新年第一行代码认真推演中，绝不糊弄"),
      weT("翻开新日历狂嚼 Token，今年誓要一次全绿"),
      weT("礼花响完继续干活，新年好运 Buff 注入中…"),
    ];
  }
  return null;
}

/** 大肥鱼思考态轮播语录（新年期间经季节交换桥自动切入贺岁词库，平时为常规 15 条）。 */
function getThinkingWhaleQuotes(festivalOverride) {
  const festivalId = festivalOverride !== undefined ? festivalOverride : readThinkingSeasonalFestival();
  const festive = getThinkingNewYearFestivalQuotes(festivalId);
  return festive || getDefaultThinkingWhaleQuotes();
}

/** 常规与新年全部语录的去重并集：供运行行跨词库热替换及停用还原使用，避免切出新年后旧语录失认。 */
function getAllThinkingWhaleQuotes() {
  const seen = new Set();
  const out = [];
  const append = (list) => {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (item && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
  };
  append(getDefaultThinkingWhaleQuotes());
  append(getThinkingNewYearFestivalQuotes("new-year"));
  append(getThinkingNewYearFestivalQuotes("spring-festival"));
  return out;
}

let thinkingObserver = null;
let thinkingQuoteTimer = null;
let thinkingQuoteIdx = 0;
let thinkingPatching = false;
let thinkingRuntimeSeasonalUnsub = null;
// 季节桥引用计数订阅：由运行态与设置页预览卡共用，归零时彻底摘除全部 window / 桥监听器。
const thinkingSeasonalSubscribers = new Set();
let thinkingSeasonalActiveFestival = null;
let thinkingSeasonalBridgeUnsub = null;
let thinkingSeasonalEventsBound = false;

function notifyThinkingSeasonalChange() {
  const next = readThinkingSeasonalFestival();
  if (next === thinkingSeasonalActiveFestival) return;
  thinkingSeasonalActiveFestival = next;
  for (const listener of thinkingSeasonalSubscribers) {
    try { listener(next); } catch { /* ignore */ }
  }
}

function attachThinkingSeasonalBridge() {
  if (thinkingSeasonalBridgeUnsub) {
    try { thinkingSeasonalBridgeUnsub(); } catch { /* ignore */ }
    thinkingSeasonalBridgeUnsub = null;
  }
  const bridge = typeof window !== "undefined" ? window.__prismuxSeasonalSceneBridge : null;
  if (bridge && typeof bridge.subscribe === "function") {
    try {
      thinkingSeasonalBridgeUnsub = bridge.subscribe(notifyThinkingSeasonalChange);
    } catch {
      thinkingSeasonalBridgeUnsub = null;
    }
  }
  notifyThinkingSeasonalChange();
}

function bindThinkingSeasonalEvents() {
  if (thinkingSeasonalEventsBound || typeof window === "undefined") return;
  thinkingSeasonalEventsBound = true;
  thinkingSeasonalActiveFestival = readThinkingSeasonalFestival();
  if (typeof window.addEventListener === "function") {
    window.addEventListener("prismux:seasonal-bridge-ready", attachThinkingSeasonalBridge);
    window.addEventListener("prismux:seasonal-bridge-disposed", attachThinkingSeasonalBridge);
  }
  attachThinkingSeasonalBridge();
}

function unbindThinkingSeasonalEvents() {
  if (thinkingSeasonalBridgeUnsub) {
    try { thinkingSeasonalBridgeUnsub(); } catch { /* ignore */ }
    thinkingSeasonalBridgeUnsub = null;
  }
  if (thinkingSeasonalEventsBound && typeof window !== "undefined" && typeof window.removeEventListener === "function") {
    window.removeEventListener("prismux:seasonal-bridge-ready", attachThinkingSeasonalBridge);
    window.removeEventListener("prismux:seasonal-bridge-disposed", attachThinkingSeasonalBridge);
  }
  thinkingSeasonalEventsBound = false;
  thinkingSeasonalActiveFestival = null;
}

function subscribeThinkingSeasonalFestival(listener) {
  thinkingSeasonalSubscribers.add(listener);
  if (thinkingSeasonalSubscribers.size === 1) {
    bindThinkingSeasonalEvents();
  } else if (!thinkingSeasonalBridgeUnsub && typeof window !== "undefined" && window.__prismuxSeasonalSceneBridge) {
    attachThinkingSeasonalBridge();
  }
  return () => {
    thinkingSeasonalSubscribers.delete(listener);
    if (thinkingSeasonalSubscribers.size === 0) unbindThinkingSeasonalEvents();
  };
}
// 合帧句柄（0 = 当前没有排队）与「上一次修补时页面上有没有运行行」。
// 后者让 3.6s 轮播在没有任何运行行时直接返回，不做全文档查询。
let thinkingAdornFrame = 0;
let thinkingRowsSeen = false;
// 上一次同步修补时的「思考态相关设置」指纹：emit 很频繁，但只有这些字段变了才需要
// 重做一次全文档修补（其余 emit 交给观察者/轮播定时器）。
let thinkingSettingsSig = "";
const thinkingOrigTextMap = typeof WeakMap === "function" ? new WeakMap() : null;
const thinkingOrigShimmerMap = typeof WeakMap === "function" ? new WeakMap() : null;

function thinkingResolveUrl(path) {
  return typeof apiUrl === "function" ? apiUrl(path) : path;
}

function thinkingAssetUrl(file) {
  if (!file || typeof file !== "string") return "";
  return thinkingResolveUrl(THINKING_GIF_ROUTE + "?v=" + encodeURIComponent(file));
}

function thinkingDefaultUrl() {
  return thinkingResolveUrl(THINKING_DEFAULT_URL);
}

function inferThinkingFileMime(file) {
  const raw = String((file && file.type) || "").toLowerCase().trim();
  if (THINKING_ALLOWED_TYPES.includes(raw)) return raw;
  const name = String((file && file.name) || "").toLowerCase();
  if (/\.gif$/.test(name)) return "image/gif";
  if (/\.png$/.test(name)) return "image/png";
  if (/\.webp$/.test(name)) return "image/webp";
  return "";
}

function resolveActiveThinkingIcon() {
  // DEFAULTS 基线与作者预设 factory-author 都把 `thinkingIndicatorEnabled` 设为开（大肥鱼）；
  // 仅当用户显式切回「官方原生」（false）时不接管思考态。
  if (typeof selection !== "undefined" && selection && selection.thinkingIndicatorEnabled === false) return null;
  const custom = typeof selection !== "undefined" && selection
    && selection.thinkingIndicatorMode === "custom"
    && Boolean(selection.thinkingIndicatorFile);
  const sizePx = Math.max(28, Math.min(48, Number(typeof selection !== "undefined" && selection ? selection.thinkingIndicatorSize : 36) || 36));
  const crisp = typeof selection !== "undefined" && selection && selection.thinkingIndicatorPixelCrisp === true;
  return {
    isCustom: custom,
    sizePx,
    crisp,
    src: custom ? thinkingAssetUrl(selection.thinkingIndicatorFile) : thinkingDefaultUrl(),
  };
}

function formatThinkingBytes(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  if (bytes >= 1024) return Math.round(bytes / 1024) + " KB";
  return bytes + " B";
}

function probeThinkingImageDims(file) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
        resolve({ w, h });
      };
      img.onerror = () => {
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
        resolve({ w: 0, h: 0 });
      };
      img.src = url;
    } catch {
      resolve({ w: 0, h: 0 });
    }
  });
}

/** 构造所有可被原地替换的前缀候选（DSH 原生文案 + 当前语言全部大肥鱼语录）。 */
function thinkingReplaceableLabels(quotes) {
  const list = THINKING_SOURCE_LABELS.slice();
  for (let i = 0; i < quotes.length; i++) {
    if (quotes[i] && list.indexOf(quotes[i]) === -1) list.push(quotes[i]);
  }
  return list;
}

/** 把文本中的原生状态标签或上一轮语录原地替换为目标语录，完整保留「，用时 X 秒…」后缀。 */
function replaceThinkingLabelText(value, replacement, labels) {
  if (typeof value !== "string" || !value || !replacement) return value;
  for (let i = 0; i < labels.length; i++) {
    const src = labels[i];
    if (src && value.indexOf(src) !== -1) {
      return value.split(src).join(replacement);
    }
  }
  return value;
}

/** 同步单个注入图标的尺寸与变换（16px 布局盒 + 缩放 + 安全左右边距；签名未变时零写入，防止每秒计时刷新打断 GIF 帧播放）。 */
function syncThinkingIconStyle(image, iconInfo) {
  const sig = [iconInfo.src, iconInfo.sizePx, iconInfo.isCustom ? "1" : "0", iconInfo.crisp ? "1" : "0"].join("|");
  if (image.getAttribute("data-we-thinking-sig") === sig) return;
  image.setAttribute("data-we-thinking-sig", sig);
  const scale = (iconInfo.sizePx / 16).toFixed(4);
  const padX = Math.max(2, Math.round((iconInfo.sizePx - 16) / 2));
  image.style.width = "16px";
  image.style.height = "16px";
  image.style.flex = "none";
  image.style.objectFit = "contain";
  image.style.transformOrigin = "center";
  image.style.marginLeft = padX + "px";
  image.style.marginRight = padX + "px";
  image.style.setProperty("--we-thinking-scale", scale);
  const nextClass = "we-thinking-live-icon"
    + (iconInfo.isCustom && iconInfo.crisp ? " is-pixel-crisp" : "");
  if (image.className !== nextClass) image.className = nextClass;
  if (image.getAttribute("src") !== iconInfo.src) {
    image.setAttribute("src", iconInfo.src);
  }
}

/**
 * 1:1 参考 @huanlin/dsh-plugin-prts-neuron adornIcon(row)：
 * 在行内原生 svg 的父盒之前插入唯一 <img>，并隐藏原生图标盒；解码失败自动回退原生图标。
 */
function adornThinkingRowIcon(row, iconInfo) {
  const existing = row.querySelector("img[" + THINKING_ICON_ATTR + "]");
  if (existing) {
    syncThinkingIconStyle(existing, iconInfo);
    return;
  }
  const svg = row.querySelector("svg");
  const icon = svg ? svg.parentElement : null;
  if (!icon || icon === row) return;
  const image = document.createElement("img");
  image.setAttribute(THINKING_ICON_ATTR, "1");
  image.setAttribute("aria-hidden", "true");
  image.alt = "";
  image.draggable = false;
  syncThinkingIconStyle(image, iconInfo);
  image.addEventListener("error", () => {
    try { image.remove(); } catch { /* ignore */ }
    try {
      icon.style.removeProperty("display");
      icon.removeAttribute(THINKING_ORIG_ICON_ATTR);
    } catch { /* ignore */ }
  }, { once: true });
  icon.setAttribute(THINKING_ORIG_ICON_ATTR, "1");
  icon.style.setProperty("display", "none");
  icon.before(image);
}

/**
 * 1:1 参考 @huanlin/dsh-plugin-prts-neuron rewriteLabel(row)：
 * 同步改写可见 TextNode 与 TextShimmer 的 `[data-shimmer-text]` 属性，零重影、保留计时后缀。
 */
function rewriteThinkingRowLabel(row, replacement, labels) {
  if (!replacement || typeof document.createTreeWalker !== "function") return;
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const value = node.nodeValue;
    if (value === null) continue;
    if (thinkingOrigTextMap && !thinkingOrigTextMap.has(node)) {
      for (let i = 0; i < THINKING_SOURCE_LABELS.length; i++) {
        if (value.indexOf(THINKING_SOURCE_LABELS[i]) !== -1) {
          thinkingOrigTextMap.set(node, THINKING_SOURCE_LABELS[i]);
          break;
        }
      }
    }
    const next = replaceThinkingLabelText(value, replacement, labels);
    if (next !== value) node.nodeValue = next;
  }
  const shimmers = row.querySelectorAll("[" + THINKING_SHIMMER_ATTR + "]");
  for (let i = 0; i < shimmers.length; i++) {
    const el = shimmers[i];
    const value = el.getAttribute(THINKING_SHIMMER_ATTR);
    if (value === null) continue;
    if (thinkingOrigShimmerMap && !thinkingOrigShimmerMap.has(el)) {
      for (let j = 0; j < THINKING_SOURCE_LABELS.length; j++) {
        if (value.indexOf(THINKING_SOURCE_LABELS[j]) !== -1) {
          thinkingOrigShimmerMap.set(el, THINKING_SOURCE_LABELS[j]);
          break;
        }
      }
    }
    const next = replaceThinkingLabelText(value, replacement, labels);
    if (next !== value) el.setAttribute(THINKING_SHIMMER_ATTR, next);
  }
}

function adornRunningStatuses(root) {
  if (thinkingPatching) return;
  const scope = root || (typeof document !== "undefined" ? document : null);
  if (!scope || typeof scope.querySelectorAll !== "function") return;
  const rows = scope.querySelectorAll(THINKING_ROW_SELECTOR);
  // 「整页有没有运行行」只由整页口径更新（调用方都传 document）：
  // 轮播定时器靠它早退；按子树调用的未来场景不会误清。
  const wholePage = !root || root === (typeof document !== "undefined" ? document : null);
  if (!rows || !rows.length) { if (wholePage) thinkingRowsSeen = false; return; }
  if (wholePage) thinkingRowsSeen = true;
  const iconInfo = resolveActiveThinkingIcon();
  if (!iconInfo) return;
  const quotes = getThinkingWhaleQuotes();
  const replacement = quotes.length ? quotes[thinkingQuoteIdx % quotes.length] : "";
  const labels = thinkingReplaceableLabels(getAllThinkingWhaleQuotes());
  thinkingPatching = true;
  try {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row || (typeof row.closest === "function" && row.closest(".we-picker, .we-qp, .we-repo-panel"))) continue;
      adornThinkingRowIcon(row, iconInfo);
      rewriteThinkingRowLabel(row, replacement, labels);
    }
  } catch { /* ignore */ } finally {
    thinkingPatching = false;
  }
}

function restoreRunningStatuses() {
  if (typeof document === "undefined" || !document) return;
  thinkingPatching = true;
  try {
    // 清理残留或当前注入图标
    const icons = document.querySelectorAll("img[" + THINKING_ICON_ATTR + '], [data-we-thinking-live="1"], [data-we-thinking-quote="1"]');
    for (let i = 0; i < icons.length; i++) icons[i].remove();
    // 恢复原生 svg 容器显示
    const origs = document.querySelectorAll("[" + THINKING_ORIG_ICON_ATTR + "]");
    for (let i = 0; i < origs.length; i++) {
      origs[i].style.removeProperty("display");
      origs[i].removeAttribute(THINKING_ORIG_ICON_ATTR);
    }
    // 还原文案与 shimmer 属性（覆盖常规与新年全部语录，防止切出新年后旧贺岁文案无法还原）
    const quotes = getAllThinkingWhaleQuotes();
    const rows = document.querySelectorAll(THINKING_ROW_SELECTOR);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (typeof document.createTreeWalker === "function") {
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const origLabel = (thinkingOrigTextMap && thinkingOrigTextMap.get(node)) || THINKING_SOURCE_LABEL_ZH;
          const next = replaceThinkingLabelText(node.nodeValue, origLabel, quotes);
          if (next !== node.nodeValue) node.nodeValue = next;
        }
      }
      const shimmers = row.querySelectorAll("[" + THINKING_SHIMMER_ATTR + "]");
      for (let s = 0; s < shimmers.length; s++) {
        const el = shimmers[s];
        const origLabel = (thinkingOrigShimmerMap && thinkingOrigShimmerMap.get(el)) || THINKING_SOURCE_LABEL_ZH;
        const val = el.getAttribute(THINKING_SHIMMER_ATTR);
        const next = replaceThinkingLabelText(val, origLabel, quotes);
        if (next !== val) el.setAttribute(THINKING_SHIMMER_ATTR, next);
      }
    }
  } catch { /* ignore */ } finally {
    thinkingPatching = false;
  }
}

// ── 变更相关性判据 + 合帧（性能）────────────────────────────────────────────
// 旧实现：观察 `documentElement` 全子树（childList + characterData + attributes），
// 每个变更批次都同步 `adornRunningStatuses(document)` —— 先全文档
// `querySelectorAll("[data-chat-running]")`，命中行再 TreeWalker 全文替换。
// 流式输出期间正文每帧都在变（characterData 批次 20–60Hz），于是「每个 token 一批」
// 都要一次全文档查询；输入框打字（attributes/characterData）同理。
//
// 现在：① 先用**变更记录本身**做廉价判据（记录目标是否在运行行内 / 增删节点里有没有运行行），
// 正文流式（不在运行行内）直接返回；② 命中的批次用 rAF 合帧，一帧最多修补一次；
// ③ 页隐藏时不修补（rAF 本就不跑，回前台由轮播定时器/下一次变更补齐）。
// 判据只看记录、不做全文档查询 —— 修补的**语义不变**：标签/图标该何时更新还何时更新。
function thinkingTargetInRow(target) {
  if (!target) return false;
  const el = target.nodeType === 1 ? target : target.parentElement;
  if (!el) return false;
  try {
    if (el.matches && el.matches(THINKING_ROW_SELECTOR)) return true;
    return !!(el.closest && el.closest(THINKING_ROW_SELECTOR));
  } catch { return false; }
}
function thinkingNodeBearsRow(node, deep) {
  if (!node || node.nodeType !== 1) return false;
  try {
    if (node.matches && node.matches(THINKING_ROW_SELECTOR)) return true;
    return !!(deep && node.querySelector && node.querySelector(THINKING_ROW_SELECTOR));
  } catch { return false; }
}
function thinkingMutationsRelevant(records) {
  if (!records || !records.length) return false;
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (thinkingTargetInRow(rec.target)) return true;
    if (rec.type !== "childList") continue;
    const added = rec.addedNodes, removed = rec.removedNodes;
    // 新增子树里可能带着新出现的运行行（行是整体挂载的）⇒ 需要修补。
    for (let j = 0; added && j < added.length; j++) if (thinkingNodeBearsRow(added[j], true)) return true;
    // 被移除的节点可能已断连 ⇒ 只按节点自身判，不深入子树。
    for (let j = 0; removed && j < removed.length; j++) if (thinkingNodeBearsRow(removed[j], false)) return true;
  }
  return false;
}
function scheduleThinkingAdorn() {
  if (thinkingPatching) return;
  if (typeof requestAnimationFrame !== "function") { adornRunningStatuses(document); return; }
  if (thinkingAdornFrame) return;
  thinkingAdornFrame = requestAnimationFrame(() => {
    thinkingAdornFrame = 0;
    if (thinkingPatching) return;
    try { adornRunningStatuses(document); } catch { /* ignore */ }
  });
}

/** 思考态相关设置的廉价指纹（只读 selection，不做 DOM 查询）。 */
function thinkingSettingsSigOf() {
  try {
    const s = (typeof selection !== "undefined" && selection) || {};
    return [
      s.thinkingIndicatorEnabled === false ? "0" : "1",
      String(s.thinkingIndicatorMode || ""),
      String(s.thinkingIndicatorFile || ""),
      String(Number(s.thinkingIndicatorSize) || 36),
      s.thinkingIndicatorPixelCrisp === true ? "1" : "0",
    ].join("|");
  } catch { return ""; }
}

function syncThinkingIndicatorRuntime() {
  if (typeof document === "undefined" || !document.documentElement) return;
  // 显式切到「官方原生」（false）⇒ 不观察、不轮播、不留注入节点：直接走 dispose 把原生思考态还回去。
  if (typeof selection !== "undefined" && selection && selection.thinkingIndicatorEnabled === false) {
    disposeThinkingIndicatorRuntime();
    return;
  }
  // 设置变动（emit 链）需要**同步**反映（图标尺寸/自定义图/停用），保留同步语义；
  // 但 emit 很频繁（播放态/库存/切换/流式），而这里是全文档查询 ⇒ 只在「观察者刚装上」
  // 或「思考态相关字段真的变了」时同步修一次。其余 emit 交给观察者与轮播定时器。
  // （观察者装不上时 thinkingObserver 恒 null ⇒ 退回旧的"每次 emit 都修"行为，不影响正确性。）
  const settingsSig = thinkingSettingsSigOf();
  if (!thinkingObserver || settingsSig !== thinkingSettingsSig) {
    thinkingSettingsSig = settingsSig;
    adornRunningStatuses(document);
  }
  if (!thinkingObserver && typeof MutationObserver === "function") {
    try {
      thinkingObserver = new MutationObserver((records) => {
        if (thinkingPatching) return;
        if (!thinkingMutationsRelevant(records)) return;
        // 隐藏页不额外判断：合帧用的是 rAF，页隐藏时它本来就不跑，
        // 回到前台时排队的这一帧会补上（不会像旧实现那样在后台每批全扫一遍）。
        scheduleThinkingAdorn();
      });
      thinkingObserver.observe(document.documentElement, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: [THINKING_SHIMMER_ATTR],
      });
    } catch { thinkingObserver = null; }
  }
  if (!thinkingRuntimeSeasonalUnsub) {
    thinkingRuntimeSeasonalUnsub = subscribeThinkingSeasonalFestival(() => {
      thinkingQuoteIdx = 0;
      if (thinkingRowsSeen) scheduleThinkingAdorn();
    });
  }
  if (!thinkingQuoteTimer && typeof setInterval === "function") {
    thinkingQuoteTimer = setInterval(() => {
      // 没有运行行就没什么可轮播：跳过本轮（省一次全文档查询）。
      if (!thinkingRowsSeen) return;
      if (typeof document !== "undefined" && document.hidden) return;
      const quotes = getThinkingWhaleQuotes();
      thinkingQuoteIdx = (thinkingQuoteIdx + 1) % Math.max(1, quotes.length);
      scheduleThinkingAdorn();
    }, THINKING_QUOTE_INTERVAL_MS);
  }
}

function disposeThinkingIndicatorRuntime() {
  // 已排队但还没跑的合帧修补一并取消（否则停用后还会跑一次旧的修补）。
  if (thinkingAdornFrame) {
    try { if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(thinkingAdornFrame); } catch { /* ignore */ }
    thinkingAdornFrame = 0;
  }
  if (thinkingQuoteTimer && typeof clearInterval === "function") {
    clearInterval(thinkingQuoteTimer);
    thinkingQuoteTimer = null;
  }
  if (thinkingRuntimeSeasonalUnsub) {
    try { thinkingRuntimeSeasonalUnsub(); } catch { /* ignore */ }
    thinkingRuntimeSeasonalUnsub = null;
  }
  if (thinkingObserver) {
    try { thinkingObserver.disconnect(); } catch { /* ignore */ }
    thinkingObserver = null;
  }
  restoreRunningStatuses();
  thinkingRowsSeen = false;
  thinkingSettingsSig = "";   // 下次挂载必须同步修一次（新行可能已存在）
}

function ThinkingIndicatorCard(props) {
  const sel = props.sel || {};
  const compact = props.compact === true;
  const onMode = props.onThinkingIndicatorMode;
  const onSize = props.onThinkingIndicatorSize;
  const onCrisp = props.onThinkingIndicatorPixelCrisp;
  const onUpload = props.onUploadThinkingGif;
  const onReset = props.onResetThinkingGif;
  const onEnabled = props.onToggleThinkingIndicator;
  const fileRef = React.useRef(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errMsg, setErrMsg] = React.useState("");
  const [okMsg, setOkMsg] = React.useState("");
  const [quoteIndex, setQuoteIndex] = React.useState(0);
  const [seasonalFestival, setSeasonalFestival] = React.useState(() => readThinkingSeasonalFestival());

  React.useEffect(() => {
    setSeasonalFestival(readThinkingSeasonalFestival());
    return subscribeThinkingSeasonalFestival((next) => {
      setSeasonalFestival(next);
      setQuoteIndex(0);
    });
  }, []);

  const quotes = getThinkingWhaleQuotes(seasonalFestival);
  const activeQuote = quotes[quoteIndex % quotes.length] || weT("deep... deep... 正在深潜求索中");
  const quotesLen = Math.max(1, quotes.length);

  React.useEffect(() => {
    if (typeof setInterval !== "function") return undefined;
    const id = setInterval(() => {
      setQuoteIndex((i) => (i + 1) % quotesLen);
    }, THINKING_QUOTE_INTERVAL_MS);
    return () => { if (typeof clearInterval === "function") clearInterval(id); };
  }, [quotesLen]);

  const hasAsset = Boolean(sel.thinkingIndicatorFile);
  const enabled = sel.thinkingIndicatorEnabled === true;
  const sourceMode = !enabled
    ? "official"
    : (sel.thinkingIndicatorMode === "custom" && hasAsset ? "custom" : "default");
  // 图形类来源（默认大肥鱼 / 自定义动图）都可以调展示尺寸；只有回到官方原生、
  // 根本没有注入图标时才锁尺寸。像素锐利仍只属于自定义像素动图。
  const sizeLocked = sourceMode === "official";
  const crispLocked = sourceMode !== "custom";
  const sizePx = Math.max(28, Math.min(48, Number(sel.thinkingIndicatorSize) || 36));
  const crisp = sel.thinkingIndicatorPixelCrisp === true;
  const previewSrc = sourceMode === "custom" ? thinkingAssetUrl(sel.thinkingIndicatorFile) : thinkingDefaultUrl();
  const lockBadge = () => React.createElement("span", { className: "we-lock-x", "aria-hidden": "true" }, "×");
  const isBetaCard = props.isBeta === true;

  const selectSource = (nextSource) => {
    if (busy) return;
    if (nextSource === "official") {
      if (typeof onEnabled === "function") onEnabled(false);
      return;
    }
    if (nextSource === "custom") {
      if (!hasAsset) return;
      if (!enabled && typeof onEnabled === "function") onEnabled(true);
      if (typeof onMode === "function") onMode("custom");
      return;
    }
    if (!enabled && typeof onEnabled === "function") onEnabled(true);
    if (typeof onMode === "function") onMode("default");
  };

  const handleFile = async (file) => {
    if (!file || busy) return;
    setErrMsg(""); setOkMsg("");
    const ctype = inferThinkingFileMime(file);
    if (!ctype) {
      setErrMsg(weT("仅支持 GIF / PNG / WebP 动图或图标文件"));
      return;
    }
    if (file.size > THINKING_GIF_MAX_BYTES) {
      setErrMsg(weT("动图文件过大，上限 15 MB"));
      return;
    }
    setBusy(true);
    try {
      const dims = await probeThinkingImageDims(file);
      const res = await onUpload(file, dims);
      if (res && res.ok) {
        if (!enabled && typeof onEnabled === "function") onEnabled(true);
        setOkMsg(weT("已导入并启用思考态动图"));
      } else if (res && res.error) setErrMsg(res.error);
    } catch (e) {
      setErrMsg(String((e && e.message) || e || weT("导入失败")));
    }
    setBusy(false);
  };

  const statusText = sourceMode === "official"
    ? weT("官方原生")
    : (sourceMode === "custom" ? weT("自定义 · {px}px", { px: sizePx }) : weT("默认大肥鱼 · {px}px", { px: sizePx }));

  return React.createElement("div", {
    className: "we-picker__section" + (isBetaCard ? " we-beta-card" : ""),
    key: "thinking-indicator-section",
  },
    React.createElement("div", { className: "we-picker__section-head" },
      React.createElement("span", { className: "we-picker__section-label" },
        compact ? weT("思考态动图") : weT("思考态动图（Thinking Indicator）"),
        isBetaCard && React.createElement("span", { className: "we-beta-pill" }, "Beta")),
      React.createElement("span", { className: "we-pmx-status-pill" + (sourceMode !== "official" ? " is-on" : "") }, statusText),
    ),
    // 实时预览条（官方原生 / 大肥鱼 / 自定义实时所见即所得）
    React.createElement("div", { className: "we-thinking-preview-wrap" },
      sourceMode === "official"
        ? React.createElement("div", { className: "we-thinking-preview-row is-official" },
            React.createElement("span", { className: "we-thinking-official-dot", "aria-hidden": "true" }),
            React.createElement("span", { className: "we-thinking-preview-copy" },
              React.createElement("span", { className: "we-thinking-preview-quote" }, weT("深度求索中，用时")),
              React.createElement("span", { className: "we-thinking-preview-sec" }, weT("12秒")),
            ),
            React.createElement("span", { className: "we-thinking-official-tag" }, weT("DSH 默认原生")),
          )
        : React.createElement("div", { className: "we-thinking-preview-row" },
            React.createElement("span", { className: "we-thinking-preview-slot", "aria-hidden": "true" },
              React.createElement("img", {
                src: previewSrc, alt: "", draggable: false,
                className: "we-thinking-preview-img"
                  + (sourceMode === "custom" && crisp ? " is-pixel-crisp" : ""),
                style: { height: sizePx + "px", width: "auto", maxWidth: Math.round(sizePx * 1.65) + "px" },
              })),
            React.createElement("span", { className: "we-thinking-preview-copy" },
              React.createElement("span", { className: "we-thinking-preview-quote" }, activeQuote),
              React.createElement("span", { className: "we-thinking-preview-sec" }, weT("12秒")),
            ),
            React.createElement("button", {
              type: "button",
              className: "we-picker__btn we-thinking-next-quote",
              title: weT("切换下一条大肥鱼思考语录预览"),
              onClick: () => setQuoteIndex((i) => (i + 1) % quotes.length),
            }, weT("换一句")),
          ),
      sel.thinkingIndicatorMeta && sourceMode === "custom" && React.createElement("div", { className: "we-thinking-stats-row" },
        React.createElement("span", { className: "we-thinking-stats-badge" }, sel.thinkingIndicatorMeta),
        crisp && React.createElement("span", { className: "we-thinking-crisp-tag" }, weT("像素锐利")),
      ),
    ),
    // 拖拽上传区
    React.createElement("div", {
      className: "we-thinking-dropzone" + (dragOver ? " is-dragover" : ""),
      onDragOver: (e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true); },
      onDragLeave: (e) => { e.preventDefault(); e.stopPropagation(); setDragOver(false); },
      onDrop: (e) => {
        e.preventDefault(); e.stopPropagation(); setDragOver(false);
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) void handleFile(f);
      },
    },
      React.createElement("div", { className: "we-thinking-dropzone-text" },
        React.createElement("span", { className: "we-thinking-dropzone-title" },
          busy ? weT("正在导入思考态动图…") : (hasAsset ? weT("拖拽或点击替换自定义 GIF") : weT("拖拽或点击导入自定义 GIF"))),
        React.createElement("span", { className: "we-thinking-dropzone-hint" },
          weT("支持标准 GIF / PNG / WebP（≤ 15 MB），≤ 64px 像素小人自动开启像素锐利")),
      ),
      React.createElement("button", {
        type: "button", className: "we-picker__btn we-picker__rate--active we-thinking-upload-btn",
        disabled: busy,
        onClick: () => fileRef.current && fileRef.current.click(),
      }, busy ? weT("导入中…") : (hasAsset ? weT("更换 GIF") : weT("选择 GIF"))),
      React.createElement("input", {
        ref: fileRef, type: "file", accept: "image/gif,image/png,image/webp,.gif,.png,.webp",
        style: { display: "none" },
        onChange: (e) => {
          const f = e.target.files && e.target.files[0];
          try { e.target.value = ""; } catch { /* ignore */ }
          if (f) void handleFile(f);
        },
      }),
    ),
    // 展示来源（三态：官方原生 | 默认大肥鱼 | 自定义动图）
    React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap we-thinking-ctl" },
      ctlText(weT("展示来源")),
      React.createElement("div", { className: "we-thinking-seg" },
        React.createElement("button", {
          type: "button",
          className: "we-thinking-seg-btn" + (sourceMode === "official" ? " is-active" : ""),
          disabled: busy,
          onClick: () => selectSource("official"),
        }, weT("官方原生")),
        React.createElement("button", {
          type: "button",
          className: "we-thinking-seg-btn" + (sourceMode === "default" ? " is-active" : ""),
          disabled: busy,
          onClick: () => selectSource("default"),
        }, weT("默认大肥鱼")),
        React.createElement("button", {
          type: "button",
          className: "we-thinking-seg-btn"
            + (sourceMode === "custom" ? " is-active" : "")
            + (!hasAsset ? " is-locked" : ""),
          disabled: !hasAsset || busy,
          onClick: () => selectSource("custom"),
        }, !hasAsset && lockBadge(), weT("自定义动图")),
      ),
    ),
    // 展示尺寸（默认大肥鱼与自定义动图都可调；仅官方原生锁定）
    React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap we-thinking-ctl" },
      ctlText(weT("展示尺寸")),
      React.createElement("div", { className: "we-thinking-seg" },
        THINKING_SIZE_PRESETS.map((p) => React.createElement("button", {
          key: p.px, type: "button",
          className: "we-thinking-seg-btn"
            + (!sizeLocked && sizePx === p.px ? " is-active" : "")
            + (sizeLocked ? " is-locked" : ""),
          disabled: sizeLocked || busy,
          onClick: () => !sizeLocked && onSize(p.px),
        }, sizeLocked && lockBadge(), compact ? (p.px + "px") : p.label)),
      ),
    ),
    // 高级：细粒度尺寸微调与像素锐利仍收在独立折叠区，默认收起。
    React.createElement("details", { className: "we-picker__adv-fold we-thinking-adv", key: "thinking-advanced-fold" },
      React.createElement("summary", null, weT("高级")),
      React.createElement("div", { className: "we-picker__adv-fold-body" },
        // 尺寸微调（只淡滑轨、不暗化左侧标签，右端数值精确右对齐）
        React.createElement("div", { className: "we-thinking-slider-wrap" + (sizeLocked ? " is-locked" : "") },
          SliderRow(weT("尺寸微调"), 28, 48, 2, sizePx, sizeLocked ? () => {} : onSize, "px", "thinking-size", {
            disabled: sizeLocked || busy,
          }),
          sizeLocked && React.createElement("span", { className: "we-thinking-slider-lock" },
            lockBadge(), String(sizePx) + "px"),
        ),
        // 像素锐利模式：仅自定义动图可用；默认大肥鱼使用平滑缩放。
        React.createElement("div", { className: "we-thinking-crisp-row" + (crispLocked ? " is-locked" : "") },
          React.createElement("div", { className: "we-picker__ctl-text" },
            React.createElement("span", { className: "we-picker__ctl-label" }, weT("像素锐利模式")),
            React.createElement("span", { className: "we-picker__hint" },
              crispLocked
                ? weT("像素锐利模式仅用于自定义动图；默认大肥鱼使用平滑缩放")
                : weT("≤ 64px 像素风小人自动开启，保持清晰像素边缘不糊化")),
          ),
          crispLocked
            ? React.createElement("span", { className: "we-lock-switch", "aria-disabled": "true" },
                React.createElement("span", { className: "we-lock-switch-knob" }, "×"))
            : switchRow("", crisp, onCrisp, { key: "thinking-pixel-crisp", ariaLabel: weT("像素锐利模式") }),
        ),
      ),
    ),
    okMsg && React.createElement("div", { className: "we-picker__hint", role: "status" }, okMsg),
    errMsg && React.createElement("div", { className: "we-picker__hint", role: "alert", style: { color: "#ef4444" } }, errMsg),
  );
}

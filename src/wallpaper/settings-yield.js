/**
 * settings-yield.js — #476：宿主设置窗打开时，**壁纸侧让路**。
 *
 * ══ 症状与根因（issue #476 实测，Iris Xe / 4K60 视频壁纸）════════════════════════
 *   壁纸关：GPU ≈ 51.8%；打开设置窗：**92.3%**（+40pp）。把壁纸画布压到 12fps **无改善**
 *   ⇒ 成本不在画布绘制，而在宿主那层 1912×909 的全屏遮罩：它带
 *   `backdrop-filter: var(--dsw-mask-blur)`（本包把这条令牌重声明成模糊配方），遮罩背后
 *   是持续供帧的 4K 视频 ⇒ **每一帧都要对整屏重新采样一次深霜**。
 *
 * ══ 为什么"暂停壁纸"是首选（而不是继续压帧率）═════════════════════════════════
 *   压帧率只减少"新画面"，但遮罩的合成成本按**屏幕像素 × 霜半径**付，且静止帧与运动帧
 *   的合成器代价差距最大（静止后可复用上一帧的结果）。设置窗打开时用户根本在看设置面板，
 *   壁纸退成一张静态首帧观感上几乎无感 —— 这也是维护者在 issue 里给的首选方案。
 *
 * ══ 做法 ══════════════════════════════════════════════════════════════════════
 *   · 判据：宿主设置对话框在场 `[role="dialog"]:has([data-slot="settings.section"])`
 *     **且**玻璃在算值（`data-we-glass-page`）；
 *   · 落地：body 上打 `data-we-settings-yield`，然后 emit —— 播放侧已有的
 *     `isEffectivelyPlaying()`（经 `occlusionReason()`）会把 <video> / live 渲染页暂停，
 *     遮罩背后变成静态帧；关窗摘属性再 emit，播放恢复（`applyVideoPlayback` 原本就负责
 *     这条"暂停 → 恢复"的往返）。
 *   · 兜底：玻璃 CSS 另有一条 `body[data-we-glass-page][data-we-settings-yield]` 把
 *     `--dsw-mask-blur` 降到让路档（2px），万一壁纸还在动（图片/网页/场景壁纸），
 *     遮罩也不再按全尺寸深霜逐帧重采样。
 *
 * ══ 纪律 ══════════════════════════════════════════════════════════════════════
 *   · **不改 `nudgeWallpaperRepaint`**（#274 的白闪修复）：本文件只做"暂停/恢复播放"
 *     与一个标记，绝不碰合成层重建。
 *   · 用户自己的暂停意图（`selection.playing = false`）不受影响：让路是**叠加**的暂停，
 *     摘掉标记后回到用户原来的状态。
 *   · 无计时器常驻：只在 body 的子节点/相关属性变化时复核一次（设置窗是 portal 到 body
 *     的），另在每次 applyEffects 里再核一遍（设置变动必然经过那里）。
 */

/** 让路标记（body 级）。CSS 侧用它降遮罩霜，播放侧用 `settingsYieldActive()` 判暂停。 */
var SETTINGS_YIELD_ATTR = "data-we-settings-yield";
/** 宿主设置对话框的判据（与玻璃面认领用的那一条同源，见 glass-surfaces.js 的 candidates）。 */
var SETTINGS_DIALOG_SELECTOR = '[role="dialog"]:has([data-slot="settings.section"])';

var settingsYieldObserver = null;
var settingsYieldInstalled = false;
var settingsYieldProbeAt = 0;
var settingsYieldFrame = 0;
var settingsYieldFocusBound = false;

/** 当前是否处于"设置窗让路"状态。热路径只读一个属性，不做选择器查询。
 *  静态 DOM 桩（守卫/兼容 harness）的 body 不一定有 hasAttribute ⇒ 取不到就按"不在让路"。 */
function settingsYieldActive() {
  var body = typeof document !== "undefined" && document ? document.body : null;
  if (!body || typeof body.hasAttribute !== "function") return false;
  return body.hasAttribute(SETTINGS_YIELD_ATTR);
}

/**
 * 复核 + 落标记。返回 true 表示**状态变了**（调用方据此决定要不要 emit）。
 * 判据两半缺一不可：
 *   · 对话框在场：没有设置窗时不该让路（用户在别的浮层里看壁纸很正常）；
 *   · 玻璃在算值（`data-we-glass-page`）：玻璃关着就没有那层全屏霜，让路没必要 ——
 *     注意**不要**用 `data-we-glass-window`：那是玻璃面的**恒挂门控**（玻璃模式开着就有），
 *     它不代表"设置窗开着"。
 */
function syncSettingsYield() {
  if (typeof document === "undefined" || !document.body) return false;
  var body = document.body;
  if (typeof body.hasAttribute !== "function" || typeof body.setAttribute !== "function") return false;
  var should;
  try {
    should = body.hasAttribute("data-we-glass-page")
      && document.querySelector(SETTINGS_DIALOG_SELECTOR) !== null;
  } catch (e) {
    // `:has()` 在极老的引擎上不支持 ⇒ 判不出来就不让路（宁可不省电，也不要误暂停）。
    return false;
  }
  var now = body.hasAttribute(SETTINGS_YIELD_ATTR);
  if (should === now) return false;
  if (should) body.setAttribute(SETTINGS_YIELD_ATTR, "1");
  else body.removeAttribute(SETTINGS_YIELD_ATTR);
  return true;
}

/** 复核并在状态变化时 emit（emit → applyEffects/同步播放态，与其它设置的路径一致）。
 *  `throttle` 只给 applyEffects 的高频兜底用：observer / 首次安装必须立即复核；applyEffects
 *  在拖动与流式 emit 上很密，500ms 一次足够兜住 observer 漏掉的挂载，又不会每次 emit 都
 *  对 52k 节点文档跑一遍 `:has()`。 */
function refreshSettingsYield(opts) {
  var now = Date.now();
  if (opts && opts.throttle && now - settingsYieldProbeAt < 500) return;
  settingsYieldProbeAt = now;
  if (!syncSettingsYield()) return;
  try {
    if (typeof emit === "function") emit();
  } catch (e) { /* emit 失败不影响下一次复核 */ }
}

/** 焦点进入页面时低频补一次：宿主若把设置窗放在常驻 portal 根里（只切 hidden/open），
 *  body 的 childList 不会响；focusin 是这类挂载最便宜的外部信号。 */
function settingsYieldOnFocus() {
  refreshSettingsYield({ throttle: true });
}

/**
 * observer 用的一帧合并：host 在流式输出/弹层挂载时会在同一帧里连续改 body 的直接子节点，
 * 每批都跑一遍全文档 `:has()` 是纯重复。合并到下一帧仍然「即时」（同一帧内不会漏掉开合），
 * 但不改 `refreshSettingsYield` 本身的同步语义（focusin / 首次安装仍直接调它）。
 */
function scheduleSettingsYieldRefresh() {
  if (settingsYieldFrame) return;
  if (typeof requestAnimationFrame === "function") {
    try {
      settingsYieldFrame = requestAnimationFrame(function () {
        settingsYieldFrame = 0;
        refreshSettingsYield();
      });
      return;
    } catch (e) { settingsYieldFrame = 0; /* 回落到同步 */ }
  }
  refreshSettingsYield();
}

/**
 * 装观察者（幂等）。只看 body 的**直接子节点**与几个玻璃锚点属性：
 * 设置对话框是宿主 portal 到 body 的，子树级别的观察在 52k 节点页面上太贵。
 * 万一宿主改成更深层的挂载，`applyEffects` 那一侧还有一次复核兜底。
 */
function installSettingsYieldWatch() {
  if (settingsYieldInstalled || typeof document === "undefined" || !document.body) return;
  settingsYieldInstalled = true;
  try {
    if (typeof MutationObserver === "function") {
      settingsYieldObserver = new MutationObserver(function () { scheduleSettingsYieldRefresh(); });
      settingsYieldObserver.observe(document.body, {
        childList: true,
        attributes: true,
        attributeFilter: ["data-we-glass-page", "data-we-glass-fallback"],
      });
    }
  } catch (e) {
    settingsYieldObserver = null;
  }
  try {
    if (typeof document.addEventListener === "function" && !settingsYieldFocusBound) {
      document.addEventListener("focusin", settingsYieldOnFocus, true);
      settingsYieldFocusBound = true;
    }
  } catch (e) { /* 老引擎没有 focusin ⇒ 只靠 observer + applyEffects 兜底 */ }
  refreshSettingsYield();
}

/** 卸载（Fiber 注销 / 整包停用时由调用点成对调用）。 */
function disposeSettingsYield() {
  if (settingsYieldObserver) {
    try { settingsYieldObserver.disconnect(); } catch (e) { /* ignore */ }
    settingsYieldObserver = null;
  }
  if (settingsYieldFocusBound) {
    try {
      if (typeof document.removeEventListener === "function") document.removeEventListener("focusin", settingsYieldOnFocus, true);
    } catch (e) { /* ignore */ }
    settingsYieldFocusBound = false;
  }
  settingsYieldInstalled = false;
  settingsYieldProbeAt = 0;
  if (settingsYieldFrame) {
    try { if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(settingsYieldFrame); } catch (e) { /* ignore */ }
    settingsYieldFrame = 0;
  }
  try {
    if (typeof document !== "undefined" && document.body) document.body.removeAttribute(SETTINGS_YIELD_ATTR);
  } catch (e) { /* ignore */ }
}

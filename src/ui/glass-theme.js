/**
 * glass-theme.js — 把「玻璃」做成 DSH theme 服务里的**独立主题**（官方扩展点）。
 *
 * 背景（宿主契约见 @deepseek-ai/dsh-client-ui-theme 的 README「注册主题」）：
 *   · 宿主偏好只有 light / dark / system，持久化在 ui-theme 命名空间；
 *   · 主题是「token 覆盖层」：ctx.theme.register({ id, tokens }) 注册的 id 会折进活动快照
 *     （getTheme().active 带 id / colorScheme / tokens），每次发布伴随 theme/change；
 *   · 第三方 id **只在进程内有效**（setTheme 只对 light/dark/system 写盘）⇒ 插件要自己记住
 *     「上次选了玻璃」，启动后再 register + setTheme 一次。
 *
 * 所以本模块只做三件事，真源始终是宿主快照：
 *   1) 幂等注册玻璃主题 id；
 *   2) 用户显式选择时把意图写进宿主（玻璃 ⇒ register + setTheme(id)，浅/深 ⇒ setTheme(原生偏好)）；
 *   3) 订阅 theme/change，把快照回写成 body[data-we-theme-mode]，并把「外部接管」通知调用方
 *      （否则本地 themeMode 会留在旧值，下次启动又把用户手动选的深浅抢回来）。
 *
 * 配色契约：玻璃主题注册成**两个**宿主 theme id —— `wallpaper-glass`（colorScheme: 'dark'，
 * 深色底 + 浅字，默认档）与 `wallpaper-glass-light`（colorScheme: 'light'，浅色底 + 深字，
 * 隐藏高级档）。两者都不是自造第三套配色，而是**继承**宿主对应明暗档的底色与文字令牌；
 * 明暗只由注册时的 colorScheme 决定（宿主按它写 documentElement 的 color-scheme、body 的
 * data-ds-dark-theme 与整族令牌），缺这个字段时宿主按 undefined 处理 ⇒ 整片面板不透明浅底。
 * 玻璃的渲染配方由 CSS 的明暗孪生接管（浅色为基、[data-ds-dark-theme] 为深色档），所以
 * 切换 id 不需要动任何样式表。
 *
 * 服务缺席（低版本宿主没有 theme 服务）时全部函数返回 false / 空串，调用方退回本地属性兜底，
 * 行为与拆分前逐字节一致。
 *
 * 契约：本文件由 scripts/build-client.mjs 内联，与正文同处一个扁平作用域；不 import。
 * 只用浏览器全局时带 typeof 守卫；顶层只有 const / 函数声明。
 */
const GLASS_THEME_ID = "wallpaper-glass";
/** 浅色档的第二个 id：colorScheme: 'light'，与深色档同一套 token/门控，只是继承浅色令牌。 */
const GLASS_THEME_LIGHT_ID = "wallpaper-glass-light";
/** 两个玻璃 id 与各自继承的宿主配色档（注册顺序无关；ensure 一次注册两个）。 */
const GLASS_THEME_DEFS = [
  { id: GLASS_THEME_ID, colorScheme: "dark" },
  { id: GLASS_THEME_LIGHT_ID, colorScheme: "light" },
];

/**
 * 玻璃主题的 token 覆盖层（**扁平**表：ThemePresenter 直接 body.style.setProperty(name, value)，
 * 写成 { light, dark } 嵌套对象会被序列化成 "[object Object]" 写进自定义属性 ⇒ 令牌失效）。
 * 需要按明暗分档的覆盖层走另一条通道 ctx.theme.overrideTokens(source, { name: { light, dark } })。
 *
 * 只放「静态安全」的那一条：页面底色归零，壁纸与玻璃层才有得透。
 * 其余表面 token（--dsw-alias-bg-layer-1/2/3、button-elevated-fill 等）**故意留空**：
 * 它们的值依赖用户滑杆（玻璃透明度 / 玻璃颜色 / 可读性下限），ThemeDefinition 只能写静态值，
 * 硬写一套会把「同一张配方表」拆成两份真源；这一族由 glass-css.js 在
 * body[data-we-glass-page] 上统一接管（见该文件「表面令牌」注释）。
 */
const GLASS_THEME_TOKENS = {
  "--dsw-alias-bg-base": "transparent",
};

let glassThemeService = null;
let glassThemeRegistered = false;   // 两个玻璃 id 都已注册
let glassThemeUnsub = null;
let glassThemeDisposers = [];
let glassThemeLastApplied = "";   // 最后一次由**本插件**写进宿主的 preference / 主题 id（id 而不是模式串）
// 本插件是否把宿主偏好写成了 system（停用 / 卸载时要换回固定浅 / 深，避免 DSH 原生外观继续随 OS 变）。
let glassThemeWroteSystem = false;
// #632 皮肤主题共存：暂停前记下宿主原来的内建偏好；皮肤离场 / 开关关闭后恢复本插件选择。
let glassThemeRestorePreference = "";
let glassThemeSkinSuspended = false;
let glassThemeSkinPausedBaseline = null; // null = 未暂停；空串 = 暂停中，尚无宿主快照
let glassThemeExternalCb = null;
// 原生「外观」行的最近一次点击时刻：用户真的点了那三档就直接让位，不把它当宿主 adopt 回退。
let glassThemeNativeClickAt = 0;
let glassThemeNativeClickOff = null;
// auto 跟随系统时挂的媒体查询解绑句柄（dispose 时必须摘掉，否则重载会叠监听）。
let glassThemeSystemOff = null;
// 桌面壳把 html[data-ds-theme-source] 同步给 Electron nativeTheme；玻璃自定义 id 在台时宿主会把它
// 写成 active.colorScheme（dark/light），从而把 nativeTheme 钉死、prefers-color-scheme 不再跟随 OS。
// 玻璃明暗 auto（跟随外观）期间本插件临时把它保持为 system，让系统切换真正传入；离开 auto / 卸载时恢复。
let glassThemeSourceObserver = null;
let glassThemeSourceOverridden = false;
const GLASS_NATIVE_CLICK_WINDOW_MS = 2000;
// 自愈只处理「宿主把主题回退到内建 light/dark」这一种情况，而且必须有界：外部主题插件
// 也可能持续抢回。同一个进程里 10s 内最多重试三次，之后把主题模式追平并让路。
const GLASS_THEME_RECOVERY_WINDOW_MS = 10000;
const GLASS_THEME_RECOVERY_MAX_ATTEMPTS = 3;
let glassThemeRecoveryAt = [];
// DSH 0.4 的 setTheme 异步写盘完成后会 adopt() 把活动主题拉回已存储的内建偏好；这不是外部
// 抢回。玻璃主题真正稳定生效一小段时间后，清掉 10s 窗口内的重试预算，避免正常的 adopt
// 回拉被误判成第三方反复抢主题而提前熔断。立即被抢回的第三方仍受上面的 3 次上限约束。
const GLASS_THEME_STABLE_RESET_MS = 1000;
let glassThemeStableResetTimer = null;

/**
 * 最近一次读到的宿主**内建**偏好（'light' | 'dark' | 'system'）。
 * 只供停用 / 卸载 / 皮肤让路时恢复宿主原偏好使用；玻璃明暗的「跟随外观」已改为直接跟随系统
 * 明暗（与普通模式「跟随系统深浅」同一效果），不再用它推断玻璃档位（#665）。
 */
let glassThemeLastPreference = "";

/** 系统外观：auto 在「宿主偏好 = system」或「读不到内建偏好」时的解析结果。 */
function glassThemeSystemScheme() {
  try {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  } catch { /* 环境不支持媒体查询 ⇒ 按浅色（与宿主 system 的缺省一致） */ }
  return "light";
}

/** 只记录宿主内建偏好（供恢复路径使用）；自定义主题 id 不覆盖记录。 */
function glassThemeRememberNativePreference(snap) {
  const pref = snap && typeof snap.preference === "string" ? snap.preference : "";
  if (pref === "light" || pref === "dark" || pref === "system") glassThemeLastPreference = pref;
}

/** 桌面壳是否在跑（preload 会给 html 标 data-platform；Web 端没有）。 */
function glassThemeDesktopShell() {
  try {
    return typeof document !== "undefined" && document.documentElement
      && typeof document.documentElement.hasAttribute === "function"
      && document.documentElement.hasAttribute("data-platform");
  } catch { return false; }
}

/** 玻璃明暗 auto（跟随外观）= 跟随系统：需要桌面的 nativeTheme 保持 system 才能收到 OS 切换。 */
function glassThemeGlassAutoActive() {
  try {
    return typeof selection !== "undefined" && selection && selection.hostLoaded === true
      && selection.themeMode === "glass" && selection.glassScheme === "auto"
      && !(typeof glassThemeSkinPaused === "function" && glassThemeSkinPaused());
  } catch { return false; }
}

/** 宿主 ThemePresenter 会写到 html[data-ds-theme-source] 的等价值（用于离开 auto 时还原）。 */
function glassThemeHostThemeSourceValue() {
  const snap = glassThemeSnapshot();
  const pref = snap && typeof snap.preference === "string" ? snap.preference : "";
  if (pref === "system") return "system";
  const scheme = snap && snap.active
    && (snap.active.colorScheme === "light" || snap.active.colorScheme === "dark")
    ? snap.active.colorScheme : "";
  return scheme;
}

function glassThemeSyncDesktopThemeSource() {
  try {
    if (typeof document === "undefined" || !document.documentElement) return;
    const el = document.documentElement;
    const override = glassThemeDesktopShell() && glassThemeGlassAutoActive();
    if (override) {
      glassThemeSourceOverridden = true;
      if (!glassThemeSourceObserver && typeof MutationObserver === "function"
        && typeof el.getAttribute === "function" && typeof el.setAttribute === "function") {
        glassThemeSourceObserver = new MutationObserver(() => {
          try {
            if (glassThemeGlassAutoActive() && el.getAttribute("data-ds-theme-source") !== "system") {
              el.setAttribute("data-ds-theme-source", "system");
            }
          } catch { /* best effort */ }
        });
        glassThemeSourceObserver.observe(el, { attributes: true, attributeFilter: ["data-ds-theme-source"] });
      }
      if (typeof el.getAttribute === "function" && el.getAttribute("data-ds-theme-source") !== "system"
        && typeof el.setAttribute === "function") {
        el.setAttribute("data-ds-theme-source", "system");
      }
      return;
    }
    if (glassThemeSourceObserver) {
      try { glassThemeSourceObserver.disconnect(); } catch { /* ignore */ }
      glassThemeSourceObserver = null;
    }
    if (glassThemeSourceOverridden) {
      glassThemeSourceOverridden = false;
      const value = glassThemeHostThemeSourceValue();
      if (value && typeof el.setAttribute === "function") el.setAttribute("data-ds-theme-source", value);
    }
  } catch { /* 宿主属性桥只是增强，失败不影响主题主路径 */ }
}

/** 插件设置是否开启「跟随系统深浅」。 */
function glassThemeFollowSystemOn() {
  try {
    return typeof selection !== "undefined" && selection && selection.themeFollowSystem === true;
  } catch { return false; }
}

/**
 * 主题模式的实际生效值：glass 原样；浅/深在开启「跟随系统深浅」时解析为宿主当前档。
 * 宿主偏好 = system 时直接取宿主快照的活动档（宿主已按 OS 解析）；否则读系统媒体查询。
 * 系统只决定浅色 / 深色，不会把主题带进玻璃态。
 */
function glassThemeEffectiveMode(mode) {
  const m = (mode === "light" || mode === "dark") ? mode : "glass";
  if (m !== "glass" && glassThemeFollowSystemOn()) {
    const snap = glassThemeSnapshot();
    if (snap && snap.preference === "system" && snap.active) {
      if (snap.active.id === "light" || snap.active.id === "dark") return snap.active.id;
      if (snap.active.colorScheme === "light" || snap.active.colorScheme === "dark") return snap.active.colorScheme;
    }
    return glassThemeSystemScheme();
  }
  return m;
}

/**
 * 玻璃明暗的 'auto'（「跟随外观」）= 与普通模式「跟随系统深浅」同一效果：
 * 直接按系统 prefers-color-scheme 解析浅 / 深玻璃档。玻璃在台时宿主 preference 是自定义主题 id，
 * 且可能被 adopt / 宿主固定外观污染，因此不再用 preference / 旧缓存决定玻璃档（#665）。
 * 宿主主题服务缺席时回落 dark（没有服务就没有 id 可切）。
 */
function glassThemeAutoScheme() {
  if (!glassThemeService) return "dark";
  return glassThemeSystemScheme();
}

/**
 * 设置里的玻璃明暗档
 * 未知值 / 未加载一律回 dark —— 与「默认 dark、老配置零迁移」同一条口径。
 */
function glassThemeSchemeOfSelection() {
  try {
    const sel = typeof selection !== "undefined" && selection ? selection : null;
    const raw = sel && typeof sel.glassScheme === "string" ? sel.glassScheme : "";
    if (raw === "light") return "light";
    if (raw === "auto") return glassThemeAutoScheme();
  } catch { /* fallthrough */ }
  return "dark";
}

/** 当前该用的宿主 theme id（两档各一个 id）。 */
function glassThemeTargetId() {
  return glassThemeSchemeOfSelection() === "light" ? GLASS_THEME_LIGHT_ID : GLASS_THEME_ID;
}

/** 这个 id 是不是玻璃主题（深/浅两档都算「玻璃」）。 */
function glassThemeIsGlassId(id) {
  return id === GLASS_THEME_ID || id === GLASS_THEME_LIGHT_ID;
}

/** 既不是本插件的玻璃主题、也不是宿主内建浅/深色的 id：属于别的插件明确接管。 */
function glassThemeIsForeignId(id) {
  return Boolean(id) && !glassThemeIsGlassId(id) && id !== "light" && id !== "dark";
}

/** 当前快照的活动主题是不是别的插件注册的自定义主题。 */
function glassThemeForeignActive(snap) {
  const active = (snap || glassThemeSnapshot())?.active;
  return Boolean(active && glassThemeIsForeignId(active.id));
}

/**
 * 当前**生效**的玻璃明暗档：优先看宿主快照的活动 id（外部可能把主题切到另一档），
 * 快照不在玻璃态时回落到设置值 —— 文字阴影记忆与面板显示都用这一个口径。
 */
function glassThemeCurrentScheme() {
  const snap = glassThemeSnapshot();
  const id = snap && snap.active ? snap.active.id : "";
  if (id === "light" || id === GLASS_THEME_LIGHT_ID) return "light";
  if (id === "dark" || id === GLASS_THEME_ID) return "dark";
  return glassThemeSchemeOfSelection();
}

/** 宿主 theme 服务是否可用（换主题 id 的能力依赖它；面板据此决定隐藏/显示浅色玻璃行）。 */
function glassThemeAvailable() {
  return Boolean(glassThemeService);
}

/** 原生「外观」行的接管提示文案（CSS 伪元素读 --we-theme-takeover-hint；只提示、不强制）。 */
function glassThemeSyncTakeoverHint() {
  try {
    if (typeof document === "undefined" || !document.documentElement) return;
    if (glassThemeSkinPaused()) {
      document.documentElement.style.removeProperty("--we-theme-takeover-hint");
      return;
    }
    if (typeof weT !== "function") return;
    document.documentElement.style.setProperty(
      "--we-theme-takeover-hint",
      JSON.stringify(weT("已被DSH Wallpaper Engine接管")),
    );
  } catch { /* 纯提示，失败不影响主路径 */ }
}

/**
 * 玻璃态文字阴影的"上次选择"（localStorage，按机器；null = 从未进过玻璃态）。
 * 深/浅两档**分开记**：浅色玻璃是深字，黑阴影会把正文糊掉，所以浅档首次进入默认关。
 */
const GLASS_TEXT_SHADOW_KEY = "dsh-wallpaper-engine:glass-text-shadow";
const GLASS_TEXT_SHADOW_LIGHT_KEY = "dsh-wallpaper-engine:glass-text-shadow:light";
/** 进入玻璃前（浅/深色下）的文字阴影值：离开玻璃时恢复，避免"逛一圈玻璃"污染原模式。 */
const GLASS_TEXT_SHADOW_PREV_KEY = "dsh-wallpaper-engine:glass-text-shadow-prev";
// 本次页面会话里"已经在玻璃态"：enter 只跑一次，避免每次 applyEffects 都覆盖 prev。
let glassThemeShadowSession = false;

/** 某一档玻璃态的文字阴影记忆键。 */
function glassTextShadowKeyOf(scheme) {
  return scheme === "light" ? GLASS_TEXT_SHADOW_LIGHT_KEY : GLASS_TEXT_SHADOW_KEY;
}

/** 某一档玻璃态首次进入时该不该默认开文字阴影（深色开、浅色关）。 */
function glassTextShadowDefault(scheme) {
  return scheme !== "light";
}

/** 记住某一档玻璃态下的文字阴影选择（只在玻璃态调用）。 */
function glassThemeRememberTextShadow(on, scheme) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(glassTextShadowKeyOf(scheme || glassThemeCurrentScheme()), on === true ? "1" : "0");
    }
  } catch { /* 只是记忆，失败不影响主路径 */ }
}

/** 读某一档玻璃态的文字阴影选择：null = 从未进过该档（首次取 glassTextShadowDefault）。 */
function glassThemeRememberedTextShadow(scheme) {
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(glassTextShadowKeyOf(scheme)) : null;
    return v === null ? null : v === "1";
  } catch { return null; }
}

/**
 * 进入玻璃态：首次按该档默认 / 之后恢复该档上次的选择。
 * opts.fromBoot：启动恢复不覆盖「进入玻璃前的浅/深色原值」——否则重启后切回浅色会拿到玻璃里的值。
 */
function glassThemeEnterTextShadow(opts) {
  try {
    if (typeof selection === "undefined" || !selection || typeof setSetting !== "function") return;
    if (glassThemeSkinPaused()) return;
    if (glassThemeShadowSession) return;   // 已在玻璃态会话里：重复调用会覆盖"进入前原值"
    if (!(opts && opts.fromBoot === true)) {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(GLASS_TEXT_SHADOW_PREV_KEY, selection.textShadow === true ? "1" : "0");
        }
      } catch { /* 记忆失败不阻断下面的默认开启 */ }
    }
    glassThemeShadowSession = true;
    const scheme = glassThemeSchemeOfSelection();
    const remembered = glassThemeRememberedTextShadow(scheme);
    const want = remembered === null ? glassTextShadowDefault(scheme) : remembered;
    if ((selection.textShadow === true) !== want) setSetting("textShadow", want);
  } catch { /* 可读性增强，失败不影响主题 */ }
}

/**
 * 在玻璃态内部切换明暗档：把当前阴影记到**旧档**，再按**新档**的记忆/默认落一次。
 * 两档共用同一个 textShadow 值，不这么做的话从深色玻璃切到浅色会带着黑阴影过去。
 */
function glassThemeSwapTextShadow(from, to) {
  try {
    if (typeof selection === "undefined" || !selection || typeof setSetting !== "function") return;
    if (from === to) return;
    glassThemeRememberTextShadow(selection.textShadow === true, from);
    const remembered = glassThemeRememberedTextShadow(to);
    const want = remembered === null ? glassTextShadowDefault(to) : remembered;
    if ((selection.textShadow === true) !== want) setSetting("textShadow", want);
  } catch { /* 可读性增强，失败不影响主题 */ }
}

/** 离开玻璃态：记住这次玻璃里的选择（记到当时的档），并把浅/深色恢复到进入玻璃前的值。 */
function glassThemeLeaveTextShadow() {
  try {
    if (typeof selection === "undefined" || !selection) return;
    glassThemeShadowSession = false;
    glassThemeRememberTextShadow(selection.textShadow === true, glassThemeCurrentScheme());
    let prev = null;
    try { prev = typeof localStorage !== "undefined" ? localStorage.getItem(GLASS_TEXT_SHADOW_PREV_KEY) : null; } catch { /* ignore */ }
    if (prev !== null && typeof setSetting === "function") setSetting("textShadow", prev === "1");
  } catch { /* ignore */ }
}

/** 当前快照（拿不到就 null，绝不抛）。 */
function glassThemeSnapshot() {
  try {
    return glassThemeService && typeof glassThemeService.getTheme === "function"
      ? glassThemeService.getTheme() : null;
  } catch { return null; }
}

/** #632：皮肤主题共存是否正在暂停本插件的主题接管（无第三方皮肤时恒 false）。 */
function glassThemeSkinPaused() {
  try {
    return typeof skinThemeYieldActive === "function" && skinThemeYieldActive() === true;
  } catch { return false; }
}

/** 本插件接管前宿主的内建主题偏好，供皮肤在台上期间原样退回。 */
function glassThemeNativeRestoreTarget() {
  const snap = glassThemeSnapshot();
  const pref = snap && typeof snap.preference === "string" ? snap.preference : "";
  if (pref === "light" || pref === "dark" || pref === "system") return pref;
  const active = snap && snap.active;
  const id = active && typeof active.id === "string" ? active.id : "";
  if (id === "light" || id === "dark") return id;
  if (glassThemeLastPreference === "light" || glassThemeLastPreference === "dark"
    || glassThemeLastPreference === "system") return glassThemeLastPreference;
  if (active && active.colorScheme === "light") return "light";
  if (active && active.colorScheme === "dark") return "dark";
  return "";
}

/** 第一次真正 setTheme 之前只记一次原偏好；之后本插件内的模式切换不覆盖它。 */
function glassThemeRememberBeforeWrite() {
  if (glassThemeRestorePreference) return;
  const back = glassThemeNativeRestoreTarget();
  if (back) glassThemeRestorePreference = back;
}

// 宿主将 system 解析成 light / dark。比较偏好才能区分系统翻转与用户改选固定明暗；
// 自定义主题仍按活动 id 辨认，避免把外部主题当成内建的跟随系统。
function glassThemeSkinChoice(snap) {
  const id = snap && snap.active && typeof snap.active.id === "string" ? snap.active.id : "";
  return (id === "light" || id === "dark") && snap.preference === "system" ? "system" : id;
}

/**
 * #632：皮肤接管主题时退回本插件改过的宿主主题，并摘掉主题令牌门。
 * 只退自己当前仍占着的主题；宿主已被用户 / 别的主题改走时只清记账、不抢回。
 */
function glassThemeReleaseForSkin() {
  glassThemeDisarmStableReset();
  try {
    if (typeof document !== "undefined" && document.body
      && typeof document.body.removeAttribute === "function") {
      document.body.removeAttribute("data-we-theme-mode");
    }
  } catch { /* 主题标记摘除失败不影响退回宿主主题 */ }
  try {
    if (typeof document !== "undefined" && document.documentElement && document.documentElement.style) {
      document.documentElement.style.removeProperty("--we-theme-takeover-hint");
    }
  } catch { /* 纯提示 */ }
  const snap = glassThemeSnapshot();
  const choice = glassThemeSkinChoice(snap);
  if (glassThemeSkinPausedBaseline === null) {
    // 进入暂停期时记住宿主选择，并保留离场后恢复本插件主题的意图。
    glassThemeSkinSuspended = true;
    glassThemeSkinPausedBaseline = choice;
  } else if (glassThemePausedExternalChoice(snap)) {
    return;
  }
  const theme = glassThemeService;
  if (!theme || typeof theme.setTheme !== "function") {
    if (!glassThemeLastApplied) glassThemeRestorePreference = "";
    return;
  }
  if (!glassThemeLastApplied) { glassThemeRestorePreference = ""; return; }
  if (snap && snap.active && choice !== glassThemeLastApplied) {
    glassThemeLastApplied = "";
    glassThemeRestorePreference = "";
    // release 前宿主已经被外部主题接管：这不是本插件让路后仍应由我们抢回的状态。
    glassThemeSkinSuspended = false;
    glassThemeSkinPausedBaseline = choice;
    return;
  }
  const back = glassThemeRestorePreference || glassThemeNativeRestoreTarget();
  if (!back) {
    glassThemeLastApplied = "";
    glassThemeSkinPausedBaseline = choice;
    return;
  }
  const prevApplied = glassThemeLastApplied;
  try {
    glassThemeLastApplied = "";
    glassThemeRestorePreference = "";
    glassThemeSkinPausedBaseline = back;
    theme.setTheme(back);
  } catch {
    glassThemeLastApplied = prevApplied;
    glassThemeRestorePreference = back;
    glassThemeSkinPausedBaseline = choice;
  }
}

/**
 * #632 审阅：暂停期间宿主活动主题离开本插件退回的基线，说明用户 / 皮肤中心在外面选了
 * 新主题。记录该选择并取消“离场后强制恢复插件主题”，避免恢复时把它覆盖回去。
 * 本插件 release 自己 setTheme 出的基线事件不会命中这里。
 */
function glassThemePausedExternalChoice(snap) {
  try {
    if (glassThemeSkinPausedBaseline === null) return false;
    const choice = glassThemeSkinChoice(snap);
    if (!choice || choice === glassThemeSkinPausedBaseline) return false;
    const firstSnapshot = glassThemeSkinPausedBaseline === "";
    glassThemeSkinPausedBaseline = choice;
    if (firstSnapshot) return false;
    glassThemeSkinSuspended = false;
    glassThemeLastApplied = "";
    glassThemeRestorePreference = "";
    try {
      if (typeof document !== "undefined" && document.documentElement) {
        document.documentElement.style.removeProperty("--we-theme-takeover-hint");
      }
    } catch { /* 纯提示，失败不影响追平 */ }
    if (glassThemeExternalCb) glassThemeExternalCb(glassThemeModeOf(snap), snap);
    return true;
  } catch { return false; }
}

function glassThemeDisarmStableReset() {
  if (glassThemeStableResetTimer === null) return;
  try { clearTimeout(glassThemeStableResetTimer); } catch { /* ignore */ }
  glassThemeStableResetTimer = null;
}

function glassThemeArmStableReset() {
  if (glassThemeStableResetTimer !== null || typeof setTimeout !== "function") return;
  try {
    glassThemeStableResetTimer = setTimeout(() => {
      glassThemeStableResetTimer = null;
      const snap = glassThemeSnapshot();
      if (snap && snap.active && glassThemeIsGlassId(snap.active.id)) {
        glassThemeRecoveryAt = [];
      }
    }, GLASS_THEME_STABLE_RESET_MS);
  } catch { glassThemeStableResetTimer = null; }
}

/** 快照 → 插件三态：两个玻璃 id 都算 "glass"，否则按 colorScheme 给 light / dark。 */
function glassThemeModeOf(snap) {
  const active = snap && snap.active;
  if (!active) return "";
  if (glassThemeIsGlassId(active.id)) return "glass";
  return active.colorScheme === "dark" ? "dark" : "light";
}

/** 当前生效的三态（读宿主快照；服务缺席返回 ""，调用方自己回退到设置值）。 */
function glassThemeCurrentMode() {
  return glassThemeModeOf(glassThemeSnapshot());
}

/** 把快照回写到 DOM（唯一写 data-we-theme-mode 的地方）。返回写入的模式。 */
function glassThemePaint(snap) {
  if (glassThemeSkinPaused()) {
    try {
      if (typeof document !== "undefined" && document.body
        && typeof document.body.removeAttribute === "function") {
        document.body.removeAttribute("data-we-theme-mode");
      }
    } catch { /* 共存让路：皮肤在台上时不得留下主题模式门 */ }
    return "";
  }
  const mode = glassThemeModeOf(snap || glassThemeSnapshot());
  if (mode && typeof document !== "undefined" && document.body) {
    const cur = typeof document.body.getAttribute === "function"
      ? document.body.getAttribute("data-we-theme-mode") : "";
    if (cur !== mode) document.body.setAttribute("data-we-theme-mode", mode);
  }
  glassThemeSyncDesktopThemeSource();
  return mode;
}

/**
 * 主题被外部接管时让路：把按钮上的“已接管”提示撤掉，通知设置层把 themeMode 追平为
 * light/dark（之后 applyEffects / reassert 都不会再把 glass 按回来）。宿主设置已合并、
 * 且活动主题确实不是本插件时才动（无 selection 的纯事件夹具仍允许通知），返回是否真的让路。
 */
function glassThemeYieldExternal(snap, opts) {
  try {
    if (typeof selection !== "undefined" && selection && selection.hostLoaded !== true) return false;
    const currentSnap = snap || glassThemeSnapshot();
    const activeId = currentSnap && currentSnap.active ? currentSnap.active.id : "";
    if (!activeId || glassThemeIsGlassId(activeId)) return false;
    // #665：玻璃明暗「跟随外观」= 跟随系统明暗。宿主 native light/dark 快照（启动 adopt、
    // 自愈预算耗尽、宿主回拉偏好）不是外部主题接管，不得把 themeMode 从 glass 永久写成
    // light/dark；只有用户主动点 DSH 原生外观（allowNative）才让路。第三方自定义主题 id
    // 不受此豁免，仍照旧让路。
    if (typeof selection !== "undefined" && selection && selection.themeMode === "glass"
      && selection.glassScheme === "auto" && !(opts && opts.allowNative)
      && (activeId === "light" || activeId === "dark")) return false;
    glassThemeLastApplied = "";
    glassThemeRestorePreference = "";
    try {
      if (typeof document !== "undefined" && document.documentElement) {
        document.documentElement.style.removeProperty("--we-theme-takeover-hint");
      }
    } catch { /* 纯提示，失败不影响让路 */ }
    if (glassThemeExternalCb) glassThemeExternalCb(glassThemeModeOf(currentSnap), currentSnap);
    return true;
  } catch { return false; }
}

/**
 * 幂等注册玻璃主题。返回是否可用。
 * tokens 先留空：玻璃的材质由插件 CSS 负责，这里要的是「一个可被 setTheme / 快照识别的主题 id」；
 * tokens 是扁平表（ThemePresenter 直接 body.style.setProperty(name, value)）；要按明暗分档的
 * 覆盖层得走 ctx.theme.overrideTokens(source, { "--dsw-xxx": { light, dark } })，那是另一条通道。
 */
function glassThemeEnsure() {
  const theme = glassThemeService;
  if (!theme || typeof theme.register !== "function") return false;
  if (glassThemeRegistered) return true;
  // 两个 id 一次注册完（register 会 publish 一次 theme/change，所以必须在订阅之前做完）。
  // 某一个 id 已被别的实例占住时 register 抛错：不算致命 —— 只要服务在，另一个仍可用，
  // 快照认这个 id 也照样算「玻璃」（与拆分前单 id 的容忍口径一致）。
  let anyRegistered = false;
  for (const def of GLASS_THEME_DEFS) {
    try {
      const dispose = theme.register({ id: def.id, colorScheme: def.colorScheme, tokens: GLASS_THEME_TOKENS });
      if (typeof dispose === "function") glassThemeDisposers.push(dispose);
      anyRegistered = true;
    } catch { /* 该 id 已被别的实例注册：交给下面的快照判据 */ }
  }
  glassThemeRegistered = anyRegistered || glassThemeModeOf(glassThemeSnapshot()) === "glass";
  return glassThemeRegistered;
}

/**
 * 应用三态意图。
 *   explicit=true  ：用户点选 / 套预设 —— 真写宿主（玻璃 ⇒ 注册 + setTheme(按档取 id)，浅/深 ⇒ setTheme）；
 *   explicit=false ：设置变动回显 —— 只按快照回写 DOM，绝不覆盖用户刚在 DSH 外观里做的选择。
 * @returns {boolean} 主题服务是否可用（false ⇒ 调用方走本地属性兜底）
 */
function glassThemeApply(mode, opts) {
  if (glassThemeSkinPaused()) {
    glassThemeReleaseForSkin();
    return true;
  }
  if (!glassThemeSkinSuspended) glassThemeSkinPausedBaseline = null;
  const theme = glassThemeService;
  if (!theme || typeof theme.setTheme !== "function") return false;
  let effectiveOpts = opts;
  if (glassThemeSkinSuspended && (Boolean(opts && opts.explicit)
    || (typeof selection !== "undefined" && selection && selection.hostLoaded === true))) {
    // #632：暂停期结束 / 开关关闭 ⇒ 本次不是普通回显，重新把用户选择落到宿主一次。
    glassThemeSkinSuspended = false;
    glassThemeSkinPausedBaseline = null;
    glassThemeRecoveryAt = [];
    effectiveOpts = Object.assign({}, opts, { explicit: true });
  }
  const explicit = Boolean(effectiveOpts && effectiveOpts.explicit);
  glassThemeRememberNativePreference(glassThemeSnapshot());
  // 跟随系统深浅时写到宿主的是偏好 'system'（不是解析后的 light/dark）：
  // 桌面壳会把偏好同步给 Electron nativeTheme；只有 system 才会让系统深浅变化
  // 真正传到渲染层，再由宿主解析出 light / dark 主题。
  let next = (mode === "light" || mode === "dark") ? mode : (mode === "system" ? "system" : "glass");
  if (next !== "glass" && glassThemeFollowSystemOn()) next = "system";
  else if (next === "system") next = glassThemeSystemScheme();
  if (!explicit) { glassThemePaint(); return true; }
  try {
    if (next === "glass") {
      // 另一个插件的自定义主题正在台上：不先抢一次，再把对方逼回来。服务仍可用 ⇒ 走
      // 让路通知后返回 true，调用方不会把 data-we-theme-mode 错写成 glass。
      if (glassThemeForeignActive() && glassThemeYieldExternal()) {
        glassThemePaint();
        return true;
      }
      if (!(effectiveOpts && effectiveOpts.fromReassert)) glassThemeRecoveryAt = [];
      if (!glassThemeEnsure()) return false;
      // 目标 id 由 glassScheme 决定（'auto' 在 glassThemeTargetId 里已解析成 light / dark）：
      // 深色档 = 历史 id（老配置零迁移），浅色档 = 第二个 id。
      const target = glassThemeTargetId();
      if (glassThemeLastApplied !== target) {
        // 档位真的变了才动阴影记忆：从「上一次落的档」算起（不是从设置值），这样 auto 因系统
        // 明暗翻转而改档时，黑阴影也能留在深色档。lastApplied 空 = 首次进玻璃（上一档是宿主的
        // 浅/深主题，不是玻璃档）⇒ 不搬：搬了会把原生模式的阴影写进某一档玻璃的记忆里。
        const prevScheme = glassThemeLastApplied === GLASS_THEME_LIGHT_ID ? "light"
          : glassThemeLastApplied === GLASS_THEME_ID ? "dark" : "";
        glassThemeLastApplied = target;
        if (prevScheme) glassThemeSwapTextShadow(prevScheme, target === GLASS_THEME_LIGHT_ID ? "light" : "dark");
        glassThemeRememberBeforeWrite();
        glassThemeWroteSystem = false;
        theme.setTheme(target);
      }
    } else {
      // 用户显式写固定浅 / 深或开启跟随时重算自愈预算；自愈自身（fromReassert）不重置，
      // 否则和外部主题竞争时每次重试都会清零预算 ⇒ 无限来回 setTheme。
      if (!(effectiveOpts && effectiveOpts.fromReassert)) glassThemeRecoveryAt = [];
      glassThemeWroteSystem = next === "system";
      if (glassThemeLastApplied !== next) {
        glassThemeLastApplied = next;
        glassThemeRememberBeforeWrite();
        theme.setTheme(next);
      }
    }
    glassThemePaint();
    glassThemeSyncTakeoverHint();
    return true;
  } catch { glassThemeLastApplied = ""; return false; }
}

/** 事件是否落在原生「外观」行的主题按钮上（结构选择器，和 CSS 注记同源）。 */
function glassThemeIsNativeThemeRowClick(ev) {
  try {
    const t = ev && ev.target;
    if (!t || typeof t.closest !== "function") return false;
    return Boolean(t.closest('[data-slot="settings.general.item"]') && t.closest("button[aria-pressed]"));
  } catch { return false; }
}

/** 捕获期记录原生行的点击；只绑定一次，dispose 时解绑。 */
function glassThemeBindNativeClick() {
  if (glassThemeNativeClickOff || typeof document === "undefined") return;
  const onDown = (ev) => { if (glassThemeIsNativeThemeRowClick(ev)) glassThemeNativeClickAt = Date.now(); };
  try {
    document.addEventListener("pointerdown", onDown, true);
    glassThemeNativeClickOff = () => { try { document.removeEventListener("pointerdown", onDown, true); } catch { /* ignore */ } };
  } catch { /* 绑定失败：退化为总是让位（不抢） */ }
}

/**
 * 'auto'（跟随外观）与普通模式「跟随系统深浅」同一效果：按系统 prefers-color-scheme 选玻璃档。
 * 宿主**不会**替我们 publish —— 它的 `prefers-color-scheme` 监听只在 `preference === "system"`
 * 时动作，而玻璃在台时 preference 已是自定义 id。所以自己挂一条媒体查询：只在本插件设置是
 * auto、且玻璃在台时重算目标 id 并切过去。解析走 glassThemeAutoScheme（系统明暗）。
 */
function glassThemeBindSystemScheme() {
  if (glassThemeSystemOff || typeof window === "undefined"
    || typeof window.matchMedia !== "function") return;
  try {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    if (!mq || typeof mq.addEventListener !== "function") return;
    const onChange = () => {
      try {
        if (typeof selection === "undefined" || !selection) return;
        if (glassThemeSkinPaused()) return;
        if (selection.themeMode === "glass") {
          if (selection.glassScheme !== "auto") return;
          // 置空 lastApplied：让 apply 把「换档」当成真换档，阴影记忆才会从旧档搬到新档。
          glassThemeLastApplied = "";
          glassThemeApply("glass", { explicit: true });
          glassThemePaint();
          return;
        }
        // 普通浅 / 深模式跟随系统：只在用户开启「跟随系统深浅」时动作。
        // 宿主偏好已是 system ⇒ 宿主 ThemeRuntime 自己会按 OS 解析并发布 theme/change
        // （上面的订阅负责回写 DOM），这里直接让路，避免同一次切换被处理两遍。
        if (!glassThemeFollowSystemOn()) return;
        const snap = glassThemeSnapshot();
        if (snap && snap.preference === "system") return;
        const resolved = glassThemeEffectiveMode(selection.themeMode);
        const applied = glassThemeApply("system", { explicit: true });
        if (!applied && typeof document !== "undefined" && document.body) {
          document.body.setAttribute("data-we-theme-mode", resolved);
        }
        glassThemePaint();
        if (typeof applyEffects === "function") applyEffects();
        if (typeof emit === "function") emit();
      } catch { /* 跟随失败不影响主路径：下次 applyEffects 还会重算 */ }
    };
    mq.addEventListener("change", onChange);
    glassThemeSystemOff = () => { try { mq.removeEventListener("change", onChange); } catch { /* ignore */ } };
  } catch { /* 绑定失败：auto 退化为「宿主内建偏好 + 启动时解析」 */ }
}

/**
 * 幂等自愈：插件设置是玻璃、但宿主快照不是玻璃（启动竞态 / 宿主 adopt 把偏好打回 light|dark）
 * **或停在另一个玻璃档**（设置换成浅色、宿主还在深色 id）时，重新 register+setTheme 一次。
 * 只在设置仍是 glass 时动作 ⇒ 用户点原生三档让位后不会被抢回。外部插件注册的自定义
 * 主题（如 catppuccin-*）明确接管时不自愈、直接让路；对宿主内建主题的回退也只在
 * GLASS_THEME_RECOVERY_WINDOW_MS 内最多重试 GLASS_THEME_RECOVERY_MAX_ATTEMPTS 次。
 */
function glassThemeReassert() {
  try {
    if (glassThemeSkinPaused()) return false;
    // 启动竞态：宿主设置还没合并时 selection 是本地缓存/默认值（默认 glass），
    // 这时抢回玻璃会在浅/深模式用户那里闪一下玻璃再恢复。必须等 hostLoaded。
    if (typeof selection === "undefined" || !selection || selection.hostLoaded !== true) return false;
    if (!glassThemeService) return false;
    const snap = glassThemeSnapshot();
    const activeId = snap && snap.active ? snap.active.id : "";
    // 跟随系统：存的值仍是 light / dark（显隐由系统决定）；宿主偏好落到固定档时写回 system。
    // 别的插件自定义主题（活动 id 非内建）不抢，沿用原有让路纪律。
    if (selection.themeMode !== "glass") {
      if (!glassThemeFollowSystemOn()) return false;
      const pref = snap && typeof snap.preference === "string" ? snap.preference : "";
      // 宿主偏好已经是 system：系统深浅切换由宿主负责，插件无需再写。
      if (pref === "system") return false;
      if (activeId !== "light" && activeId !== "dark") return false;
      // 与玻璃路径共用同一份有界预算：外部主题（或宿主 adopt）持续把偏好写成固定档时
      // 最多重试 3 次 / 10s；超限后返回 false，由 attach 的让路路径把 themeMode 追平并退出跟随。
      const now = Date.now();
      glassThemeRecoveryAt = glassThemeRecoveryAt.filter((at) => now - at < GLASS_THEME_RECOVERY_WINDOW_MS);
      if (glassThemeRecoveryAt.length >= GLASS_THEME_RECOVERY_MAX_ATTEMPTS) return false;
      glassThemeRecoveryAt.push(now);
      glassThemeLastApplied = "";
      return glassThemeApply("system", { explicit: true, fromReassert: true });
    }
    // 玻璃子包未跑：玻璃主题不可用，别抢回一个没有配方的主题。
    if (typeof glassComponentAvailable === "function" && !glassComponentAvailable()) return false;
    const target = glassThemeTargetId();
    if (activeId === target) return false;
    if (glassThemeIsForeignId(activeId)) {
      glassThemeLastApplied = "";
      return false;
    }
    if (!glassThemeIsGlassId(activeId)) {
      const now = Date.now();
      glassThemeRecoveryAt = glassThemeRecoveryAt.filter((at) => now - at < GLASS_THEME_RECOVERY_WINDOW_MS);
      if (glassThemeRecoveryAt.length >= GLASS_THEME_RECOVERY_MAX_ATTEMPTS) return false;
      glassThemeRecoveryAt.push(now);
    }
    glassThemeLastApplied = "";
    return glassThemeApply("glass", { explicit: true, fromReassert: true });
  } catch { return false; }
}

/**
 * 接上主题服务并订阅 theme/change。
 * opts.onExternal(mode)：快照变化不是本插件写的那次（用户改了 DSH 外观 / 别的插件接管）时回调，
 * 用于把本地 themeMode 追平成快照值 —— 与 theme-follow 的「用户接管就让位」同一条纪律。
 */
function glassThemeAttach(theme, ctx, opts) {
  try {
    if (!theme || typeof theme.setTheme !== "function") return false;
    glassThemeService = theme;
    glassThemeExternalCb = opts && typeof opts.onExternal === "function" ? opts.onExternal : null;
    glassThemeEnsure();
    glassThemeRememberNativePreference(glassThemeSnapshot());
    glassThemeBindNativeClick();
    glassThemeBindSystemScheme();
    if (!glassThemeUnsub && ctx && typeof ctx.on === "function") {
      glassThemeUnsub = ctx.on("theme/change", (snap) => {
        const mode = glassThemeModeOf(snap);
        if (!mode) return;
        glassThemeRememberNativePreference(snap);
        if (glassThemeSkinPaused()) {
          glassThemeDisarmStableReset();
          glassThemePausedExternalChoice(snap);
          glassThemePaint(snap);
          return;
        }
        // ── 跟随系统深浅：宿主偏好 = system 时，OS 明暗切换由宿主解析成 light / dark
        // 并发布 theme/change（preference 仍是 system）。这是跟随自身，不是外部接管：
        // 对齐 lastApplied、回写 DOM 并刷新面板，绝不改写用户的 themeMode / 开关。
        if (typeof selection !== "undefined" && selection && selection.hostLoaded === true
          && selection.themeFollowSystem === true && selection.themeMode !== "glass"
          && snap && snap.preference === "system") {
          glassThemeLastApplied = "system";
          // 解析出的明暗档真的变了才 emit：重复 publish / 与明暗档无关的主题变化不再触发整面板重渲染。
          const prevPainted = typeof document !== "undefined" && document.body
            && typeof document.body.getAttribute === "function"
            ? document.body.getAttribute("data-we-theme-mode") : "";
          glassThemePaint(snap);
          if (prevPainted !== mode && typeof emit === "function") emit();
          return;
        }
        // 比较**活动 id**而不是模式串：玻璃有两档（两个 id），拿 "glass" 跟 id 比永远不等，
        // 一旦双 id 落地就会把本插件自己的切换当成「外部接管」，每次自切都多写一遍设置。
        const activeId = snap && snap.active ? snap.active.id : "";
        if (!glassThemeIsGlassId(activeId)) glassThemeDisarmStableReset();
        else if (activeId === glassThemeLastApplied) glassThemeArmStableReset();
        if (activeId !== glassThemeLastApplied) {
          // 启动尚未合并宿主设置：既不抢回玻璃，也不把快照追平成 themeMode ——
          // 否则默认值 glass 会在浅/深用户启动时闪一帧玻璃，或把用户的玻璃设置改成浅/深。
          if (typeof selection !== "undefined" && selection && selection.hostLoaded !== true) {
            glassThemePaint(snap);
            return;
          }
          // 用户点了原生三档就直接让位；没点过时只对宿主内建浅/深色的回退有限自愈。
          // 第三方自定义主题由 glassThemeReassert 判为让路，继续交给统一的追平入口。
          const userPickedNative = Date.now() - glassThemeNativeClickAt <= GLASS_NATIVE_CLICK_WINDOW_MS;
          if (!userPickedNative && glassThemeReassert()) { glassThemePaint(); return; }
          glassThemeLastApplied = "";
          glassThemeYieldExternal(snap, { allowNative: userPickedNative });
        }
        glassThemePaint(snap);
      });
    }
    glassThemePaint();
    return true;
  } catch { return false; }
}

/**
 * 直接写宿主偏好（浅/深），不碰玻璃主题的记账与 DOM 快照回写。
 * themeFollow 移除后，首装作者深色与预设的主题段都走这里；服务缺席返回 false（调用方自行忽略）。
 */
function glassThemeSetHostPreference(preference) {
  const pref = String(preference || "").trim();
  if (pref !== "dark" && pref !== "light") return false;
  if (glassThemeSkinPaused()) return false;
  const theme = glassThemeService;
  if (!theme || typeof theme.setTheme !== "function") return false;
  try {
    const snap = typeof theme.getTheme === "function" ? theme.getTheme() : null;
    const current = snap && snap.preference;
    if (current !== pref) {
      // DSH 0.4：setTheme(pref) 的异步写盘完成后会 adopt() 把活动主题拉回宿主偏好；
      // 插件在预设/首装里先写宿主偏好、再切玻璃主题时，这次回拉不是用户接管，应重算自愈预算。
      glassThemeRecoveryAt = [];
      theme.setTheme(pref);
    }
    return true;
  } catch { return false; }
}

/**
 * 停用 / 卸载时要写回的固定浅 / 深档：优先用户保存的 themeMode，其次进入前记住的宿主偏好，
 * 再退到当前快照 / 系统外观。只返回 light / dark —— 留给宿主的必须是一个不会再随 OS 变的固定偏好。
 */
function glassThemeFixedRestorePreference() {
  try {
    if (typeof selection !== "undefined" && selection
      && (selection.themeMode === "light" || selection.themeMode === "dark")) return selection.themeMode;
    if (glassThemeRestorePreference === "light" || glassThemeRestorePreference === "dark") return glassThemeRestorePreference;
    const snap = glassThemeSnapshot();
    const id = snap && snap.active ? snap.active.id : "";
    if (id === "light" || id === "dark") return id;
    const scheme = snap && snap.active ? snap.active.colorScheme : "";
    if (scheme === "light" || scheme === "dark") return scheme;
  } catch { /* ignore */ }
  return glassThemeSystemScheme();
}

/** 卸载 / 禁用：解订阅 + 注销主题 id（让宿主回落到持久化的 light / dark / system）。 */
function glassThemeDispose() {
  glassThemeDisarmStableReset();
  try { if (typeof glassThemeUnsub === "function") glassThemeUnsub(); } catch { /* ignore */ }
  glassThemeUnsub = null;
  try { if (glassThemeNativeClickOff) glassThemeNativeClickOff(); } catch { /* ignore */ }
  glassThemeNativeClickOff = null;
  glassThemeNativeClickAt = 0;
  try { if (glassThemeSystemOff) glassThemeSystemOff(); } catch { /* ignore */ }
  glassThemeSystemOff = null;
  try { if (glassThemeSourceObserver) glassThemeSourceObserver.disconnect(); } catch { /* ignore */ }
  glassThemeSourceObserver = null;
  if (glassThemeSourceOverridden) {
    glassThemeSourceOverridden = false;
    try {
      const value = glassThemeHostThemeSourceValue();
      if (value && typeof document !== "undefined" && document.documentElement
        && typeof document.documentElement.setAttribute === "function") {
        document.documentElement.setAttribute("data-ds-theme-source", value);
      }
    } catch { /* ignore */ }
  }
  // 跟随模式会把宿主偏好写成 system（宿主会持久化 light / dark / system）。停用 / 卸载 / HMR 清理时
  // 必须换回固定浅 / 深，否则插件不在了 DSH 原生外观仍会随 OS 变。订阅已摘，写回不会反噬插件状态。
  try {
    const theme = glassThemeService;
    if (theme && typeof theme.setTheme === "function"
      && (glassThemeWroteSystem || glassThemeFollowSystemOn())) {
      const snap = typeof theme.getTheme === "function" ? theme.getTheme() : null;
      if (snap && snap.preference === "system") theme.setTheme(glassThemeFixedRestorePreference());
    }
  } catch { /* 恢复失败不阻断注销；宿主下次启动仍会读持久化偏好 */ }
  for (const dispose of glassThemeDisposers) { try { dispose(); } catch { /* ignore */ } }
  glassThemeDisposers = [];
  glassThemeRegistered = false;
  glassThemeService = null;
  glassThemeLastApplied = "";
  glassThemeRestorePreference = "";
  glassThemeSkinSuspended = false;
  glassThemeSkinPausedBaseline = null;
  glassThemeExternalCb = null;
  glassThemeRecoveryAt = [];
  glassThemeWroteSystem = false;
  try { if (typeof document !== "undefined" && document.documentElement) document.documentElement.style.removeProperty("--we-theme-takeover-hint"); } catch { /* ignore */ }
}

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
 * 配色契约：玻璃主题以 colorScheme: 'dark' 注册 —— 它**继承深色模式的底色与文字令牌**，而不是
 * 自造第三套配色。缺这个字段时宿主按 undefined 处理：documentElement 的 color-scheme、body 的
 * data-ds-dark-theme 与整族深色令牌一起消失，表现就是「玻璃态下面板大量不透明」。
 *
 * 服务缺席（低版本宿主没有 theme 服务）时全部函数返回 false / 空串，调用方退回本地属性兜底，
 * 行为与拆分前逐字节一致。
 *
 * 契约：本文件由 scripts/build-client.mjs 内联，与正文同处一个扁平作用域；不 import。
 * 只用浏览器全局时带 typeof 守卫；顶层只有 const / 函数声明。
 */
const GLASS_THEME_ID = "wallpaper-glass";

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
let glassThemeRegistered = false;
let glassThemeUnsub = null;
let glassThemeDisposers = [];
let glassThemeLastApplied = "";   // 最后一次由**本插件**写进宿主的 preference / 主题 id
let glassThemeExternalCb = null;
// 原生「外观」行的最近一次点击时刻：只有用户真的点了那三档才允许让位（否则视作宿主 adopt 回退，重新抢回玻璃）。
let glassThemeNativeClickAt = 0;
let glassThemeNativeClickOff = null;
const GLASS_NATIVE_CLICK_WINDOW_MS = 2000;

/** 原生「外观」行的接管提示文案（CSS 伪元素读 --we-theme-takeover-hint；只提示、不强制）。 */
function glassThemeSyncTakeoverHint() {
  try {
    if (typeof document === "undefined" || !document.documentElement) return;
    if (typeof weT !== "function") return;
    document.documentElement.style.setProperty(
      "--we-theme-takeover-hint",
      JSON.stringify(weT("主题已被 DSH Wallpaper Engine 接管，请勿在此处修改")),
    );
  } catch { /* 纯提示，失败不影响主路径 */ }
}

/** 玻璃态文字阴影的"上次选择"（localStorage，按机器；null = 从未进过玻璃态）。 */
const GLASS_TEXT_SHADOW_KEY = "dsh-wallpaper-engine:glass-text-shadow";
/** 进入玻璃前（浅/深色下）的文字阴影值：离开玻璃时恢复，避免"逛一圈玻璃"污染原模式。 */
const GLASS_TEXT_SHADOW_PREV_KEY = "dsh-wallpaper-engine:glass-text-shadow-prev";
// 本次页面会话里"已经在玻璃态"：enter 只跑一次，避免每次 applyEffects 都覆盖 prev。
let glassThemeShadowSession = false;

/** 记住玻璃态下的文字阴影选择（只在玻璃态调用）。 */
function glassThemeRememberTextShadow(on) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(GLASS_TEXT_SHADOW_KEY, on === true ? "1" : "0");
  } catch { /* 只是记忆，失败不影响主路径 */ }
}

/** 读上次玻璃态的文字阴影选择：null = 从未进过玻璃态（首次应默认开）。 */
function glassThemeRememberedTextShadow() {
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(GLASS_TEXT_SHADOW_KEY) : null;
    return v === null ? null : v === "1";
  } catch { return null; }
}

/**
 * 进入玻璃态：首次默认开 / 之后恢复上次玻璃态里的选择。
 * opts.fromBoot：启动恢复不覆盖「进入玻璃前的浅/深色原值」——否则重启后切回浅色会拿到玻璃里的值。
 */
function glassThemeEnterTextShadow(opts) {
  try {
    if (typeof selection === "undefined" || !selection || typeof setSetting !== "function") return;
    if (glassThemeShadowSession) return;   // 已在玻璃态会话里：重复调用会覆盖"进入前原值"
    if (!(opts && opts.fromBoot === true)) {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(GLASS_TEXT_SHADOW_PREV_KEY, selection.textShadow === true ? "1" : "0");
        }
      } catch { /* 记忆失败不阻断下面的默认开启 */ }
    }
    glassThemeShadowSession = true;
    const remembered = glassThemeRememberedTextShadow();
    const want = remembered === null ? true : remembered;
    if ((selection.textShadow === true) !== want) setSetting("textShadow", want);
  } catch { /* 可读性增强，失败不影响主题 */ }
}

/** 离开玻璃态：记住这次玻璃里的选择，并把浅/深色恢复到进入玻璃前的值。 */
function glassThemeLeaveTextShadow() {
  try {
    if (typeof selection === "undefined" || !selection) return;
    glassThemeShadowSession = false;
    glassThemeRememberTextShadow(selection.textShadow === true);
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

/** 快照 → 插件三态：玻璃主题 id ⇒ "glass"，否则按 colorScheme 给 light / dark。 */
function glassThemeModeOf(snap) {
  const active = snap && snap.active;
  if (!active) return "";
  if (active.id === GLASS_THEME_ID) return "glass";
  return active.colorScheme === "dark" ? "dark" : "light";
}

/** 当前生效的三态（读宿主快照；服务缺席返回 ""，调用方自己回退到设置值）。 */
function glassThemeCurrentMode() {
  return glassThemeModeOf(glassThemeSnapshot());
}

/** 把快照回写到 DOM（唯一写 data-we-theme-mode 的地方）。返回写入的模式。 */
function glassThemePaint(snap) {
  const mode = glassThemeModeOf(snap || glassThemeSnapshot());
  if (mode && typeof document !== "undefined" && document.body) {
    const cur = typeof document.body.getAttribute === "function"
      ? document.body.getAttribute("data-we-theme-mode") : "";
    if (cur !== mode) document.body.setAttribute("data-we-theme-mode", mode);
  }
  return mode;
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
  try {
    const dispose = theme.register({ id: GLASS_THEME_ID, colorScheme: "dark", tokens: GLASS_THEME_TOKENS });
    if (typeof dispose === "function") glassThemeDisposers.push(dispose);
    glassThemeRegistered = true;
    return true;
  } catch {
    // 已有别的实例注册过同 id：只要快照认这个 id 就算可用
    glassThemeRegistered = glassThemeModeOf(glassThemeSnapshot()) === "glass" || glassThemeRegistered;
    return glassThemeRegistered;
  }
}

/**
 * 应用三态意图。
 *   explicit=true  ：用户点选 / 套预设 —— 真写宿主（玻璃 ⇒ 注册 + setTheme(id)，浅/深 ⇒ setTheme）；
 *   explicit=false ：设置变动回显 —— 只按快照回写 DOM，绝不覆盖用户刚在 DSH 外观里做的选择。
 * @returns {boolean} 主题服务是否可用（false ⇒ 调用方走本地属性兜底）
 */
function glassThemeApply(mode, opts) {
  const explicit = Boolean(opts && opts.explicit);
  const next = (mode === "light" || mode === "dark") ? mode : "glass";
  const theme = glassThemeService;
  if (!theme || typeof theme.setTheme !== "function") return false;
  if (!explicit) { glassThemePaint(); return true; }
  try {
    if (next === "glass") {
      if (!glassThemeEnsure()) return false;
      if (glassThemeLastApplied !== GLASS_THEME_ID) {
        glassThemeLastApplied = GLASS_THEME_ID;
        theme.setTheme(GLASS_THEME_ID);
      }
    } else if (glassThemeLastApplied !== next) {
      glassThemeLastApplied = next;
      theme.setTheme(next);
    }
    glassThemePaint();
    glassThemeSyncTakeoverHint();
    return true;
  } catch { return false; }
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
 * 幂等自愈：插件设置是玻璃、但宿主快照不是玻璃（启动竞态 / 宿主 adopt 把偏好打回 light|dark）时，
 * 重新 register+setTheme 一次。只在设置仍是 glass 时动作 ⇒ 用户点原生三档让位后不会被抢回。
 */
function glassThemeReassert() {
  try {
    // 启动竞态：宿主设置还没合并时 selection 是本地缓存/默认值（默认 glass），
    // 这时抢回玻璃会在浅/深模式用户那里闪一下玻璃再恢复。必须等 hostLoaded。
    if (typeof selection === "undefined" || !selection || selection.hostLoaded !== true) return false;
    // 玻璃子包未跑：玻璃主题不可用，别抢回一个没有配方的主题。
    if (typeof glassComponentAvailable === "function" && !glassComponentAvailable()) return false;
    if (selection.themeMode !== "glass") return false;
    if (!glassThemeService) return false;
    if (glassThemeModeOf(glassThemeSnapshot()) === "glass") return false;
    glassThemeLastApplied = "";
    return glassThemeApply("glass", { explicit: true });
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
    glassThemeBindNativeClick();
    if (!glassThemeUnsub && ctx && typeof ctx.on === "function") {
      glassThemeUnsub = ctx.on("theme/change", (snap) => {
        const mode = glassThemeModeOf(snap);
        if (!mode) return;
        if (mode !== glassThemeLastApplied) {
          // 启动尚未合并宿主设置：既不抢回玻璃，也不把快照追平成 themeMode ——
          // 否则默认值 glass 会在浅/深用户启动时闪一帧玻璃，或把用户的玻璃设置改成浅/深。
          if (typeof selection !== "undefined" && selection && selection.hostLoaded !== true) {
            glassThemePaint(snap);
            return;
          }
          // 只有用户真的点了原生三档才让位；否则是宿主 adopt 回退（或启动竞态），重新抢回玻璃。
          const userPickedNative = Date.now() - glassThemeNativeClickAt <= GLASS_NATIVE_CLICK_WINDOW_MS;
          if (!userPickedNative && glassThemeReassert()) { glassThemePaint(); return; }
          glassThemeLastApplied = "";
          if (glassThemeExternalCb) { try { glassThemeExternalCb(mode); } catch { /* 追平失败不影响绘制 */ } }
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
  const theme = glassThemeService;
  if (!theme || typeof theme.setTheme !== "function") return false;
  try {
    const snap = typeof theme.getTheme === "function" ? theme.getTheme() : null;
    const current = snap && snap.preference;
    if (current !== pref) theme.setTheme(pref);
    return true;
  } catch { return false; }
}

/** 卸载 / 禁用：解订阅 + 注销主题 id（让宿主回落到持久化的 light / dark / system）。 */
function glassThemeDispose() {
  try { if (typeof glassThemeUnsub === "function") glassThemeUnsub(); } catch { /* ignore */ }
  glassThemeUnsub = null;
  try { if (glassThemeNativeClickOff) glassThemeNativeClickOff(); } catch { /* ignore */ }
  glassThemeNativeClickOff = null;
  glassThemeNativeClickAt = 0;
  for (const dispose of glassThemeDisposers) { try { dispose(); } catch { /* ignore */ } }
  glassThemeDisposers = [];
  glassThemeRegistered = false;
  glassThemeService = null;
  glassThemeLastApplied = "";
  glassThemeExternalCb = null;
  try { if (typeof document !== "undefined" && document.documentElement) document.documentElement.style.removeProperty("--we-theme-takeover-hint"); } catch { /* ignore */ }
}

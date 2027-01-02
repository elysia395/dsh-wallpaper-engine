/**
 * glass.js — **玻璃后端的唯一落点**：取值解析 + 各面釉层变量 + 门控属性。
 *
 * 为什么单开一个文件：它的**输入输出是封闭的** —— 只需要 `selection` 与
 * `document.body.style`，外加两个纯函数（`weClampSurfaceColor` 顶层共享、`toRgbTriple` 本文件）。
 * 于是 ⑪/⑫/⑬ 三组守卫读的"写了什么"有了**单一归属**。
 *
 * 契约（三条，都是实测换来的，推导过程属历史，见 CHANGELOG 与 git 历史）：
 *   ① **每档都算出值并写出**（`applyGlass` 里没有任何 `removeProperty`）——"不写"永远不等于
 *      "撤销"：CSS 的 `var(--x, 兜底)` 只在 `--x` **未定义**时取兜底，而写到 body 上的变量
 *      一直是"已定义"的。
 *   ② **门控属性恒挂**（`data-we-glass-page` / `-chat` / `-window` / `-floaters` **不可关**；`data-we-left-sidebar`、
 *      `data-we-titlebar-glass`、`data-we-sidebar-glass`），与"用谁的值"**正交**：关掉只是让那组规则整组不匹配。
 *   ③ **读谁只在这里决定**：`glassValue(面, 参数, 自己的键, 全局的键)`；UI 只翻开关，不动接线。
 *
 * ⚠️ 本文件**不读** `selection` 以外的状态。`norm` / `denorm` / `toRgbTriple` 是本文件内的
 *    工具；`weClampSurfaceColor` 经主包显式键集从 host 取（玻璃是独立 bundle，不存在主包工厂
 *    作用域 —— 裸符号会运行期 ReferenceError；见 packages/glass/src/client.js 的解构）。
 */

// RGB 三元组：给 rgba() 槽位用（消息气泡 / 输入框的白釉染色）。
// ⚠️ 下标 [0,2,4] —— 6 位 hex 不带 '#'，[1,3,5] 是带 '#' 时代的错位写法。
// （本函数同时服务 `effects.js` 的全局 `--we-surface-tint-rgb-*`，所以放在顶层而不是 applyGlass 里。）
const toRgbTriple = (hex) => {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || ""));
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(", ") : "255, 255, 255";
};

/**
 * 门控属性是否已经是目标值。只在**真浏览器**上省掉同值 setAttribute（同值写同样会
 * 产生 MutationRecord，把玻璃表面观察者再排一轮）；判据桩/老引擎没有 getAttribute 时
 * 一律当作"没写过"，仍然照常写 —— 不改变任何一档的最终 DOM 状态。
 */
function glassBodyAttrIs(attr, value) {
  try { return document.body.getAttribute(attr) === value; } catch { return false; }
}

/** 侧边栏四角圆角 / 直角与浅深色非玻璃态、Beta 内圆角互斥的同步。 */
function syncLegacySidebarCorners(selection, s, nonGlassMode) {
  if (nonGlassMode || selection.glassInnerCornersBeta === true) {
    document.body.removeAttribute("data-we-left-sidebar-radius");
    document.body.removeAttribute("data-we-right-sidebar-radius");
    document.body.removeAttribute("data-we-left-sidebar-square");
    document.body.removeAttribute("data-we-right-sidebar-square");
    s.removeProperty("--we-left-sidebar-radius");
    s.removeProperty("--we-right-sidebar-radius");
    return;
  }
  const px = (v) => (v === "6" || v === "12" || v === "20") ? v + "px" : "";
  const tokens = (tl, tr, br, bl) => [tl && "tl", tr && "tr", br && "br", bl && "bl"].filter(Boolean).join(" ");
  const leftR = px(selection.leftSidebarCornerRadius);
  const rightR = px(selection.rightSidebarCornerRadius);
  if (leftR) { s.setProperty("--we-left-sidebar-radius", leftR); document.body.setAttribute("data-we-left-sidebar-radius", "on"); }
  else { document.body.removeAttribute("data-we-left-sidebar-radius"); s.removeProperty("--we-left-sidebar-radius"); }
  if (rightR) { s.setProperty("--we-right-sidebar-radius", rightR); document.body.setAttribute("data-we-right-sidebar-radius", "on"); }
  else { document.body.removeAttribute("data-we-right-sidebar-radius"); s.removeProperty("--we-right-sidebar-radius"); }
  const leftSq = tokens(selection.leftSidebarSquareTL, selection.leftSidebarSquareTR, selection.leftSidebarSquareBR, selection.leftSidebarSquareBL);
  const rightSq = tokens(selection.rightSidebarSquareTL, selection.rightSidebarSquareTR, selection.rightSidebarSquareBR, selection.rightSidebarSquareBL);
  if (leftSq) document.body.setAttribute("data-we-left-sidebar-square", leftSq);
  else document.body.removeAttribute("data-we-left-sidebar-square");
  if (rightSq) document.body.setAttribute("data-we-right-sidebar-square", rightSq);
  else document.body.removeAttribute("data-we-right-sidebar-square");
}

/** 每次 applyEffects 调用一次：把每个玻璃面的值算出来并写出，再挂/摘门控属性。 */
function applyGlass(selection, s, options) {
  // ── 「皮肤在台上」的让路态：整族门控摘掉、本函数一概不挂（互操作块见 src/client.js）──
  // 这里是唯一会整族摘门控的路径。
  if (typeof skinYieldActive === "function" && skinYieldActive()) {
    for (const attr of ["data-we-glass-page", "data-we-glass-chat", "data-we-glass-window",
      "data-we-left-sidebar", "data-we-left-sidebar-follow", "data-we-titlebar-glass", "data-we-sidebar-glass", "data-we-sidebar-fullclear", "data-we-glass-floaters",
      "data-we-floater-solid", "data-we-market-sticky"]) {
      document.body.removeAttribute(attr);
    }
    return;
  }
  // ── 「开屏不接管」让路态（glassBootHold）─────────────────────────────────
  // 首屏 / 开屏阶段整族门控先不挂：宿主与第三方 boot 动画都按原生亮度播完，不被
  // 玻璃的令牌映射压暗、也不吃雾罩。放行由玻璃行为层（glass-layer.js 的
  // glassBootHoldActive）负责 —— 首次交互或 10s 上限任一先到，放行后它重跑 sync。
  // ⚠️ 这里**不写**任何 --we-* 变量就返回：扣留期玻璃本就不该渲染，写值只会让
  //   「属性没挂、变量却新鲜」这种半态更难推理。
  if (options && options.bootHold) {
    for (const attr of ["data-we-glass-page", "data-we-glass-chat", "data-we-glass-window",
      "data-we-glass-floaters", "data-we-left-sidebar", "data-we-left-sidebar-follow",
      "data-we-titlebar-glass", "data-we-sidebar-glass", "data-we-sidebar-fullclear",
      "data-we-floater-solid", "data-we-market-sticky"]) {
      document.body.removeAttribute(attr);
    }
    return;
  }
  // ── 三态主题模式（浅色 / 深色 / 玻璃）：显式切到浅色或深色时退出液态玻璃 ──
  // 注意：packages/glass 是独立子包，作用域内访问不到主包的 glassThemeCurrentMode，
  // 优先读 body[data-we-theme-mode]（主包由宿主快照同步写出），再回退 selection.themeMode。
  const domThemeMode = (typeof document !== "undefined" && document.body
    && typeof document.body.getAttribute === "function")
    ? document.body.getAttribute("data-we-theme-mode") : "";
  const liveThemeMode = (domThemeMode === "light" || domThemeMode === "dark" || domThemeMode === "glass")
    ? domThemeMode
    : selection.themeMode;
  const nonGlassMode = liveThemeMode === "light" || liveThemeMode === "dark";

  // 侧边栏四角圆角 / 直角与浅深色非玻璃态、Beta 内圆角均互斥：
  // 浅/深模式或 Beta 开启时统一撤除旧的侧边栏外圆角属性，确保「玻璃圆角」整组设置完全失效；
  // 仅在玻璃模式且关闭 Beta 时按设置写入。
  if (nonGlassMode) {
    for (const attr of ["data-we-glass-page", "data-we-glass-chat", "data-we-glass-window",
      "data-we-glass-floaters", "data-we-left-sidebar", "data-we-left-sidebar-follow",
      "data-we-titlebar-glass", "data-we-sidebar-glass", "data-we-sidebar-fullclear",
      "data-we-floater-solid", "data-we-market-sticky", "data-we-glass-fallback"]) {
      document.body.removeAttribute(attr);
    }
    syncLegacySidebarCorners(selection, s, nonGlassMode);
    return;
  }
  // ── 页面玻璃总锚点：**恒挂**（插件在跑 = 玻璃在算值 ⇒ 配方该生效）───────────────
  // glass-css.js 里全部"整页接管"的玻璃规则（表面令牌映射 / 对话栏 / 轨迹 / 左栏 /
  // 右栏面板 / 两档回退）都挂在这个属性下 —— 它与 `data-we-wallpaper`（壁纸层在场、
  // 页面让开）**正交**：壁纸只是玻璃的背景来源之一，不是玻璃的前提 —— 否则不设壁纸时
  // 玻璃参数全是死旋钮（用户报障：「页面玻璃效果只有设置壁纸后才生效」）。卸载路径在
  // 玻璃行为层的 disposeGlassLayer 成对撤除（与 -chat / -window / -floaters 同批）。
  if (!glassBodyAttrIs("data-we-glass-page", "on")) document.body.setAttribute("data-we-glass-page", "on");
  // 内圆模式的「窗口外框」是一个统一开关：leftSidebarGlass 与 titlebarGlass 两侧都开启
  // 才算外框玻璃开启。外圆配置只开了左侧栏时，切到内圆默认关闭窗口外框（不改写外圆偏好）；
  // 内圆里由「窗口外框」选跟随/自定义会把两侧一起开启，选关闭会一起关闭。
  const innerWindowFrameGate = selection.glassInnerCornersBeta !== true
    || (selection.leftSidebarGlass === true && selection.titlebarGlass === true);
  // ── 玻璃面 × 参数的取值解析（**两态**，由 `glassMode` 说读谁）────────────────────
  //
  // 模型：每个玻璃面的每个参数只有**一个**取值来源 ——
  //   · 该面处于 `'custom'` ⇒ 读它**自己**的键
  //   · 否则（`'inherit'`，缺值/回退）⇒ 读**全局**键
  // 所以"继承"与"独立"不是两条并行的接线，而是同一条线上的两个来源。
  //
  // ⚠️ **必须定义在第一个使用点之前**（本函数内 `const` 有 TDZ）：否则会直接抛
  //   `Cannot access 'glassValue' before initialization`。
  //
  // ⚠️ 解析发生在**此处（JS）**、不是靠 CSS 变量回退：侧栏那条 CSS 用
  //   color-mix(var(--we-sidebar-color) … var(--we-sidebar-tint) …)，变量一旦缺失整条
  //   声明会被丢弃（侧栏变全透明），所以回退路径必须是"写另一个值"，不是"不写"。
  //
  // ⚠️ **只有这里**决定"读全局还是读自己"；UI 开关只需翻 `glassMode`，不需要再动接线。
  //
  // ⚠️ `param` 仍然要传：它是**声明**而非运行期分支 —— 守卫第 ④ 组拿这些调用点与注册表的
  //   `params` 逐参数对账（"注册表声明了却没接线"= 死旋钮）。能力由这条对账 + 第 ⑬ 组
  //   "写了必须被 CSS 读到"共同保证，不靠手抄的能力表。
  const glassModeOf = (surface) => {
    const rec = selection.glassMode;
    if (!rec || typeof rec !== 'object') return 'inherit';
    const v = rec[surface];
    return (v === 'custom' || v === 'off') ? v : 'inherit';
  };
  /** 面 × 参数 → 取值：**模式是 custom** 读 profile，**off** 取"最实无霜"，否则读全局。
   *
   *  ⚠️ custom 档上**没设过值**（undefined / null / 空串）时仍回落全局：
   *  `conversationColor` 这类键在用户只翻开关、没点色板时可能是 undefined；
   *  不要把这段直接交给 `weClampSurfaceColor`，颜色一缺就掉到主题常量
   *  （深色 #0d1524 / 浅色 #ffffff），面板上看着"跟随全局"、实际画的是另一块板。
   *  回落判据按"有没有值"而不是真假：0 / false 都是合法取值。
   *
   *  ⚠️ **off 不改参数**（v10 起）：它只回答"这一面现在用哪套值"，参数留在存档里
   *  ⇒ 面板从 off 切回自定义时用户原值还在（旧面板的"写死 40/12"已随之退役）。
   *  off 的目标值是"最实、无霜"：透明度 0 / 模糊 0 —— 与 v9 面板把它写成参数 0
   *  之后的计算结果逐字节相同（P0 快照与 P3 等价性判据钉住这件事）。 */
  const hasOwnValue = (v) => v !== undefined && v !== null && v !== '';
  const glassValue = (surface, param, profileValue, globalValue) => {
    const mode = glassModeOf(surface);
    if (mode === 'off') {
      if (param === 'transparency' || param === 'blur') return 0;
      return hasOwnValue(profileValue) ? profileValue : globalValue;
    }
    return (mode === 'custom' && hasOwnValue(profileValue) ? profileValue : globalValue);
  };

  // ── 设置窗口这个玻璃面的**按面**釉层变量 ────────────────────────────────────────
  // 该面的 CSS 现在读 `var(--we-settings-window-<x>, <原全局表达式>)`（见 glass-css.js 的
  // 「设置窗口」4 条规则）⇒ 这一组变量就是它的来源，"读全局还是读自己"由 `glassValue` 决定。
  //
  // ⚠️ **两项能做到，两项做不到**（取证结论）：
  //   ✅ 模糊 / 透明度 —— 判据对它们要么无锚定，要么是**子串判定**
  //      （G5 的 `readsBoth` 只要求 `var(--we-blur` 出现，内层兜底保留了它）。
  //   ❌ 保真度与下限覆盖度 —— F2a 的面纱形要求声明**以** `var(--we-readability-base)`
  //      开头，且 F1c 要求 `body{}` 里那条 floor 声明原样在 ⇒ 这一面的地板永远来自全局。
  //      所以本面**没有** `settingsWindowFidelity`（给了也接不通）。
  //   ⚪ 饱和度 / 亮度 —— 它们**不是可配置参数**（全局 `--we-saturate` 是常量
  //      `GLASS_SATURATE`、brightness 在设置窗口被钉在 1.04）⇒ 不纳入逐面独立，
  //      否则会给用户一个登记表里不存在的旋钮。
  //
  // ── **单一解析 + 无条件写入** ────────────────────────────────────────────────
  // 原则：**"不写"永远不等于"撤销"** —— CSS 的 `var(--we-x, 兜底)` 只在 `--we-x`
  // **未定义**时才取兜底，而变量一旦被写到 `document.body.style` 上，它就一直是"已定义"的
  //（实测：关掉独立配置后旧值继续生效，用户看到的是"没接受全局配置"）。
  // ⇒ 每档都算出正确的值并写出：独立档 = 本面的键，跟随档 = 全局的键（由 `glassValue` 决定
  //   读谁）。"该撤没撤"于是**在结构上无法发生**。
  // ⚠️ 跟随档写出的值 == CSS 兜底本来会取到的值
  //   （`--we-blur` 就是 `blur + "px"`；`--we-glass-alpha` 与本面的 alpha 曲线同形），
  //   等价性要求：有效取值零差异。
  // "要不要玻璃"仍由**门控属性**管（层叠机制），与"用谁的值"正交。
  {
    // 本面的透明度曲线：与全局**同形**（滑杆 0–100 → 0.25…0.10，数值越大越透）。
    const pct = Number(glassValue("settingsWindow", "transparency", selection.settingsWindowTransparency, selection.glassAlpha)) || 0;
    s.setProperty("--we-settings-window-blur",
      glassValue("settingsWindow", "blur", selection.settingsWindowBlur, selection.blur) + "px");
    s.setProperty("--we-settings-window-alpha", String(Math.max(0.10, 0.25 - pct / 100 * 0.15)));
  }

  // - 对话栏玻璃保真度：并入「对话框玻璃·独立配置」—— 两个旋钮控同一件事，只留一个。
  //   存储键**复用** `chatGlassFidelity`（不新建平行键），所以老配置的值不丢。
  //   ⚠️ 取值的"读谁"判定经 `glassValue`：开了「对话框玻璃·独立配置」才读它自己的键，
  //   否则**继承全局**的 `glassFidelity`。
  //   只喂对话栏的**框架**玻璃面（气泡 / 输入卡片含工具弹卡 —— glass-css.js 里消费
  //   --we-chat-readability-* 的那批声明）。正文里的 markdown 内容面（代码块 / 行内代码 /
  //   引用等）刻意**不**跟本档：内容渲染面与侧边栏一起跟全局保真度（代码块不和
  //   输入框一起）。tint 钳制与地板权重都按本档单独算（同源不变量）。
  const chatFidRaw = glassValue("conversation", "fidelity", selection.chatGlassFidelity, selection.glassFidelity);
  const chatFidNum = Number(chatFidRaw);
  const chatGlassFidelity = Number.isFinite(chatFidNum) ? Math.min(1, Math.max(0, chatFidNum / 100)) : 1;
  s.setProperty("--we-chat-glass-fidelity", String(chatGlassFidelity));
  // 釉色也按同一判定：开了独立配置就用它**自己**的颜色，否则用全局玻璃色。
  // 全局那一侧**分主题取** —— 「玻璃颜色」存的是 `{light, dark}` 一对（见
  // lib/settings-schema.js 的 readGlassColors），这里按主题各取一半；`conversationColor`
  // 是「对话栏玻璃·独立配置」的单值，不分主题（与保真度那条同构）。
  const chatColorLight = glassValue("conversation", "color", selection.conversationColor, glassColorOf(selection, "light"));
  const chatColorDark = glassValue("conversation", "color", selection.conversationColor, glassColorOf(selection, "dark"));
  s.setProperty("--we-chat-surface-tint-light", weClampSurfaceColor(chatColorLight, "light", chatGlassFidelity));
  s.setProperty("--we-chat-surface-tint-dark", weClampSurfaceColor(chatColorDark, "dark", chatGlassFidelity));
  s.setProperty("--we-chat-surface-tint-rgb-light", toRgbTriple(weClampSurfaceColor(chatColorLight, "light", chatGlassFidelity)));
  s.setProperty("--we-chat-surface-tint-rgb-dark", toRgbTriple(weClampSurfaceColor(chatColorDark, "dark", chatGlassFidelity)));

  // ── 思考触发条的**按面**釉层变量 ──────────────────────────────────────────────
  // 该面的 CSS 读 `var(--we-thinking-trigger-<x>, <原全局表达式>)`（glass-css.js 里那条
  // **接管宿主令牌**的规则）⇒ 这一组变量就是它的来源，"读全局还是读自己"由 `glassValue` 决定。
  // ⚠️ 只写**两项**（模糊 / 透明度）：与 `settingsWindow` / `floaters` 同一口径 ——
  //    共享面纱 ⇒ 保真度不可达；本面的 CSS 不消费颜色 ⇒ 不给 `color`。
  // ⚠️ 曲线与其余面**同形**（0–60 / 0–100 一把刻度）：透明度是位置量，越大越透。
  {
    const pct = Number(glassValue("thinkingTrigger", "transparency", selection.thinkingTriggerTransparency, selection.glassAlpha)) || 0;
    s.setProperty("--we-thinking-trigger-blur",
      String(glassValue("thinkingTrigger", "blur", selection.thinkingTriggerBlur, selection.blur)) + "px");
    s.setProperty("--we-thinking-trigger-alpha", String(Math.max(0.10, 0.25 - pct / 100 * 0.15)));
  }
  // ── 没有「要不要玻璃」这个选项 ────────────────────────────────────
  // 不能靠"关掉就摘属性"回到原生：这些面上还有一批**不挂门控**的令牌改写（壁纸激活即生效），
  // 关掉只得到半玻璃而非原生纯色，要做到"关得像样"得连令牌层一起回退，复杂度远超收益。
  // ⇒ 本面**恒挂**门控属性；每个子面唯一的开关是「独立配置」（读自己 vs 跟全局）。
  //   属性保留是因为 CSS 侧的门控是**证书式**的（守卫 ⑨/⑬ 靠它判断"哪些规则画玻璃"），
  //   删属性要动几十条选择器并把两条判据的前提改掉。
  if (!glassBodyAttrIs("data-we-glass-chat", "on")) document.body.setAttribute("data-we-glass-chat", "on");

  // 「设置窗口液态玻璃」这个**显示开关**同样不提供：功能由「设置窗口玻璃·独立配置」
  // 接管，行为与开启时逐位一致（本面恒挂门控属性）—— "...都能到原生"的语义重叠随之消失。
  // ── 同 `data-we-glass-chat`：本面**恒挂**门控属性 ──────────────────────────────
  if (!glassBodyAttrIs("data-we-glass-window", "on")) document.body.setAttribute("data-we-glass-window", "on");

  // 左侧栏液态玻璃：原生左栏（会话列表 / 工作区那一列）关闭时只是"透明的洞"——壁纸原样
  // 透出，没有霜、也不吃玻璃参数。打开后 CSS 给那一列刷上与其余面板同一张配方表
  // （配色 / 玻璃颜色 / 玻璃透明度 / 雾化 / 边框），关掉即逐字节恢复。
  // 变量与开关节点的落点同玻璃窗口：body 属性 + 样式表规则，切换不需要重建任何东西。
  if (selection.leftSidebarGlass === true && innerWindowFrameGate) document.body.setAttribute("data-we-left-sidebar", "on");
  else document.body.removeAttribute("data-we-left-sidebar");

  // ── 侧边栏四角圆角 / 直角（外观 → 侧边栏圆角）────────────────────────────────
  // 与 Beta 内圆角互斥（见顶部 syncLegacySidebarCorners）；关闭 Beta 时按设置写入，
  // 统一档选「跟随原生」且四角都不直角时不挂属性。
  syncLegacySidebarCorners(selection, s, nonGlassMode);

  // ── 左侧栏的**按面**釉层变量 ─────────────────────────────────────────────────
  // 该面的 CSS 读 `var(--we-left-sidebar-<x>, <原全局表达式>)`（glass-css.js 的
  // 「左侧栏液态玻璃」规则）⇒ 这一组变量就是它的来源。
  //
  // ⚠️ 门控与「玻璃 UI」的子项**不同**（这是乙类的特征）：
  //   · 子项：`glassMode[面] === 'custom'`（"独立配置"开关）
  //   · 本面：它**自身**就是那个"独立配置" —— 没开 `leftSidebarGlass`（左侧栏液态玻璃）时它
  //     连玻璃都不吃；开了就是"用自己那套覆盖全局"。所以门控是
  //     `glassMode.leftSidebar === 'custom'`（耦合在「左侧栏液态玻璃」下的那个开关）。
  //
  // ⚠️ 可配置的只有**两项**（模糊 / 透明度）：`--we-saturate` / `--we-glass-brightness` 不是可配置
  //    参数（常量）、`--we-surface-tint-*` 是 E2 配方文本；`--we-readability-*` 仍由全局判据锁定，
  //    唯一例外是本面保真度（`--we-left-sidebar-fidelity` = 全局保真度 × 地板系数）：
  //    80–100% 段放开本面地板，
  //    属于"用户显式选择" ⇒ 其余项逐面独立在"判据不变"下仍不可达。
  // ── 同上，**无条件写入** ────────────────────────────────────────────────────
  // 本面的"要不要玻璃"是 `leftSidebarGlass`（门控属性），与"用谁的值"正交 ⇒
  // 值这一侧不看任何开关，恒写出解析结果。
  {
    const pct = Number(glassValue("leftSidebar", "transparency", selection.leftSidebarTransparency, selection.glassAlpha)) || 0;
    s.setProperty("--we-left-sidebar-blur",
      String(glassValue("leftSidebar", "blur", selection.leftSidebarBlur, selection.blur)) + "px");
    s.setProperty("--we-left-sidebar-alpha", String(Math.max(0.10, 0.25 - pct / 100 * 0.15)));
    // 0–80% 仍按全局判据（正文 4.5:1）守死本面地板，80–100% 线性放开，100% 归零。
    // 只缩放**本面**：左栏规则就地重声明 --we-glass-fidelity（= 全局保真度 × 本系数）
    // 与地板组合式，于是地板在本面重算成 base × 全局保真度 × 系数；
    // 全局那一对、其他面与判据常量都不动。
    // 于是滑杆的可见行程从 8.25 个百分点变成 58.75% → 10%（浅色），80 以下零回归。
    const pctClamped = Math.max(0, Math.min(100, pct));
    const floorScale = pctClamped <= 80 ? 1 : (100 - pctClamped) / 20;
    const fidNum = Number(selection.glassFidelity);
    const glassFidelity = Number.isFinite(fidNum) ? Math.min(1, Math.max(0, fidNum / 100)) : 1;
    s.setProperty("--we-left-sidebar-fidelity", String(glassFidelity * floorScale));
  }
  // 外圆模式下左侧栏的「跟随」态（leftSidebarGlass 且 glassMode.leftSidebar 非 custom）：
  // 与右栏的 data-we-sidebar-follow 对称，供 CSS 把该侧的底色 / 釉光切到主对话框同款配方。
  // 全透明只在壁纸打开时生效（CSS 全组挂 body[data-we-wallpaper]）；无壁纸时它必须仍按跟随态取玻璃。
  // 不能只看 sidebarFullClear 偏好，否则延迟设置会在无壁纸时错误摘掉跟随标记。
  const sidebarFullClearActive = selection.sidebarFullClear === true && document.body.hasAttribute("data-we-wallpaper");
  if (selection.leftSidebarGlass && innerWindowFrameGate && glassModeOf("leftSidebar") === "inherit" && !sidebarFullClearActive) document.body.setAttribute("data-we-left-sidebar-follow", "on");
  else document.body.removeAttribute("data-we-left-sidebar-follow");

  // 标题栏液态玻璃：壳层顶栏（AppFrame 那个 grid 容器，锚点是**运行时探针**打的
  // `data-we-titlebar-anchor` —— 宿主类名是 CSS-module 构建哈希、跨构建漂移，写死必然在
  // 下次升级静默失效；探针见 glass-layer.js 的 findTitlebarFrame）未开玻璃时只是那条不透明的
  // 底色（上面主包 src/styles/shell.js 的「外壳画布底」把外壳画布清成 transparent 之后，这一层是唯一
  // 必须保留底色的面）。
  // 打开后 CSS 把它换成**与其余面板同一张配方表**，且与左侧栏那条**逐条同形**
  // （唯一差别是锚点；**不画**底分割线，理由见 glass-css.js）。
  // 变量与开关节点的落点同玻璃窗口：body 属性 + 样式表规则，切换不需要重建任何东西。
  if (selection.titlebarGlass && innerWindowFrameGate) document.body.setAttribute("data-we-titlebar-glass", "on");
  else document.body.removeAttribute("data-we-titlebar-glass");

  // ── 标题栏的**按面**釉层变量 ───────────────────────────────────────────────────
  // 该面的 CSS 读 `var(--we-titlebar-<x>, …)`（glass-css.js 的「标题栏液态玻璃」规则）
  // ⇒ 这一组变量就是它的来源。
  //
  // ⚠️ 门控与左侧栏**完全同形**（同是乙类）：
  //   · 侧栏：门控属性 = `leftSidebarGlass`（`data-we-left-sidebar`），
  //     "用谁的值" = `glassMode.leftSidebar`（「左侧栏玻璃·独立配置」）。
  //   · 本面：门控属性 = `titlebarGlass`（`data-we-titlebar-glass`），
  //     "用谁的值" = `glassMode.titlebar`（「标题栏玻璃·独立配置」）。
  //
  // ⚠️ 只写**两项**（模糊 / 透明度）：`--we-saturate` / `--we-glass-brightness` 不是可配置
  //    参数（常量）、`--we-surface-tint-*` 是 E2 配方文本、`--we-readability-*` 被判据锁定
  //     ⇒ 其余项逐面独立在"判据不变"下不可达。
  // ── 同上，**无条件写入** ────────────────────────────────────────────────────
  // 本面的"要不要玻璃"是 `titlebarGlass`（门控属性），与"用谁的值"正交 ⇒
  // 值这一侧不看任何开关，恒写出解析结果。
  // ⚠️ **曲线逐字照抄左栏**（`0.25 − pct/100 × 0.15`，下限 0.10）：两条面共用同一把观感
  //    刻度，用户把左侧栏调到满意的透明度时，标题栏**同一数值**必然是同一观感 ——
  //    这正是"标题栏与左侧栏不要有色差"在取值侧的保证。
  {
    const pct = Number(glassValue("titlebar", "transparency", selection.titlebarTransparency, selection.glassAlpha)) || 0;
    s.setProperty("--we-titlebar-blur",
      String(glassValue("titlebar", "blur", selection.titlebarBlur, selection.blur)) + "px");
    s.setProperty("--we-titlebar-alpha", String(Math.max(0.10, 0.25 - pct / 100 * 0.15)));
  }

  // dsh-better-sidebar 液态玻璃：一套独立于会话玻璃的细粒度控制（侧栏模糊 /
  // 侧栏透明度 / 侧栏玻璃颜色 + 总开关）。变量只作用于 [data-dsh-better-sidebar]
  // 子树（CSS 见下），关闭总开关时侧栏恢复原生外观。
  // 每个参数都经 `glassValue` 解析 —— `glassMode.sidebar === 'inherit'` 时读全局键，
  // `custom` 时读侧栏自己的键；缺值与 `off` 的回落规则都在 `glassValue` 里。
  // ── 量纲统一 ────────────────────────────────────────────────────────────────
  // 各面现在共用**同一把规范刻度**：
  //   · 模糊 **0–60 px**（与全局雾化一致）—— 直接当 px 用，**无曲线**
  //   · 透明度 **0–100 %**             —— 位置量，各面用自己的**表达曲线**映到观感
  // 于是"继承"就是"读另一个键的那个数字"，**不需要归一化**（没有 `norm` / `denorm` 这对工具）。
  //
  // ⚠️ 这是一次**有意的存储刻度迁移**：旧档由 `settingsVersion` 4 换算到新刻度
  //   （见 settings-schema.js 的 migrateSettings），使观感**逐点不变**。换算分两类，别搞混：
  //   位置量按**占比**换算；**模糊类是直接量，只钳制不换算**（对它换算等于改观感）。
  // ⚠️ 曲线的分母必须与 KINDS 的上界一致 —— 那是"同一个数字 = 同一个位置"的唯一保证。
  // 侧栏模糊：本面量程 0–60（与全局雾化同刻度）。
  const sidebarBlur = Number(glassValue("sidebar", "blur", selection.sidebarBlur, selection.blur)) || 0;
  s.setProperty("--we-sidebar-blur", sidebarBlur + "px");
  // 上界就是 60 ⇒ 饱和度补偿项无需 `Math.min(x, 60)` 钳制（钳制是冗余的）。
  s.setProperty("--we-sidebar-saturate", String(1.15 + sidebarBlur * 0.028));
  // 侧栏透明度：本面量程 0–100。语义"越大越透"。
  const sidebarAlphaPct = Number(glassValue("sidebar", "transparency", selection.sidebarAlpha, selection.glassAlpha)) || 0;
  const sidebarAlpha = Math.max(0.015, 0.32 - (sidebarAlphaPct / 100) * 0.305);
  // ⚠️ 这里**不写** `--we-sidebar-alpha`：它是死变量（实测：整份样式表里
  //   精确出现 1 次、且那次在注释里，没有任何 CSS 消费者）。真正接线的是它的两个下游
  //   派生物 —— `--we-sidebar-sheen`（釉光，12 处消费）与 `--we-sidebar-tint`
  //   （染色权重，6 处）—— 两者都在下面写出。
  // ⚠️ 釉光强度（--we-sheen-scale）在**写入点**乘进这条派生通道，而不是
  //    改下面那三档系数 —— 它是侧栏釉光的唯一源头，乘在这里就能一次覆盖
  //    `--we-sidebar-sheen-a/b/c` 的全部消费者（含「侧栏全透明」以外的所有档）。
  //    100% ⇒ 系数 1，与接线前的数值逐位相同。
  s.setProperty("--we-sidebar-sheen",
    "calc(" + String(Math.min(1, sidebarAlpha / 0.2236)) + " * var(--we-sheen-scale, 1))");
  // 这里**只取浅色那一侧**，侧栏不做深浅分离（有意取舍）——
  // 侧栏的消费者把颜色混进**主题解析出来的底**上（color-mix … var(--we-readability-base)），
  // 规则里没有 data-ds-dark-theme 孪生；要分两套得给那批声明加暗色孪生，而 --we-sidebar-color
  // 是 body 行内样式、样式表重声明压不过它。等侧栏有了暗色孪生再把这一半也分主题。
  s.setProperty("--we-sidebar-color", glassValue("sidebar", "color", selection.sidebarColor, glassColorOf(selection, "light")));
  // 侧栏玻璃颜色的混入强度（%）：**独立于 alpha 的可见性曲线** —— alpha 在高透档
  // 趋近 0，混色若跟着 alpha 走，颜色滑杆在最高档就等于失效（低于可感知阈值）。
  // 因此随透明度滑杆线性映射 20%–48%：最透档也有可感知色染，往实调颜色越来越浓。
  const sidebarTint = 20 + (100 - Math.min(Math.max(sidebarAlphaPct, 0), 100)) / 100 * 28;
  s.setProperty("--we-sidebar-tint", sidebarTint.toFixed(1) + "%");
  // 侧栏「跟随全局」：把侧栏那套变量**指向**全局三件套（var() 惰性替换 ⇒ 改「玻璃 /
  // 玻璃透明度」两侧栏一起变；色相走 --we-follow-tint，按主题取钳制后的玻璃色）。
  // 这段不要在玻璃行为层再写一遍同一批变量 —— 两个写者各按
  // 一个键判断，调用顺序一换就静默改语义。现在只有一个写者，`data-we-sidebar-follow`
  // 属性仍由行为层挂（样式表用它决定釉取哪一份）。
  if (selection.sidebarFollowGlobal === true) {
    s.setProperty("--we-sidebar-blur", "var(--we-blur)");
    s.setProperty("--we-sidebar-saturate", "var(--we-saturate)");
    s.setProperty("--we-sidebar-tint", "calc(var(--we-glass-alpha) * 100%)");
    s.setProperty("--we-sidebar-color", "var(--we-follow-tint)");
    s.setProperty("--we-sidebar-sheen", "var(--we-sheen-scale, 1)");
  }
  if (selection.sidebarGlass === true) document.body.setAttribute("data-we-sidebar-glass", "on");
  else document.body.removeAttribute("data-we-sidebar-glass");
  // 侧栏全透明：独立于「要不要玻璃」的第三态门控 —— 玻璃开着时它把
  // 地板/色染/釉光三组变量在侧栏子树里就地归零，玻璃关着时它接管右栏那条原生
  // 不透明兜底。与 data-we-sidebar-glass 一样是"值与门正交"的属性；配对的卸载
  // 撤除在玻璃行为层的 disposeGlassLayer（漏撤 ⇒ 插件卸载后规则组照旧生效）。
  if (selection.sidebarFullClear) document.body.setAttribute("data-we-sidebar-fullclear", "on");
  else document.body.removeAttribute("data-we-sidebar-fullclear");

  // ── 第三方插件表面的实底底板（设置键 floaterSolidBase；开关取自当前 profile，
  // 新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线）────────────
  // 与上一行同形：值与门正交的属性；配对的卸载撤除在 disposeGlassLayer（漏撤 ⇒
  // 插件卸载后第三方弹窗仍被拍成实底，宿主原生观感回不去）。
  // 规则本体在 glass-css.js 的「第三方插件表面的实底底板」段，只做 ARIA 这一层
  // （role=dialog / role=alertdialog）；无 role 的框架层、吸顶条没有稳定锚点，暂不覆盖。
  // 整组都挂在这个门上 ⇒ W5「关 ⇒ 回退干净」成立。
  if (selection.floaterSolidBase === true) document.body.setAttribute("data-we-floater-solid", "on");
  else document.body.removeAttribute("data-we-floater-solid");

  // ── 插件自身浮层的**按面**釉层变量 ───────────────────────────────────────────
  // 该面的 CSS 现在读 `var(--we-floaters-<x>, <原全局表达式>)`（src/styles/quick.js 的
  // `.we-update-notice` 与 `.we-repo-panel--open` 两条规则）⇒ 这一组变量就是它的来源。
  // 涉及两处玻璃面：**更新提示**（自己一块面板）与**壁纸仓库抽屉**（打开态才画玻璃）。
  //
  // ⚠️ 只写**两项**（模糊 / 透明度）：`--we-saturate` / `--we-glass-brightness` 不是可配置
  //    参数（常量）、`--we-surface-tint-*` 是 E2 配方文本、`--we-readability-*` 被判据锁定
  //    ⇒ 其余项逐面独立在"判据不变"下不可达。
  if (!glassBodyAttrIs("data-we-glass-floaters", "on")) document.body.setAttribute("data-we-glass-floaters", "on");
  // ── **无条件写入** ───────────────────────────────────────────────────────────
  {
    const pct = Number(glassValue("floaters", "transparency", selection.floatersTransparency, selection.glassAlpha)) || 0;
    s.setProperty("--we-floaters-blur",
      String(glassValue("floaters", "blur", selection.floatersBlur, selection.blur)) + "px");
    s.setProperty("--we-floaters-alpha", String(Math.max(0.10, 0.25 - pct / 100 * 0.15)));
  }

  // ── 宿主悬停卡（HoverCard）按面釉层变量 ─────────────────────────────────────
  // 面：宿主自己 portal 出来的信息卡（git 提交行的悬停详情等），真实 DOM 是
  // `div[role="dialog"] > div`。它不属于 floaters 那两个插件自有浮层，但形态同族
  // （宿主自己画、本身无霜）⇒ W4 先借了 `--we-floaters-blur`，结果「浮层玻璃·雾化」
  // 一拖这根卡就跟着变、而且没有自己的透明度旋钮（画出来又不生效的死旋钮，本仓要防的）。
  // 现在给它自己的两个变量，语义与 filePreview 同（"底有多实"），但**曲线不同**：
  // 这是 280px 宽的多行文字卡，照搬浮层那条 0.10–0.25 的"壁纸透出多少"会把字压没。
  //   · 跟随全局：全局玻璃透明度 0–100 在本面只撬动 0.65 → 0.45 一段（全局值取自
  //     当前 profile，新装为作者预设，DEFAULTS 是缺键/非法回退与重置基线）；
  //   · 独立配置：与其余面同语义（越大越透）⇒ alpha = 1 − pct/100，下限 0.45。
  {
    const custom = glassModeOf("hoverCard") !== 'inherit';
    const pct = Number(glassValue("hoverCard", "transparency", selection.hoverCardTransparency, selection.glassAlpha)) || 0;
    const globalAlpha = Math.min(0.65, Math.max(0.45, 0.45 + (1 - (Number(selection.glassAlpha) || 0) / 100) * 0.2));
    s.setProperty("--we-hovercard-alpha", String(custom ? Math.max(0.45, 1 - pct / 100) : globalAlpha));
    // ⚠️ 不能写 `Number(...) || 16`：滑杆调 0（「完全不要模糊」）会被 `||` 咽回 16，审查抓过。
    const hcBlurRaw = glassValue("hoverCard", "blur", selection.hoverCardBlur, selection.blur);
    const hcBlur = Number(hcBlurRaw);
    s.setProperty("--we-hovercard-blur", String(Number.isFinite(hcBlur) && hcBlurRaw !== "" && hcBlurRaw !== null ? Math.max(0, hcBlur) : 16) + "px");
  }

  // ── 文件预览浮层（编辑文件悬停的改动预览）按面釉层变量 ─────────────────────
  // glassMode 为 inherit 时跟随全局：alpha 直接取全局玻璃透明度（0–100 ⇒ 0–1，80 ≈ 0.8，可读）；
  // 打开「独立配置」后，滑杆语义与其它面一致（越大越透）⇒ alpha = 1 − pct/100。
  // 模糊照常走 glassValue；取不到有效值时的运行时回退见下方表达式（比全局更糊一档，
  // 保证预览里的等宽文字可读）。
  {
    const custom = glassModeOf("filePreview") !== 'inherit';
    const pct = Number(glassValue("filePreview", "transparency", selection.filePreviewTransparency, selection.glassAlpha)) || 0;
    const globalAlpha = Math.min(1, Math.max(0.25, (Number(selection.glassAlpha) || 0) / 100 || 0.8));
    s.setProperty("--we-file-preview-alpha", String(custom ? Math.max(0.25, 1 - pct / 100) : globalAlpha));
    // 同上：`|| 24` 会让「调 0」失效。读不到值才落回 24。
    const fpBlurRaw = glassValue("filePreview", "blur", selection.filePreviewBlur, selection.blur);
    const fpBlur = Number(fpBlurRaw);
    s.setProperty("--we-file-preview-blur", String(Number.isFinite(fpBlur) && fpBlur >= 0 && fpBlurRaw !== "" && fpBlurRaw !== null ? fpBlur : 24) + "px");
  }
  // 内容面（编辑器/终端）近不透明玻璃底：透明度滑块 **0–100** → 不透明度 100%–20%
  // （越大越透，与玻璃透明度同语义；低于 ~40% 不透明度注释可读性会再次变差，
  // 留给用户自行权衡）；底色空 = 跟随主题面板色，选定后自定义。
  // 注意 color-mix 的百分比槽位要求带单位的 token —— 变量值必须含 "%"，
  // 否则整个 color-mix 失效、底色规则被丢弃（编辑器回退到纯透明毛玻璃）。
  // ⚠️ 本面与全局**同刻度** ⇒ 既不需要归一化、也不需要各写一套量程：
  //    映射是"整段 0–100 → 100%–20%"，即 `100 − pct × 0.8`（pct=100 ⇒ 20%）。
  const contentAlphaPct = Number(glassValue("sidebarContent", "transparency", selection.sidebarContentAlpha, selection.glassAlpha)) || 0;
  s.setProperty("--we-content-surface-alpha", Math.max(20, 100 - contentAlphaPct * 0.8) + "%");
  // 内容面底色：自有键为**空**时表示"跟随主题面板色"（由 CSS 的 var 兜底表达），
  // 所以这里保留既有的 set/remove 语义，只把来源经解析器选过一遍。
  const contentColor = glassValue("sidebarContent", "color", selection.sidebarContentColor, "");
  if (contentColor) s.setProperty("--we-content-surface-color", contentColor);
  else s.removeProperty("--we-content-surface-color");

  // ── 文字胶囊（行内代码 / 新会话 / 导航按钮 / 滚动条拇指）────────────────────
  // v10 起和其它面同一套三态：inherit ⇒ followValues（8px / 白）、custom ⇒ 自己的键、
  // off ⇒ 去雾（0px）。不用"值即状态"从参数反推 —— 会导致「全部跟随」漏掉它、分组落 fallback。
  {
    const capBlurRaw = glassValue("capsule", "blur", selection.capsuleBlur, 8);
    const capBlur = Number(capBlurRaw);
    s.setProperty("--we-inline-code-blur", String(Number.isFinite(capBlur) ? capBlur : 8) + "px");
    // 胶囊釉色：三元组形式给 rgba() 槽位（fill 令牌 + 滚动条拇指）。刻意不过
    // weClampSurfaceColor —— 10% 雾底不是正文面，不进可读性下限（理由见 schema）。
    const capColorRaw = glassValue("capsule", "color", selection.capsuleColor, "#ffffff");
    s.setProperty("--we-capsule-tint-rgb", toRgbTriple(
      /^#[0-9a-f]{6}$/i.test(String(capColorRaw)) ? capColorRaw : "#ffffff"));
  }

  // ── 真原生门控（区域层 v10）──────────────────────────────────────────────────
  // 三个「值关」面在 off 档摘掉这里的属性，对应 CSS 规则整组不匹配 ⇒ 回到宿主 / 插件
  // 原生外观。它们与「要不要玻璃」的总门控正交：总门控照旧恒挂（证书式），
  // 这里的属性只表达"这一面被用户关掉了"。
  for (const [id, attr] of [
    ["floaters", "data-we-off-floaters"],
    ["thinkingTrigger", "data-we-off-thinking-trigger"],
    ["capsule", "data-we-off-capsule"],
  ]) {
    // 同值 `setAttribute` 也会产生 MutationRecord（玻璃表面观察者会因此再排一轮）——
    // 与上面几条门控同一个 `glassBodyAttrIs` 判据；`removeAttribute` 对不存在的属性是空操作。
    if (glassModeOf(id) === "off") {
      if (!glassBodyAttrIs(attr, "on")) document.body.setAttribute(attr, "on");
    } else {
      document.body.removeAttribute(attr);
    }
  }

}

export { applyGlass, toRgbTriple };

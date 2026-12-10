/**
 * glass-panel.js — 「玻璃 UI」节的**渲染器**（纯渲染 + 显式 ctx）。
 *
 * 为什么单开一个文件：它只共享宿主注入的纯助手 —— React / SliderRow / switchRow / swatchRow / weT /
 * GLASS_COLOR_PRESETS 都是 packages/glass/src/client.js 从**显式键集**解构来的，本渲染器只接 ctx 画界面
 * （玻璃是独立 bundle，不存在主包工厂作用域）。
 *
 * 契约（与 `src/panel-tabs.js` 文件头同一条，不在此重复解释）：
 *   · **只读** ctx —— 不得写 `selection` / ctx 别名指向的东西 / 模块级状态；
 *   · **动作经具名处理器** —— 写设置一律走 `on*`（由 `src/client.js` 提供），本文件只回答"画什么"；
 *   · 浏览器安全（无 import / require / Node API），且不得有顶层可执行语句读 client.js 的 const。
 *
 * 渲染源是**注册表驱动**的：`GLASS_CHILDREN`（`lib/settings-schema.js` 的登记表）+ `childGlassKey()`
 * 决定每个子项有哪些参数、叫什么 ⇒ 这里**不硬编码四项**（硬编码正是"面板渲染死旋钮"的来源）。
 */


function renderGlassSurfaceControls(ctx) {
  const surfaces = [
    ["left-sidebar", weT("左侧栏")], ["right-sidebar", weT("右侧栏")],
    ["settings-window", weT("设置窗口")], ["content", weT("编辑与终端")],
    ["declared", weT("声明式表面")], ["extra", weT("额外选择器")],
  ];
  return React.createElement("details", { className: "we-picker__surface-policy" },
    React.createElement("summary", null, weT("玻璃兼容")),
    // 可发现性：绝大多数「玻璃抢了我的主题」都不需要改设置，停用组件行即可回到仅壁纸态。
    React.createElement("p", { className: "we-picker__hint" },
      weT("只想让壁纸生效、不要玻璃接管宿主界面：在组件列表里停用「玻璃 UI」即可（仅壁纸态）。下面可以逐面把某块单独保留原生。")),
    ...surfaces.map(([id, label]) => React.createElement("label", { className: "we-picker__ctl", key: id },
      React.createElement("span", null, label),
      React.createElement("select", { className: "we-picker__select", "data-we-policy": id,
        value: ctx.sel.glassSurfacePolicy?.[id] || "auto",
        onChange: event => ctx.onGlassSurfacePolicy(id, event.target.value) },
      React.createElement("option", { value: "auto" }, weT("自动适配")),
      React.createElement("option", { value: "native" }, weT("保留原生"))))),
    React.createElement("ul", null, ...(ctx.surfaceStatus || []).map(({ id, mode, reason }, index) =>
      React.createElement("li", { key: id + index }, id + ": " + mode + " · " + reason))),
  );
}

function renderGlassOpticsControls({ sel, onGlassOpticsSurface }) {
  const labels = {
    composer: weT("输入框折射"),
    bubble: weT("消息气泡折射"),
    inlineCode: weT("行内代码折射"),
    codeBlock: weT("代码块折射"),
    table: weT("表格折射"),
    changedFiles: weT("文件改动卡片折射"),
    presentedFile: weT("文件展示卡片折射"),
    toBottom: weT("回到底部按钮折射"),
    leftSidebar: weT("左侧栏折射"),
    rightSidebar: weT("右侧栏折射"),
    betterSidebar: weT("增强侧栏折射"),
    settings: weT("设置窗口折射"),
    dialog: weT("对话弹窗折射"),
    subagent: weT("子智能体列表折射"),
    picker: weT("壁纸设置面板折射"),
    versions: weT("插件版本列表折射"),
    declared: weT("声明式表面折射"),
    extra: weT("额外选择器折射"),
  };
  return React.createElement("details", { className: "we-picker__surface-policy", key: "glass-optics-surfaces" },
    React.createElement("summary", null, weT("按区域设置折射与追光")),
    React.createElement("p", null, weT("总开关开启后生效。关闭单个区域会停止该处折射与追光，保留基础玻璃。")),
    ...Object.keys(glassOpticsTargets).map(id =>
      switchRow(labels[id], sel.glassOpticsSurfaces?.[id] !== false,
        event => onGlassOpticsSurface(id, event.target.checked), { key: "glass-optics-" + id })),
  );
}

function renderAppearanceGlassSection(ctx) {
  const {
    onBlur, onGlassAlpha, onGlassMaskStrength, onGlassChildParam, onGlassColor, onGlassDarkSeparate, onExtraGlassSelectors, onGlassFidelity, onGlassOptics, onGlassSheenStrength, onGlassInnerCornersBeta,
    onBorder, onMarketStickyClip, onMarketStickyFade,
    onToggleChildIndependent, childIndependentOn, onGlassZoneMode, onGlassZonesFollowAll, sel, surface, onResetModule,
    onCapsuleBlur, onCapsuleColor,
    onLeftSidebarGlass, onTitlebarGlass, onComposerNative, onCodeBannerNative, onCodeBannerUnstick, onGlassBootHold, onSidebarAlpha, onSidebarBlur, onSidebarColor,
    onSidebarContentAlpha, onSidebarContentColor, onSidebarGlass,
    onSidebarFollowGlobal, onSidebarFullClear, onFloaterSolidBase,
    onThinkingMode, onTableReadability, glassDetailOpen, onToggleGlassDetail, glassUiOpen, onToggleGlassUiSection,
    glassZonesOpen, onToggleGlassZonesSection,
    activeGlassZone, onSelectGlassZone, glassZonesExpandAll, onToggleGlassZonesExpandAll,
    presetsOpen, onTogglePresetsSection,
  } = ctx;
  const sidebarSurface = surface === "sidebar";
  // #520：玻璃明暗档已从本文件撤出 —— 三档（跟随外观 / 深色 / 浅色）的控件移进「外观 → 主题模式」
  // 卡（src/panel-tabs/appearance.js）。这里只留一个「玻璃在台」的判据给别处用。
  const opticsBlocked = ctx.opticsMode === "software";
  const opticsEnabled = ctx.opticsEnabled ?? (sel.glassOptics === true);
  let opticsHint;
  if (opticsBlocked) {
    opticsHint = weT("当前使用软件渲染，无法开启折射与追光。");
  } else if (ctx.opticsMode === "limited") {
    const loadHint = opticsEnabled
      ? weT("已开启。显卡负载可能过大，出现滚动卡顿时请关闭。")
      : weT("当前显卡低于推荐性能档位，开启可能导致负载过大。");
    opticsHint = React.createElement("span", { role: "status" }, loadHint, " ",
      weT("开启此实验功能可能带来的显卡相关风险和问题，由使用者自行承担。"));
  } else if (ctx.opticsMode === "standard") {
    opticsHint = weT("实验功能会增加渲染开销，卡顿时可关闭。");
  }
  const children = ((typeof GLASS_CHILDREN !== "undefined" && GLASS_CHILDREN) || [])
    .filter((c) => !c.panelOff);
  const CHILD_CN = {
    settingsWindow: {
      short: weT("设置窗"),
      hint: weT("整个设置窗口（含全部原生分区）"),
      indep: weT("设置窗口玻璃·独立配置"), color: weT("设置窗口玻璃·玻璃颜色"),
      alpha: weT("设置窗口玻璃·玻璃透明度"), blur: weT("设置窗口玻璃·雾化"),
      fidelity: weT("设置窗口玻璃·玻璃保真度"),
    },
    conversation: {
      short: weT("对话框"),
      hint: weT("输入卡片 / 消息气泡 / 工具弹卡"),
      indep: weT("对话框玻璃·独立配置"), color: weT("对话框玻璃·玻璃颜色"),
      alpha: weT("对话框玻璃·玻璃透明度"), blur: weT("对话框玻璃·雾化"),
      fidelity: weT("对话框玻璃·玻璃保真度"),
    },
    leftSidebar: {
      short: weT("左侧栏"),
      hint: weT("宿主原生左栏（会话列表 / 工作区那一列）"),
      indep: weT("左侧栏玻璃·独立配置"), color: weT("左侧栏玻璃·玻璃颜色"),
      alpha: weT("左侧栏玻璃·玻璃透明度"), blur: weT("左侧栏玻璃·雾化"),
      fidelity: weT("左侧栏玻璃·玻璃保真度"),
    },
    floaters: {
      short: weT("浮层"),
      hint: weT("插件自己的更新提示 / 壁纸仓库抽屉"),
      indep: weT("浮层玻璃·独立配置"), color: weT("浮层玻璃·玻璃颜色"),
      alpha: weT("浮层玻璃·玻璃透明度"), blur: weT("浮层玻璃·雾化"),
      fidelity: weT("浮层玻璃·玻璃保真度"),
    },
    filePreview: {
      short: weT("文件预览"),
      hint: weT("编辑文件悬停时的改动预览浮层"),
      indep: weT("文件预览玻璃·独立配置"),
      alpha: weT("文件预览玻璃·玻璃透明度"), blur: weT("文件预览玻璃·雾化"),
    },
    hoverCard: {
      short: weT("悬停卡"),
      hint: weT("鼠标悬停时宿主弹出的信息卡（提交行详情等）"),
      indep: weT("悬停卡玻璃·独立配置"),
      alpha: weT("悬停卡玻璃·玻璃透明度"), blur: weT("悬停卡玻璃·雾化"),
    },
    thinkingTrigger: {
      short: weT("思考条"),
      hint: weT("对话里「思考过程」那一行的入口条"),
      indep: weT("思考触发条玻璃·独立配置"),
      alpha: weT("思考触发条玻璃·玻璃透明度"), blur: weT("思考触发条玻璃·雾化"),
    },
  };

  const detailOpen = sidebarSurface && glassDetailOpen === true;
  // ── 「其他区域玻璃」的分组 / 能力 / 可见性（P2）──────────────────────────────
  // 这些面原先混在「更多工作台分区」一个平铺列表里：8 项里只有内容面是工作台分区，
  // 其余是对话、浮层与卡片。分组 + 说明 + 能力标签让用户先知道"这是什么、能关到什么程度"。
  // 文案只在这里出现一次：分组头与卡片共用（注册表子项优先用 CHILD_CN 的 hint）。
  const ZONE_GROUPS = [
    { id: "workbench", label: weT("工作台") },
    { id: "chat", label: weT("对话与正文") },
    { id: "overlay", label: weT("浮层与卡片") },
  ];
  const ZONE_CAPABILITY = {
    native: weT("可回原生"),
    "body-native": weT("正文原生"),
    solid: weT("实底去霜"),
    defrost: weT("仅去雾化"),
  };
  const ZONE_META = {
    sidebarContent: { group: "workbench", capability: "native", statusId: "content", hint: weT("阅读文件页 / 编辑器 / 终端的底色") },
    conversation: { group: "chat", capability: "body-native", hint: weT("输入卡片 / 消息气泡 / 工具弹卡") },
    capsule: { group: "chat", capability: "defrost", hint: weT("行内代码、新会话与导航按钮的雾底") },
    thinkingTrigger: { group: "chat", capability: "solid", hint: weT("对话里「思考过程」那一行的入口条") },
    settingsWindow: { group: "overlay", capability: "native", statusId: "settings-window", hint: weT("整个设置窗口（含全部原生分区）") },
    floaters: { group: "overlay", capability: "solid", hint: weT("插件自己的更新提示 / 壁纸仓库抽屉") },
    hoverCard: { group: "overlay", capability: "solid", hint: weT("鼠标悬停时宿主弹出的信息卡") },
    filePreview: { group: "overlay", capability: "solid", hint: weT("编辑文件悬停时的改动预览浮层") },
  };
  const zoneMetaOf = (id, cn) => {
    const meta = ZONE_META[id] || { group: "overlay", capability: "solid" };
    return Object.assign({}, meta, cn && cn.hint ? { hint: cn.hint } : {});
  };
  // 运行时状态（只对已登记进 surfaceStatus 的 6 个面有值）：回答"为什么调了没反应"。
  const zoneStatus = (statusId) => {
    if (!statusId) return "";
    const st = (ctx.surfaceStatus || []).find((s) => s.id === statusId);
    if (!st) return "";
    return st.mode === "native" ? weT("当前保留原生") : weT("当前自动接管");
  };
  // 悬停卡 / 文件预览的 alpha 曲线带地板（0.45 / 0.25）⇒ 滑块后半段完全无效果
  //（实测 55–100 / 75–100 全是地板值）。把**滑块量程**收到地板点：观感不变、死行程消失；
  // 存储量程仍是 KINDS 的 100（老档不迁移）。
  const ZONE_SLIDER_MAX = { hoverCard: 55, filePreview: 75 };
  const tabbed = ctx.tabbedAppearance === true;
  const open = tabbed || glassUiOpen === true;
  // 区域玻璃独立折叠门：未显式传入 glassZonesOpen 时跟随 glassUiOpen，保持向后兼容。
  const zonesOpen = tabbed || (typeof glassZonesOpen === "boolean" ? glassZonesOpen : open);
  const toggleZones = onToggleGlassZonesSection || onToggleGlassUiSection;

  const thinkMode = sel.thinkingNative === true ? "native" : (sel.thinkingGlass === true ? "glass" : "off");
  const glassPair = panelGlassPair(sel);
  const thinkGear = (id, label, tip) => React.createElement("button", {
    key: "think-" + id,
    className: "we-picker__btn we-picker__rate" + (thinkMode === id ? " we-picker__rate--active" : ""),
    type: "button",
    title: tip,
    onClick: () => onThinkingMode(id), "aria-pressed": thinkMode === id ? "true" : "false",
  }, label);
  const thinkSegPill = (id, label, tip) => React.createElement("button", {
    key: "think-pill-" + id,
    className: "we-pmx-zone-seg-btn" + (thinkMode === id ? " is-active" : ""),
    type: "button",
    title: tip,
    onClick: () => onThinkingMode(id), "aria-pressed": thinkMode === id ? "true" : "false",
  }, label);
  // 分段与 Beta 模式共用的精简扁平化「对话区」行（统一使用三态胶囊与简洁口径）
  const renderCompactChatRows = (prefix) => React.createElement("div", { className: "we-pmx-flat-list", key: prefix + "-chat-list" },
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-chat-mode" },
      ctlText(weT("对话正文"), weT("半透明 / 磨砂玻璃 / 原生实色")),
      React.createElement("div", { className: "we-pmx-zone-seg", role: "group", "aria-label": weT("对话正文") },
        thinkSegPill("off", weT("关闭"), weT("对话区保持半透明：壁纸透过面板与代码块显出来（无磨砂）")),
        thinkSegPill("glass", weT("液态玻璃"), weT("思考区与文件卡清底，文字胶囊与七类工具内容玻璃；代码块随玻璃透明度透出壁纸")),
        thinkSegPill("native", weT("原生"), weT("消息正文（气泡、代码块、思考区）恢复 DSH 原生不透明实色；输入框与对话画布保留玻璃透壁纸；胶囊与思考条的玻璃细调在本挡停用")),
      ),
    ),
    thinkMode === "glass" ? React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-table-read" },
      switchRow(weT("表格可读底"), sel.tableReadability !== false, onTableReadability, {
        key: prefix + "-table-readability",
        hint: weT("关闭后壁纸可透过表格"),
      }),
    ) : null,
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-composer-row" },
      switchRow(weT("输入框原生实底"), sel.composerNative === true, onComposerNative, {
        key: prefix + "-composer-native",
        hint: weT("输入卡片保持原生底色，其余玻璃不变"),
      }),
    ),
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-code-banner-native-row" },
      switchRow(weT("代码块标题条原生实底"), sel.codeBannerNative === true, onCodeBannerNative, {
        key: prefix + "-code-banner-native",
        hint: weT("标题条回到宿主不透明底，摘霜并停掉滚动裁切"),
      }),
    ),
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-code-banner-unstick-row" },
      switchRow(weT("代码块标题条不吸顶"), sel.codeBannerUnstick === true, onCodeBannerUnstick, {
        key: prefix + "-code-banner-unstick",
        hint: weT("标题条随代码块一起滚走，不再贴顶"),
      }),
    ),
  );
  // 分段与 Beta 模式共用的精简扁平化「高级与兼容」行
  const renderCompactAdvRows = (prefix) => React.createElement("div", { className: "we-pmx-flat-list", key: prefix + "-adv-list" },
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-boot-hold" },
      switchRow(weT("开屏延迟接管"), sel.glassBootHold === true, onGlassBootHold, {
        key: prefix + "-glass-boot-hold",
        hint: weT("开屏动画结束后再启用玻璃"),
      }),
    ),
    typeof onMarketStickyClip === "function" && React.createElement("div", { className: "we-pmx-flat-row is-stack", key: prefix + "-sticky" },
      switchRow(weT("市场吸顶条裁切"), sel.marketStickyClip !== false, onMarketStickyClip, {
        key: prefix + "-market-sticky-clip",
        hint: weT("滚动卡片不透出吸顶搜索条"),
      }),
      typeof onMarketStickyFade === "function" && sel.marketStickyClip !== false && SliderRow(weT("渐隐宽度"), 0, 60, 1,
        sel.marketStickyFade, onMarketStickyFade, "px", prefix + "-market-sticky-fade"),
    ),
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-floater" },
      switchRow(weT("第三方弹窗实底"), sel.floaterSolidBase !== false, onFloaterSolidBase, {
        key: prefix + "-floater-solid-base",
        hint: weT("为第三方插件弹窗补不透明底"),
      }),
    ),
    !sidebarSurface && React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-mask" },
      SliderRow(weT("遮罩浓度"), 0, 100, 5, sel.settingsMaskStrength, onGlassMaskStrength, "%", prefix + "-glass-mask-strength"),
    ),
    React.createElement("div", { className: "we-pmx-flat-row is-stack", key: prefix + "-extra-sel" },
      ctlText(weT("额外雾化选择器"), weT("第三方插件面板 CSS 选择器，逗号分隔")),
      React.createElement("input", {
        className: "we-picker__text", type: "text",
        value: sel.extraGlassSelectors || "",
        placeholder: weT("例如 .dsh-mobile-control__panel, .dim-jh-badgePop"),
        spellCheck: false,
        onInput: (e) => onExtraGlassSelectors(e.target.value),
      }),
    ),
    !sidebarSurface && typeof ctx.onGlassSurfacePolicy === "function" && React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-policy" },
      renderGlassSurfaceControls(ctx),
    ),
  );

  // ── 侧边栏分区独立调节（对标 Prismux GlassZoneConfigurator）──
  // 统一把胶囊细调、左侧栏、标题栏、侧栏族与注册子面收编为紧凑分区条目，
  // 侧栏默认按横向胶囊单区聚焦（零瀑布流），可一键切换「展开全部」；隔离单测未传
  // onSelectGlassZone 时默认展开全部以保持全量可达校验。
  const detailZones = [];
  if (detailOpen) {
    if (sel.thinkingGlass === true && sel.thinkingNative !== true) {
      detailZones.push({
        id: "capsule",
        short: weT("胶囊"),
        customized: true,
        rows: [
          SliderRow(weT("胶囊雾化"), 0, 60, 1,
            sel.capsuleBlur, onCapsuleBlur, "px", "capsule-blur", {
            tooltip: weT("正文里新会话按钮、导航按钮的模糊半径 —— 越大越像磨砂玻璃。只在这些胶囊吃玻璃（思考块液态玻璃开着）时生效；0 = 关掉雾化。"),
          }),
          swatchRow(weT("胶囊颜色"), GLASS_COLOR_PRESETS,
            sel.capsuleColor, onCapsuleColor, {
            key: "capsule-color",
            resetValue: "#ffffff",
            resetLabel: weT("重置"),
            tooltip: weT("行内代码胶囊、新会话按钮、导航按钮与聊天滚动条拇指的雾底色相 —— 默认白（原观感）。只在这些胶囊吃玻璃（思考块液态玻璃开着）时生效；浓度档不变（10%）。"),
          }),
        ],
      });
    }
    if (sel.leftSidebarGlass === true) {
      const indep = !!(childIndependentOn && childIndependentOn("leftSidebar"));
      const rows = [
        switchRow(weT("左侧栏玻璃·独立配置"), indep,
          (e) => onToggleChildIndependent("leftSidebar", e.target.checked), {
          key: "left-sidebar-independent",
          hint: weT("用这一项自己的釉层参数覆盖全局"),
          tooltip: weT("打开后**紧接在本行下方**出现左侧栏自己的两项（玻璃透明度 / 雾化），**完全覆盖**「玻璃 UI」里的全局配置；关闭则回到继承全局。"),
        }),
      ];
      if (indep) {
        rows.push(
          SliderRow(weT("左侧栏玻璃·玻璃透明度"), 0, 100, 5,
            sel.leftSidebarTransparency, (v, live) => onGlassChildParam("leftSidebar", "transparency", v, live), "%", "ls-alpha", {
            tooltip: weT("0–80% 仍受正文可读性地板（4.5:1）限制，实际变化很小；80–100% 地板线性放开，100% 时归零 —— 整列只剩玻璃色，文字对比度可能下降。"),
          }),
          SliderRow(weT("左侧栏玻璃·雾化"), 0, 60, 1,
            sel.leftSidebarBlur, (v, live) => onGlassChildParam("leftSidebar", "blur", v, live), "px", "ls-blur"),
        );
      }
      detailZones.push({ id: "leftSidebar", short: weT("左侧栏"), customized: indep, rows });
    }
    if (sel.titlebarGlass === true) {
      const indep = !!(childIndependentOn && childIndependentOn("titlebar"));
      const rows = [
        switchRow(weT("标题栏玻璃·独立配置"), indep,
          (e) => onToggleChildIndependent("titlebar", e.target.checked), {
          key: "titlebar-independent",
          hint: weT("用这一项自己的釉层参数覆盖全局"),
          tooltip: weT("打开后**紧接在本行下方**出现标题栏自己的两项（玻璃透明度 / 雾化），**完全覆盖**「玻璃 UI」里的全局配置；关闭则回到继承全局（与左侧栏同一数值 ⇒ 同一观感）。"),
        }),
      ];
      if (indep) {
        rows.push(
          SliderRow(weT("标题栏玻璃·玻璃透明度"), 0, 100, 5,
            sel.titlebarTransparency, (v, live) => onGlassChildParam("titlebar", "transparency", v, live), "%", "tb-alpha"),
          SliderRow(weT("标题栏玻璃·雾化"), 0, 60, 1,
            sel.titlebarBlur, (v, live) => onGlassChildParam("titlebar", "blur", v, live), "px", "tb-blur"),
        );
      }
      detailZones.push({ id: "titlebar", short: weT("标题栏"), customized: indep, rows });
    }
    if (sel.sidebarPresent && sel.sidebarGlass && !sel.sidebarFollowGlobal) {
      const indep = !!(childIndependentOn && childIndependentOn("sidebar"));
      const rows = [
        switchRow(weT("侧栏玻璃·独立配置"), indep,
          (e) => onToggleChildIndependent("sidebar", e.target.checked), {
          key: "sb-independent",
          hint: weT("用这一项自己的釉层参数覆盖全局"),
          tooltip: weT("打开后**紧接在本行下方**出现这一项自己的独立配置，**完全覆盖**上面的全局配置；关闭则回到继承全局"),
        }),
      ];
      if (indep) {
        rows.push(
          SliderRow(weT("侧栏模糊"), 0, 60, 1, sel.sidebarBlur, onSidebarBlur, "px", "sb-blur"),
          SliderRow(weT("侧栏透明度"), 0, 100, 1, sel.sidebarAlpha, onSidebarAlpha, "%", "sb-alpha"),
          swatchRow(weT("侧栏玻璃颜色"), GLASS_COLOR_PRESETS, sel.sidebarColor, onSidebarColor, {
            key: "sb-color",
            resetValue: "#ffffff",
            resetLabel: weT("重置"),
          }),
        );
      }
      detailZones.push({ id: "sidebar", short: weT("侧栏"), customized: indep, rows });
    }
    for (const c of children) {
      const cn = CHILD_CN[c.id];
      if (!cn) {
        detailZones.push({
          id: c.id,
          short: c.id,
          customized: false,
          rows: [React.createElement("div", { className: "we-picker__hint", key: "gc-missing-" + c.id }, weT("内部错误：这个子界面缺少文案"))],
        });
        continue;
      }
      if (c.master && sel[c.master] !== true) continue;
      const indep = !!(childIndependentOn && childIndependentOn(c.id));
      const rows = [
        switchRow(cn.indep, indep, (e) => onToggleChildIndependent(c.id, e.target.checked), {
          key: "gi-" + c.id,
          hint: cn.hint,
          tooltip: weT("打开后**紧接在本行下方**出现这一项自己的独立配置，**完全覆盖**上面的全局配置；关闭则回到继承全局"),
        }),
      ];
      if (indep) {
        const P = (param) => childGlassKey(c.id, param);
        if (c.params.blur !== undefined) {
          rows.push(SliderRow(cn.blur, 0, 60, 1,
            sel[P("blur")], (v, live) => onGlassChildParam(c.id, "blur", v, live), "px", "gc-blur-" + c.id));
        }
        if (c.params.transparency !== undefined) {
          rows.push(SliderRow(cn.alpha, 0, 100, 5,
            sel[P("transparency")], (v, live) => onGlassChildParam(c.id, "transparency", v, live), "%", "gc-alpha-" + c.id));
        }
        if (c.params.fidelity !== undefined) {
          rows.push(SliderRow(cn.fidelity, 0, 100, 5,
            sel[P("fidelity")], (v, live) => onGlassChildParam(c.id, "fidelity", v, live), "%", "gc-fid-" + c.id));
        }
        if (c.params.color !== undefined) {
          rows.push(swatchRow(cn.color, GLASS_COLOR_PRESETS,
            sel[P("color")], (v, live) => onGlassChildParam(c.id, "color", v, live), {
              key: "gc-color-" + c.id,
              resetValue: "",
              resetLabel: weT("跟随"),
              emptyLabel: weT("跟随"),
              colorValue: glassPair.light || "#ffffff",
            }));
        }
      }
      detailZones.push({ id: c.id, short: cn.short, customized: indep, rows });
    }
  }

  // 内容面（阅读文件页 / 编辑器 / 终端）的独立配置：常驻两档可达（受 sidebarGlass 门控）。
  const contentOverrideRows = [];
  if (zonesOpen && sel.sidebarGlass === true) {
    contentOverrideRows.push(switchRow(weT("内容面玻璃·独立配置"),
      !!(childIndependentOn && childIndependentOn("sidebarContent")),
      (e) => onToggleChildIndependent("sidebarContent", e.target.checked), {
        key: "content-independent",
        hint: weT("阅读文件页 / 编辑器 / 终端的底色"),
        tooltip: weT("打开后**紧接在本行下方**出现内容面自己的两项（透明度 / 底色），**完全覆盖**全局玻璃配置；关闭则回到继承全局"),
      }));
    if (childIndependentOn && childIndependentOn("sidebarContent")) {
      contentOverrideRows.push(SliderRow(weT("内容面透明度"), 0, 100, 5, sel.sidebarContentAlpha, onSidebarContentAlpha, "%", "content-alpha",
        { tooltip: weT("阅读文件页、编辑器与终端的底板不透明度（0 = 接近全透、100 = 最实）。越大越透，与玻璃透明度同语义。") }));
      contentOverrideRows.push(swatchRow(weT("内容面底色"), GLASS_COLOR_PRESETS, sel.sidebarContentColor, onSidebarContentColor, {
        key: "content-color",
        emptyLabel: weT("主题"),
        tooltip: weT("阅读文件页、编辑器与终端的底板色相；「主题」= 跟随主题面板色"),
        auto: React.createElement("button", {
          key: "auto",
          className: "we-picker__swatch we-picker__swatch--auto" + (sel.sidebarContentColor === "" ? " we-picker__swatch--active" : ""),
          type: "button",
          disabled: sel.sidebarContentColor === "",
          title: weT("跟随主题面板色"),
          onClick: () => onSidebarContentColor(""), "aria-label": weT("内容面底色 跟随主题"),
        }, weT("跟随")),
        colorValue: sel.sidebarContentColor || "#1e1f26",
      }));
    }
  }

  const interactiveZones = typeof onSelectGlassZone === "function";
  const expandAllZones = !interactiveZones || glassZonesExpandAll === true;
  const activeZoneId = detailZones.some((z) => z.id === activeGlassZone)
    ? activeGlassZone
    : (detailZones[0] ? detailZones[0].id : "");
  const customizedZoneCount = detailZones.filter((z) => z.customized).length;
  const visibleDetailZones = expandAllZones
    ? detailZones
    : detailZones.filter((z) => z.id === activeZoneId);

  const presetSectionOpen = tabbed || presetsOpen === true;
  const presetSection = (!sidebarSurface && ctx.glassPresets)
    ? React.createElement("div", { className: "we-picker__section", key: "gp-section" },
        tabbed
          ? React.createElement("div", { className: "we-picker__section-head" },
              React.createElement("span", { className: "we-picker__section-label" }, weT("主题预设")),
            )
          : sectionHead(weT("主题预设"), presetSectionOpen, onTogglePresetsSection),
        presetSectionOpen && renderGlassPresetsBlock(ctx.glassPresets),
      )
    : null;
  // 分段模式下「主题预设」归属「主题配色」子页签，而玻璃材质与区域玻璃归属「玻璃圆角」子页签。
  if (ctx.glassPart === "presets") return presetSection;
  const includePresets = ctx.glassPart !== "glass";

  // ── 分段模式下的 1:1 Prismux 工作台分区独立玻璃（全员统一「关闭 / 跟随 / 自定义」三态口径）──
  const UNIFIED_ZONE_OPTIONS = [
    { id: "off", label: weT("关闭") },
    { id: "follow", label: weT("跟随") },
    { id: "custom", label: weT("自定义") },
  ];
  const buildPrismuxZoneCard = (zone) => {
    const options = Array.isArray(zone.options) ? zone.options : UNIFIED_ZONE_OPTIONS;
    const activeOpt = zone.mode || (zone.customized ? "custom" : "follow");
    const isCustom = activeOpt === "custom";
    const isActiveHighlight = activeOpt !== "follow" && activeOpt !== "off";
    return React.createElement("div", {
      key: "pmx-zone-" + zone.id,
      className: "we-pmx-zone-card" + (isCustom ? " is-custom" : "") + (activeOpt === "off" ? " is-off" : ""),
    },
      React.createElement("div", { className: "we-pmx-zone-head" },
        React.createElement("div", { className: "we-pmx-zone-meta" },
          React.createElement("div", { className: "we-pmx-zone-name" },
            React.createElement("span", {
              className: "we-pmx-zone-dot" + (isActiveHighlight ? " is-custom" : "") + (activeOpt === "off" ? " is-off" : ""),
              "aria-hidden": "true",
            }),
            React.createElement("span", null, zone.title),
          ),
          React.createElement("div", { className: "we-pmx-zone-summary" }, zone.summary),
          (zone.hint || zone.capability || zone.statusText) && React.createElement("div", { className: "we-pmx-zone-summary" },
            (zone.hint || ""),
            zone.capability ? (zone.hint ? " · " : "") + (ZONE_CAPABILITY[zone.capability] || "") : "",
            zone.statusText ? " · " + zone.statusText : "",
          ),
        ),
        React.createElement("div", { className: "we-pmx-zone-seg", role: "group", "aria-label": zone.title },
          options.map((opt) => React.createElement("button", {
            key: opt.id,
            type: "button",
            className: "we-pmx-zone-seg-btn" + (activeOpt === opt.id ? " is-active" : ""),
            "aria-pressed": activeOpt === opt.id ? "true" : "false",
            onClick: () => {
              if (typeof zone.onSelectMode === "function") zone.onSelectMode(opt.id);
              else if (typeof zone.onToggle === "function") zone.onToggle(opt.id === "custom");
            },
          }, opt.label)),
        ),
      ),
      isCustom && zone.controls && zone.controls.length > 0 && React.createElement("div", { className: "we-pmx-zone-body" },
        ...zone.controls,
      ),
    );
  };

  // 分组渲染：展开态按「工作台 / 对话与正文 / 浮层与卡片」分段；单卡态也保留组名，
  // 让用户在侧栏切换分区时知道自己落在了哪一组。
  const renderZoneGroups = (zones) => {
    const out = [];
    for (const g of ZONE_GROUPS) {
      const list = zones.filter((z) => z.group === g.id);
      if (!list.length) continue;
      out.push(React.createElement("div", { className: "we-pmx-subgroup-title", key: "zg-" + g.id }, g.label));
      for (const z of list) out.push(buildPrismuxZoneCard(z));
    }
    return out;
  };

  const prismuxPinnedZones = [];
  const prismuxExtraZones = [];
  if (tabbed) {
    const gAlpha = Number(sel.glassAlpha) || 0;
    const gBlur = Number(sel.blur) || 0;
    const globalBrief = weT("跟随全局 · {a}% / {b}px", { a: gAlpha, b: gBlur });
    const policyOf = (id) => (sel.glassSurfacePolicy && sel.glassSurfacePolicy[id]) || "auto";
    const makeZoneControls = (c, cn) => {
      const P = (param) => childGlassKey(c.id, param);
      // 量程取注册表（`params` 的值就是上限），不再在面板里手写 60 / 100；
      // 两个带地板的 alpha 面把滑块收到地板点（见 ZONE_SLIDER_MAX）。
      const maxOf = (param) => (param === "transparency" && ZONE_SLIDER_MAX[c.id])
        ? ZONE_SLIDER_MAX[c.id] : c.params[param];
      const valueOf = (param) => Math.min(Number(sel[P(param)]) || 0, maxOf(param));
      // 卡片头已经写了面名 ⇒ 行标签不再重复「XX玻璃·」（避免"设置窗"卡里又出现"设置窗口玻璃"）。
      const LBL = {
        transparency: cn.short + " · " + weT("透明度"),
        blur: cn.short + " · " + weT("雾化"),
        fidelity: cn.short + " · " + weT("保真度"),
        color: cn.short + " · " + weT("底色"),
      };
      const list = [];
      if (c.params.blur !== undefined) {
        list.push(SliderRow(LBL.blur, 0, maxOf("blur"), 1, valueOf("blur"), (v, live) => onGlassChildParam(c.id, "blur", v, live), "px", "pmx-blur-" + c.id));
      }
      if (c.params.transparency !== undefined) {
        list.push(SliderRow(LBL.transparency, 0, maxOf("transparency"), 5, valueOf("transparency"), (v, live) => onGlassChildParam(c.id, "transparency", v, live), "%", "pmx-alpha-" + c.id));
      }
      if (c.params.fidelity !== undefined) {
        list.push(SliderRow(LBL.fidelity, 0, 100, 5, valueOf("fidelity"), (v, live) => onGlassChildParam(c.id, "fidelity", v, live), "%", "pmx-fid-" + c.id));
      }
      if (c.params.color !== undefined) {
        list.push(swatchRow(LBL.color, GLASS_COLOR_PRESETS, sel[P("color")], (v, live) => onGlassChildParam(c.id, "color", v, live), {
          key: "pmx-color-" + c.id,
          resetValue: "",
          resetLabel: weT("跟随"),
          emptyLabel: weT("跟随"),
          colorValue: glassPair.light || "#ffffff",
        }));
      }
      return list;
    };
    const fireSwitch = (fn, checked) => {
      if (typeof fn === "function") fn({ target: { checked: checked === true } });
    };
    // 置顶常用区 ①：左侧栏（关闭 / 跟随 / 自定义）
    const lsOn = sel.leftSidebarGlass === true;
    const lsCustom = lsOn && !!(childIndependentOn && childIndependentOn("leftSidebar"));
    const lsMode = !lsOn ? "off" : (lsCustom ? "custom" : "follow");
    prismuxPinnedZones.push({
      id: "leftSidebar",
      short: weT("左侧栏"),
      title: weT("左侧栏"),
      mode: lsMode,
      customized: lsCustom,
      summary: lsMode === "off"
        ? weT("已关闭 · 保留原生外观")
        : (lsMode === "custom"
          ? weT("独立自定义 · {a}% / {b}px", { a: sel.leftSidebarTransparency, b: sel.leftSidebarBlur })
          : globalBrief),
      onSelectMode: (m) => {
        if (m === "off") {
          if (lsOn) fireSwitch(onLeftSidebarGlass, false);
          return;
        }
        if (!lsOn) fireSwitch(onLeftSidebarGlass, true);
        if (typeof onToggleChildIndependent === "function") onToggleChildIndependent("leftSidebar", m === "custom");
      },
      controls: [
        SliderRow(weT("左侧栏玻璃·玻璃透明度"), 0, 100, 5, sel.leftSidebarTransparency, (v, live) => onGlassChildParam("leftSidebar", "transparency", v, live), "%", "pmx-ls-alpha"),
        SliderRow(weT("左侧栏玻璃·雾化"), 0, 60, 1, sel.leftSidebarBlur, (v, live) => onGlassChildParam("leftSidebar", "blur", v, live), "px", "pmx-ls-blur"),
      ],
    });
    // 置顶常用区 ②：右侧功能边栏（统一关闭 / 跟随 / 自定义；全透开关收进自定义展开项）
    if (sel.sidebarPresent) {
      const sbGlass = sel.sidebarGlass === true;
      const sbClear = sel.sidebarFullClear === true;
      const sbFollow = sel.sidebarFollowGlobal === true;
      const sbMode = !sbGlass ? "off" : ((sbClear || !sbFollow) ? "custom" : "follow");
      prismuxPinnedZones.push({
        id: "sidebar",
        short: weT("右侧栏"),
        title: weT("右侧栏"),
        mode: sbMode,
        customized: sbMode === "custom",
        summary: sbMode === "off"
          ? weT("已关闭 · 保留原生外观")
          : (sbClear
            ? weT("独立自定义 · 全透明模式")
            : (sbMode === "custom"
              ? weT("独立自定义 · {a}% / {b}px", { a: sel.sidebarAlpha, b: sel.sidebarBlur })
              : globalBrief)),
        onSelectMode: (m) => {
          if (m === "off") {
            if (sbClear) fireSwitch(onSidebarFullClear, false);
            if (sbGlass) fireSwitch(onSidebarGlass, false);
            return;
          }
          if (!sbGlass) fireSwitch(onSidebarGlass, true);
          if (m === "follow") {
            if (sbClear) fireSwitch(onSidebarFullClear, false);
            if (!sbFollow) fireSwitch(onSidebarFollowGlobal, true);
            if (typeof onToggleChildIndependent === "function") onToggleChildIndependent("sidebar", false);
          } else if (m === "custom") {
            if (sbFollow) fireSwitch(onSidebarFollowGlobal, false);
            if (typeof onToggleChildIndependent === "function") onToggleChildIndependent("sidebar", true);
          }
        },
        controls: [
          switchRow(weT("侧栏全透明"), sbClear, onSidebarFullClear, {
            key: "pmx-sb-fullclear",
            hint: weT("壁纸下撤掉侧栏的可读性底、色染与模糊"),
          }),
          !sbClear && SliderRow(weT("侧栏模糊"), 0, 60, 1, sel.sidebarBlur, onSidebarBlur, "px", "pmx-sb-blur"),
          !sbClear && SliderRow(weT("侧栏透明度"), 0, 100, 1, sel.sidebarAlpha, onSidebarAlpha, "%", "pmx-sb-alpha"),
          !sbClear && swatchRow(weT("侧栏玻璃颜色"), GLASS_COLOR_PRESETS, sel.sidebarColor, onSidebarColor, {
            key: "pmx-sb-color",
            resetValue: "#ffffff",
            resetLabel: weT("重置"),
          }),
        ].filter(Boolean),
      });
    }
    // 置顶常用区 ③：标题栏（与左侧栏、右侧功能边栏统一顶置，关闭 / 跟随 / 自定义）
    const tbOn = sel.titlebarGlass === true;
    const tbCustom = tbOn && !!(childIndependentOn && childIndependentOn("titlebar"));
    const tbMode = !tbOn ? "off" : (tbCustom ? "custom" : "follow");
    prismuxPinnedZones.push({
      id: "titlebar",
      short: weT("标题栏"),
      title: weT("标题栏"),
      mode: tbMode,
      customized: tbCustom,
      summary: tbMode === "off"
        ? weT("已关闭 · 保留原生外观")
        : (tbMode === "custom"
          ? weT("独立自定义 · {a}% / {b}px", { a: sel.titlebarTransparency, b: sel.titlebarBlur })
          : globalBrief),
      onSelectMode: (m) => {
        if (m === "off") {
          if (tbOn) fireSwitch(onTitlebarGlass, false);
          return;
        }
        if (!tbOn) fireSwitch(onTitlebarGlass, true);
        if (typeof onToggleChildIndependent === "function") onToggleChildIndependent("titlebar", m === "custom");
      },
      controls: [
        SliderRow(weT("标题栏玻璃·玻璃透明度"), 0, 100, 5, sel.titlebarTransparency, (v, live) => onGlassChildParam("titlebar", "transparency", v, live), "%", "pmx-tb-alpha"),
        SliderRow(weT("标题栏玻璃·雾化"), 0, 60, 1, sel.titlebarBlur, (v, live) => onGlassChildParam("titlebar", "blur", v, live), "px", "pmx-tb-blur"),
      ],
    });
    // 其他区域玻璃 ①：内容面（文件 / 编辑器 / 终端，落入下方分区卡片，与 Beta 口径对齐）
    if (sel.sidebarGlass === true) {
      const contentNative = policyOf("content") === "native";
      const contentCustom = !contentNative && !!(childIndependentOn && childIndependentOn("sidebarContent"));
      const contentMode = contentNative ? "off" : (contentCustom ? "custom" : "follow");
      const contentMeta = zoneMetaOf("sidebarContent");
      prismuxExtraZones.push({
        id: "sidebarContent",
        short: weT("内容面"),
        title: weT("内容面（文件 / 编辑器 / 终端）"),
        mode: contentMode,
        customized: contentCustom,
        summary: contentMode === "off"
          ? weT("已关闭 · 保留原生外观")
          : (contentMode === "custom"
            ? weT("独立自定义 · 透明 {a}%", { a: sel.sidebarContentAlpha })
            : globalBrief),
        group: contentMeta.group,
        hint: contentMeta.hint,
        capability: contentMeta.capability,
        statusText: zoneStatus(contentMeta.statusId),
        onSelectMode: (m) => {
          if (typeof onGlassZoneMode === "function") onGlassZoneMode("sidebarContent", m);
        },
        controls: [
          SliderRow(weT("内容面透明度"), 0, 100, 5, sel.sidebarContentAlpha, onSidebarContentAlpha, "%", "pmx-content-alpha"),
          swatchRow(weT("内容面底色"), GLASS_COLOR_PRESETS, sel.sidebarContentColor, onSidebarContentColor, {
            key: "pmx-content-color",
            emptyLabel: weT("主题"),
            auto: React.createElement("button", {
              key: "auto",
              className: "we-picker__swatch we-picker__swatch--auto" + (sel.sidebarContentColor === "" ? " we-picker__swatch--active" : ""),
              type: "button",
              disabled: sel.sidebarContentColor === "",
              title: weT("跟随主题面板色"),
              onClick: () => onSidebarContentColor(""), "aria-label": weT("内容面底色 跟随主题"),
            }, weT("跟随")),
            colorValue: sel.sidebarContentColor || "#1e1f26",
          }),
        ],
      });
    }
    if (sel.thinkingGlass === true && sel.thinkingNative !== true) {
      const capBlur = Number(sel.capsuleBlur) || 0;
      const capCol = String(sel.capsuleColor || "").trim().toLowerCase();
      const capIsDefault = capBlur === 8 && (!capCol || capCol === "#ffffff");
      const capMode = capBlur === 0 ? "off" : (capIsDefault ? "follow" : "custom");
      const capMeta = zoneMetaOf("capsule");
      prismuxExtraZones.push({
        id: "capsule",
        short: weT("胶囊"),
        title: weT("胶囊按钮与微条"),
        mode: capMode,
        customized: capMode === "custom",
        group: capMeta.group,
        hint: capMeta.hint,
        capability: capMeta.capability,
        summary: capMode === "off"
          ? weT("已关闭 · 无雾化")
          : (capMode === "follow" ? weT("跟随默认 · 8px") : weT("独立自定义 · 雾化 {b}px", { b: capBlur })),
        onSelectMode: (m) => {
          if (m === "off") {
            if (typeof onCapsuleBlur === "function") onCapsuleBlur(0);
          } else if (m === "follow") {
            if (typeof onCapsuleBlur === "function") onCapsuleBlur(8);
            if (typeof onCapsuleColor === "function") onCapsuleColor("#ffffff");
          } else if (m === "custom") {
            if (typeof onCapsuleBlur === "function" && (capBlur === 0 || capIsDefault)) onCapsuleBlur(12);
          }
        },
        controls: [
          SliderRow(weT("胶囊雾化"), 0, 60, 1, sel.capsuleBlur, onCapsuleBlur, "px", "pmx-capsule-blur"),
          swatchRow(weT("胶囊颜色"), GLASS_COLOR_PRESETS, sel.capsuleColor, onCapsuleColor, {
            key: "pmx-capsule-color",
            resetValue: "#ffffff",
            resetLabel: weT("重置"),
          }),
        ],
      });
    }
    for (const c of children) {
      const cn = CHILD_CN[c.id];
      if (!cn || c.id === "leftSidebar") continue;
      if (c.master && sel[c.master] !== true) continue;
      const indep = !!(childIndependentOn && childIndependentOn(c.id));
      const P = (param) => childGlassKey(c.id, param);
      const hasAlpha = c.params.transparency !== undefined;
      const hasBlur = c.params.blur !== undefined;
      const cA = hasAlpha ? Number(sel[P("transparency")] || 0) : gAlpha;
      const cB = hasBlur ? Number(sel[P("blur")] || 0) : gBlur;
      let zMode = indep ? "custom" : "follow";
      let zSummary = indep ? weT("独立自定义 · {a}% / {b}px", { a: cA, b: cB }) : globalBrief;
      if (c.id === "settingsWindow") {
        const swNative = policyOf("settings-window") === "native";
        zMode = swNative ? "off" : (indep ? "custom" : "follow");
        zSummary = zMode === "off"
          ? weT("已关闭 · 保留原生外观")
          : (zMode === "custom" ? weT("独立自定义 · {a}% / {b}px", { a: cA, b: cB }) : globalBrief);
      } else if (c.id === "conversation") {
        const convOff = sel.thinkingNative === true;
        zMode = convOff ? "off" : (indep ? "custom" : "follow");
        zSummary = zMode === "off"
          ? weT("已关闭 · 保留原生外观")
          : (zMode === "custom" ? weT("独立自定义 · 保真 {a}%", { a: sel[P("fidelity")] }) : globalBrief);
      } else {
        // v10：off 是 glassMode 的第三态（不再从"两个参数都为 0"反推 —— 那会把
        // 用户自己拖到底误显示成"已关闭"，而且关掉后再切自定义会丢原值）。
        const gMode = (sel.glassMode && sel.glassMode[c.id]) || "inherit";
        zMode = gMode === "off" ? "off" : (indep ? "custom" : "follow");
        zSummary = zMode === "off"
          ? weT("已关闭 · 保持实底")
          : (zMode === "custom" ? weT("独立自定义 · {a}% / {b}px", { a: cA, b: cB }) : globalBrief);
      }
      // 三态切换统一交给原子处理器（一次写盘 + 一次 emit）；面板不再各自拼 mode/参数/策略。
      const onSelectMode = (m) => {
        if (typeof onGlassZoneMode === "function") onGlassZoneMode(c.id, m);
      };
      const zMeta = zoneMetaOf(c.id, cn);
      prismuxExtraZones.push({
        id: c.id,
        short: cn.short,
        title: cn.short,
        mode: zMode,
        customized: zMode === "custom",
        summary: zSummary,
        group: zMeta.group,
        hint: zMeta.hint,
        capability: zMeta.capability,
        statusText: zoneStatus(zMeta.statusId),
        onSelectMode,
        controls: makeZoneControls(c, cn),
      });
    }
  }
  const activeExtraId = prismuxExtraZones.some((z) => z.id === activeGlassZone)
    ? activeGlassZone
    : (prismuxExtraZones[0] ? prismuxExtraZones[0].id : "");
  const visibleExtraZones = expandAllZones
    ? prismuxExtraZones
    : prismuxExtraZones.filter((z) => z.id === activeExtraId);

  // ── Beta 专属新卡片：工作台分区独立玻璃（1:1 Prismux：窗口外框 / 右侧功能边栏 / 更多工作台分区 + 全部跟随全局）──
  if (ctx.glassPart === "betaZones") {
    const betaOn = sel.glassInnerCornersBeta === true;
    const gAlpha = Number(sel.glassAlpha) || 0;
    const gBlur = Number(sel.blur) || 0;
    const globalBrief = weT("跟随全局 · {a}% / {b}px", { a: gAlpha, b: gBlur });
    const lsZone = prismuxPinnedZones.find((z) => z.id === "leftSidebar");
    const tbZone = prismuxPinnedZones.find((z) => z.id === "titlebar");
    const frameOff = lsZone && lsZone.mode === "off" && (!tbZone || tbZone.mode === "off");
    const frameCustom = !frameOff && ((lsZone && lsZone.mode === "custom") || (tbZone && tbZone.mode === "custom"));
    const frameMode = frameOff ? "off" : (frameCustom ? "custom" : "follow");
    const betaPinned = [
      {
        id: "windowFrame",
        short: weT("窗口外框"),
        title: weT("窗口外框"),
        mode: frameMode,
        customized: frameCustom,
        summary: frameMode === "off"
          ? weT("已关闭 · 保留原生外观")
          : (frameMode === "custom"
            ? weT("独立自定义 · {a}% / {b}px", { a: sel.leftSidebarTransparency, b: sel.leftSidebarBlur })
            : globalBrief),
        onSelectMode: (m) => {
          if (lsZone && typeof lsZone.onSelectMode === "function") lsZone.onSelectMode(m);
          if (tbZone && typeof tbZone.onSelectMode === "function") tbZone.onSelectMode(m);
        },
        controls: [
          SliderRow(weT("窗口外框·玻璃透明度"), 0, 100, 5, sel.leftSidebarTransparency, (v) => {
            onGlassChildParam("leftSidebar", "transparency", v);
            onGlassChildParam("titlebar", "transparency", v);
          }, "%", "beta-frame-alpha"),
          SliderRow(weT("窗口外框·雾化"), 0, 60, 1, sel.leftSidebarBlur, (v) => {
            onGlassChildParam("leftSidebar", "blur", v);
            onGlassChildParam("titlebar", "blur", v);
          }, "px", "beta-frame-blur"),
        ],
      },
    ];
    const betaMore = prismuxExtraZones.slice();
    const betaActiveId = betaMore.some((z) => z.id === activeGlassZone)
      ? activeGlassZone
      : (betaMore[0] ? betaMore[0].id : "");
    const betaVisibleMore = expandAllZones
      ? betaMore
      : betaMore.filter((z) => z.id === betaActiveId);
    const resetAllBetaZones = () => {
      for (let i = 0; i < betaPinned.length; i++) {
        if (typeof betaPinned[i].onSelectMode === "function") betaPinned[i].onSelectMode("follow");
      }
      for (let i = 0; i < betaMore.length; i++) {
        if (typeof betaMore[i].onSelectMode === "function") betaMore[i].onSelectMode("follow");
      }
    };
    return React.createElement("div", {
      className: "we-picker__section we-beta-card" + (betaOn ? "" : " is-locked"),
      key: "beta-workbench-zones-section",
    },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" },
          weT("工作台分区独立玻璃"),
          React.createElement("span", { className: "we-beta-pill" }, "Beta"),
        ),
        betaOn
          ? React.createElement("button", {
              type: "button",
              className: "we-pmx-zones-expand-btn",
              onClick: resetAllBetaZones,
              title: weT("把所有工作台分区恢复为跟随全局玻璃"),
            }, weT("全部跟随全局"))
          : React.createElement("span", { className: "we-pmx-status-pill" }, weT("需先开启内圆角")),
      ),
      !betaOn
        ? React.createElement("div", { className: "we-beta-gate-banner", role: "note" },
            weT("开启上方「启用 Prismux 内圆角玻璃（Beta）」后解锁工作台分区独立玻璃。"))
        : React.createElement(React.Fragment, null,
            betaPinned.map(buildPrismuxZoneCard),
            betaMore.length > 0 && React.createElement(React.Fragment, null,
              React.createElement("div", { className: "we-pmx-zones-more-head" },
                React.createElement("span", { className: "we-pmx-zones-more-lbl" }, weT("其他区域玻璃")),
                interactiveZones && typeof onToggleGlassZonesExpandAll === "function"
                  && React.createElement("button", {
                    type: "button",
                    className: "we-pmx-zones-expand-btn",
                    "aria-expanded": expandAllZones ? "true" : "false",
                    onClick: () => onToggleGlassZonesExpandAll(),
                  }, expandAllZones ? weT("切回单区") : weT("展开全部 {n} 区", { n: betaMore.length })),
              ),
              !expandAllZones && React.createElement("div", {
                className: "we-pmx-zones-grid" + (sidebarSurface ? " is-compact" : ""),
                role: "tablist",
                "aria-label": weT("选择要调节的玻璃分区"),
              },
                betaMore.map((z) => React.createElement("button", {
                  key: z.id,
                  type: "button",
                  role: "tab",
                  "aria-selected": z.id === betaActiveId ? "true" : "false",
                  className: "we-pmx-zone-tab"
                    + (z.id === betaActiveId ? " is-active" : "")
                    + (z.customized ? " is-custom" : ""),
                  onClick: () => onSelectGlassZone(z.id),
                },
                  React.createElement("span", {
                    className: "we-pmx-zone-dot" + (z.customized ? " is-custom" : "") + (z.mode === "off" ? " is-off" : ""),
                    "aria-hidden": "true",
                  }),
                  React.createElement("span", null, z.short),
                )),
              ),
              renderZoneGroups(betaVisibleMore),
            ),
            React.createElement("details", { className: "we-picker__adv-fold", key: "beta-glass-adv-fold" },
              React.createElement("summary", null, weT("对话区与高级兼容")),
              React.createElement("div", { className: "we-picker__adv-fold-body" },
                renderCompactChatRows("beta"),
                renderCompactAdvRows("beta"),
              ),
            ),
          ),
    );
  }

  const materialBody = open && React.createElement(React.Fragment, null,
        !sidebarSurface && switchRow(weT("深色单独设置"), sel.glassDarkSeparate === true, (e) => onGlassDarkSeparate(e.target.checked), {
          key: "glass-dark-separate",
          tooltip: weT("关闭时一个颜色同时用于浅色与深色两套（内部仍存两套值）；开启后浅色/深色分别设置"),
        }),
        swatchRow(weT("玻璃颜色"), GLASS_COLOR_PRESETS,
          glassPair.light,
          (hex, live) => onGlassColor("light", hex, live), {
            key: "glass-color",
            resetValue: "#ffffff",
            resetLabel: weT("重置"),
          }),
        !sidebarSurface && sel.glassDarkSeparate === true && swatchRow(weT("玻璃颜色 · 深色"), GLASS_COLOR_PRESETS, glassPair.dark,
          (hex, live) => onGlassColor("dark", hex, live), {
            key: "glass-color-dark",
            resetValue: "#0d1524",
            resetLabel: weT("重置"),
          }),
        React.createElement("div", { className: "we-glass-sliders-grid" + (sidebarSurface ? " is-compact" : ""), key: "glass-sliders-grid" },
          SliderRow(weT("玻璃透明度"), 0, 100, 5, sel.glassAlpha, onGlassAlpha, "%"),
          SliderRow(weT("雾化"), 0, 60, 1, sel.blur, onBlur, "px", "glass-frost", {
            tooltip: weT("玻璃面板（对话栏卡片、左侧栏、设置窗口、插件浮层）的模糊半径 —— 越大越像磨砂玻璃；色彩饱和度不随本滑块变化。侧栏有自己的「侧栏模糊」，不受本项影响"),
          }),
          SliderRow(weT("玻璃保真度"), 0, 100, 5, sel.glassFidelity, onGlassFidelity, "%", "glass-fidelity", {
            tooltip: weT("100 = 完整可读性红线（默认）：自定义玻璃色经亮度钳制，正文对比度始终 ≥4.5:1 —— 深色主题下颜色被压暗、浅色主题下被提亮。拉低后颜色更贴你选的原色，但正文在极端明暗的壁纸上可能看不清；看不清字时把本项拉回 100，或按「看不清字三步」调节。"),
          }),
          SliderRow(weT("镜面高光"), 0, 100, 5, sel.glassSheenStrength, onGlassSheenStrength, "%", "glass-sheen", {
            tooltip: weT("玻璃面板表面那层白色镜面高光（釉光）的强度：100 = 现状；0 = 完全去掉，只保留底色与雾化。左侧栏、标题栏与侧栏的高光也一起吃这个旋钮。"),
          }),
          tabbed && typeof onBorder === "function" && SliderRow(weT("边框"), 0, 90, 5, Math.round((Number(sel.border) || 0) * 100), onBorder, "%", "border-emphasis", {
            tooltip: weT("提高边框 / 分割线的对比度（浅色与深色主题通用）"),
          }),
        ),
        !tabbed && switchRow(
          React.createElement(React.Fragment, null, weT("玻璃圆角态"), React.createElement("span", { className: "we-beta-pill" }, "Beta")),
          sel.glassInnerCornersBeta === true,
          (e) => typeof onGlassInnerCornersBeta === "function" && onGlassInnerCornersBeta(e),
          {
            key: "glass-inner-corners-beta",
            hint: weT("切换为 Prismux 内圆角设计语言（居中圆角画窗与连续玻璃外框）"),
            tooltip: weT("Beta 实验功能：开启后主内容区与对话画布切换为 Prismux 内圆角画窗设计语言；关闭即恢复默认形态。"),
          },
        ),
      );
  const zonesBody = zonesOpen && React.createElement(React.Fragment, null,
        // ── 分区 ①：对话区玻璃（分段模式精简扁平化，非分段保留旧版完整文案供兼容）──
        React.createElement("div", { className: "we-pmx-subgroup", key: "gz-chat-group" },
          React.createElement("div", { className: "we-pmx-subgroup-title" }, weT("对话区")),
          tabbed
            ? renderCompactChatRows("tab")
            : React.createElement(React.Fragment, null,
                React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap", key: "thinking-mode" },
                  ctlText(weT("思考块液态玻璃"), weT("对话内容的三挡：关（半透明）/ 液态玻璃 / 原生（正文实色、输入框保持玻璃）")),
                  React.createElement("div", { className: "we-picker__seg" },
                    thinkGear("off", weT("关"), weT("对话区保持半透明：壁纸透过面板与代码块显出来（无磨砂）")),
                    thinkGear("glass", weT("液态玻璃"), weT("思考区与文件卡清底，文字胶囊与七类工具内容玻璃；代码块随玻璃透明度透出壁纸")),
                    thinkGear("native", weT("原生"), weT("消息正文（气泡、代码块、思考区）恢复 DSH 原生不透明实色；输入框与对话画布保留玻璃透壁纸；胶囊与思考条的玻璃细调在本挡停用")),
                  ),
                ),
                thinkMode === "glass" ? switchRow(weT("表格可读底"), sel.tableReadability !== false, onTableReadability, {
                  key: "table-readability",
                  hint: weT("关闭后，表格恢复宿主样式，壁纸可透过表格。"),
                }) : null,
                switchRow(weT("输入框保留原生"), sel.composerNative === true, onComposerNative, {
                  key: "composer-native",
                  hint: weT("输入卡片回到宿主不透明底色，其余玻璃不变"),
                  tooltip: weT("只影响对话输入框（composer）：把它的底色退回宿主原值，不再透壁纸、也不再吃玻璃霜。气泡、侧栏、设置窗口的玻璃不受影响；与「思考块液态玻璃」的「原生」挡可以同时开——那一挡只回退正文，本挡只回退输入框。"),
                }),
                switchRow(weT("代码块标题条原生实底"), sel.codeBannerNative === true, onCodeBannerNative, {
                  key: "code-banner-native",
                  hint: weT("标题条回到宿主不透明底，摘霜并停掉滚动裁切"),
                  tooltip: weT("只影响代码块滚动贴顶的那条标题条（语言 / 自动换行 / 复制那一行）：把插件为它重铺的玻璃底板与滚动裁切动画退回宿主原生，代码块正文与其余玻璃面不变。"),
                }),
                switchRow(weT("代码块标题条不吸顶"), sel.codeBannerUnstick === true, onCodeBannerUnstick, {
                  key: "code-banner-unstick",
                  hint: weT("标题条随代码块一起滚走，不再贴顶"),
                  tooltip: weT("宿主默认让代码块标题条 sticky 贴顶。打开后把它按回 static：滚动长代码块时标题条跟着内容一起滚走，不再固定在最上面。与「代码块标题条原生实底」可同时开。"),
                }),
              ),
        ),
        // ── 分区 ②（仅非分段兼容模式保留旧开关墙；分段模式下已全部整合进下方「工作台分区独立玻璃」，彻底去重）──
        !tabbed && React.createElement("div", { className: "we-pmx-subgroup", key: "gz-chrome-group" },
          React.createElement("div", { className: "we-pmx-subgroup-title" }, weT("框架与侧栏")),
          React.createElement("div", { className: "we-glass-switch-grid" + (sidebarSurface ? " is-compact" : "") },
            switchRow(weT("左侧栏液态玻璃"), sel.leftSidebarGlass === true, onLeftSidebarGlass, {
              key: "left-sidebar-glass",
              hint: weT("左侧栏也跟随玻璃配方（配色 / 玻璃颜色 / 透明度 / 雾化 / 边框）"),
              tooltip: weT("宿主原生左侧栏（会话列表 / 工作区那一列）默认直接透出壁纸、不吃玻璃参数。打开后它变成与其余界面同款的玻璃面板，跟随「配色 / 玻璃颜色 / 玻璃透明度 / 雾化 / 边框」；关闭即恢复原生观感。默认关。"),
            }),
            switchRow(weT("标题栏液态玻璃"), sel.titlebarGlass === true, onTitlebarGlass, {
              key: "titlebar-glass",
              hint: weT("标题栏也跟随玻璃配方（配色 / 玻璃颜色 / 透明度 / 雾化 / 边框）"),
              tooltip: weT("桌面壳顶栏（拖拽区 / 窗口按钮那一行）默认保持不透明底色。打开后它变成与其余界面、**以及左侧栏完全同款**的玻璃面板，跟随「配色 / 玻璃颜色 / 玻璃透明度 / 雾化 / 边框」——两侧栏同一数值下观感一致，不会出现色差；关闭即恢复原生观感。默认关。"),
            }),
            sel.sidebarPresent && switchRow(weT("侧栏液态玻璃"), sel.sidebarGlass, onSidebarGlass, {
              key: "sidebar-glass-toggle",
              hint: weT("dsh-better-sidebar 侧栏毛玻璃适配"),
              tooltip: weT("dsh-better-sidebar 侧栏（文件 / 终端 / Git 等面板）的毛玻璃适配；关闭则恢复其原生外观"),
            }),
            sel.sidebarPresent && switchRow(weT("侧栏全透明"), sel.sidebarFullClear === true, onSidebarFullClear, {
              key: "sidebar-fullclear",
              hint: weT("壁纸下撤掉侧栏的可读性底、色染与模糊"),
              tooltip: weT("打开：壁纸激活时侧栏的可读性下限、色染与釉光整块撤掉，壁纸原样透出（文字直接压在壁纸上）；左右栏装饰叶的模糊也一起关掉（全透明档下侧栏模糊不再跟随全局雾化旋钮）。关闭（默认）：保留可读性下限，最坏壁纸下正文仍 ≥4.5:1"),
            }),
            sel.sidebarPresent && sel.sidebarGlass && switchRow(weT("侧栏玻璃跟随全局"), sel.sidebarFollowGlobal === true, onSidebarFollowGlobal, {
              key: "sidebar-follow-global",
              hint: weT("模糊 / 透明度 / 底色都跟随全局玻璃"),
              tooltip: weT("打开：侧栏玻璃跟随「玻璃 / 玻璃透明度 / 玻璃颜色」（与原生左栏同一条配方，两侧栏一致）；关闭：用下面三个旋钮单独调侧栏"),
            }),
            switchRow(weT("开屏期间不接管"), sel.glassBootHold === true, onGlassBootHold, {
              key: "glass-boot-hold",
              hint: weT("启动后先保持宿主原生外观，开屏动画播完再上玻璃"),
              tooltip: weT("启动后先不接管宿主界面：玻璃的令牌映射、雾罩与面板配方在开屏阶段都不挂，宿主开屏动画 / 第三方 boot 动画按原生亮度播完再上玻璃。放行先到先得：你随手点一下或按个键（说明已经进到使用态），或者最晚 10 秒。壁纸不受影响，照常上。关闭（默认）与现在完全一样。"),
            }),
          ),
        ),
        // ── 分区 ③：工作台分区独立玻璃（分段模式下统一关闭 / 跟随 / 自定义三态口径）──
        tabbed
          ? React.createElement("div", { className: "we-pmx-subgroup we-pmx-zones-wrap", key: "gz-override-group" },
              React.createElement("div", { className: "we-pmx-zones-top" },
                React.createElement("span", { className: "we-pmx-subgroup-title" }, weT("工作台分区独立玻璃")),
              ),
              prismuxPinnedZones.map(buildPrismuxZoneCard),
              prismuxExtraZones.length > 0 && React.createElement(React.Fragment, null,
                React.createElement("div", { className: "we-pmx-zones-more-head" },
                  React.createElement("span", { className: "we-pmx-zones-more-lbl" }, weT("其他区域玻璃")),
                  typeof onGlassZonesFollowAll === "function"
                    && React.createElement("button", {
                      type: "button",
                      className: "we-pmx-zones-expand-btn",
                      onClick: () => onGlassZonesFollowAll(prismuxExtraZones.map((z) => z.id)),
                    }, weT("全部跟随全局")),
                  interactiveZones && typeof onToggleGlassZonesExpandAll === "function"
                    && React.createElement("button", {
                      type: "button",
                      className: "we-pmx-zones-expand-btn",
                      "aria-expanded": expandAllZones ? "true" : "false",
                      onClick: () => onToggleGlassZonesExpandAll(),
                    }, expandAllZones ? weT("切回单区") : weT("展开全部 {n} 区", { n: prismuxExtraZones.length })),
                ),
                !expandAllZones && React.createElement("div", {
                  className: "we-pmx-zones-grid" + (sidebarSurface ? " is-compact" : ""),
                  role: "tablist",
                  "aria-label": weT("选择要调节的玻璃分区"),
                },
                  prismuxExtraZones.map((z) => React.createElement("button", {
                    key: z.id,
                    type: "button",
                    role: "tab",
                    "aria-selected": z.id === activeExtraId ? "true" : "false",
                    className: "we-pmx-zone-tab"
                      + (z.id === activeExtraId ? " is-active" : "")
                      + (z.customized ? " is-custom" : ""),
                    title: z.hint || z.short,
                    onClick: () => onSelectGlassZone(z.id),
                  },
                    React.createElement("span", {
                      className: "we-pmx-zone-dot" + (z.customized ? " is-custom" : "") + (z.mode === "off" ? " is-off" : ""),
                      "aria-hidden": "true",
                    }),
                    React.createElement("span", null, z.short),
                  )),
                ),
                renderZoneGroups(visibleExtraZones),
              ),
            )
          : (contentOverrideRows.length > 0 || sidebarSurface) && React.createElement("div", { className: "we-pmx-subgroup", key: "gz-override-group" },
              React.createElement("div", { className: "we-pmx-subgroup-title" }, weT("内容面与独立微调")),
              ...contentOverrideRows,
              sidebarSurface && switchRow(weT("详细玻璃调节"), glassDetailOpen === true,
                (e) => onToggleGlassDetail && onToggleGlassDetail(e.target.checked), {
                  key: "glass-detail-toggle",
                  hint: weT("各面独立配置、胶囊细调等进阶旋钮（默认收起）"),
                  tooltip: weT("展开后出现每个面自己的「独立配置」与细调行（胶囊雾化 / 胶囊颜色、侧栏族参数等）——调完立刻能看到实时效果；收起只留本节的简化配置"),
                }),
              detailOpen && detailZones.length > 0 && React.createElement("div", { className: "we-gz", key: "gz-panel" },
                React.createElement("div", { className: "we-gz__head" },
                  React.createElement("span", { className: "we-gz__badge" },
                    customizedZoneCount > 0
                      ? weT("已独立 {n} 项", { n: customizedZoneCount })
                      : weT("全部跟随全局")),
                  interactiveZones && typeof onToggleGlassZonesExpandAll === "function"
                    && React.createElement("button", {
                      type: "button",
                      className: "we-gz__toggle",
                      "aria-expanded": expandAllZones ? "true" : "false",
                      onClick: () => onToggleGlassZonesExpandAll(),
                    }, expandAllZones ? weT("切回单区") : weT("展开全部")),
                ),
                !expandAllZones && React.createElement("div", {
                  className: "we-gz__bar",
                  role: "tablist",
                  "aria-label": weT("选择要调节的玻璃分区"),
                },
                  detailZones.map((z) => React.createElement("button", {
                    key: z.id,
                    type: "button",
                    role: "tab",
                    "aria-selected": z.id === activeZoneId ? "true" : "false",
                    className: "we-gz__pill"
                      + (z.id === activeZoneId ? " is-active" : "")
                      + (z.customized ? " is-custom" : ""),
                    onClick: () => onSelectGlassZone(z.id),
                  },
                    React.createElement("span", { className: "we-gz__dot", "aria-hidden": "true" }),
                    z.short,
                  )),
                ),
                visibleDetailZones.map((z) => React.createElement("div", {
                  key: "gz-card-" + z.id,
                  className: "we-gz__card" + (z.customized ? " is-custom" : ""),
                }, ...z.rows)),
              ),
            ),
        // ── 底部默认收起的高级与兼容抽屉（分段模式精简扁平化，非分段保留兼容全量）──
        React.createElement("details", { className: "we-picker__adv-fold", key: "glass-adv-fold" },
          React.createElement("summary", null, weT("高级与兼容")),
          React.createElement("div", { className: "we-picker__adv-fold-body" },
            tabbed
              ? renderCompactAdvRows("tab")
              : React.createElement(React.Fragment, null,
                  switchRow(weT("第三方弹窗不透明底"), sel.floaterSolidBase !== false, onFloaterSolidBase, {
                    key: "floater-solid-base",
                    hint: weT("给第三方插件的弹窗补实底"),
                    tooltip: weT("打开（默认）：第三方插件（任务看板等）的弹窗与确认框补一层不透明底，背后的页面内容与兄弟弹窗不再透上来；宿主自己的设置窗、输入卡与菜单保持原样，宿主的确认 / 审批卡会一并变实底（它们此前同样在漏）。关闭：恢复宿主原生的半透明观感"),
                  }),
                  !sidebarSurface && SliderRow(weT("遮罩浓度"), 0, 100, 5, sel.settingsMaskStrength, onGlassMaskStrength, "%", "glass-mask-strength", {
                    tooltip: weT("宿主弹窗（设置对话框、图片灯箱等）背后那层遮罩的浓度：100 = 宿主原值；0 = 完全不遮。只改遮罩深浅，不影响玻璃模糊。"),
                  }),
                  !sidebarSurface && switchRow(weT("透镜折射与追光（实验）"), opticsEnabled, onGlassOptics, {
                    key: "glass-optics",
                    disabled: opticsBlocked,
                    hint: opticsHint,
                    tooltip: weT("增强圆角折射、薄边高光与鼠标追光；增加合成开销，卡顿时关闭。换行代码保留原生样式，减少动态效果时关闭追光。"),
                  }),
                  !sidebarSurface && typeof ctx.onGlassOpticsSurface === "function" && renderGlassOpticsControls(ctx),
                  !sidebarSurface && typeof ctx.onGlassSurfacePolicy === "function" && renderGlassSurfaceControls(ctx),
                  React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap", key: "extra-glass-selectors" },
                    ctlText(weT("额外补雾化的选择器"),
                      weT("给第三方插件自己的面板补上毛玻璃（它们自身没有模糊，全局「雾化」对它们无效）"),
                      weT("写这些面板的 CSS 选择器，逗号或换行分隔，最多 8 条、每条最多 120 字；超长的单条或超出 8 条的整条丢弃（不是截断，存活下来的前 8 条全量生效）。属性值可以带引号（如 [data-x=\"y\"]），引号必须成对且不能有反斜杠，否则该条作废。目标需已有定位和非 auto 层级，且 ::before 空闲；无法安全接管时保留原生。留空 = 关。")),
                    React.createElement("input", {
                      className: "we-picker__text", type: "text",
                      value: sel.extraGlassSelectors || "",
                      placeholder: weT("例如 .dsh-mobile-control__panel, .dim-jh-badgePop"),
                      spellCheck: false,
                      onInput: (e) => onExtraGlassSelectors(e.target.value),
                    }),
                  ),
                ),
          ),
        ),
      );

  return React.createElement(React.Fragment, null,
    includePresets ? presetSection : null,
    // ── 卡 1：玻璃材质（Beta 或浅/深模式已统一在「玻璃圆角」页签入口锁定，此处保持干净原貌）──
    React.createElement("div", {
      className: "we-picker__section",
      key: "glass-material-section",
    },
      tabbed
        ? React.createElement("div", { className: "we-picker__section-head" },
            React.createElement("span", { className: "we-picker__section-label" }, weT("玻璃材质")),
            moduleResetButtonNode("glass", onResetModule, {
              title: weT("把这一块的参数恢复为默认值（不需要确认）"),
              aria: weT("重置本模块"),
            }),
          )
        : sectionHead(weT("玻璃材质"), open, onToggleGlassUiSection,
            moduleResetButtonNode("glass", onResetModule, {
              title: weT("把这一块的参数恢复为默认值（不需要确认）"),
              aria: weT("重置本模块"),
            })),
      materialBody,
    ),
    // ── 卡 2：区域玻璃 ──
    React.createElement("div", {
      className: "we-picker__section",
      key: "glass-zones-section",
    },
      tabbed
        ? React.createElement("div", { className: "we-picker__section-head" },
            React.createElement("span", { className: "we-picker__section-label" }, weT("区域玻璃")),
          )
        : sectionHead(weT("区域玻璃"), zonesOpen, toggleZones),
      zonesBody,
    ),
  );
}

export { renderAppearanceGlassSection, renderGlassSurfaceControls, renderGlassOpticsControls };

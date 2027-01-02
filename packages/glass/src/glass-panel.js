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
        next => onGlassOpticsSurface(id, next === true), { key: "glass-optics-" + id })),
  );
}

function glassChildCopy() {
  return {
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
      short: weT("触发回执"),
      // 宿主口径：TurnTriggerNodeView 是「这一轮由什么触发」的回执（自动继续 / 定时任务 /
      // 子代理 / Webhook…），不是「思考过程」那一行；普通人类发起的轮次根本没有这个节点。
      hint: weT("自动继续 / 定时任务 / 子代理 / Webhook 等非人工发起的轮次上方那一条；普通对话没有"),
      indep: weT("触发回执玻璃·独立配置"),
      alpha: weT("触发回执玻璃·玻璃透明度"), blur: weT("触发回执玻璃·雾化"),
    },
  };
}

function glassZoneGroups() {
  return [
    { id: "workbench", label: weT("工作台") },
    { id: "chat", label: weT("对话与正文") },
    { id: "overlay", label: weT("浮层与卡片") },
  ];
}

function renderGlassBetaOptics(ctx, sel, sidebarSurface) {
  if (sidebarSurface) return null;
  const themeNow = (typeof glassThemeCurrentMode === "function" && glassThemeCurrentMode())
    || ((sel.themeMode === "light" || sel.themeMode === "dark") ? sel.themeMode : "glass");
  if (themeNow !== "glass" || typeof ctx.onGlassOptics !== "function") return null;
  const opticsBlocked = ctx.opticsMode === "software";
  const opticsEnabled = ctx.opticsEnabled ?? (sel.glassOptics === true);
  return React.createElement("div", { className: "we-picker__section we-beta-card", key: "beta-optics-section" },
    React.createElement("div", { className: "we-picker__section-head" },
      React.createElement("span", { className: "we-picker__section-label" }, weT("透镜折射与追光")),
    ),
    switchRow(weT("透镜折射与追光（实验）"), opticsEnabled, ctx.onGlassOptics, {
      key: "beta-glass-optics",
      disabled: opticsBlocked,
      hint: opticsBlocked
        ? weT("当前使用软件渲染，无法开启折射与追光。")
        : weT("增强圆角折射、薄边高光与鼠标追光；会增加渲染开销，卡顿时可关闭。"),
    }),
    opticsEnabled && React.createElement(React.Fragment, null,
      React.createElement("label", { className: "we-picker__ctl", key: "beta-glare-shape" },
        React.createElement("span", null, weT("追光形状")),
        React.createElement("select", {
          className: "we-picker__select",
          value: sel.glassGlareShape || "wide",
          onChange: (e) => typeof ctx.onGlassGlareShape === "function" && ctx.onGlassGlareShape(e.target.value),
        },
          React.createElement("option", { value: "wide" }, weT("横向椭圆")),
          React.createElement("option", { value: "circle" }, weT("正圆")),
          React.createElement("option", { value: "tall" }, weT("竖向椭圆")),
        ),
      ),
      typeof ctx.onGlassGlareScale === "function" && SliderRow(weT("追光大小"), 40, 200, 10, sel.glassGlareScale ?? 100, ctx.onGlassGlareScale, "%", "beta-glare-scale"),
      typeof ctx.onGlassGlareBrightness === "function" && SliderRow(weT("追光亮度"), 0, 100, 5, sel.glassGlareBrightness ?? 100, ctx.onGlassGlareBrightness, "%", "beta-glare-brightness", {
        tooltip: weT("设为 0% 时光圈不再出现，同时停止更新追光坐标（几乎不产生额外开销）。"),
      }),
    ),
  );
}

// #632 主题预设同属主题接管：主包判定皮肤在台上且未关闭共存时传 skinThemePaused，
// 此时整节不渲染。没有该字段（旧调用 / 测试直调）按 false 处理，行为不变。
function renderGlassPresetSection(ctx, sidebarSurface, tabbed, presetSectionOpen) {
  if (sidebarSurface || !ctx.glassPresets || ctx.skinThemePaused === true) return null;
  return React.createElement("div", { className: "we-picker__section", key: "gp-section" },
    tabbed
      ? React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("主题预设")),
        )
      : sectionHead(weT("主题预设"), presetSectionOpen, ctx.onTogglePresetsSection),
    presetSectionOpen && renderGlassPresetsBlock(ctx.glassPresets),
  );
}

function renderPrismuxZoneCard(zone) {
  const defaultOptions = [
    { id: "off", label: weT("关闭") },
    { id: "follow", label: weT("跟随") },
    { id: "custom", label: weT("自定义") },
  ];
  const options = Array.isArray(zone.options) ? zone.options : defaultOptions;
  const capabilityLabels = {
    native: weT("可回原生"),
    "body-native": weT("正文原生"),
    solid: weT("实底去霜"),
    defrost: weT("仅去雾化"),
  };
  const activeOpt = zone.mode || (zone.customized ? "custom" : "follow");
  const isCustom = activeOpt === "custom";
  const isActiveHighlight = activeOpt !== "follow" && activeOpt !== "off";
  const bodyControls = [
    ...(isCustom && Array.isArray(zone.controls) ? zone.controls : []),
    ...(Array.isArray(zone.sharedControls) ? zone.sharedControls : []),
  ];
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
          zone.capability ? (zone.hint ? " · " : "") + (capabilityLabels[zone.capability] || "") : "",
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
    bodyControls.length > 0 && React.createElement("div", { className: "we-pmx-zone-body" },
      ...bodyControls,
    ),
  );
}

// 所有分区按钮统一成「本组最宽标签」的宽度：中文下最宽是「触发回执」（4 字）。
// 用 em 估算（CJK=1em，西文≈0.56em）而不是量 DOM —— 面板渲染函数不跑 effect，
// 这样 SSR / 测试挂载台也能得到同一份宽度；+34px 留给圆点、间距、内边距和边框。
function glassZoneTabWidth(zones) {
  const widthEm = (text) => Array.from(String(text || "")).reduce((n, ch) =>
    n + (/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 1 : 0.56), 0);
  const maxEm = zones.reduce((n, z) => Math.max(n, widthEm(z.short)), 2);
  return "calc(" + maxEm.toFixed(2) + "em + 34px)";
}

// 分组 tab 条：每个分组一行，组名靠左、该组的面靠右（单区模式下也保持三行结构）。
function renderPrismuxZoneTabs(zones, activeId, onPick) {
  const tabWidth = glassZoneTabWidth(zones);
  return glassZoneGroups().flatMap((g) => {
    const list = zones.filter((z) => z.group === g.id);
    if (!list.length) return [];
    return React.createElement("div", {
      className: "we-pmx-zone-row",
      key: "tab-g-" + g.id,
      role: "presentation",
    },
      React.createElement("span", { className: "we-pmx-zone-row-label" }, g.label),
      React.createElement("div", { className: "we-pmx-zone-row-tabs", role: "presentation" },
        list.map((z) => React.createElement("button", {
          key: z.id,
          type: "button",
          role: "tab",
          "aria-selected": z.id === activeId ? "true" : "false",
          className: "we-pmx-zone-tab"
            + (z.id === activeId ? " is-active" : "")
            + (z.customized ? " is-custom" : ""),
          title: z.hint || z.short,
          style: { width: tabWidth },
          onClick: () => onPick(z.id),
        },
          React.createElement("span", {
            className: "we-pmx-zone-dot" + (z.customized ? " is-custom" : "") + (z.mode === "off" ? " is-off" : ""),
            "aria-hidden": "true",
          }),
          React.createElement("span", null, z.short),
        )),
      ),
    );
  });
}

// 分组渲染：展开态按「工作台 / 对话与正文 / 浮层与卡片」分段；单卡态的组名已经由
// 上方 tab 行承担，不能再画一次（否则同一组名出现两遍）。
function renderPrismuxZoneGroups(zones, withTitles) {
  const out = [];
  for (const g of glassZoneGroups()) {
    const list = zones.filter((z) => z.group === g.id);
    if (!list.length) continue;
    if (withTitles) out.push(React.createElement("div", { className: "we-pmx-subgroup-title", key: "zg-" + g.id }, g.label));
    for (const z of list) out.push(renderPrismuxZoneCard(z));
  }
  return out;
}


function buildPrismuxZoneState(ctx, sel, glassPair, deps) {
  const {
    onGlassSettingsCardsClear, onGlassSettingsWindowClear, onSettingsMaskBlur,
    childIndependentOn, onGlassChildParam, onLeftSidebarGlass, onToggleChildIndependent,
    onSidebarFullClear, onSidebarGlass, onSidebarFollowGlobal, onSidebarBlur, onSidebarAlpha, onSidebarColor,
    onTitlebarGlass, onGlassZoneMode,
  } = ctx;
  const {
    CHILD_CN, ZONE_HINT, zoneMetaOf, zoneStatus, ZONE_SLIDER_MAX,
    clearControlsPaused, settingsWindowNative, clearCardsHint, clearWindowHint,
  } = deps;
  const prismuxPinnedZones = [];
  const prismuxExtraZones = [];
    const gAlpha = Number(sel.glassAlpha) || 0;
    const gBlur = Number(sel.blur) || 0;
    const globalBrief = weT("跟随全局 · {a}% / {b}px", { a: gAlpha, b: gBlur });
    const settingsWindowSharedControls = (zMode) => [
      !clearControlsPaused && typeof onGlassSettingsCardsClear === "function" && switchRow(
        weT("透明设置卡片"), sel.glassSettingsCardsClear === true, onGlassSettingsCardsClear, {
          key: "zone-settings-cards-clear",
          hint: clearCardsHint,
        }),
      !clearControlsPaused && zMode !== "off" && !settingsWindowNative && typeof onGlassSettingsWindowClear === "function" && switchRow(
        weT("透明设置窗底色"), sel.glassSettingsWindowClear === true, onGlassSettingsWindowClear, {
          key: "zone-settings-window-clear",
          hint: clearWindowHint,
        }),
      typeof onSettingsMaskBlur === "function" && switchRow(
        weT("设置窗遮罩模糊"), sel.settingsMaskBlur === true, onSettingsMaskBlur, {
          key: "zone-settings-mask-blur",
          hint: weT("设置窗打开时，背后的遮罩是否跟随全局雾化"),
          tooltip: weT("打开后，设置窗打开时宿主遮罩跟随全局「雾化」；关闭（默认）只去掉设置窗打开时的遮罩模糊，其他面板的全局雾化不受影响。遮罩深浅仍由「弹窗遮罩浓度」决定，设置窗自己的雾化独立生效。"),
        }),
    ].filter(Boolean);
    const policyOf = (id) => (sel.glassSurfacePolicy && sel.glassSurfacePolicy[id]) || "auto";
    const makeZoneControls = (c, cn, ui) => {
      ui = ui || {};
      const P = (param) => (ui.keys && ui.keys[param]) || childGlassKey(c.id, param);
      // 量程取注册表（`params` 的值就是上限），不再在面板里手写 60 / 100；
      // 两个带地板的 alpha 面把滑块收到地板点（见 ZONE_SLIDER_MAX）。
      const maxOf = (param) => (param === "transparency" && ZONE_SLIDER_MAX[c.id])
        ? ZONE_SLIDER_MAX[c.id] : c.params[param];
      const valueOf = (param) => Math.min(Number(sel[P(param)]) || 0, maxOf(param));
      // 卡片头已经写了面名 ⇒ 行标签不再重复「XX玻璃·」；既有面（内容面 / 胶囊）用 ui.labels 保留原词。
      const LBL = {
        transparency: (ui.labels && ui.labels.transparency) || (cn.short + " · " + weT("透明度")),
        blur: (ui.labels && ui.labels.blur) || (cn.short + " · " + weT("雾化")),
        fidelity: (ui.labels && ui.labels.fidelity) || (cn.short + " · " + weT("保真度")),
        color: (ui.labels && ui.labels.color) || (cn.short + " · " + weT("底色")),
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
          emptyLabel: ui.colorAuto ? weT("主题") : weT("跟随"),
          colorValue: glassPair.light || "#ffffff",
          auto: ui.colorAuto ? React.createElement("button", {
            key: "auto",
            className: "we-picker__swatch we-picker__swatch--auto" + (sel[P("color")] === "" ? " we-picker__swatch--active" : ""),
            type: "button",
            disabled: sel[P("color")] === "",
            title: weT("跟随主题面板色"),
            onClick: () => onGlassChildParam(c.id, "color", "", false), "aria-label": weT("跟随主题面板色"),
          }, weT("跟随")) : undefined,
        }));
      }
      return list;
    };
    const fireSwitch = (fn, checked) => {
      if (typeof fn === "function") fn(checked === true);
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
    // ── 单一面板构建器：除三个置顶面（左栏 / 右栏 / 标题栏，各有总开关）外，
    // 其余面全部从描述符生成；不再有 content / capsule / children 三段特判。──
    const ZONE_SHORT = {
      settingsWindow: weT("设置窗"), conversation: weT("对话框"), thinkingTrigger: weT("触发回执"),
      floaters: weT("浮层"), filePreview: weT("文件预览"), hoverCard: weT("悬停卡"),
      sidebarContent: weT("内容面"), capsule: weT("胶囊"),
    };
    // 这两个面的控件文案 / 颜色语义是既有契约（内容面底色 = 跟随主题、胶囊 = 雾化 + 釉色），
    // 用一张 UI 小表保留；其余面用「短名 · 参数」的统一形态。
    const ZONE_UI = {
      sidebarContent: {
        title: weT("内容面（文件 / 编辑器 / 终端）"),
        labels: { transparency: weT("内容面透明度"), color: weT("内容面底色") },
        colorAuto: true,
      },
      capsule: {
        title: weT("胶囊按钮与微条"),
        labels: { blur: weT("胶囊雾化"), color: weT("胶囊颜色") },
      },
    };
    const zoneVisible = (s) => {
      if (s.id === "sidebarContent") return sel.sidebarGlass === true;
      // 这两个面的效果都挂在 thinking 门内：原生挡下门被摘，卡片留着只会变成死滑杆。
      if (s.id === "capsule" || s.id === "thinkingTrigger") {
        return sel.thinkingGlass === true && sel.thinkingNative !== true;
      }
      return !s.master || sel[s.master] === true;
    };
    for (const s of GLASS_SURFACES) {
      if (!s.zone || s.id === "leftSidebar" || s.id === "titlebar" || s.id === "sidebar") continue;
      if (!zoneVisible(s)) continue;
      const ui = ZONE_UI[s.id] || {};
      const childUi = CHILD_CN[s.id];
      const cn = {
        short: (childUi && childUi.short) || ZONE_SHORT[s.id] || s.id,
        hint: (childUi && childUi.hint) || ZONE_HINT[s.id] || "",
      };
      const keys = Object.fromEntries(Object.entries(s.params).map(([p, v]) => [p, v.key]));
      const c = { id: s.id, params: Object.fromEntries(Object.entries(s.params).map(([p, v]) => [p, v.max])) };
      const zMeta = zoneMetaOf(s.id, cn);
      const offSummary = zMeta.capability === "solid" ? weT("已关闭 · 保持实底") : weT("已关闭 · 保留原生外观");
      const stored = (sel.glassMode && sel.glassMode[s.id]) || "inherit";
      const policyNative = !!(s.policyId && policyOf(s.policyId) === "native");
      const nativeOff = s.id === "conversation" && sel.thinkingNative === true;
      const effMode = (stored === "off" || stored === "custom") ? stored
        : ((policyNative || nativeOff) ? "off" : "inherit");
      const zMode = effMode === "off" ? "off" : (effMode === "custom" ? "custom" : "follow");
      const val = (p) => Number(sel[keys[p]] ?? 0);
      const followText = s.id === "capsule" ? weT("跟随默认 · 8px") : globalBrief;
      let customText;
      if (s.id === "sidebarContent") customText = weT("独立自定义 · 透明 {a}%", { a: val("transparency") });
      else if (s.id === "capsule") customText = weT("独立自定义 · 雾化 {b}px", { b: val("blur") });
      else if (s.params.fidelity) customText = weT("独立自定义 · 保真 {a}%", { a: val("fidelity") });
      else customText = weT("独立自定义 · {a}% / {b}px", {
        a: s.params.transparency ? val("transparency") : gAlpha,
        b: s.params.blur ? val("blur") : gBlur,
      });
      prismuxExtraZones.push({
        id: s.id,
        short: cn.short,
        title: ui.title || cn.short,
        mode: zMode,
        customized: zMode === "custom",
        summary: zMode === "off" ? offSummary : (zMode === "custom" ? customText : followText),
        group: zMeta.group,
        hint: zMeta.hint,
        capability: zMeta.capability,
        statusText: zoneStatus(zMeta.statusId),
        onSelectMode: (m) => {
          if (typeof onGlassZoneMode === "function") onGlassZoneMode(s.id, m);
        },
        controls: makeZoneControls(c, cn, { keys, labels: ui.labels, colorAuto: ui.colorAuto }),
        sharedControls: s.id === "settingsWindow" ? settingsWindowSharedControls(zMode) : [],
      });
    }
  return { prismuxPinnedZones, prismuxExtraZones };
}
function renderGlassBetaZonesSection(ctx, sel, deps) {
  const {
    prismuxPinnedZones, prismuxExtraZones, activeGlassZone, expandAllZones, interactiveZones, tabbed, sidebarSurface,
  } = deps;
  const { onGlassChildParam, onToggleGlassZonesExpandAll, onSelectGlassZone } = ctx;
    const betaOn = sel.glassInnerCornersBeta === true;
    const gAlpha = Number(sel.glassAlpha) || 0;
    const gBlur = Number(sel.blur) || 0;
    const globalBrief = weT("跟随全局 · {a}% / {b}px", { a: gAlpha, b: gBlur });
    const lsZone = prismuxPinnedZones.find((z) => z.id === "leftSidebar");
    const tbZone = prismuxPinnedZones.find((z) => z.id === "titlebar");
    const sbZone = prismuxPinnedZones.find((z) => z.id === "sidebar");
    // 内圆模式的「窗口外框」是统一开关：只有左右两侧（leftSidebarGlass / titlebarGlass）
    // 都显式开启才算外框玻璃开启；从外圆继承来的“仅左侧栏开、标题栏关”混合态按默认关闭处理。
    const frameOff = betaOn
      ? !(lsZone && lsZone.mode !== "off" && tbZone && tbZone.mode !== "off")
      : lsZone && lsZone.mode === "off" && (!tbZone || tbZone.mode === "off");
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
      sbZone,
    ].filter(Boolean);
    const betaHiddenMoreIds = new Set(["sidebarContent", "thinkingTrigger", "capsule"]);
    const betaMore = prismuxExtraZones.filter((z) => !betaHiddenMoreIds.has(z.id));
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
    const betaMoreNode = betaMore.length > 0 && React.createElement(React.Fragment, null,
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
        renderPrismuxZoneTabs(betaMore, betaActiveId, onSelectGlassZone),
      ),
      renderPrismuxZoneGroups(betaVisibleMore, expandAllZones),
    );
    const promotedCard = React.createElement("div", {
      className: "we-picker__section we-beta-card" + (betaOn ? "" : " is-locked"),
      key: "beta-workbench-zones-section",
    },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" },
          weT("工作台分区独立玻璃"),
        ),
        betaOn
          ? React.createElement("button", {
              type: "button",
              className: "we-pmx-zones-expand-btn",
              onClick: resetAllBetaZones,
              title: weT("把所有工作台分区恢复为跟随全局玻璃"),
            }, weT("全部跟随全局"))
          : React.createElement("span", { className: "we-pmx-status-pill" }, weT("已由外圆玻璃接管")),
      ),
      !betaOn
        ? React.createElement("div", { className: "we-beta-gate-banner", role: "note" },
            weT("开启上方「启用 Prismux 内圆角玻璃」或切换主题模式为「内圆」后解锁工作台分区独立玻璃。"))
        : React.createElement(React.Fragment, null,
            betaPinned.map(renderPrismuxZoneCard),
            betaMoreNode,
          ),
    );
    // 内圆模式整块隐藏工作台分区（标题 / 全部跟随全局 / 窗口外框 / 右侧栏），只留下
    // 「其他区域玻璃」的通用分区卡，供继续调对话区、浮层等非工作台表面。

  return { promotedCard, innerRoundOtherZonesNode: betaOn && tabbed ? betaMoreNode : null };
}
function buildLegacyDetailZones(ctx, sel, children, deps) {
  const { onGlassChildParam, childIndependentOn, onToggleChildIndependent, onSidebarBlur, onSidebarAlpha, onSidebarColor } = ctx;
  const { CHILD_CN, glassPair } = deps;
  const detailZones = [];
    if (sel.thinkingGlass === true && sel.thinkingNative !== true) {
      detailZones.push({
        id: "capsule",
        short: weT("胶囊"),
        customized: true,
        rows: [
          // v10：胶囊参数只在 `glassMode.capsule === 'custom'` 档生效。这行是侧栏「详细玻璃
          // 调节」的遗留（没有独立配置开关）⇒ 走 onGlassChildParam，它在写值前把该面推进
          // custom（见 src/client/handlers/settings-toggle-handlers.js 的注释），否则滑杆是死旋钮。
          SliderRow(weT("胶囊雾化"), 0, 60, 1,
            sel.capsuleBlur, (v, live) => onGlassChildParam("capsule", "blur", v, live), "px", "capsule-blur", {
            tooltip: weT("正文里新会话按钮、导航按钮的模糊半径 —— 越大越像磨砂玻璃。只在这些胶囊吃玻璃（思考块液态玻璃开着）时生效；0 = 关掉雾化。"),
          }),
          swatchRow(weT("胶囊颜色"), GLASS_COLOR_PRESETS,
            sel.capsuleColor, (v, live) => onGlassChildParam("capsule", "color", v, live), {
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
          (next) => onToggleChildIndependent("leftSidebar", next === true), {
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
          (next) => onToggleChildIndependent("titlebar", next === true), {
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
    if (sel.sidebarPresent && sel.sidebarGlass === true && sel.sidebarFollowGlobal !== true) {
      const indep = !!(childIndependentOn && childIndependentOn("sidebar"));
      const rows = [
        switchRow(weT("侧栏玻璃·独立配置"), indep,
          (next) => onToggleChildIndependent("sidebar", next === true), {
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
        switchRow(cn.indep, indep, (next) => onToggleChildIndependent(c.id, next === true), {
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
  return detailZones;
}
function renderGlassMaterialBody(ctx, sel, glassPair, deps) {
  const { onGlassDarkSeparate, onGlassColor, onGlassAlpha, onBlur, onGlassSheenStrength, onBorder, onGlassFidelity } = ctx;
  const { tabbed, open, sidebarSurface } = deps;
  // ── 统一玻璃圆角页的全局玻璃预设 ──
  // 内圆/外圆不再拆成两个页签；这组预设始终作用于全局玻璃参数，内圆开启时
  // 主题基底会接管玻璃底色，因此跨页锁定提示也在这里保留。
  const innerRoundOn = sel.glassInnerCornersBeta === true;
  const globalBaseId = typeof sel.glassThemeBase === "string" && sel.glassThemeBase ? sel.glassThemeBase : "pure";
  const gPresetAlpha = Number(sel.glassAlpha) || 0;
  const gPresetBlur = Number(sel.blur) || 0;
  const gPresetSheen = Number(sel.glassSheenStrength) || 0;
  const globalPresetModes = [
    { id: "off", label: weT("关闭"), alpha: 0, blur: 0, sheen: 0 },
    { id: "light", label: weT("轻透"), alpha: 35, blur: 18, sheen: 60 },
    { id: "balanced", label: weT("均衡"), alpha: 52, blur: 18, sheen: 80 },
    { id: "clear", label: weT("全透"), alpha: 88, blur: 8, sheen: 40 },
    { id: "custom", label: weT("自定义") },
  ];
  let activeGlobalPreset = "custom";
  if (gPresetAlpha === 0 && gPresetBlur === 0 && gPresetSheen === 0) activeGlobalPreset = "off";
  else if (gPresetAlpha === 35 && gPresetBlur === 18 && gPresetSheen === 60) activeGlobalPreset = "light";
  else if (gPresetAlpha === 52 && gPresetBlur === 18 && gPresetSheen === 80) activeGlobalPreset = "balanced";
  else if (gPresetAlpha === 88 && gPresetBlur === 8 && gPresetSheen === 40) activeGlobalPreset = "clear";
  const applyGlobalPreset = (p) => {
    if (p.id === "custom") {
      if (activeGlobalPreset !== "custom") {
        if (typeof onGlassAlpha === "function") onGlassAlpha(50, false);
        if (typeof onBlur === "function") onBlur(14, false);
      }
      return;
    }
    if (typeof onGlassAlpha === "function") onGlassAlpha(p.alpha, false);
    if (typeof onBlur === "function") onBlur(p.blur, false);
    if (typeof onGlassSheenStrength === "function") onGlassSheenStrength(p.sheen, false);
  };
  const glassColorLocked = innerRoundOn && globalBaseId !== "pure";
  const tabbedMaterialBody = React.createElement(React.Fragment, null,
    React.createElement("div", { className: "we-beta-preset-seg", role: "group", "aria-label": weT("全局玻璃预设") },
      globalPresetModes.map((p) => React.createElement("button", {
        key: p.id, type: "button",
        className: "we-beta-preset-btn" + (activeGlobalPreset === p.id ? " is-active" : ""),
        "aria-pressed": activeGlobalPreset === p.id ? "true" : "false",
        onClick: () => applyGlobalPreset(p),
      }, p.label)),
    ),
    activeGlobalPreset === "custom" && React.createElement("div", { className: "we-beta-custom-sliders" },
      typeof onGlassAlpha === "function" && SliderRow(weT("玻璃透明度"), 0, 100, 5, sel.glassAlpha, onGlassAlpha, "%", "beta-glass-alpha"),
      typeof onBlur === "function" && SliderRow(weT("雾化"), 0, 60, 1, sel.blur, onBlur, "px", "beta-glass-blur"),
      typeof onGlassSheenStrength === "function" && SliderRow(weT("镜面高光"), 0, 100, 5, sel.glassSheenStrength, onGlassSheenStrength, "%", "beta-glass-sheen"),
      typeof onBorder === "function" && SliderRow(weT("边框"), 0, 90, 5, Math.round((Number(sel.border) || 0) * 100), onBorder, "%", "beta-glass-border"),
    ),
    typeof onGlassFidelity === "function" && SliderRow(weT("保真下限"), 0, 100, 5, sel.glassFidelity, onGlassFidelity, "%", "beta-fidelity"),
    typeof onGlassColor === "function" && React.createElement("div", {
      className: "we-beta-color-row" + (glassColorLocked ? " is-base-locked" : ""),
      key: "beta-glass-color-row",
      "aria-disabled": glassColorLocked ? "true" : undefined,
      title: glassColorLocked
        ? weT("启用主题基底时玻璃底色由基底接管；请到「主题配色」将主题基底切回「纯净官方」后恢复自定义")
        : undefined,
    },
      React.createElement("span", { className: "we-beta-color-label-wrap" },
        glassColorLocked && React.createElement("span", { className: "we-lock-x", "aria-hidden": "true" }, "×"),
        React.createElement("span", { className: "we-picker__ctl-label" }, weT("玻璃底色")),
        glassColorLocked && React.createElement("span", { className: "we-beta-lock-badge" }, weT("已由主题基底接管 · 请到主题配色调整")),
      ),
      React.createElement("div", { className: "we-beta-color-controls" },
        typeof onGlassDarkSeparate === "function" && React.createElement("button", {
          type: "button",
          className: "we-picker__btn we-beta-sep-btn" + (sel.glassDarkSeparate === true ? " is-active" : ""),
          "aria-pressed": sel.glassDarkSeparate === true ? "true" : "false",
          disabled: glassColorLocked,
          onClick: () => !glassColorLocked && onGlassDarkSeparate(!(sel.glassDarkSeparate === true)),
          title: weT("开启后浅色与深色分别保存玻璃底色"),
        }, weT("深色单独")),
        typeof WeColorPopoverPill === "function" && React.createElement(WeColorPopoverPill, {
          value: glassPair.light,
          displayColor: glassPair.light || "#0d1524",
          label: weT("玻璃底色"),
          presets: GLASS_COLOR_PRESETS,
          disabled: glassColorLocked,
          onPick: (hex, live) => !glassColorLocked && onGlassColor("light", hex, live),
          onReset: () => !glassColorLocked && onGlassColor("light", "#ffffff", false),
        }),
        sel.glassDarkSeparate === true && typeof WeColorPopoverPill === "function" && React.createElement(WeColorPopoverPill, {
          value: glassPair.dark,
          displayColor: glassPair.dark || "#0d1524",
          label: weT("玻璃颜色 · 深色"),
          presets: GLASS_COLOR_PRESETS,
          disabled: glassColorLocked,
          onPick: (hex, live) => !glassColorLocked && onGlassColor("dark", hex, live),
          onReset: () => !glassColorLocked && onGlassColor("dark", "#0d1524", false),
        }),
      ),
    ),
  );
  const materialBody = open && (tabbed ? tabbedMaterialBody : React.createElement(React.Fragment, null,
        !sidebarSurface && switchRow(weT("深色单独设置"), sel.glassDarkSeparate === true, (next) => onGlassDarkSeparate(next === true), {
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
      ));

  return materialBody;
}
function renderAppearanceGlassSection(ctx) {
  const {
    onBlur, onGlassAlpha, onGlassMaskStrength, onSettingsMaskBlur, onGlassSettingsCardsClear, onGlassSettingsWindowClear, onGlassChildParam, onGlassColor, onGlassDarkSeparate, onExtraGlassSelectors, onGlassFidelity, onGlassOptics, onGlassSheenStrength, onGlassInnerCornersBeta,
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
  // 新 Beta 的透镜折射与追光（仅设置页）。复用玻璃注册包装器注入的 GPU 档位与
  // 本地 opt-in 包装后的 onGlassOptics，避免裸 ctx 在软件/受限显卡上显示假开启。
  if (ctx.glassPart === "betaOptics") {
    return renderGlassBetaOptics(ctx, sel, sidebarSurface);
  }
  // 玻璃明暗档已从本文件撤出 —— 三档（跟随外观 / 深色 / 浅色）的控件移进「外观 → 主题模式」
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
  const CHILD_CN = glassChildCopy();

  const detailOpen = sidebarSurface && glassDetailOpen === true;
  // ── 「其他区域玻璃」的分组 / 能力 / 可见性（P2）──────────────────────────────
  // 这些面若混在「更多工作台分区」一个平铺列表里：8 项里只有内容面是工作台分区，
  // 其余是对话、浮层与卡片。分组 + 说明 + 能力标签让用户先知道"这是什么、能关到什么程度"。
  // 分组 / 能力文案由顶层 glassZoneGroups() 与 renderPrismuxZoneCard() 在渲染时取译文。
  // 每个面的分组 / 能力 / 状态查询 id 由描述符派生（P4：登记表是上游，面板只补文案）。
  // 文案优先取 CHILD_CN 的 hint；既有面与胶囊的说明住下面这张小表。
  const ZONE_HINT = {
    sidebarContent: weT("阅读文件页 / 编辑器 / 终端的底色"),
    capsule: weT("底色：行内代码 / 滚动条；雾化：新会话 / 加载更早 / 回到底部"),
  };
  const zoneMetaOf = (id, cn) => {
    const s = (typeof GLASS_SURFACES !== "undefined" ? GLASS_SURFACES : []).find((x) => x.id === id);
    const z = (s && s.zone) || { group: "overlay", capability: "solid" };
    return {
      group: z.group,
      capability: z.capability,
      statusId: z.statusId,
      hint: (cn && cn.hint) || ZONE_HINT[id] || "",
    };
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
        thinkSegPill("native", weT("原生"), weT("消息正文（气泡、代码块、思考区）恢复 DSH 原生不透明实色；输入框与对话画布保留玻璃透壁纸；胶囊与触发回执的玻璃细调在本挡停用")),
      ),
    ),
    thinkMode === "glass" ? React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-table-read" },
      switchRow(weT("表格可读底"), sel.tableReadability === true, onTableReadability, {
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
  // #632：默认开的皮肤主题共存开关（用户指定住「玻璃圆角 → 区域玻璃 → 高级与兼容」）。
  // 分组行负责造型，动作经主包注入的 onSkinThemeCoexist；没有皮肤时运行时判定恒 false。
  const renderSkinThemeCoexistRow = (rowKey) => switchRow(
    weT("皮肤在台上时不接管主题"), sel.skinThemeCoexist !== false, ctx.onSkinThemeCoexist, {
      key: rowKey,
      hint: weT("与dsh-client-ui-skin-center共存，其设置为无皮肤时保持原样"),
      tooltip: weT("默认开。只在第三方皮肤中心于台上（html[data-dsh-skin]）时暂停本插件接管主题，不改壁纸层与玻璃让路；关闭后皮肤在台上也照常接管主题。"),
    });

  // 设置窗区域卡片的共享控件：它们不读写 glassMode.settingsWindow，不属于某一档模式，
  // 因此由 zone 的 sharedControls 承载（跟随与自定义都显示；关闭态见下）。
  // 「透明设置窗底色」在关闭 / 保留原生时没有作用对象，只在设置窗被接管时显示。
  // 「透明设置卡片」「设置窗遮罩模糊」在关闭态仍独立有效，按推荐口径保留在卡片里。
  const settingsWindowNative = ((sel.glassSurfacePolicy || {})["settings-window"] || "auto") === "native";
  // 无分段（appearanceSubTab 缺席）的兼容路径没有「其他区域玻璃 → 设置窗」zone 卡片，
  // 三项共享控件只在这里留一份高级区回退；真实分段设置页与侧边栏不画这份。
  // 皮肤在台上且共存开启时主题设置整体暂停：「透明设置卡片」「透明设置窗底色」同属主题接管，
  // 分段路径的设置窗共享控件与无分段回退都必须隐藏；「设置窗遮罩模糊」不属于主题接管，继续显示。
  const clearControlsPaused = ctx.skinThemePaused === true;
  const legacyClearOn = !sidebarSurface && ctx.themeMode === "glass" && !clearControlsPaused;
  const clearCardsHint = weT("去掉设置分组卡片的底色，透出设置窗口的玻璃。");
  const clearWindowHint = weT("只去掉设置窗自身的玻璃底色（切到其它设置页仍保持），不改宿主遮罩；遮罩深浅由「弹窗遮罩浓度」控制，模糊由「设置窗遮罩模糊」控制。雾化、折射与卡片底色仍按各自设置生效。壁纸较亮时文字对比度可能下降。");
  const maskStrengthHint = weT("弹出如设置窗等弹窗时的背后黑灰色遮罩");

  // 分段与 Beta 模式共用的精简扁平化「高级与兼容」行
  const renderCompactAdvRows = (prefix) => React.createElement("div", { className: "we-pmx-flat-list", key: prefix + "-adv-list" },
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-skin-theme-coexist" },
      renderSkinThemeCoexistRow(prefix + "-skin-theme-coexist"),
    ),
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-boot-hold" },
      switchRow(weT("开屏延迟接管"), sel.glassBootHold === true, onGlassBootHold, {
        key: prefix + "-glass-boot-hold",
        hint: weT("开屏动画结束后再启用玻璃"),
      }),
    ),
    typeof onMarketStickyClip === "function" && React.createElement("div", { className: "we-pmx-flat-row is-stack", key: prefix + "-sticky" },
      switchRow(weT("市场吸顶条裁切"), sel.marketStickyClip === true, onMarketStickyClip, {
        key: prefix + "-market-sticky-clip",
        hint: weT("滚动卡片不透出吸顶搜索条"),
      }),
      typeof onMarketStickyFade === "function" && sel.marketStickyClip === true && SliderRow(weT("渐隐宽度"), 0, 60, 1,
        sel.marketStickyFade, onMarketStickyFade, "px", prefix + "-market-sticky-fade"),
    ),
    React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-floater" },
      switchRow(weT("第三方弹窗实底"), sel.floaterSolidBase === true, onFloaterSolidBase, {
        key: prefix + "-floater-solid-base",
        hint: weT("为第三方插件弹窗补不透明底"),
      }),
    ),
    !sidebarSurface && React.createElement("div", { className: "we-pmx-flat-row", key: prefix + "-mask" },
      SliderRow(weT("弹窗遮罩浓度"), 0, 100, 5, sel.settingsMaskStrength, onGlassMaskStrength, "%", prefix + "-glass-mask-strength", {
        hint: maskStrengthHint,
        tooltip: weT("宿主弹窗（设置对话框、图片灯箱等）背后那层遮罩的浓度：100 = 宿主原值；0 = 完全不遮。只改遮罩深浅，不影响玻璃模糊。"),
      }),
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
  const detailZones = detailOpen
    ? buildLegacyDetailZones(ctx, sel, children, { CHILD_CN, glassPair })
    : [];
  // 内容面（阅读文件页 / 编辑器 / 终端）的独立配置：常驻两档可达（受 sidebarGlass 门控）。
  const contentOverrideRows = [];
  if (zonesOpen && sel.sidebarGlass === true) {
    contentOverrideRows.push(switchRow(weT("内容面玻璃·独立配置"),
      !!(childIndependentOn && childIndependentOn("sidebarContent")),
      (next) => onToggleChildIndependent("sidebarContent", next === true), {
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
  const presetSection = renderGlassPresetSection(ctx, sidebarSurface, tabbed, presetSectionOpen);
  // 分段模式下「主题预设」归属「主题配色」子页签，而玻璃材质与区域玻璃归属「玻璃圆角」子页签。
  if (ctx.glassPart === "presets") return presetSection;
  const includePresets = ctx.glassPart !== "glass";

  // ── 分段模式下的 1:1 Prismux 工作台分区独立玻璃（全员统一「关闭 / 跟随 / 自定义」三态口径）──
  // 分区卡片 / 分组 / tab 渲染器由同文件顶层纯函数承载（见 renderPrismuxZoneCard 等）。

  const prismuxState = tabbed
    ? buildPrismuxZoneState(ctx, sel, glassPair, {
        CHILD_CN, ZONE_HINT, zoneMetaOf, zoneStatus, ZONE_SLIDER_MAX,
        clearControlsPaused, settingsWindowNative, clearCardsHint, clearWindowHint,
      })
    : null;
  const prismuxPinnedZones = prismuxState ? prismuxState.prismuxPinnedZones : [];
  const prismuxExtraZones = prismuxState ? prismuxState.prismuxExtraZones : [];
  const activeExtraId = prismuxExtraZones.some((z) => z.id === activeGlassZone)
    ? activeGlassZone
    : (prismuxExtraZones[0] ? prismuxExtraZones[0].id : "");
  const visibleExtraZones = expandAllZones
    ? prismuxExtraZones
    : prismuxExtraZones.filter((z) => z.id === activeExtraId);

  // ── Beta 专属新卡片：工作台分区独立玻璃（1:1 Prismux：窗口外框 / 右侧功能边栏 / 更多工作台分区 + 全部跟随全局）──
  let innerRoundOtherZonesNode = null;
  if (ctx.glassPart === "betaZones" || (tabbed && sel.glassInnerCornersBeta === true)) {
    const beta = renderGlassBetaZonesSection(ctx, sel, {
      prismuxPinnedZones, prismuxExtraZones, activeGlassZone, expandAllZones, interactiveZones, tabbed, sidebarSurface,
    });
    if (ctx.glassPart === "betaZones") return beta.promotedCard;
    innerRoundOtherZonesNode = beta.innerRoundOtherZonesNode;
  }
  const innerRoundOn = sel.glassInnerCornersBeta === true;
  const materialBody = renderGlassMaterialBody(ctx, sel, glassPair, { tabbed, open, sidebarSurface });
  const zonesBody = zonesOpen && React.createElement(React.Fragment, null,
        // ── 分区 ①：对话区玻璃（分段模式精简扁平化，非分段保留旧文案供兼容）──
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
                    thinkGear("native", weT("原生"), weT("消息正文（气泡、代码块、思考区）恢复 DSH 原生不透明实色；输入框与对话画布保留玻璃透壁纸；胶囊与触发回执的玻璃细调在本挡停用")),
                  ),
                ),
                thinkMode === "glass" ? switchRow(weT("表格可读底"), sel.tableReadability === true, onTableReadability, {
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
              tooltip: weT("宿主原生左侧栏（会话列表 / 工作区那一列）关闭时直接透出壁纸、不吃玻璃参数。打开后它变成与其余界面同款的玻璃面板，跟随「配色 / 玻璃颜色 / 玻璃透明度 / 雾化 / 边框」；关闭即恢复原生观感。"),
            }),
            switchRow(weT("标题栏液态玻璃"), sel.titlebarGlass === true, onTitlebarGlass, {
              key: "titlebar-glass",
              hint: weT("标题栏也跟随玻璃配方（配色 / 玻璃颜色 / 透明度 / 雾化 / 边框）"),
              tooltip: weT("桌面壳顶栏（拖拽区 / 窗口按钮那一行）默认保持不透明底色。打开后它变成与其余界面、**以及左侧栏完全同款**的玻璃面板，跟随「配色 / 玻璃颜色 / 玻璃透明度 / 雾化 / 边框」——两侧栏同一数值下观感一致，不会出现色差；关闭即恢复原生观感。"),
            }),
            sel.sidebarPresent && switchRow(weT("侧栏液态玻璃"), sel.sidebarGlass === true, onSidebarGlass, {
              key: "sidebar-glass-toggle",
              hint: weT("dsh-better-sidebar 侧栏毛玻璃适配"),
              tooltip: weT("dsh-better-sidebar 侧栏（文件 / 终端 / Git 等面板）的毛玻璃适配；关闭则恢复其原生外观"),
            }),
            sel.sidebarPresent && switchRow(weT("侧栏全透明"), sel.sidebarFullClear === true, onSidebarFullClear, {
              key: "sidebar-fullclear",
              hint: weT("壁纸下撤掉侧栏的可读性底、色染与模糊"),
              tooltip: weT("打开：壁纸激活时侧栏的可读性下限、色染与釉光整块撤掉，壁纸原样透出（文字直接压在壁纸上）；左右栏装饰叶的模糊也一起关掉（全透明档下侧栏模糊不再跟随全局雾化旋钮）。关闭（默认）：保留可读性下限，最坏壁纸下正文仍 ≥4.5:1"),
            }),
            sel.sidebarPresent && sel.sidebarGlass === true && switchRow(weT("侧栏玻璃跟随全局"), sel.sidebarFollowGlobal === true, onSidebarFollowGlobal, {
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
        tabbed && !innerRoundOn
          ? React.createElement("div", { className: "we-pmx-subgroup we-pmx-zones-wrap", key: "gz-override-group" },
              React.createElement("div", { className: "we-pmx-zones-top" },
                React.createElement("span", { className: "we-pmx-subgroup-title" }, weT("工作台分区独立玻璃")),
              ),
              prismuxPinnedZones.map(renderPrismuxZoneCard),
              prismuxExtraZones.length > 0 && React.createElement(React.Fragment, null,
                React.createElement("div", { className: "we-pmx-zones-more-head" },
                  React.createElement("span", { className: "we-pmx-zones-more-lbl" }, weT("其他区域玻璃")),
                  // 两个动作收进右侧容器：标签占左，按钮彼此贴近（不再被 space-between 拉开）。
                  React.createElement("div", { className: "we-pmx-zones-more-actions" },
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
                ),
                !expandAllZones && React.createElement("div", {
                  className: "we-pmx-zones-grid" + (sidebarSurface ? " is-compact" : ""),
                  role: "tablist",
                  "aria-label": weT("选择要调节的玻璃分区"),
                },
                renderPrismuxZoneTabs(prismuxExtraZones, activeExtraId, onSelectGlassZone),
                ),
                renderPrismuxZoneGroups(visibleExtraZones, expandAllZones),
              ),
            )
          : (!tabbed && (contentOverrideRows.length > 0 || sidebarSurface)) && React.createElement("div", { className: "we-pmx-subgroup", key: "gz-override-group" },
              React.createElement("div", { className: "we-pmx-subgroup-title" }, weT("内容面与独立微调")),
              ...contentOverrideRows,
              sidebarSurface && switchRow(weT("详细玻璃调节"), glassDetailOpen === true,
                (next) => onToggleGlassDetail && onToggleGlassDetail(next === true), {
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
        // ── 内圆玻璃：工作台分区整块不显示；只保留「其他区域玻璃」的通用分区卡。 ──
        innerRoundOn && tabbed && innerRoundOtherZonesNode && React.createElement("div", {
          className: "we-pmx-subgroup we-pmx-zones-wrap",
          key: "gz-inner-round-other-zones",
        },
          innerRoundOtherZonesNode,
        ),
        // ── 底部默认收起的高级与兼容抽屉（分段模式精简扁平化，非分段保留兼容全量）──
        React.createElement("details", { className: "we-picker__adv-fold", key: "glass-adv-fold" },
          React.createElement("summary", null, weT("高级与兼容")),
          React.createElement("div", { className: "we-picker__adv-fold-body" },
            tabbed
              ? renderCompactAdvRows("tab")
              : React.createElement(React.Fragment, null,
                  renderSkinThemeCoexistRow("skin-theme-coexist"),
                  switchRow(weT("第三方弹窗不透明底"), sel.floaterSolidBase === true, onFloaterSolidBase, {
                    key: "floater-solid-base",
                    hint: weT("给第三方插件的弹窗补实底"),
                    tooltip: weT("打开（默认）：第三方插件（任务看板等）的弹窗与确认框补一层不透明底，背后的页面内容与兄弟弹窗不再透上来；宿主自己的设置窗、输入卡与菜单保持原样，宿主的确认 / 审批卡会一并变实底（它们此前同样在漏）。关闭：恢复宿主原生的半透明观感"),
                  }),
                  legacyClearOn && typeof onGlassSettingsCardsClear === "function"
                    && switchRow(weT("透明设置卡片"), sel.glassSettingsCardsClear === true, onGlassSettingsCardsClear, {
                      key: "legacy-settings-cards-clear",
                      hint: clearCardsHint,
                    }),
                  legacyClearOn && !settingsWindowNative && typeof onGlassSettingsWindowClear === "function"
                    && switchRow(weT("透明设置窗底色"), sel.glassSettingsWindowClear === true, onGlassSettingsWindowClear, {
                      key: "legacy-settings-window-clear",
                      hint: clearWindowHint,
                    }),
                  !sidebarSurface && switchRow(weT("设置窗遮罩模糊"), sel.settingsMaskBlur === true, onSettingsMaskBlur, {
                    key: "legacy-settings-mask-blur",
                    hint: weT("设置窗打开时，背后的遮罩是否跟随全局雾化"),
                    tooltip: weT("打开后，设置窗打开时宿主遮罩跟随全局「雾化」；关闭（默认）只去掉设置窗打开时的遮罩模糊，其他面板的全局雾化不受影响。遮罩深浅仍由「弹窗遮罩浓度」决定，设置窗自己的雾化独立生效。"),
                  }),
                  !sidebarSurface && SliderRow(weT("弹窗遮罩浓度"), 0, 100, 5, sel.settingsMaskStrength, onGlassMaskStrength, "%", "glass-mask-strength", {
                    hint: maskStrengthHint,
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
            React.createElement("span", { className: "we-picker__section-label" }, weT("全局玻璃预设")),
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

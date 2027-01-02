/**
 * panel-tabs.js — 面板页签的**渲染器**（域：壁纸 / 外观 / 吉祥物 / 效果 / 声音 / 高级 / 关于，
 * 再加一个**模块容器**「扩展」；组合成页签 壁纸库 / 外观 / 播放 / 系统 / 扩展 / 关于，
 * 装配点见 src/client.js 的 renderActiveTab）。
 *
 * 为什么单独一个文件：这些渲染器**读**面板状态、**调**面板处理器，但自己不持有状态 ——
 * 正是最适合独立出去的一层。这样面板组件体只剩"状态 + 处理器 + 装配"，页签怎么画看这里。
 * （「关于」除组件行状态外不读任何 ctx 字段：静态文案 + 两张随包二维码。「扩展」也只画
 * `extensionModules()` 里登记过的模块（外加组件行状态与 `onResetModule`），一张都没登记就画空态。）
 *
 * 契约（构建期由 scripts/build-client.mjs 内联进 bundle 的工厂作用域，"外部作用域"=
 * 同一 prelude / src/client.js 的顶层）：
 *   · 每个渲染器**只从一个参数取外界**：`(ctx)`。函数体**逐字搬入**，唯一改动是开头那段
 *     解构 —— 于是"这个页签要什么"写在签名处，"怎么画"一行没动（模板字符串里的有效空白
 *     也不会被批量重排弄坏）。
 *   · ctx 由 `WallpaperPicker` 在调用点就地组装（见 src/client.js 的 `renderActiveTab`）：
 *     面板的 `sel` / 页签需要的局部视图状态 / 处理器。**多传字段无害，漏传会当场
 *     ReferenceError**（守卫会抓住）—— 这是刻意选的失败方式：响亮且可定位。
 *   · 页签**只做"读 + 组装 React 树"**，四类越界由 `test/verify-client.mjs` 的接缝判据钉住
 *     （与 `src/picker/picker-modal.js` / `src/picker/picker-props-panel.js` **同一条口径**）：
 *       ① 不得引用 `selection`（写入经 ctx 的 `setSetting` / `setTransient` 两个入口）；
 *       ② 不得调 `emit(`（通知归处理器）；
 *       ③ 不得改写 **ctx 别名**指向的东西（`editing` = `selection.editing`、`sel` = store 快照…）
 *          —— `editing.name = …` 是"渲染器成了状态的写入方"，那不是读；
 *       ④ 不得改写**模块级状态**（`propsPanelOpen` / `pickerFocusPending` / `pickerOpener` …）。
 *     ③④ 两类**不是风格问题**：它们不含 `selection.` 字面量，因此躲得过"只数字面量"的判据 ——
 *     那正是本文件长期违规却一直没变红的原因（同一批搬出去的另外两个渲染器早就在严口径下）。
 *   · **动作经具名处理器**：除写设置外还要做别的事（重建层 / 清失败记忆 / 重绘 / 刷库存…）
 *     一律收口成 `src/client.js` 里的 `on*` 处理器，经 ctx 传进来；页签只写 `onClick: onFoo`。
 *     于是"点了会发生什么"住在处理器里，页签只回答"画什么"。
 *   · 模块级依赖（React / SliderRow / switchRow / ctlText / FRAME_VARIANTS / 各类预设表 /
 *     纯函数如 `weT` / `adapterCaps` / `liveRenderEnabled`…）仍按内联规则直接读，不经过 ctx
 *     —— 它们是常量与纯组件/纯函数，与面板状态无关。**判据只盯状态与动作，不盯这些。**
 *   · 本文件必须保持浏览器安全（无 import / require / Node API），且**不得有顶层可执行语句**
 *     读 client.js 的 const（会被内联到 bundle 顶部，撞 TDZ）。
 *
 * 域模块的**节渲染器**按域住在同族兄弟模块（构建期内联在本文件之前，见 scripts/build-client.mjs 的
 * INLINE_MODULES）：src/panel-tabs/appearance.js / -mascot.js / -effects.js / -advanced.js；壁纸库的
 * 壁纸库 4 节 + 播放 2 节渲染器随子包走（packages/media-bridge/src/*），经面板节注册表挂回来。本文件只留 `render*Tab` 装配
 * （守卫与 src/client.js 的调用点都按名字取它们，导出名必须在**本文件**里有绑定）与
 * extensionModules()。主包内搬出的 render*Section / renderMascotFormCards 等仍是同一工厂作用域的
 * 自由名字（打包后同作用域；按文件 import 的台架按既有口径挂全局）；**子包**的渲染器
 * （`packages/fonts` 的字体节、`packages/media-bridge` 的 4+2 节）不在这条作用域里 —— 它们经面板节
 * 注册表 / 扩展注册表挂回来。
 * **接缝四类越界的判据扫的是全族并集**（test/verify-client.mjs 的 RENDERERS 表 +
 * test/tools/src-scope.mjs 的 panelText()），搬出去不等于搬出判据。
 */

/**
 * 可见面判据的**本地包装**（同 `avatar-layer.js` 的口径）：本文件可被**独立求值**
 * （判据逐页签抽函数真跑），因此不裸引用拼接作用域里的 `weComponentVisible`，改读
 * `globalThis.__weComponentVisible`（`src/client.js` 启动时注入）；缺省 `true` = 不渲染（D3① 安全方向）。
 */
function weComponentVisibleOf(components, name) {
  const f = globalThis.__weComponentVisible;
  // 缺省 **true**（未知 ⇒ 按可用渲染）：注入缺失只可能是接线疏漏或独立求值上下文，
  // 那种情况下"把整个面板藏掉"是更坏的失败；生产侧 src/client.js 启动时必定注入。
  return typeof f === 'function' ? f(components, name) : true;
}

  // 这一层只**按顺序组装**各节（"有哪几节、什么顺序"一眼可读；
  // 判据按真渲染的节序列钉住，见 verify-scene-live 的节顺序一节）。
  // 首行空解构是**契约**（test/verify-scene-live.mjs 的『每个页签首行都从 ctx 解构』）：
  // 本页签只把 ctx **转交**给各节、自己不读字段 —— 所以那不是无操作声明，是"要什么写在签名处"。
  function renderWallpaperTab(ctx) {
    const { } = ctx;
    // 四节（current / 切换过场 / 自动轮播 / 自定义壁纸）在 P-D S3a–S3c 起全部搬进
    // packages/media-bridge 的浏览器半边 ⇒ 本页签**只画注册节**，屏上顺序全由描述符的
    // order 决定（current=10 / transition=20 / rotation=30 / uploads=40；顺序判据见
    // verify-scene-live 的节顺序一节），**不**靠求值顺序。
    // ⚠️ 注册表为空 = 该子包没装 / 被关：本页签为空，**不**崩、不整页消失
    //    （D3①/D3③ 在这条通道上的形态：缺的是这几节，不是这一页）。
    const registered = wePanelSectionsOf("library").map((section) => (
      React.createElement(React.Fragment, { key: section.id }, section.render(ctx))
    ));
    return React.createElement(React.Fragment, null, registered);
  }


  // 这一层只**按顺序组装**各节（"有哪几节、什么顺序"一眼可读；
  // 判据按真渲染的节序列钉住，见 verify-scene-live 的节顺序一节）。
  // ⚠️ 这个顺序是**两个界面共用的**（侧边栏的 `qpRenderAppearancePane` 调的也是本函数）
  //    ⇒ 改这里等于同时改设置页与侧边栏 —— "两边同序"。
  // 主题 → 细节 → 玻璃 UI → 侧边栏圆角 → 全局 UI 配色 → 全局字体。
  // 与上一版的差别只有一处：**「玻璃 UI」与「侧边栏圆角」对调**（前者上移到细节之后）。
  // 首行的空解构是**契约**（test/verify-scene-live.mjs 的『每个页签首行都从 ctx 解构』）：
  // 本页签只把 ctx 转交给各节、自己不读字段 —— 所以那不是无操作声明，是"要什么写在签名处"。
  // ── 1:1 Prismux 外观顶部分段导航栏（主题配色 / 字体排版 / 外圆玻璃 / 内圆玻璃 / Beta 拓展）──
  // 设置页与侧边栏共用同一份分段导航；隔离单测未传 `appearanceSubTab` 时按 `"all"` 渲染，
  // 保持全量可达校验同时让真实界面彻底告别旧的 6 条折叠长墙。
  function weAppearanceTabLocks(sel) {
    const themeNow = (typeof glassThemeCurrentMode === "function" && glassThemeCurrentMode())
      || (typeof glassThemeEffectiveMode === "function" ? glassThemeEffectiveMode(sel ? sel.themeMode : "")
        : ((sel && (sel.themeMode === "light" || sel.themeMode === "dark")) ? sel.themeMode : "glass"));
    const betaOn = Boolean(sel && sel.glassInnerCornersBeta === true);
    const nonGlass = themeNow !== "glass";
    // #632 共存开关住在玻璃页。皮肤在台上时即使关闭共存、改回浅/深色也要能重新开启。
    const skinPresent = typeof skinOnStage === "function" && skinOnStage();
    const glassLocked = nonGlass && !skinPresent;
    const glassReason = glassLocked ? weT("浅色 / 深色模式下已禁用玻璃圆角设置") : "";
    return { themeNow, betaOn, glassLocked, glassReason };
  }

  // ── 通用分段 bar（Prismux 玻璃分段导航）──────────────────────────────────────
  // 外观页四档与壁纸页三档**共用同一个** tablist：两份几乎一样的 tablist 会各自漂移
  // （类名 / aria / 锁定态 / 紧凑形态各改一处就分叉），所以抽成一件，调用方只回答
  // "有哪些档、哪档亮、点下去做什么"。
  //
  // opts：
  //   ariaLabel  tablist 的可读名（中文；进 aria-label）
  //   tabs       [{ id, label, locked?, lockReason?, isBeta? }]（锁定档由调用方先折算当前档）
  //   active     当前档 id
  //   onSelect   (id) => void；缺省 = 点了没动作（纯展示形态）
  //   isSidebar  侧栏紧凑形态（等分网格；列数取 opts.cols，缺省 = 档数）
  //   betaOn     Beta 档右上角绿点（只有外观页用）
  //   actions    右侧动作区（设置页的「恢复默认」；侧栏不传）
  function wePmxSubBar(opts) {
    const o = opts || {};
    const tabs = Array.isArray(o.tabs) ? o.tabs : [];
    const isSidebar = o.isSidebar === true;
    const onSelect = typeof o.onSelect === "function" ? o.onSelect : null;
    const betaOn = o.betaOn === true;
    const cols = Number(o.cols) > 0 ? Number(o.cols) : tabs.length;
    // 紧凑态的列数由**档数**决定（外观 4 / 壁纸 3）：写死 4 列会让三档的 bar 空出半格。
    const gridStyle = isSidebar && cols > 0
      ? { "--we-pmx-subtabs-cols": String(cols) }
      : undefined;
    return React.createElement("div", {
      className: "we-pmx-subbar" + (isSidebar ? " is-compact" : ""),
      key: o.key,
    },
      React.createElement("div", {
        className: "we-pmx-subtabs",
        role: "tablist",
        "aria-label": o.ariaLabel || "",
        "data-cols": cols > 0 ? String(cols) : undefined,
        style: gridStyle,
      },
        tabs.map((t) => {
          const locked = t.locked === true;
          const active = !locked && o.active === t.id;
          const hasDot = (t.dotOn !== undefined ? t.dotOn : (t.isBeta && betaOn)) && !locked;
          return React.createElement("button", {
            key: t.id,
            type: "button",
            role: "tab",
            disabled: locked,
            "aria-disabled": locked ? "true" : undefined,
            "aria-selected": active ? "true" : "false",
            title: locked ? t.lockReason : undefined,
            className: "we-pmx-subtab"
              + (active ? " is-active" : "")
              + (locked ? " is-locked" : "")
              + (t.isBeta ? " is-beta" : "")
              + (hasDot ? " is-beta-on" : ""),
            onClick: () => { if (!locked && onSelect) onSelect(t.id); },
          },
            locked && React.createElement("svg", {
              className: "we-pmx-subtab-lock",
              viewBox: "0 0 16 16",
              width: "11",
              height: "11",
              fill: "none",
              stroke: "currentColor",
              strokeWidth: "1.8",
              strokeLinecap: "round",
              strokeLinejoin: "round",
              "aria-hidden": "true",
            },
              React.createElement("rect", { x: "3", y: "7.2", width: "10", height: "6.8", rx: "1.8" }),
              React.createElement("path", { d: "M5.2 7.2V5.1a2.8 2.8 0 0 1 5.6 0v2.1" }),
            ),
            React.createElement("span", null, t.label),
            hasDot && React.createElement("span", { className: "we-pmx-subtab-dot", "aria-hidden": "true" }),
          );
        }),
      ),
      o.actions || null,
    );
  }

  function renderAppearanceSubTabBar(ctx) {
    const { appearanceSubTab, onAppearanceSubTab, surface, sel, onResetModule } = ctx;
    if (!appearanceSubTab || appearanceSubTab === "all" || typeof onAppearanceSubTab !== "function") return null;
    const isSidebar = surface === "sidebar";
    const locks = weAppearanceTabLocks(sel);
    const betaOn = locks.betaOn;
    const appearanceSections = wePanelSectionsOf("appearance");
    const newBetaOn = appearanceSections.some((section) => (
      (section.subTab === "beta" || section.id === "composer-mascots" || section.id === "seasonal-atmosphere")
      && typeof section.isActive === "function"
      && section.isActive()
    ));
    const effectiveTab = appearanceSubTab === "glass" && locks.glassLocked ? "theme" : appearanceSubTab;
    const tabs = [
      { id: "theme", label: weT("主题配色") },
      { id: "typography", label: weT("字体排版") },
      { id: "glass", label: weT("玻璃圆角"), locked: locks.glassLocked, lockReason: locks.glassReason },
      { id: "beta", label: "Beta", isBeta: true, dotOn: newBetaOn },
    ];
    return wePmxSubBar({
      key: "appearance-subbar",
      ariaLabel: weT("外观子分区"),
      tabs,
      active: effectiveTab,
      isSidebar,
      betaOn,
      onSelect: (id) => onAppearanceSubTab(id),
      actions: !isSidebar && effectiveTab !== "beta" && typeof onResetModule === "function"
        ? React.createElement("div", { className: "we-pmx-subbar-actions" },
          React.createElement("button", {
            type: "button",
            className: "we-picker__btn we-pmx-subbar-btn",
            title: weT("把当前外观子分区的参数恢复为默认值"),
            onClick: () => {
              if (effectiveTab === "theme") { onResetModule("theme"); onResetModule("uiColor"); }
              else if (effectiveTab === "glass") { onResetModule("glass"); onResetModule("detail"); onResetModule("corners"); }
              else if (effectiveTab === "typography") { onResetModule("font"); }
              else if (effectiveTab === "beta") { onResetModule("beta"); }
            },
          }, weT("恢复默认")),
        )
        : null,
    });
  }

  function renderAppearanceTab(ctx) {
    const { } = ctx;
    const subTab = (ctx && typeof ctx.appearanceSubTab === "string" && ctx.appearanceSubTab) ? ctx.appearanceSubTab : "all";
    const tabbed = subTab !== "all";
    // #632：皮肤在台上且共存开关开启时，主题模式 / 主题预设 / 全局 UI 配色三节不渲染，
    // 只留去向说明；开关本体按反馈放在玻璃页签的高级与兼容里。未检测到皮肤时各节与旧版一致。
    const skinThemePaused = typeof skinThemeYieldActive === "function" && skinThemeYieldActive() === true;
    // 在真实界面分段模式下，切换到某子页签即直接展开对应功能卡，彻底告别折叠条堆叠噪声。
    const effectiveCtx = tabbed
      ? Object.assign({}, ctx, {
        tabbedAppearance: true,
        uiColorOpen: true,
        glassUiOpen: true,
        glassZonesOpen: true,
        detailOpen: true,
        cornersOpen: true,
        fontOpen: true,
      })
      : ctx;
    // ⚠️ 这里**不**给 section.render 套 try/catch（曾撤回过一版）：
    //   缺键（如 ctx 少 themeColors）是契约错误，本仓的口径是「缺键大声抛」（ADR-0014 S5.1）——
    //   套一层降级会把它变成一句安静的「这一节加载失败」，而 test/verify-fontset 的配对项正是
    //   靠"缺 themeColors 必须抛"来证明上一条正断言不空转。卡死不是异常，兜也兜不住，
    //   那种情况由 src/client/picker-tabs.js 的挂载看门狗负责「下一次别再自动进这一页」。
    const appearanceSections = wePanelSectionsOf("appearance")
      .filter((section) => section.id !== "glass");
    const isBetaExtSection = (section) => section.subTab === "beta"
      || section.id === "composer-mascots"
      || section.id === "seasonal-atmosphere";
    const renderSectionList = (list) => list.map((section) => (
      React.createElement(React.Fragment, { key: section.id }, section.render(effectiveCtx))
    ));
    // 玻璃的明暗档是隐藏高级项 —— 玻璃节需要知道「当前生效的三态模式」与
    // 「宿主 theme 服务在不在」，据此决定那一行显不显示（非玻璃主题 / 无主题服务都隐藏）。
    const glassCtxBase = {
      themeMode: (typeof glassThemeCurrentMode === "function" && glassThemeCurrentMode())
        || (typeof glassThemeEffectiveMode === "function"
          ? glassThemeEffectiveMode(effectiveCtx.sel ? effectiveCtx.sel.themeMode : "")
          : ((effectiveCtx.sel && (effectiveCtx.sel.themeMode === "light" || effectiveCtx.sel.themeMode === "dark"))
            ? effectiveCtx.sel.themeMode : "glass")),
      glassSchemeSupported: typeof glassThemeAvailable === "function" && glassThemeAvailable(),
      skinThemePaused,
    };
    if (tabbed) {
      // 浅/深色模式只锁定仅对玻璃生效的「玻璃圆角」页签；新 Beta 与主题无关，始终可用。
      // 停留在已锁定页签时自动回落至「主题配色」，不展示空占位页，且所有原参数保留不变。
      const locks = weAppearanceTabLocks(effectiveCtx.sel);
      const effectiveSubTab = subTab === "glass" && locks.glassLocked ? "theme" : subTab;
      let body = null;
      if (effectiveSubTab === "theme") {
        body = React.createElement(React.Fragment, null,
          skinThemePaused ? renderSkinThemePausedNotice() : null,
          !skinThemePaused
            ? renderAppearanceThemeSection(Object.assign({}, effectiveCtx, { themePart: "mode" }))
            : null,
          !skinThemePaused
            ? renderAppearanceGlassSection(Object.assign({}, effectiveCtx, glassCtxBase, { glassPart: "presets" }))
            : null,
          !skinThemePaused && typeof renderAppearanceThemeBaseSection === "function"
            ? renderAppearanceThemeBaseSection(effectiveCtx)
            : null,
          !skinThemePaused ? renderAppearanceUiColorSection(effectiveCtx) : null,
          renderAppearanceThemeSection(Object.assign({}, effectiveCtx, { themePart: "thinking" })),
        );
      } else if (effectiveSubTab === "glass") {
        // 分段模式下「边框」属于全局玻璃预设，市场吸顶条裁切归区域玻璃 → 高级与兼容。
        body = React.createElement(React.Fragment, null,
          renderAppearanceGlassSection(Object.assign({}, effectiveCtx, glassCtxBase, { glassPart: "glass" })),
          locks.betaOn ? null : renderAppearanceSidebarCornersSection(effectiveCtx),
        );
      } else if (effectiveSubTab === "typography") {
        const typographyRegistered = renderSectionList(appearanceSections.filter((section) => !isBetaExtSection(section)));
        body = typographyRegistered.length
          ? React.createElement(React.Fragment, null, typographyRegistered)
          : React.createElement("div", { className: "we-picker__section", key: "typography-unavailable" },
              React.createElement("div", { className: "we-picker__section-head" },
                React.createElement("span", { className: "we-picker__section-label" }, weT("字体排版")),
              ),
              React.createElement("div", { className: "we-picker__hint" },
                weT("字体排版需要「字体」子包；当前子包未启用或未加载。")),
            );
      } else if (effectiveSubTab === "beta") {
        const betaRegistered = renderSectionList(appearanceSections.filter((section) => isBetaExtSection(section)));
        const opticsCard = typeof renderAppearanceGlassSection === "function"
          ? renderAppearanceGlassSection(Object.assign({}, effectiveCtx, glassCtxBase, { glassPart: "betaOptics" }))
          : null;
        const betaHint = React.createElement("div", { className: "we-picker__section", key: "beta-ext-unavailable" },
          React.createElement("div", { className: "we-picker__section-head" },
            React.createElement("span", { className: "we-picker__section-label" }, "Beta"),
          ),
          React.createElement("div", { className: "we-picker__hint" },
            weT("Beta 当前没有已启用的实验功能。")),
        );
        body = betaRegistered.length
          ? React.createElement(React.Fragment, null, betaRegistered, opticsCard)
          : (opticsCard || betaHint);
      }
      return React.createElement("div", { className: "we-pmx-appearance-hub", "data-we-appearance-subtab": effectiveSubTab },
        renderAppearanceSubTabBar(Object.assign({}, ctx, { appearanceSubTab: effectiveSubTab })),
        body,
      );
    }
    const registered = renderSectionList(appearanceSections);
    return React.createElement(React.Fragment, null,
      renderAppearanceThemeSection(ctx),
      renderAppearanceGlassSection(Object.assign({}, ctx, glassCtxBase)),
      renderAppearanceDetailSection(ctx),
      renderAppearanceSidebarCornersSection(ctx),
      renderAppearanceUiColorSection(ctx),
      registered,
    );
  }

  // 「主题预设」+「玻璃 UI」节的**注册表占位桩**（ADR-0016 第二刀）：真渲染器住 packages/glass
  // （它把自己的 render 登记进 src/extensions/extension-registry.js 的面板节注册表）。这里按 id 取出来、
  // 在内置位（第三节）上调它 —— 屏上顺序与搬迁前逐字一致，两种档面（设置页 / 侧栏）同一条路。
  // 注册表里没有 = 该子包没装 / 行被关 ⇒ 返回 null（React 对 null 子节点零渲染）⇒
  // **缺的是这一节，不是这一页**（D3①/D3③；fonts 那条尾部通道同款语义）。
  // 迟到注册（子包产物在面板首画之后才求值）由注册表的 wePanelSectionFire 重画兜底。
  function renderAppearanceGlassSection(ctx) {
    const section = wePanelSectionsOf("appearance").find((s) => s.id === "glass");
    return section ? section.render(ctx) : null;
  }


  // 模块级 ↺ 的**薄包装**：真实现住在 `src/ui/module-reset.js`（panel-tabs 与
  // glass-panel 共用，抽出来才能让挂载台 import 真实现）。这里只把"取词 + 处理器"两样外界
  // 喂给它 —— 中文因此留在本文件的 `weT(...)` 里（i18n 扫描器认这个形态；写进被调模块会
  // 被判成"裸中文"），各节调用点则保持 `moduleResetButton("模块名", onResetModule)` 这么短。
  // ⚠️ 必须是**本文件的模块级（工厂作用域）声明**，不能留在 `renderAppearanceTab` 体内：
  //    四个域模块（src/panel-tabs/*.js）按域搬出后仍按这个名字引用它 —— 打包后同一工厂
  //    作用域没问题，但按文件 import 的守卫台架（verify-fontset / verify-scene-live 的
  //    侧栏档）只有把真实现挂到全局才找得到。
  function moduleResetButton(moduleName, onResetModule) {
    return moduleResetButtonNode(moduleName, onResetModule, {
      title: weT("把这一块的参数恢复为默认值（不需要确认）"),
      aria: weT("重置本模块"),
    });
  }

  function renderAudioTab(ctx) {
    const { onToggleAudio, onVideoVolume, sel } = ctx;
    // 声音控制：壁纸音轨（视频 / 场景内嵌 MP4 / 场景包内音频共用一套设置）。
    // 按 Prismux 播放面板顺序：开关置顶、音量滑块紧随其后。
    return React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-picker__section" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("声音控制")),
        ),
        switchRow(weT("壁纸音轨"), sel.videoAudioEnabled === true, () => onToggleAudio(), {
          hint: weT("关闭=静音（保留音量数值）· 开启时音量 0 自动提至 50%"),
          tooltip: weT("视频壁纸与场景壁纸（内嵌 MP4 音轨 / 包内独立音频）共用；默认静音，开启时若音量为 0 会自动提到 50%"),
        }),
        SliderRow(weT("音量"), 0, 100, 5,
          Math.round((Number(sel.videoVolume) || 0) * 100), onVideoVolume, "%"),
      ),
    );
  }


  // 「聊天吉祥物」在扩展页是一张注册模块卡：模块头（标题 + ↺）由 renderExtensionsTab
  // 统一提供，这里只画卡里的控件。函数名沿用 renderMascotTab（历史调用名与判据锚点），
  // 不再由「系统」页直接拼装。
  function renderMascotTab(ctx) {
    const { onRopeScaleChange, onRopeVisibilityChange, onMascotFormConfirm, onDisarmConfirm, sel, paneWidth } = ctx;
    // ── D3 可见面 gate（ADR-0013 D3①/D3③）：该组件行关掉 ⇒ **整块不渲染**（返回 null，
    // 界面不显示；配置项由调用方按同一判据隐藏）。判据：test/verify-component-visibility.mjs
    // 的"声明落点必须被 gate"双向对账。唯一实现在 src/client.js 的 weComponentVisible。
    if (!weComponentVisibleOf(ctx.sel && ctx.sel.inventory && ctx.sel.inventory.components, 'mascot-avatar')) return null;
    // 主页面那只吉祥物**当前用的立绘**（自定义优先 / 否则内置形态）—— 与 RopeDock 共用
    // 同一条解析（`ropeArtOf`）：设置页看到的盒与主页面那只的盒必须是同一个数。
    const previewArt = ropeArtOf(sel);
    const customArt = previewArt.custom;
    // 自定义立绘卡片的舞台盒 = 内置卡里最高的那张（Deepseek_Pro 64×96）的盒 ——
    // "同样的卡片大小和样式"在这条链上就落到这两个数上。
    const boxW = 64, boxH = 96;
    // 卡面舞台：把当前立绘等比缩进 64×96（与最高的内置卡「Deepseek_Pro」同一个盒）——
    // 保持宽高比，直接夹住某一边会把长竖图压成方的，看到的就不是那只吉祥物的形状了。
    const previewFit = Math.min(1, boxW / previewArt.w, boxH / previewArt.h);
    // 没导入时占位就是整块舞台（虚线框 + 一个加号），导入后图片按自己的比例缩进它。
    const previewW = customArt ? Math.max(1, Math.round(previewArt.w * previewFit)) : boxW;
    const previewH = customArt ? Math.max(1, Math.round(previewArt.h * previewFit)) : boxH;
    // 「显示吉祥物」关闭时只保留这个总开关：形态卡片与大小滑杆都隐藏（用户口径：关了就不显示）。
    const ropeShown = sel.ropeShown === true;
    return React.createElement(React.Fragment, null,
      // ── 吉祥物：形态卡片固定基础尺寸（「吉祥物大小」只作用于主页面），开关总控 ──
      switchRow(weT("显示吉祥物"), ropeShown, onRopeVisibilityChange, {
        key: "rope-shown",
      }),
      // ── 自定义立绘（可导入，已导入时下一次导入覆盖上一次）──────────
      // 它是**转盘（3D 环）上的最后一项**（与内置立绘同样的卡片大小和样式）——
      // 点它导入 / 替换（再导入即覆盖），正在用时是 `--active` 那一项；内置项**不因**自定义
      // 生效而禁用（点内置项 = 两步确认换回出厂自带，见 `onMascotFormConfirm`），
      // 只有导入进行中才禁用（`disabled: mascotBusy`）。
      // 卡面尺寸口径与内置项一致（固定，不随「吉祥物大小」缩放）：图片按自己的宽高比
      // contain 进 64×96 的小舞台（那是最高的内置项「Deepseek_Pro」的盒）。清除入口排在最后。
      ropeShown && renderMascotFormCards(sel, previewArt, previewW, previewH, onRopeFormChange, onMascotPick, onMascotClear, onMascotFormConfirm, onDisarmConfirm, paneWidth),
      ropeShown && sel.mascotError
        && React.createElement("div", { className: "we-picker__hint we-avatar-error", key: "rope-custom-err" }, sel.mascotError),
      // 吉祥物大小的**显示刻度**与存储刻度不同（ropeScale = 倍率，滑杆值本身也是倍率）：
      // 右侧是 `Math.round(scale*100)+"%"` 的预格式化整串 ⇒ 保持只读回显（明确保留）。
      ropeShown && SliderRow(weT("吉祥物大小"), ROPE_SCALE_MIN, ROPE_SCALE_MAX, ROPE_SCALE_STEP,
        sel.ropeScale, onRopeScaleChange, Math.round(sel.ropeScale * 100) + "%", "rope-scale"),
    );
  }

  // 「扩展」页签最上方的注册模块。外观由 renderExtensionsTab 的统一模块卡提供
  // （标题 / ↺），本描述符只负责把主包里的渲染器与重置分组接上。
  // order 0 排在现有五项之前：聊天吉祥物的转盘与立绘界面天然更大，放最下方会显头轻脚重；
  // 屏上位置由这个独立排序值决定，不靠跨包求值顺序或注册顺序。
  const CHAT_MASCOT_EXTENSION_MODULE = {
    id: "chat-mascot",
    order: 0,
    resetGroup: "mascot",
    get title() { return weT("聊天吉祥物"); },
    render: renderMascotTab,
  };


  // 这一层保留"空态提前返回 + 唯一的节外壳"，把**节里的内容**按块分给子渲染器；
  // "有哪几块、什么顺序"一眼可读（细锚按真渲染的**控件标签有序序列**钉住，见 verify-scene-live）。
  function renderEffectsTab(ctx) {
    const { sel, setPickerOpener, onOpenPicker, onPickWallpaper, surface, onLiveGlassBlurYield, onLiveShellBlurYield } = ctx;
    // 右栏装饰叶降模糊（liveGlassBlurYield）只在外圆模式有效：浅色/深色/内圆模式下不提供该配置。
    const curThemeMode = (typeof glassThemeCurrentMode === "function" && glassThemeCurrentMode())
      || (typeof glassThemeEffectiveMode === "function" ? glassThemeEffectiveMode(sel.themeMode)
        : ((sel.themeMode === "light" || sel.themeMode === "dark") ? sel.themeMode : "glass"));
    const outerCircleMode = curThemeMode === "glass" && sel.glassInnerCornersBeta !== true;
    const sidebarSurface = surface === "sidebar";
    const transcodeDisabled = !uploadLimitIsDefault(sel.uploadMaxBytes);
    if (!sel.id) {
      const emptyNode = React.createElement("div", { className: "we-picker__empty" },
        React.createElement("span", { className: "we-picker__empty-title" }, weT("还没有启用壁纸")),
        React.createElement("span", { className: "we-picker__hint" },
          weT("选择一款壁纸后，可在这里调整模糊、亮度、适配、倍速等效果")),
        React.createElement("button", {
          className: "we-picker__btn we-picker__btn--primary", type: "button",
          ref: sidebarSurface ? undefined : setPickerOpener,
          onClick: sidebarSurface ? onPickWallpaper : onOpenPicker,
        }, sidebarSurface ? weT("去挑一张 ›") : weT("选择壁纸")),
      );
      // 上传上限不依赖当前壁纸：播放页空态仍把入口留在实时渲染的高级折叠里，
      // 否则全新配置需要先放一张 ≤512MB 的壁纸才能调档，反而卡住首次长视频上传。
      const uploadLimitFold = renderEffectsUploadLimitFold(ctx);
      return uploadLimitFold
        ? React.createElement(React.Fragment, null,
          emptyNode,
          React.createElement("div", { className: "we-picker__section", key: "fx-live" },
            React.createElement("div", { className: "we-picker__section-head" },
              React.createElement("span", { className: "we-picker__section-label" }, weT("实时渲染")),
            ),
            uploadLimitFold,
          ))
        : emptyNode;
    }
    const playbackSections = wePanelSectionsOf("playback");
    const fitSec = playbackSections.find((s) => s.id === "wallpaper-fit");
    const rateSec = playbackSections.find((s) => s.id === "wallpaper-playback-rate");
    const extraSecs = playbackSections.filter((s) => s.id !== "wallpaper-fit" && s.id !== "wallpaper-playback-rate");
    // ── 对标 Prismux PlaybackSections：按职责拆分为精简独立卡片，告别 20 项单卡大墙 ──
    const showPlaybackPower = (rateSec && sel.type === "video")
      || (typeof ctx.onPauseOnHidden === "function" || typeof ctx.onPauseOnBlur === "function"
        || typeof ctx.onPauseOnBattery === "function");
    const navForIdle = typeof navigator !== "undefined" && navigator ? navigator : null;
    const isWinIdleTarget = Boolean(navForIdle && /Windows|Win32|Win64/i.test(String(navForIdle.userAgent || "") + " " + String(navForIdle.platform || "")));
    // 非 Windows 不展示上面的 opt-in 开关；此时「人离开时暂停（Windows）」也不该被置灰并提示去开一个不存在的入口。
    const idlePauseBlockedByOptIn = isWinIdleTarget && sel.idleProbeEnabled !== true;
    const batteryPolicy = sel.pauseOnBattery === "saver"
      ? "saver"
      : (sel.pauseOnBattery === "pause" || sel.pauseOnBattery === true ? "pause" : "off");
    // 电池策略三态常驻显示（不进「暂停条件」折叠）：saver 是限帧不是暂停，总开关关掉时也要能选、能看懂。
    const batteryPolicyRow = typeof ctx.onPauseOnBattery === "function" && React.createElement("div", { className: "we-picker__ctl", key: "fx-pause-battery" },
      ctlText(weT("电池供电策略"),
        weT("按是否接通电源自动省电"),
        weT("「不处理」：电池供电时不做额外处理。「电池时暂停」：未接电源时暂停渲染、接回电源恢复（受「自动暂停」总开关控制）。「电池省电降档」：不暂停壁纸，只把场景/网页实时渲染帧率热压到不超过 30 fps（不改你保存的帧率档、不重载壁纸、不触发视频转码），接回电源立即恢复，且不受「自动暂停」总开关影响。")),
      React.createElement("select", {
        className: "we-picker__select",
        value: batteryPolicy,
        "aria-label": weT("电池供电策略"),
        onChange: (e) => ctx.onPauseOnBattery(e),
      },
        React.createElement("option", { value: "off" }, weT("不处理（保持播放）")),
        React.createElement("option", { value: "pause" }, weT("电池时暂停")),
        React.createElement("option", { value: "saver" }, weT("电池省电降档（≤30 fps，不暂停）")),
      ),
    );
    return React.createElement(React.Fragment, null,
      renderEffectsSlidersSection(ctx),
      React.createElement("div", { className: "we-picker__section", key: "fx-framing" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("构图与适配")),
          React.createElement("span", { className: "we-section-head-meta" }, weT("双击标签复位")),
        ),
        fitSec ? fitSec.render(ctx) : null,
        fitSec && React.createElement("div", { className: "we-picker__subdivider", "aria-hidden": "true" }),
        renderEffectsFramingControls(ctx),
      ),
      renderEffectsScrimSection(ctx),
      showPlaybackPower && React.createElement("div", { className: "we-picker__section", key: "fx-video-rate" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("播放与节能")),
        ),
        rateSec && sel.type === "video" ? rateSec.render({ ...ctx, transcodeDisabled }) : null,
        // 自动暂停总开关（性能优化）常驻可见；各明确是「暂停」的子开关统一收进可收纳的
        // 「暂停条件」折叠（复用外观页 .we-picker__adv-fold 样式），避免暂停项铺满卡片。
        typeof ctx.onAutoPauseEnabled === "function" && switchRow(weT("自动暂停"), sel.autoPauseEnabled === true, ctx.onAutoPauseEnabled, {
          key: "fx-auto-pause",
          hint: weT("总开关：按条件自动暂停省电；关闭后壁纸持续播放（更耗电、更占显卡）"),
        }),
        batteryPolicyRow,
        sel.autoPauseEnabled === false
          ? React.createElement("div", { className: "we-picker__hint", key: "fx-auto-pause-off-note" },
            weT("自动暂停已关闭：壁纸不会因最小化/被遮挡、人离开、打开设置窗、电池供电或软件渲染而暂停；手动暂停与「启动时暂停」仍生效"))
          : React.createElement("details", { className: "we-picker__adv-fold we-picker__adv-fold--no-topline", key: "fx-auto-pause-conditions" },
            React.createElement("summary", null, weT("暂停条件")),
            React.createElement("div", { className: "we-picker__adv-fold-body" },
              typeof ctx.onPauseOnHidden === "function" && switchRow(weT("遮挡 / 最小化自动暂停"), sel.pauseOnHidden === true, ctx.onPauseOnHidden, {
                key: "fx-pause-hidden",
              }),
              // 失焦档按适配目标显隐：原生浏览器目标才真的会被判定为遮挡暂停；桌面壳失焦
              // 时壁纸通常仍整块可见，暂停会定格画面 ⇒ 只在能力矩阵允许时给出开关，否则说明原因。
              typeof ctx.onPauseOnBlur === "function" && (adapterCaps().blurPause
                ? switchRow(weT("窗口失焦时暂停"), sel.pauseOnBlur === true, ctx.onPauseOnBlur, {
                  key: "fx-pause-blur",
                  hint: weT("切到其他应用时暂停渲染"),
                })
                : React.createElement("div", { className: "we-picker__hint", key: "fx-pause-blur-note" },
                  weT("「窗口失焦时暂停」只在原生浏览器目标下提供 —— 桌面壳失焦时壁纸仍可见，暂停会定格可见画面{note}", {
                    note: sel.pauseOnBlur ? weT("（当前已开启，本目标下不生效，切到浏览器目标后恢复）") : "",
                  }))),
              // Windows 空闲探测 opt-in（#650）：只在 Windows 平台展示授权开关；未授权时「人离开时暂停」禁用并提示先开启。
              isWinIdleTarget && typeof ctx.onIdleProbeEnabled === "function" && switchRow(weT("启用 Windows 空闲探测（使用 PowerShell）"), sel.idleProbeEnabled === true, ctx.onIdleProbeEnabled, {
                key: "fx-idle-probe-enabled",
                hint: sel.idleProbeEnabled === true ? weT("已允许本机调用 PowerShell 做空闲探测") : weT("默认关闭：不启动 PowerShell 探测系统空闲"),
                tooltip: weT("开启后会在本机启动 powershell.exe 并通过 Add-Type 编译空闲检测代码（仅编译一次，常驻读取），可能被企业安全软件 / 杀毒软件拦截或告警。这是显式授权开关，默认关闭、不随外观预设开启；开启后仍需「自动暂停」与「人离开时暂停」均开启才会在离开时暂停。"),
              }),
              typeof ctx.onPauseOnIdle === "function" && switchRow(weT("人离开时暂停（Windows）"), sel.pauseOnIdle === true, ctx.onPauseOnIdle, {
                key: "fx-pause-idle",
                disabled: idlePauseBlockedByOptIn,
                hint: idlePauseBlockedByOptIn ? weT("需先开启上方 Windows 空闲探测授权") : undefined,
                tooltip: idlePauseBlockedByOptIn ? weT("空闲探测默认关闭以避免自动启动 PowerShell；请先在上方开启「启用 Windows 空闲探测（使用 PowerShell）」后再使用本项。") : undefined,
              }),
              typeof ctx.onPauseOnSettings === "function" && switchRow(weT("打开设置窗口时暂停"), sel.pauseOnSettings === true, ctx.onPauseOnSettings, {
                key: "fx-pause-settings",
              }),
              typeof ctx.onPauseOnCovered === "function" && switchRow(weT("被其他窗口大幅遮挡时暂停场景（Linux X11）"), sel.pauseOnCovered === true, ctx.onPauseOnCovered, {
                key: "fx-pause-covered",
              }),
              // 软渲染兜底也是明确的「暂停」功能：从「实时渲染」卡挪来，与其它暂停条件同折。
              // 仅当前壁纸具备 live 源时显示（与它原在 effects.js 的显隐条件一致）。
              sel.sceneLive === true && Boolean(sel.sceneLiveSrc || sel.webLiveSrc) && typeof ctx.onSceneSoftRenderPause === "function" && switchRow(weT("软件渲染时暂停实时渲染"), sel.sceneSoftRenderPause === true, ctx.onSceneSoftRenderPause, {
                key: "scene-soft-render-pause",
                tooltip: weT("检测到系统在用软件渲染（SwiftShader / llvmpipe / 无 WebGL）时，首帧出来后暂停实时渲染，只留最后一帧当静态画面 —— 无 GPU 时继续实时渲染会把整页一起拖死。关掉则恢复旧行为（软渲染也照跑）；手动覆盖：地址加 ?we-softrender=0/1"),
              }),
            ),
          ),
        // 分割线放在暂停组之后：把「自动暂停（总开关）+ 暂停条件（折叠）」与下面的其它条件（降模糊等）分开；
        // 折叠本身用 --no-topline 摘掉默认的顶部边框，避免总开关与「暂停条件」之间又出现一条分割线。
        typeof ctx.onAutoPauseEnabled === "function" && React.createElement("div", { className: "we-picker__subdivider", "aria-hidden": "true", key: "fx-pause-divider" }),
        // 页面遮挡降帧不是「暂停条件」：放在分隔线之后、与其它节能性能开关同级；
        // 运行时仍受自动暂停总开关管辖 ⇒ 总开关关闭时不提供这个无效旋钮。
        sel.autoPauseEnabled !== false && typeof ctx.onPageOcclusionEnabled === "function" && switchRow(weT("按页面遮挡自动降低场景帧率"), sel.pageOcclusionEnabled === true, ctx.onPageOcclusionEnabled, {
          key: "fx-page-occlusion",
          tooltip: weT("默认关闭。检测页面内不透明的侧栏、底栏和对话框：按遮挡面积降低场景实时渲染帧率，几乎全屏遮挡时暂停；只影响场景壁纸。"),
        }),
        typeof onLiveGlassBlurYield === "function" && outerCircleMode && switchRow(
          weT("实时壁纸播放时停用右栏模糊"),
          sel.liveGlassBlurYield === true,
          onLiveGlassBlurYield,
          {
            key: "fx-live-glass-blur-yield",
            hint: weT("开启后关闭磨砂用观感换显卡，暂停或静态时磨砂自动恢复"),
          },
        ),
        typeof onLiveShellBlurYield === "function" && sel.themeMode === "glass" && switchRow(
            weT("打开设置窗，或内圆实时播放时，停用玻璃模糊"),
            sel.liveShellBlurYield === true,
            onLiveShellBlurYield,
            {
              key: "fx-live-shell-blur-yield",
              hint: weT("打开设置窗时摘掉遮罩与设置窗磨砂，内圆实时播放还会摘掉底板模糊"),
            },
          ),
      ),
      renderEffectsLiveSection(ctx),
      renderEffectsSourceSection(ctx),
      extraSecs.map((section) => (
        React.createElement(React.Fragment, { key: section.id }, section.render(ctx))
      )),
    );
  }

  function renderAdvancedTab(ctx) {
    const { } = ctx;
    return React.createElement(React.Fragment, null,
      renderAdvancedCacheSection(ctx),
      // ── 界面与兼容卡片：常用布局开关置顶，低频的兼容/适配器/诊断收进默认折叠抽屉 ──
      React.createElement("div", { className: "we-picker__section", key: "adv-compat" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("界面与兼容")),
        ),
        renderAdvancedBrowsingSection(ctx),
        React.createElement("details", { className: "we-picker__adv-fold", key: "adv-compat-fold" },
          React.createElement("summary", null, weT("高级与诊断")),
          React.createElement("div", { className: "we-picker__adv-fold-body" },
            renderAdvancedCompatSection(ctx),
            React.createElement("div", { className: "we-picker__subdivider", "aria-hidden": "true" }),
            renderAdvancedAdapterSection(ctx),
            renderAdvancedDiagSection(ctx),
          ),
        ),
      ),
    );
  }
  // ── 「扩展」页签：后续功能的**模块容器** ─────────────────────────────────────
  // 这一页刻意只放一张**注册表**：加一个功能 = 往 EXTENSION_MODULES 里加一项，页签本身
  // 不用改（"接下来的功能追加都以模块形式放在该 tab 下"是用户的明确口径，见 CHANGELOG）。
  // 注册表为空时页签照旧在、只画空态 —— 页签栏是稳定的，用户不会因为"现在还没有模块"
  // 就找不到这一页的入口。
  //
  // 独立子包的描述符住在各自的 src/<语义名>.js；留在主包的聊天吉祥物与渲染器同处本文件。
  // 取用一律走下面这个
  // **惰性**函数：顶层直接写 `const EXTENSION_MODULES = [SYMBOL]` 会踩两个坑 ——
  //   ① 内联后 prelude 求值期就要读兄弟模块的常量，模块顺序成了隐式契约；
  //   ② test/verify-scene-live.mjs 是**单独 import 本文件**、再喂 `globalThis` 的，
  //      顶层一引用别处的符号就当场 ReferenceError。
  // 写成函数后两个坑都没了：求值发生在"画这一页"的时候，那时兄弟模块早就内联好了。
  //
  // 模块形状（给未来加功能的自己）：
  //   { id, title, desc?, render? }
  //   · `id`    React key，稳定且唯一；
  //   · `title` / `desc` 取到的就是**译文**（描述符里写成 getter，见下）。写法上有个硬约束：
  //     **不能直接写成 `title: "…"`** —— 那在 test/verify-i18n.mjs 的判据 ① 里是
  //     "没进 weT(...) 的裸中文"；也不能写成顶层 `title: weT("…")`，那会在内联后的
  //     prelude 求值期撞 TDZ。既有写法是**getter**：
  //       get title() { return weT("点击效果与拖尾效果"); }
  //     这样 `weT(...)` 就落在字面量的最内层调用帧上，且取译文发生在渲染时（照抄
  //     packages/fx/src/ext-fx.js 的 FX_EXTENSION_MODULE 即可）—— 因此**本文件不再套一层
  //     weT**（套了就成了拿译文再查一次词表）。
  //   · `render(ctx)` 可选：给了就在这个模块的位置画它自己的控件；没给就只显示
  //     title + desc —— "功能还没做完"的模块可以先上架占位。
  //   · 模块**不得**自己写设置 / 发通知 / 持有状态：本文件是渲染器（契约见文件头），
  //     要动状态就把动作做成 src/client.js 的具名处理器、经 ctx 传进来。
  // 现有七项 —— 屏上顺序：聊天吉祥物 → 头像 → 鲸跃开机动画 → 点击拖尾 → 3D 视差 → 性能监控 → 助手回复气泡：
  //   一号 = 自定义会话头像（src/extensions/ext-avatar.js + src/extensions/avatar-layer.js，会话界面上的 DOM 补丁），
  //          **留在主包**，由 src/client.js 在模块作用域自登记；
  //   二号 = 鲸跃开机动画（packages/boot-animation）也是独立包，三号 = 点击效果与拖尾效果（packages/fx）、四号 = 3D 效果（packages/parallax）**各自
  //          是一个独立包** —— 三份 bundle 的求值顺序不保证，同一个工厂作用域里再也放不下
  //          一份"按数组顺序排好的清单"，于是"谁登记了什么"落在一张共享注册表上
  //          （src/extensions/extension-registry.js；跨包通道见 ADR-0014 S5.1 / S5.4）；
  //   性能监控、助手回复气泡与排在最上方的聊天吉祥物均留在主包，见各自描述符。
  // ⚠️ **顺序即屏上顺序**：跨包顺序**不能**靠数组序（bundle 求值顺序不是契约），改由描述符的
  //    `order` 声明（chat-mascot=0 / avatar=1 / boot-animation=1.5 / fx=2 / parallax=3 / perf=4 /
  //    assistant-bubble=4），排序 = (order, 注册序)。
  //    加新模块 = 在它自己的包或主包调 `weRegisterExtensionModule(id, descriptor)`，本页零改动。
  // 注册表为空时页签照旧在、只画下面那个空态（形状见 :230-252 的注释）。
  function extensionModules() {
    return weExtensionModules();
  }

  // 这一页自己不读 ctx 的任何字段：整包（sel + 具名 on* 处理器）转交给各模块的 render。
  // ⚠️ 判据口径：`const { … } = ctx;` 必须是函数体的**第一条语句**（前面连注释行都不许有），
  // 所以说明文字只能写在函数外面 —— 见 test/verify-scene-live.mjs 的『每个页签首行都从 ctx 解构』。
  function renderExtensionsTab(ctx) {
    const { onResetModule } = ctx;
    // ⚠️ 本页签**不**整块 gate：mascot-avatar 行只该藏它自己的头像模块（已在
    // renderAvatarIsland 里 gate），整页 gate 会连带隐藏 pet-link / fx / parallax
    // 这些**别的组件行**的模块（关一行却藏了整页，属于过度隐藏）。
    const modules = extensionModules();
    return React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-picker__section" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("扩展模块")),
        ),
        React.createElement("div", { className: "we-ext" },
          modules.length === 0
            ? React.createElement("div", { className: "we-picker__empty" },
                React.createElement("span", { className: "we-picker__empty-title" },
                  weT("还没有可用的扩展模块")),
                React.createElement("span", { className: "we-picker__hint" },
                  weT("后续新增的功能会以模块形式收在这里，每个模块自带它的控件")),
              )
            : modules.map((mod) => {
                // render 返回 null = 该模块被自身可见面 gate 掉（如 mascot-avatar 组件行停用）。
                // 此时整张模块卡都不画：标题和模块级 ↺ 也属于这个模块，不能留成空壳。
                const content = mod.render ? mod.render(ctx) : null;
                if (mod.render && content == null) return null;
                return React.createElement("div", {
                    key: mod.id, className: "we-ext__module",
                  },
                    React.createElement("div", { className: "we-ext__module-head" },
                      React.createElement("span", { className: "we-ext__module-title" }, mod.title),
                      moduleResetButton(mod.resetGroup, onResetModule),
                    ),
                    mod.desc ? React.createElement("span", { className: "we-picker__hint" }, mod.desc) : null,
                    content,
                  );
              }),
        ),
      ),
    );
  }

  // ── 「关于」页签：项目简介 / 仓库与 Star / 交流群二维码 / 贡献者致谢（压尾）──────
  // 内容全是静态文案 + 两张内联二维码（数据在 src/about-assets.js，构建期随 prelude
  // 内联）；**唯一的外部能力**是 `ctx.onReopenNotice`（「重新查看更新公告」按钮）。
  // 它不是"读面板状态"：状态写入与 emit 都发生在 client.js 那一侧（回调体内），本渲染器
  // 只读模块级真值 + 调一个交进来的回调 —— 这正是 test/verify-about.mjs 那条
  // "渲染器只读模块级状态（不自己发请求 / 不写设置 / 不发通知）"允许的形状。
  // 契约是**逐页签**的 —— verify-scene-live 要求每个 render*Tab 首行从 ctx 解构
  //（"要什么"写在签名处），所以这里显式解构出那一个回调。
  // 四段的**顺序**是用户的明确口径（致谢压尾），判据按首次出现下标比大小钉住。
  function renderAboutTab(ctx) {
    const { components, onReopenNotice } = ctx;
    // ── D3 可见面 gate（ADR-0013 D3①/D3③）：该组件行关掉 ⇒ **整块不渲染**（返回 null，
    // 界面不显示；配置项由调用方按同一判据隐藏）。判据：test/verify-component-visibility.mjs
    // 的"声明落点必须被 gate"双向对账。唯一实现在 src/client.js 的 weComponentVisible。
    if (!weComponentVisibleOf(components, 'about-notice')) return null;
    // star 数那一行（模块级：值 + 三态文案都在 client.js 的 starCountLabel 里；
    // 这里的"读"与 SliderRow 一类模块级助手同口径 —— 只读，不发请求）。
    const stars = starCountLabel();
    // 陈旧值的 tooltip（"没连上 GitHub"）：同样是模块级助手，渲染器只读。
    const starTitle = starCountTitle();
    // 两张码的参数表：图（路由 URL）/ 图题 / 替代文本 / 一句话说明。渲染一次 map 两遍，
    // 免得两段几乎一样的 createElement 各自演化（改一处忘一处正是这类页面最容易烂的地方）。
    const qrCards = [
      {
        key: "qq",
        title: weT("🐧 QQ 群 · DSHWE | LLM 赛博算命群"),
        // 图本体是随包 PNG（lib/about/），这里只给路径 —— apiUrl 补 BASE 前缀。
        src: apiUrl(ABOUT_QR_QQ_PATH),
        alt: weT("QQ 群二维码"),
        hint: weT("手机 QQ 扫码加入 · 群里见 👋"),
      },
      {
        key: "douyin",
        title: weT("🎵 抖音群 · dsh 交流群"),
        src: apiUrl(ABOUT_QR_DOUYIN_PATH),
        alt: weT("抖音群二维码"),
        hint: weT("抖音扫码加入 · 群号 252729465001"),
      },
    ];
    // 贡献者致谢逐条列出（名字 / 做了什么）——「谢谢」要能落到具体的人身上，
    // 一句笼统的"感谢所有贡献者"没有信息量。
    const credits = [
      weT("🧩 oneincase —— 内置 WebWallGL 实时渲染引擎与 media-bridge 媒体中间件的作者：场景 / 网页壁纸的实时渲染，以及 Windows / macOS / Linux 三平台的原生媒体链路，都建立在它们之上"),
      weT("🛠️ YV3507 —— 提交量最大的贡献者：从早期场景渲染器起步，到静态帧系列修复、液态玻璃令牌体系、实时帧链路与多轮大型重构，几乎每个里程碑都有他"),
      weT("🎨 yuxilao —— scene-gl 的 Linux 实时渲染管线（WebGL2 官方 shader 驱动）、轮换交接与 GPU 帧回填"),
      weT("🐟 Fish-under-sea —— 项目协作者：桌宠联动（pet-link / dsh-pet-dshwe）与一键安装引导、出厂预设与液态玻璃宿主适配，以及侧边栏与设置界面 UI/UX 全面重构"),
      weT("🍎 Jerry —— 在三平台原生支持落地之前，macOS 侧的适配与贡献路径由他维护"),
      weT("🌟 还有 SiriLee、libiwolve、0-007pro、jujubaoj646-star、xiahou001、wilianyichen、hecoococ、ShamSky88、Rekk0、Y1X1n 等贡献者，以及所有通过 issue 反馈与 PR 参与改进的朋友 —— 谢谢你们！"),
    ];
    return React.createElement(React.Fragment, null,
      // ── ① 项目简介 ──
      React.createElement("div", { className: "we-picker__section" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("📖 项目简介")),
        ),
        React.createElement("div", { className: "we-about__lead" },
          React.createElement("div", { className: "we-about__lead-title" }, weT("🖼️ 壁纸引擎 · 让 DSH 的背后动起来")),
          React.createElement("p", { className: "we-about__p" },
            weT("把 Wallpaper Engine 的壁纸搬到 DSH 界面后面：视频直接播放，场景（Scene）与网页（Web）壁纸由内置的 WebWallGL 引擎实时渲染，再配上一整套液态玻璃界面改造 —— 你桌面上那张会动的画，现在就在对话背后放着。🎬✨")),
          React.createElement("p", { className: "we-about__p" },
            weT("壁纸默认全部来自你自己的机器（本机库 / WE 工程目录 / 手动上传），插件不联网也能用；只有你主动添加图片 URL / Bing 每日一图时才会联网下载，不会上传你的任何文件。🔒")),
        ),
      ),
      // ── ② 仓库与 Star ──
      React.createElement("div", { className: "we-picker__section" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("⭐ 开源与支持")),
        ),
        React.createElement("p", { className: "we-about__p" },
          weT("项目以 MIT 协议开源、完全免费。如果它让你的 DSH 好看了一点点，去仓库点一颗 ⭐ 就是最直接的鼓励～")),
        React.createElement("div", { className: "we-about__star-row" },
          React.createElement("a", {
            className: "we-picker__btn we-picker__btn--primary we-about__star",
            href: ABOUT_REPO_URL,
            target: "_blank",
            rel: "noopener noreferrer",
            title: weT("在浏览器里打开项目仓库"),
          }, weT("⭐ 去 GitHub 点亮 Star")),
          // 实时 star 数：宿主代取（带缓存，见 packages/about-notice/lib/routes/github-stars.js）。
          // 取不到时**整行不消失**、改说"暂时取不到" —— 数字是点缀，按钮才是主操作。
          stars
            ? React.createElement("span", {
                className: "we-about__stars",
                title: starTitle,
              }, stars)
            : null,
        ),
        React.createElement("div", { className: "we-about__url-row" },
          React.createElement("span", { className: "we-picker__hint" }, weT("🔗 仓库地址（按钮打不开时可手动复制）：")),
          // 可选中、可整段复制的裸地址：桌面壳里外链能否唤起浏览器不由插件说了算，
          // 这条是给"点了没反应"的场景留的兜底（同字体集导出的"普通链接"口径）。
          React.createElement("code", { className: "we-about__url" }, ABOUT_REPO_URL),
        ),
        // 「重新查看本版更新公告」：公告的哨兵 `noticeSeen` 让它**一版只弹一次** ⇒ 不给一条
        // 重看路径的话，用户"想再看这版改了什么"就只能去改设置文件。
        // ⚠️ 只调回调（`ctx.onReopenNotice`）：状态写入与 emit 都在 client.js 那一侧 ——
        // 本渲染器因此保持"只读模块级状态"（判据见文件头那段说明）。
        // 与上面那枚 Star 按钮**同放一节**是有意的：它们是同一件事的两个面（公告配图下那行
        // 也是同一个求星入口，见 src/client.js 的 UpdateNotice）。
        React.createElement("button", {
          className: "we-picker__btn we-about__reopen", type: "button",
          onClick: () => { if (typeof onReopenNotice === "function") onReopenNotice(); },
          title: weT("再弹一次本版更新公告（含配图下方的求星入口）"),
        }, weT("重新查看本版更新公告")),
        React.createElement("p", { className: "we-about__p" },
          weT("想要新功能、遇到问题，或者想看看接下来要做什么，都欢迎来仓库提 Issue / PR —— 一起把它做得更好 🧰")),
      ),
      // ── ③ 交流群（两张二维码）──
      React.createElement("div", { className: "we-picker__section" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("💬 加入交流群")),
        ),
        React.createElement("p", { className: "we-about__p" },
          weT("卡住了、想吐槽、或者想第一时间拿到新版本，都欢迎来群里找我们 👋")),
        React.createElement("div", { className: "we-about__qr-row" },
          qrCards.map((c) => React.createElement("figure", { key: c.key, className: "we-about__qr" },
            React.createElement("figcaption", { className: "we-about__qr-title" }, c.title),
            React.createElement("img", {
              className: "we-about__qr-img",
              src: c.src,
              alt: c.alt,
              draggable: false,
            }),
            React.createElement("figcaption", { className: "we-about__qr-hint" }, c.hint),
          )),
        ),
      ),
      // ── ④ 贡献者致谢（**压尾**：讲清"这是什么、去哪支持、怎么找我们"，
      //    最后再把功劳簿摆出来。💌 那句收尾也并进这一段，页面结束在"谢谢"上。）──
      React.createElement("div", { className: "we-picker__section" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("🙏 贡献者致谢")),
        ),
        React.createElement("p", { className: "we-about__p" }, weT("这个插件是许多人一起做出来的成果，谢谢他们：❤️")),
        React.createElement("ul", { className: "we-about__credits" },
          credits.map((line, i) => React.createElement("li", { key: "credit-" + i, className: "we-about__credit" }, line)),
        ),
        React.createElement("p", { className: "we-about__p" }, weT("也谢谢上游 Wallpaper Engine 生态与 DSH 官方插件的作者们 —— 站在你们的肩膀上。🙇")),
        React.createElement("p", { className: "we-about__p we-about__foot" },
          weT("💌 感谢每一位使用者 —— 换上你喜欢的那张壁纸，这个插件就没白写。")),
      ),
    );
  }


  // ── 页签级重置（每个选项卡后面加重置，重置指定选项卡）──────────
  // 压在**每个页签内容的最末尾**，由 client.js 的渲染点在 renderActiveTab() 之后统一挂 ——
  // 六处渲染器各挂一遍必然漏一个，挂一处才是结构性的。
  // 走两步确认：整页设置量不小（外观页就有 60 个键）且不可撤销 ⇒ 与模块级 ↺ 分档
  // 无需确认。令牌按页签区分，因为 `armedConfirm` 是单值。
  function renderTabReset(ctx, tabId) {
    const { armedConfirm, onArmConfirm, onDisarmConfirm, onResetTab } = ctx;
    // 「关于」页签没有任何设置（纯静态文案）⇒ 不给它画一个点了没反应的按钮。
    if (tabId === "about") return null;
    const token = "tab:" + tabId;
    // ⚠️ 刻意**不用** `we-picker__section-label`：那是"设置分组卡"的类名，而本节的判据口径
    //（既有守卫按"末三张分组卡"取窗口）会被这一节顶掉 —— 3D 效果那一页就有三张分组卡，
    // 重置节排在它后面会挤走「背景」。它是**操作区**不是分组卡，用独立类名在语义上也更准。
    const cls = "we-picker__section-reset-label";
    return React.createElement("div", { className: "we-picker__section" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: cls }, weT("重置本页")),
      ),
      React.createElement("span", { className: "we-picker__hint" },
        weT("把这一页的设置恢复为默认值；其他页签与导入的图片不受影响。")),
      React.createElement("div", { className: "we-picker__row" },
        React.createElement("button", {
          className: "we-picker__btn",
          type: "button",
          disabled: armedConfirm === token,
          onClick: () => onArmConfirm(token),
        }, weT("重置本页")),
      ),
      renderConfirmRow(armedConfirm, token,
        weT("确定要把这一页的设置恢复为默认吗？此操作不可撤销。"),
        () => onResetTab(tabId), onDisarmConfirm),
    );
  }

  // ── 全局重置节（压在「系统」页签末尾）──────────────────────────────
  // 三档里的最高一档：**模块 < 页签 < 全局**。全局必须二次确认（不可撤销）。
  // 二次确认复用 client.js 既有的 `armConfirm` / `renderConfirmRow` 两步构件 ——
  // `selection.armedConfirm` 是单值 ⇒ 结构上同一时刻只有一个动作待确认。
  // ⚠️ 只重置**设置值**：导入的头像图 / 吉祥物立绘 / 字体集住各自的目录，删不删是另一件事
  //（文案必须把这一点说清，否则用户会以为"重置"连图一起删了）。
  function renderResetSection(ctx) {
    const { armedConfirm, onArmConfirm, onDisarmConfirm, onResetAll } = ctx;
    const token = "resetAll";
    return React.createElement("div", { className: "we-picker__section" },
      React.createElement("div", { className: "we-picker__section-head" },
        // 同 renderTabReset：操作区不用「设置分组卡」那个类名（它会被"末三张分组卡"那类
        // 位置口径的判据看见，挤掉真正的分组卡）。
        React.createElement("span", { className: "we-picker__section-reset-label" }, weT("重置")),
      ),
      React.createElement("span", { className: "we-picker__hint" },
        weT("把随预设导入导出的设置重置为通用默认值（不会重新套用新装时的作者预设）；壁纸选择、播放模式、电池策略、工坊下载设置等不随预设导入导出的项不受影响，导入的图片与字体集也不会改动。此操作不可撤销。")),
      React.createElement("div", { className: "we-picker__row" },
        React.createElement("button", {
          className: "we-picker__btn we-picker__btn--danger",
          type: "button",
          disabled: armedConfirm === token,
          onClick: () => onArmConfirm(token),
        }, weT("重置预设设置")),
      ),
      renderConfirmRow(armedConfirm, token,
        weT("确定要把随预设导入导出的设置重置为通用默认值吗？此操作不可撤销。"),
        onResetAll, onDisarmConfirm),
    );
  }

export {
  renderWallpaperTab, renderAppearanceTab, renderAudioTab, renderEffectsTab, renderAdvancedTab,
  renderExtensionsTab, renderAboutTab, renderResetSection, renderTabReset, CHAT_MASCOT_EXTENSION_MODULE,
  // 模块级 ↺ 的薄包装：域模块（-appearance / -effects / -mascot）的节头按工厂作用域自由名字引用它
  // （打包后同作用域）。导出它只为让**按文件 import 的守卫台架**能挂上真实现，
  // 不是新公共 API；bundle 侧无消费者（内联后同作用域）。
  moduleResetButton,
  // 通用分段 bar（外观四档 / 壁纸三档共用）：同上，导出只为守卫台架能给**真实现**。
  wePmxSubBar,
};

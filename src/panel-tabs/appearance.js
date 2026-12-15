/**
 * 「外观」页签的节渲染器（从 src/panel-tabs.js 按域拆出）：主题 / 细节 /
 * 侧边栏圆角 / 全局 UI 配色，含 sidebarCornerScene 一族。本节渲染器从 src/panel-tabs.js 按域搬出，函数体逐字未改。
 * ⚠️ P-C 之后第六节「全局字体」**不在本文件**：它住在 packages/fonts/src/appearance-font-section.js，
 *    由子包把渲染器登记进面板节注册表（src/extensions/extension-registry.js），节顺序见 src/panel-tabs.js。
 * 内联顺序见 scripts/build-client.mjs：本模块排在组装点之前（打包后同一工厂作用域）。
 */
  function renderAppearanceThemeSection(ctx) {
    const {
      onResetModule, sel, surface,
      onChatVeil,
      onChatBottomClip,
      onThemeMode,
      onGlassScheme,
      onGlassSettingsCardsClear, onGlassSettingsWindowClear,
      onToggleThinkingIndicator,
      onThinkingIndicatorMode, onThinkingIndicatorSize, onThinkingIndicatorPixelCrisp,
      onUploadThinkingGif, onResetThinkingGif,
    } = ctx;
    const isSidebar = surface === "sidebar";
    // 显示源优先读宿主快照（玻璃 = 注册的主题 id，浅/深 = 宿主偏好）：
    // 这样 DSH 外观被改、system 跟随系统翻转时，胶囊不用等设置回写就已经是对的；
    // 快照拿不到（低版本宿主）才退回设置值。
    const themeMode = (typeof glassThemeCurrentMode === "function" && glassThemeCurrentMode())
      || ((sel.themeMode === "light" || sel.themeMode === "dark") ? sel.themeMode : "glass");
    const betaGlassLocked = themeMode === "glass" && sel.glassInnerCornersBeta === true;
    const glassUnavailable = typeof glassComponentAvailable === "function" && !glassComponentAvailable();
    // 设置窗口逐面策略为「保留原生」时，新开关的两条 CSS 规则都不会匹配
    //（对话框没有 data-we-surface-runtime）⇒ 不画这一行，避免留下点了没反应的死开关。
    const settingsWindowNative = ((sel.glassSurfacePolicy || {})["settings-window"] || "auto") === "native";
    const canClearCards = typeof onGlassSettingsCardsClear === "function";
    const canClearWindow = typeof onGlassSettingsWindowClear === "function" && !settingsWindowNative;
    const chatVeilLocked = themeMode === "glass";
    // 玻璃明暗档从「液态玻璃与圆角 → 高级与兼容」提到主题模式卡内。三个取值（跟随外观 /
    // 深色 / 浅色）用开关表达不了 —— 旧预设缺键落 'auto' 时，开关的「关」会被读成 dark。
    // 宿主没有 theme 服务时整行不画：没有服务就没有 id 可切，画出来是个点了没反应的死控件。
    const glassScheme = (sel.glassScheme === "light" || sel.glassScheme === "auto") ? sel.glassScheme : "dark";
    const showGlassScheme = themeMode === "glass" && typeof onGlassScheme === "function"
      && (typeof glassThemeAvailable !== "function" || glassThemeAvailable());
    const showMode = !ctx.themePart || ctx.themePart === "mode";
    const showThinking = !ctx.themePart || ctx.themePart === "thinking";
    return React.createElement(React.Fragment, null,
    showMode && !isSidebar && !glassUnavailable && themeMode === "glass"
      && (canClearCards || canClearWindow)
      && React.createElement("div", { className: "we-picker__section", key: "clear-settings-cards" },
        canClearCards && switchRow(weT("透明设置卡片"), sel.glassSettingsCardsClear === true, onGlassSettingsCardsClear, {
          hint: weT("去掉设置分组卡片的底色，透出设置窗口的玻璃。"),
        }),
        canClearWindow && switchRow(weT("透明设置窗底色"), sel.glassSettingsWindowClear === true, onGlassSettingsWindowClear, {
          hint: weT("仅在壁纸引擎设置页去掉设置窗的底色与遮罩；雾化、折射与卡片底色仍按各自设置生效。壁纸较亮时文字对比度可能下降。"),
        }),
      ),
    // ── 卡 1：主题模式（Beta 玻璃态整卡红框打 × 封禁；普通玻璃态仅封禁对话区薄纱；参数原样保留）──
    showMode && React.createElement("div", {
      className: "we-picker__section we-theme-mode-card" + (betaGlassLocked ? " is-beta-card-locked" : ""),
      key: "theme-mode-section",
      "aria-disabled": betaGlassLocked ? "true" : undefined,
      title: betaGlassLocked ? weT("Beta 玻璃态已启用，请先在「Beta」关闭内圆角玻璃后再切换主题模式") : undefined,
    },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("主题模式")),
        betaGlassLocked
          ? React.createElement("span", { className: "we-beta-legacy-status" },
              React.createElement("span", { className: "we-lock-x", "aria-hidden": "true" }, "×"),
              weT("已由 Beta 接管"))
          : moduleResetButton("theme", onResetModule),
      ),
      typeof CelestialThemeCapsule === "function" && React.createElement(CelestialThemeCapsule, {
        mode: themeMode,
        compact: isSidebar,
        disabled: betaGlassLocked,
        onChange: betaGlassLocked ? () => {} : onThemeMode,
      }),
      // 玻璃明暗（跟随外观 / 深色 / 浅色）收进主题模式卡内的「高级」折叠。
      // 源需求（不建议用户主动搓浅色玻璃，亮壁纸上可读性差）保留 ⇒ 不做成主控件；
      // 但旧配置迁移 / 旧预设会落 auto，用户得能看见当前档、也能改回来 ⇒ 给折叠 + 一句警示。
      showGlassScheme && React.createElement("details", { className: "we-picker__adv-fold", key: "glass-scheme-fold" },
        React.createElement("summary", null, weT("高级")),
        React.createElement("div", { className: "we-picker__adv-fold-body" },
          React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
            ctlText(weT("玻璃明暗"), weT("浅色玻璃很难处理可读性，不建议改用除非你知道自己在干什么")),
            React.createElement("div", { className: "we-picker__seg" },
              [["auto", weT("跟随外观")], ["dark", weT("深色")], ["light", weT("浅色")]].map(([id, label]) =>
                React.createElement("button", {
                  key: id,
                  type: "button",
                  className: "we-picker__btn we-picker__rate" + (glassScheme === id ? " we-picker__rate--active" : ""),
                  "aria-pressed": glassScheme === id ? "true" : "false",
                  onClick: () => onGlassScheme(id),
                }, label)),
            ),
          ),
        ),
      ),
      glassUnavailable && React.createElement("div", { className: "we-picker__hint", key: "glass-row-off" },
        weT("玻璃子包未启用，玻璃主题不可用；当前按宿主浅色 / 深色偏好显示。")),
      typeof SliderRow === "function" && SliderRow(
        weT("对话区薄纱"), 0, 90, 5, sel.chatVeil,
        chatVeilLocked ? () => {} : onChatVeil,
        "%", "chat-veil", {
          disabled: chatVeilLocked,
          disabledReason: chatVeilLocked
            ? weT("玻璃模式下不生效（参数已保留，切回浅色 / 深色自动恢复）")
            : "",
          tooltip: weT("给对话区（含正文）铺一层主题底色的薄纱，壁纸只透出一部分：调高更清楚、颜色更均；0 = 完全透出壁纸（现状）。参考 Prismux 的做法——常驻一层可调的纱，比给文字加描边均匀，也不会出现整块突变的边缘。"),
        },
      ),
    ),
    // 对话正文底部裁切（#541）：与主题模式/玻璃门无关——只要壁纸开启就生效；单独成卡，
    // 不放在会随 Beta 锁定而带红框的主题模式卡里，避免开关被误读成随主题失效。
    showMode && React.createElement("div", { className: "we-picker__section", key: "chat-bottom-clip-section" },
      switchRow(weT("对话底部裁切"), sel.chatBottomClip !== false, onChatBottomClip, {
        hint: weT("壁纸开启时，滚动正文在输入框上方截断"),
        tooltip: weT("开启（默认）：把对话正文的底边裁到输入框顶沿，历史消息不会盖住输入卡与底栏。关闭：不做底部裁切，正文可能滚到输入框背后显示。"),
      }),
    ),
    // ── 卡 2：思考态动图（1:1 Prismux ThinkingIndicatorCard）──
    showThinking && typeof ThinkingIndicatorCard === "function" && React.createElement(ThinkingIndicatorCard, {
      sel,
      compact: isSidebar,
      onToggleThinkingIndicator,
      onThinkingIndicatorMode,
      onThinkingIndicatorSize,
      onThinkingIndicatorPixelCrisp,
      onUploadThinkingGif,
      onResetThinkingGif,
    }),
    );
  }

  /**
   * Beta 实验室子分区（严格 1:1 Prismux 卡片顺序）：
   *   1) 玻璃圆角态（Beta）主开关；
   *   2) 全局玻璃预设（关闭 / 轻透 / 均衡 / 全透 / 自定义 + 底图压暗 / 保真下限 / 强调色 / 玻璃底色）；
   *   3) 六大主题基底（严格门控在 Beta 内圆角玻璃开启后才可启用）；
   *   4) 工作台分区独立玻璃（窗口外框 / 右侧功能边栏 / 更多工作台分区 + 全部跟随全局）；
   *   5) 设置页下额外收纳实验性透镜折射与追光入口。
   */
  function renderAppearanceBetaSection(ctx, betaZonesCard) {
    const {
      sel, surface,
      onGlassInnerCornersBeta, onGlassBetaStatusDock, onGlassThemeBase,
      onGlassAlpha, onBlur, onGlassSheenStrength, onGlassFidelity, onBorder,
      onAccent, onGlassColor, onGlassDarkSeparate,
      onGlassOptics, onGlassGlareShape, onGlassGlareScale, onGlassGlareBrightness,
    } = ctx;
    const isSidebar = surface === "sidebar";
    const betaOn = sel.glassInnerCornersBeta === true;
    const baseId = typeof sel.glassThemeBase === "string" && sel.glassThemeBase ? sel.glassThemeBase : "pure";
    const activeBase = (typeof WE_THEME_BASES !== "undefined" && WE_THEME_BASES.find((b) => b.id === baseId))
      || (typeof WE_THEME_BASES !== "undefined" ? WE_THEME_BASES[0] : { id: "pure", label: weT("纯净官方"), note: "" });
    const opticsBlocked = ctx.opticsMode === "software";
    const opticsEnabled = ctx.opticsEnabled ?? (sel.glassOptics === true);
    const glassPair = typeof panelGlassPair === "function"
      ? panelGlassPair(sel)
      : { light: sel.glassColor || "#ffffff", dark: sel.glassColorDark || "#0d1524" };
    const gAlpha = Number(sel.glassAlpha) || 0;
    const gBlur = Number(sel.blur) || 0;
    const betaPresetModes = [
      { id: "off", label: weT("关闭"), alpha: 0, blur: 0, sheen: 0 },
      { id: "light", label: weT("轻透"), alpha: 35, blur: 18, sheen: 60 },
      { id: "balanced", label: weT("均衡"), alpha: 52, blur: 18, sheen: 80 },
      { id: "clear", label: weT("全透"), alpha: 88, blur: 8, sheen: 40 },
      { id: "custom", label: weT("自定义") },
    ];
    let activePresetId = "custom";
    if (gAlpha === 0 && gBlur === 0) activePresetId = "off";
    else if (gAlpha === 35 && gBlur === 18) activePresetId = "light";
    else if (gAlpha === 52 && gBlur === 18) activePresetId = "balanced";
    else if (gAlpha === 88 && gBlur === 8) activePresetId = "clear";
    const applyBetaPreset = (p) => {
      if (!betaOn) return;
      if (p.id === "custom") {
        if (activePresetId !== "custom") {
          if (typeof onGlassAlpha === "function") onGlassAlpha(50, false);
          if (typeof onBlur === "function") onBlur(14, false);
        }
        return;
      }
      if (typeof onGlassAlpha === "function") onGlassAlpha(p.alpha, false);
      if (typeof onBlur === "function") onBlur(p.blur, false);
      if (typeof onGlassSheenStrength === "function") onGlassSheenStrength(p.sheen, false);
    };
    const accentPresets = typeof ACCENT_PRESETS !== "undefined" ? ACCENT_PRESETS : [];
    const glassPresetsColors = typeof GLASS_COLOR_PRESETS !== "undefined" ? GLASS_COLOR_PRESETS : [];
    const glassSep = sel.glassDarkSeparate === true;
    const effAccent = sel.accent || "#4f8cff";

    return React.createElement(React.Fragment, null,
      // ── Beta 卡 1：Prismux 单层挖孔内圆角玻璃主控 ──
      React.createElement("div", { className: "we-picker__section we-beta-card", key: "beta-inner-corners-section" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" },
            weT("玻璃圆角态"),
            React.createElement("span", { className: "we-beta-pill" }, "Beta"),
          ),
          React.createElement("span", { className: "we-pmx-status-pill" + (betaOn ? " is-on" : "") },
            betaOn ? weT("已启用 · 单层挖孔") : weT("未启用")),
        ),
        switchRow(
          weT("启用 Prismux 内圆角玻璃（Beta）"),
          betaOn,
          (e) => typeof onGlassInnerCornersBeta === "function" && onGlassInnerCornersBeta(e),
          {
            key: "glass-inner-corners-beta",
            hint: weT("全视口单层 SVG mask 挖孔架构，居中 14px 内圆角画窗与 1px 连续外框，零拼接色差"),
            tooltip: weT("Beta 实验功能：开启后主内容区与对话画布切换为 Prismux 单层连续挖孔内圆角玻璃；关闭即恢复默认形态。"),
          },
        ),
        betaOn && switchRow(
          weT("底栏状态数据纳入玻璃"),
          sel.glassBetaStatusDock !== false,
          (e) => typeof onGlassBetaStatusDock === "function" && onGlassBetaStatusDock(e),
          {
            key: "glass-beta-status-dock",
            hint: weT("将输入框下方的轮次、速率与上下文占用条纳入 Beta 底部连续玻璃外框（开启 Beta 时默认开）"),
          },
        ),
      ),
      // ── Beta 卡 2：全局玻璃预设（1:1 对标 Prismux：5 档预设 + 底图压暗 + 保真下限 + 强调色 + 玻璃底色）──
      React.createElement("div", {
        className: "we-picker__section we-beta-card" + (betaOn ? "" : " is-locked"),
        key: "beta-global-glass-section",
      },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" },
            weT("全局玻璃预设"),
            React.createElement("span", { className: "we-beta-pill" }, "Beta"),
          ),
          betaOn
            ? React.createElement("span", { className: "we-section-head-meta" }, weT("实时生效"))
            : React.createElement("span", { className: "we-pmx-status-pill" }, weT("需先开启内圆角")),
        ),
        !betaOn
          ? React.createElement("div", { className: "we-beta-gate-banner", role: "note" },
              weT("开启上方「启用 Prismux 内圆角玻璃（Beta）」后解锁新版全局玻璃预设与分区设置。"))
          : React.createElement(React.Fragment, null,
              React.createElement("div", { className: "we-beta-preset-seg", role: "group", "aria-label": weT("全局玻璃预设") },
                betaPresetModes.map((p) => React.createElement("button", {
                  key: p.id,
                  type: "button",
                  className: "we-beta-preset-btn" + (activePresetId === p.id ? " is-active" : ""),
                  "aria-pressed": activePresetId === p.id ? "true" : "false",
                  onClick: () => applyBetaPreset(p),
                }, p.label)),
              ),
              activePresetId === "custom" && React.createElement("div", { className: "we-beta-custom-sliders" },
                typeof onGlassAlpha === "function" && SliderRow(weT("玻璃透明度"), 0, 100, 5, sel.glassAlpha, onGlassAlpha, "%", "beta-glass-alpha"),
                typeof onBlur === "function" && SliderRow(weT("雾化"), 0, 60, 1, sel.blur, onBlur, "px", "beta-glass-blur"),
                typeof onGlassSheenStrength === "function" && SliderRow(weT("镜面高光"), 0, 100, 5, sel.glassSheenStrength, onGlassSheenStrength, "%", "beta-glass-sheen"),
                typeof onBorder === "function" && SliderRow(weT("边框"), 0, 90, 5, Math.round((Number(sel.border) || 0) * 100), onBorder, "%", "beta-glass-border"),
              ),
              typeof onGlassFidelity === "function" && SliderRow(weT("保真下限"), 0, 100, 5, sel.glassFidelity, onGlassFidelity, "%", "beta-fidelity"),
              typeof onAccent === "function" && React.createElement("div", { className: "we-beta-color-row", key: "beta-accent-row" },
                React.createElement("span", { className: "we-picker__ctl-label" }, weT("强调色")),
                React.createElement("div", { className: "we-beta-color-controls" },
                  React.createElement("button", {
                    type: "button",
                    className: "we-picker__btn we-beta-sep-btn" + (effAccent.toLowerCase() === "#4f8cff" ? " is-active" : ""),
                    onClick: () => onAccent("#4f8cff", false),
                    title: weT("恢复系统默认强调色"),
                  }, weT("跟随系统")),
                  typeof WeColorPopoverPill === "function" && React.createElement(WeColorPopoverPill, {
                    value: effAccent,
                    displayColor: effAccent,
                    label: weT("强调色"),
                    presets: accentPresets,
                    onPick: (hex, live) => onAccent(hex, live),
                    onReset: () => onAccent("#4f8cff", false),
                  }),
                ),
              ),
              typeof onGlassColor === "function" && (() => {
                const glassColorLocked = betaOn && baseId !== "pure";
                return React.createElement("div", {
                  className: "we-beta-color-row" + (glassColorLocked ? " is-base-locked" : ""),
                  key: "beta-glass-color-row",
                  "aria-disabled": glassColorLocked ? "true" : undefined,
                  title: glassColorLocked ? weT("启用主题基底时玻璃底色由基底接管，切回「纯净官方」即可恢复自定义") : undefined,
                },
                  React.createElement("span", { className: "we-beta-color-label-wrap" },
                    glassColorLocked && React.createElement("span", { className: "we-lock-x", "aria-hidden": "true" }, "×"),
                    React.createElement("span", { className: "we-picker__ctl-label" }, weT("玻璃底色")),
                    glassColorLocked && React.createElement("span", { className: "we-beta-lock-badge" }, weT("已由主题基底接管")),
                  ),
                  React.createElement("div", { className: "we-beta-color-controls" },
                    typeof onGlassDarkSeparate === "function" && React.createElement("button", {
                      type: "button",
                      className: "we-picker__btn we-beta-sep-btn" + (glassSep ? " is-active" : ""),
                      "aria-pressed": glassSep ? "true" : "false",
                      disabled: glassColorLocked,
                      onClick: () => !glassColorLocked && onGlassDarkSeparate(!glassSep),
                      title: weT("开启后浅色与深色分别保存玻璃底色"),
                    }, weT("深色单独")),
                    typeof WeColorPopoverPill === "function" && React.createElement(WeColorPopoverPill, {
                      value: glassPair.light,
                      displayColor: glassPair.light || "#0d1524",
                      label: weT("玻璃底色"),
                      presets: glassPresetsColors,
                      disabled: glassColorLocked,
                      onPick: (hex, live) => !glassColorLocked && onGlassColor("light", hex, live),
                      onReset: () => !glassColorLocked && onGlassColor("light", "#ffffff", false),
                    }),
                    glassSep && typeof WeColorPopoverPill === "function" && React.createElement(WeColorPopoverPill, {
                      value: glassPair.dark,
                      displayColor: glassPair.dark || "#0d1524",
                      label: weT("玻璃颜色 · 深色"),
                      presets: glassPresetsColors,
                      disabled: glassColorLocked,
                      onPick: (hex, live) => !glassColorLocked && onGlassColor("dark", hex, live),
                      onReset: () => !glassColorLocked && onGlassColor("dark", "#0d1524", false),
                    }),
                  ),
                );
              })(),
            ),
      ),
      // ── Beta 卡 3：六大主题基底（严格受 Beta 内圆角玻璃门控，紧跟全局玻璃预设）──
      typeof WE_THEME_BASES !== "undefined" && React.createElement("div", {
        className: "we-picker__section we-beta-card" + (betaOn ? "" : " is-locked"),
        key: "theme-base-section",
      },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" },
            weT("主题基底"),
            React.createElement("span", { className: "we-beta-pill" }, "Beta"),
          ),
          React.createElement("span", { className: "we-pmx-status-pill" + (betaOn && baseId !== "pure" ? " is-on" : "") },
            betaOn ? weT("{name} · 已启用", { name: activeBase.label }) : weT("需先开启内圆角")),
        ),
        !betaOn
          ? React.createElement("div", { className: "we-beta-gate-banner", role: "note" },
              weT("主题基底依赖 Prismux 单层挖孔内圆角玻璃，请先开启上方「启用 Prismux 内圆角玻璃（Beta）」后再启用。"))
          : React.createElement(React.Fragment, null,
              React.createElement("div", { className: "we-theme-base-note" },
                weT("Beta 玻璃模式下实时生效 · {note}", { note: activeBase.note })),
              React.createElement("div", { className: "we-theme-base-grid" + (isSidebar ? " is-compact" : "") },
                WE_THEME_BASES.map((b) => {
                  const on = baseId === b.id;
                  return React.createElement("button", {
                    key: b.id,
                    type: "button",
                    className: "we-theme-base-pill" + (on ? " on" : ""),
                    "aria-pressed": on ? "true" : "false",
                    onClick: () => typeof onGlassThemeBase === "function" && onGlassThemeBase(b.id),
                  },
                    React.createElement("span", { className: "we-theme-base-swatch", "data-base": b.id, "aria-hidden": "true" }),
                    React.createElement("span", { className: "we-theme-base-label" }, b.label),
                    React.createElement("span", { className: "we-theme-base-dot", "aria-hidden": "true" }),
                  );
                }),
              ),
            ),
      ),
      // ── Beta 卡 4：工作台分区独立玻璃（紧跟主题基底，1:1 Prismux 排序）──
      betaZonesCard || null,
      // ── Beta 卡 5：实验性光学（仅设置页）──
      !isSidebar && typeof onGlassOptics === "function" && React.createElement("div", { className: "we-picker__section we-beta-card", key: "beta-optics-section" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" },
            weT("透镜折射与追光"),
            React.createElement("span", { className: "we-beta-pill" }, "Beta"),
          ),
        ),
        switchRow(weT("透镜折射与追光（实验）"), opticsEnabled, onGlassOptics, {
          key: "beta-glass-optics",
          disabled: opticsBlocked,
          hint: opticsBlocked
            ? weT("当前使用软件渲染，无法开启折射与追光。")
            : weT("增强圆角折射、薄边高光与鼠标追光；会增加渲染开销，卡顿时可关闭。"),
        }),
        // 追光形态 / 大小 / 亮度。只在总开关打开时出现，默认值与接线前一致。
        opticsEnabled && React.createElement(React.Fragment, null,
          React.createElement("label", { className: "we-picker__ctl", key: "beta-glare-shape" },
            React.createElement("span", null, weT("追光形状")),
            React.createElement("select", {
              className: "we-picker__select",
              value: sel.glassGlareShape || "wide",
              onChange: (e) => typeof onGlassGlareShape === "function" && onGlassGlareShape(e.target.value),
            },
              React.createElement("option", { value: "wide" }, weT("横向椭圆")),
              React.createElement("option", { value: "circle" }, weT("正圆")),
              React.createElement("option", { value: "tall" }, weT("竖向椭圆")),
            ),
          ),
          typeof onGlassGlareScale === "function" && SliderRow(weT("追光大小"), 40, 200, 10, sel.glassGlareScale ?? 100, onGlassGlareScale, "%", "beta-glare-scale"),
          typeof onGlassGlareBrightness === "function" && SliderRow(weT("追光亮度"), 0, 100, 5, sel.glassGlareBrightness ?? 100, onGlassGlareBrightness, "%", "beta-glare-brightness", {
            tooltip: weT("设为 0% 时光圈不再出现，同时停止更新追光坐标（几乎不产生额外开销）。"),
          }),
        ),
      ),
    );
  }

  function renderAppearanceDetailSection(ctx) {
    const { onBorder, onResetModule, sel, detailOpen, onToggleDetailSection, onMarketStickyClip, onMarketStickyFade, tabbedAppearance } = ctx;
    const open = tabbedAppearance === true || detailOpen === true;
    return React.createElement(React.Fragment, null,
    React.createElement("div", { className: "we-picker__section" },
      tabbedAppearance === true
        ? React.createElement("div", { className: "we-picker__section-head" },
            React.createElement("span", { className: "we-picker__section-label" }, weT("边框与细节")),
            moduleResetButton("detail", onResetModule),
          )
        : sectionHead(weT("细节"), open, onToggleDetailSection, moduleResetButton("detail", onResetModule)),
      open && SliderRow(weT("边框"), 0, 90, 5, Math.round(sel.border * 100), onBorder, "%", "border-emphasis", {
        tooltip: weT("提高边框 / 分割线的对比度（浅色与深色主题通用）"),
      }),
      open && React.createElement("details", { className: "we-picker__adv-fold", key: "detail-sticky-fold" },
        React.createElement("summary", null, weT("市场吸顶条裁切")),
        React.createElement("div", { className: "we-picker__adv-fold-body" },
          switchRow(weT("市场吸顶条裁掉下层内容"), sel.marketStickyClip !== false, onMarketStickyClip, {
            key: "market-sticky-clip",
            hint: weT("吸顶的搜索/分类条下面不再透出卡片（仅玻璃 UI 开启时生效）"),
            tooltip: weT("打开（默认）：插件市场里吸顶的搜索框与分类条保持半透明，但它下面滚过的卡片墙会在吸顶线下沿被裁掉（渐隐消失）—— 卡片文字不再压在半透明的搜索框上；关闭：恢复原样。只在玻璃 UI 开启时生效（原生主题下不裁切）。"),
          }),
          sel.marketStickyClip !== false && SliderRow(weT("市场吸顶条·渐隐宽度"), 0, 60, 1,
            sel.marketStickyFade, onMarketStickyFade, "px", "market-sticky-fade", {
            tooltip: weT("切口上方多少像素内淡出 —— 0 = 硬切口（一条直边），26 左右像溶进壁纸；调太大则吸顶条下面会空出一片"),
          }),
        ),
      ),
    ),
    );
  }

  // ── 「侧边栏圆角」示意图：三栏与真实 AppFrame 同构（左栏 / 对话列 / 右栏），
  //    两侧矩形的 border-radius 由**状态直接推出来**（与 glass-css.js 的应用面同一套键），
  //    8 个角热点浮在四个角上，点一下切圆角 / 直角；曲率选择器放在两侧矩形的中心。
  //    ⚠️ 设置窗与侧栏面板**同一套**（同一张图、同一套键），不为窄壳另做一套控件。
  function sidebarCornerScene(sel, onSidebarCornerRadius, onSidebarCornerSquare) {
    const radiusLabels = { native: weT("跟随原生"), 6: weT("小 6px"), 12: weT("中 12px"), 20: weT("大 20px") };
    const cornerOrder = ["tl", "tr", "br", "bl"];
    const cornerLabels = { tl: weT("左上"), tr: weT("右上"), br: weT("右下"), bl: weT("左下") };
    const sideLabels = { left: weT("左侧栏"), right: weT("右侧栏") };
    const radiusOf = (side) => sel[side + "SidebarCornerRadius"] || "native";
    const squareOf = (side, corner) => sel[side + "SidebarSquare" + corner.toUpperCase()] === true;
    const nativeOf = (side) => radiusOf(side) === "native";
    // 统一档 = 整个矩形的圆角；某一角「直角」= 该角单独压成 0。
    // 顺序即 border-radius 的 左上 / 右上 / 右下 / 左下 —— 与用户看到的形状同构。
    const radiusCss = (side) => {
      const base = radiusOf(side) === "native" ? 0 : Number(radiusOf(side));
      return cornerOrder.map((corner) => `${squareOf(side, corner) ? 0 : base}px`).join(" ");
    };
    const sideNode = (side) => React.createElement("div", {
      className: "we-corner-scene__side we-corner-scene__side--" + side,
      style: { borderRadius: radiusCss(side) },
    },
      cornerOrder.map((corner) => {
        // 「跟随原生」= 一个属性都不挂 ⇒ 视觉上四角本来就是方的，热点也一并禁用。
        const square = nativeOf(side) || squareOf(side, corner);
        const state = weT(square ? "直角" : "圆角");
        const label = weT("{side}{corner}：{state}", {
          side: sideLabels[side], corner: cornerLabels[corner], state,
        });
        return React.createElement("button", {
          key: corner,
          type: "button",
          className: "we-corner-scene__hit we-corner-scene__hit--" + corner + (square ? " is-square" : " is-round"),
          // 这一角真实生效的圆角：直角 / 原生 ⇒ 0；圆角 ⇒ 曲率本身（角热点自己画出这段弧）。
          style: { "--we-corner-r": `${square ? 0 : Math.min(20, Number(radiusOf(side)) || 0)}px` },
          disabled: nativeOf(side),
          "aria-pressed": square ? "false" : "true",
          "aria-label": label,
          title: label,
          onClick: () => onSidebarCornerSquare(side, corner, !square),
        });
      }),
      React.createElement("div", { className: "we-corner-scene__radius" },
        React.createElement("span", { className: "we-corner-scene__radius-label" }, sideLabels[side]),
        // 曲率下拉用 <details>/<summary>：原生 <select> 的箭头画在控件内部，窄宽度下会被
        // 中文标签盖住，而且没法做「收起指右 → 展开转下」的过渡。这里用同一套菜单约定，
        // 文本省略 + 箭头 flex:none，宽度再窄也不会压住箭头。
        React.createElement("details", { className: "we-corner-scene__menu" },
          React.createElement("summary", {
            className: "we-corner-scene__select",
            "aria-label": weT("{side}统一圆角 {value}", { side: sideLabels[side], value: radiusLabels[radiusOf(side)] }),
          },
            React.createElement("span", { className: "we-corner-scene__select-text" }, radiusLabels[radiusOf(side)]),
            React.createElement("span", { className: "we-corner-scene__caret", "aria-hidden": "true" }),
          ),
          React.createElement("div", { className: "we-corner-scene__options" },
            SIDEBAR_CORNER_RADIUS_VALUES.map((value) => React.createElement("button", {
              key: value,
              type: "button",
              className: "we-corner-scene__option" + (radiusOf(side) === value ? " is-active" : ""),
              "aria-pressed": radiusOf(side) === value ? "true" : "false",
              onClick: (e) => {
                onSidebarCornerRadius(side, value);
                const details = e.currentTarget.closest("details");
                if (details) details.open = false;
              },
            }, radiusLabels[value])),
          ),
        ),
      ),
    );
    return React.createElement("div", { className: "we-corner-scene" },
      sideNode("left"),
      React.createElement("div", { className: "we-corner-scene__center", "aria-hidden": "true" }),
      sideNode("right"),
    );
  }

  function renderAppearanceSidebarCornersSection(ctx) {
    const { onResetModule, onSidebarCornerRadius, onSidebarCornerSquare, sel, cornersOpen, onToggleCornersSection, tabbedAppearance } = ctx;
    const open = tabbedAppearance === true || cornersOpen === true;
    const anyNative = ["left", "right"].some((side) => (sel[side + "SidebarCornerRadius"] || "native") === "native");
    const body = open && React.createElement(React.Fragment, null,
      sidebarCornerScene(sel, onSidebarCornerRadius, onSidebarCornerSquare),
      anyNative && React.createElement("p", { className: "we-corner-scene__hint" },
        weT("统一圆角选「跟随原生」时四角都是方的；想单独改某一角，先选 6 / 12 / 20px 的曲率。")),
    );
    return React.createElement(React.Fragment, null,
      React.createElement("div", {
        className: "we-picker__section",
      },
        tabbedAppearance === true
          ? React.createElement("div", { className: "we-picker__section-head" },
              React.createElement("span", { className: "we-picker__section-label" }, weT("侧边栏圆角")),
              moduleResetButton("corners", onResetModule),
            )
          : sectionHead(weT("侧边栏圆角"), open, onToggleCornersSection, moduleResetButton("corners", onResetModule)),
        body,
      ),
    );
  }

  // ── 「全局 UI 配色」节：配色成为独立大项 + 五处"蓝色元素"可单独调 ──
  //    结构按用户原话：「做成 <全局 UI 配色> 下挂 <全局配色> 和 <UI 配色自定义>」——
  //      · **全局配色**（accent，原住「主题」节）＝ "用于直接调整全部"；
  //      · **UI 配色自定义**（开关，**默认关**，与 fontCustom 同形）＝ 开启后下面五项各自可调，
  //        此时「全局配色」整行**禁用**（「开启后<全局配色>禁用，采用<UI配色自定义>」）。
  //    ⚠️ 五项的空值语义 = **跟随「全局配色」**（effects.js 里 `selection[k] || accent`）⇒
  //       开启那一刻观感零变化，随后逐项微调；不是"清空成宿主原生"。
  //    ⚠️ 折叠门与字体节同形（`uiColorOpen`，默认收起，两档各记各的 localStorage 键）。
  //    令牌与宿主消费者的实证见 `src/styles.js` 的同名段与 `lib/settings-schema.js` 的 DEFAULTS 注释。
  function renderAppearanceUiColorSection(ctx) {
    const { onAccent, onCaretColor, onResetModule, onToggleUiColorCustom, onUiColorElement, sel, uiColorOpen, onToggleUiColorSection, tabbedAppearance } = ctx;
    const open = tabbedAppearance === true || uiColorOpen === true;
    const custom = sel.uiColorCustom === true;
    // 五个元素行：id 与 settings 键一一对应；文案与 tooltip 写明它**具体是哪一处** ——
    // 用户是按截图点名的，标签必须让他能对上号（"发送键"而不是"主按钮"）。
    const rows = [
      { key: "uiColorSend", label: weT("发送键"), hint: weT("输入框右侧那个圆形箭头按钮（它的箭头固定白色，建议选中间调）") },
      { key: "uiColorLink", label: weT("链接文字"), hint: weT("会话与面板里的链接、强调文字") },
      { key: "uiColorFileIcon", label: weT("文件图标"), hint: weT("交付物卡片里 `</>` 那个文件图标（与链接共用令牌，这里单独覆盖）") },
      { key: "uiColorTab", label: weT("页签 / 焦点环"), hint: weT("会话的「对话 / 轨迹」页签与下划线；焦点环与状态点同源，一并跟色") },
      { key: "uiColorDeepDiving", label: weT("深度求索状态"), hint: weT("「深度求索中，用时 …」那行文字与它的微光") }
    ];
    // 「跟随配色」按钮：清空该项 ⇒ 回到 accent（与光标那行的「自动」同形，未覆盖时柔和置灰）。
    const followSwatch = (key) => React.createElement("button", {
      key: "follow",
      className: "we-picker__swatch we-picker__swatch--auto" + (sel[key] === "" ? " we-picker__swatch--active" : ""),
      type: "button",
      disabled: sel[key] === "",
      title: weT("跟随「全局配色」"),
      onClick: () => onUiColorElement(key, ""), "aria-label": weT("跟随全局配色"),
    }, weT("跟随"));
    const tabbed = tabbedAppearance === true;
    const effAccent = sel.accent || "#4f8cff";
    const effSend = ((tabbed || custom) && sel.uiColorSend) || effAccent;
    const effLink = ((tabbed || custom) && sel.uiColorLink) || effAccent;
    const effFileIcon = ((tabbed || custom) && sel.uiColorFileIcon) || effAccent;
    const effTab = ((tabbed || custom) && sel.uiColorTab) || effAccent;
    const effDeepDiving = ((tabbed || custom) && sel.uiColorDeepDiving) || effAccent;
    const effCaret = sel.caretColor || effAccent;
    const pickElementColor = (key, hex, live) => {
      if (tabbed && hex && !sel.uiColorCustom && typeof onToggleUiColorCustom === "function") {
        onToggleUiColorCustom(true);
      }
      onUiColorElement(key, hex, live);
    };
    return React.createElement(React.Fragment, null,
    React.createElement("div", { className: "we-picker__section we-uicolor-card" },
      tabbed
        ? React.createElement("div", { className: "we-picker__section-head" },
            React.createElement("span", { className: "we-picker__section-label" }, weT("全局 UI 配色")),
            moduleResetButton("uiColor", onResetModule),
          )
        : sectionHead(weT("全局 UI 配色"), open, onToggleUiColorSection, moduleResetButton("uiColor", onResetModule)),
      open && React.createElement(React.Fragment, null,
        // ── 实时 UI 配色预览盒（6 项元素 + 光标所见即所得）──
        tabbed && React.createElement("div", { className: "we-uicolor-preview", key: "ui-color-preview" },
          React.createElement("div", { className: "we-uicolor-preview-bar" },
            React.createElement("span", { className: "we-uicolor-preview-eyebrow" }, weT("UI 配色实时预览")),
            React.createElement("div", { className: "we-uicolor-preview-tabs" },
              React.createElement("span", {
                className: "we-uicolor-preview-tab is-active",
                style: { color: effTab, borderBottomColor: effTab },
              }, weT("对话")),
              React.createElement("span", { className: "we-uicolor-preview-tab" }, weT("轨迹")),
            ),
          ),
          React.createElement("div", { className: "we-uicolor-preview-body" },
            React.createElement("div", { className: "we-uicolor-preview-think", style: { color: effDeepDiving } },
              "● ", weT("深度求索中，用时 6 秒…")),
            React.createElement("div", { className: "we-uicolor-preview-line" },
              React.createElement("span", { className: "we-uicolor-preview-link", style: { color: effLink } }, weT("查看变更详情")),
              React.createElement("span", { className: "we-uicolor-preview-file" },
                React.createElement("span", { className: "we-uicolor-preview-file-ic", style: { color: effFileIcon } }, "</>"),
                " glass-layer.js",
              ),
            ),
            React.createElement("div", { className: "we-uicolor-preview-composer" },
              React.createElement("span", { className: "we-uicolor-preview-input" },
                weT("输入消息"),
                React.createElement("span", { className: "we-uicolor-preview-caret", style: { background: effCaret }, "aria-hidden": "true" }),
              ),
              React.createElement("span", {
                className: "we-uicolor-preview-send",
                style: { background: effSend },
                "aria-hidden": "true",
              }, "↑"),
            ),
          ),
        ),
        // ── 分段模式：合并为单一无分割线列表（清除光标颜色与发送键之间及各行无意义分割线）──
        tabbed
          ? React.createElement("div", { className: "we-uicolor-rows", key: "uicolor-unified-rows" },
              swatchRow(weT("全局配色"), ACCENT_PRESETS, sel.accent, onAccent, {
                key: "accent",
                resetValue: "#4f8cff",
                resetLabel: weT("重置"),
                hint: weT("一处调全部：界面强调色、按钮与选中态"),
                tooltip: weT("调它等于一次性改全部；下方五项可按需单独指定颜色"),
              }),
              swatchRow(weT("光标颜色"), CARET_COLOR_PRESETS, sel.caretColor, onCaretColor, {
                key: "caret-color",
                emptyLabel: weT("跟随"),
                hint: weT("自定义输入框光标颜色"),
                auto: React.createElement("button", {
                  key: "auto",
                  className: "we-picker__swatch we-picker__swatch--auto" + (sel.caretColor === "" ? " we-picker__swatch--active" : ""),
                  type: "button",
                  disabled: sel.caretColor === "",
                  title: weT("跟随「全局配色」"),
                  onClick: () => onCaretColor(""), "aria-label": weT("光标颜色 自动"),
                }, weT("跟随")),
                colorValue: sel.caretColor || sel.accent || "#4f8cff",
              }),
              ...rows.map((r) => swatchRow(weT(r.label), ACCENT_PRESETS, sel[r.key], (hex, live) => pickElementColor(r.key, hex, live), {
                key: r.key,
                emptyLabel: weT("跟随"),
                hint: weT(r.hint),
                auto: followSwatch(r.key),
                colorValue: sel[r.key] || sel.accent || "#4f8cff",
              })),
            )
          : React.createElement(React.Fragment, null,
              React.createElement("div", { className: "we-pmx-subgroup", key: "uicolor-base-group" },
                React.createElement("div", { key: "global-accent", className: custom ? "we-swatch-row-disabled" : "" },
                  swatchRow(weT("全局配色"), ACCENT_PRESETS, sel.accent, custom ? () => {} : onAccent, {
                    key: "accent",
                    resetValue: "#4f8cff",
                    resetLabel: weT("重置"),
                    hint: custom
                      ? weT("已开启「UI 配色自定义」—— 此刻由下面五项分别决定，本行暂不生效")
                      : weT("一处调全部：界面强调色、按钮、选中态与下面那几处都会跟着变"),
                    tooltip: custom
                      ? weT("关闭「UI 配色自定义」后本行重新生效")
                      : weT("调它等于一次性改全部；想给某几处单独指定颜色，打开下面的「UI 配色自定义」"),
                  }),
                ),
                swatchRow(weT("光标颜色"), CARET_COLOR_PRESETS, sel.caretColor, onCaretColor, {
                  key: "caret-color",
                  emptyLabel: weT("跟随"),
                  hint: weT("输入框光标看不清时换个颜色（与上面的总开关无关，始终可调）"),
                  auto: React.createElement("button", {
                    key: "auto",
                    className: "we-picker__swatch we-picker__swatch--auto" + (sel.caretColor === "" ? " we-picker__swatch--active" : ""),
                    type: "button",
                    disabled: sel.caretColor === "",
                    title: weT("跟随 dsh 原生光标颜色"),
                    onClick: () => onCaretColor(""), "aria-label": weT("光标颜色 自动"),
                  }, weT("跟随")),
                  colorValue: sel.caretColor || sel.accent || "#4f8cff",
                }),
              ),
              React.createElement("div", { className: "we-pmx-subgroup", key: "uicolor-custom-group" },
                switchRow(weT("UI 配色自定义"), custom, (e) => onToggleUiColorCustom(e.target.checked), {
                  key: "ui-color-custom",
                  hint: weT("开启后可分别为发送键、链接、文件图标、页签焦点环与思考状态指定颜色"),
                  tooltip: weT("开启后「全局配色」不再生效，改由下面五项分别决定；每一项留「跟随」即回到全局配色"),
                }),
                custom && React.createElement("div", { className: "we-uicolor-rows" },
                  ...rows.map((r) => swatchRow(weT(r.label), ACCENT_PRESETS, sel[r.key], (hex, live) => pickElementColor(r.key, hex, live), {
                    key: r.key,
                    emptyLabel: weT("跟随"),
                    hint: weT(r.hint),
                    auto: followSwatch(r.key),
                    colorValue: sel[r.key] || sel.accent || "#4f8cff",
                  })),
                ),
              ),
            ),
      ),
    ),
    );
  }

  // ── 「玻璃 UI」节：所有玻璃配置（含「左侧栏液态玻璃」及其子项）同处一节。渲染器在
  //    packages/glass/src/glass-panel.js 的 renderAppearanceGlassSection（门槛一个都没放松）—— 它与其余页签
  //    只共享模块级纯助手 ⇒ 不需要 ctx 样板，这里按名字调用即可。


export {
  renderAppearanceThemeSection,
  renderAppearanceBetaSection,
  renderAppearanceDetailSection,
  renderAppearanceSidebarCornersSection,
  renderAppearanceUiColorSection,
};

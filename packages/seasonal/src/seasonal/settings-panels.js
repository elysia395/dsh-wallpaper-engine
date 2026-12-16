/**
 * packages/seasonal/src/seasonal/settings-panels.js
 *
 * 1) 外观页签控制卡片（`registerPanelSection('appearance', ...)`）
 * 2) 扩展页签模块卡（`registerExtensionModule('seasonal', ...)`）
 * 全部中文文案经 `seasonalT(...)` 与 `SEASONAL_I18N_EN` 对账。
 */

function SeasonalSettingsCard() {
  const bridge = seasonalUseSyncStore(subscribeSeasonalBridge, getSeasonalBridgeState);
  const { config, snapshot } = bridge;
  const isZh = seasonalIsZh();
  const patch = (p) => updateSeasonalAtmosphereConfig({ ...config, ...p });

  const seasonPresets = SEASONAL_PREVIEW_PRESETS.filter((p) => p.group === "season");
  const chinesePresets = SEASONAL_PREVIEW_PRESETS.filter((p) => p.group === "chinese");
  const westernPresets = SEASONAL_PREVIEW_PRESETS.filter((p) => p.group === "western");
  const isAutoDate = config.previewOverride === null;

  return React.createElement("section", {
    className: "we-pmx-seasonal-card",
    "data-pmx-seasonal-section": "1",
  },
    React.createElement("div", { className: "we-pmx-seasonal-card-head" },
      React.createElement("div", { className: "we-pmx-seasonal-card-copy" },
        React.createElement("div", { className: "we-pmx-seasonal-card-title" }, seasonalT("季节与节气氛围")),
        React.createElement("div", { className: "we-pmx-seasonal-card-desc" },
          seasonalT("时区自动检测二十四节气、农历与中西 12 大节日：输入框屋檐随上下文占比自然堆积、压缩触发抖落爆发，点击屋檐小景可触发灵檐伴宠互动（Ctrl+Alt+S 随时切换）。"))
      ),
      React.createElement("span", {
        className: "we-pmx-seasonal-card-badge",
        style: config.enabled
          ? { backgroundColor: snapshot.accentHex + "22", borderColor: snapshot.accentHex + "55", color: snapshot.accentHex }
          : undefined,
      }, config.enabled ? (isZh ? snapshot.badgeZh : snapshot.badgeEn) : seasonalT("已关闭"))
    ),
    switchRow(
      seasonalT("启用季节与节日氛围"),
      Boolean(config.enabled),
      (e) => patch({ enabled: Boolean(e.target.checked) }),
      { hint: seasonalT("开启后在输入框屋檐渲染季节堆积、飘落粒子与节日互动道具") }
    ),
    config.enabled ? React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-pmx-seasonal-ctl-row" },
        React.createElement("span", { className: "we-pmx-seasonal-ctl-label" }, seasonalT("呈现强度")),
        React.createElement("div", { className: "we-pmx-seasonal-seg" },
          [
            { id: "full", label: seasonalT("完整氛围与堆积") },
            { id: "props-only", label: seasonalT("仅屋檐彩蛋") },
            { id: "badge-only", label: seasonalT("仅节气微标") },
          ].map((opt) => React.createElement("button", {
            key: opt.id,
            type: "button",
            className: "we-pmx-seasonal-seg-btn" + (config.intensity === opt.id ? " is-active" : ""),
            onClick: () => patch({ intensity: opt.id }),
          }, opt.label))
        )
      ),
      React.createElement("div", { className: "we-pmx-seasonal-ctl-row" },
        React.createElement("span", { className: "we-pmx-seasonal-ctl-label" }, seasonalT("节日范围")),
        React.createElement("div", { className: "we-pmx-seasonal-seg" },
          [
            { id: "all", label: seasonalT("中西双开") },
            { id: "chinese", label: seasonalT("仅中国传统") },
            { id: "western", label: seasonalT("仅西方节日") },
            { id: "solar-only", label: seasonalT("仅二十四节气") },
          ].map((opt) => React.createElement("button", {
            key: opt.id,
            type: "button",
            className: "we-pmx-seasonal-seg-btn" + (config.festivalScope === opt.id ? " is-active" : ""),
            onClick: () => patch({ festivalScope: opt.id }),
          }, opt.label))
        )
      ),
      React.createElement("div", { className: "we-pmx-seasonal-ctl-row" },
        React.createElement("span", { className: "we-pmx-seasonal-ctl-label" }, seasonalT("半球季节")),
        React.createElement("div", { className: "we-pmx-seasonal-seg" },
          [
            { id: "auto", label: seasonalT("随系统时区") },
            { id: "north", label: seasonalT("北半球") },
            { id: "south", label: seasonalT("南半球") },
          ].map((opt) => React.createElement("button", {
            key: opt.id,
            type: "button",
            className: "we-pmx-seasonal-seg-btn" + (config.hemisphere === opt.id ? " is-active" : ""),
            onClick: () => patch({ hemisphere: opt.id }),
          }, opt.label))
        )
      ),
      React.createElement("div", { className: "we-pmx-seasonal-preview-toolbar" },
        React.createElement("span", { className: "we-pmx-seasonal-ctl-label" }, seasonalT("即时场景预览")),
        React.createElement("div", { className: "we-pmx-seasonal-preview-btns" },
          React.createElement("button", {
            type: "button",
            className: "we-picker__btn" + (isAutoDate ? " we-picker__btn--primary" : ""),
            onClick: () => patch({ previewOverride: null }),
          }, seasonalT("恢复跟随实时日期")),
          React.createElement("button", {
            type: "button",
            className: "we-picker__btn",
            onClick: () => requestToggleSeasonalControlPanel("open"),
          }, seasonalT("打开悬浮控制面板"))
        )
      ),
      React.createElement("div", { className: "we-pmx-seasonal-grid-4" },
        seasonPresets.map((item) => {
          const active = config.previewOverride === item.id;
          const parsed = seasonalSplitPresetLabel(isZh ? item.labelZh : item.labelEn);
          return React.createElement("button", {
            key: item.id,
            type: "button",
            className: "we-pmx-seasonal-tile" + (active ? " is-active" : ""),
            style: active ? { backgroundColor: item.accentHex + "20", boxShadow: "inset 0 0 0 1px " + item.accentHex + "70" } : undefined,
            onClick: () => patch({ enabled: true, previewOverride: active ? null : item.id }),
          },
            React.createElement("span", { className: "we-pmx-seasonal-tile-top" },
              React.createElement("span", { className: "we-pmx-seasonal-dot", style: { backgroundColor: item.accentHex } }),
              React.createElement("span", { className: "we-pmx-seasonal-tile-name" }, parsed.title)
            )
          );
        })
      ),
      React.createElement("div", { className: "we-pmx-seasonal-grid-4" },
        chinesePresets.concat(westernPresets).map((item) => {
          const active = config.previewOverride === item.id;
          const parsed = seasonalSplitPresetLabel(isZh ? item.labelZh : item.labelEn);
          return React.createElement("button", {
            key: item.id,
            type: "button",
            className: "we-pmx-seasonal-tile" + (active ? " is-active" : ""),
            style: active ? { backgroundColor: item.accentHex + "20", boxShadow: "inset 0 0 0 1px " + item.accentHex + "70" } : undefined,
            onClick: () => patch({ enabled: true, previewOverride: active ? null : item.id }),
          },
            React.createElement("span", { className: "we-pmx-seasonal-tile-top" },
              React.createElement("span", { className: "we-pmx-seasonal-dot", style: { backgroundColor: item.accentHex } }),
              React.createElement("span", { className: "we-pmx-seasonal-tile-name" }, parsed.title)
            )
          );
        })
      )
    ) : null
  );
}

function renderSeasonalSettingsCard() {
  return React.createElement(SeasonalSettingsCard, null);
}

const SEASONAL_EXTENSION_MODULE = {
  id: "seasonal",
  order: 6,
  get title() { return seasonalT("季节与节气氛围"); },
  get desc() { return seasonalT("时区自动检测二十四节气、农历与中西 12 大节日：输入框屋檐随上下文占比自然堆积、压缩触发抖落爆发，点击屋檐小景可触发灵檐伴宠互动（Ctrl+Alt+S 随时切换）。"); },
  render() {
    return React.createElement(SeasonalSettingsCard, null);
  },
};

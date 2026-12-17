/**
 * packages/seasonal/src/seasonal/settings-panels.js
 *
 * Beta 拓展页签控制卡片（`registerPanelSection('appearance', ...)`）
 * 全部中文文案经 `seasonalT(...)` 与 `SEASONAL_I18N_EN` 对账。
 */

// Several panel surfaces (sidebar compact card + full card) may mount at once; only clear
// the global context preview when the last seasonal settings card unmounts.
let seasonalSettingsCardMounts = 0;

function SeasonalSettingsCard(props) {
  // 关闭功能会停掉屋檐重型运行时；设置卡仍留在主 React 树里显示“已关闭”态，
  // 必须像灵宠设置卡一样自行保证样式在场，否则运行时的 removeSeasonalCss 会把卡片底色一起带走。
  if (typeof ensureSeasonalCss === "function") ensureSeasonalCss();
  seasonalUseLocaleRevision();
  const compact = Boolean(props && props.compact);
  const bridge = seasonalUseSyncStore(subscribeSeasonalBridge, getSeasonalBridgeState);
  const [previewContextPct, setPreviewContextPct] = React.useState(() => getSeasonalPreviewContextPercent());
  const config = bridge.config || DEFAULT_SEASONAL_ATMOSPHERE_CONFIG;
  const snapshot = bridge.snapshot;
  const isZh = seasonalIsZh();
  const patch = (p) => {
    // Before the persisted config has loaded, a defaults-based patch would overwrite it.
    if (typeof isSeasonalConfigLoaded === "function" && !isSeasonalConfigLoaded()) return;
    updateSeasonalAtmosphereConfig({ ...config, ...p });
  };

  React.useEffect(() => {
    seasonalSettingsCardMounts += 1;
    return () => {
      seasonalSettingsCardMounts = Math.max(0, seasonalSettingsCardMounts - 1);
      if (seasonalSettingsCardMounts === 0 && getSeasonalPreviewContextPercent() !== null) {
        setSeasonalPreviewContextPercent(null);
      }
    };
  }, []);

  const previewPresets = seasonalPreviewPresetsForScope(config.festivalScope);
  const seasonPresets = previewPresets.filter((p) => p.group === "season");
  const chinesePresets = previewPresets.filter((p) => p.group === "chinese");
  const universalPresets = previewPresets.filter((p) => p.group === "universal");
  const westernPresets = previewPresets.filter((p) => p.group === "western");
  const hasFestivalPreviews = chinesePresets.length > 0 || westernPresets.length > 0 || universalPresets.length > 0;
  const hasSingleFestivalGroup = (chinesePresets.length > 0) !== (westernPresets.length > 0);
  const isAutoDate = config.previewOverride === null;
  const accentHex = snapshot.accentHex || "#60a5fa";
  const effectiveCtxPct = Math.round(
    previewContextPct !== null
      ? previewContextPct
      : (bridge.contextBuildup.contextPercent !== null ? bridge.contextBuildup.contextPercent : bridge.contextBuildup.ratio * 100)
  );
  const clampedPct = Math.max(0, Math.min(100, effectiveCtxPct));
  const badgeLabel = config.enabled
    ? ((isZh ? snapshot.badgeZh : snapshot.badgeEn) + (snapshot.isPreview ? seasonalT(" · 预览中") : ""))
    : seasonalT("已关闭");
  const termName = snapshot.solarTerm ? (isZh ? snapshot.solarTerm.nameZh : snapshot.solarTerm.nameEn) : "";

  const renderPresetTile = (item) => {
    const active = config.previewOverride === item.id;
    const parsed = seasonalSplitPresetLabel(isZh ? item.labelZh : item.labelEn);
    return React.createElement("button", {
      key: item.id,
      type: "button",
      "aria-pressed": active,
      "data-pmx-seasonal-preview": item.id,
      className: "we-pmx-seasonal-tile" + (active ? " is-active" : ""),
      style: { "--pmx-tile-accent": item.accentHex },
      onClick: () => patch({ enabled: true, previewOverride: active ? null : item.id }),
    },
      React.createElement("span", { className: "we-pmx-seasonal-tile-top" },
        React.createElement("span", { className: "we-pmx-seasonal-dot", style: { backgroundColor: item.accentHex } }),
        React.createElement("span", { className: "we-pmx-seasonal-tile-name" }, parsed.title)
      ),
      parsed.motif ? React.createElement("span", { className: "we-pmx-seasonal-tile-motif" }, parsed.motif) : null
    );
  };

  return React.createElement("section", {
    className: "we-pmx-seasonal-card" + (compact ? " is-compact" : ""),
    "data-pmx-seasonal-section": "1",
  },
    React.createElement("div", { className: "we-pmx-seasonal-card-head" },
      React.createElement("div", { className: "we-pmx-seasonal-card-copy" },
        React.createElement("div", { className: "we-pmx-seasonal-card-title" }, seasonalT("季节与节日氛围")),
        React.createElement("div", { className: "we-pmx-seasonal-meta-row" },
          React.createElement("span", { className: "we-pmx-seasonal-meta-pill" },
            snapshot.timeZone + " · " + (snapshot.hemisphere === "south" ? seasonalT("南半球") : seasonalT("北半球"))
          ),
          isZh && snapshot.lunarDate
            ? React.createElement("span", { className: "we-pmx-seasonal-meta-pill" },
                seasonalT("农历 {lunar}", { lunar: snapshot.lunarDate.labelZh })
              )
            : null,
          React.createElement("span", { className: "we-pmx-seasonal-meta-note" },
            seasonalT("节气「{term}」", { term: termName })
          )
        )
      ),
      React.createElement("span", {
        className: "we-pmx-seasonal-card-badge" + (config.enabled ? " is-on" : ""),
        style: config.enabled ? { "--pmx-seasonal-badge-accent": accentHex } : undefined,
      },
        React.createElement("span", {
          "aria-hidden": "true",
          className: "we-pmx-seasonal-dot",
          style: { backgroundColor: config.enabled ? accentHex : "rgba(148, 163, 184, 0.7)" },
        }),
        React.createElement("span", null, badgeLabel)
      )
    ),

    switchRow(
      seasonalT("启用季节与节日氛围"),
      Boolean(config.enabled),
      (e) => patch({ enabled: Boolean(e.target.checked) })
    ),

    config.enabled ? React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-pmx-seasonal-controls-surface" },
        React.createElement("div", { className: "we-pmx-seasonal-control-row" },
          React.createElement("div", { className: "we-pmx-seasonal-control-label" },
            React.createElement("span", { className: "we-pmx-seasonal-group-label" }, seasonalT("节日彩蛋范围"))
          ),
          React.createElement("div", { className: "we-pmx-seasonal-seg", role: "radiogroup", "aria-label": seasonalT("节日彩蛋范围") },
            [
              { id: "all", label: seasonalT("中西双开") },
              { id: "chinese", label: seasonalT("仅中国传统") },
              { id: "western", label: seasonalT("仅西方节日") },
              { id: "off", label: seasonalT("关闭") },
            ].map((opt) => React.createElement("button", {
              key: opt.id,
              type: "button",
              role: "radio",
              "aria-checked": config.festivalScope === opt.id,
              className: "we-pmx-seasonal-seg-btn" + (config.festivalScope === opt.id ? " is-active" : ""),
              onClick: () => patch({ festivalScope: opt.id }),
            }, opt.label))
          )
        )
      ),

      React.createElement("div", { className: "we-pmx-seasonal-preview-surface" },
        React.createElement("div", { className: "we-pmx-seasonal-preview-head" },
          React.createElement("div", { className: "we-pmx-seasonal-preview-title-wrap" },
            React.createElement("span", { className: "we-pmx-seasonal-group-label" }, seasonalT("实时场景预览"))
          ),
          React.createElement("button", {
            type: "button",
            className: "we-pmx-seasonal-auto-btn" + (isAutoDate ? " is-active" : ""),
            "aria-pressed": isAutoDate,
            onClick: () => patch({ previewOverride: null }),
          },
            React.createElement("span", { className: "we-pmx-seasonal-auto-dot", "aria-hidden": "true" }),
            React.createElement("span", null, isAutoDate ? seasonalT("跟随真实时区日期") : seasonalT("恢复跟随真实时区日期"))
          )
        ),

        React.createElement("div", { className: "we-pmx-seasonal-section" },
          React.createElement("div", { className: "we-pmx-seasonal-section-head" },
            React.createElement("span", { className: "we-pmx-seasonal-section-title" }, seasonalT("四季常态")),
            React.createElement("span", { className: "we-pmx-seasonal-section-count" }, seasonPresets.length)
          ),
          React.createElement("div", { className: "we-pmx-seasonal-grid-4" }, seasonPresets.map(renderPresetTile))
        ),

        hasFestivalPreviews ? React.createElement("div", {
          className: "we-pmx-seasonal-festivals-row" + (hasSingleFestivalGroup ? " is-single-group" : ""),
        },
          React.createElement("div", { className: "we-pmx-seasonal-festivals-main" },
            chinesePresets.length > 0 ? React.createElement("div", { className: "we-pmx-seasonal-section" },
              React.createElement("div", { className: "we-pmx-seasonal-section-head" },
                React.createElement("span", { className: "we-pmx-seasonal-section-title" }, seasonalT("中国传统节日")),
                React.createElement("span", { className: "we-pmx-seasonal-section-count" }, chinesePresets.length)
              ),
              React.createElement("div", { className: "we-pmx-seasonal-grid-cn" }, chinesePresets.map(renderPresetTile))
            ) : null,
            westernPresets.length > 0 ? React.createElement("div", { className: "we-pmx-seasonal-section" },
              React.createElement("div", { className: "we-pmx-seasonal-section-head" },
                React.createElement("span", { className: "we-pmx-seasonal-section-title" }, seasonalT("西方经典节日")),
                React.createElement("span", { className: "we-pmx-seasonal-section-count" }, westernPresets.length)
              ),
              React.createElement("div", { className: "we-pmx-seasonal-grid-west" }, westernPresets.map(renderPresetTile))
            ) : null
          ),
          universalPresets.map((item) => {
            const active = config.previewOverride === item.id;
            return React.createElement("button", {
              key: item.id,
              type: "button",
              "aria-pressed": active,
              "aria-label": seasonalT("新年快乐！Happy New Year"),
              "data-pmx-seasonal-preview": item.id,
              className: "we-pmx-seasonal-universal-capsule" + (active ? " is-active" : ""),
              style: { "--pmx-tile-accent": item.accentHex },
              onClick: () => patch({ enabled: true, previewOverride: active ? null : item.id }),
            },
              React.createElement("span", { className: "we-pmx-seasonal-universal-inner" },
                React.createElement("span", { className: "we-pmx-seasonal-dot", style: { backgroundColor: item.accentHex } }),
                isZh
                  ? React.createElement("span", { className: "we-pmx-seasonal-universal-zh" }, seasonalT("新年快乐"))
                  : null,
                React.createElement("span", { className: "we-pmx-seasonal-universal-en" },
                  React.createElement("span", null, "Happy"),
                  React.createElement("span", null, "New"),
                  React.createElement("span", null, isZh ? "Year" : "Year!")
                )
              )
            );
          })
        ) : null
      ),

      React.createElement("div", { className: "we-pmx-seasonal-buildup-surface" },
        React.createElement("div", { className: "we-pmx-seasonal-buildup-head" },
          React.createElement("div", { className: "we-pmx-seasonal-buildup-title-wrap" },
            React.createElement("span", { className: "we-pmx-seasonal-group-label" }, seasonalT("上下文堆料试看")),
            React.createElement("span", {
              className: "we-pmx-seasonal-pct-pill",
              style: { backgroundColor: accentHex + "24", color: accentHex },
            }, clampedPct + "%")
          ),
          previewContextPct !== null
            ? React.createElement("button", {
                type: "button",
                className: "we-pmx-seasonal-live-link",
                style: { color: accentHex },
                onClick: () => {
                  setSeasonalPreviewContextPercent(null);
                  setPreviewContextPct(null);
                },
              }, seasonalT("恢复实时上下文"))
            : React.createElement("span", { className: "we-pmx-seasonal-buildup-sync" }, seasonalT("当前跟随真实会话"))
        ),

        React.createElement("div", { className: "we-pmx-seasonal-slider-wrap" },
          React.createElement("div", { className: "we-pmx-seasonal-slider-track" },
            React.createElement("div", {
              className: "we-pmx-seasonal-slider-fill",
              style: {
                width: clampedPct + "%",
                background: "linear-gradient(90deg, " + accentHex + "aa, " + accentHex + ")",
              },
            })
          ),
          React.createElement("div", {
            "aria-hidden": "true",
            className: "we-pmx-seasonal-slider-thumb",
            style: {
              left: clampedPct + "%",
              backgroundColor: accentHex,
              boxShadow: "0 0 0 1px " + accentHex + "66, 0 2px 6px rgba(0,0,0,0.3)",
            },
          }),
          React.createElement("input", {
            type: "range",
            min: 0,
            max: 100,
            step: 2,
            value: clampedPct,
            "aria-label": seasonalT("上下文堆料试看"),
            className: "we-pmx-seasonal-slider-input",
            onChange: (e) => {
              const v = Number(e.target.value);
              setPreviewContextPct(v);
              setSeasonalPreviewContextPercent(v);
            },
          })
        ),

        React.createElement("div", { className: "we-pmx-seasonal-actions-2" },
          React.createElement("button", {
            type: "button",
            className: "we-pmx-seasonal-act-btn",
            onClick: () => {
              setPreviewContextPct(18);
              setSeasonalPreviewContextPercent(18, { forceCompactionPulse: true });
            },
          }, seasonalSvgIcon("wind"), React.createElement("span", null, seasonalT("模拟压缩抖落"))),
          React.createElement("button", {
            type: "button",
            className: "we-pmx-seasonal-act-btn",
            onClick: () => triggerSeasonalPropInteraction({ actor: "user", action: "panel-test" }),
          }, seasonalSvgIcon("sparkles"), React.createElement("span", null, seasonalT("触发屋檐互动")))
        )
      )
    ) : null
  );
}

function renderSeasonalSettingsCard() {
  return React.createElement(SeasonalSettingsCard, null);
}

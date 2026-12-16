/**
 * packages/seasonal/src/seasonal/control-panel.js
 *
 * 1) `SeasonalControlPanelDialog` —— 非阻塞悬浮控制台（快捷键 `Ctrl+Alt+S` / `⌥⌘S`，支持 `Escape` 关闭）
 * 2) `SeasonalStatusBarBadge`      —— 底栏/状态条紧凑节气微标（点击触发屋檐道具彩蛋）
 * 3) `SeasonalWelcomeTopper`       —— 空会话欢迎页顶部节日装饰贴纸（经 `useSeasonalBlobUrl` 鉴权加载）
 */

function seasonalSvgIcon(kind) {
  const base = {
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
    style: { flexShrink: 0 },
  };
  if (kind === "close") {
    return React.createElement("svg", base,
      React.createElement("path", { d: "M18 6 6 18" }),
      React.createElement("path", { d: "m6 6 12 12" })
    );
  }
  if (kind === "reset") {
    return React.createElement("svg", { ...base, width: 12, height: 12 },
      React.createElement("path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }),
      React.createElement("path", { d: "M3 3v5h5" })
    );
  }
  if (kind === "refresh") {
    return React.createElement("svg", { ...base, width: 12, height: 12 },
      React.createElement("path", { d: "M3 12a9 9 0 0 1 15-6.7L21 8" }),
      React.createElement("path", { d: "M21 3v5h-5" }),
      React.createElement("path", { d: "M21 12a9 9 0 0 1-15 6.7L3 16" }),
      React.createElement("path", { d: "M8 16H3v5" })
    );
  }
  if (kind === "wind") {
    return React.createElement("svg", { ...base, width: 12, height: 12 },
      React.createElement("path", { d: "M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" }),
      React.createElement("path", { d: "M9.6 4.6A2 2 0 1 1 11 8H2" }),
      React.createElement("path", { d: "M12.6 19.4A2 2 0 1 0 14 16H2" })
    );
  }
  return React.createElement("svg", { ...base, width: 13, height: 13 },
    React.createElement("path", { d: "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" })
  );
}

const SEASONAL_TERM_GROUPS = [
  { id: "spring", get label() { return seasonalT("春 · 六节气"); }, accent: "#f472b6" },
  { id: "summer", get label() { return seasonalT("夏 · 六节气"); }, accent: "#38bdf8" },
  { id: "autumn", get label() { return seasonalT("秋 · 六节气"); }, accent: "#f97316" },
  { id: "winter", get label() { return seasonalT("冬 · 六节气"); }, accent: "#93c5fd" },
];

function SeasonalControlPanelDialog({ defaultOpen = false }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const [tab, setTab] = React.useState("presets");
  const [previewContextPct, setPreviewContextPct] = React.useState(() => getSeasonalPreviewContextPercent());
  const bridge = seasonalUseSyncStore(subscribeSeasonalBridge, getSeasonalBridgeState);
  const isZh = seasonalIsZh();
  const isMac = seasonalReadIsMac();
  const shortcutLabel = isMac ? "⌥⌘S" : "Ctrl+Alt+S";

  React.useEffect(() => {
    return subscribeSeasonalControlPanelToggle((action) => {
      setOpen((prev) => {
        if (action === "open") return true;
        if (action === "close") return false;
        return !prev;
      });
    });
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event) => {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.key === "Escape" && open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        return;
      }
      const modPressed = isMac
        ? event.metaKey && event.altKey && !event.ctrlKey && !event.shiftKey
        : event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey;
      if (modPressed && (event.code === "KeyS" || String(event.key || "").toLowerCase() === "s")) {
        event.preventDefault();
        event.stopPropagation();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, isMac]);

  React.useEffect(() => {
    if (!open && getSeasonalPreviewContextPercent() !== null) {
      setSeasonalPreviewContextPercent(null);
      setPreviewContextPct(null);
    }
  }, [open]);

  if (!open) return null;

  const normalized = bridge.config || DEFAULT_SEASONAL_ATMOSPHERE_CONFIG;
  const snapshot = bridge.snapshot;
  const patch = (partial) => updateSeasonalAtmosphereConfig({ ...normalized, ...partial });

  const selectPreset = (presetId) => {
    const activeFest = snapshot.festival ? ("festival:" + snapshot.festival.id) : null;
    const activeTerm = snapshot.isSolarTermDay && !snapshot.festival ? ("solar-term:" + snapshot.solarTerm.id) : null;
    const shouldCycle = presetId !== null && (
      normalized.previewOverride === presetId ||
      (activeFest && presetId === activeFest) ||
      (activeTerm && presetId === activeTerm)
    );
    patch({ enabled: true, previewOverride: presetId });
    if (shouldCycle) cycleSeasonalGreeting();
  };

  const seasonPresets = SEASONAL_PREVIEW_PRESETS.filter((item) => item.group === "season");
  const chinesePresets = SEASONAL_PREVIEW_PRESETS.filter((item) => item.group === "chinese");
  const westernPresets = SEASONAL_PREVIEW_PRESETS.filter((item) => item.group === "western");

  const effectiveCtxPct = Math.round(
    previewContextPct !== null
      ? previewContextPct
      : (bridge.contextBuildup.contextPercent !== null ? bridge.contextBuildup.contextPercent : bridge.contextBuildup.ratio * 100)
  );
  const clampedPct = Math.max(0, Math.min(100, effectiveCtxPct));
  const accentHex = snapshot.accentHex || "#60a5fa";
  const badgeText = isZh ? snapshot.badgeZh : snapshot.badgeEn;
  const autoLabel = seasonalT("自动 ({tz}) · {badge}", { tz: snapshot.timeZone, badge: badgeText });
  const lunarSuffix = isZh && snapshot.lunarDate
    ? seasonalT("农历 {lunar}", { lunar: snapshot.lunarDate.labelZh })
    : "";
  const subTitle = snapshot.isPreview
    ? seasonalT("手动预览中 · {badge}", { badge: badgeText })
    : (lunarSuffix ? autoLabel + " · " + lunarSuffix : autoLabel);

  return React.createElement("div", {
    role: "dialog",
    "aria-modal": "false",
    "aria-label": seasonalT("切换节气与节日"),
    "data-pmx-seasonal-control-panel": "1",
    className: "we-pmx-seasonal-dialog",
  },
    React.createElement("div", { className: "we-pmx-seasonal-dialog-head" },
      React.createElement("div", { className: "we-pmx-seasonal-dialog-title-wrap" },
        React.createElement("span", {
          className: "we-pmx-seasonal-dialog-badge-icon",
          style: { backgroundColor: accentHex + "22", color: accentHex, boxShadow: "inset 0 0 0 1px " + accentHex + "44" },
        }, seasonalSvgIcon("sparkles")),
        React.createElement("div", { className: "we-pmx-seasonal-dialog-head-text" },
          React.createElement("div", { className: "we-pmx-seasonal-dialog-title-row" },
            React.createElement("h2", { className: "we-pmx-seasonal-dialog-title" }, seasonalT("切换节气与节日")),
            React.createElement("span", { className: "we-pmx-seasonal-kbd" }, shortcutLabel)
          ),
          React.createElement("p", { className: "we-pmx-seasonal-dialog-sub" }, subTitle)
        )
      ),
      React.createElement("button", {
        type: "button",
        "aria-label": seasonalT("关闭面板"),
        className: "we-pmx-seasonal-icon-btn",
        onClick: () => setOpen(false),
      }, seasonalSvgIcon("close"))
    ),
    React.createElement("div", { className: "we-pmx-seasonal-dialog-bar" },
      React.createElement("div", { className: "we-pmx-seasonal-dialog-bar-left" },
        React.createElement("button", {
          type: "button",
          "data-pmx-seasonal-panel-toggle": "1",
          className: "we-pmx-seasonal-pill-toggle" + (normalized.enabled ? " is-on" : ""),
          style: normalized.enabled ? { backgroundColor: accentHex + "22", boxShadow: "inset 0 0 0 1px " + accentHex + "55" } : undefined,
          onClick: () => patch({ enabled: !normalized.enabled }),
        },
          React.createElement("span", {
            className: "we-pmx-seasonal-dot",
            style: { backgroundColor: normalized.enabled ? accentHex : "rgba(128,128,128,0.6)" },
          }),
          React.createElement("span", null, normalized.enabled ? seasonalT("氛围已开启") : seasonalT("氛围已关闭"))
        ),
        React.createElement("button", {
          type: "button",
          "data-pmx-seasonal-panel-auto": "1",
          disabled: normalized.previewOverride === null,
          className: "we-pmx-seasonal-pill-auto",
          onClick: () => selectPreset(null),
        }, seasonalSvgIcon("reset"), React.createElement("span", null, seasonalT("恢复时区自动")))
      ),
      React.createElement("div", { className: "we-pmx-seasonal-tabs" },
        React.createElement("button", {
          type: "button",
          className: "we-pmx-seasonal-tab" + (tab === "presets" ? " is-active" : ""),
          onClick: () => setTab("presets"),
        }, seasonalT("四季与节日")),
        React.createElement("button", {
          type: "button",
          className: "we-pmx-seasonal-tab" + (tab === "solar-terms" ? " is-active" : ""),
          onClick: () => setTab("solar-terms"),
        }, seasonalT("二十四节气"))
      )
    ),
    React.createElement("div", { className: "we-pmx-seasonal-dialog-body" },
      tab === "presets"
        ? React.createElement(React.Fragment, null,
            React.createElement("div", { className: "we-pmx-seasonal-group" },
              React.createElement("div", { className: "we-pmx-seasonal-group-title" }, seasonalT("四季常态")),
              React.createElement("div", { className: "we-pmx-seasonal-grid-4", "data-pmx-seasonal-seasons-grid": "4" },
                seasonPresets.map((item) => {
                  const active = normalized.previewOverride === item.id;
                  const parsed = seasonalSplitPresetLabel(isZh ? item.labelZh : item.labelEn);
                  return React.createElement("button", {
                    key: item.id,
                    type: "button",
                    "data-pmx-seasonal-preset": item.id,
                    className: "we-pmx-seasonal-tile" + (active ? " is-active" : ""),
                    style: active ? { backgroundColor: item.accentHex + "20", boxShadow: "inset 0 0 0 1px " + item.accentHex + "70" } : undefined,
                    onClick: () => selectPreset(item.id),
                  },
                    React.createElement("span", { className: "we-pmx-seasonal-tile-top" },
                      React.createElement("span", { className: "we-pmx-seasonal-dot", style: { backgroundColor: item.accentHex } }),
                      React.createElement("span", { className: "we-pmx-seasonal-tile-name" }, parsed.title)
                    ),
                    parsed.motif ? React.createElement("span", { className: "we-pmx-seasonal-tile-motif" }, parsed.motif) : null
                  );
                })
              )
            ),
            React.createElement("div", { className: "we-pmx-seasonal-group" },
              React.createElement("div", { className: "we-pmx-seasonal-group-title" }, seasonalT("中国传统节日")),
              React.createElement("div", { className: "we-pmx-seasonal-grid-3", "data-pmx-seasonal-chinese-grid": "3" },
                chinesePresets.map((item) => {
                  const active = normalized.previewOverride === item.id;
                  const parsed = seasonalSplitPresetLabel(isZh ? item.labelZh : item.labelEn);
                  return React.createElement("button", {
                    key: item.id,
                    type: "button",
                    "data-pmx-seasonal-preset": item.id,
                    className: "we-pmx-seasonal-tile" + (active ? " is-active" : ""),
                    style: active ? { backgroundColor: item.accentHex + "20", boxShadow: "inset 0 0 0 1px " + item.accentHex + "70" } : undefined,
                    onClick: () => selectPreset(item.id),
                  },
                    React.createElement("span", { className: "we-pmx-seasonal-tile-top" },
                      React.createElement("span", { className: "we-pmx-seasonal-dot", style: { backgroundColor: item.accentHex } }),
                      React.createElement("span", { className: "we-pmx-seasonal-tile-name" }, parsed.title)
                    ),
                    parsed.motif ? React.createElement("span", { className: "we-pmx-seasonal-tile-motif" }, parsed.motif) : null
                  );
                })
              )
            ),
            React.createElement("div", { className: "we-pmx-seasonal-group" },
              React.createElement("div", { className: "we-pmx-seasonal-group-title" }, seasonalT("西方经典节日")),
              React.createElement("div", { className: "we-pmx-seasonal-grid-3", "data-pmx-seasonal-western-grid": "3" },
                westernPresets.map((item) => {
                  const active = normalized.previewOverride === item.id;
                  const parsed = seasonalSplitPresetLabel(isZh ? item.labelZh : item.labelEn);
                  return React.createElement("button", {
                    key: item.id,
                    type: "button",
                    "data-pmx-seasonal-preset": item.id,
                    className: "we-pmx-seasonal-tile" + (active ? " is-active" : ""),
                    style: active ? { backgroundColor: item.accentHex + "20", boxShadow: "inset 0 0 0 1px " + item.accentHex + "70" } : undefined,
                    onClick: () => selectPreset(item.id),
                  },
                    React.createElement("span", { className: "we-pmx-seasonal-tile-top" },
                      React.createElement("span", { className: "we-pmx-seasonal-dot", style: { backgroundColor: item.accentHex } }),
                      React.createElement("span", { className: "we-pmx-seasonal-tile-name" }, parsed.title)
                    ),
                    parsed.motif ? React.createElement("span", { className: "we-pmx-seasonal-tile-motif" }, parsed.motif) : null
                  );
                })
              )
            )
          )
        : React.createElement("div", { className: "we-pmx-seasonal-terms-wrap" },
            SEASONAL_TERM_GROUPS.map((grp) => {
              const terms = SOLAR_TERMS.filter((t) => t.seasonNorth === grp.id);
              return React.createElement("div", { key: grp.id, className: "we-pmx-seasonal-group" },
                React.createElement("div", { className: "we-pmx-seasonal-group-title" },
                  React.createElement("span", { className: "we-pmx-seasonal-dot", style: { backgroundColor: grp.accent } }),
                  React.createElement("span", null, grp.label)
                ),
                React.createElement("div", { className: "we-pmx-seasonal-grid-3" },
                  terms.map((term) => {
                    const pid = "solar-term:" + term.id;
                    const active = normalized.previewOverride === pid;
                    return React.createElement("button", {
                      key: term.id,
                      type: "button",
                      title: isZh ? term.poeticZh : term.poeticEn,
                      "data-pmx-seasonal-preset": pid,
                      className: "we-pmx-seasonal-tile" + (active ? " is-active" : ""),
                      style: active ? { backgroundColor: grp.accent + "20", boxShadow: "inset 0 0 0 1px " + grp.accent + "70" } : undefined,
                      onClick: () => selectPreset(pid),
                    },
                      React.createElement("span", { className: "we-pmx-seasonal-tile-name" }, isZh ? term.nameZh : term.nameEn),
                      React.createElement("span", { className: "we-pmx-seasonal-tile-motif" }, isZh ? term.poeticZh : term.poeticEn)
                    );
                  })
                )
              );
            })
          ),
      React.createElement("div", { className: "we-pmx-seasonal-box" },
        React.createElement("div", { className: "we-pmx-seasonal-box-row" },
          React.createElement("span", { className: "we-pmx-seasonal-box-label" }, seasonalT("效果强度")),
          React.createElement("div", { className: "we-pmx-seasonal-seg" },
            [
              { id: "full", label: seasonalT("完整氛围与堆积") },
              { id: "props-only", label: seasonalT("仅屋檐彩蛋") },
              { id: "badge-only", label: seasonalT("仅节气微标") },
            ].map((opt) => React.createElement("button", {
              key: opt.id,
              type: "button",
              className: "we-pmx-seasonal-seg-btn" + (normalized.intensity === opt.id ? " is-active" : ""),
              onClick: () => patch({ intensity: opt.id }),
            }, opt.label))
          )
        ),
        React.createElement("div", { className: "we-pmx-seasonal-box-row" },
          React.createElement("span", { className: "we-pmx-seasonal-box-label" }, seasonalT("节日范围")),
          React.createElement("div", { className: "we-pmx-seasonal-seg" },
            [
              { id: "all", label: seasonalT("中西双开") },
              { id: "chinese", label: seasonalT("仅中国传统") },
              { id: "western", label: seasonalT("仅西方节日") },
              { id: "solar-only", label: seasonalT("仅二十四节气") },
            ].map((opt) => React.createElement("button", {
              key: opt.id,
              type: "button",
              className: "we-pmx-seasonal-seg-btn" + (normalized.festivalScope === opt.id ? " is-active" : ""),
              onClick: () => patch({ festivalScope: opt.id }),
            }, opt.label))
          )
        ),
        React.createElement("div", { className: "we-pmx-seasonal-box-row" },
          React.createElement("span", { className: "we-pmx-seasonal-box-label" }, seasonalT("半球季节")),
          React.createElement("div", { className: "we-pmx-seasonal-seg" },
            [
              { id: "auto", label: seasonalT("随系统时区") },
              { id: "north", label: seasonalT("北半球") },
              { id: "south", label: seasonalT("南半球") },
            ].map((opt) => React.createElement("button", {
              key: opt.id,
              type: "button",
              className: "we-pmx-seasonal-seg-btn" + (normalized.hemisphere === opt.id ? " is-active" : ""),
              onClick: () => patch({ hemisphere: opt.id }),
            }, opt.label))
          )
        )
      ),
      React.createElement("div", { className: "we-pmx-seasonal-box" },
        React.createElement("div", { className: "we-pmx-seasonal-box-row" },
          React.createElement("span", { className: "we-pmx-seasonal-box-label" }, seasonalT("上下文堆积实测与抖落预览")),
          React.createElement("span", { className: "we-pmx-seasonal-pct-tag", style: { color: accentHex } },
            (previewContextPct !== null ? seasonalT("模拟 · ") : seasonalT("实测 · ")) + clampedPct + "%")
        ),
        React.createElement("input", {
          type: "range",
          min: 0,
          max: 100,
          step: 2,
          value: clampedPct,
          className: "we-pmx-seasonal-range",
          onChange: (e) => {
            const v = Number(e.target.value);
            setPreviewContextPct(v);
            setSeasonalPreviewContextPercent(v);
          },
        }),
        React.createElement("div", { className: "we-pmx-seasonal-actions-3" },
          React.createElement("button", {
            type: "button",
            "data-pmx-seasonal-refresh-slogan": "1",
            className: "we-pmx-seasonal-act-btn",
            onClick: () => {
              if (previewContextPct !== null) {
                setSeasonalPreviewContextPercent(null);
                setPreviewContextPct(null);
              }
              cycleSeasonalGreeting();
            },
          }, seasonalSvgIcon("refresh"), React.createElement("span", null, previewContextPct !== null ? seasonalT("恢复跟随实时日期") : seasonalT("点击道具"))),
          React.createElement("button", {
            type: "button",
            className: "we-pmx-seasonal-act-btn",
            onClick: () => {
              setPreviewContextPct(18);
              setSeasonalPreviewContextPercent(18, { forceCompactionPulse: true });
            },
          }, seasonalSvgIcon("wind"), React.createElement("span", null, seasonalT("触发压缩抖落"))),
          React.createElement("button", {
            type: "button",
            className: "we-pmx-seasonal-act-btn",
            onClick: () => triggerSeasonalPropInteraction({ actor: "user", action: "panel-test" }),
          }, seasonalSvgIcon("sparkles"), React.createElement("span", null, seasonalT("触发屋檐互动")))
        )
      )
    )
  );
}

function SeasonalStatusBarBadge() {
  const bridge = seasonalUseSyncStore(subscribeSeasonalBridge, getSeasonalBridgeState);
  const { snapshot, contextBuildup } = bridge;
  if (!snapshot.active) return null;
  const isZh = seasonalIsZh();
  const label = isZh ? snapshot.badgeZh : snapshot.badgeEn;
  const greeting = isZh ? snapshot.greetingZh : snapshot.greetingEn;
  const pctHint = contextBuildup.contextPercent !== null
    ? (" · " + Math.round(contextBuildup.contextPercent) + "%")
    : "";
  const titleText = label + "\n" + greeting + pctHint + "\n" + seasonalT("点击触发屋檐互动彩蛋");

  return React.createElement("button", {
    type: "button",
    "data-testid": "status-bar-seasonal-badge",
    "data-pmx-seasonal-badge": "1",
    title: titleText,
    className: "we-pmx-seasonal-status-badge",
    onPointerDown: (e) => { e.stopPropagation(); },
    onMouseDown: (e) => { e.stopPropagation(); },
    onClick: (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerSeasonalPropInteraction({ actor: "user", action: "status-bar-tap" });
    },
    onContextMenu: (e) => {
      e.preventDefault();
      e.stopPropagation();
      requestToggleSeasonalControlPanel("toggle");
    },
  },
    React.createElement("span", {
      "aria-hidden": "true",
      className: "we-pmx-seasonal-status-dot",
      style: { backgroundColor: snapshot.accentHex, boxShadow: "0 0 6px " + snapshot.accentHex },
    }),
    React.createElement("span", { className: "we-pmx-seasonal-status-label" }, label)
  );
}

function SeasonalWelcomeTopper({ brandKey = "dsh" }) {
  const bridge = seasonalUseSyncStore(subscribeSeasonalBridge, getSeasonalBridgeState);
  const { snapshot, config } = bridge;
  const festivalId = snapshot.active && config.intensity !== "badge-only" && snapshot.festival
    ? snapshot.festival.id
    : null;
  const relPath = festivalId ? getSeasonalWelcomeTopperPath(festivalId, brandKey) : null;
  const blobUrl = useSeasonalBlobUrl(relPath);
  if (!festivalId || !blobUrl) return null;
  const isZh = seasonalIsZh();

  return React.createElement("div", {
    className: "we-pmx-seasonal-welcome-topper",
    "data-pmx-welcome-festival": festivalId,
    onClick: () => cycleSeasonalGreeting(),
    title: isZh ? snapshot.greetingZh : snapshot.greetingEn,
  },
    React.createElement("img", {
      src: blobUrl,
      alt: isZh ? snapshot.badgeZh : snapshot.badgeEn,
      className: "we-pmx-seasonal-welcome-img",
      draggable: false,
    }),
    React.createElement("span", {
      className: "we-pmx-seasonal-welcome-pill",
      style: { borderColor: snapshot.accentHex + "55", color: snapshot.accentHex },
    }, isZh ? snapshot.badgeZh : snapshot.badgeEn)
  );
}

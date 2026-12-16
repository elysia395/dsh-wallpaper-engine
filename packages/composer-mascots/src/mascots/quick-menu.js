/**
 * packages/composer-mascots/src/mascots/quick-menu.js —— 右键弹出屋檐伴宠快捷设置菜单。
 */

function ComposerMascotQuickMenu(props) {
  const {
    menuAlignRight,
    activeHarnessId,
    activeHarnessLabel,
    detectedHarnessLabel,
    detectedHarnessId,
    isMascotOverridden,
    catalog,
    config,
    seasonalActive,
    seasonalBadgeZh,
    seasonalBadgeEn,
    seasonalPropNameZh,
    seasonalPropNameEn,
    registeredProp,
    onSelectAuto,
    onSelectMascot,
    onSelectMode,
    onSelectSize,
    onToggleSeasonal,
    onPlayWithSeasonalProp,
    onResetSpot,
    onRest,
  } = props;
  const isZh = mascotIsZh();
  const readyMascots = (catalog || []).filter((entry) => entry && entry.hasAtlas);
  const readyCount = readyMascots.length;
  const seasonalBadge = isZh ? seasonalBadgeZh : seasonalBadgeEn;
  const seasonalPropName = isZh ? seasonalPropNameZh : seasonalPropNameEn;

  return React.createElement("div", {
    role: "menu",
    "data-pmx-mascot-quick-menu": "1",
    "aria-label": mascotT("伴宠设置"),
    className: "we-pmx-mascot-menu" + (menuAlignRight ? " is-align-right" : " is-align-left") + (mascotIsDarkTheme() ? "" : " is-light"),
  },
    React.createElement("div", { className: "we-pmx-mascot-menu-head" },
      React.createElement("div", { className: "we-pmx-mascot-menu-title-group" },
        mascotBrandDot(activeHarnessId, 10),
        React.createElement("span", { className: "we-pmx-mascot-menu-title" }, activeHarnessLabel),
        React.createElement("span", {
          className: "we-pmx-mascot-menu-pill" + (isMascotOverridden ? " is-pinned" : ""),
        }, isMascotOverridden ? mascotT("固定") : mascotT("自动"))
      ),
      React.createElement("span", { className: "we-pmx-mascot-menu-count" }, readyCount + " " + mascotT("款模型"))
    ),

    React.createElement("div", { className: "we-pmx-mascot-menu-body" },
      React.createElement("button", {
        type: "button",
        role: "menuitemradio",
        "aria-checked": !isMascotOverridden,
        onClick: onSelectAuto,
        className: "we-pmx-mascot-auto-btn" + (!isMascotOverridden ? " is-active" : ""),
      },
        React.createElement("span", { className: "we-pmx-mascot-auto-left" },
          mascotSparkleSvg(),
          React.createElement("span", null, mascotT("Auto · 跟随模型"))
        ),
        React.createElement("span", { className: "we-pmx-mascot-auto-right" },
          mascotBrandDot(detectedHarnessId, 8),
          React.createElement("span", null, detectedHarnessLabel),
          !isMascotOverridden ? mascotCheckSvg() : null
        )
      ),

      React.createElement("div", {
        "data-composer-mascot-picker-grid": "true",
        className: "we-pmx-mascot-picker-grid",
      },
        readyMascots.map((entry) => {
          const label = resolveMascotDisplayLabel(entry.harnessId, catalog);
          const isPinnedTarget = isMascotOverridden && activeHarnessId === entry.harnessId;
          const isCurrentAutoTarget = !isMascotOverridden && activeHarnessId === entry.harnessId;
          return React.createElement("button", {
            key: entry.harnessId,
            type: "button",
            role: "menuitemradio",
            "aria-checked": isPinnedTarget,
            "aria-label": label,
            onClick: () => onSelectMascot(entry.harnessId),
            className: "we-pmx-mascot-picker-item" + (isPinnedTarget ? " is-pinned" : isCurrentAutoTarget ? " is-auto-match" : ""),
          },
            mascotBrandDot(entry.harnessId, 8),
            React.createElement("span", { className: "we-pmx-mascot-picker-name" }, label)
          );
        })
      ),

      React.createElement("div", { className: "we-pmx-mascot-menu-box" },
        React.createElement("div", { className: "we-pmx-mascot-ctl-row" },
          React.createElement("span", { className: "we-pmx-mascot-ctl-label" }, mascotT("栖息姿态")),
          React.createElement("div", { className: "we-pmx-mascot-seg we-pmx-mascot-seg-2" },
            React.createElement("button", {
              type: "button",
              role: "menuitemradio",
              "aria-checked": config.mode === "peek-first",
              onClick: () => onSelectMode("peek-first"),
              className: "we-pmx-mascot-seg-btn" + (config.mode === "peek-first" ? " is-active" : ""),
            }, mascotT("探头优先")),
            React.createElement("button", {
              type: "button",
              role: "menuitemradio",
              "aria-checked": config.mode === "full",
              onClick: () => onSelectMode("full"),
              className: "we-pmx-mascot-seg-btn" + (config.mode === "full" ? " is-active" : ""),
            }, mascotT("常驻站立"))
          )
        ),

        React.createElement("div", { className: "we-pmx-mascot-ctl-row" },
          React.createElement("span", { className: "we-pmx-mascot-ctl-label" }, mascotT("体型尺寸")),
          React.createElement("div", { className: "we-pmx-mascot-seg we-pmx-mascot-seg-3" },
            VALID_MASCOT_SIZES.map((sz) => React.createElement("button", {
              key: sz,
              type: "button",
              role: "menuitemradio",
              "aria-checked": config.sizePx === sz,
              onClick: () => onSelectSize(sz),
              className: "we-pmx-mascot-seg-btn" + (config.sizePx === sz ? " is-active" : ""),
            }, sz + "px"))
          )
        )
      ),

      seasonalActive ? React.createElement("div", { className: "we-pmx-mascot-menu-seasonal" },
        React.createElement("div", { className: "we-pmx-mascot-ctl-row" },
          React.createElement("span", { className: "we-pmx-mascot-ctl-label" },
            seasonalBadge ? mascotT("节气互动 · {badge}", { badge: seasonalBadge }) : mascotT("节气互动")
          ),
          React.createElement("button", {
            type: "button",
            role: "menuitemcheckbox",
            "aria-checked": config.seasonalInteractionEnabled,
            onClick: onToggleSeasonal,
            className: "we-pmx-mascot-toggle-pill" + (config.seasonalInteractionEnabled ? " is-on" : ""),
          }, config.seasonalInteractionEnabled ? mascotT("已开启") : mascotT("已关闭"))
        ),
        config.seasonalInteractionEnabled && registeredProp && seasonalPropName ? React.createElement("button", {
          type: "button",
          role: "menuitem",
          onClick: onPlayWithSeasonalProp,
          className: "we-pmx-mascot-play-btn",
        },
          React.createElement("span", null, mascotT("派去玩「{prop}」", { prop: seasonalPropName })),
          mascotSparkleSvg()
        ) : null
      ) : null,

      React.createElement("div", { className: "we-pmx-mascot-menu-foot" },
        React.createElement("button", {
          type: "button",
          role: "menuitem",
          onClick: onResetSpot,
          className: "we-pmx-mascot-foot-btn",
        }, mascotResetSvg(), React.createElement("span", null, mascotT("重置位置"))),
        React.createElement("button", {
          type: "button",
          role: "menuitem",
          onClick: onRest,
          className: "we-pmx-mascot-foot-btn",
        }, mascotMoonSvg(), React.createElement("span", null, mascotT("去休息")))
      )
    )
  );
}

/**
 * packages/composer-mascots/src/mascots/settings-card.js
 *
 * Beta 拓展页签卡片（`registerPanelSection('appearance', ...)`，默认开启替代旧吉祥物，可与旧版并存）
 */

function MascotsSettingsCard() {
  if (typeof ensureMascotsCss === "function") ensureMascotsCss();
  const store = mascotUseSyncStore(subscribeMascotStore, getMascotStoreSnapshot);
  const seasonalExchange = mascotUseSyncStore(subscribeSeasonalExchange, getSeasonalExchangeState);
  const cfg = store.config;
  const catalog = store.catalog || [];
  const patch = (p) => { void persistMascotConfigPatch(p); };
  const seasonalSnap = seasonalExchange.snapshot || {};
  const isZh = mascotIsZh();
  const activeId = cfg.overrideHarnessId || "auto";

  return React.createElement("section", {
    className: "we-pmx-mascot-settings-card",
    "data-pmx-mascot-section": "1",
  },
    React.createElement("div", { className: "we-pmx-mascot-settings-head" },
      React.createElement("div", { className: "we-pmx-mascot-settings-copy" },
        React.createElement("div", { className: "we-pmx-mascot-settings-title" }, mascotT("屋檐像素灵宠"))
      ),
      React.createElement("span", {
        className: "we-pmx-mascot-settings-badge" + (cfg.enabled ? " is-on" : ""),
      }, cfg.enabled ? mascotT("已开启") : mascotT("已关闭"))
    ),

    store.loadError || store.syncError
      ? React.createElement("div", {
          className: "we-pmx-mascot-sync-warning",
          role: "status",
          "data-pmx-mascot-sync-warning": store.syncError ? "save" : "load",
        },
          React.createElement("span", null, store.syncError
            ? mascotT("设置保存失败，已保留本地修改")
            : mascotT("配置加载失败，正在重试…")),
          store.syncError ? React.createElement("button", {
            type: "button",
            className: "we-pmx-mascot-sync-retry",
            onClick: () => patch({}),
          }, mascotT("重试保存")) : null
        )
      : null,

    switchRow(
      mascotT("启用屋檐像素灵宠"),
      Boolean(cfg.enabled),
      (e) => patch({ enabled: Boolean(e.target.checked) })
    ),

    cfg.enabled ? React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-pmx-mascot-settings-block" },
        React.createElement("div", { className: "we-pmx-mascot-ctl-row" },
          React.createElement("span", { className: "we-pmx-mascot-ctl-label" }, mascotT("伴宠形象")),
          React.createElement("button", {
            type: "button",
            className: "we-picker__btn we-pmx-mascot-auto-chip" + (activeId === "auto" ? " is-active" : ""),
            onClick: () => patch({ overrideHarnessId: null }),
          }, mascotSparkleSvg(), React.createElement("span", null, mascotT("Auto · 跟随模型")))
        ),
        React.createElement("div", {
          className: "we-pmx-mascot-settings-grid",
          "data-composer-mascot-picker-grid": "true",
        },
          catalog.map((entry) => {
            const label = resolveMascotDisplayLabel(entry.harnessId, catalog);
            const active = activeId === entry.harnessId;
            return React.createElement("button", {
              key: entry.harnessId,
              type: "button",
              "aria-pressed": active,
              "data-mascot-brand-id": entry.harnessId,
              className: "we-pmx-mascot-picker-item" + (active ? " is-pinned" : ""),
              onClick: () => patch({ overrideHarnessId: entry.harnessId }),
            },
              React.createElement("span", { className: "we-pmx-mascot-picker-icon" },
                React.createElement(MascotBrandLogo, { harnessId: entry.harnessId, size: 15 })
              ),
              React.createElement("span", { className: "we-pmx-mascot-picker-name" }, label)
            );
          })
        )
      ),

      React.createElement("div", { className: "we-pmx-mascot-ctl-row" },
        React.createElement("span", { className: "we-pmx-mascot-ctl-label" }, mascotT("栖息姿态")),
        React.createElement("div", { className: "we-pmx-mascot-seg we-pmx-mascot-seg-2" },
          React.createElement("button", {
            type: "button",
            className: "we-pmx-mascot-seg-btn" + (cfg.mode === "peek-first" ? " is-active" : ""),
            onClick: () => patch({ mode: "peek-first" }),
          }, mascotT("探头优先")),
          React.createElement("button", {
            type: "button",
            className: "we-pmx-mascot-seg-btn" + (cfg.mode === "full" ? " is-active" : ""),
            onClick: () => patch({ mode: "full" }),
          }, mascotT("常驻站立"))
        )
      ),

      React.createElement("div", { className: "we-pmx-mascot-ctl-row" },
        React.createElement("span", { className: "we-pmx-mascot-ctl-label" }, mascotT("体型尺寸")),
        React.createElement("div", { className: "we-pmx-mascot-seg we-pmx-mascot-seg-3" },
          VALID_MASCOT_SIZES.map((sz) => React.createElement("button", {
            key: sz,
            type: "button",
            className: "we-pmx-mascot-seg-btn" + (cfg.sizePx === sz ? " is-active" : ""),
            onClick: () => patch({ sizePx: sz }),
          }, sz + "px"))
        )
      ),

      switchRow(
        seasonalSnap.active
          ? mascotT("节气互动 · {badge}", { badge: isZh ? seasonalSnap.badgeZh : seasonalSnap.badgeEn })
          : mascotT("节气互动"),
        Boolean(cfg.seasonalInteractionEnabled),
        (e) => patch({ seasonalInteractionEnabled: Boolean(e.target.checked) })
      ),

      React.createElement("div", { className: "we-pmx-mascot-settings-actions" },
        React.createElement("button", {
          type: "button",
          className: "we-picker__btn we-pmx-mascot-reset-btn",
          onClick: () => patch({ positionXRatio: MASCOT_DEFAULT_POSITION_RATIO }),
        }, mascotResetSvg(), React.createElement("span", null, mascotT("重置位置")))
      )
    ) : null
  );
}

function renderMascotsSettingsCard() {
  return React.createElement(MascotsSettingsCard, null);
}

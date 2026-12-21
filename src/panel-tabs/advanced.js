/**
 * 「系统」页签的节渲染器（从 src/panel-tabs.js 按域拆出）：浏览 / 兼容 / 适配器 /
 * 缓存 / 诊断。renderAdvancedTab 仍在组装点，按顺序调这五节。
 * 本节渲染器从 src/panel-tabs.js 按域搬出，函数体逐字未改；内联顺序见 scripts/build-client.mjs（排在组装点之前）。
 */
  function renderAdvancedBrowsingSection(ctx) {
    const { onLayoutChange, onSidebarUiEnabledChange, sel } = ctx;
    return React.createElement(React.Fragment, null,
      // 快捷侧栏总开关（默认开）：只控制官方右侧栏 tab / 旧版抽屉 / 快捷键是否在场；
      // 完整设置页永远可用，拉绳、屋檐宠物、季节摆件在关闭后仍保留并回退打开设置。
      switchRow(weT("启用侧边栏 UI"), sel.sidebarUiEnabled !== false, onSidebarUiEnabledChange, {
        key: "sidebar-ui-enabled",
        hint: weT("关闭后右侧栏开始页隐藏「壁纸引擎」，并停用呼出快捷键"),
        tooltip: weT("关闭后不再在右侧栏开始页显示「壁纸引擎」入口；拉绳、屋檐宠物与季节摆件仍可呼出右侧栏壁纸面板（季节摆件改为左键双击）。旧版抽屉回退停用，设置页始终可用，可随时在这里重新开启。"),
      }),
      // ── 浏览方式：紧凑 CD 架 vs 常规分页网格 ──
      // 与 Edge 兼容、适配目标合并在同一张常规卡片内（renderAdvancedTab 统一包裹）。
      switchRow(weT("紧凑布局"), sel.pickerLayout === "classic", (e) => onLayoutChange(e.target.checked ? "classic" : "fixed"), {
        hint: sel.pickerLayout === "classic" ? weT("CD 架：层叠 + 一页到底") : weT("常规网格 · 分页"),
        tooltip: weT("紧凑 CD 架：层叠 + 一页到底"),
      }),
    );
  }

  function renderAdvancedCompatSection(ctx) {
    const { onEdgeCompatChange, sel } = ctx;
    return React.createElement(React.Fragment, null,
      // Edge 兼容渲染开关：仅在 Edge 中生效（canvas 渲染，避免浏览器自带的
      // 「下载 / 投屏」悬浮工具栏）。
      switchRow(weT("Edge 兼容"), sel.edgeCompat !== false, (e) => onEdgeCompatChange(e.target.checked), {
        hint: weT("Edge 下视频壁纸走 canvas 渲染"),
        tooltip: weT("Edge 兼容：视频壁纸改用 canvas 渲染，避免浏览器自带的「下载 / 投屏」悬浮工具栏；关闭则始终使用原生 <video>"),
      }),
    );
  }

  // 创意工坊下载调优（#595 P2）：并发闸 / -max-downloads / -cellid。宿主每次 spawn 现读设置，
  // 改这里后下一张壁纸即生效；同时提示 DepotDownloader 不读取 Windows WinINET 系统代理。
  function renderAdvancedWorkshopSection(ctx) {
    const { onWorkshopSetting, sel } = ctx;
    const set = typeof onWorkshopSetting === "function" ? onWorkshopSetting : null;
    const curMax = WORKSHOP_CONCURRENCY_VALUES.includes(sel.workshopMaxConcurrent) ? sel.workshopMaxConcurrent : 2;
    const curDl = WORKSHOP_MAX_DOWNLOADS_VALUES.includes(sel.workshopMaxDownloads) ? sel.workshopMaxDownloads : 0;
    return React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-picker__subdivider", "aria-hidden": "true" }),
      React.createElement("div", { className: "we-picker__hint we-picker__label" }, weT("创意工坊下载")),
      switchRow(weT("显示下载任务面板"), sel.workshopShowTasks !== false, (e) => {
        if (set) set("workshopShowTasks", e.target.checked === true);
      }, {
        key: "workshop-show-tasks",
        hint: weT("创意工坊的“下载任务”列表"),
      }),
      React.createElement("div", { className: "we-picker__ctl" },
        ctlText(weT("并发下载数"), weT("同时运行的 DepotDownloader 进程数（默认 2，最少 1）")),
        React.createElement("select", {
          className: "we-picker__select", value: String(curMax), disabled: !set, "aria-label": weT("并发下载数"),
          onChange: (e) => { if (set) set("workshopMaxConcurrent", Number(e.target.value)); },
        }, WORKSHOP_CONCURRENCY_VALUES.map((v) => React.createElement("option", { key: String(v), value: String(v) }, String(v)))),
      ),
      React.createElement("div", { className: "we-picker__ctl" },
        ctlText(weT("单任务分片下载数"), weT("DepotDownloader -max-downloads（0 不传，可选 4、8、12、16）")),
        React.createElement("select", {
          className: "we-picker__select", value: String(curDl), disabled: !set, "aria-label": weT("单任务分片下载数"),
          onChange: (e) => { if (set) set("workshopMaxDownloads", Number(e.target.value)); },
        }, WORKSHOP_MAX_DOWNLOADS_VALUES.map((v) => React.createElement("option", { key: String(v), value: String(v) },
          v === 0 ? weT("默认（不传）") : String(v)))),
      ),
      React.createElement("div", { className: "we-picker__ctl" },
        ctlText(weT("下载 CellID"), weT("DepotDownloader -cellid（仅数字 1–4 位；留空自动选择）")),
        React.createElement("input", {
          className: "we-picker__text", type: "text", inputMode: "numeric", maxLength: 4,
          value: sel.workshopCellId || "", placeholder: weT("自动（留空）"), disabled: !set, "aria-label": weT("下载 CellID"),
          onChange: (e) => { if (set) set("workshopCellId", e.target.value); },
        }),
      ),
      React.createElement("div", { className: "we-picker__hint" },
        weT("DepotDownloader 不读取 Windows 系统 WinINET 代理；如需代理，请设置 HTTP_PROXY / HTTPS_PROXY 环境变量。")),
    );
  }

  function renderAdvancedAdapterSection(ctx) {
    const { onAdapterTarget, sel } = ctx;
    return React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-picker__ctl" },
        ctlText(weT("适配目标"), weT("自动检测 · 手选可覆盖"),
          weT("适配目标决定四件事：网页壁纸载荷走哪个源（有无能力头栅栏）、桌面壳材质规则是否生效、窗口失焦暂停是否适用、面板哪些行可用。默认自动检测，检测不准时可手选覆盖（手选优先）。")),
        React.createElement("select", {
          className: "we-picker__select",
          value: ADAPTER_TARGET_VALUES.includes(sel.adapterTarget) ? sel.adapterTarget : "auto",
          onChange: onAdapterTarget,
          "aria-label": weT("适配目标"),
        },
          ADAPTER_TARGET_VALUES.map((t) =>
            React.createElement("option", { key: t, value: t }, ADAPTER_LABELS[t] || t)),
        ),
      ),
      // 状态行只反映**检测**（与手选无关），且必须与宿主 mediaOriginNeeded 的
      // 三分支逐条对齐 —— 否则文案会说错载荷到底走哪个源：栅栏 ⇒ 独立媒体源；
      // 无栅栏的桌面形态（Electron UA）**仍然**走独立媒体源（安全默认）；只有
      // 原生浏览器才走应用源。desktop/fence 取自 adapterCaps（最终目标 + 上报）。
      React.createElement("div", { className: "we-picker__hint", key: "adapter-detected" },
        weT("检测到：{target}{suffix}", {
          target: weT(adapterDetectedLabel()),
          suffix: adapterCaps().fence
            ? weT(" · 有能力头栅栏（网页壁纸走独立媒体源）")
            : adapterCaps().desktop
              ? weT(" · 无栅栏的桌面形态（网页壁纸仍走独立媒体源）")
              : weT(" · 无栅栏（网页壁纸走应用源）"),
        })),
      adapterMismatchWarning() && React.createElement("div", { className: "we-picker__hint", key: "adapter-warn" },
        adapterMismatchWarning()),
    );
  }

  function renderAdvancedCacheSection(ctx) {
    const { onCacheDirDraft, onCancelEditCacheDir, onStartEditCacheDir, sel,
      onCacheDirBrowseInput, onCacheDirBrowseGo, onCacheDirBrowseEnter, onCacheDirBrowseUp, onPickCacheDir, onCloseCacheDirBrowse,
      onUploadDirDraft, onCancelEditUploadDir, onStartEditUploadDir,
      onWeAssetsDirDraft, onCancelEditWeAssetsDir, onStartEditWeAssetsDir } = ctx;
    const browse = sel.cacheDirBrowse;
    return React.createElement(React.Fragment, null,
    // ── 存储与资源路径：三个目录的语义与迁移策略不同，放在同一张系统卡里但各自成组说明：
    //    · 缓存位置（cacheDir）：转码 / faststart / 静态帧 / 预览 / 媒体桥缓存，**可再生**，
    //      可迁移、可随时删；支持目录浏览器。来源 /cache-dir。
    //    · 自定义壁纸存储位置（uploadDir）：用户上传与自有工坊下载的壁纸，**不是缓存**；
    //      保存默认迁移已有文件，需备份。来源 /upload-dir。
    //    · 官方资源路径（weAssetsDir）：只读指向 WE 安装目录 assets（或其拷贝），也可自动探测；
    //      不迁移、不复制，也不是缓存。来源 /we-assets-dir。
    //    三者都住宿主 config.json，不在客户端 KINDS / 预设 / 页签重置里；搬 UI 不改键与接口。──
    React.createElement("div", { className: "we-picker__section" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("存储与资源路径")),
      ),
      React.createElement("div", { className: "we-picker__uploads" },
      React.createElement("span", { className: "we-picker__hint we-picker__label" }, weT("缓存位置")),
      React.createElement("div", { className: "we-picker__row" },
        React.createElement("span", { className: "we-picker__hint we-picker__label" }, weT("缓存目录")),
        React.createElement("span", {
          className: "we-picker__uploads-path",
        }, sel.inventory.cacheDir || "—"),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          disabled: sel.cacheDirBusy,
          onClick: onStartEditCacheDir,
        }, weT("更改")),
      ),
      // 目录浏览器开着时草稿行让位（地址栏就在浏览器里，两行输入框互相打架）；
      // 选中后浏览器收起、草稿行带着填好的路径回来，保存/迁移语义不变。
      sel.editingCacheDir && !browse && React.createElement("div", { className: "we-picker__row" },
        React.createElement("input", {
          className: "we-picker__text", type: "text",
          value: sel.cacheDirDraft,
          placeholder: weT("绝对路径，如 D:\\WallpaperEngineCache"),
          onInput: onCacheDirDraft,
          onKeyDown: (e) => {
            if (e.key === "Enter") changeCacheDir(sel.cacheDirDraft, true);
            if (e.key === "Escape") onCancelEditCacheDir();
          },
        }),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          disabled: sel.cacheDirBusy,
          onClick: () => changeCacheDir(sel.cacheDirDraft, true),
        }, weT("保存")),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onCancelEditCacheDir,
        }, weT("取消")),
      ),
      // 目录浏览器：宿主列目录（GET /cache-dir/browse），这里只管点着进出 ——
      // 客户端不做路径拼接，条目的 path 原样回传问下一级。选中 = 把地址栏（或最后
      // 到达的一级）填进草稿，走既有保存链。
      browse && React.createElement("div", { className: "we-dirpick" },
        React.createElement("div", { className: "we-dirpick__bar" },
          React.createElement("input", {
            className: "we-picker__text we-dirpick__path", type: "text",
            value: browse.display || "",
            placeholder: weT("绝对路径，如 D:\\WallpaperEngineCache"),
            onInput: onCacheDirBrowseInput,
            onKeyDown: (e) => {
              if (e.key === "Enter") onCacheDirBrowseGo();
              if (e.key === "Escape") onCloseCacheDirBrowse();
            },
          }),
          React.createElement("button", {
            className: "we-picker__btn", type: "button",
            disabled: !browse.parent || browse.loading,
            title: weT("上一级"),
            onClick: onCacheDirBrowseUp,
          }, weT("上一级")),
        ),
        React.createElement("div", { className: "we-dirpick__chips" },
          React.createElement("button", {
            className: "we-picker__btn we-dirpick__chip", type: "button",
            disabled: browse.loading,
            onClick: () => onCacheDirBrowseEnter(""),
          }, weT("此电脑")),
          browse.home && React.createElement("button", {
            className: "we-picker__btn we-dirpick__chip", type: "button",
            disabled: browse.loading,
            onClick: () => onCacheDirBrowseEnter(browse.home),
          }, weT("主目录")),
          sel.inventory.cacheDir && React.createElement("button", {
            className: "we-picker__btn we-dirpick__chip", type: "button",
            disabled: browse.loading,
            onClick: () => onCacheDirBrowseEnter(sel.inventory.cacheDir),
          }, weT("当前缓存位置")),
        ),
        React.createElement("div", { className: "we-dirpick__list" },
          browse.loading && React.createElement("div", { className: "we-dirpick__empty" },
            weT("正在读取目录…")),
          !browse.loading && browse.error && React.createElement("div", { className: "we-picker__error" },
            browse.error),
          !browse.loading && !browse.error && !browse.dirs.length && React.createElement("div", { className: "we-dirpick__empty" },
            weT("没有子目录")),
          !browse.loading && browse.dirs.map((d, i) => {
            // 条目形状防御：宿主契约是 { name, path }，但万一拿到裸字符串（服务端形态
            // 漂移）也能渲染出名字、点进去 —— 空行比报错更难排查。
            const label = typeof d === "string" ? d : String((d && d.name) || (d && d.path) || "");
            const path = typeof d === "string" ? d : String((d && d.path) || "");
            return React.createElement("button", {
              key: path || label || i, type: "button", className: "we-dirpick__item",
              title: path,
              onClick: () => onCacheDirBrowseEnter(path),
            }, label || "—");
          }),
        ),
        browse.truncated && React.createElement("div", { className: "we-picker__hint" },
          weT("目录项过多，仅显示部分")),
        React.createElement("div", { className: "we-dirpick__foot" },
          React.createElement("span", {
            className: "we-picker__hint we-dirpick__sel", title: browse.display || "",
          }, browse.display || "—"),
          React.createElement("button", {
            className: "we-picker__btn", type: "button",
            disabled: browse.loading || !(String(browse.display || "").trim() || browse.path),
            onClick: onPickCacheDir,
          }, weT("选择此目录")),
          React.createElement("button", {
            className: "we-picker__btn", type: "button",
            onClick: onCloseCacheDirBrowse,
          }, weT("取消")),
        ),
      ),
      React.createElement("div", { className: "we-picker__row" },
        React.createElement("span", { className: "we-picker__hint" },
          weT("已有缓存会迁移到新位置")),
        React.createElement("span", { className: "we-picker__hint" },
          weT("缓存可再生，随时可删")),
      ),
      sel.cacheDirNote && React.createElement("div", { className: "we-picker__hint" },
        sel.cacheDirNote),
      sel.cacheDirError && React.createElement("div", { className: "we-picker__error" },
        sel.cacheDirError),
      ),
      // 用户自有的自定义壁纸（上传 / 下载 / 手工拷入的 WE 工程）。与缓存分开说明：
      // 它不能靠缓存重建恢复；保存会按迁移接口搬已有文件，需要备份。
      React.createElement("div", { className: "we-picker__uploads" },
      React.createElement("span", { className: "we-picker__hint we-picker__label" }, weT("自定义壁纸存储位置")),
      React.createElement("div", { className: "we-picker__row" },
        React.createElement("span", {
          className: "we-picker__uploads-path",
        }, sel.inventory.uploadDir || "—"),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          disabled: sel.uploading,
          onClick: onStartEditUploadDir,
        }, weT("更改")),
      ),
      sel.editingUploadDir && React.createElement("div", { className: "we-picker__row" },
        React.createElement("input", {
          className: "we-picker__text", type: "text",
          value: sel.uploadDirDraft,
          placeholder: weT("绝对路径，如 D:\\MyWallpapers"),
          onInput: onUploadDirDraft,
          onKeyDown: (e) => {
            if (e.key === "Enter") changeUploadDir(sel.uploadDirDraft, true);
            if (e.key === "Escape") onCancelEditUploadDir();
          },
        }),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          disabled: sel.uploading,
          onClick: () => changeUploadDir(sel.uploadDirDraft, true),
        }, weT("保存")),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onCancelEditUploadDir,
        }, weT("取消")),
      ),
      React.createElement("div", { className: "we-picker__row" },
        React.createElement("span", { className: "we-picker__hint" },
          weT("已有文件会迁移到新位置")),
        React.createElement("span", { className: "we-picker__hint" },
          weT("支持 ~ 表示用户主目录")),
      ),
      sel.uploadDirError && React.createElement("div", { className: "we-picker__error" },
        sel.uploadDirError),
      ),
      // 官方资源（local-assets）：场景实时渲染的 util、particle、gradient 贴图与字体。
      // 只从本机只读引用，不复制 / 不上传，也不随缓存迁移或清理。
      React.createElement("div", { className: "we-picker__uploads" },
      React.createElement("span", { className: "we-picker__hint we-picker__label" }, weT("官方资源路径")),
      React.createElement("div", { className: "we-picker__row" },
        React.createElement("span", {
          className: "we-picker__uploads-path",
        }, sel.inventory.weAssetsDir || "—"),
        // 自动从探测到的 WE 安装目录带出的值要标注，否则用户没填过却看到路径，
        // 会误以为是插件写错 / 遗留配置。
        sel.inventory.weAssetsSource === "auto" && React.createElement("span", {
          className: "we-picker__hint",
        }, weT("（自动探测）")),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onStartEditWeAssetsDir,
        }, sel.inventory.weAssetsDir ? weT("更改") : weT("设置")),
      ),
      sel.editingWeAssetsDir && React.createElement("div", { className: "we-picker__row" },
        React.createElement("input", {
          className: "we-picker__text", type: "text",
          value: sel.weAssetsDirDraft,
          placeholder: weT("WE assets 绝对路径，留空保存=清除"),
          onInput: onWeAssetsDirDraft,
          onKeyDown: (e) => {
            if (e.key === "Enter") changeWeAssetsDir(sel.weAssetsDirDraft);
            if (e.key === "Escape") onCancelEditWeAssetsDir();
          },
        }),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: () => changeWeAssetsDir(sel.weAssetsDirDraft),
        }, weT("保存")),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onCancelEditWeAssetsDir,
        }, weT("取消")),
      ),
      React.createElement("div", { className: "we-picker__row" },
        React.createElement("span", { className: "we-picker__hint" },
          sel.inventory.weAssetsAvailable
            ? weT("已启用 · 场景实时渲染取官方像素")
            : (sel.inventory.weAssetsDir
              ? weT("目录不可用（缺 materials/），场景实时渲染走程序化复刻")
              : weT("未配置 · 场景实时渲染贴图走程序化复刻"))),
        React.createElement("span", { className: "we-picker__hint" },
          weT("指向 Wallpaper Engine 安装目录的 assets（或其拷贝）")),
      ),
      !sel.inventory.weAssetsAvailable && React.createElement("div", { className: "we-picker__row" },
        React.createElement("span", { className: "we-picker__hint" },
          weT("未配置时场景壁纸的 WE 内置字体（fonts/ 等）也会回落系统字体，文字会变样")),
      ),
      sel.weAssetsError && React.createElement("div", { className: "we-picker__error" },
        sel.weAssetsError,
      ),
      ),
    ),
    );
  }

  function renderAdvancedDiagSection(ctx) {
    const { onToggleLiveDiag, sel } = ctx;
    if ((sel.type !== "scene" && sel.type !== "web") || sel.sceneLive === false) return null;
    return React.createElement(React.Fragment, null,
      React.createElement("div", { className: "we-picker__subdivider", "aria-hidden": "true" }),
      switchRow(
        weT("live 诊断日志"), liveDiagVerbose(), onToggleLiveDiag, {
          key: "scene-live-diag",
          hint: weT("本会话有效 · 逐秒心跳读数"),
          tooltip: weT("开启后每秒记录一次渲染页心跳读数（fps / running / 暂停原因）与准备、领养、判失败事件；同时写入浏览器控制台和宿主诊断缓冲（GET /wallpaper-engine/diag-log）。排查 live 掉帧/降级时用，平时关着。"),
        }),
    );
  }

export { renderAdvancedBrowsingSection, renderAdvancedCompatSection, renderAdvancedAdapterSection, renderAdvancedWorkshopSection, renderAdvancedCacheSection, renderAdvancedDiagSection };

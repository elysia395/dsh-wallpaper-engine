/**
 * 「播放」页签的节渲染器（从 src/panel-tabs.js 按域拆出）：滑块 / 实时帧 / 出图来源。
 * 转码进度 / 播放与出图 / 画面取景：倍速/帧率上限与适配/翻转两节 P-D S3d 起住在
 * packages/media-bridge 的浏览器半边（注册表续接）；renderEffectsTab 仍在组装点，只留空态与节外壳。
 * 本节渲染器从 src/panel-tabs.js 按域搬出，函数体逐字未改；内联顺序见 scripts/build-client.mjs（排在组装点之前）。
 */
  // #633 回退：webwallgl 固定 3.4.0，该版本没有 ScriptTrustMode / scriptTrust 选项。
  // 保留既有选中值与接线，待升级到修复版引擎后恢复；当前面板禁用并明确提示旧版行为。
  const SCRIPT_TRUST_ENGINE_SUPPORTED = false;
  // ── 画面滤镜卡片（模糊 / 亮度 / 对比度 / 饱和度 + 右侧实时生效与一键复位）──
  function renderEffectsSlidersSection(ctx) {
    const { onBackgroundBrightness, onBackgroundContrast, onBackgroundSaturate, onWallpaperBlur, sel } = ctx;
    const resetFilters = () => {
      if (typeof onWallpaperBlur === "function") onWallpaperBlur(0);
      if (typeof onBackgroundBrightness === "function") onBackgroundBrightness(100);
      if (typeof onBackgroundContrast === "function") onBackgroundContrast(100);
      if (typeof onBackgroundSaturate === "function") onBackgroundSaturate(100);
    };
    return React.createElement("div", { className: "we-picker__section", key: "fx-filters" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("画面滤镜")),
        React.createElement("span", { className: "we-section-head-meta" },
          React.createElement("span", null, weT("实时生效")),
          React.createElement("button", {
            type: "button",
            className: "we-section-reset-btn",
            title: weT("恢复画面滤镜为默认值"),
            "aria-label": weT("重置画面滤镜"),
            onClick: resetFilters,
          }, "↺"),
        ),
      ),
      SliderRow(weT("壁纸模糊"), 0, 60, 1, sel.wallpaperBlur, onWallpaperBlur, "px"),
      SliderRow(weT("亮度"), 40, 160, 5, sel.backgroundBrightness, onBackgroundBrightness, "%"),
      SliderRow(weT("对比度"), 40, 200, 5, sel.backgroundContrast, onBackgroundContrast, "%"),
      SliderRow(weT("饱和度"), 0, 200, 5, sel.backgroundSaturate, onBackgroundSaturate, "%"),
    );
  }

  // ── 画面取景滑块（水平 / 垂直 / 缩放），由「构图与适配」卡组合渲染 ──
  function renderEffectsFramingControls(ctx) {
    const { onLayerPositionX, onLayerPositionY, onLayerReset, onLayerScale, sel } = ctx;
    return React.createElement(React.Fragment, null,
      SliderRow(weT("水平"), 0, 100, 1, sel.layerPositionX, onLayerPositionX, "%", "layer-pos-x", {
        tooltip: weT("整屏百分比偏移：50 = 中心，0/100 = 两端（与 Wallpaper Engine 自带的同名滑条同义）；双击标签回中心。"),
        numberEdit: true,
        onLabelDoubleClick: () => onLayerReset("x"),
      }),
      SliderRow(weT("垂直"), 0, 100, 1, sel.layerPositionY, onLayerPositionY, "%", "layer-pos-y", {
        tooltip: weT("整屏百分比偏移：50 = 中心，0/100 = 两端（与 Wallpaper Engine 自带的同名滑条同义）；双击标签回中心。"),
        numberEdit: true,
        onLabelDoubleClick: () => onLayerReset("y"),
      }),
      SliderRow(weT("缩放"), 50, 150, 1, sel.layerScale, onLayerScale, "%", "layer-scale", {
        tooltip: weT("100 = 原大小；95 = 缩到 95%（四周露出页面底色）；105 = 放大到 105%；双击标签回 100%。"),
        numberEdit: true,
        onLabelDoubleClick: () => onLayerReset("s"),
      }),
    );
  }

  // ── 底色与遮罩卡片（壁纸透明度 / 暗化 / 对话区薄纱）──
  function renderEffectsScrimSection(ctx) {
    const { onScrim, onWallpaperOpacity, sel } = ctx;
    return React.createElement("div", { className: "we-picker__section", key: "fx-scrim" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("底色与遮罩")),
        React.createElement("span", { className: "we-section-head-meta" }, weT("增强可读性")),
      ),
      SliderRow(weT("壁纸透明度"), 0, 90, 5, sel.wallpaperOpacity, onWallpaperOpacity, "%", "wallpaper-opacity", {
        tooltip: weT("壁纸向原生底色淡出（浅色纯白 / 深色纯黑）；透明生效时壁纸层会垫这层原生底色，以保证玻璃模糊不被透明背景破坏。场景壁纸的垫底实时帧会在实时画面出场后退场，不会在淡出时透出来"),
      }),
      SliderRow(weT("暗化"), 0, 90, 5, Math.round(sel.scrim * 100), onScrim, "%"),
    );
  }

  /**
   * 长视频的「单文件上限」：低频设置，收进「播放 → 实时渲染 → 渲染高级参数」，
   * 不再占据壁纸库的自定义壁纸区。只出现在设置页（侧栏档不画）；handler 由主包 ctx 注入。
   * 哪怕当前没有启用壁纸也保留入口（见 renderEffectsTab 的空态），否则首次上传大文件会无处调档。
   */
  function renderEffectsUploadLimitSection(ctx) {
    const { sel, onUploadMaxBytes, surface } = ctx;
    if (surface === "sidebar" || typeof onUploadMaxBytes !== "function") return null;
    const limits = UPLOAD_LIMIT_VALUES;
    const currentBytes = uploadLimitOf(sel.uploadMaxBytes);
    return React.createElement("div", { className: "we-picker__ctl", key: "upload-max-bytes" },
      ctlText(weT("单文件上限"),
        currentBytes === limits[0]
          ? weT("抽帧转码可用；单个视频超过上限时会被拒绝")
          : weT("大文件档已停用抽帧转码；切回 512MB 档后恢复原设置")),
      React.createElement("select", {
        className: "we-picker__select",
        value: String(currentBytes),
        disabled: sel.uploading === true,
        title: weT("选择更大的档位会停用帧率上限的抽帧转码；超限文件不可选，但不会被删除"),
        "aria-label": weT("单文件上限"),
        onChange: (e) => {
          const next = Number(e.target.value);
          if (limits.includes(next)) onUploadMaxBytes(next);
        },
      }, limits.map((bytes) => React.createElement("option", { key: String(bytes), value: String(bytes) },
        bytes === limits[0]
          ? weT("{limit}（默认）", { limit: uploadLimitLabel(bytes) })
          : uploadLimitLabel(bytes)))),
    );
  }

  /** 只含上传上限的「渲染高级参数」折叠（无实时渲染参数时 / 空态仍可调档）。 */
  function renderEffectsUploadLimitFold(ctx) {
    const row = renderEffectsUploadLimitSection(ctx);
    if (!row) return null;
    return React.createElement("details", { className: "we-picker__adv-fold", key: "fx-live-adv" },
      React.createElement("summary", null, weT("渲染高级参数")),
      React.createElement("div", { className: "we-picker__adv-fold-body" }, row),
    );
  }

  function renderEffectsLiveSection(ctx) {
    const { onLiveBootDelay, onPlaybackMode, onSceneAntiAliasing, onSceneScriptTrust, onSceneAutoQuality, onSceneLiveFps, onSceneRenderQuality, onSceneRenderDpr, onToggleSceneLive, onStartPaused, sel } = ctx;
    // 启动时暂停只决定「每次启动那一拍」的播放意图，对所有壁纸类型生效，与节能无关；
    // 它从已撤掉的「系统 → 省电」移到这里，仍留在播放页实时渲染卡。非实时壁纸没有
    // 实时渲染控件，但为了不丢掉所有壁纸共用的启动选项，只呈现这张卡里的这一行。
    const startPausedRow = typeof onStartPaused === "function" && switchRow(weT("启动时暂停"), sel.startPaused === true, onStartPaused, {
      key: "start-paused",
      hint: weT("重启后从暂停开始"),
      tooltip: weT("开启后每次重启 DSH 都从暂停状态开始（即使退出前正在播放）；已选壁纸与其他设置保留，点「播放」即可继续。关闭则维持启动即播放。"),
    });
    const liveCapable = sel.type === "scene" || sel.type === "web";
    const uploadLimitRow = renderEffectsUploadLimitSection(ctx);
    // 播放模式（#578）：background = 只作背景（不注入指针、不拉系统音频）；interactive = 旧行为。
    const playbackMode = sel.playbackMode === "interactive" ? "interactive" : "background";
    const playbackModeRow = onPlaybackMode && React.createElement("div", { className: "we-picker__ctl", key: "playback-mode" },
      ctlText(weT("播放模式"),
        weT("背景模式关闭指针注入与系统音频反应；场景内置音频 / 模拟频谱仍在"),
        weT("背景模式（推荐）：壁纸只作背景，不向页面注入鼠标指针事件，也不轮询系统音频频谱（宿主音频采集一并停止）；场景内置音频 / 模拟频谱不受影响。交互模式：恢复指针注入与系统音频反应。Now Playing 曲目元数据不受影响。")),
      React.createElement("select", {
        className: "we-picker__select",
        value: playbackMode,
        "aria-label": weT("播放模式"),
        onChange: (e) => typeof onPlaybackMode === "function" && onPlaybackMode(e.target.value),
      },
        React.createElement("option", { value: "background" }, weT("背景模式（推荐）")),
        React.createElement("option", { value: "interactive" }, weT("交互模式")),
      ),
    );
    if (!liveCapable) {
      const uploadLimitFold = renderEffectsUploadLimitFold(ctx);
      if (!startPausedRow && !uploadLimitFold && !playbackModeRow) return null;
      return React.createElement("div", { className: "we-picker__section", key: "fx-live" },
        React.createElement("div", { className: "we-picker__section-head" },
          React.createElement("span", { className: "we-picker__section-label" }, weT("实时渲染")),
        ),
        playbackModeRow,
        startPausedRow,
        uploadLimitFold,
      );
    }
    // 只用来改写这一行的 hint —— 检测到软渲染时说明「自动档压了什么」。
    // 面板可能在隔离台架里渲染（那里没有实时管线），所以按 typeof 兜底而不是直接调。
    const softRender = typeof liveSoftRenderProbeNow === "function" ? liveSoftRenderProbeNow() === true : false;
    const hasLiveSrc = Boolean(sel.sceneLiveSrc || sel.webLiveSrc);
    // 本壁纸当前是否有 SceneScript 跳过 / 隔离失败的提示（心跳读到后写入的会话内提示）。
    const scriptNotice = typeof liveScriptNoticeOf === "function" && sel.type === "scene"
      ? liveScriptNoticeOf(sel) : "";
    // SceneScript 信任档：按壁纸 id 读。**缺键 / 未知 = trusted（兼容优先的运行时回退）**；
    // 用户可按壁纸显式覆盖为 isolated（实验）或 off（仅静态）。
    const scriptTrust = sel.sceneScriptTrust && typeof sel.sceneScriptTrust === "object"
      ? sel.sceneScriptTrust[String(sel.id || "")]
      : "";
    const curScriptTrust = scriptTrust === "off" || scriptTrust === "isolated" ? scriptTrust : "trusted";
    return React.createElement("div", { className: "we-picker__section", key: "fx-live" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("实时渲染")),
      ),
      scriptNotice && React.createElement("div", { className: "we-picker__current-error", key: "scene-script-notice" }, scriptNotice),
      playbackModeRow,
      switchRow(
        sel.type === "web" ? weT("网页实时渲染") : weT("场景实时渲染"),
        sel.sceneLive === true, onToggleSceneLive, {
        key: "scene-live",
        hint: weT("WebGL 实时渲染 · 失败自动降级"),
        tooltip: sel.type === "web"
          ? weT("网页壁纸由 WebWallGL 加载并注入 WE API（音频/属性监听等），严格沙箱隔离（不继承宿主权限）；加载失败或运行失联时自动退回兼容 iframe。重新开启会重试此前失败的壁纸")
          : weT("场景壁纸由 WebWallGL 实时渲染（粒子/脚本/视差/包内音频）；加载失败或运行失联时自动退回内嵌视频 / 实时帧。重新开启会重试此前失败的壁纸"),
      }),
      sel.sceneLive === true && hasLiveSrc
        && React.createElement("div", { className: "we-picker__ctl", key: "scene-live-fps" },
        ctlText(weT("实时渲染帧率"), weT("渲染 fps · 越低越省电")),
        React.createElement("div", { className: "we-picker__seg" },
          SCENE_LIVE_FPS_VALUES.map((f) =>
            React.createElement("button", {
              key: f,
              className: "we-picker__btn we-picker__rate" + (sel.sceneLiveFps === f ? " we-picker__rate--active" : ""),
              type: "button",
              onClick: () => onSceneLiveFps(f),
            }, f + "fps"),
          ),
        ),
      ),
      startPausedRow,
      (sel.sceneLive === true || uploadLimitRow) && React.createElement("details", { className: "we-picker__adv-fold", key: "fx-live-adv" },
        React.createElement("summary", null, weT("渲染高级参数")),
        React.createElement("div", { className: "we-picker__adv-fold-body" },
          sel.sceneLive === true && React.createElement("div", { className: "we-picker__ctl", key: "live-boot-delay" },
            ctlText(weT("启动最长等待时间")),
            React.createElement("div", { className: "we-picker__seg" },
              [0, 3, 5, 10].map((secs) =>
                React.createElement("button", {
                  key: secs,
                  className: "we-picker__btn we-picker__rate" + (Number(sel.liveBootDelay) === secs ? " we-picker__rate--active" : ""),
                  type: "button",
                  onClick: () => onLiveBootDelay(secs),
                }, secs === 0 ? weT("立即") : "≤" + secs + "s"),
              ),
            ),
          ),
          sel.sceneLive === true && hasLiveSrc && switchRow(weT("自动画质"), sel.sceneAutoQuality === true, onSceneAutoQuality, {
            key: "scene-auto-quality",
            hint: weT("帧率不足时自动降画质"),
            tooltip: weT("帧率达不到上限的 85% 时，引擎会逐级降低后处理（发光 / 音频可视化 / 光晕）与粒子、关掉抗锯齿来保帧率 —— 弱 GPU 或高分辨率下可能一路降到「后处理全关」，看起来就像动态效果消失了。关掉本开关则保留全部效果、接受可能掉帧；默认开启"),
          }),
          sel.sceneLive === true && hasLiveSrc && React.createElement("div", { className: "we-picker__ctl", key: "scene-render-quality" },
            ctlText(weT("渲染画质"),
              softRender
                ? weT("检测到软件渲染：自动档会把画布 DPR 压到 0.5、贴图降到 0.6 档，4K 下看起来就是模糊；原始画质按设备像素渲染，代价是帧率（软渲染 4K 实测约 14fps）")
                : weT("自动 = 引擎按显卡与帧率自适应；原始 = 原始贴图 + 按设备像素渲染，更清晰也更吃性能")),
            React.createElement("select", {
              className: "we-picker__select",
              value: sel.sceneRenderQuality === "native" ? "native" : "auto",
              onChange: (e) => typeof onSceneRenderQuality === "function" && onSceneRenderQuality(e.target.value),
            },
              React.createElement("option", { value: "auto" }, weT("自动（推荐）")),
              React.createElement("option", { value: "native" }, weT("原始画质")),
            ),
          ),
          sel.sceneLive === true && hasLiveSrc && sel.sceneRenderQuality === "native" && React.createElement("div", { className: "we-picker__ctl", key: "scene-render-dpr" },
            ctlText(weT("渲染 DPR 上限"), weT("实际 DPR = min(设备 DPR, 上限)：1× = 按 CSS 像素（4K@100% 即原生分辨率）；0.75× 更省显存与帧率；1.5× 只在 HiDPI 屏生效，4K@100% 下仍是 1×")),
            React.createElement("select", {
              className: "we-picker__select",
              value: String(sel.sceneRenderDpr ?? 1),
              onChange: (e) => typeof onSceneRenderDpr === "function" && onSceneRenderDpr(e.target.value),
            },
              React.createElement("option", { value: "0.75" }, "0.75×"),
              React.createElement("option", { value: "1" }, "1×"),
              React.createElement("option", { value: "1.5" }, "1.5×"),
            ),
          ),
          // 抗锯齿（#550）：只在场景壁纸出现 —— 网页壁纸的画面在 iframe 里，引擎的 AA 对它没有意义。
          // 四档单选不叠加（引擎语义），逐档说明写在选项文字里；off 是引擎默认，升级后画面不变。
          sel.sceneLive === true && hasLiveSrc && sel.type === "scene" && React.createElement("div", { className: "we-picker__ctl", key: "scene-anti-aliasing" },
            ctlText(weT("抗锯齿"),
              weT("FXAA 平滑所有边缘（含纹理 alpha 边）；MSAA 只平滑几何边缘，与 WE 的 MSAA 语义一致；HDR 场景或驱动不支持所选 MSAA 时自动回退 FXAA；单选不叠加"),
              weT("默认关闭，与引擎默认一致。弱 GPU 上 FXAA 最省；MSAA 2× / 4× 的采样数更高、边缘更干净，代价是显存与填充率。显式选定的档不会被「自动画质」改掉，关掉「自动画质」可保住它与其他效果")),
            React.createElement("select", {
              className: "we-picker__select",
              value: SCENE_ANTIALIASING_VALUES.includes(sel.sceneAntiAliasing) ? sel.sceneAntiAliasing : "off",
              onChange: (e) => typeof onSceneAntiAliasing === "function" && onSceneAntiAliasing(e.target.value),
            },
              React.createElement("option", { value: "off" }, weT("关闭")),
              React.createElement("option", { value: "fxaa" }, "FXAA · " + weT("平滑所有边缘")),
              React.createElement("option", { value: "msaa2" }, "MSAA 2× · " + weT("只平滑几何边缘")),
              React.createElement("option", { value: "msaa4" }, "MSAA 4× · " + weT("只平滑几何边缘")),
            ),
          ),
          // SceneScript 信任档：WebWallGL 3.5 的引擎默认关闭脚本；sceneScriptTrust 属预设排除键，
          // 新装取 DEFAULTS 基线 {}（缺键 / 未知按 trusted 运行，兼容优先，与旧版一致），
          // 可按壁纸 id 显式改为 isolated（实验）/ off。
          sel.sceneLive === true && hasLiveSrc && sel.type === "scene" && React.createElement("div", { className: "we-picker__ctl", key: "scene-script-trust" },
            ctlText(weT("SceneScript 脚本"),
              !SCRIPT_TRUST_ENGINE_SUPPORTED
                ? weT("回退至 WebWallGL 3.4.0 后暂不支持脚本信任档：场景脚本按旧版方式运行，已保存的按壁纸选择会保留")
                : curScriptTrust === "trusted"
                  ? weT("兼容优先（默认）：脚本照常执行，动态文字与交互与旧版一致")
                  : curScriptTrust === "isolated"
                    ? weT("隔离实验档：Worker 沙箱兼容性有限，失败时保留静态画面并在诊断里提示")
                    : weT("已关闭：依赖脚本的动态文字与交互不会执行，只保留静态快照"),
              !SCRIPT_TRUST_ENGINE_SUPPORTED
                ? weT("WebWallGL 3.5.0 的 SceneScript 信任档依赖 3.5 的引擎沙箱。为规避 3.5.0 的 MDL 阴影 shader 导致场景无法渲染的问题，当前锁定 3.4.0：引擎没有 scriptTrust 选项，脚本按旧版方式执行，按壁纸保存的关闭 / 隔离档暂不生效，重新升级到包含修复的引擎后恢复。")
                : weT("WebWallGL 3.5.0 把引擎的 SceneScript 默认改为关闭；本插件为兼容优先默认按「完全信任」运行（与旧版及 Wallpaper Engine 的脚本行为一致）。可按壁纸单独切换，只影响当前这张壁纸。完全信任在主线程执行，脚本拥有与渲染页相同的权限，只对来源可信的壁纸开启；隔离运行在受限 Worker 沙箱中执行，目前存在兼容性缺口（动态文字字号、指针状态、部分引擎 API）；关闭后只保留静态快照。任何模式失败都不会让壁纸黑屏：引擎保留已渲染的静态画面，并在诊断与面板提示。若发现安全问题，请把对应壁纸改为关闭或隔离。")),
            React.createElement("select", {
              className: "we-picker__select",
              value: SCRIPT_TRUST_ENGINE_SUPPORTED ? curScriptTrust : "trusted",
              disabled: !SCRIPT_TRUST_ENGINE_SUPPORTED,
              "aria-label": weT("SceneScript 脚本"),
              onChange: (e) => typeof onSceneScriptTrust === "function" && onSceneScriptTrust(e.target.value),
            },
              React.createElement("option", { value: "trusted" }, weT("完全信任（兼容优先，默认）")),
              React.createElement("option", { value: "isolated" }, weT("隔离运行（实验）")),
              React.createElement("option", { value: "off" }, weT("关闭（仅静态画面）")),
            ),
          ),
          uploadLimitRow,
        ),
      ),
    );
  }

  function renderEffectsSourceSection(ctx) {
    const { onClearCustomFrame, onClearGpuFrame, onCustomFrameFile, onRecaptureGpuFrame, onRefreshFrame, sel, surface } = ctx;
    const sidebarSurface = surface === "sidebar";
    const isScene = sel.type === "scene";
    const isWeb = sel.type === "web";
    // 网页壁纸与场景壁纸共用**同一份**「静态帧」界面 —— 实时帧 / 出图来源 /
    // 自定义画面三行只在各自的适用条件下显示，行序与控件与场景逐字对齐。
    if (sidebarSurface || (!isScene && !isWeb)) return null;
    const wid = String(sel.id || "");
    const sceneWithFrame = isScene && Boolean(sel.sceneFrameUrl);
    const webWithFrame = isWeb && Boolean(sel.liveFrame);
    const gpuPinnedHere = gpuFrameUi.wid === wid && gpuFrameUi.pinned;
    const customExists = frameVariantCount(sel, wid) === FRAME_VARIANTS.length;
    const variantNow = Number(sel.frameVariants && sel.frameVariants[wid]) || 0;
    // web 的实时帧预览：自定义档显示自定义画面，其余显示 live 抓帧。时间戳只在
    // 抓帧 / 清除时换（liveFramePreviewSrc 维护），不在每次 render 上换 —— 否则拖滑杆
    // 的每个 emit 都会重新取一次 no-store 的图。
    const webPreview = typeof liveFramePreviewSrc === "function" ? liveFramePreviewSrc(sel) : "";
    const showRealtime = webWithFrame || (sceneWithFrame && (gpuPinnedHere || liveRenderEnabled(sel)));
    return React.createElement("div", { className: "we-picker__section", key: "fx-source" },
      React.createElement("div", { className: "we-picker__section-head" },
        React.createElement("span", { className: "we-picker__section-label" }, weT("出图与抓帧")),
      ),
      // 出图来源：场景在有自定义画面且实时渲染没开时可切；web 有自定义画面时可切（实时帧 ⇄ 自定义画面）。
      ((isScene && sel.sceneFrameUrl && !liveRenderEnabled(sel)) || (isWeb && customExists))
        && React.createElement("div", { className: "we-picker__ctl" },
        ctlText(weT("出图来源"), weT("这张画面从哪来"),
          isWeb
            ? weT("网页壁纸「这张画面从哪来」：实时画面（实时抓帧缓存，没有就回作者预览图）与自定义画面（手动导入的截图）两档。点一次切换一次，选择记忆在当前壁纸上。")
            : weT("场景壁纸「这张画面从哪来」。两档：**实时画面**（有抓帧就用它，没有则留空）与**自定义画面**（手动导入的截图）。点一次切换一次，选择记忆在当前壁纸上。实时渲染生效时本行不显示（那时画面来自实时渲染，切这里不会生效）")),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onRefreshFrame, "aria-label": weT("切换出图来源"),
        }, weT("切换")),
        React.createElement("span", { className: "we-picker__hint we-picker__value" },
          (() => {
            const v = Number(sel.frameVariants && sel.frameVariants[wid]) || 0;
            const i = Math.max(0, FRAME_VARIANTS.findIndex((f) => f.id === v));
            return weT("第 {n}/{total} 档 · {label}", { n: i + 1, total: frameVariantCount(sel, wid), label: weT(FRAME_VARIANTS[i].label) });
          })()),
      ),
      showRealtime && React.createElement("div", { className: "we-picker__ctl we-picker__ctl--wrap" },
        ctlText(weT("实时帧"),
          isWeb
            ? (liveRenderEnabled(sel) ? weT("实时渲染中 · 可随时抓一张") : weT("实时渲染已关闭：打开后再抓帧"))
            : gpuPinnedHere
              ? weT("已抓帧 · 优先于全部画面档位")
              : weT("实时渲染中 · 可随时抓一张"),
          isWeb
            ? weT("网页壁纸的实时帧：实时渲染起来后自动抓一张存到 `live-frames/`，重启 / 切换途中先用它占位；切到自定义画面档时不再使用。「重新截」立刻按**当前**画面重抓一张（抓不到时原样保留）；「清除实时帧」删掉缓存、回到作者预览图垫底。纯 DOM / CSS 排版页没有主画布，抓不到属于正常边界。")
            : weT("实时渲染成功后会自动抓帧缓存这一帧（<key>_gpu.png），它优先于「出图来源」的自动档；切换壁纸途中、以及 live 首帧出来之前，屏幕上显示的就是它。「重新截」会按**当前**画面重抓一张（已存在的缓存会被替换，抓不到则原样保留）；「清除 GPU 帧」删掉缓存、回到「自动」：没有实时画面时是空态（不再**合成**任何「猜」出来的图）；唯一的例外是该帧连**加载都失败**、而壁纸有工程预览图时，退到预览图垫底（作者随包发布的图）。")),
        isWeb
          ? (webPreview && React.createElement("img", {
            // key 跟地址走：没有它时 React 复用同一 DOM 节点、只换 src，
            // 而 onError 写下的内联 display:none 不会自己消失 ⇒ 一次 204 之后
            // 缩略图永久隐身（重新截 / 换壁纸都救不回来）。
            key: webPreview,
            className: "we-picker__frame-shot",
            src: webPreview,
            alt: weT("当前壁纸实时帧预览"),
            title: weT("当前壁纸的实时帧（就是切换途中 / live 首帧前显示的那张静帧）"),
            onLoad: (e) => { try { e.currentTarget.style.display = ""; } catch { /* ignore */ } },
            onError: (e) => { try { e.currentTarget.style.display = "none"; } catch { /* ignore */ } },
          }))
          : (gpuPinnedHere && React.createElement("img", {
            className: "we-picker__frame-shot",
            src: framePreviewSrc(sel),
            alt: weT("当前壁纸实时帧预览"),
            title: weT("当前壁纸的实时帧（就是切换途中 / live 首帧前显示的那张静帧）{size}", { size: gpuFrameUi.w > 0 && gpuFrameUi.h > 0 ? " · " + gpuFrameUi.w + "×" + gpuFrameUi.h : "" }),
          })),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onRecaptureGpuFrame,
          disabled: gpuFrameUi.recapturing, "aria-label": weT("重新截取当前壁纸实时帧"),
        }, gpuFrameUi.recapturing ? weT("抓帧中…") : weT("重新截")),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onClearGpuFrame, "aria-label": isWeb ? weT("清除网页壁纸实时帧缓存") : weT("清除 GPU 实时帧缓存"),
        }, isWeb
          ? (gpuFrameUi.busy ? weT("清除中…") : weT("清除实时帧"))
          : (gpuFrameUi.busy ? weT("清除中…") : weT("清除 GPU 帧"))),
        !isWeb && gpuPinnedHere && gpuFrameUi.w > 0
          && React.createElement("span", { className: "we-picker__hint we-picker__value" },
            gpuFrameUi.w + "×" + gpuFrameUi.h),
        gpuFrameUi.error
          && React.createElement("div", { className: "we-picker__hint" }, gpuFrameUi.error),
      ),
      (isScene || isWeb) && React.createElement("div", { className: "we-picker__ctl" },
        ctlText(weT("自定义画面"),
          weT("手动给电脑桌面截图，导入截图解决错误壁纸"),
          weT("手动对电脑桌面截图（壁纸显示效果的分辨率即最终展示画质），再回来点「导入画面…」选中该截图；导入后自动切换为该图，可随时切回「实时画面」档。实时渲染生效时它仍会作为「出图来源」的自定义档")),
        React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: () => { if (customFrameInput) customFrameInput.click(); },
        }, frameVariantCount(sel, wid) === FRAME_VARIANTS.length ? weT("替换图片…") : weT("导入画面…")),
        frameVariantCount(sel, wid) === FRAME_VARIANTS.length && React.createElement("button", {
          className: "we-picker__btn", type: "button",
          onClick: onClearCustomFrame,
        }, weT("清除")),
        React.createElement("input", {
          type: "file",
          accept: "image/png,image/jpeg,image/webp",
          style: { display: "none" },
          ref: (el) => { customFrameInput = el; },
          onChange: onCustomFrameFile,
        }),
      ),
    );
  }

export {
  renderEffectsSlidersSection,
  renderEffectsFramingControls,
  renderEffectsScrimSection,
  renderEffectsUploadLimitFold,
  renderEffectsLiveSection,
  renderEffectsSourceSection,
};

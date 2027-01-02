/**
 * liveFlagChecks 的负对照与接线检查。
 *
 * 从 test/verify-scene-live.mjs 原样搬出（仅包装为顶层函数并注入依赖）；
 * 判据、负对照与检查顺序保持不变。
 */
export function runLiveFlagNegativeControls({ check, src, liveSrc, liveFlagChecks }) {
  // 负对照：live 激活态的三条判据都必须有牙 —— 把**修复前**的写法喂给同一判据
  // （`liveFlagChecks`，与上面三条断言跑的是同一个函数），必须被判不合格；
  // 否则这些断言只是"文件里出现过某个变量名"就通过。
  {
    // ① 修复前的正常路径：`selection.propsUrl = …` 之后一句**裸**清零（没有 id 守卫）。
    // 早退分支里的裸清零是**正确**的，不得被这条判据连带判红 —— 所以判据只看正常路径。
    const oldNormalPath = 'function applySelection(id, opts) {\n'
      + '  const idChanged = selection.id !== (id || "");\n'
      + '  if (idChanged) cancelLiveMount("selection");\n'
      + '  selection.id = id || "";\n'
      + '  if (!selection.id) { selection.sceneLiveActive = false; return; }\n'
      + '  const w = selection.inventory.wallpapers.find((x) => x.id === selection.id);\n'
      + '  if (!w || !keepPlayingWallpaper(w, selection.contentRatingFilter, selection.uploadMaxBytes)) {\n'
      + '    selection.propsUrl = null;\n'
      + '    selection.sceneLiveActive = false;\n'
      + '    return;\n'
      + '  }\n'
      + '  selection.propsUrl = w.propsUrl;\n'
      + '  selection.sceneLiveActive = false;\n'
      + '}';
    check('negative control: the unguarded normal-path live-flag clear is rejected',
      liveFlagChecks.clearsOnlyOnIdChange(oldNormalPath) === false
      && liveFlagChecks.clearsOnlyOnIdChange(liveFlagChecks.prepBody()) === true);
    // ② 领养补挂：把同源就绪判据（`liveHeartbeatReady`）/ `!liveFrameDeferred` /
    // `isEffectivelyPlaying` 拿掉任何一项，或整块挪到 `ensureLivePointer` 之前的旧形态，
    // 都必须被拒。这里拿掉的是"这一拍真的就绪"那一项。
    const oldAdopt = liveFlagChecks.syncBody()
      .replace(/\n\s*&& liveHeartbeatReady\(liveFrame, liveStats\(liveFrame\), liveStateOf\(liveFrame\), selection\.type === "web"\)/, '');
    check('negative control: a readiness-blind re-arm is rejected',
      liveFlagChecks.adoptRearms(oldAdopt) === false
      && liveFlagChecks.adoptRearms(liveFlagChecks.syncBody()) === true);
    // ③ 自愈判据的两种退化形态：退回**分支条件**（含 `|| !isEffectivelyPlaying()`，
    // 暂停期也走 ⇒ 场景 fps=0 时自愈失能）、以及"无条件置真"（暂停期把故意暂停的
    // 渲染页标成 active）。两者都必须被拒。
    const tickHead = '  const responsive = isWeb ? Boolean(wstate || stats) : alive;\n';
    const oldBranch = tickHead
      + '  if (responsive || !isEffectivelyPlaying()) {\n'
      + '    if (alive && !selection.sceneLiveActive) { selection.sceneLiveActive = true; }\n'
      + '  }';
    const unconditional = tickHead
      + '  if (responsive) {\n'
      + '    selection.sceneLiveActive = true;\n'
      + '  }';
    check('negative control: the paused-branch / unconditional self-heal shapes are rejected',
      liveFlagChecks.tickHeals(oldBranch) === false && liveFlagChecks.tickHeals(unconditional) === false
      && liveFlagChecks.tickHeals(liveFlagChecks.tickBody()) === true);
    // ④ P3-5 唯一来源：把两处看护判据**各自内联回各自的写法**（心跳那拍不看 fps 是否
    // 真的在出帧、领养那跳退回 `liveFrameReady` 的可达性口径），正是这条缝的复发形态 ——
    // 必须被 `heartbeatSingle` 拒。
    const splitEyes = liveSrc
      .replace(/const liveHeartbeatReady = liveHeartbeatAlive;/, 'const liveHeartbeatReady = () => true;');
    check('negative control: two guards with their own aliveness predicate are rejected',
      liveFlagChecks.heartbeatSingle(splitEyes) === false
      && liveFlagChecks.heartbeatSingle(liveSrc) === true);
    // ⑤ 导出表诚实性的负对照：造两份"抄了别人名字"的合成源码，`exportListHonest` 必须拒；
    // 喂真源码必须收（否则这条判据只会恒真）。
    const ghostExport = 'function realOne() {}\nexport {\n  realOne, notDeclaredAnywhere,\n};\n';
    const ghostExportHistorical = 'function realOne() {}\nexport {\n  realOne, retireFadingLayer, nudgeWallpaperRepaint,\n};\n';
    check('negative control: an export list naming undeclared symbols is rejected',
      liveFlagChecks.exportListHonest(ghostExport) === false
      && liveFlagChecks.exportListHonest(ghostExportHistorical) === false
      && liveFlagChecks.exportListHonest('function realOne() {}\nexport {\n  realOne,\n};\n') === true
      && liveFlagChecks.exportListHonest(liveSrc) === true);
    // ⑥ 模块级副作用（本轮修复）的负对照：把历史上那三段**模块级**副作用造回来（boot 记时的
    // `setTimeout` / `window` 的 focus·blur 监听 / 60s `setInterval`），`moduleScopeQuiet` 必须拒；
    // 同时喂"同样三个调用但住在函数里"的形态必须收 —— 否则判据只是"文件里没有这三个词"。
    const moduleScopeOld = 'function liveLog(tag) { /* 留痕 */ }\n'
      + 'try {\n'
      + '  setTimeout(function () { liveLog("client-boot"); }, 0);\n'
      + '} catch { /* ignore */ }\n'
      + 'try {\n'
      + '  window.addEventListener("focus", function () { liveLog("window-focus"); });\n'
      + '  window.addEventListener("blur", function () { liveLog("window-blur"); });\n'
      + '  document.addEventListener("visibilitychange", function () { liveLog("tab-hidden"); });\n'
      + '  window.setInterval(function () { liveLog("beat"); }, 60000);\n'
      + '} catch { /* ignore */ }\n';
    const moduleScopeInstalled = 'function installLiveDiagnostics() {\n'
      + '  const bootTimer = setTimeout(function () {}, 0);\n'
      + '  const beatTimer = setInterval(function () {}, 60000);\n'
      + '  window.addEventListener("blur", function () {});\n'
      + '  return function () { clearTimeout(bootTimer); clearInterval(beatTimer); };\n'
      + '}\n';
    check('negative control: module-scope timers/listeners are rejected while the installed shape passes',
      liveFlagChecks.moduleScopeQuiet(moduleScopeOld) === false
      && liveFlagChecks.moduleScopeQuiet(moduleScopeInstalled) === true
      && liveFlagChecks.moduleScopeQuiet(liveSrc) === true,
      'old=' + liveFlagChecks.moduleScopeQuiet(moduleScopeOld)
      + ' installed=' + liveFlagChecks.moduleScopeQuiet(moduleScopeInstalled)
      + ' live=' + liveFlagChecks.moduleScopeQuiet(liveSrc)
      + ' moduleScopeCalls=' + ((liveFlagChecks.topLevelText(liveSrc)
        .match(/(?:addEventListener|setInterval|setTimeout)\s*\(/g) || []).length));
    // 接线判据的负对照：模块级直调安装器（没进 ctx.effect）必须被拒 —— 那正是"搬进函数却
    // 永不注销"的形态；只接一个、漏掉 `bootRestore` 那个也必须被拒。喂真源码必须收。
    const bareInstall = 'if (typeof document !== "undefined") { installLiveDiagnostics(); installLiveBootRestore(); }';
    const halfWired = 'ctx.effect(() => installLiveDiagnostics() || undefined);';
    check('negative control: calling the installers outside ctx.effect is rejected',
      liveFlagChecks.installersWired(bareInstall) === false
      && liveFlagChecks.installersWired(halfWired) === false
      && liveFlagChecks.installersWired(src) === true,
      'bare=' + liveFlagChecks.installersWired(bareInstall)
      + ' half=' + liveFlagChecks.installersWired(halfWired)
      + ' src=' + liveFlagChecks.installersWired(src));
    // ⑦ 同类第二处的负对照：`src/client.js` 历史上那对**模块顶层**的轮换恢复监听（顶层
    // `try { document.addEventListener("visibilitychange"…); window.addEventListener("focus"…) }`）
    // 必须被判据拒；同一对监听搬进返回 disposer 的安装器后必须收。只把三个安装器接了两个
    // （漏 `installRotationResumeListeners`）也必须被接线判据拒。
    const clientModuleScopeOld = 'let rotationPendingHidden = false;\n'
      + 'function resumePendingRotation() { rotationPendingHidden = false; }\n'
      + 'try {\n'
      + '  document.addEventListener("visibilitychange", resumePendingRotation);\n'
      + '  window.addEventListener("focus", resumePendingRotation);\n'
      + '} catch { /* ignore */ }\n'
      + 'function installRotationResumeListeners() {\n'
      + '  document.addEventListener("visibilitychange", resumePendingRotation);\n'
      + '  return function () { document.removeEventListener("visibilitychange", resumePendingRotation); };\n'
      + '}\n';
    check('negative control: the rotation-resume listeners are rejected at module scope too',
      liveFlagChecks.moduleScopeQuiet(clientModuleScopeOld) === false
      && liveFlagChecks.moduleScopeQuiet(src) === true
      && liveFlagChecks.srcTreeOffenders().length === 0,
      'clientOld=' + liveFlagChecks.moduleScopeQuiet(clientModuleScopeOld)
      + ' clientNow=' + liveFlagChecks.moduleScopeQuiet(src)
      + ' treeOffenders=' + liveFlagChecks.srcTreeOffenders().length
      + ' topLevelCalls=' + ((liveFlagChecks.topLevelText(clientModuleScopeOld)
        .match(/(?:addEventListener|setInterval|setTimeout)\s*\(/g) || []).length));
    const rotationUnwired = 'ctx.effect(() => installLiveDiagnostics() || undefined);\n'
      + 'ctx.effect(() => installLiveBootRestore() || undefined);\n';
    check('negative control: wiring two of the three installers is rejected',
      liveFlagChecks.installersWired(rotationUnwired) === false
      && liveFlagChecks.installersWired(src) === true,
      'two=' + liveFlagChecks.installersWired(rotationUnwired)
      + ' src=' + liveFlagChecks.installersWired(src)
      + ' rotationWires=' + (src.match(/ctx\.effect\(\(\) => installRotationResumeListeners\(\) \|\| undefined\)/g) || []).length);
  }
}

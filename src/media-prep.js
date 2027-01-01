/**
 * media-prep.js — **选中的壁纸 → 屏幕上的媒体**：预准备（预挂载 + 探测 + 超时记账）、
 * 媒体元素构建（buildMedia）、选中项落地（applySelection）。
 * S5 起，预准备 / 探测 / live 超时记账三段折进同族目录 `src/media-prep/`
 * （prepare.js · probe.js · budget.js）；本文件是族根与组装点。
 *
 * 为什么单独一个文件：这一族是"切换壁纸"这条主链路的三段，跨 src/client.js
 * 的三个不相邻区段，中间夹着播放列表编辑、隐藏列表、用户属性、遮挡检测 —— 读一处改一处，
 * 很难看清"准备 → 构建 → 落地"的关系。抽出来之后，"为什么这张壁纸白屏/等了很久才出来"
 * 只需读一个文件。
 *
 * 契约（本文件是客户端程序的一部分，构建期由 scripts/build-client.mjs 内联进 bundle 的
 * 工厂作用域，"外部作用域"= 同一 prelude / src/client.js 的顶层。依赖见下表分组
 * （清单只在这里维护，不在此处写死数量）：
 *   状态 store        selection · rotationPrep · rotationCandidates · rotationNextCandidate ·
 *                     pendingStagedLayerNode · selectionBlockedNote · pageHiddenSince ·
 *                     prepareLiveTimeouts（src/media-prep/budget.js 声明）
 *   轮换              beginRotationPrepare（本文件）· cancelRotationPrepare · commitRotationSwitch ·
 *                     deferRotationWhileHidden · ROTATION_PREP_TIMEOUT_MS · syncRotationTimer ·
 *                     releaseRotationAudioGate · keepPlayingWallpaper · groupWallpapers
 *   媒体与探测        adoptProbe · releaseProbeMedia · consumePreparedMedia · disposePreparedMedia ·
 *                     frameUrlWithVariant · weApplyAudio · syncSceneAudio · weStartDraw · weDrawFrame
 *   live 挂载         createLiveFrame · scheduleLiveMount · cancelLiveMount（后者用于「换壁纸即终止预热页」）
 *   live 诊断         liveLog(tag, detail, level?, verboseOnly?) —— 上报只有这一个出口
 *   prelude/client    emit · persistSelection · reportClientDiag · apiHead/apiFetch（prelude）
 * 提供的入口：
 *   applySelection(id, opts)               选中项落地（**唯一**入口：解析 → 门禁 → 持久化 → 层同步 → emit）
 *   buildMedia(sel)                        按 selection 造媒体元素（img/video/iframe/canvas）
 *   beginRotationPrepare(excluded)         轮换预准备（src/media-prep/prepare.js）
 *   prepareLiveTimeouts                    连续超时记账（src/media-prep/budget.js；供面板/守卫读）
 *   ＋ 同族助手（供守卫单独取用）：prepTimeout · prepareWallpaper（src/media-prep/prepare.js）；
 *     prepareVideoProbe · prepareWebProbe（src/media-prep/probe.js）；
 *     prepareLiveExhausted · notePrepareLiveTimeout · clearPrepareLiveTimeout（src/media-prep/budget.js）；
 *     prepareSceneLiveStage · prepareSceneStaticStage（本文件）
 *
 * 不变量：
 *   · **准备与提交分离**：prepare* 只做"探测/预挂载"（把结果写进传入的 prep 对象），
 *     **不得**改 selection、不得插入 DOM；真正的落地只在 commitRotationSwitch / applySelection。
 *   · **探测元素必须释放**：adoptProbe / releaseProbeMedia / disposePreparedMedia 成对 ——
 *     探测用的 Image/Video 不释放会一直占着解码器与网络连接。
 *   · **"已就绪"只许由就绪事件打**：adoptProbe 的 `{ ready: true }` 只给真的观测到
 *     onload / canplay / 渲染页首帧的调用点。超时兜底提交只是"这次探测该收尾了"，
 *     元素的像素还没到 —— 那一档**不得**带 `__weReady`，因为切层内容闸门把它读成
 *     "这一层有画面"（标错 = 放一块还没有像素的层上屏）。
 *   · **超时记账只许清零或自增**：prepareLiveTimeouts 记"连续超时次数"，达到上限后
 *     prepareLiveExhausted 为真 ⇒ 不再预挂载（否则每轮都白等满超时）；成功路径必须清零。
 *   · **applySelection 是唯一的"选中项落地"入口**：直接改 selection.id 会漏掉持久化、
 *     轮换闸放行与层同步（emit），面板与守卫都依赖这条。
 *   · 本文件必须保持浏览器安全（无 import / require / Node API），且**不得有顶层可执行语句**
 *     读 client.js 的 const（会被内联到 bundle 顶部，撞 TDZ）。
 */

function prepareSceneLiveStage(w, prep, onReady, onFail) {
  prep.kind = "live";
  if (typeof document === "undefined" || typeof document.createElement !== "function"
    || typeof window === "undefined" || typeof window.setTimeout !== "function") { onFail(); return; }
  const f = document.createElement("iframe");
  // headless mock 元素无事件设施 → 同步直通（验收脚本同步断言切换结果）。
  if (!f || typeof f.addEventListener !== "function") { onReady(); return; }
  const probeSel = {
    type: w.type, id: w.id,
    sceneLiveSrc: w.sceneLiveSrc || null,
    webLiveSrc: w.webLiveSrc || null,
    objectFit: selection.objectFit,
    sceneLiveFps: selection.sceneLiveFps,
    sceneLive: selection.sceneLive,
    sceneLiveFailures: selection.sceneLiveFailures, sceneAutoQuality: selection.sceneAutoQuality,
    // 抗锯齿档同样要带（#550）：探测页会被**整节点领养**进新层、不重载 ⇒ 少这一格就会
    // 「预热的渲染页按 off 跑、冷建的按用户档跑」，表现为开关有时生效有时不生效。
    sceneAntiAliasing: selection.sceneAntiAliasing,
    // SceneScript 信任档同理必须带：探测页会被整节点领养、不重载，
    // 漏拷会让预热的按 off（或不带授权）跑、冷建的按用户档跑。
    sceneScriptTrust: selection.sceneScriptTrust,
    // 场景鼠标视差同理：它决定 iframe URL 的 mouseParallax=0。
    sceneMouseParallax: selection.sceneMouseParallax,
  };
  if (!liveRenderEnabled(probeSel)) { onFail(); return; }
  const div = document.createElement("div");
  div.className = "we-layer we-layer--staging";
  f.setAttribute("frameborder", "0");
  f.setAttribute("scrolling", "no");
  f.setAttribute("allow", "autoplay");
  f.className = "we-media we-iframe we-live-iframe";
  f.src = liveRenderUrl(probeSel);
  prep.staged = { div };
  prep.probeMedia = f;
  div.appendChild(f);
  document.body.appendChild(div);
  let startedAt = Date.now();
  let heldHidden = (typeof document !== "undefined" && document.hidden); // 准备开始时就已隐藏
  const clearStage = () => {
    if (prep.staged && prep.staged.div) { try { prep.staged.div.remove(); } catch { /* ignore */ } }
    prep.staged = null;
    releaseProbeMedia(prep);
  };
  const bail = (noStrike) => {
    clearStage();
    // 连续超时到限 → 本会话不再对它走 live 准备。标签页隐藏期间的放弃不算：
    // 那不是「这张壁纸 live 走不通」的证据（隐藏页面根本不可能出帧）。
    if (!noStrike) notePrepareLiveTimeout(w.id);
    onFail();
  };
  // 装配的显式加载失败（如重启后旧媒体源端口的 Failed to fetch）不是“出帧慢”，
  // 不能占满 15s 首帧预算、更不能记成 prepare 超时（两次就把这张壁纸本会话拉黑）。
  // 立即释放 staging 走下一阶段，并刷新库存，让新 sceneMediaBase 尽快落地供后续尝试。
  const bailLoad = (message) => {
    clearStage();
    liveLog("prep-live-bail-load", "wid=" + w.id + " loadError=" + String(message || "").slice(0, 180)
      + " -> fallback; refresh inventory", "warn");
    try {
      if (typeof loadInventory === "function") {
        const generation = liveTransferRetryGeneration;
        const refreshed = loadInventory({ silent: true, canCommit: () =>
          !prep.cancelled && generation === liveTransferRetryGeneration });
        if (refreshed && typeof refreshed.catch === "function") refreshed.catch(() => { /* 下一次准备再试 */ });
      }
    } catch { /* 刷新库存是增强；失败也照常回退下一阶段 */ }
    onFail();
  };
  const poll = () => {
    const pstate = liveStateOf(f);
    const loadError = pstate && typeof pstate.loadError === "string" && pstate.loadError
      ? pstate.loadError
      : (pstate && typeof pstate.webError === "string" ? pstate.webError : "");
    if (loadError) { bailLoad(loadError); return; }
    const st = liveStats(f);
    if (st && st.running && st.fps > 0) {
      clearPrepareLiveTimeout(w.id); // 真的出首帧 → 清掉超时计数
      liveLog("prep-live-ready", "wid=" + w.id + " 用时 " + (Date.now() - startedAt) + "ms");
      adoptProbe(prep, { ready: true }); // readyEl = iframe，监听摘除，元素随 commit 进新层
      onReady();
      return;
    }
    // 标签页隐藏：渲染页的 rAF 被 Chromium 完全停摆（不是「渲染慢」），出帧物理
    // 不可能 —— 这里必须冻结首帧预算，否则隐藏期间的每次轮换都白等 15s 并退化成
    // sceneVideo/静态帧，连续两次还会给这张壁纸盖上「本会话不再尝试 live」
    // （prepareLiveExhausted）：用户切回来看到的是一张回不到 live 的静态壁纸。
    // 隐藏持续过久（超上限）才放弃，且不记超时计数（见 bail 的 noStrike）。
    if (typeof document !== "undefined" && document.hidden) {
      const now = Date.now();
      heldHidden = true;
      const hiddenFor = pageHiddenSince ? (now - pageHiddenSince) : 0;
      if (hiddenFor > PREPARE_LIVE_HIDDEN_HOLD_MAX_MS) {
        liveLog("prep-live-bail-hidden", "wid=" + w.id + " 隐藏已持续 " + hiddenFor + "ms → 释放 staging，转为可见时补做（不计超时）");
        deferRotationWhileHidden("rotation-defer");
        // 不走 bail()/onFail()：隐藏超时 ≠ 这张壁纸 live 走不通，回退链会把它提交成
        // 静态帧/内嵌 MP4 —— 人回到窗口看到的会是静态壁纸。直接取消本轮准备（释放
        // staging、停掉本链、不记 strike），可见时重新准备。
        cancelRotationPrepare();
        return;
      }
      startedAt = now; // 隐藏期间不计时：恢复可见后重新给满预算
      prepTimeout(prep, poll, PREPARE_LIVE_HIDDEN_POLL_MS);
      return;
    }
    if (heldHidden) { heldHidden = false; startedAt = Date.now(); } // 恢复可见：重新给满首帧预算
    if (Date.now() - startedAt > LIVE_FIRST_FRAME_MS) {
      liveLog("prep-live-bail", "wid=" + w.id + " 超时 " + (Date.now() - startedAt) + "ms，回退下一阶段");
      bail();
      return;
    }
    prepTimeout(prep, poll, 500);
  };
  prepTimeout(prep, poll, 300); // 首拍稍早：小 pkg 可能一帧内就绪
}

// 全屏占位要作者原图：`?full=1` 让 `/preview/<token>` 直出源图（卡片仍拿缩略图）。
// 查询串必须用 URL 拼，不能字符串相加 —— preview 一旦自带查询串（或以后换成绝对
// URL），`${preview}?full=1` 就会拼出第二个 `?`（`/preview/x?w=320?full=1`）。
// 根路径仍按**相对形态**返回：领养静态帧探针按 src 属性的字符串相等比对
//（src/client/rotation.js 的 consumePreparedMedia），把相对路径绝对化会让同一个
// 地址出现两种写法，预载好的元素会被判为不符而重建（白下载一次原图）。
function scenePreviewUrl(preview) {
  if (!preview) return null;
  const sep = preview.includes("?") ? "&" : "?";
  const rooted = preview.startsWith("/") && !preview.startsWith("//");
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(preview);
  if (!rooted && !absolute) return `${preview}${sep}full=1`; // 裸相对路径：没有可归一化的基准
  try {
    const url = rooted ? new URL(preview, "http://preview.invalid/") : new URL(preview);
    url.searchParams.set("full", "1");
    return rooted ? `${url.pathname}${url.search}${url.hash}` : url.href;
  } catch {
    return `${preview}${sep}full=1`; // 解析不了的形态保持旧行为（坏地址只影响这张图）
  }
}

/**
 * 宿主清单里的**资源 URL 字段**。
 *
 * 这些字段都是 `${BASE}/...` 形态（或宿主媒体源的绝对 URL），最终被塞进 `<img src>` /
 * `<video src>` / iframe —— 它们**不经过 apiFetch**，所以 apiUrl 的挂载前缀不会自动落到
 * 它们身上。反代把 DSH 挂在子路径下时，站点根的这批请求全部被网关吞掉：壁纸本体、
 * 预览图、图集、属性面板一起 404，而面板只会说"宿主返回 404"。
 *
 * ⚠️ **token 类字段一律不在表里**：`sceneLiveSrc` 是宿主侧的文件绝对目录路径（Linux 家目录、
 * Windows 盘符都可能出现），补前缀会直接把它打坏；`id` / `mediaToken` 同理。
 */
const WALLPAPER_URL_FIELDS = ["preview", "frameUrl", "media", "sceneVideo", "sceneAudio",
  "slidesUrl", "liveFrame", "propsUrl", "webLiveSrc"];

/** 逐条归一化（根路径部署下 apiUrl 原样返回 ⇒ 返回原对象，不做无谓复制）。 */
function normalizeWallpaperUrls(list) {
  if (!Array.isArray(list)) return list;
  return list.map((w) => {
    if (!w || typeof w !== "object") return w;
    let out = null;
    for (const key of WALLPAPER_URL_FIELDS) {
      const value = w[key];
      if (typeof value !== "string" || !value) continue;
      const normalized = apiUrl(value);
      if (normalized !== value) {
        if (!out) out = { ...w };
        out[key] = normalized;
      }
    }
    return out || w;
  });
}

// 出图来源阶段：GET frameUrl 由 host 从磁盘取（`<key>_gpu.png` 或用户导入的自定义画面），
// img onload = 解码完成，元素随 commit 移入新层。空槽是 404（no-frame）→ preview 探测；
// 422 只属于 v=4 自定义画面缺失。preview 也失败 → onFail 跳过。
function prepareSceneStaticStage(w, prep, onReady, onFail) {
  prep.kind = "static";
  if (typeof Image !== "function") { onReady(); return; }
  const tryPreview = () => {
    if (!w.preview) { onFail(); return; }
    const p = new Image();
    prep.probeMedia = p;
    p.onload = () => { adoptProbe(prep, { ready: true }); onReady(); };
    p.onerror = () => { releaseProbeMedia(prep); onFail(); };
    p.alt = "";
    p.draggable = false;
    p.className = "we-media we-media--fit";
    p.src = scenePreviewUrl(w.preview);
  };
  if (!w.frameUrl) { tryPreview(); return; }
  // 探针必须加载**提交后真正会显示的那个 URL**：提交时 selection.url 会带上该
  // 壁纸记住的画面档位（frameUrlWithVariant）。若这里用无档位的 frameUrl，带档位
  // 的元素（?v=4）会在收编时被 URL 校验判为不符 → 释放重建：预载白做、新层仍从零
  // 加载（机制本意消除的加载窗口又回来了），还多一次全分辨率帧下载（host 对出图
  // 响应 no-store，浏览器缓存不复用；空槽时这次探测本身也白跑一次）。
  // 档位在准备与提交之间被改（理论上只有用户手动刷新）时 URL 仍会不符，
  // 校验照旧兜住重建。
  const savedVariant = Number(selection.frameVariants && selection.frameVariants[String(w.id)]) || 0;
  const frameSrc = frameUrlWithVariant(w.frameUrl, savedVariant);
  const img = new Image();
  prep.probeMedia = img;
  img.onload = () => { adoptProbe(prep, { ready: true }); onReady(); };
  img.onerror = () => { releaseProbeMedia(prep); tryPreview(); };
  prepTimeout(prep, () => { adoptProbe(prep); onReady(); }); // 慢帧兜底提交
  img.alt = "";
  img.draggable = false;
  img.className = "we-media we-media--fit";
  img.src = frameSrc;
}

// 就绪 → 落实切换：提交前再校验（准备期间用户可能手动切换/隐藏候选/关闭轮换），
// 通过则置渐变标记并 applySelection（fromRotation 带 kind 实测结果）。iframe 类
// 媒体走节点级领养（staging 容器整体转为新层，iframe 不移动）；img/video 走
// 元素级领养（buildMedia 收编）。staging 容器的收尾在 applySelection 返回后 ——
// 节点级领养时它已变成新层，元素级领养时它已完成使命移除。
function applySelection(id, opts) {
  // 让路态里用户**手动重选**壁纸（点卡片 / 快捷面板 / 「下一张」）= 最新的显式动作 ⇒
  // 立刻退出让路：玻璃整族回来，且用用户这次的选择（skipRestore 别拿记忆里的旧 id 盖它）。
  // 只认 fromManual —— 启动恢复 / revalidate / 轮换提交都不是"用户刚点了"。
  if (id && opts && opts.fromManual
      && typeof skinYieldActive === "function" && skinYieldActive()) {
    exitSkinYield("manual-pick", { skipRestore: true });
  }
  reportClientDiag("apply", "id=" + String(id || "").slice(0, 40));
  // 手动切换/清除/revalidate：取消进行中的轮换准备（staged/探测元素全部
  // 释放），并丢弃任何滞留的就绪元素。轮换提交（fromRotation）例外 ——
  // 就绪元素正是本次调用要带进新层的资产。
  if (!opts || !opts.fromRotation) { cancelRotationPrepare(); disposePreparedMedia(); }
  // 只有**用户点击**（fromManual）才清失败记忆：手动点开 = 想看它 live，重试一次实时渲染
  //（真失败会自动回退并重新记账）。启动恢复 / revalidate / 轮换提交都不清 —— 记忆的
  // 语义是「这张 live 走不通」，凡路过就清等于没记忆（smoke L2 钉住这条）。
  if (opts && opts.fromManual) clearLiveFailure(id);
  // GPU 抓帧回填的目标壁纸随切换作废（新壁纸的 live 首帧会重新调度）。
  cancelLiveFrameBackfill();
  // 延迟期那个**正在预热**的渲染页随**真正的切换**作废：它是「正在跑的渲染页」而不是普通元素，
  // 不终止就会留在后台继续抢 CPU/GPU，与新壁纸的启动叠在同一主线程上（用户反馈：启动
  // 延迟期切下一张会卡）。清定时器 + 未挂载则 `src=about:blank`，见 cancelLiveMount。
  //
  // **只在 id 真变了才拆**。同 id 的 revalidate（`loadInventory` → `revalidateSelection` →
  // 这里）传进来的就是当前选中项，那个待挂载的预热页正是**本次要用的**那一个；无条件拆掉
  // 会把已排定的挂载清成 `about:blank` 并且此后**没有任何人恢复**（`liveMountPending` 已空，
  // 看护器只在挂载成功路径上武装），图层就永久停在垫底图。而 `buildLive` 自己会
  // `scheduleLiveMount()`（它开头就 `cancelLiveMount("replaced")`），上一个 pending 不会泄漏。
  // ⚠️ 比较必须在下面那行赋值**之前** —— 赋值之后两边永远相等，这个守卫会失效。
  const idChanged = selection.id !== (id || "");
  // 原地重选也开启新一轮。同 id 的库存复核必须放行，否则会取消自己的重试。
  if (idChanged || (opts && opts.fromManual)) cancelLiveTransferRetryTimer();
  if (idChanged) cancelLiveMount("selection");
  // 手动切换不走渐变 → 立即放行轮换音频闸（轮换提交由旧层退场放行）。
  if (!opts || !opts.fromRotation) releaseRotationAudioGate();
  selection.id = id || "";
  persistSelection();
  if (!selection.id) {
    selection.blockedNote = "";
    selection.url = null;
    selection.type = null;
    selection.previewUrl = null;
    selection.mediaExt = null;
    selection.slidesUrl = null;
    selection.slideIntervalMs = null;
    selection.liveFrame = null;
    selection.sceneVideo = null;
    selection.sceneLiveSrc = null;
    selection.webLiveSrc = null;
    selection.propsUrl = null;
    selection.sceneLiveActive = false;
    selection.sceneAudioUrl = null;
    selection.sceneHasAudio = false;
    selection.schemeColor = null;
    selection.mediaInfo = null;
    selection.transcodeState = "idle";
    invalidateMediaInfoProbe();
    abortTranscodeUpgrade();
    syncSceneAudio(selection);
    syncRotationTimer();
    emit();
    return;
  }
  const w = selection.inventory.wallpapers.find((x) => x.id === selection.id);
  // 判定来自 src/picker/picker-model.js：过滤档与隐藏集合从调用点显式传入（模型不读 selection）。
  // 闸门是 keepPlayingWallpaper（分级拦播放；类型档只筛列表/轮播候选，不碰正在应用的壁纸）。
  if (!w || !keepPlayingWallpaper(w, selection.contentRatingFilter, selection.uploadMaxBytes)) {
    // 被过滤条件排除 / 条目消失时必须留下可读原因，见 selectionBlockedNote。
    selection.blockedNote = selectionBlockedNote(w);
    selection.url = null;
    selection.type = null;
    selection.previewUrl = null;
    selection.mediaExt = null;
    selection.slidesUrl = null;
    selection.slideIntervalMs = null;
    selection.liveFrame = null;
    selection.sceneVideo = null;
    selection.sceneLiveSrc = null;
    selection.webLiveSrc = null;
    selection.propsUrl = null;
    selection.sceneLiveActive = false;
    selection.sceneAudioUrl = null;
    selection.sceneHasAudio = false;
    selection.schemeColor = null;
    selection.mediaInfo = null;
    selection.transcodeState = "idle";
    invalidateMediaInfoProbe();
    abortTranscodeUpgrade();
    syncSceneAudio(selection);
    syncRotationTimer();
    emit();
    return;
  }
  const savedVariant = Number(selection.frameVariants && selection.frameVariants[String(w.id)]) || 0;
  // 场景全屏占位和静态帧失败回退都需要原图。清单的卡片 URL 不变。
  // 网页壁纸的降级垫底也是**作者预览图**：与场景同一条 full=1 通路（附件 1）。
  // 以前 web 直接拿清单给的缩略图，远程端黑屏后垫出来的是一张糊图。
  selection.previewUrl = (w.type === "scene" || w.type === "web")
    ? scenePreviewUrl(w.preview)
    : (w.preview || null);
  selection.url = w.type === "scene" ? frameUrlWithVariant(w.frameUrl, savedVariant) || selection.previewUrl : w.media;
  // 宿主 inventory 权威标记：已有自定义画面时同步进本地记忆（换机/清配置后恢复）。
  if (w.hasCustomFrame) {
    const cf = Object.assign({}, selection.customFrames || {});
    cf[String(w.id)] = true;
    selection.customFrames = cf;
  }
  selection.type = w.type;
  // 真实容器后缀（宿主 inventory 的 mediaExt）：媒体 URL 是 token 形态、没有扩展名，
  // 「浏览器原生可解」那条判据（见 src/wallpaper/video-layer.js 的 isNativelyPlayableSource）必须靠它。
  selection.mediaExt = w.mediaExt || null;
  // 图片 / 幻灯片壁纸的图集入口（宿主 inventory 的 slidesUrl = `/slides/<token>`；只有
  // 图集 ≥2 张时才给）。它只是「这张图之上还有几张可以淡入淡出」的附加层，底层首图仍走
  // url/mediaExt 那条原链 —— 接不到就退化成单图，与图片壁纸的现有行为一致。
  selection.slidesUrl = w.type === "image" && w.slidesUrl ? w.slidesUrl : null;
  selection.slideIntervalMs = w.type === "image" && typeof w.slideIntervalMs === "number" ? w.slideIntervalMs : null;
  selection.blockedNote = "";
  // 静态帧 URL (frameUrl, 立即上屏)：供页面刷新 / 档位切换时重挂。
  selection.sceneFrameUrl = w.type === "scene" ? (w.frameUrl || null) : null;
  // Scene wallpapers with an embedded animation (host-extracted MP4) play it
  // as a hardware-decoded <video>; scenes without one stay on the static frame.
  selection.sceneVideo = w.type === "scene" ? (w.sceneVideo || null) : null;
  // 轮换提交以准备期【探测】为准：sceneVideo 探测已 404/解码失败（kind 落到
  // static）时不得按 inventory 原样复活它 —— 否则新层 <video> 必然再次
  // error，已就绪的静态帧被硬重建 = 一次切换两段闪烁（实测闪烁主链）。
  if (opts && opts.fromRotation && w.type === "scene" && opts.kind === "static") {
    selection.sceneVideo = null;
  }
  // WebWallGL 实时渲染 token：host inventory 对 pkg 与松散目录一律给出
  // （WebWallGL 2.1.0 起渲染器按 project.json 的 file 后缀自判形态），客户端只认标志。
  selection.sceneLiveSrc = w.type === "scene" && w.sceneLive && w.sceneLiveSrc ? w.sceneLiveSrc : null;
  // 网页壁纸的 live 入口（host inventory 的 webLive/webLiveSrc）。
  selection.webLiveSrc = w.type === "web" && w.webLive && w.webLiveSrc ? w.webLiveSrc : null;
  // 「壁纸属性」面板：只有场景/网页壁纸的项目目录才有 project.json 用户属性。
  selection.propsUrl = (w.type === "scene" || w.type === "web") && w.propsUrl ? w.propsUrl : null;
  // 实时渲染激活态**只在真的换图时**清。它同时是"渲染页活着"的运行时状态与下游
  // （指针注入 / 媒体桥 / 属性面板提示）的闸门，而这里的清零点位于层同步**之前**：
  //   ① 同 id 重申（切会话后的 revalidate / 设置页对同一张再 apply）时 `wantKey`
  //      一字不差 ⇒ 走 `adopt-live` 领养分支，渲染页不重载、`startLiveWatch` 也可能
  //      因帧已在出帧（reset 后 `firstFrame` 一 tick 内即被置真）而不再走首帧门
  //      —— 标志就此永久停在 false，而消费点全是提前 return：`livePointerFlush` /
  //      `livePointerSample` 挡住指针注入、媒体桥 `startMediaSync` 的 1s 拍挡住
  //      频谱与 Now Playing。症状 = 壁纸照播但鼠标静默失效（只有整页重载才恢复）。
  //   ② 换图时仍必须清：旧帧连同它的 watch 一起退场，指针注入的闸门不能在新层
  //      就绪之前放行（下游还按 `isConnected` 兜底，但语义上这两件事必须同步）。
  // 同 id 的**真**重建（live 开关 / fps 档 / 媒体源变化 ⇒ 键变化）由 live-layer 的
  // `layer-rebuild` 分支 `stopLiveWatch()` 负责清，本行不必代劳。
  // 兜底：`startLiveWatch` 的 1s tick 在真出帧/渲染页可达时无条件校正回真（见 live-layer.js）。
  if (idChanged) selection.sceneLiveActive = false;
  // 场景包内独立音频（无内嵌 MP4 时播放；内嵌 MP4 场景由视频自带音轨，
  // syncSceneAudio 内部按 sceneVideo 互斥）。sceneHasAudio 经 HEAD 探测得出，
  // 供卡片音乐按钮显示。
  selection.sceneAudioUrl = w.type === "scene" && w.sceneAudio ? w.sceneAudio : null;
  selection.sceneHasAudio = false;
  if (selection.sceneAudioUrl) {
    const probeUrl = selection.sceneAudioUrl;
    apiHead(probeUrl).then((r) => {
      if (r.ok && selection.sceneAudioUrl === probeUrl) {
        selection.sceneHasAudio = true;
        try { emit(); } catch { /* ignore */ }
      }
    }).catch(() => { /* 无音频/探测失败：按钮保持隐藏 */ });
  }
  // 网页壁纸的实时抓帧缓存（宿主 inventory 的 liveFrame = /live-frame/<token>）。web 支把它当
  // 垫底图的**第 1 级候选**，并在 live 首帧稳定后向它回填抽帧；不落这条字段，那一整支
  //（候选、抽帧定时器、"真实渲染帧"那条取色腿）在客户端就没有入口。与 previewUrl 同址。
  selection.liveFrame = w.type === "web" && w.liveFrame ? w.liveFrame : null;
  // 作者声明的配色（project.json 的 schemecolor，宿主已转成 rgb()）：既是垫底图的
  // 底色兜底（buildLivePoster），也是画布底色取色的第一优先级。
  // 接不到就让下面各处的 CSS 变量兜底。
  selection.schemeColor = w.schemeColor || null;
  selection.transcodeState = "idle";
  // The previous wallpaper's media info must not leak into the new one: a stale
  // fps would make the sync "源帧率 ≤ 上限" check wrongly skip the transcode
  // (and the UI would keep claiming 无需抽帧 for a 120fps source).
  selection.mediaInfo = null;
  abortTranscodeUpgrade();
  refreshMediaInfo(true);
  syncRotationTimer();
  emit();
}
function buildMedia(sel) {
  // 换壁纸会重造这一层的媒体节点，但过场图挂在**层**上、不在媒体节点里：
  // 不先摘掉上一档的过场层，新媒体插回原位后旧图集仍压在上面（最多等一个周期才被
  // tick 的失联判定收走）。摘了等于回到「只有底层首图」，这一拍的交叉过渡也照旧。
  if (activeImageSlideshow) activeImageSlideshow.stop();
  // 壁纸播放形态优先级:
  //   1. live — WebWallGL 实时 iframe（scene.pkg 走场景管线；web 壁纸走它的
  //      web 挂载 + 宿主注入的 WE shim，严格沙箱隔离）。心跳判定失败后自动
  //      降级，见 startLiveWatch/liveFail。
  //   2. sceneVideo — 场景内嵌 MP4 (作者主分支, 硬件解码 <video>, poster=静态帧)
  //   3. 静态帧 img (frameUrl) / 网页壁纸的裸 iframe 兼容路径
  const isLive = (sel.type === "scene" || sel.type === "web") && liveRenderEnabled(sel);
  const isSceneVideo = sel.type === "scene" && Boolean(sel.sceneVideo) && !isLive;
  // 网页壁纸在 live 不可用（远程取不到载荷 / 首帧判定失败）时同样走静态垫底：
  // 否则会掉进下面的「web 裸 iframe 兼容路径」，浏览器把封面 PNG 当**文档**加载，
  // 按原始尺寸贴在左上角（附件 2）。
  const isStill = sel.type === "image"
    || (sel.type === "scene" && !isLive && !isSceneVideo);
  if (isLive) {
    reportClientDiag("live-build", "type=" + sel.type + " delay=" + sel.liveBootDelay + " boot=" + bootRestore);
    // 轮换提交不走这里：live 的领养是节点级（staging 容器整体转为新层，
    // 见 syncLayers 的 pendingStagedLayerNode 分支），iframe 绝不移动。
    liveLog("build-live", "wid=" + sel.id + " 冷启动渲染页（重新加载） " + liveStateBrief());
    const poster = buildLivePoster(sel);
    const frame = createLiveFrame(sel);
    // 启动等待（仅「重启恢复上次壁纸」阶段，bootRestore）：**延迟期照常加载**（iframe 已建，
    // 正在拉 pkg / 解码纹理 / 编译 shader —— 让首帧先热起来才是这一档存在的理由），只是先显示
    // 占位图；`liveBootDelay` 是**上限**：首帧一就绪就立刻挂载，到上限仍未出帧也挂载。
    // 用户一开始交互 bootRestore 即为 false（见其声明处），手动切换壁纸 → 立即挂载、不等待。
    // 切换离开时由 cancelLiveMount 终止这个预热页（否则它会在后台抢资源压住新壁纸）。
    const delaySecs = clampNum(sel.liveBootDelay, 0, 30, 3);
    const delayMs = bootRestore && delaySecs > 0 ? delaySecs * 1000 : 0;
    if (delayMs <= 0) return [poster, frame];
    reportClientDiag("live-delayed", "ms=" + delayMs);
    scheduleLiveMount(sel, frame, delayMs);
    return poster;
  }
  // 网页壁纸在 live 不可用（开关关掉 / 失败记忆 / 传输软失败）时也走 poster：
  // 档 4 = 自定义画面、档 0 = 实时帧缓存 → 作者预览图。**不能**落到 isStill ——
  // 那里会把 `sel.url`（web 的 url 是入口 HTML 地址）塞进 `<img src>`，浏览器把
  // HTML 当图片加载，出图来源 / 实时帧 / 自定义画面全部不生效。
  if (sel.type === "web") return buildLivePoster(sel);
  // The user-chosen fit mode (覆盖/填充/居中/拉伸) applies to every wallpaper
  // type — WE media included (the 适配 control used to be uploads-only).
  // iframes (web wallpapers) don't read object-fit, so they skip the class.
  const fitClass = " we-media--fit";
  let media;
  if (sel.type === "video") {
    // 视频档的媒体构建归**视频通道**（见 src/wallpaper/video-layer.js 的 buildVideoMedia）：
    // Edge 那条腿会在通道里返回 [media, canvas]（镜像画布）⇒ 这里照原样把两条腿返回出去。
    const builtVideo = buildVideoMedia(sel, fitClass);
    if (Array.isArray(builtVideo)) return builtVideo;
    media = builtVideo;
  } else if (isSceneVideo) {
    // Scene animation as <video>: autoplay/loop/muted, poster = the extracted
    // static frame (shown while the video loads). Hardware-decoded → smooth,
    // no WebGL context → no freeze.
    const prepared = consumePreparedMedia("VIDEO", sel.sceneVideo);
    media = prepared || document.createElement("video");
    if (!prepared) {
      media.src = sel.sceneVideo;
      media.poster = sel.url;   // frameUrl as poster
    }
    media.autoplay = true;
    media.loop = true;
    media.setAttribute("playsinline", "");
    media.className = "we-media" + fitClass;
    // No embedded video (404) or codec failure → degrade to the static frame.
    // 迟到的 error 可能来自已替换的旧 <video> / 旧壁纸：只认当前选择与当前 URL 的归属。
    const ownedSceneVideoId = selection.id;
    const ownedSceneVideoUrl = sel.sceneVideo;
    media.addEventListener("error", () => {
      if (selection.id !== ownedSceneVideoId || selection.sceneVideo !== ownedSceneVideoUrl) return;
      if (!media.isConnected) return;
      if (selection.sceneVideo) {
        selection.sceneVideo = null;
        try { syncLayers(); syncSceneAudio(selection); emit(); } catch { /* ignore */ }
      }
    });
  } else if (isStill) {
    const prepared = consumePreparedMedia("IMG", sel.url);
    media = prepared || document.createElement("img");
    if (!prepared) media.src = sel.url;
    media.alt = "";
    media.draggable = false;
    media.className = "we-media" + fitClass;
    // 图片 / 幻灯片壁纸：底层首张封面已经在上面挂好，图集（2 张以上）交给过场层。
    // 这一步只挂「附加层」，失败/空图集一律静默保持单图，绝不阻断建层。
    if (sel.type === "image" && sel.slidesUrl) scheduleImageSlideshow(media, sel);
    // Scene frames are no longer generated (the host serves an existing frame: the live-backfilled
    // GPU frame, or the user-imported custom frame). 代码事实：该帧**加载失败**（img onerror）且该壁纸
    // 有工程预览图时，退到 previewUrl 垫底 —— 那是作者随包发布的图，不是本插件合成的"猜图"。
    if (sel.type === "scene" && sel.previewUrl && sel.url !== sel.previewUrl) {
      media.onerror = () => {
        media.onerror = null;
        media.src = sel.previewUrl;
      };
    }
  } else {
    // web 旧链不走元素级领养（iframe reparent 重载）：轮换的 web 提交是
    // 节点级领养（staging 容器整体转为新层），此处只会是手动选择路径。
    media = document.createElement("iframe");
    media.src = sel.url;
    media.setAttribute("frameborder", "0");
    media.setAttribute("scrolling", "no");
    // 安全隔离：WE web 壁纸是 workshop 第三方 HTML/JS，而 media 路由与宿主
    // 同源 —— 不 sandbox 的话壁纸脚本可以 DSH 宿主 origin 身份调用宿主全部
    // API。allow-scripts 保留动态壁纸能力，但拿到 opaque origin（无
    // allow-same-origin），无法再冒用宿主身份。
    media.setAttribute("sandbox", "allow-scripts");
    media.className = "we-media we-iframe";
  }
  return media;
}

// ── 图片 / 幻灯片壁纸的图内切换 ──────────────────────────────────────────────
// 契约：**只管附加层，不管底层**。底层 `<img>`（封面首图）的 src / 内联 opacity 一律不碰 ——
// 换壁画面的仍是 syncLayers 那一套；这里只是在它上面叠两张绝对定位的过场图做交叉淡化，
// 所以「回原生」（清壁纸 / 关功能 / 切到别的壁纸）只需要停表 + 摘节点，没有需要回滚的样式。
//
// 数据来自宿主 `/wallpaper-engine/slides/<token>`（token = 封面首图的媒体 token），回包里
// 是同一目录下自然序排好的全部图片 URL。图集 ≤1 张时**不装**：那种「幻灯片」与单图无差别，
// 多挂两张透明 img 只是白占内存。
const SLIDE_FADE_MS = 600;
const IMAGE_SLIDES_CACHE = new Map(); // `${id}@${intervalMs}` → { images, intervalMs }
// 图集清单很小，但键含「周期」⇒ 用户反复调幻灯片秒数会为同一张壁纸攒出多条。
// 只保留最近 64 条（按插入序 FIFO），不设上限的话浏览器侧会随浏览/调参无界增长。
const IMAGE_SLIDES_CACHE_MAX = 64;
// 当前挂着过场层的那一次安装（周期改了要能原地重装，不必重建整层：图片档的层键
// 只含 type+url，不会因为 `pictureSlideSeconds` 变化而重建）。
let activeImageSlideshow = null;

/** 图内过场的实际周期（毫秒）。用户显式设了秒数就听用户的，否则用 WE 项目里的 imageswitchtimes。 */
function pictureSlideIntervalMs(sel) {
  const preferredSec = clampNum(sel && sel.pictureSlideSeconds, 0, 3600, 0);
  if (preferredSec > 0) return preferredSec * 1000;
  // WE 没声明档位（老项目 / 手改过的 project.json）⇒ 30 秒兜底；声明了就钳进 5 秒..1 小时。
  const weMs = sel && typeof sel.slideIntervalMs === "number" ? sel.slideIntervalMs : 30000;
  return clampNum(weMs, 5000, 3600000, 30000);
}

/** 取图集并按需安装过场层（异步；同一 `id@周期` 只取一次）。 */
function scheduleImageSlideshow(media, sel) {
  if (!media || !sel || typeof sel.slidesUrl !== "string" || sel.slidesUrl === "") return;
  if (typeof apiJson !== "function") return;
  const intervalMs = pictureSlideIntervalMs(sel);
  const cacheKey = String(sel.id || "") + "@" + intervalMs;
  const cached = IMAGE_SLIDES_CACHE.get(cacheKey);
  if (cached) {
    if (media.isConnected) installImageSlideshow(media, cached);
    return;
  }
  Promise.resolve(apiJson(sel.slidesUrl)).then((res) => {
    const payload = res && res.ok ? res.data : null;
    if (!payload || payload.ok !== true || !Array.isArray(payload.images)) return;
    const images = payload.images
      .map((it) => (it && typeof it.url === "string" ? it.url : null))
      .filter(Boolean);
    if (images.length < 2) return;
    const entry = { images, intervalMs };
    IMAGE_SLIDES_CACHE.set(cacheKey, entry);
    while (IMAGE_SLIDES_CACHE.size > IMAGE_SLIDES_CACHE_MAX) {
      const oldest = IMAGE_SLIDES_CACHE.keys().next().value;
      if (oldest === undefined) break;
      IMAGE_SLIDES_CACHE.delete(oldest);
    }
    if (media.isConnected) installImageSlideshow(media, entry);
  }).catch(() => { /* 图集不可用 ⇒ 保持单图（封面） */ });
}

/** 在 `media` 之上叠两张过场图，按周期轮转。返回的 stop 由 tick 内的失联判断自己调。 */
function installImageSlideshow(media, entry) {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const parent = media && media.parentNode;
  if (!parent) return;
  const order = entry.images;
  const layers = [];
  for (let i = 0; i < 2; i += 1) {
    const img = document.createElement("img");
    img.className = "we-media we-media--fit we-slide";
    img.alt = "";
    img.draggable = false;
    img.style.opacity = "0";
    parent.appendChild(img);
    layers.push(img);
  }
  let top = 0;
  let index = 0;
  const timer = window.setInterval(tick, entry.intervalMs);
  const installed = { intervalMs: entry.intervalMs };
  function stop() {
    window.clearInterval(timer);
    for (const img of layers) if (img.parentNode) img.parentNode.removeChild(img);
    if (activeImageSlideshow === installed) activeImageSlideshow = null;
  }
  installed.stop = stop;
  installed.media = media;
  installed.entry = entry;
  installed.order = order;
  activeImageSlideshow = installed;
  function tick() {
    // 脱离文档 ⇒ 立刻停表摘图（换壁纸 / 清壁纸 / 切层都走这条路）。
    if (!media.isConnected || !parent.isConnected) { stop(); return; }
    // 页面隐藏时不推进：后台标签页里连续解码大图只会白烧 CPU，回来再继续。
    if (document.hidden) return;
    index = (index + 1) % order.length;
    const incoming = layers[1 - top];
    const outgoing = layers[top];
    incoming.src = order[index];
    let settled = false;
    const commit = () => {
      if (settled) return;
      settled = true;
      incoming.style.transition = "opacity " + SLIDE_FADE_MS + "ms ease";
      outgoing.style.transition = "opacity " + SLIDE_FADE_MS + "ms ease";
      incoming.style.opacity = "1";
      outgoing.style.opacity = "0";
      top = 1 - top;
    };
    // 已解码就直接交接；否则等这一张真到位（load 或 error 都算「这一拍该结束了」），
    // 避免慢图把一整拍拖成空白。
    if (incoming.complete && incoming.naturalWidth > 0) commit();
    else {
      incoming.addEventListener("load", commit, { once: true });
      incoming.addEventListener("error", commit, { once: true });
    }
  }
  // 预载第二张：第一拍切过去之前就把它拉下来，首拍才不会空。
  layers[1].src = order[1 % order.length];
}

/**
 * 图内周期改了（设置项 `pictureSlideSeconds`）：把当前这张图上的过场层原地重装。
 * 图片档的层键只有 type+url，改设置不会触发 syncLayers 重建，所以这里显式收尾再装一次
 *（`scheduleImageSlideshow` 的缓存按 `id@周期` 分桶，新周期必然是冷取）。
 */
function refreshImageSlideshow(sel) {
  if (!sel || sel.type !== "image" || typeof sel.slidesUrl !== "string" || sel.slidesUrl === "") return;
  const current = activeImageSlideshow;
  if (!current) return;
  current.stop();
  if (current.media && current.media.isConnected) scheduleImageSlideshow(current.media, sel);
}

// ── Occlusion pause (遮挡暂停, WE-style) ────────────────────────────────────
// Desktop Wallpaper Engine pauses rendering whenever the wallpaper is covered
// — the main reason its GPU load is ~0 most of the time. Browsers cannot
// detect window occlusion directly, so we use the two closest proxies:
// document.hidden (minimized / tab switched away) and window focus loss
// (another app took the foreground; the wallpaper is likely covered). Pausing
// the <video> stops decode entirely (rVFC stops → decode engine → 0); on
// restore, the effective playing state resumes automatically unless the user
// manually paused. Web/iframe wallpapers cannot be paused from outside — they
// are only throttled by the browser while the page is hidden.
export {
  applySelection, buildMedia, refreshImageSlideshow,
};

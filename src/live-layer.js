/**
 * live-layer.js — **实时渲染管线**：live 渲染与控制、看护心跳、判失败、抓帧回填、指针转发、
 * poster/挂载/抓首帧，以及壁纸层的构建（syncLayers）与过场过渡。
 *
 * 为什么单独一个文件：这是"壁纸层从建到退"的整条链路。留在 client.js 里会被**别的域**
 * （媒体集成、GPU 帧槽助手、用户属性、diag 上报）切开成若干不相邻区段 ⇒ "画面为什么没出来"
 * 要跨几段读完；放在这里只需读一个文件。
 *
 * 契约（本文件是客户端程序的一部分，构建期由 scripts/build-client.mjs 内联进 bundle 的
 * 工厂作用域，"外部作用域"= 同一 prelude / src/client.js 的顶层。依赖见下表分组
 * （清单只在这里维护，不在此处写死数量）：
 *   状态 store        selection · gpuFrameUi · liveWatch · livePointerFrame · liveApplied ·
 *                     bootRestore · liveDiagOn · LIVE_FIRST_FRAME_MS（后五个由本文件声明，
 *                     因被外部读取而导出）
 *   DOM 常量/标记      LAYER_ID · SCRIM_ID · ACTIVE_ATTR · IS_EDGE · CSS（prelude）
 *   层与轮换          syncSceneAudio · releaseLayerMedia · fadingLayerNode · pendingRotationFade ·
 *                     ROTATION_FADE_MS · commitRotationSwitch · switchTransitionOf · layerKeyDiff ·
 *                     switchFrames · openRotationAudioGate · releaseRotationAudioGateFor ·
 *                     rotationAudioHoldActive · scheduleSceneVideoResync
 *   live 与帧          livePauseReason · GPU_FRAME_AREA_TOL · probeGpuFrameState ·
 *                     markGpuFramePin · markGpuFrameProbed ·
 *                     refreshStaticFrameNodes · prepareSceneLiveStage ·
 *                     prepareSceneStaticStage · prepareLiveTimeouts · clearPrepareLiveTimeout ·
 *                     disposePreparedMedia · disposeMediaEl · buildMedia
 *   播放与音频        applyVideoPlayback · isEffectivelyPlaying · weAudioVolume · startMediaSync ·
 *                     stopMediaSync · mediaTimer · weStartDraw · weStopDraw · weDrawCtx ·
 *                     applyEffects/clearEffects（prelude）· reportClientDiag · emit ·
 *                     persistSelection · applySelection · applyStoredUserProps ·
 *                     loadInventory（传输类软失败重试前刷库存）·
 *                     apiFetch/apiHead/apiJson（prelude）
 * 提供的入口（被 client.js 或守卫引用，其余是同族助手）：
 *   syncLayers · startLiveWatch · stopLiveWatch · liveFail · liveRenderEnabled · liveRenderUrl ·
 *   liveFailReasonOf · liveLog · liveStateBrief · liveDiagVerbose · liveStats · applyLiveControls ·
 *   scheduleLiveFrameBackfill · cancelLiveFrameBackfill · liveFrameEl · buildLivePoster ·
 *   scheduleLiveMount · createLiveFrame · retireFadingLayer · toggleLiveDiag ·
 *   clearLiveSessionFailures（显式重试入口：清会话内软失败，见那里）·
 *   refreshUnderlayColor / clearUnderlayColor（画布兜底色：壁纸的代表色 → 根元素背景）·
 *   nudgeWallpaperRepaint / probeWallpaperOnScreen（可见性恢复：一次性复合成微推 + 在屏留痕）
 *   ＋ 供外部**读**的状态：liveWatch · livePointerFrame · liveApplied · liveDiagOn ·
 *     LIVE_FIRST_FRAME_MS · bootRestore
 *
 * 不变量：
 *   · `liveLog(tag, detail?, level?, verboseOnly?)` 是**客户端上报的唯一出口**：三档
 *     `error` / `warn` / `info`（与宿主 `lib/log.js` 同集合，见 `LIVE_LEVELS`），缺省与未知
 *     一律 `info`；`verboseOnly` 的调用点在 `weLiveDebug` 关闭时**连字符串都不构造**。
 *   · 档位随同源像素请求以 `&lvl=` 上行（宿主对未知 / 缺失落 `info`）；**判据**：影响显示
 *     效果的非正常表现才是 `warn`（判失败、stall 自救、准备期超时降级），其余全 `info`。
 *   · **live 看护只有一条时间线**：`liveWatch` 是唯一的活动看护记录，start/stop 必须成对
 *     （startLiveWatch 自己会停掉上一个；stopLiveWatch 清 timer）。判失败与首帧确认都写它。
 *   · **抓帧回填不得覆盖新壁纸**：scheduleLiveFrameBackfill 的落地回调必须重校验 token/wid
 *     （换壁纸期间挂起的回填是最容易写错的一处）。
 *   · `syncLayers` 是**幂等的**：它可被 emit / 轮换 / 面板反复调用，只按 key 差量改 DOM，
 *     并且在 emit 周期内运行时**不得**再同步 emit（会重入 listener 链直到爆栈）。
 *   · 定时器与 rAF 全部登记在可取消的句柄上（watch.timer / liveMountTimer / livePointerRaf /
 *     backfill.timer）—— 卸载路径逐个取消，漏一个就是"卸载后仍在跑"。
 *   · **首帧预算不是固定墙钟**：基准 + 按 `scenePkgBytes` 放大（封顶 `LIVE_FIRST_FRAME_MAX_MS`），
 *     且"宿主载荷账本说字节还在涨"时每拍重置计时 —— 首帧必须等整包到齐，把传输算成
 *     "渲染不出来"是本文件最贵的一个误判（会写进**全局**失败记忆）。
 *   · **隐藏 / 不播的实例不拉载荷**：`createLiveFrame` 延迟赋 src、`suspendLivePayload`
 *     中途摘 src（about:blank 会中止在飞请求），都由 `armDeferredLiveFrame` 在
 *     "可见且应播"时补回；层键不含这个状态 ⇒ 不触发重建、垫底图全程在位。
 *   · **失败记忆带管线身份**：`sceneLiveFailures` 只在**同一条管线**内有效 —— bundle 变了、
 *     或媒体源从无到有，`migrateStaleLiveFailures` 就作废它一次（面板那行失败文案的唯一
 *     来源就是它；旧断言会让修好的版本看起来"完全没作用"）。反向不清（见那里）。
 *   · **层所有权 = 本文件独占（P-D S4）**：`LAYER_ID` / `SCRIM_ID` 两层是进程内单例，只有本文件
 *     建/领养/退役（`obtainLayerNode` / `syncScrimElement` / `retireFadingLayer`），`src/client.js`
 *     的 fiber cleanup 摘净。`packages/media-bridge` 浏览器半边**不得**建层/退层/持 `#layer` 引用；
 *     判据 = `test/verify-layer-ownership.mjs`（P1–P4，负对照含"两包各建层 / 退役后残留 iframe"）。
 *   · 本文件必须保持浏览器安全（无 import / require / Node API），且**不得有顶层可执行语句**
 *     读 client.js 的 const（会被内联到 bundle 顶部，撞 TDZ）。
 */

function liveRenderEnabled(selLike) {
  return Boolean(selLike && selLike.sceneLive === true
    // 失败记忆的值是失败原因（'timeout' / 'stall'）；兼容旧的 true。
    && !(selLike.sceneLiveFailures && selLike.sceneLiveFailures[String(selLike.id)])
    // 会话内的软失败（传输未完成 / 渲染页加载失败 / 运行中断）同样让位给回退链，但它
    // **不落盘**、且在冷却后被自动重试清掉（见 scheduleLiveTransferRetry）。
    && !liveSessionFailures.has(String(selLike.id))
    && ((selLike.type === "scene" && selLike.sceneLiveSrc)
      || (selLike.type === "web" && selLike.webLiveSrc)));
}
// 失败原因 → 可读文案（设置面板展示，便于用户反馈「为什么黑」）。
//
// ⚠️ 文案里的时长**从常量插值**，不写死数字：这几个阈值一旦调参，写死的文案就会对用户撒谎。
// 为此这两个阈值常量的声明被**提到本常量之前** —— 顶层模板字符串引用后面声明的 `const` 会撞 TDZ。
const LIVE_FIRST_FRAME_MS = 15000;
const LIVE_STALL_TICKS = 20;
// 取值用 getter 现取（不在模块级冻结）：语言由 locale 服务在 bundle 求值之后确定，
// 冻结的值会让 en 界面的失败行永远停在中文（见 src/i18n/i18n.js 的"模块级冻结"纪律）。
const LIVE_FAIL_LABELS = {
  // 首帧预算按包体放大（15s 基准起），持久记忆只存 reason 不存预算；不要在这里写死
  // 基准秒数，否则大包实测等了近 30s，界面却报"15 秒内无画面"。
  get timeout() { return weT("首帧超时（预算内无画面）"); },
  get stall() { return weT("运行中断（{secs} 秒无帧）", { secs: LIVE_STALL_TICKS }); },
  get load() { return weT("壁纸加载失败"); },
  // 软失败（**不落盘**）：载荷没传完、渲染页装配失败或运行中断 —— 证据是"这张壁纸
  // 渲染不出来"以外的另一种事实（如重启换了媒体源端口），所以只进会话内记忆 + 自动重试。
  get transfer() { return weT("载荷传输未完成（下载停滞）"); },
};
// 会话内的**软失败**记忆（wid → 原因）：传输类失败不写共享设置。
// 为什么必须与 sceneLiveFailures 分开：那份是宿主持久化设置（所有窗口共用），
// 一次被饿死的传输写进去 = 把"网络/磁盘一时没供上"变成**每个窗口**的永久降级，
// 而证据并不支持这个结论（实测：同一张壁纸在另一个实例里 1–2s 就出帧了）。
const liveSessionFailures = new Map();
function liveFailReasonOf(selLike) {
  const m = selLike && selLike.sceneLiveFailures;
  const v = m ? m[String(selLike && selLike.id)] : null;
  if (v) return LIVE_FAIL_LABELS[v] || weT("渲染失败");
  const soft = liveSessionFailures.get(String(selLike && selLike.id));
  return soft ? (LIVE_FAIL_LABELS[soft] || weT("渲染失败")) : "";
}
// objectFit（object-fit 语义）→ WebWallGL fit 值。center 无精确对应
//（渲染器的 contain 即完整显示居中，视觉最近似）；fill（拉伸变形）→ stretch。
const SCENE_LIVE_FIT = { cover: "cover", contain: "contain", center: "contain", fill: "stretch" };
// 载荷路径的尾巴。宿主给的是**源**（origin），路径在这里拼 —— 换源不用改路径，
// 也避免宿主与客户端各写一份可能漂移的前缀。
const SCENE_FILES_PATH = "/wallpaper-engine/scene-files";
// 宿主载荷账本（首帧看护判"传输还在动吗"的唯一真源，见 livePayloadFlowing）。
const SCENE_PAYLOAD_PROGRESS_PATH = "/scene-payload-progress";
/**
 * 页面是不是跑在**非本机**的 http(s) 源上（远程桌面 / 代理进来的客户端）。
 * 只有 http(s) 才谈得上"远程"：dsh-app:// 这类壳内自定义 scheme 的页面必然在本机；
 * 判不出（URL 解析失败）也按本机算 —— 误判成远程的代价是大包挤应用源那条慢路，
 * 误判成本机的代价是整条 live 链路在远程端全灭，后者贵得多。
 */
function originIsRemoteHttp(origin) {
  try {
    const u = new URL(String(origin || ""));
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const h = u.hostname;
    return !(h === "127.0.0.1" || h === "localhost" || h === "[::1]" || h === "::1" || h === "0.0.0.0");
  } catch { return false; }
}
/**
 * 场景载荷该从哪个 origin 取（不含路径；网页壁纸不问这个，见 liveRenderUrl）。
 * 宿主媒体源只有本机可达 ⇒ 页面自己就是远程的（location.origin 是代理 origin）时
 * 必须回落页面自身 origin —— 载荷要经代理转发才能活；诊断信标不在此列，它固定打
 * 页面自己的 `${BASE}/diag`（见 src/live-layer/diag.js）。
 * 本机页面维持宿主媒体源（带宽主路径，见 ensureSceneMediaOrigin）。
 */
function resolveSceneMediaBase() {
  const hostSceneBase = selection.inventory && selection.inventory.sceneMediaBase;
  if (typeof hostSceneBase === "string" && hostSceneBase && !originIsRemoteHttp(typeof location !== "undefined" ? location.origin : "")) {
    // 宿主媒体源：它自己起在 loopback 上、路由就在 BASE 下，**不带**挂载前缀。
    return hostSceneBase + SCENE_FILES_PATH;
  }
  // 应用源回落（远程页面 / 媒体源不可用）：相对路径 + 挂载前缀——
  // 反代把 DSH 挂在子路径下时，站点根的 /wallpaper-engine/* 会被网关吞掉。
  return apiUrl(SCENE_FILES_PATH);
}

/**
 * 把宿主媒体源的 **loopback 绝对 URL** 剥成相对路径。
 *
 * 只有"页面本身跑在远程 http(s) 上"并且"URL 指向本机 loopback"两条同时成立才剥：
 * 前者是症状的成因（loopback 地址在客户端上指向客户端自己），后者保证剥掉的那一段
 * 确实不可达。本机页面、`dsh-app://` 壳内页面、非 loopback 的绝对 URL 一律返回空串
 * ⇒ 调用点保持原行为。
 */
function remoteLoopbackPath(url) {
  if (!originIsRemoteHttp(typeof location !== "undefined" ? location.origin : "")) return "";
  try {
    const u = new URL(String(url || ""));
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    const h = u.hostname;
    const isLoopback = h === "127.0.0.1" || h === "localhost" || h === "::1"
      || h === "[::1]" || h === "0.0.0.0";
    if (!isLoopback) return "";
    return u.pathname + u.search + u.hash;
  } catch { return ""; }
}

/**
 * web 壁纸的 live 入口地址。
 *
 * 宿主给的 `webLiveSrc` 是**宿主媒体源**（独立 loopback 端口）的绝对 URL：本机客户端
 * 取得到，远程客户端上它指向客户端自己 ⇒ `ERR_CONNECTION_REFUSED`，症状是「先闪出作者
 * 预览图、随后整块黑」。远程页面于是改成**相对路径 + 挂载前缀**：由浏览器按当前（代理）
 * origin 解析，经代理回主端口。沙箱一格没动：仍是 `allow-scripts`，不透明源没有放宽。
 * ⚠️ 主端口的 `/scene-files` 仍受宿主请求准入约束：DSH 0.3/0.4 会按 `Sec-Fetch-Site`
 * 拒绝不透明源，因此远程 HTTP 客户端在当前插件架构下仍可能 403（本机 loopback 媒体源
 * 对它不可达）；这条回落路径只能服务没有该准入的宿主。
 */
function webLiveSrcFor(webEntry) {
  const entry = String(webEntry || "");
  if (!entry) return "";
  const remoteRel = remoteLoopbackPath(entry);
  if (remoteRel) return apiUrl(remoteRel);
  if (/^https?:\/\//i.test(webEntry)) return entry;   // 本机 / 非 loopback 的绝对 URL：原样
  return apiUrl(entry);                              // 旧 host 的回退形态（BASE 下的相对路径）
}
/**
 * native 画质档要传给引擎的 `renderDpr`。
 * 取设备像素比（"按屏幕实际像素渲染"）；引擎自己再按物理最长边 4096 回收，
 * 这里只防 0 / NaN / 离谱超采样把画布撑爆。
 */
function liveRenderDpr(selLike) {
  const raw = typeof window !== "undefined" && window ? Number(window.devicePixelRatio) : 1;
  const device = Number.isFinite(raw) && raw > 0 ? raw : 1;
  // 上限只认 schema 的三个档（0.75 / 1 / 1.5）；缺省 1 = 按 CSS 像素渲染。
  // 实际 DPR = min(设备 DPR, 上限) —— 1.5 只在 HiDPI 屏上生效，4K@100% 下仍是 1×。
  const capRaw = Number(selLike && selLike.sceneRenderDpr);
  const cap = [0.75, 1, 1.5].includes(capRaw) ? capRaw : 1;
  return Math.min(device, cap);
}
function liveRenderUrl(selLike) {
  const isWeb = selLike.type === "web";
  // scene：src 是 mediaBase 下的 token（渲染页用它拼 httpSource）。
  // web：src 必须是**完整入口 URL**（渲染页的 web 形态直接 iframe 加载它，
  // 并从同目录取 project.json）—— 传 token 会被当成相对 URL 而 404。
  //
  // host 给的 webLiveSrc 正常情况下已是**绝对 URL**：网页壁纸的整个载荷
  //（入口 HTML + 全部子资源）由 host 自己的壁纸媒体源（独立 loopback 端口）
  // 提供。原因见 host 的 ensureMediaOrigin：DSH Desktop 的能力头栅栏，以及
  // DSH 0.3/0.4 Web 对 `Sec-Fetch-Site: cross-site` 的统一准入，都会拒绝不透明源
  // 的沙箱 iframe 对插件路由的请求 —— 于是入口/子资源一律 403，表现就是
  //「预览图正常、随后整块黑」。只有旧 host / 媒体源启动失败时才回落成应用源
  // 相对路径（这种回落只在宿主不拦不透明源的旧版本上可用）。
  const webEntry = String(selLike.webLiveSrc || "");
  // 远程端 web 壁纸的入口必须剥成本地可达的相对路径：绝对 URL 见 webLiveSrcFor。
  const src = isWeb ? webLiveSrcFor(webEntry) : selLike.sceneLiveSrc;
  const fit = SCENE_LIVE_FIT[selLike.objectFit] || "cover";
  const fps = SCENE_LIVE_FPS_VALUES.includes(selLike.sceneLiveFps) ? selLike.sceneLiveFps : 30;
  const muted = weAudioVolume() > 0 ? "false" : "true";
  // 场景载荷的源：默认**宿主说了算**（inventory.sceneMediaBase = 独立壁纸媒体源的 origin，
  // 见 resolveSceneMediaBase —— 那里同时决定远程页面回落自身 origin 的口径）。
  // 宿主给空串（原生浏览器 / 媒体源不可用 / 库里没有可实时渲染的场景）⇒ 回落应用源，
  // 即改动前的行为。**客户端不再自己拼 location.origin**：70–90MB 的 scene.pkg 走应用源
  // 那条路挤不过首帧 LIVE_FIRST_FRAME_MS 预算（那里还要买纹理解码与 shader 编译）。
  // 网页壁纸**不走**这个源：它的入口是绝对 URL（webLiveSrc），mediaBase 对它只剩
  //「诊断信标打哪个 origin」一个用途，保持原样以免多动一条已经通的链。
  // 网页壁纸的 mediaBase 只给诊断信标用，保持页面 origin；场景走 resolveSceneMediaBase
  //（它已经把 /scene-files 尾巴与挂载前缀算进去了，见那里）。
  const mediaBase = isWeb
    ? (typeof location !== "undefined" && location.origin ? location.origin : "") + SCENE_FILES_PATH
    : resolveSceneMediaBase();
  // 渲染页 iframe 的 URL 同样要带挂载前缀：它也是站点根下的插件路由。
  return apiUrl("/wallpaper-engine/scene-live/index.html?type=" + (isWeb ? "web" : "scene")
    // 网页壁纸必须严格沙箱：第三方 workshop HTML 不得继承 DSH 的 origin
    //（否则可冒用宿主身份调宿主 API / 读宿主存储）——只给 allow-scripts，
    // 控制经渲染页的 postMessage 通道下发，shim 由宿主注入 HTML 响应。
    + (isWeb ? "&webSandbox=strict" : "")
    + "&fit=" + fit + "&sceneFps=" + fps + "&muted=" + muted
    // 仅用于场景首帧；同一文档切换时走 applyLiveControls，不进入 layerWantKey。
    + (!isWeb && selLike.sceneMouseParallax === false ? "&mouseParallax=0" : "")
    // 自动画质（webwallgl 的 autoQuality）：渲染页的关闭开关是 `autoq=0`。默认不传 = 引擎按
    // 帧率自行降后处理/粒子/AA；**关掉本设置**（sceneAutoQuality=false）才显式关掉，保住发光 /
    // 音频可视化 / 光晕 —— 弱 GPU 上帧率压不住上限时它会一路降到 postProcessing=off，
    // 视觉上就是"动态效果全没了"，而用户往往要的是效果，不是那几帧。
    + (selLike.sceneAutoQuality === false ? "&autoq=0" : "")
    // 场景画质档：native 用引擎已支持的两个 URL 覆盖恢复原始分辨率
    //（软渲染默认把画布 DPR 压到 0.5、贴图降到 0.6 档 —— 4K 上就是明显模糊）。
    // resources 由引擎自己从 location.search 读，renderDpr 由渲染页转给 createScene。
    + (!isWeb && selLike.sceneRenderQuality === "native"
      ? "&resources=native&renderDpr=" + liveRenderDpr(selLike) : "")
    // 抗锯齿档（#550）：值域与引擎的 AntiAliasingMode 同集（见 SCENE_ANTIALIASING_VALUES）。
    // 只在**场景**壁纸带这个参数：网页壁纸走 iframe，引擎的 AA 对它没有意义。
    // off 是引擎默认 ⇒ **不追加参数**，升级后旧引擎（不认识 aa）看到的 URL 与之前逐字节相同。
    + (!isWeb && liveAntiAliasing(selLike) !== "off"
      ? "&aa=" + liveAntiAliasing(selLike) : "")
    // SceneScript 信任档（#615）：WebWallGL 3.5 的引擎默认是 off；本插件**兼容优先**，
    // 缺键按 trusted 传（与旧版动态文字/交互一致），用户可按壁纸显式覆盖为 isolated / off。
    // 所以这里对场景**总是**追加 scriptTrust（不再省略缺省）—— 显式传才对得上本仓默认。
    + (!isWeb ? "&scriptTrust=" + liveScriptTrustOf(selLike) : "")
    // WE 官方素材（local-assets）：host 报告素材目录可用时才打开渲染页的
    // 本地素材通路（探测 /api/local-assets，按名取官方像素）；否则渲染页
    // 静默走程序化复刻，连探测请求都不发。
    + (selection.inventory && selection.inventory.weAssetsAvailable ? "&localAssets=1" : "")
    + "&src=" + encodeURIComponent(src)
    + "&mediaBase=" + encodeURIComponent(mediaBase));
}
/**
 * 抗锯齿档（`sceneAntiAliasing`）→ 渲染页 URL / `createScene` 认的字面量。
 *
 * 值域只有 `SCENE_ANTIALIASING_VALUES`（settings-schema.js 的单一真源，与 webwallgl 的
 * `AntiAliasingMode` 逐字同集）；缺键 / 未知值一律回落 `off` —— 与引擎默认一致，
 * 于是老存档与老引擎都保持升级前的画面。默认 `off` 时调用方**不往 URL 追加 `aa`**。
 *
 * 声明在 `liveRenderUrl` **之后**是刻意的：`test/verify-scene-live.mjs` 的 #419 行为用例
 * 把 `originIsRemoteHttp … liveRenderUrl` 那段切进 vm 求值，本函数引用模块内的
 * `SCENE_ANTIALIASING_VALUES`，留在切片外才不会让那段判据多背一个隐式依赖
 *（函数声明会提升，位置不影响调用）。
 */
function liveAntiAliasing(selLike) {
  const raw = selLike && selLike.sceneAntiAliasing;
  return SCENE_ANTIALIASING_VALUES.includes(raw) ? raw : "off";
}
/**
 * SceneScript 信任档（`sceneScriptTrust`，按壁纸 id 索引）→ 渲染页 URL / `createScene` 认的
 * 字面量。**兼容优先的默认**：缺键、未知值、非对象一律回落 `trusted`（与 Wallpaper Engine
 * 一致，升级后动态文字/交互与旧版一致）；`isolated`（实验）与 `off` 只能由用户按壁纸显式覆盖。
 */
function liveScriptTrustOf(selLike) {
  const map = selLike && selLike.sceneScriptTrust;
  const raw = map && typeof map === "object" ? map[String((selLike && selLike.id) || "")] : "";
  return raw === "off" || raw === "isolated" ? raw : "trusted";
}
// 向 live iframe 的 __wp 控制面收敛播放态/音量/fit/限帧目标。每次 emit 驱动的
// syncLayers 与每秒心跳 tick 都会调用，但**只在目标值变化时真正下发**：
// 渲染页的 resume() 会重置帧计量器（resetFrameMeter），若每秒无条件 resume，
// 紧随其后的心跳读数永远是 fps=0 → 首帧判定永不通过 → 15s 误降级（实测：首帧就绪前那次 in-flight 探针会打断心跳，读数恒为 0）。setVolume/setFit 同理省掉每秒无谓的跨文档调用。
// 帧率不在本函数里另开第二条 setSceneFps 通道：统一委托 applyLiveGuardFps（按其 __wp 文档账本去重），
// 让电池省电（batterySaverActive）与 UI 停顿降帧（liveGuard）在同一目标值上取 min 后单点下发。
const liveApplied = { frame: null, wp: null, playing: null, volume: null, fit: null, antiAliasing: null, mouseParallax: null };
function applyLiveControls(frame) {
  if (!frame) return;
  let wp;
  try { wp = frame.contentWindow && frame.contentWindow.__wp; } catch { return; }
  if (!wp) return; // 渲染页未就绪：心跳 tick 每秒重试
  // 新 iframe，或同一 iframe 换了新文档（__wp 是新对象）→ 强制全量同步一次。
  // 只比 frame 元素会漏掉 about:blank 挂起后重载：新文档拿不回创建后改过的音量/fit/AA/限帧。
  if (liveApplied.frame !== frame || liveApplied.wp !== wp) {
    liveApplied.frame = frame;
    liveApplied.wp = wp;
    liveApplied.playing = null;
    liveApplied.volume = null;
    liveApplied.fit = null;
    liveApplied.antiAliasing = null;
    liveApplied.mouseParallax = null;
    try { resetLiveFpsLedger(); } catch { /* 隔离台架未装限帧账本时忽略 */ }
  }
  try {
    // 暂停时也同步，预热页被领养或同一 iframe 重载后以当前设置为准。
    const mouseParallax = selection.sceneMouseParallax !== false;
    if (selection.type === "scene" && liveApplied.mouseParallax !== mouseParallax
      && typeof wp.setSceneMouseParallax === "function") {
      wp.setSceneMouseParallax(mouseParallax);
      liveApplied.mouseParallax = mouseParallax;
    }
  } catch { /* 单独重试相机控制，不阻塞暂停、音量和画质同步 */ }
  try {
    // 软渲染兜底：探测到软后端且用户没关开关时，把播放意图钉在暂停，
    // 只用最后一帧当静态画面。用户关掉开关后这里自然恢复 resume。
    const playing = isEffectivelyPlaying() && !liveSoftRenderPauseOn();
    if (liveApplied.playing !== playing) {
      if (playing) wp.resume(); else wp.pause();
      liveApplied.playing = playing;
    }
    // 闸内（正在淡入的新层）目标音量为 0：等旧层退场后再由
    // releaseRotationAudioGateFor 恢复。
    const volume = rotationAudioHoldActive() ? 0 : weAudioVolume();
    if (liveApplied.volume !== volume && typeof wp.setVolume === "function") {
      wp.setVolume(volume);
      liveApplied.volume = volume;
    }
    const fit = SCENE_LIVE_FIT[selection.objectFit] || "cover";
    if (liveApplied.fit !== fit && typeof wp.setFit === "function") {
      wp.setFit(fit);
      liveApplied.fit = fit;
    }
    // 抗锯齿档热更（#550）：不再塞进 layerWantKey 触发整个场景包重载，直接写当前
    // 渲染页。新 iframe 的 URL 已带初始 aa；先用渲染页回报的 requested 初始化账本，
    // 避免对刚建好的页多调一次 setQuality 把自动画质的初始状态固定成显式值。
    if (liveApplied.antiAliasing === null && typeof wp.getAntiAliasingStatus === "function") {
      const aaState = wp.getAntiAliasingStatus();
      if (aaState && typeof aaState.requested === "string") liveApplied.antiAliasing = aaState.requested;
    }
    const wantAntiAliasing = selection.type === "scene" ? liveAntiAliasing(selection) : "off";
    if (liveApplied.antiAliasing !== wantAntiAliasing && typeof wp.setAntiAliasing === "function") {
      wp.setAntiAliasing(wantAntiAliasing);
      liveApplied.antiAliasing = wantAntiAliasing;
    }
  } catch { /* 渲染页内部异常：下一 tick 重试 */ }
  // 电池省电 / liveGuard 的目标帧率收敛（内部按 __wp 的实际已下发值去重，稳态不跨文档调用）。
  try { applyLiveGuardFps(frame, typeof liveGuardUntil === "number" ? liveGuardUntil : 0, Date.now()); } catch { /* 下一 tick 重试 */ }
}

// 本文件是组装点：诊断 / 心跳 / 指针 / 内容闸门 / 兜底色五个域由构建期按 INLINE_MODULES
// 顺序内联在本文件之前（见 scripts/build-client.mjs）。下面保留 syncLayers 与层轮换收尾、
// toggleLiveDiag 与导出块。导出块只列本文件真声明过的名字；搬出去的名字由各自模块导出。
// ── syncLayers 的分段助手：抽出的每一段都只读模块级单例 `selection` / 只调模块级函数
//（`selection` 与 `IS_EDGE` 在本模块内是自由变量 —— 构建期与 client.js 同一作用域）
// ⇒ syncLayers 只留编排。

function layerWantKey(layerLive) {
  return selection.type + "\u0000" + selection.url + "\u0000"
    + (IS_EDGE && selection.edgeCompat === true ? "canvas" : "video")
    // Scene wallpapers: the media kind depends on sceneVideo (MP4 <video> vs
    // static-frame <img>), and the 404 fallback nulls sceneVideo — the key
    // must reflect it so the fallback rebuilds the layer.
    // ⚠️ live 生效期间不算它：buildMedia 的 isSceneVideo 已被 isLive 短路，此时
    // sceneVideo 只影响「live 失败后的回退」，进 key 只会白白冷启动渲染页 ——
    // 「sceneVideo 诚实化」的时序补拉（scheduleSceneVideoResync）落地时正好会
    // 触发这种无意义重建。live 一失效，下面的 live 段就变化 → 仍会重建，且那一次
    // 会用上当时的 sceneVideo 值（回退路径因此照旧正确）。
    + "\u0000" + (layerLive ? "" : (selection.sceneVideo || ""))
    + "\u0000" + (selection.sceneAudioUrl || "")
    // Scene live render: entering/leaving live（开关切换、按壁纸失败记忆、
    // 帧率档变更 → iframe query 变化）都必须重建层；fit/音量不进 key ——
    // 它们经 __wp.setFit/setVolume 热切，无需重载渲染页。
    + "\u0000" + ((selection.type === "scene" || selection.type === "web")
      ? (layerLive
        // weAssetsAvailable 进 key：素材目录开关切换时 live iframe URL 的
        // localAssets 参数变化，必须重建渲染页才生效。
        // **sceneMediaBase 也进 key**：它决定渲染页从哪个源拉 `scene.pkg`
        //（空串 = 回落应用源，那条路在大包上会饿死）。宿主把媒体源端出来之后
        //（可能晚于本实例启动，见 client 的 loadInventory），这一格变化即触发
        // 一次重建 —— 否则旧渲染页会一直用着 URL 里那份陈旧的 mediaBase。
        ? "live\u0000" + (selection.sceneLiveSrc || selection.webLiveSrc) + "\u0000" + selection.sceneLiveFps
          // **sceneAutoQuality 也进 key**：它决定渲染页 URL 里的 `autoq=0`，
          // 与帧率档 / localAssets / sceneMediaBase 同一类（都改 iframe query）。
          // 少了这一格 ⇒ 切换「自动画质」时 wantKey 不变 ⇒ syncLayers 判定「不重建」
          // ⇒ 旧渲染页继续按默认（自动画质开）跑，开关看起来完全失效。
          + "\u0000" + (selection.sceneAutoQuality === false ? "aq0" : "aq1")
          // 画质档改 iframe query（resources / renderDpr）⇒ 必须进 key，
          // 否则切档时 wantKey 不变、旧渲染页继续按 auto 跑，「原始画质」看着完全没反应。
          + "\u0000" + (selection.sceneRenderQuality === "native" ? "rqN" + (selection.sceneRenderDpr || 1) : "rqA")
          // 抗锯齿档**故意不进 wantKey**：它由 applyLiveControls 经 __wp.setAntiAliasing
          // 热更（与 fit / volume 同路），切档不重载整个场景包。URL 的初始 aa 只负责
          // 冷建 / 预热那一份；预热页被领养后若档位已变，同一热更路径会补齐。
          + "\u0000" + (selection.inventory && selection.inventory.weAssetsAvailable ? "la1" : "")
          // SceneScript 信任档改的是 iframe URL 的 scriptTrust，且 createScene 只在建场时
          // 读取 ⇒ 必须进 wantKey，切档会重建渲染页（不能热更）。
          + "\u0000st:" + (selection.type === "scene" ? liveScriptTrustOf(selection) : "off")
          + "\u0000" + ((selection.inventory && selection.inventory.sceneMediaBase) || "")
        : "nolive")
      : "")
    // Web 壁纸的「出图来源」与「自定义画面」都不改 `selection.url` ⇒ 必须自己进 key，
    // 否则切档 / 导入 / 清除时 wantKey 不变，syncLayers 直接复用旧层，海报与档位都不动。
    + "\u0000" + (selection.type === "web"
      ? "wf" + (Number((selection.frameVariants || {})[String(selection.id)]) || 0)
        + "/" + ((selection.customFrames || {})[String(selection.id)] ? "c1" : "c0")
      : "");
}

function obtainLayerNode(wantKey) {
  let node = document.getElementById(LAYER_ID);
  // 渐变路径旧层已让出 LAYER_ID；mock 环境的 stale byId 命中按 weFading 排除。
  if (node && node.dataset && node.dataset.weFading === "1") node = null;
  if (!node && pendingStagedLayerNode) {
    // live/web 轮换的节点级领养：staging 容器整体转为新层 —— iframe 全程不
    // 移动（同文档 reparent 会重载文档），渲染/加载状态零扰动。
    node = pendingStagedLayerNode;
    pendingStagedLayerNode = null;
    node.id = LAYER_ID;
    node.dataset.weKey = wantKey;
    node.dataset.weWid = String(selection.id || "");
    node.className = "we-layer";
    const adoptedLive = node.querySelector && node.querySelector("iframe.we-live-iframe");
    if (adoptedLive) {
      // 首帧已在准备期确认：立即点亮 + 心跳续跑运行期看护。
      try { adoptedLive.classList.add("we-live-on"); } catch { /* ignore */ }
      // 领养路径的渲染页是**已经在出帧**的热页：紧接着的 applyLiveControls
      // （syncLayers 后段）若判定「非有效播放」会把它 pause 掉，而暂停中的渲染页
      // __wpStats.frame() 恒为 {fps:0,running:false} —— 首帧看护必须据此暂停
      // 计时（见 startLiveWatch），否则 15s 后误判首帧超时并永久降级。
      liveLog("adopt-live", "wid=" + selection.id + " 节点级领养（渲染页不重载）");
      if (!liveFrameDeferred(adoptedLive)) { try { startLiveWatch(adoptedLive, selection.id); } catch { /* ignore */ } }
    }
  }
  if (!node) {
    node = document.createElement("div");
    node.id = LAYER_ID;
    node.className = "we-layer";
    node.dataset.weKey = wantKey;
    node.dataset.weWid = String(selection.id || "");
    const built = buildMedia(selection);
    if (Array.isArray(built)) for (const el of built) node.appendChild(el);
    else node.appendChild(built);
    document.body.appendChild(node);
  }
  return node;
}

function disposeOutgoingLayer(node, outgoing, switchTr, startFade) {
  if (outgoing) {
    if (layerContentReady(node)) {
      if (startFade) startLayerTransition(node, outgoing, switchTr);
      else {
        // 硬切：旧层一次性退场（释放媒体 + 放行新层音频），再停掉旧的镜像绘制循环。
        // Release the previous draw loop: without this, switching from an Edge
        // canvas video to a non-canvas wallpaper (image/web/scene, or Edge 兼容
        // turned off) would keep the old hidden <video> referenced and playing
        // forever — CPU/GPU/battery + memory leak per switch (rotation mixes
        // types). weStartDraw() re-initialises when a canvas exists again.
        retireFadingLayer();
        weStopDraw();
      }
    } else {
      armLayerContentReveal(node, outgoing, switchTr, startFade);
    }
  }
}

function syncScrimElement() {
  // 2. Scrim element (always present while a wallpaper is active).
  const scrim = document.getElementById(SCRIM_ID);
  if (selection.url) {
    if (!scrim) {
      const s = document.createElement("div");
      s.id = SCRIM_ID;
      s.className = "we-scrim";
      document.body.appendChild(s);
    }
    setWallpaperActive(true);
  } else {
    if (scrim) scrim.remove();
    setWallpaperActive(false);
  }
}

function syncSceneFrameProbe() {
  // 3. GPU 抓帧缓存状态（面板提示 + 清除入口）：场景壁纸才可能被抓帧。
  // 带 TTL 去重，syncLayers 调用频繁也不会打爆 HEAD。
  if (selection.type === "scene" && selection.sceneFrameUrl) {
    try { probeGpuFrameState(selection.sceneFrameUrl, false); } catch { /* ignore */ }
  }
}

function reclaimLayerAdoptionSlot() {
  // 4. 元素级领养槽位收尾不变量：槽位寿命 = 一次建层。
  // buildMedia 只在 video / sceneVideo / 静态帧 img 三条分支里收编它，而：
  // ① live 分支自建 iframe（`return frame` / `return [poster, frame]`）——
  //    准备期 live 首帧探测超时会回退出视频/静态帧探针并写进槽位（见
  //    prepareSceneLiveStage 注释：探测放弃刻意不簿记 sceneLiveFailures，因此
  //    随后 buildMedia 的 isLive 仍为 true），两者不一致时槽里那个元素既不上
  //    屏、也没有任何路径能释放它：detached 的 <video> 是解码器根，失去句柄后
  //    仍满速解码到页面关闭（实测 4K ≈35% 单核/个，gc() 收不走），且它属于
  //    **上一张壁纸** —— 之后的非提交重建（liveFail / fps 档位切换等）会按 tag
  //    命中并把它领养进当前层 → 画面串味；
  // ② 节点级领养（pendingStagedLayerNode）整条绕过 buildMedia，同样不收编。
  // 放在 syncLayers 收尾（该函数无提前 return，故本助手只做释放）：无论走哪条
  // 建层/领养路径、无论 buildMedia 是否被调用，退出时槽位必空。空槽位调用是 no-op。
  disposePreparedMedia();
}

function syncLayers() {
  // 失败记忆的管线核对放在最前：它可能把 `sceneLiveFailures` 清掉，而本函数下面就要用它
  // 算层键（清掉 ⇒ 这一跳直接重建回 live，用户不必手动重开开关）。
  migrateStaleLiveFailures();

  // 轮换渐变标记在入口消费：commitRotationSwitch 置位后首个 syncLayers 即
  // applySelection 的 emit；无旧层可淡（首壁纸/已清除）时自然作废，绝不
  // 滞留到下一次无关重建。
  const rotationFade = pendingRotationFade;
  pendingRotationFade = false;
  // 1. Wallpaper element.
  let existing = document.getElementById(LAYER_ID);
  if (selection.url) {
    // live 是否生效只需算一次：它同时决定「media 种类看不看 sceneVideo」与 live 段本身。
    const layerLive = (selection.type === "scene" || selection.type === "web") && liveRenderEnabled(selection);
    // 本次切换用的过场（类型 + 方向 + 毫秒）也只算一次：startFade 判定与两处调用点共用。
    // 真正换层那一跳才抽随机过场（同一次 emit 里类型/方向/时长只算这一次）。
    const switchTr = switchTransitionOf(selection, true);
    const wantKey = layerWantKey(layerLive);
    let gotKey = existing && existing.dataset.weKey;
    // 上一跳停在"等新层画面"上、而这一跳要换层：LAYER_ID 在**还没有画面**的那个层手里，
    // 屏上其实是它守着的旧层。那个空层从未上屏，就地拆掉；这一跳的旧层取守着的那个 ——
    // 否则连切两下会各露一次底色。（键相同则不动：那只是同一次切换的又一次 emit。）
    if (pendingReveal && pendingReveal.node === existing && gotKey !== wantKey) {
      const blank = existing;
      existing = pendingReveal.outgoing || null;
      forgetPendingReveal();
      stopLiveWatch();                 // 空层的心跳随它一起停
      releaseLayerMedia(blank);
      try { blank.remove(); } catch { /* ignore */ }
      gotKey = existing && existing.dataset.weKey;
      if (existing) {
        // 守着的那个层全程没有离开过屏，它就是**当前壁纸那一层**：把 LAYER_ID 还给它、
        // 清掉待退役标记（否则下面会当它是废层，再建一个重复的层出来）。它的心跳在
        // 上一跳里停了，按领养路径同一套规则补回。
        try { existing.dataset.weFading = ""; } catch { /* ignore */ }
        fadingLayerNode = null;
        try { existing.id = LAYER_ID; } catch { /* ignore */ }
        const heldLive = existing.querySelector("iframe.we-live-iframe");
        // 延迟载荷的帧不武装（还没 src）：它自己的 load 回调会补上（见 createLiveFrame）。
        if (heldLive && !liveFrameDeferred(heldLive)) { try { startLiveWatch(heldLive, selection.id); } catch { /* ignore */ } }
      }
    }
    let startFade = false;
    let outgoing = null;               // 这一跳的旧层（让出 LAYER_ID，留到新层有画面为止）
    if (existing && gotKey !== wantKey) {
      liveLog("layer-rebuild", layerKeyDiff(gotKey, wantKey) + " " + liveStateBrief());
      // 交叉淡化判定：**换壁纸**（手动点选/轮换提交，层上 weWid ≠ 当前选择 id）
      // 一律淡出 —— 旧层保留被新层盖过去（真交叉淡化）；**同一张壁纸的内部重建**
      // （live 降级/fps 档/切换出图来源/live 开关，weWid 相同）保持硬切：重建前后是
      // 同一条 BGM，淡出 + 音频闸会让它断 ~2s，反而更糟。rotationFade（轮换
      // commit 的显式标记）作为兜底保留 —— 覆盖 weWid 缺失或轮换同 wid 极端角落。
      const widChanged = String(existing.dataset.weWid || "") !== String(selection.id || "");
      // 过场类型为「硬切」时根本不进过渡路径 —— 但"不搞过场"不等于"现在就拆"：
      // 旧层的处置统一放在新层建好之后（见下面的切层内容闸门）。
      startFade = (rotationFade || widChanged) && switchTr.id !== "cut";
      outgoing = existing;
      // 旧层让出 LAYER_ID（新层要用它）并标记为待退役；拆/淡都推迟到新层建好之后。
      outgoing.dataset.weFading = "1";
      try { outgoing.id = ""; } catch { /* ignore */ }
      // 任何时刻最多 2 层：更早那一份"守层 / 淡出层"先退役（这一跳接着守的那个不算）。
      if (fadingLayerNode && fadingLayerNode !== outgoing) retireFadingLayer();
      fadingLayerNode = outgoing;
      // 旧 live 心跳退役（iframe 本身保活续播）；新层的 watch 由 buildMedia
      // （fresh load 或领养路径）重启。
      stopLiveWatch();
    }
    const node = obtainLayerNode(wantKey);
    // ── 旧层处置：新层有画面 ⇒ 立刻按过场 / 硬切换；还没有画面 ⇒ 旧层留在屏上，
    //    新层先不参与绘制，画面一到就放行（见本文件上方的切层内容闸门）。─────────
    //    过场：新层在旧层之上入场（旧层保持不透明垫着，玻璃 backdrop-filter 依赖
    //    不透明背景）；旧层退场 / 音频放行 / 收尾清理都在 startLayerTransition 里统一处理。
    disposeOutgoingLayer(node, outgoing, switchTr, startFade);
    const canvas = node.querySelector("canvas.we-media--canvas");
    const video = node.querySelector("video");
    // 画布兜底色（见本文件上方的 refreshUnderlayColor / scheduleUnderlaySample）：
    // 幂等，同一次挂载只排一次取样；换壁纸即作废上一张的结果。
    refreshUnderlayColor();
    scheduleUnderlaySample(node);
    // Scene live render: 播放态/音量/fit 向渲染页 __wp 收敛（每次 emit 幂等；
    // __wp 未就绪时由心跳 tick 每秒兜底），并挂上指针注入（capture 监听一次
    // 注册，此后只更新目标 frame 引用）。
    const liveFrame = node.querySelector("iframe.we-live-iframe");
    if (liveFrame) {
      // 延迟/暂停中的载荷：可见且应播时补回 src（幂等；可见性变化会 emit → 走到这里）。
      // 放在 applyLiveControls 之前：补了 src 之后这一拍起渲染页才存在，控制面才有对象。
      armDeferredLiveFrame(liveFrame);
      applyLiveControls(liveFrame);
      ensureLivePointer(liveFrame);
      // 领养路径补挂激活态：这一跳没有重建层（同一张壁纸的再次 apply / revalidate /
      // stopLiveWatch 之后的那一跳），但 `selection.sceneLiveActive` 可能已被清成 false，
      // 而它的唯一置真点是**首帧门**——帧已在出帧时那扇门一辈子不会再走（`watch.firstFrame`
      // 已为真）⇒ 标志永久为假，指针注入与媒体桥（频谱 / Now Playing）双双静默失效，
      // 画面却照旧在播（用户只看得到"壁纸有时候坏了"）。这里按**同一套就绪判据**把
      // 语义补回来：心跳在，且这一拍真的在出帧（网页壁纸按"渲染页可达"）。
      // 判据与心跳自愈共用**同一个函数体**（`liveHeartbeatReady`，见它自己的注释）：它要求
      // 网页窗口的 `getState` 可读 ⇒ 可达到底但还没 load 完的窗口恒 false，而心跳那边早就在
      // 认这帧 —— 两边对同一帧答案不同，缝就出在那里。现在两处逐字同源；`liveFrameReady`
      // 只留给 `scheduleLiveMount` 的预热页。
      // 时序：本块在心跳起动（上面 adopt-live 分支的 startLiveWatch）之后 —— `liveWatch`
      // 与刚武装的对象是同一个，`firstFrame` 此刻可能还是 false（首帧要等一拍 tick），
      // 于是这里以"这一拍就有帧"直接判定，不等那一拍。
      const watchHere = liveWatch;
      if (!selection.sceneLiveActive && watchHere && watchHere.frame === liveFrame
          && liveFrame.isConnected && !liveFrameDeferred(liveFrame)
          && isEffectivelyPlaying()
          && liveHeartbeatReady(liveFrame, liveStats(liveFrame), liveStateOf(liveFrame), selection.type === "web")) {
        selection.sceneLiveActive = true;
        liveLog("live-rearm", "wid=" + selection.id + " 领养后补挂激活态（指针注入 / 媒体桥恢复）", "info");
      }
    } else {
      // 非 live 壁纸 / iframe 已移除：不留下窗口监听或旧帧引用。
      try { detachLivePointerListeners(); } catch { /* ignore */ }
    }
    // Edge-only: drive the canvas mirror from the hidden decoder video.
    // Incremental guard: every emit (including the 500ms transcode poll) used
    // to run a FULL weStopDraw + weStartDraw — rebuilding the ResizeObserver,
    // re-registering rVFC and forcing a getComputedStyle read each time.
    // Same canvas + same video → the draw loop is already running; skip it.
    // (自定义壁纸的 objectFit 变更由「适配」按钮直接写 weDrawCtx.fit。)
    if (canvas && video) {
      const sameDraw = weDrawCtx && weDrawCtx.canvas === canvas && weDrawCtx.video === video;
      if (!sameDraw) weStartDraw(canvas, video, canvas.className.indexOf("we-media--fit") !== -1);
    }
    if (video) {
      // 播放态收敛：意图 → 元素真实状态，失败时回写 store 让「播放」
      // 按钮回来（见 applyVideoPlayback）。
      applyVideoPlayback(video);
      // Keep the rate in sync on every layer sync (covers rate changes while
      // the same wallpaper keeps playing — instant, no media reload).
      try { if (video.playbackRate !== selection.playbackRate) video.playbackRate = selection.playbackRate; } catch { /* ignore */ }
      // Frame-skip transcode (帧率上限): play the original now, swap to the
      // capped-fps re-encode when the host finishes it (no-op when cap is 0).
      // ⑤：触发归**视频通道**（这条类型专属逻辑不再留在实时管线里）。
      videoChannelAfterLayerBuild(video, selection);
    } else if (selection.videoPlaying === false || selection.videoError) {
      // 没有 <video>（图片 / 网页 / 静态帧壁纸）: 上一个视频留下的失败态必须
      // 清掉，否则卡片会继续显示属于上一张壁纸的错误。这里不 emit —— 本次
      // syncLayers 正是由 emit 驱动的，当前渲染会读到清空后的值。
      selection.videoPlaying = true;
      selection.videoError = "";
    }
  } else if (existing) {
    weStopDraw();
    stopLiveWatch();
    try { detachLivePointerListeners(); } catch { /* ignore */ }
    // 选择被清除：这一跳的旧层与"守着旧层的待显影层"都要一起退场 —— 壁上无壁纸时
    // 屏上不该留着任何一层的像素。
    forgetPendingReveal();
    retireFadingLayer();
    releaseLayerMedia(existing);
    existing.remove();
    // 壁上无壁纸 ⇒ 兜底色一并撤掉（否则根元素会一直带着上一张壁纸的颜色）。
    clearUnderlayColor();
  }
  if (!selection.url) {
    try { detachLivePointerListeners(); } catch { /* ignore */ }
    disposePreparedMedia(); // 层未建（选择已清除）：滞留就绪元素立即释放
    if (pendingStagedLayerNode) {
      const div = pendingStagedLayerNode;
      pendingStagedLayerNode = null;
      try {
        const f = div.querySelector && div.querySelector("iframe");
        if (f) disposeMediaEl(f);
      } catch { /* ignore */ }
      try { div.remove(); } catch { /* ignore */ }
    }
  }

  syncScrimElement();

  syncSceneFrameProbe();

  reclaimLayerAdoptionSlot();
}

// ── 轮换渐变：旧层退役 ───────────────────────────────────────────────────────
// retireFadingLayer: 快速连切时上一份 fading 层即时退役（任何时刻最多 2 层）。
// scheduleFadingLayerRemoval: 渐变宽限期后移除旧层并释放其媒体。

// ── 切换过场：把「新层入场 + 旧层退场」交给选定的过场动画 ────────────────────
// 只走内联样式 + 一个通用 transition 规则（.we-layer--switch），不写死每种过场的
// ·-on 类，好处是新增过场只需在 switchFrames 里加一条。
// cut 不会走到这里：调用方已把 startFade 置假、走「立即拆旧层」的硬切路径。
// 过场收尾：新层必须回到「干净」状态 —— 留着内联 transform / clip-path /
// will-change 会让满屏视频永久占一个合成层（applyEffects 特意避免这种开销）。
function resetLayerSwitchStyles(node) {
  if (!node) return;
  try { node.className = "we-layer"; } catch { /* ignore */ }
  try {
    node.style.transform = "";
    node.style.opacity = "";
    node.style.clipPath = "";
    node.style.removeProperty("--we-switch-ms");
  } catch { /* ignore */ }
}

/**
 * 开关"逐秒心跳"诊断日志（面板「live 诊断日志」开关）。
 * 留痕也归本函数：**开关本身必须留痕**（强制档不受该开关影响），否则事后无法判断
 * 那一刻是否在记。返回翻转后的值。
 */
function toggleLiveDiag() {
  liveDiagOn = !liveDiagVerbose();
  liveLog("diag-" + (liveDiagOn ? "on" : "off"),
    liveDiagOn ? "逐秒心跳日志已开启（本会话有效，刷新后失效）" : "逐秒心跳日志已关闭");
  return liveDiagOn;
}
// ⚠️ 这张表只许列**本文件真的声明过**的名字。`retireFadingLayer` / `nudgeWallpaperRepaint`
// 住在 `src/wallpaper/layer-core.js`（内联构建把整块 `export` 剥掉、两个文件并进同一作用域 ⇒ 抄错了
// 也照样解析），但"导出自己没声明的名字"在任何真 ESM 语境下都是链接期错误
// （`node --check` 报 `Export '…' is not defined in module`），故不列于此。
export {
  liveRenderEnabled, liveRenderUrl, liveFailReasonOf, applyLiveControls, liveApplied, LIVE_FIRST_FRAME_MS, syncLayers, toggleLiveDiag,
};

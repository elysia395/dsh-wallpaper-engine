/**
 * settings-toggle-handlers.js — 设置开关处理器（独立配置 / 场景实时 / 播放 / 系统），从 `src/client.js` 按族搬出，函数体逐字未改。
 *
 * 口径：本段含玻璃子项「独立配置」三函数，以及场景实时（开机延迟/帧率/自动画质/软渲染暂停）、播放倍速与限帧、镜像、适配目标、三种暂停与启动暂停、live 诊断开关。
 *
 * 契约：
 *   1) 本文件不 import —— 构建期由 scripts/build-client.mjs 内联在正文之前，与正文同处一个扁平作用域；
 *      函数体引用的 selection / setSetting / setTransient / emit / weT 等自由名由正文与其它内联模块提供。
 *   2) 搬移只改了"声明住哪"：正文逐字节来自拆前的 src/client.js 对应区间。
 *   3) 顶层只有函数声明：不读正文的 const、不挂监听 ⇒ 无 TDZ 风险。
 */
// ⚠️ 只有 `glassMode` 一个键：能读自己的值这件事，由"注册表 params ↔ 接线点"（守卫 ④）
//    与"写了必须被 CSS 读到"（⑬）保证。
function onToggleChildIndependent(id, on) {
  const next = Object.assign({}, selection.glassMode);
  if (on) next[id] = "custom"; else delete next[id];
  setSetting("glassMode", next);
  emit();
}
/** 某一个子项的「独立配置」是否已开（**只看模式**）。 */
function childIndependentOn(id) {
  return !!(selection.glassMode && selection.glassMode[id] === "custom");
}
// 子 UI 独立参数：写它自己的键。键名优先取描述符 `params[p].key`（既有面的键不是
// 派生名，如 sidebarContentAlpha），没有描述符时才回落到 childGlassKey。
// ⚠️ 必须把 SliderRow 的第二参 `live` 透传下去：拖动期只写值 + applyEffects，不 emit；
//    否则卡片滑杆每格都全量重渲染 + 落盘去抖，和全局滑杆手感完全不同（实测）。
// ⚠️ **参数只在 custom 档生效**（v10 的 `glassValue`：inherit 读全局 / off 读最实）。
//    侧栏「详细玻璃调节」的胶囊行是**旧"值即状态"时代**留下的，没有独立配置开关 ⇒ 一调
//    参数就必须把该面推进 custom，否则写进去的值被 inherit 档忽略、控件变成死旋钮
//    （实测：侧栏拖「胶囊雾化」30px，画面仍是 8px）。其余调用点（卡片 / 独立配置行）
//    本来就只在 custom 档渲染；已经是 custom 时不写第二次。
function onGlassChildParam(id, param, value, live) {
  const s = typeof GLASS_SURFACES !== "undefined"
    ? GLASS_SURFACES.find((x) => x.id === id)
    : null;
  const key = (s && s.params && s.params[param] && s.params[param].key) || childGlassKey(id, param);
  const mode = selection.glassMode;
  if (s && s.params && s.params[param] && (!mode || mode[id] !== "custom")) {
    setSetting("glassMode", Object.assign({}, mode, { [id]: "custom" }));
  }
  commitLiveSetting(key, value, live === true);
}

// ── 面级三态切换（「其他区域玻璃」卡片用）────────────────────────────────────
/**
 * 一个玻璃面的身份：从 schema 描述符派生（不再手写第二张表）。
 * `GLASS_SURFACES` 随 schema 内联在同一作用域；策略 / 原生挡 / 参数 / seed 都写在描述符里。
 */
function glassZoneSpec(id) {
  const s = typeof GLASS_SURFACES !== "undefined"
    ? GLASS_SURFACES.find((x) => x.id === id)
    : null;
  if (!s) return null;
  return {
    policy: s.policyId || null,
    native: id === "conversation" ? "thinkingNative" : null,
    params: Object.keys(s.params || {}),
    keys: Object.fromEntries(Object.entries(s.params || {}).map(([p, v]) => [p, v.key])),
    follow: s.followValues || null,
    seed: s.seed || null,
  };
}
/** 该面当前的有效模式（把「策略原生 / 原生挡」也折算成 off）。 */
function glassZoneModeOf(spec, id) {
  const rec = selection.glassMode;
  const stored = rec && rec[id];
  if (stored === "off" || stored === "custom") return stored;
  if (spec.policy && selection.glassSurfacePolicy
    && selection.glassSurfacePolicy[spec.policy] === "native") return "off";
  if (spec.native && selection[spec.native] === true) return "off";
  return "inherit";
}
/** 首次进入「自定义」的 seed：从当前跟随的有效值反算（与 writer 曲线同源，见 P2 等价性判据）。 */
function glassZoneSeed(id, spec) {
  if (spec.follow) return Object.assign({}, spec.follow);
  const gA = Number(selection.glassAlpha) || 0;
  const gB = Number(selection.blur) || 0;
  const out = {};
  if (spec.seed === "panel") { out.transparency = gA; out.blur = gB; }
  else if (spec.seed === "content") { out.transparency = gA; }
  else if (spec.seed === "overlay-hover") {
    const a = Math.min(0.65, Math.max(0.45, 0.45 + (1 - gA / 100) * 0.2));
    out.transparency = Math.round((1 - a) * 100); out.blur = gB;
  } else if (spec.seed === "overlay-file") {
    const a = Math.min(1, Math.max(0.25, gA / 100 || 0.8));
    out.transparency = Math.round((1 - a) * 100); out.blur = gB;
  } else if (spec.seed === "chat") {
    out.fidelity = Number(selection.glassFidelity);
    // ⚠️ 底色**故意不 seed**：`conversationColor` 是**单值**（同一色喂给浅/深两支），而
    // 跟随态是按主题分取的 `glassColor` 对。取 light 侧写进去 ⇒ 深色主题下点「自定义」
    // 会把 dark 支从深色玻璃色改成浅色（实测 #0d1524 → #ffffff，正是本 PR 想消灭的跳变）。
    // 留空 = 自定义仍跟随主题对（`hasOwnValue("") === false`），用户自己点色板才分叉。
  }
  return out;
}
/**
 * 「这个面用谁的参数」三态：off / follow / custom。
 *
 * 为什么收成一个处理器：若每张卡各拼一遍（mode + 参数 + 策略），一次点「关闭」
 * 要写 2–3 个键、发 2–3 次 emit —— 每次 emit 都跑全量 applyEffects + 整棵面板重渲染，
 * 中间还会闪现"mode 已改、参数未改"的半态。这里一次算好补丁、一次落盘、一次 emit。
 *
 * 语义：
 *   · 有策略的面：off = policy native，其余 = auto；参数不动（可逆）
 *   · 对话框：off = thinkingNative，其余 = false（「正文原生」是它的关法）
 *   · 其余面（含胶囊）：off = `glassMode[id]='off'`（第三态），参数不动
 *   · 进入 custom：从跟随的有效值 seed，避免"点自定义就跳变"。
 *     ⚠️ 这是**每次**从跟随回来都会发生（不是"只有第一次"）：跟随 → 自定义会把上次存下的
 *     自定义参数覆盖成当前跟随值。取舍是刻意的 —— 保证"点自定义那一刻画面不跳"优先于
 *     "保留上次调参"；与 off → custom 的"参数原样保留"（只在参数全为零的旧归零态才 seed）
 *     是两条不同的语义，别把这里的「每次」当成笔误。
 */
function onGlassZoneMode(id, mode) {
  const z = glassZoneSpec(id);
  if (!z) return;
  const prev = glassZoneModeOf(z, id);
  const m = mode === "custom" ? "custom" : (mode === "off" ? "off" : "inherit");
  const nextMode = Object.assign({}, selection.glassMode);
  const patch = {};
  if (z.policy) {
    patch.glassSurfacePolicy = Object.assign({}, selection.glassSurfacePolicy,
      { [z.policy]: m === "off" ? "native" : "auto" });
  }
  if (z.native) patch[z.native] = m === "off";
  if (m === "custom") nextMode[id] = "custom";
  else if (m === "off" && z.params.length && !z.policy && !z.native) nextMode[id] = "off";
  else delete nextMode[id];
  // 首次从「跟随」进入自定义（或旧档里 off 的参数全为 0）⇒ 按跟随的有效值 seed。
  const numericZero = z.params.length > 0 && z.params.every((p) => {
    const v = selection[z.keys[p]];
    return v === undefined || v === null || v === "" || Number(v) === 0;
  });
  if (m === "custom" && (prev === "inherit" || (prev === "off" && numericZero))) {
    const seed = glassZoneSeed(id, z);
    for (const p of Object.keys(seed)) {
      if (z.params.includes(p)) patch[z.keys[p]] = seed[p];
    }
  }
  patch.glassMode = nextMode;
  for (const k of Object.keys(patch)) setSetting(k, patch[k]);
  emit();
}

/** 「全部跟随全局」：把一批面的策略 / 原生挡 / 独立模式一次收回跟随态（同样只发一次 emit）。 */
function onGlassZonesFollowAll(ids) {
  const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
  if (!list.length) return;
  const nextMode = Object.assign({}, selection.glassMode);
  const policy = Object.assign({}, selection.glassSurfacePolicy);
  const patch = {};
  for (const id of list) {
    const z = glassZoneSpec(id);
    if (!z) continue;
    if (z.policy) policy[z.policy] = "auto";
    if (z.native) patch[z.native] = false;
    delete nextMode[id];
  }
  patch.glassMode = nextMode;
  patch.glassSurfacePolicy = policy;
  for (const k of Object.keys(patch)) setSetting(k, patch[k]);
  emit();
}
// 场景 / 网页实时渲染的总开关就是**显式重试入口**：除写设置外还要清空全部失败记忆
//（含**会话内**的传输类软失败 —— 它不在设置里），并重建层与音频互斥态。
// 五件事必须一起发生，所以它是一个处理器，而不是渲染器里的五行。
function onToggleSceneLive(next) {
  setSetting("sceneLive", next === true);
  setSetting("sceneLiveFailures", {});
  prepareLiveTimeouts.clear(); // 准备期 live 超时冷却一并清零
  clearLiveSessionFailures();  // 会话内的传输类软失败同样要清
  syncLayers();                // key 的 live 段变化 → 层重建（升级/降级）
  syncSceneAudio(selection);   // 音频互斥状态随形态切换
  emit();
}
function onLiveBootDelay(secs) { setSetting("liveBootDelay", secs); emit(); }
function onSceneLiveFps(f) { setSetting("sceneLiveFps", f); syncLayers(); emit(); }
function onSceneMouseParallax(next) { setSetting("sceneMouseParallax", next !== false); syncLayers(); emit(); }
// 播放模式（#578）：background = 不挂指针注入、不拉系统音频（DEFAULTS 基线；该键在 PRESET_EXCLUDED_KEYS，新装也取此值）；interactive = 旧行为。
// 切到 background 时要真正停掉宿主音频采集：syncLayers 卸载指针监听，restartMediaSyncForLiveFrame
// 重建媒体链路；设置落盘后主动通知宿主 /media-status，让 ensureMedia 当场调 setAudio(false) 停采集。
// flushPersist 失败（resolve false）时不能把「已落盘」当成功：宿主仍读旧配置，采集会继续。
// 每次失败后推迟重试一次；无论成败都通知宿主重读当前配置（若仅其它命名空间失败，核心簇已落盘时
// 也能立刻停音频），最终仍失败则上报诊断，不再无声吞掉。
function notifyPlaybackModeAfterPersist(retriesLeft) {
  let persisted;
  try { persisted = typeof flushPersist === "function" ? flushPersist() : Promise.resolve(true); }
  catch { persisted = Promise.resolve(false); }
  return Promise.resolve(persisted).then((ok) => {
    if (ok === false && retriesLeft > 0) {
      setTimeout(() => notifyPlaybackModeAfterPersist(retriesLeft - 1), 1000);
    } else if (ok === false && typeof reportClientDiag === "function") {
      reportClientDiag("playback-mode-persist-fail", "playbackMode background was not persisted after retry");
    }
    try { if (typeof apiJson === "function") apiJson("/media-status").catch(() => {}); } catch { /* ignore */ }
  });
}
function onPlaybackMode(v) {
  const mode = v === "interactive" ? "interactive" : "background";
  setSetting("playbackMode", mode);
  // 切到背景模式时等设置落盘后通知宿主重算媒体策略：系统音频采集要当场停掉，
  // 不能等下一拍 /now-playing（暂停 / 隐藏或关闭媒体集成时那一拍不会发生）。
  if (mode === "background") {
    notifyPlaybackModeAfterPersist(1);
  }
  syncLayers();
  try { if (typeof restartMediaSyncForLiveFrame === "function") restartMediaSyncForLiveFrame(); } catch { /* ignore */ }
  emit();
}
// 自动画质开关：值进渲染页 URL（autoq=0）⇒ 必须重建层（syncLayers）。
// switchRow 的 onChange 直接收下一态 boolean（DSH 上游 Switch 语义）。
function onSceneAutoQuality(next) { setSetting("sceneAutoQuality", next === true); syncLayers(); emit(); }
// 软件渲染兜底：关掉即恢复「软渲染也照跑实时」，下次 sync 会把暂停态解除。
function onSceneSoftRenderPause(next) { setSetting("sceneSoftRenderPause", next === true); syncLayers(); emit(); }
// 场景画质档（auto / native）决定 iframe URL 里的 resources / renderDpr ⇒ 必须重建层。
function onSceneRenderQuality(v) { setSetting("sceneRenderQuality", v === "native" ? "native" : "auto"); syncLayers(); emit(); }
// 原始画质档的 DPR 上限（0.75 / 1 / 1.5），同样决定 iframe URL ⇒ 重建层。
function onSceneRenderDpr(v) {
  const n = Number(v);
  setSetting("sceneRenderDpr", [0.75, 1, 1.5].includes(n) ? n : 1);
  syncLayers(); emit();
}
// 抗锯齿档（off / fxaa / msaa2 / msaa4）：值进渲染页 URL（`aa=`）⇒ 必须重建层。
// 白名单来自 schema 的 SCENE_ANTIALIASING_VALUES（与引擎 AntiAliasingMode 同集）；
// 未知值回落 off —— 与渲染页的回落口径一致，写脏值不会让画面停在一个引擎不认的档。
function onSceneAntiAliasing(v) {
  setSetting("sceneAntiAliasing", SCENE_ANTIALIASING_VALUES.includes(v) ? v : "off");
  syncLayers(); emit();
}
// SceneScript 信任档：按壁纸 id 存覆盖；某壁纸没有覆盖 / 覆盖值未知时，运行时按 trusted 处理（兼容优先，见 liveScriptTrustOf）。
// 值进渲染页 URL 的 scriptTrust，createScene 只在建场时读取 ⇒ 必须重建层（不能热更）。
// 选回 trusted 时删该壁纸的覆盖键（回到上述运行时回落）；off / isolated 才落映射。未知值忽略。
function onSceneScriptTrust(v) {
  const wid = String(selection.id || "");
  if (!wid) return;
  const next = Object.assign({}, selection.sceneScriptTrust || {});
  if (v === "trusted") delete next[wid];
  else if (v === "isolated" || v === "off") next[wid] = v;
  else return;
  setSetting("sceneScriptTrust", next);
  syncLayers(); emit();
}
function onPlaybackRate(rate) { setSetting("playbackRate", rate); emit(); }
function onFpsCap(cap) {
  // 大文件档停用抽帧转码：保留 fpsCap 原值供切回 512MB 后恢复，但不接受新请求。
  if (!uploadLimitIsDefault(selection.uploadMaxBytes)) { emit(); return; }
  // 用户主动改上限：这一轮抽帧升级允许当场换源（自动触发的那一轮不允许，见 upgradeByUser）。
  try { noteFpsCapChange(); } catch { /* ignore */ }
  setSetting("fpsCap", cap);
  refreshMediaInfo(true);
  emit();
}
// 单文件上限：固定字节档位。大文件档放大上传入口并停用整片抽帧转码；
// fpsCap 设置本身原样保留，切回 512MB 后自然恢复。降低档位只禁止超限壁纸选择，不删文件。
async function onUploadMaxBytes(bytes) {
  const next = Number(bytes);
  if (!UPLOAD_LIMIT_VALUES.includes(next) || selection.uploadMaxBytes === next) return;
  setSetting("uploadMaxBytes", next);
  // 盘上的值才是宿主路由的判据：立即落盘并等这一轮（含已排队的下一轮）PUT 完成。
  // 不能只发不等 —— 切回 512MB 时 /media-info、/transcoded 会抢在 PUT 前撞旧档位的 409 门控。
  let persisted = null;
  try { if (typeof flushPersist === "function") persisted = flushPersist(); } catch { /* 下一次写盘仍会带上新档位 */ }
  if (!uploadLimitIsDefault(next)) {
    try { abortTranscodeUpgrade(); } catch { /* ignore */ }
    if (typeof disableVideoTranscodeState === "function") disableVideoTranscodeState();
    try {
      const layer = document.getElementById(LAYER_ID);
      const video = layer && layer.querySelector && layer.querySelector("video");
      if (video && video.dataset && video.dataset.weTranscoded) revertTranscodedVideo(video);
    } catch { /* ignore */ }
    // 收禁立即反映到 UI；恢复方向必须等盘上的档位也回到 512MB 才 emit，避免提前触发转码。
    emit();
  }
  if (persisted && typeof persisted.then === "function") { try { await persisted; } catch { /* ignore */ } }
  // 会重算选择：当前视频若超过新上限会被拦下并留下 blockedNote；同时 applyEffects/emit
  // 让转码策略生效：禁用时取消在途 ffmpeg；切回 512MB 档时按保留的 fpsCap 重试（此时新档位已落盘）。
  if (typeof revalidateSelection === "function") revalidateSelection();
  else emit();
}
function onFlip(next) { setSetting("flip", next === true); emit(); }
function onAdapterTarget(e) { setSetting("adapterTarget", e.target.value); emit(); }
function onPauseOnHidden(next) { setSetting("pauseOnHidden", next === true); emit(); }
function onPauseOnBlur(next) { setSetting("pauseOnBlur", next === true); emit(); }
// 电池供电策略三态（#517）：off 不处理 / pause 电池时暂停 / saver 电池时省电限帧。
// 控件是 <select>（React 合成 onChange 取 e.target.value）；值域与 schema 的 batteryPolicy 一致，未知值回落 off。
function onPauseOnBattery(e) {
  const raw = e && typeof e === "object" && e.target ? e.target.value : e;
  setSetting("pauseOnBattery", raw === "pause" || raw === "saver" ? raw : "off");
  syncLayers();
  emit();
}
// 自动暂停总开关与各触发源开关：写入即 emit → syncLayers / applyEffects
// 重算有效播放态（视频 / live 渲染页 / 外置场景 BGM 都跟随同一判据）。
function onAutoPauseEnabled(next) { setSetting("autoPauseEnabled", next === true); emit(); }
function onPauseOnIdle(next) { setSetting("pauseOnIdle", next === true); emit(); }
function onIdleProbeEnabled(next) { setSetting("idleProbeEnabled", next === true); emit(); }
function onPauseOnSettings(next) { setSetting("pauseOnSettings", next === true); emit(); }
function onPauseOnCovered(next) { setSetting("pauseOnCovered", next === true); emit(); }
function onPageOcclusionEnabled(next) { setSetting("pageOcclusionEnabled", next === true); emit(); }
function onStartPaused(next) { setSetting("startPaused", next === true); emit(); }
// 实时壁纸播放时停用右栏模糊（#532 S2-1）：DEFAULTS 与 factory-author 新装均为关，勾选才写 true；emit 后玻璃层重算门控。
function onLiveGlassBlurYield(next) { setSetting("liveGlassBlurYield", next === true); emit(); }
// 打开设置窗或内圆实时播放时停用玻璃模糊（方案 A）：DEFAULTS 与 factory-author 新装均为关，显式勾选才写 true；emit 后玻璃层重算门控。
function onLiveShellBlurYield(next) { setSetting("liveShellBlurYield", next === true); emit(); }
function onToggleLiveDiag() { toggleLiveDiag(); emit(); }

// ── Prismux 对标：四态主题模式（浅色/深色/外圆/内圆） / 六大主题基底 / 内圆玻璃 / 思考态动图处理器 ──
// 「跟随系统深浅」开启前的主题模式（设备本地记忆，与玻璃文字阴影前值同口径）：
// 关闭开关时恢复，避免一次试用就把用户的玻璃 / 固定浅深色选择永久改掉。
const THEME_FOLLOW_PREV_KEY = "dsh-wallpaper-engine:theme-follow-prev-mode";
function themeFollowPrevSave(mode) {
  if (mode !== "light" && mode !== "dark" && mode !== "glass") return;
  try { if (typeof localStorage !== "undefined") localStorage.setItem(THEME_FOLLOW_PREV_KEY, mode); } catch { /* ignore */ }
}
function themeFollowPrevRead() {
  try {
    if (typeof localStorage === "undefined") return "";
    const v = localStorage.getItem(THEME_FOLLOW_PREV_KEY);
    return (v === "light" || v === "dark" || v === "glass") ? v : "";
  } catch { return ""; }
}
function themeFollowPrevClear() {
  try { if (typeof localStorage !== "undefined") localStorage.removeItem(THEME_FOLLOW_PREV_KEY); } catch { /* ignore */ }
}
function onThemeMode(mode) {
  const next = (mode === "light" || mode === "dark") ? mode : "glass";
  const nextInner = mode === "inner" ? true : (mode === "outer" ? false : null);
  // 玻璃子包未跑：玻璃主题不可用，点它不生效（设置里也保持原样），由外观页的提示说明原因。
  if (next === "glass" && typeof glassComponentAvailable === "function" && !glassComponentAvailable()) return;
  // 手动点选浅色 / 深色 / 玻璃 = 退出「跟随系统深浅」，随后按用户所选固定下来。
  if (selection && selection.themeFollowSystem === true) {
    setSetting("themeFollowSystem", false);
    themeFollowPrevClear(); // 手动另选 = 放弃“关闭跟随时恢复原模式”的记忆
  }
  const livePrevMode = (typeof glassThemeCurrentMode === "function" && glassThemeCurrentMode()) || selection.themeMode;
  const wasGlass = selection.themeMode === "glass" || livePrevMode === "glass";
  // 离开玻璃态：记住这次玻璃里的文字阴影选择，并把浅/深色恢复到进入玻璃前的值。
  if (wasGlass && next !== "glass") {
    if (typeof glassThemeLeaveTextShadow === "function") glassThemeLeaveTextShadow();
    else if (typeof glassThemeRememberTextShadow === "function") glassThemeRememberTextShadow(selection.textShadow === true);
  }
  setSetting("themeMode", next);
  if (nextInner !== null) {
    setSetting("glassInnerCornersBeta", nextInner);
  }
  // 从浅色切到外圆/内圆玻璃时：若玻璃明暗还是旧迁移遗留的 'auto'（跟随宿主偏好），
  // 浅色写入宿主的 preference='light' 会把玻璃一起拉成白底（wallpaper-glass-light）；
  // 收口回深色档 'dark'（DEFAULTS 基线与 factory-author 新装均如此；仅当用户未显式选中浅色玻璃 'light'），恢复原有玻璃设置。
  if (!wasGlass && next === "glass" && selection.glassScheme === "auto" && livePrevMode === "light") {
    setSetting("glassScheme", "dark");
  }
  // 进入玻璃态：当前档没有文字阴影记忆时按运行时默认（深色开、浅色关），有记忆则恢复该档上次选择（用户可以随时关，不再强制）。
  if (!wasGlass && next === "glass" && typeof glassThemeEnterTextShadow === "function") {
    glassThemeEnterTextShadow();
  }
  try { if (typeof flushPersist === "function") flushPersist(); } catch { /* ignore */ }
  // 玻璃 = 宿主 theme 服务里注册的独立主题 id；浅/深 = 宿主原生偏好。统一走 glassThemeApply，
  // 不借 theme-follow 的写入通道（那条通道是「随壁纸自动改」的让位记账，混用会把用户切换还回去）。
  const applied = (typeof glassThemeApply === "function") ? glassThemeApply(next, { explicit: true }) : false;
  if (!applied && typeof document !== "undefined" && document.body) {
    document.body.setAttribute("data-we-theme-mode", next);
  }
  applyEffects();
  emit();
}
/**
 * 主题模式「跟随系统深浅」：开启后立即让宿主按系统当前浅 / 深档解析并持续跟随；
 * 只影响壁纸引擎的浅色 / 深色，不进入玻璃态。开启前的主题模式记到设备本地，关闭时恢复；
 * 没有记忆时把当前生效档固定下来。
 */
function onThemeFollowSystem(next) {
  if (!selection) return;
  if (next === true) {
    // 只记录首次开启前的模式；已在跟随中再次收到 true 不得用当前解析档覆盖原记忆。
    if (selection.themeFollowSystem !== true) themeFollowPrevSave(selection.themeMode);
    const livePrevMode = (typeof glassThemeCurrentMode === "function" && glassThemeCurrentMode()) || selection.themeMode;
    const wasGlass = selection.themeMode === "glass" || livePrevMode === "glass";
    // 从玻璃态切走：记住玻璃里的文字阴影选择并恢复进入前的值（与 onThemeMode 同一条路径）。
    if (wasGlass && typeof glassThemeLeaveTextShadow === "function") glassThemeLeaveTextShadow();
    const scheme = (typeof glassThemeSystemScheme === "function") ? glassThemeSystemScheme() : "light";
    setSetting("themeFollowSystem", true);
    setSetting("themeMode", scheme);
    try { if (typeof flushPersist === "function") flushPersist(); } catch { /* ignore */ }
    glassThemeLastApplied = "";
    const applied = (typeof glassThemeApply === "function") ? glassThemeApply(scheme, { explicit: true }) : false;
    if (!applied && typeof document !== "undefined" && document.body) {
      document.body.setAttribute("data-we-theme-mode", scheme);
    }
    applyEffects();
    emit();
    return;
  }
  // 关闭跟随：优先恢复开启前的主题模式（含玻璃态）；没有记忆时保持当前生效档并固定。
  // 两条路都会把宿主偏好从 system 写回固定档（否则宿主仍会自己随 OS 切换）。
  const prev = themeFollowPrevRead();
  themeFollowPrevClear();
  if (prev && (prev !== "glass" || typeof glassComponentAvailable !== "function" || glassComponentAvailable())) {
    // 复用 onThemeMode 的整套切换（离开 / 进入玻璃的文字阴影与主题落点），并强制重写宿主：
    // 跟随态下 lastApplied 可能是 "system"，不清零会命中同值早退而不写固定偏好。
    glassThemeLastApplied = "";
    onThemeMode(prev);
    return;
  }
  const cur = (typeof glassThemeCurrentScheme === "function") ? glassThemeCurrentScheme() : selection.themeMode;
  const fixed = (cur === "light" || cur === "dark") ? cur : glassThemeSystemScheme();
  setSetting("themeFollowSystem", false);
  setSetting("themeMode", fixed);
  try { if (typeof flushPersist === "function") flushPersist(); } catch { /* ignore */ }
  glassThemeLastApplied = "";
  const applied = (typeof glassThemeApply === "function") ? glassThemeApply(fixed, { explicit: true }) : false;
  if (!applied && typeof document !== "undefined" && document.body) {
    document.body.setAttribute("data-we-theme-mode", fixed);
  }
  applyEffects();
  emit();
}
function onGlassThemeBase(baseId) {
  setSetting("glassThemeBase", String(baseId || "pure"));
  applyEffects();
  emit();
}
/**
 * 玻璃主题的明暗档（隐藏高级项；DEFAULTS 与 factory-author 新装均为 dark）。
 * 两档在宿主里是两个 theme id（wallpaper-glass / wallpaper-glass-light），切档 = 换 setTheme 的目标 id；
 * 同时把文字阴影记到旧档、按新档的运行时默认或记忆恢复一次（首次进入深色开、浅色关；浅色玻璃是深字，黑阴影会糊）。
 */
function onGlassScheme(next) {
  // 'auto'（跟随宿主浅/深偏好）与 'light' 都算合法档，其余一律 dark —— 与 DEFAULTS.glassScheme 同口径。
  const scheme = (next === "light" || next === "auto") ? next : "dark";
  if (selection && selection.glassScheme === scheme) return;
  // 文字阴影记忆的搬家**不在这里做**：glassThemeApply 会按「上一次落的档 → 目标档」搬一次。
  // 两处都搬会把旧档的记忆覆盖成新档的值（swap 是「先记旧档、再取新档」）。
  setSetting("glassScheme", scheme);
  try { if (typeof flushPersist === "function") flushPersist(); } catch { /* ignore */ }
  const applied = (typeof glassThemeApply === "function") ? glassThemeApply("glass", { explicit: true }) : false;
  if (!applied && typeof document !== "undefined" && document.body) {
    document.body.setAttribute("data-we-theme-mode", "glass");
  }
  applyEffects();
  emit();
}
function onGlassInnerCornersBeta(next) {
  setSetting("glassInnerCornersBeta", next === true);
  applyEffects();
  emit();
}
function onGlassBetaStatusDock(next) {
  setSetting("glassBetaStatusDock", next === true);
  applyEffects();
  emit();
}
function onToggleThinkingIndicator(enabled) {
  setSetting("thinkingIndicatorEnabled", enabled === true);
  // 关 ⇒ applyEffects 会走到 syncThinkingIndicatorRuntime 的 dispose 分支，立刻撤掉注入节点、还原原生。
  applyEffects();
  emit();
}
function onThinkingIndicatorMode(mode) {
  setSetting("thinkingIndicatorMode", mode === "custom" ? "custom" : "default");
  applyEffects();
  emit();
}
function onThinkingIndicatorSize(px, live) {
  const clamped = Math.max(28, Math.min(48, Math.round(Number(px) || 36)));
  // 滑块拖动档（第二参 live=true）只写值 + 应用样式，不 emit：否则每格都跑一遍
  // 字体探针 / 样式表 / scrim 回流 + 整棵面板重渲染（见 client.js 的 commitLiveSetting）。
  // 抬手那一次（onChange）仍走完整路径，面板与思考态图标在放手时对齐。
  commitLiveSetting("thinkingIndicatorSize", clamped, live === true);
}
function onThinkingIndicatorPixelCrisp(on) {
  setSetting("thinkingIndicatorPixelCrisp", on === true);
  applyEffects();
  emit();
}
async function onUploadThinkingGif(file, dims) {
  const rawType = String((file && file.type) || "").toLowerCase().trim();
  const fname = String((file && file.name) || "").toLowerCase();
  const ctype = (rawType === "image/gif" || rawType === "image/png" || rawType === "image/webp")
    ? rawType
    : (/\.png$/.test(fname) ? "image/png" : (/\.webp$/.test(fname) ? "image/webp" : "image/gif"));
  const res = await apiFetch("/wallpaper-engine/thinking-gif", {
    method: "POST",
    headers: { "Content-Type": ctype },
    body: file,
    parse: "always",
  });
  const data = res && res.data ? res.data : {};
  if (!res || !res.ok || !data.name) {
    return { ok: false, error: hostFailureReason(res) };
  }
  const w = dims && dims.w ? dims.w : 0;
  const h = dims && dims.h ? dims.h : 0;
  const dimPart = (w > 0 && h > 0) ? (w + "×" + h + " · ") : "";
  const meta = dimPart + formatThinkingBytes(Number(data.bytes) || file.size || 0);
  setSetting("thinkingIndicatorFile", data.name);
  setSetting("thinkingIndicatorMode", "custom");
  setSetting("thinkingIndicatorMeta", meta);
  if (w > 0 && h > 0 && w <= 64 && h <= 64) setSetting("thinkingIndicatorPixelCrisp", true);
  applyEffects();
  emit();
  return { ok: true };
}
async function onResetThinkingGif() {
  try { await apiDelete("/wallpaper-engine/thinking-gif"); } catch { /* ignore */ }
  setSetting("thinkingIndicatorMode", "default");
  setSetting("thinkingIndicatorFile", "");
  setSetting("thinkingIndicatorMeta", "");
  applyEffects();
  emit();
}

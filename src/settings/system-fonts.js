/**
 * system-fonts.js — **本机字体清单**的客户端通道：拿一次宿主枚举的族名清单，缓存住，
 * 供「全局字体 / 终端字体」两个下拉里那一组「本机字体」用。
 *
 * 为什么另立一条通道（而不是塞进 client.js 正文）：它有自己的**真源**（宿主那次进程扫描，
 * 不是设置也不是字体集）、自己的**失败语义**（取不到就只能给内置族键，界面上必须说出来）、
 * 和自己的**缓存**（localStorage 只是缓存：首帧就能把已选中的本机字体显示成名字，而不是
 * 一个空下拉）。与 `fontset-store.js` 同一形态、同一纪律。
 *
 * 契约（构建期由 scripts/build-client.mjs 内联进 bundle 的工厂作用域，"外部作用域" =
 * 同一 prelude / src/client.js 的顶层）：
 *   selection            ← 共享 store（本文件只写清单自己的那几个瞬态字段：systemFonts /
 *                          systemFontsAt / systemFontsApproximate / systemFontsLoading /
 *                          systemFontsError）
 *   apiFetch             ← src/core/api-client.js（宿主 API 唯一出入口；BASE 只在调用期读）
 *   hostFailureReason    ← src/client.js（"失败到底哪一步不对"的通用文案）
 *   systemFontKeyOf      ← lib/settings-schema.js（**名字的值域**：进不了族键的名字这里就丢掉）
 *   emit                 ← 单向重渲染
 * 提供：
 *   readCachedSystemFonts()   同步读本地缓存（**client.js 的 store 初始化要用**）
 *   ensureSystemFonts(force)  拉一次清单（TTL 内是空操作；force = 面板上的「重新扫描」）
 *   systemFontKeyList()       当前清单 → `sys:` 族键数组（面板的选项由 client.js 拼）
 *   filterUsableSystemFonts(names)  清单 → 只留**本浏览器能匹配**的名字（只读缓存；没测完就
 *                             全量放行 + `pending:true`，顺手起/续一次分批探测）
 *
 * 不变量：
 *   · **扫描是宿主的活，本文件不猜**：只信宿主回的 `fonts`；`approximate` 原样透传
 *     （面板据此显示"按文件名推测"），不因为"看起来不对"就自己改名单。
 *   · **进下拉的名字必须是"能用"的**：拼得出 `sys:` 族键（值域在共享内核），且不是 `.` 开头的
 *     私有族。缓存是不受信副本 ⇒ 这一层过滤在客户端也要做（见 `systemFontKeyList`）。
 *   · **清单是瞬态**：只进 `selection` 与 localStorage 缓存，**不落 config.json**、
 *     不进字体集（字体集里存的是**选中的那个键**，不是这份清单）。
 *   · **localStorage 只是缓存**：启动时先同步读它（已选中的本机字体首帧就显示成名字），
 *     宿主回了真值再覆盖；读不出来/存不进都不影响主路径。
 *   · **在途 GET 不覆盖用户的新选择**：清单只写自己那四个字段，从不碰字体值 —— 这条
 *     不需要计数器（与字体集那条通道的差别正在这里）。
 *   · 本文件必须浏览器安全（无 import / Node API），且**不得有顶层可执行语句**读外层 const
 *     （会被内联到 bundle 顶部，撞 TDZ）—— 因此 BASE 只在函数体里读。
 *   · **渲染期不做任何同步测量**（#496）：`filterUsableSystemFonts` 只读缓存、未测完就全量放行，
 *     真正的测量在**分批空闲探测**里跑（每批 `FONT_PROBE_BATCH` 个族，批间让出主线程）。
 *     现场：渲染期一次性量 257 个族 ⇒ 一次全文档强制布局 2,092ms（真页面 1,997ms 单帧），
 *     用户看到的是"打开外观页整窗冻死"。原因有两层：所有族挤在**一行** 217,643px 的盒子里，
 *     且**首次**会真的打开每个族字体文件；两者都随"一次跑完"而放大。
 *   · **页面不可见就让路**：`document.hidden` 时一拍都不量（只重排下一拍），可见后自己续上；
 *     每批 / 每次运行在 `performance` 上留 `we-font-probe*` mark + measure，便于 trace 归因。
 *     ⚠️ 它只覆盖"页面不可见"；"面板关了但页面还看得见"要靠 UI 侧显式暂停（未做）。
 */

/** 清单的本地缓存键（与设置/字体集的缓存分开：三者真源不同，混在一起会互相顶掉）。 */
const SYSTEM_FONTS_CACHE_KEY = "we-system-fonts";
/** 探测结论的浏览器 profile 持久缓存键（#506）：同一份系统字体清单 + 同浏览器内核只付一次测量成本。
 *  没有 TTL：签名 = 清单逐字内容 + UA，只有两者之一变化才失效；显式 `?refresh=1` 会清掉它。
 *  已知取舍（不改行为，只记口径）：族名列表不变、字体文件本身被卸载/损坏时会沿用到下一次刷新 ——
 *  属于极少数场景，真排查时点一次「重新扫描」即可。 */
const FONT_PROBE_CACHE_KEY = "we-font-probe-cache-v1";
/** 客户端侧的"别每次开面板都问"窗口：宿主那边有更长的 TTL，这里只是省一次请求。 */
const SYSTEM_FONTS_TTL_MS = 10 * 60 * 1000;

/**
 * 失败文案：**裸状态码 = 请求没到本族**（与字体集通道同一条洞察的本地化版本）。
 * "宿主里没有这条路由"最常见的原因就是宿主没重挂（宿主模块只在启动时
 * 加载一次，而浏览器里的 bundle 每次刷新都重新取）—— 这种话必须说出来，否则用户只能看到
 * "宿主返回 404"。有信封时一律用宿主给的原话。
 */
function systemFontsFailureReason(res) {
  const bare = !res || !res.data || typeof res.data !== "object" || !res.data.error;
  if (bare && (res.status === 404 || res.status === 405)) {
    return weT("宿主里没有本机字体路由：重启 DSH 后再试（改过宿主代码要重挂，刷新页面不够）");
  }
  return hostFailureReason(res);
}

function systemFontsUrl() { return BASE + "/system-fonts"; }

/** 读本地缓存那份（形状不合就当作没有）；返回**族名数组**。 */
function readCachedSystemFonts() {
  try {
    const raw = localStorage.getItem(SYSTEM_FONTS_CACHE_KEY);
    if (!raw) return [];
    const doc = JSON.parse(raw);
    if (!doc || !Array.isArray(doc.fonts)) return [];
    return systemFontKeyList(doc.fonts);
  } catch {
    return [];
  }
}
function writeSystemFontsCache(fonts, approximate) {
  try {
    localStorage.setItem(SYSTEM_FONTS_CACHE_KEY, JSON.stringify({ fonts, approximate: approximate === true }));
  } catch { /* 缓存写失败不影响真源 */ }
}

/**
 * 清单本身（或缓存里那份）→ 只留**能进界面的**名字：
 *   · 拼得出 `sys:` 族键（值域判据在共享内核，与本文件同一条）；
 *   · **不是 `.` 开头的私有族**（`.Apple Color Emoji UI` 这类是系统内部字体）。
 * 第二条在宿主那边也有一份（枚举时滤掉）—— 这里再做一次不是重复劳动：缓存是 localStorage 里
 * 的一份**不受信副本**，而"要不要把私有族摆进下拉"是**界面规则**，不该依赖上游有没有滤干净。
 */
function systemFontKeyList(names) {
  return (Array.isArray(names) ? names : [])
    .filter((n) => typeof n === "string" && !n.trim().startsWith(".") && systemFontKeyOf(n) !== "");
}

/**
 * 拉一次清单。TTL 内、或正在途中，都不重复发请求（`force` 跳过 TTL，给面板上的重新扫描用）。
 * 失败**不清空**已有清单（"上次拿到的那份"比空下拉有用），只把原因写进 `systemFontsError`。
 */
async function ensureSystemFonts(force) {
  if (selection.systemFontsLoading) return;
  if (!force && selection.systemFontsAt && Date.now() - selection.systemFontsAt < SYSTEM_FONTS_TTL_MS) return;
  selection.systemFontsLoading = true;
  selection.systemFontsError = "";
  emit();
  try {
    const res = await apiFetch(systemFontsUrl() + (force ? "?refresh=1" : ""), { parse: "always" });
    if (res.ok && res.data && Array.isArray(res.data.fonts)) {
      const fonts = systemFontKeyList(res.data.fonts);
      if (force) clearFontProbeCache();
      selection.systemFonts = fonts;
      selection.systemFontsAt = Date.now();
      selection.systemFontsApproximate = res.data.approximate === true;
      selection.systemFontsError = "";
      writeSystemFontsCache(fonts, res.data.approximate === true);
      // 落库就顺手起一次分批探测（#496）：别等用户展开字体节才开跑 —— 面板打开时多半已经测完，
      // 那段「正在校验本机字体…」用户根本看不到。这里**不 await**（不拖慢这次扫描的回话）。
      filterUsableSystemFonts(fonts);
    } else {
      // 宿主说"一个都没读到"也是一种结果（不是故障）：清单留空，但原因照说。
      selection.systemFontsError = res.ok
        ? weT("没读到本机字体清单")
        : systemFontsFailureReason(res);
    }
  } catch {
    selection.systemFontsError = weT("宿主不可达（请求未完成）");
  } finally {
    selection.systemFontsLoading = false;
    emit();
  }
}

/** 探针量文字：只有拉丁字母与数字（**必须**这样 —— 见 `probeUsableFamilies` 的手法）。 */
const FONT_PROBE_TEXT = 'Hamburgefonstiv 0123456789';
/** 一批量多少个族：**4**（#506：从 8 降到 4，配合严密 containment 压低 52k 节点重页的单帧与总窗口）。 */
const FONT_PROBE_BATCH = 4;
/** 重页退让：单批耗时超过阈值时多让出一帧（16ms），给输入与绘制留出窗口，避免连续长帧。 */
const FONT_PROBE_HEAVY_BATCH_MS = 40;
const FONT_PROBE_HEAVY_YIELD_MS = 16;
/** `requestIdleCallback` 的兜底上限（只在没有 setTimeout 的宿主上用到）。 */
const FONT_PROBE_IDLE_TIMEOUT_MS = 300;
/** 页面不可见时的重排间隔：不做测量，只等可见性恢复（可见后最迟这么久续上）。 */
const FONT_PROBE_HIDDEN_RETRY_MS = 500;
/** 探针结果的记忆位（按清单数组的**身份**）：清单整体替换时重量一次。 */
let sysFontProbeFor = null;
/** 这份清单**测完了没有**（false = 还没轮到 / 正在分批跑；它与"量不到"是两件事）。 */
let sysFontProbeDone = false;
let sysFontProbeResult = { fonts: [], skipped: 0, measured: false };
/** 在飞的那次分批探测（null = 没有）。同一份清单只允许一个。 */
let sysFontProbeRun = null;
/** UI 侧显式暂停标记 + 活跃租约计数（#506：面板/字体节卸载时暂停保留进度，重开续跑）。 */
let sysFontProbePaused = false;
let fontProbeActiveLeases = 0;

function fontProbeListSignature(list) {
  const joined = (Array.isArray(list) ? list : []).join("\n");
  let h = 2166136261;
  for (let i = 0; i < joined.length; i++) {
    h ^= joined.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const ua = typeof navigator !== "undefined" && navigator && typeof navigator.userAgent === "string"
    ? navigator.userAgent : "";
  return list.length + ":" + (h >>> 0).toString(36) + ":" + ua;
}

function readCachedFontProbe(list) {
  try {
    if (typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return null;
    const raw = localStorage.getItem(FONT_PROBE_CACHE_KEY);
    if (!raw) return null;
    const doc = JSON.parse(raw);
    if (!doc || doc.measured !== true || !Array.isArray(doc.fonts)) return null;
    if (doc.sig !== fontProbeListSignature(list)) return null;
    return { fonts: doc.fonts.slice(), skipped: Number(doc.skipped) || 0, measured: true };
  } catch {
    return null;
  }
}

function writeCachedFontProbe(list, result) {
  try {
    if (!result || result.measured !== true) return;
    if (typeof localStorage === "undefined" || !localStorage || typeof localStorage.setItem !== "function") return;
    localStorage.setItem(FONT_PROBE_CACHE_KEY, JSON.stringify({
      sig: fontProbeListSignature(list),
      fonts: result.fonts,
      skipped: Number(result.skipped) || 0,
      measured: true,
    }));
  } catch { /* ignore */ }
}

function clearFontProbeCache() {
  try {
    if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.removeItem === "function") {
      localStorage.removeItem(FONT_PROBE_CACHE_KEY);
    }
  } catch { /* ignore */ }
}

/**
 * 本浏览器**能不能匹配**这个族名 —— 匹配不上时，选它等于什么都没发生。
 *
 * 为什么必须有这道筛（**现场缺陷**：用户报"控制台切换了字体，部分特殊文字还是显示成口"）：
 * 宿主那份清单来自操作系统，而**系统列出的族名 ≠ 浏览器能匹配的族名**。本机实测 309 个名字里
 * 有 63 个匹配不上，其中恰好包括"为了修口最会去挑的那几个" ——
 *   · **系统保留字体**：`Apple Color Emoji` / `Symbol` / `Zapf Dingbats` / `Apple Braille` /
 *     `GB18030 Bitmap`，以及阿拉伯 / 希伯来 / 天城文那些（macOS 不让应用按族名取它们，
 *     但 `system_profiler` 照样列）；
 *   · **同一字体的另一种写法**：`苹方-繁` / `苤方-港` / `黑体-繁` …（规范名 `PingFang TC` 能匹配）。
 * 把它们摆在"可选字体"里是**界面在撒谎**：用户选了、看着没反应，只会以为功能坏了。
 *
 * 手法（不依赖任何字体度量假设）：同一个名字分别配 `monospace` 与 `serif` 量**同一段拉丁文字** ——
 * 名字生效时两次都用它（宽度必然相同）；名字不生效时一次走 monospace、一次走 serif（宽度不同）。
 * 一次布局量完所有名字（每个两个 span，读完宽度再统一取走）—— 逐个
 * `getBoundingClientRect()` 会强制 309 次同步布局。
 *
 * ⚠️ 这是**同步测量内核**：它一次量完整份清单，代价是"一次全文档强制布局"（本机 257 族 ≈ 2s）。
 * 因此它**只**给两类调用方用（#496 之后）：
 *   · 守卫：`test/verify-system-fonts.mjs` ⑥ 用替身 DOM 直接驱动它，判"同一判据"本身；
 *   · 没有计时器的环境（守卫的 vm 沙箱）：分批探测排不出下一拍 ⇒ 退回这里一次跑完（保持老语义）。
 * 界面路径一律走 `startFontProbe` 的**分批**版本，渲染期一个 rect 都不读。
 *
 * 退化是**刻意**的：量不到（没有 document / 没有布局 / 宽度为 0 —— 守卫的替身 DOM 就是这种）
 * 就**原样返回**，绝不因为"测不出来"把用户的字体名丢掉。
 */
function probeUsableFamilies(doc, list) {
  const none = { fonts: list, skipped: 0, measured: false };
  if (!doc || typeof doc.createElement !== 'function') return none;
  try {
    const host = doc.body || doc.documentElement;
    if (!host || typeof host.appendChild !== 'function') return none;
    const box = doc.createElement('div');
    box.style.position = 'absolute';
    box.style.left = '-99999px';
    box.style.top = '0';
    box.style.visibility = 'hidden';   // 仍然参与布局（`display:none` 量不出宽度）
    box.style.whiteSpace = 'pre';
    box.style.fontSize = '32px';
    const rows = [];
    for (const name of list) {
      const a = doc.createElement('span');
      a.style.fontFamily = '"' + name + '", monospace';
      a.textContent = FONT_PROBE_TEXT;
      const b = doc.createElement('span');
      b.style.fontFamily = '"' + name + '", serif';
      b.textContent = FONT_PROBE_TEXT;
      box.appendChild(a);
      box.appendChild(b);
      rows.push([name, a, b]);
    }
    host.appendChild(box);
    const fonts = [];
    let skipped = 0;
    let measured = false;
    for (const [name, a, b] of rows) {
      const wa = a.getBoundingClientRect ? a.getBoundingClientRect().width : 0;
      const wb = b.getBoundingClientRect ? b.getBoundingClientRect().width : 0;
      if (!(wa > 0) || !(wb > 0)) { fonts.push(name); continue; } // 量不到 ⇒ 不筛
      measured = true;
      if (Math.abs(wa - wb) < 0.01) fonts.push(name); else skipped++;
    }
    if (typeof box.remove === 'function') box.remove();
    else if (typeof host.removeChild === 'function') host.removeChild(box);
    return { fonts, skipped, measured };
  } catch {
    return none;
  }
}

/**
 * 量**一批**族名（分批探测的计量单位）：只建这一批的 span，读完宽度**立刻**把盒子摘掉。
 * 与同步内核 `probeUsableFamilies` 的两处差别正是 #496 的修法：
 *   · 每个名字**自己一行**（`white-space: nowrap`）⇒ 盒子最宽 = 这一批里最宽的那行，
 *     不再是"所有族挤一行"的 **217,643px 巨型行**（那才是"一次全文档强制布局"的规模来源）；
 *   · 只量这一批 ⇒ 单次强制布局的族数有上限（`FONT_PROBE_BATCH`），批间让出主线程。
 * 量不到的（替身 DOM / 没有布局）照样**原样放行**，只有 `measured` 如实为 false。
 * 返回 null = 连盒子都挂不上去（调用方据此中断并原样放行，绝不半份清单往外给）。
 */
function measureFontBatch(doc, names) {
  const host = doc.body || doc.documentElement;
  if (!host || typeof host.appendChild !== 'function') return null;
  const box = doc.createElement('div');
  box.style.position = 'absolute';
  box.style.left = '-99999px';
  box.style.top = '0';
  box.style.visibility = 'hidden';   // 仍然参与布局（`display:none` 量不出宽度）
  // #506：严格隔离盒内样式与布局重排，防止在 52k 节点重页上每次探测都触发整页布局。
  // 固定 2000×1000 是 `contain: strict` 的尺寸 containment 要求的（不能靠内容撑开）；
  // 盒子里的行是 `white-space: nowrap`，量的是每个 span 的 getBoundingClientRect().width，
  // 所以这个宽度不会改变测量结果，只保证布局在盒内完成。
  box.style.contain = 'strict';
  box.style.width = '2000px';
  box.style.height = '1000px';
  box.style.pointerEvents = 'none';
  box.style.fontSize = '32px';
  const rows = [];
  for (const name of names) {
    const row = doc.createElement('div');
    row.style.whiteSpace = 'nowrap';
    const a = doc.createElement('span');
    a.style.fontFamily = '"' + name + '", monospace';
    a.textContent = FONT_PROBE_TEXT;
    const b = doc.createElement('span');
    b.style.fontFamily = '"' + name + '", serif';
    b.textContent = FONT_PROBE_TEXT;
    row.appendChild(a);
    row.appendChild(b);
    box.appendChild(row);
    rows.push([name, a, b]);
  }
  host.appendChild(box);
  try {
    const fonts = [];
    let skipped = 0;
    let measured = false;
    for (const [name, a, b] of rows) {
      const wa = a.getBoundingClientRect ? a.getBoundingClientRect().width : 0;
      const wb = b.getBoundingClientRect ? b.getBoundingClientRect().width : 0;
      if (!(wa > 0) || !(wb > 0)) { fonts.push(name); continue; } // 量不到 ⇒ 不筛
      measured = true;
      if (Math.abs(wa - wb) < 0.01) fonts.push(name); else skipped++;
    }
    return { fonts, skipped, measured };
  } finally {
    // 不管量成什么样都立刻摘掉：盒子留在 DOM 里只会让下一次强制布局更大。
    if (typeof box.remove === 'function') box.remove();
    else if (typeof host.removeChild === 'function') host.removeChild(box);
  }
}

/**
 * 把下一批排到"下一个让出主线程的时刻"。
 *
 * 为什么主腿是 `setTimeout(fn, 0)` 而**不是** `requestIdleCallback`（与最初的设想相反）：
 *   · 本仓/本插件的前一版空转教训（`packages/glass/src/glass-surfaces.js` 的那条注释）已经写过：
 *     `requestIdleCallback` 在没有渲染机会 / 一直有动画的页面上**不保证来**，`timeout` 只是兜底；
 *     这一页正是"壁纸在放 + 玻璃在动"的形态，等空闲等不到就等于把「正在校验本机字体…」挂在那儿。
 *   · `setTimeout(0)` 同样**让出主线程**（每批之间浏览器有机会出帧），但总时长**有界**
 *     （≈ 全部测量成本，实测前台两次批间隔 250–400ms）。
 *   · 后台 / 被遮挡的标签页里两者都会被节流到 ~1Hz（实测），那属于浏览器策略，不是这里的取舍。
 * 没有 `setTimeout` 的宿主（守卫的 vm 沙箱）退 `requestIdleCallback`，一个都没有才返回 null
 * （调用方据此改用同步内核）。返回 `cancel()` 句柄（取消在飞的那次用）。
 */
function scheduleFontProbeTick(fn, delayMs) {
  const wait = typeof delayMs === "number" && delayMs > 0 ? delayMs : 0;
  if (typeof setTimeout === "function") {
    const id = setTimeout(fn, wait);
    return () => { if (typeof clearTimeout === "function") clearTimeout(id); };
  }
  if (typeof window !== "undefined" && window && typeof window.requestIdleCallback === "function") {
    const win = window;
    const id = win.requestIdleCallback(fn, { timeout: FONT_PROBE_IDLE_TIMEOUT_MS });
    return () => { if (typeof win.cancelIdleCallback === "function") win.cancelIdleCallback(id); };
  }
  return null;
}

/**
 * 这份清单所在的页面是不是不可见了（`document.hidden`）。
 * 用 `run.doc` 而不是全局 `document`：探测从启动起就绑死自己那份 document，
 * 中途全局换了（多窗口 / 守卫的临时替身）不该改变"这次探测该不该让路"的判断。
 */
function fontProbeHidden(doc) {
  return !!(doc && doc.hidden === true);
}

/**
 * 取证留痕（#496 复核建议 ③）：每批、每次运行在 performance 时间线上各落一对 mark + 一次 measure。
 * 没有 performance（守卫的 vm 沙箱 / 老宿主）就当没这回事 —— 取证是附加物，不许影响探测本身。
 * 名字统一前缀 `we-font-probe`：trace 里按它过滤，就能把"探测这一帧"和"257 个 option 重画 /
 * 宿主回话"分开归因（这正是上一轮 400–700ms 帧没能归因的那一项）。
 */
function markFontProbe(phase) {
  if (typeof performance === "undefined" || !performance || typeof performance.mark !== "function") return;
  try { performance.mark("we-font-probe:" + phase); } catch { /* ignore */ }
}
function measureFontProbeSpan(name, startMark, endMark) {
  if (typeof performance === "undefined" || !performance || typeof performance.measure !== "function") return;
  try { performance.measure(name, startMark, endMark); } catch { /* ignore */ }
}


/**
 * 收尾：把结论写进缓存（**只写当前这份清单的**）并通知一次重渲染。
 * 取消 / 中断 / 清单已经被换掉 ⇒ **一个字节都不写** —— 半份结论比没有结论更坏
 * （没量到的名字会被当成"本浏览器取不到"而永久藏起来）。
 */
function finishFontProbe(run, aborted) {
  if (run.cancelTick) { run.cancelTick(); run.cancelTick = null; }
  markFontProbe("run-end");
  measureFontProbeSpan("we-font-probe:run", "we-font-probe:run-start", "we-font-probe:run-end");
  if (sysFontProbeRun === run) sysFontProbeRun = null;
  if (run.cancelled || sysFontProbeFor !== run.list) return;   // 结论不再属于任何活着的清单
  sysFontProbeDone = true;
  sysFontProbeResult = aborted
    ? { fonts: run.list, skipped: 0, measured: false }          // 中断 ⇒ 原样放行整份清单
    : { fonts: run.fonts, skipped: run.skipped, measured: run.measured };
  if (!aborted) writeCachedFontProbe(run.list, sysFontProbeResult);
  // 守卫直接 import 本文件时没有 emit 面 ⇒ 有才通知（否则异步回调里 ReferenceError 把守卫打红）。
  if (typeof emit === "function") emit();
}

/** 跑一批；返回 false = 不再排下一趟。 */
function tickFontProbe(run) {
  run.cancelTick = null;
  if (run.cancelled) { finishFontProbe(run); return; }
  // #506：UI 侧显式暂停（面板关闭 / 字体节卸载）⇒ 原地停住并保留进度，不排下一拍。
  if (run.paused || sysFontProbePaused) { run.paused = true; return; }
  // 不可见就让路（#496 复核建议 ①的一半）：页面在后台时**一拍都不该量**。
  // 只重排下一拍（这个 tick 本身零 DOM 操作），可见性恢复后自己续上 —— 不需要额外监听，也不丢进度。
  if (fontProbeHidden(run.doc)) {
    const retry = scheduleFontProbeTick(() => tickFontProbe(run), FONT_PROBE_HIDDEN_RETRY_MS);
    if (!retry) { finishFontProbe(run, true); return; }          // 没有计时器 ⇒ 等不到可见性，按中断收尾
    run.cancelTick = retry;
    return;
  }
  const slice = run.list.slice(run.index, run.index + FONT_PROBE_BATCH);
  run.index += slice.length;
  const batchStartMs = (typeof performance !== "undefined" && performance && typeof performance.now === "function")
    ? performance.now() : Date.now();
  markFontProbe("batch-start");
  let batch = null;
  try { batch = measureFontBatch(run.doc, slice); } catch { /* 挂不上盒子 ⇒ 下面按 null 中断 */ }
  markFontProbe("batch-end");
  measureFontProbeSpan("we-font-probe:batch", "we-font-probe:batch-start", "we-font-probe:batch-end");
  const batchElapsedMs = ((typeof performance !== "undefined" && performance && typeof performance.now === "function")
    ? performance.now() : Date.now()) - batchStartMs;
  if (!batch) { finishFontProbe(run, true); return; }           // 连盒子都挂不上 ⇒ 中断、原样放行
  for (const name of batch.fonts) run.fonts.push(name);
  run.skipped += batch.skipped;
  if (batch.measured) run.measured = true;
  if (run.cancelled) { finishFontProbe(run); return; }
  if (run.index >= run.list.length) { finishFontProbe(run); return; }
  if (run.paused || sysFontProbePaused) { run.paused = true; return; }
  const nextDelay = batchElapsedMs >= FONT_PROBE_HEAVY_BATCH_MS ? FONT_PROBE_HEAVY_YIELD_MS : 0;
  const cancel = scheduleFontProbeTick(() => tickFontProbe(run), nextDelay);
  if (!cancel) { finishFontProbe(run, true); return; }          // 计时器没了 ⇒ 原样放行
  run.cancelTick = cancel;
}

/**
 * 暂停在飞的那次探测（#506：面板关闭 / 字体节卸载时调用）：
 * 同步取消已排队的下一拍，保留 `run.index` 与已测片段，重开时从断点续跑。
 */
function pauseFontProbe() {
  sysFontProbePaused = true;
  const run = sysFontProbeRun;
  if (!run || run.cancelled) return;
  if (run.cancelTick) { run.cancelTick(); run.cancelTick = null; }
  if (!run.paused) {
    run.paused = true;
    markFontProbe("run-pause");
  }
}

/**
 * 恢复之前被暂停的探测（#506：面板/字体节重新打开时调用）：从 `run.index` 续跑。
 */
function resumeFontProbe() {
  sysFontProbePaused = false;
  const run = sysFontProbeRun;
  if (!run || run.cancelled || !run.paused) return;
  run.paused = false;
  markFontProbe("run-resume");
  if (run.index >= run.list.length) { finishFontProbe(run); return; }
  if (run.cancelTick) return;
  const cancel = scheduleFontProbeTick(() => tickFontProbe(run));
  if (!cancel) { finishFontProbe(run, true); return; }
  run.cancelTick = cancel;
}

/**
 * 字体界面租约（#506）：多处（设置页 / 侧栏快捷面板）共享同一后台探测。
 * 只要至少一处字体节处于打开可见态就继续/恢复探测；全部关闭即暂停并保留进度。
 */
function acquireFontProbeLease() {
  fontProbeActiveLeases += 1;
  if (fontProbeActiveLeases === 1) resumeFontProbe();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (fontProbeActiveLeases > 0) fontProbeActiveLeases -= 1;
    if (fontProbeActiveLeases === 0) pauseFontProbe();
  };
}

/**
 * 取消在飞的那次探测（清单换身份 / 面板不再需要它）：批间检查，**不写缓存**。
 * 同步取消掉已排队的那一拍 ⇒ 取消之后不会再有 DOM 写入。
 */
function cancelFontProbe() {
  const run = sysFontProbeRun;
  if (!run) return;
  run.cancelled = true;
  if (run.cancelTick) { run.cancelTick(); run.cancelTick = null; }
  markFontProbe("run-cancel");
  sysFontProbeRun = null;
}

/**
 * 起一次分批探测（幂等：同一份清单已测完 / 在飞时什么都不做）。
 * 没有 document ⇒ 直接判"测不到"（不做无意义的 pending）；没有计时器 ⇒ 同步内核一次跑完。
 */
function startFontProbe(list) {
  if (sysFontProbeFor === list && (sysFontProbeDone || sysFontProbeRun)) return;
  cancelFontProbe();
  sysFontProbeFor = list;
  const cached = readCachedFontProbe(list);
  if (cached) {
    sysFontProbeResult = cached;
    sysFontProbeDone = true;
    return;
  }
  sysFontProbeDone = false;
  sysFontProbeResult = { fonts: list, skipped: 0, measured: false };
  const doc = typeof document !== "undefined" ? document : null;
  if (!doc || typeof doc.createElement !== 'function') { sysFontProbeDone = true; return; }
  const run = { cancelled: false, paused: sysFontProbePaused, doc, list, index: 0, fonts: [], skipped: 0, measured: false, cancelTick: null };
  sysFontProbeRun = run;
  markFontProbe("run-start");
  if (sysFontProbePaused) {
    markFontProbe("run-pause");
    return;
  }
  const cancel = scheduleFontProbeTick(() => tickFontProbe(run));
  if (!cancel) {
    // 守卫的 vm 沙箱（没有 idle / 计时器）：退回同步内核，保持"量不到就原样放行"的老语义。
    sysFontProbeRun = null;
    sysFontProbeResult = probeUsableFamilies(doc, list);
    sysFontProbeDone = true;
    writeCachedFontProbe(list, sysFontProbeResult);
    return;
  }
  run.cancelTick = cancel;
}

/**
 * 清单 → 只留**本浏览器能匹配**的名字。
 *
 * ⚠️ **渲染期这里一个 rect 都不读**（#496 的根因就是它在渲染里同步量了 2s）：
 *   · 已测完（同一份清单**身份**）⇒ 返回筛过的 `{ fonts, skipped, measured: true }`；
 *   · 没测完 ⇒ 返回**全量** + `pending:true`，顺手起/续分批探测（幂等）。
 *     宁可先摆出"可能选不生效"的名字，也不在渲染期把主线程占满；测完 emit 一次自动换成筛过的。
 * 调用点：面板渲染（`packages/fonts/src/appearance-font-section.js` 的 `familyOptions` / `sysFontNote`）。
 */
function filterUsableSystemFonts(names) {
  const list = Array.isArray(names) ? names : [];
  if (!list.length) return { fonts: list, skipped: 0, measured: false };
  if (sysFontProbeFor !== list) startFontProbe(list);
  if (sysFontProbeDone) return sysFontProbeResult;
  return { fonts: list, skipped: 0, measured: false, pending: true };
}

export {
  readCachedSystemFonts, ensureSystemFonts,
  filterUsableSystemFonts,
  pauseFontProbe, resumeFontProbe, acquireFontProbeLease,
};

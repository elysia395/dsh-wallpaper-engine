/**
 * inventory.js — **清单构建族**：`/inventory` 的载荷构造（`buildInventory`）与它的两个
 * 单条目字段函数（`sceneFieldsFor` / `webFieldsFor`）。
 *
 * 为什么这一族独立成文件：它是 `apply(ctx)` 里**最大的一块**，而且是
 * `apply()` 里**唯一**一个"读盘 → 组装 JSON"的纯产出过程 —— 不注册路由、不持有跨请求
 * 资源，只在工厂闭包里留缓存。把它摊在门面里，会让"注册与协议聚合"这件事被成片的
 * 扫描逻辑淹没（见 docs/CODE-STRUCTURE.md §5 的硬约束）。
 *
 * 契约：`createInventoryBuilder(c)` → 返回 `buildInventory`（同一个引用交给 `/inventory`
 * 路由）。这不是"路由族"而是**工厂**：本族要保留一份跨请求状态（缓存），工厂形式
 * 让这份状态的生命周期与 `apply()` 的一次调用严格一致 —— 若把它做成模块级单例，两次
 * apply 会共用缓存，那是行为改动。
 *
 * `c` 里是这一族**用到但不属于它**的东西（来自门面与它拆出的宿主模块的纯函数/常量，
 * 外加两个可变状态的**访问器**）：
 *   · `BASE`                        ← 路由前缀（拼 `media`/`preview`/`scene-frame` … 的 URL）
 *   · `tokenFor`                    ← 绝对路径 → token（**写** `mediaMap`，故由门面持有）
 *   · `mediaOriginApi`              ← 壁纸媒体源（`mediaOriginBase` / `ensureSceneMediaOrigin`）
 *   · `warmFaststart`               ← 视频 faststart 变体预热（门面里的 `warmFaststartFavorites`）
 *   · `log`                         ← 日志面
 *   · 扫描链：`locateWallpaperEngineP` / `owningLibrariesP` / `enumerateWallpapersAsync`
 *     / `scanSignatureP`（后者只 stat 各扫描根，见 lib/wallpaper-scan.js）
 *   · 条目设施：`pathKey` / `listCustomFrameIds` / `pathExistsP` / `mtimeOrNullP` / `extOf`
 *   · 上传存储：`ensureUploadDir` / `readUploadMeta` / `enumerateUploadsP` / `metaEntry`
 *   · 播放列表：`readPlaylistsP` / `playlistItemId`
 *   · 场景探测：`sceneVideoProbeKey` / `sceneVideoProbeGet` / `scheduleSceneVideoProbe`
 *   · 自定义画面：`customIdFromAbs`
 *   · `weAssetsAvailable`           ← WE 素材目录可用性谓词
 *   · `getUploadDir` / `getWeAssetsDir` / `cacheBaseDir` ← ⚠️ **访问器不是值**：这三个目录
 *     都能被用户在运行时改（`/upload-dir`、`/we-assets-dir`、`/cache-dir`）⇒ 传值快照
 *     会让清单一直报旧目录。
 *   · `readModelCatalog`             ← 仅按模型配置头像时读取的异步目录，不参与壁纸构建和缓存。
 *
 * 不变量：
 *   · **三级缓存只为省掉重复全扫**（见下）：客户端每次切壁纸/刷新面板都会重拉清单，
 *     而全量扫描（locate + readdir + 逐项目读 project.json + 逐条目探测）在慢盘上
 *     要几百 ms 到几秒。语义不变 —— 浏览器半每次加载都会重取，新鲜度语义与"不缓存"一致。
 *   · **两个字段函数必须逐字共用**：Steam 扫描与自定义存储扫描都要同一套 scene/web
 *     字段（同一张场景从哪个来源来都必须表现一致）。
 *   · **`propsUrl` 只能在条目里给一次**：两个字段函数都返回过它，
 *     `webFieldsFor` 的 `null` 会把场景壁纸的值盖掉（实测 216 张场景一张都拿不到）。
 *   · **`sceneVideo` 诚实化**：只有探测缓存确认内嵌 MP4 才给 URL；未知则 `null` +
 *     投递后台探测，**绝不拿 `hasFrame` 冒充**（否则字段在说谎、客户端必然 404）。
 *   · **`scenePkgBytes` 只对单文件容器有意义**（松散目录没有"整包"，预算走基准）。
 *   · 清单里的 `sceneLiveSrc` / `sceneVideo` / `sceneAudio` / `media` / `preview` /
 *     `frameUrl` / `propsUrl` / `liveFrame` 的 URL 形态是**客户端契约**，
 *     被 `src/picker/picker-model.js` 与 `src/live-layer.js` 消费 —— 改形态要同改它们。
 *
 * ── 三级缓存（大库冷扫 1.9 s / 重启即失 / 改一张也要全扫）───────────────
 *   ① **内存 TTL**（`INVENTORY_TTL_MS`）：同一 `apply` 内连续请求不重复任何 I/O。
 *   ② **扫描索引**（`cacheBaseDir()` 下的 JSON）：缓存"`enumerateWallpapersAsync` 的原始
 *      产出 + 逐条目探测结果"。签名（`scanSignatureP`）没变 ⇒ **零 fs 探测**直接重组载荷。
 *   ③ **stale-while-revalidate 只服务"签名没变、内容可能变了"**（索引老过
 *      `INVENTORY_REVALIDATE_MS`）：本次照旧应答、后台重扫，扫完替换。
 *   ⚠️ **签名对不上时绝不回旧载荷**：那意味着**库本身**变了（换 Steam 根、增删项目目录），
 *      回旧载荷等于把上一个库的清单端给用户。实测踩过 —— `test/verify-we-install-probe.mjs`
 *      的四个夹具共用一个 `DSH_WE_CACHE_DIR`，B6/B8 立刻红（拿到的 installDir 是本 case 的、
 *      壁纸却是上一个 case 的）。所以签名对不上（以及冷启动）都**等这一次重扫**，
 *      并发请求共用同一次在途扫描（`rescanOnce`）。
 *
 *   ⚠️ **不许把载荷整个落盘再回放**：载荷里全是 `tokenFor()` 的产物，而 token 是绝对路径
 *   的 base64url、`mediaMap` 是**进程内**的 Map（`lib/index.js`）。直接回放旧载荷会让
 *   重启后的每一个 media/preview/scene URL 都 404。所以索引里存的是**扫描原料**，
 *   回放时照常走 `assembleInventory` 重组一遍 —— 重新铸造 token（顺带把 `mediaMap`
 *   重播回来），字段形状也仍然只有一处实现。
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { mediaSizeOf, mediaStampOf } from './media/media-size.js';

/** 索引文件名（相对 `cacheBaseDir()`）。 */
const INDEX_FILE = 'inventory-index.json';
/**
 * 索引格式版本：**改索引 / 扫描原料 / 记忆表列的形状时必须 +1**（老索引会被当成没有）。
 *   v3：探测记忆表 `probes[pathKey].v` 由 `[hasMedia, hasPreview, sceneMtime]` 扩成
 *   `[hasMedia, hasPreview, sceneMtime, scenePkgBytes]` —— 签名快路径命中时也能给出
 *   `scenePkgBytes`（客户端按包体积放大首帧预算）；v2 及更早的旧索引整份作废 ⇒ 一次
 *   冷扫，安全。
 *   v4：扫描原料的 video 条目带 bytes（当前单文件上限的选择闸门）；旧索引无此字段，
 *   升版触发一次重扫，避免升级后仍把超限的既有视频当作可播放。
 *   v5：探测记忆表 `probes[pathKey].v` 增加第 5 列 `media`（`{kind,stamp,width,height}` 或
 *   null）。只有**成功测得**的宽高才连文件指纹（size+round(mtime)）与媒体类型 `kind` 一起
 *   落盘；探测失败/未知写 null，下次重扫会重试（不把带 stamp 的 null 宽高永久缓存）。
 *   `kind`（image/video）进缓存键：project.json 原地改 type 不会复用旧解析器的结果。
 *   签名命中的快路径直接复用宽高，不再逐项 stat/读文件头；指纹或类型不符（原地覆盖、
 *   尺寸/mtime 变化）时重算。旧 v4 索引整份作废 ⇒ 一次冷扫，安全；旧 4 列 probe 或旧形状
 *   media（无 kind / width:null）即使混进 v5 也按形状不符重探。
 *   v6：索引新增 `rev`（唯一由完整组装结果算出的内容版本）与 `rootsAt`（扫描根发现时刻），
 *   `builtAt` 回到“扫描完成、索引写入时刻”。旧 v5 无 rev，无法参与轻量探针的变更判定；
 *   升版后冷扫一次补齐，之后后台复核只需比较 rev，不用每 30s 把整库载荷重发一遍。
 */
const INDEX_VERSION = 6;

/** probe 第 5 列的形状守卫：null（无媒体/未测得）或 `{kind,stamp,width,height}`（只接受有效宽高）。 */
function isProbeMediaInfo(value) {
  if (value === null) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (value.kind !== 'image' && value.kind !== 'video') return false;
  if (typeof value.stamp !== 'string' || !value.stamp) return false;
  // 只接受成对的真实正数宽高：失败/未知（null）不落盘，否则会永远当成"命中"不再重试。
  return Number.isFinite(value.width) && value.width > 0
    && Number.isFinite(value.height) && value.height > 0;
}

/** 两次 media 缓存值是否等价（用于重扫时只在指纹变化时回写 probe）。 */
function sameProbeMediaInfo(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return a.kind === b.kind && a.stamp === b.stamp && a.width === b.width && a.height === b.height;
}

/**
 * 把 mediaSizeOf 的返回（null 或 `{width,height}`）规整成 probe 的 media 列。
 * 只有有效正数宽高才带 stamp 落盘；否则返回 null（下次重扫重试，不持久化失败）。
 */
function mediaInfoFor(kind, stamp, size) {
  if (!size || !Number.isFinite(size.width) || !(size.width > 0)
    || !Number.isFinite(size.height) || !(size.height > 0)) return null;
  return { kind, stamp, width: size.width, height: size.height };
}

export function createInventoryBuilder(c) {
  const {
    log, BASE, tokenFor, mediaOriginApi, warmFaststart, warmPreviewThumbs,
    locateWallpaperEngineP, owningLibrariesP, enumerateWallpapersAsync, scanSignatureP, wallpaperMachineRootsP,
    pathKey, listCustomFrameIds, pathExistsP, mtimeOrNullP, statOrNullP, extOf,
    ensureUploadDir, readUploadMeta, enumerateUploadsP, metaEntry,
    readPlaylistsP, playlistItemId, readFoldersP, foldersWithIds, weAssetsAvailable,
    sceneVideoProbeKey, sceneVideoProbeGet, scheduleSceneVideoProbe, customIdFromAbs,
    getUploadDir, getWeAssetsDir, adoptWeAssetsDir, getWeAssetsSource, cacheBaseDir,
    // 可注入（测试用 spy 数"快路径有没有逐项读媒体头"）；宿主不传时用默认实现。
    mediaSizeOf: mediaSizeOfFn = mediaSizeOf,
    readModelCatalog,
  } = c;

  /**
   * Scene-shaped derived fields for ONE wallpaper entry: the WebWallGL
   * live-render capability (sceneLive / sceneLiveSrc), the embedded MP4 and
   * packaged-audio availability (sceneVideo / sceneAudio), and the 自定义画面
   * memory (hasCustomFrame).
   * Shared verbatim by the Steam scan and the custom-storage (uploads) scan —
   * a scene found in either place must behave identically, and every one of
   * these routes is driven by the entry's absolute main-file path, so no
   * extra plumbing is needed for the custom-storage case.
   *
   * @param {{type?:string, fileAbs?:string}} w 扫描原料条目
   * @param {boolean} hasFrame 主文件存在（sceneMtime !== null）
   * @param {Set<string>} customIds 自定义画面 id 集合
   * @param {number|null} sceneMtime 主文件 mtime
   * @param {number} [scenePkgBytes] 主文件字节数；**由调用方从同一次 stat 顺带取出**
   *   （缺省 0 = 退回基准预算，见下方说明）。
   */
  function sceneFieldsFor(w, hasFrame, customIds, sceneMtime, scenePkgBytes = 0) {
    const isScene = Boolean(w.type === 'scene' && hasFrame && w.fileAbs);
    // WebWallGL 2.1.0 起 httpSource 原生支持「松散目录」形态：站点根两种形态一致
    // （<mediaBase>/<token>/，token = 主文件绝对路径，根 = 其所在目录），渲染器先拉
    // project.json、按 file 后缀自动判形态（.json 结尾 → loose：拉入口 json 与同级
    // 素材；否则回退 scene.pkg 容器），auto 档 sceneDir 先试、scenePkg 兜底。所以 token
    // 一律发放、形态判定交给渲染器 —— 宿主不按扩展名关死松散目录的实时渲染。isPkg
    // 只剩一个用途：scenePkgBytes 只对单文件容器有意义（松散目录没有"整包"，预算走基准）。
    const isPkg = isScene && !w.fileAbs.toLowerCase().endsWith('.json');
    // sceneVideo 诚实化: 只有探测缓存确认该 pkg 真的内嵌 MP4 才给 URL;
    // 未知 (无缓存项) → null 并投递后台探测, 绝不猜 —— 拿 hasFrame 冒充
    // 「内嵌视频」客户端请求必然 404 (字段在说谎)。
    const svKey = isScene ? sceneVideoProbeKey(w.fileAbs, sceneMtime) : null;
    const svKnown = svKey === null ? undefined : sceneVideoProbeGet(svKey);
    if (svKey !== null && svKnown === undefined) scheduleSceneVideoProbe(w.fileAbs, svKey);
    // `scene.pkg` 的体积：客户端拿它把**首帧预算**按"这份载荷至少要传多久"放大
    //（见 `src/live-layer.js` 的 liveFirstFrameBudget）—— 首帧必须等整包到齐，
    // 而 100–336MB 的包在饿死的传输下远超固定 15s。取不到就 0（=退回基准预算，
    // 绝不因为"量不出体积"把壁纸判失败）。
    //
    // ⚠️ 体积由**调用方从同一次 stat 顺带取出**（见 statOrNullP），本函数不再自己
    // 发一次同步 stat：旧实现在这里 `statSync(w.fileAbs).size`，而同一个文件在上游
    // 刚被异步 stat 取过 mtime —— 每次 /inventory 对每张 scene 多一次**阻塞** syscall，
    // 与本模块"命中记忆表则一次 fs 都不发"的口径相悖。
    const pkgBytes = isPkg ? (Number(scenePkgBytes) || 0) : 0;
    return {
      sceneLive: isScene,
      sceneLiveSrc: isScene ? tokenFor(w.fileAbs) : null,
      scenePkgBytes: pkgBytes,
      sceneVideo: svKnown === true ? `${BASE}/scene-video/${tokenFor(w.fileAbs)}` : null,
      sceneAudio: isScene ? `${BASE}/scene-audio/${tokenFor(w.fileAbs)}` : null,
      hasCustomFrame: isScene ? customIds.has(customIdFromAbs(w.fileAbs)) : false,
    };
  }

  /**
   * Web-wallpaper live-render fields. `webLiveSrc` is the FULL entry URL
   * (mediaBase-relative path + file name), not a token: the renderer page's
   * web form expects `src` to be the complete entry URL (the WallpaperEM
   * protocol), and it derives project.json from it. Strict sandbox keeps the
   * third-party HTML on an opaque origin so it can never act with the DSH
   * origin's authority.
   */
  function webFieldsFor(w, entryOk, mediaBase, customIds) {
    const isWeb = Boolean(w.type === 'web' && entryOk && w.fileAbs);
    return {
      webLive: isWeb,
      // 网页壁纸也有「自定义画面」—— 与场景共用 overrides 存储（按壁纸 id），
      // 客户端据此把「出图来源」档位与预览画面对齐（见 src/live-layer/pointer.js buildLivePoster）。
      // ⚠️ 只在 web 条目上**有条件**给出这个键：本函数的返回体在 assemble 里排在
      // sceneFieldsFor **之后**，无条件写 false 会把场景壁纸的 true 盖掉（自定义画面整族失效）。
      ...(isWeb ? { hasCustomFrame: customIds.has(customIdFromAbs(w.fileAbs)) } : {}),
      // 绝对 URL（壁纸媒体源）——不透明源的沙箱 iframe 只有在这个源上才能把
      // 入口 HTML 与其子资源取回来；宿主插件路由会用能力头或 Sec-Fetch-Site
      // 跨站准入拒绝它（DSH 0.3/0.4 的浏览器形态也会）。媒体源不可用时才回落成
      // 应用源相对路径（此时若宿主启用请求准入会 403）。
      webLiveSrc: isWeb
        ? `${mediaBase || ''}${BASE}/scene-files/${tokenFor(w.fileAbs)}/${basename(w.fileAbs)}`
        : null,
    };
  }

  // ── 三级缓存（见文件头）─────────────────────────────────────────────────────
  const INVENTORY_TTL_MS = 3000;
  /** 签名没变时的定期复核窗口：改一个**已存在**项目的 project.json 不改根目录 mtime，
   *  靠这个窗口在后台捞回来（载荷一直即时可回，代价是"多久后变新"）。 */
  const INVENTORY_REVALIDATE_MS = 30000;
  /** 轻量签名探针复用扫描根（installDir / libraryDirs）的时长；超过这个窗口才在探针里
   *  重新做 locate + owningLibraries（Steam 库发现含注册表/ WSL 探测，可能耗时数秒）。
   *  首次探测没有可用索引、或者手动刷新（完整 /inventory 或后台复核）时仍会重新发现库根。 */
  const SCAN_ROOTS_TTL_MS = 10 * 60 * 1000;
  /** 逐条目探测的有界并发：与 `lib/wallpaper-scan.js` 的 `SCAN_CHUNK` 同一纪律 —— 无上限的
   *  `Promise.all(entries)` 在慢盘上会堆出十几到几十 ms 的事件循环停顿。 */
  const PROBE_CHUNK = 24;

  let inventoryCache = null;   // { t, payload }
  let indexLoaded = false;     // 磁盘索引一个 apply 只读一次
  let indexState = null;       // { builtAt, rootsAt, sig, rev, installDir, libraryDirs, we, probes }
  let rebuildInFlight = null;  // stale-while-revalidate 的在途重扫（并发请求共用）
  // 上次完整扫描/索引/库发现得到的扫描根；签名探针在 TTL 内只 stat 这些根，
  // 不再每 30s 调用一次 locateWallpaperEngineP()/owningLibrariesP()（Steam 库发现）。
  let scanRootsState = null;   // { installDir, libraryDirs, discoveredAt }
  let scanRootsInFlight = null; // 探针低频兜底发现合并

  function rememberScanRoots(installDir, libraryDirs, at = Date.now()) {
    scanRootsState = {
      installDir: typeof installDir === 'string' && installDir ? installDir : null,
      libraryDirs: Array.isArray(libraryDirs) ? libraryDirs.filter((x) => typeof x === 'string' && x) : [],
      discoveredAt: Number(at) || Date.now(),
    };
    return scanRootsState;
  }

  function indexPath() {
    try {
      const dir = cacheBaseDir();
      return dir ? join(dir, INDEX_FILE) : '';
    } catch { return ''; }
  }

  /** 读一次磁盘索引。**任何异常都只是"没有索引"**（照旧全扫），绝不冒泡。 */
  async function loadIndex() {
    if (indexLoaded) return indexState;
    indexLoaded = true;
    const file = indexPath();
    if (!file) return null;
    try {
      const raw = JSON.parse(await readFile(file, 'utf8'));
      if (!raw || raw.v !== INDEX_VERSION || typeof raw.sig !== 'string'
        || typeof raw.rev !== 'string' || !raw.rev
        || !Array.isArray(raw.we) || !raw.probes || typeof raw.probes !== 'object') return null;
      // 逐元素形状：索引是**磁盘上的持久状态**（可被手改、可被半截写入毁坏），而
      // `we: [null]` 这种内容会一路走到 `assembleInventory` 里的 `w.fileAbs` 并抛
      // TypeError —— 调用方 catch 成 500，且索引一旦锁存就不再重读 ⇒ **跨重启永久 500**，
      // 只能靠用户手删索引文件。形状不对就按这条函数的老规矩当"没有索引"，照旧全扫，
      // 重扫后 `saveIndex` 会重写一份干净的（自愈）。见判据 A3-F3。
      if (!raw.we.every((w) => w && typeof w === 'object')) return null;
      indexState = {
        builtAt: Number(raw.builtAt) || 0,
        rootsAt: Number(raw.rootsAt) || 0,
        sig: raw.sig,
        rev: raw.rev,
        installDir: typeof raw.installDir === 'string' ? raw.installDir : null,
        libraryDirs: Array.isArray(raw.libraryDirs) ? raw.libraryDirs : [],
        we: raw.we,
        probes: raw.probes,
      };
      return indexState;
    } catch { return null; }
  }

  /** 原子落盘（先写 `.tmp` 再 rename）：读到的索引永远是完整的旧版或新版。写不进去
   *  只是"下次照旧全扫"，不影响本次应答。 */
  async function saveIndex(entry) {
    indexState = entry;
    indexLoaded = true;
    const file = indexPath();
    if (!file) return;
    try {
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      await writeFile(tmp, JSON.stringify({
        v: INDEX_VERSION,
        builtAt: entry.builtAt,
        rootsAt: entry.rootsAt,
        sig: entry.sig,
        rev: entry.rev,
        installDir: entry.installDir,
        libraryDirs: entry.libraryDirs,
        we: entry.we,
        probes: entry.probes,
      }), 'utf8');
      await rename(tmp, file);
    } catch { /* 索引是优化，不是正确性的一部分 */ }
  }

  /**
   * 用扫描原料组装载荷。**这是清单字段的唯一产出点**（`sceneFieldsFor` / `webFieldsFor`
   * 经 spread 进入每条）：签名快路径与真扫描都必须走这里，字段形状才不会分叉成两份。
   *
   * `we` = `enumerateWallpapersAsync` 的原始产出；`probes` = 「主文件路径 → 探测记忆」
   * 的表（`pathKey(fileAbs)` → `{ m, v }`：`m` = 该条目**项目目录**的 mtime，`v` =
   * `[hasMedia, hasPreview, sceneMtime, scenePkgBytes, media]`；`media` 是 `{stamp,width,height}`
   * 或 null，见 INDEX_VERSION v5）。
   *
   * `revalidate` 决定要不要给记忆表做失效检查：
   *   · `false`（**签名快路径**）：库的扫描根一个字节都没动 ⇒ presence/scene/media 全表
   *     直接复用，**一格 fs 都不发**（包括不再逐项 mediaSizeOf）。
   *     ⚠️ 取舍：宽高是**随库存 SWR** 的字段 —— 已存在文件被原地覆盖（不更新项目目录
   *     mtime、也不改扫描签名）时，本路径继续返回旧宽高，直到 `builtAt` 超过
   *     `INVENTORY_REVALIDATE_MS` 触发后台重扫、且客户端再取一次清单（最多约一个复核
   *     周期 + 下一次请求）。不再为了即时刷新在每次组装时逐项 stat。
   *   · `true`（**重扫**）：逐条 `stat` 一次项目目录；目录 mtime 变了就重探全部，
   *     没变则只对 image/video 的媒体文件核对 kind+size+mtime 指纹（原地覆盖不改目录
   *     mtime），指纹/类型不符或上次没测得（media=null）才重算宽高 —— 这就是"改一张壁纸
   *     不必重探整个库"的那一半。
   */
  /**
   * 逐元素形状过滤。`we` 可能来自**磁盘索引**（可被手改 / 半截写入毁坏）或枚举结果，
   * 非对象元素（`null` / 字符串 / 数字）一律丢掉：`w.fileAbs` 那一类解引用会抛 TypeError，
   * 症状是整条 `/inventory` 500（见判据 A3-F3）。**两个入口都要过**——`assembleInventory`
   * 是字段产出点，`rescan` 收尾还会用原始列表清探测记忆并落盘索引。
   */
  function liveEntries(list) {
    return (Array.isArray(list) ? list : []).filter((w) => w && typeof w === 'object');
  }

  /**
   * 清单内容版本：只覆盖客户端可见的条目 / 播放列表 / 文件夹内容。它和扫描根签名分工不同：
   *   · scanSignatureP 只看根目录（新增/删除项目、visibility.json），负责让全量重建立即发生；
   *   · 本版本在完整组装后算出，已存在项目内部改动（project.json、原地覆盖媒体、配置里的
   *     播放列表/文件夹）虽然不改根签名，也会改这个值。
   * 轻量探针把两者一起返回，客户端仅在任一变化时拉全量。计算对象是完整组装出的
   * wallpapers / playlists / folders，不把 builtAt、cacheDir、目录设置等运行态元数据算进来；
   * 媒体 URL 中的 origin 若变化，属于客户端可见内容变化，仍应让版本变化。
   */
  function inventoryRevisionOf(payload) {
    const h = createHash('sha1');
    h.update('we-inventory-rev-v1\0');
    h.update(JSON.stringify({
      wallpapers: Array.isArray(payload.wallpapers) ? payload.wallpapers : [],
      playlists: Array.isArray(payload.playlists) ? payload.playlists : [],
      folders: Array.isArray(payload.folders) ? payload.folders : [],
    }));
    return h.digest('hex');
  }

  async function assembleInventory(we, probes, installDir, libraryDirs, revalidate, scanSignature = '') {
    // 兜一道元素形状：`we` 可能来自磁盘索引（见 loadIndex 的逐元素校验）。这里再守一次是
    // 因为"清单字段的唯一产出点"不该依赖调用方守规矩 —— 半个坏条目就抛 TypeError 的话，
    // 症状是整条 /inventory 500（判据 A3-F3）。**今天两个入口（loadIndex 的逐元素校验、
    // rescan 的 liveEntries）都已经先过滤了，这一道是纯函数的自保**（不被调用方是否守规矩绑住）。
    const items = liveEntries(we);
    const byPath = new Map(items.map((w) => [pathKey(w.fileAbs), w.id]));
    const byId = new Map(items.map((w) => [w.id, w]));
    const customIds = listCustomFrameIds();
    const wallpapers = [];
    // 有界并发分块（见 PROBE_CHUNK 的注释）。分块只影响 I/O 并发度：`push(...rows)`
    // 保持顺序，与原 `Promise.all(we.map(...))` 的元素次序逐字一致。
    for (let i = 0; i < items.length; i += PROBE_CHUNK) {
      const rows = await Promise.all(items.slice(i, i + PROBE_CHUNK).map(async (w) => {
        const probeKey = w.fileAbs ? pathKey(w.fileAbs) : '';
        // 记忆表的失效键 = 项目目录 mtime（`mtimeOrNullP` 一次 stat）。**只在重扫路径上付**。
        const stamp = revalidate && w.dirAbs ? await mtimeOrNullP(w.dirAbs) : undefined;
        const known = probeKey ? probes[probeKey] : undefined;
        let reused = null;
        // 记忆表 v5 形状：`[hasMedia, hasPreview, sceneMtime, scenePkgBytes, media]`。
        // 列数/形状不对（v4 及更早、被手改坏）就不复用、走一次真探测 —— 索引版本已经 bump，
        // 这条只是防御：宁可多一次 I/O，也不让 scenePkgBytes 或宽高静默回 null/0。
        // media 非 null 时还要求 kind 与当前 w.type 一致：project.json 原地改 type 不改目录
        // mtime，旧类型算出的宽高不能拿来复用；null（无媒体/上次没测得）则允许复用，重扫时
        // 若有可用 stamp 会重新探测（失败结果不落盘）。
        const mediaType = w.type === 'image' || w.type === 'video';
        const knownMedia = known && Array.isArray(known.v) ? known.v[4] : undefined;
        if (known && Array.isArray(known.v) && known.v.length === 5
          && isProbeMediaInfo(knownMedia)
          && (mediaType ? (knownMedia === null || knownMedia.kind === w.type) : knownMedia === null)) {
          if (!revalidate) reused = known;
          else if (stamp !== undefined && known.m === stamp) reused = known;
        }
        // 存在性探测并发（串行在慢盘上是 2× 延迟）；命中记忆表则一次 fs 都不发。
        // image/video 用 statOrNullP 一次拿到存在性 + 媒体指纹（size+mtime），预览仍走
        // pathExistsP；scene 的那一路下面用 stat 同时给出 mtime 与 scenePkgBytes；
        // web 没有原生尺寸，只要存在性。
        let hasMedia;
        let hasPreview;
        let sceneStat = null;
        let mediaStat = null;
        if (reused) {
          hasMedia = reused.v[0];
          hasPreview = reused.v[1];
        } else if (mediaType) {
          [hasPreview, mediaStat] = await Promise.all([
            w.previewAbs ? pathExistsP(w.previewAbs) : Promise.resolve(false),
            w.fileAbs ? statOrNullP(w.fileAbs) : Promise.resolve(null),
          ]);
          hasMedia = mediaStat !== null;
        } else {
          [hasMedia, hasPreview, sceneStat] = await Promise.all([
            w.type === 'web' ? pathExistsP(w.fileAbs) : Promise.resolve(false),
            w.previewAbs ? pathExistsP(w.previewAbs) : Promise.resolve(false),
            // Scenes: fileAbs points at the resolved scene main file (scene.pkg /
            // scene.json); frameUrl serves the live-captured frame or the
            // user-imported 自定义画面 (there is no extraction step any more).
            // 用 stat 取 mtime + size：一次异步探测同时给出存在性（hasFrame）、
            // sceneVideo 探测缓存的键（路径+mtime）与 scenePkgBytes。
            w.type === 'scene' && w.fileAbs ? statOrNullP(w.fileAbs) : Promise.resolve(null),
          ]);
        }
        // 两条路径取到的东西**类型不同**（记忆表是列值 / 真探测是 stat 对象），分开命名：
        // 混用一个变量就要靠 `reused` 才知道它是哪种类型，后续一改就易错。
        const sceneMtime = reused ? reused.v[2] : (sceneStat ? sceneStat.mtimeMs : null);
        const scenePkgBytes = reused ? reused.v[3] : (sceneStat ? sceneStat.size : 0);

        // 方向筛选的尺寸（图片读文件头 / MP4 读 tkhd；scene/web 没有"原生方向" ⇒ null）。
        // 签名快路径直接复用 probe 里缓存的宽高；重扫时只有媒体文件指纹变了才重读文件头。
        // 指纹 = size+round(mtime)，与 mediaSizeOf 的缓存键同源。
        let mediaInfo = null;
        if (mediaType) {
          let st = mediaStat;
          if (reused && !revalidate) {
            // 签名快路径：直接复用缓存的宽高，**一格 fs 都不发**。
            mediaInfo = reused.v[4];
          } else if (reused) {
            // 重扫且目录 mtime 没变：原地覆盖不更新目录 mtime ⇒ 核对媒体文件指纹与类型。
            if (hasMedia && w.fileAbs) st = await statOrNullP(w.fileAbs);
            const stored = reused.v[4];
            const stampNow = mediaStampOf(st);
            if (stampNow !== null && stored && stored.stamp === stampNow) {
              mediaInfo = stored;
            } else if (stampNow !== null && w.fileAbs) {
              // stored 为 null 时（上次失败/未知）也会走到这里重试 —— 失败结果不持久化。
              const size = await mediaSizeOfFn(w.fileAbs, w.type, st);
              mediaInfo = mediaInfoFor(w.type, stampNow, size);
            }
          } else if (mediaStat && w.fileAbs) {
            const stampNow = mediaStampOf(mediaStat);
            if (stampNow !== null) {
              const size = await mediaSizeOfFn(w.fileAbs, w.type, mediaStat);
              mediaInfo = mediaInfoFor(w.type, stampNow, size);
            }
          }
        }

        if (probeKey) {
          if (!reused) {
            // eslint-disable-next-line require-atomic-updates -- 每个 probeKey 只被本次迭代写一次（并发迭代写的是不同键）⇒ 无读-改-写丢失。
            probes[probeKey] = {
              m: stamp === undefined ? null : stamp,
              v: [hasMedia, hasPreview, sceneMtime, Number(scenePkgBytes) || 0, mediaInfo],
            };
          } else if (revalidate && !sameProbeMediaInfo(reused.v[4], mediaInfo)) {
            // 指纹变了（或上一次没测到）：把新宽高/指纹写回记忆表，避免下一次重扫再重读。
            // eslint-disable-next-line require-atomic-updates -- 同上，每个 probeKey 只写一次。
            probes[probeKey] = {
              m: known.m,
              v: [reused.v[0], reused.v[1], reused.v[2], reused.v[3], mediaInfo],
            };
          }
        }
        const hasFrame = sceneMtime !== null;
        const size = mediaInfo;
        // 单文件上传上限（视频档）：现有上传也要能按当前档位禁用；未知大小（如扫描的
        // 外部 WE 库）保持 null 并放行，不为了它给库存快路径多付 stat。
        const sizeBytes = w.type === 'video' && Number.isFinite(w.bytes) ? w.bytes : null;
        // 只有真的存在网页条目时才按需起媒体源监听（懒启动，失败回落空串）；
        // 不按适配器形态门控 —— 宿主跨站准入与浏览器/桌面形态无关。
        const webMediaBase = w.type === 'web' && hasMedia ? await mediaOriginApi.mediaOriginBase() : '';
        return {
          id: w.id,
          title: w.title,
          type: w.type,
          contentrating: w.contentrating,
          // URL 导入只属于单文件上传（见下面上传存储分支）；WE 库条目恒为 null。
          urlSource: null,
          // 方向筛选用的真实像素尺寸；无法确定时为 null（正方形 / scene / web 同理）。
          width: size ? size.width : null,
          height: size ? size.height : null,
          sizeBytes,
          playable: hasMedia,
          media: hasMedia ? `${BASE}/media/${tokenFor(w.fileAbs)}` : null,
          // 真实容器后缀（小写、不含点）。**为什么必须由宿主给**：媒体 URL 是 token 形态
          //（`/media/<base64url>`），路径里没有扩展名 —— 客户端靠 URL 猜容器只会恒判"不可解"，
          // 于是"原生可解的源不整片重编码"这条治理永远不生效。客户端同样保留 URL 兜底，
          // 以便夹具/旧宿主没有这个字段时行为不变。
          mediaExt: w.fileAbs ? extOf(w.fileAbs) : null,
          // 图片 / 幻灯片壁纸（WE `preset` 型项目）：图集只有一张时没有过场可放 ⇒ `slidesUrl`
          // 为 null（客户端因此不会多发一次 `/slides` 请求）；`slideIntervalMs` 是 WE 里设的
          // 周期，设置里的 `pictureSlideSeconds` 覆盖它（0 = 跟随壁纸）。
          slideCount: w.type === 'image' && Array.isArray(w.slides) ? w.slides.length : 0,
          slidesUrl: w.type === 'image' && hasMedia && Array.isArray(w.slides) && w.slides.length > 1
            ? `${BASE}/slides/${tokenFor(w.fileAbs)}`
            : null,
          slideIntervalMs: w.type === 'image' && typeof w.slideIntervalMs === 'number'
            ? w.slideIntervalMs
            : null,
          preview: hasPreview ? `${BASE}/preview/${tokenFor(w.previewAbs)}` : null,
          frameUrl: hasFrame ? `${BASE}/scene-frame/${tokenFor(w.fileAbs)}` : null,
          // 加载期占位底色（主题色）：尚无抽帧图时的兜底，避免一上来就是黑屏。
          schemeColor: w.schemeColor || null,
          // Scene fields — WebWallGL live render,
          // embedded MP4, packaged audio, 自定义画面 (see sceneFieldsFor).
          // 体积与 mtime 同源：真探测来自同一次 stat，命中记忆表来自 `v[3]`（v5 索引）。
          ...sceneFieldsFor(w, hasFrame, customIds, sceneMtime, scenePkgBytes),
          // Web wallpapers: WebWallGL live render (entry HTML + injected shim) +
          // the automatic first-frame cache (可能还没有 → GET 204 空响应 → 用主题色)。
          ...webFieldsFor(w, hasMedia, webMediaBase, customIds),
          // 「壁纸属性」面板入口：只有场景/网页壁纸的项目目录才有 project.json
          // 用户属性。**必须在这里统一给一次** —— 上面两个字段函数都返回过
          // propsUrl，webFieldsFor 的 null 会把场景壁纸的值盖掉（实测口径见文件头：
          // 场景壁纸会一张都拿不到，按钮因此不显示）。
          propsUrl: (w.type === 'scene' || w.type === 'web') && w.fileAbs
            ? `${BASE}/props/${tokenFor(w.fileAbs)}`
            : null,
          liveFrame: w.type === 'web' && hasMedia ? `${BASE}/live-frame/${tokenFor(w.fileAbs)}` : null,
        };
      }));
      wallpapers.push(...rows);
    }
    // ── 上传存储：每次请求都现扫（read-A storage，见 lib/upload-store.js 的注释）──
    // 它**不进索引**：目录小、变化自由，而且"上传了什么"必须立刻可见。
    // Custom storage: scanned fresh each request (read-A storage), appended
    // AFTER the WE wallpapers. Two shapes come out of enumerateUploadsP —
    // `up-*` single-file uploads (images / MP4) and `up-dir-*` WE project
    // directories (scene.pkg / index.html / *.mp4 with a project.json), i.e.
    // a WallpaperEM-style downloads folder. Both get the same scene fields as
    // the Steam scan, so a scene from either source plays identically
    // (live WebWallGL / static frame / embedded video / packaged audio).
    const uploadsDir = ensureUploadDir();
    const uploadMeta = readUploadMeta();
    const buildUpload = async (w) => {
      const isDirProject = w.id.startsWith('up-dir-');
      const me = metaEntry(uploadMeta, w.id);
      // URL 源刷新后内容会原地覆盖：把 lastFetchedAt 带进 URL 当版本号，清单重新加载时
      // 客户端的层键（含 URL）随之变化 ⇒ 正在显示的壁纸会真的换图，而不是继续看旧缓存。
      const mediaVersion = !isDirProject && me.source && me.source.lastFetchedAt
        ? '?v=' + encodeURIComponent(me.source.lastFetchedAt)
        : '';
      // upload-dir 的枚举已对主文件 stat 过：把同一份 size+mtime 交给 mediaSizeOf，
      // 避免再为缓存键发一次 fstat（上传扫描每次请求都重扫，省的是请求路径上的 I/O）。
      const uploadStat = Number.isFinite(w.bytes) && Number.isFinite(w.mtimeMs)
        ? { size: w.bytes, mtimeMs: w.mtimeMs }
        : null;
      const sizeBytes = w.type === 'video' ? (Number.isFinite(w.bytes) ? w.bytes : null) : null;
      // 同 Steam 扫描：一次 stat 同时给 mtime（存在性 + sceneVideo 探测缓存键）与
      // size（scenePkgBytes）。上传扫描每次请求都重扫（read-A），没有记忆表可命中，
      // 所以这里一定拿得到 size。
      // 上传图片通常直接拿原图当预览。同一行共享一次检查，刷新清单仍会重新探测。
      const mediaCheck = (w.type === 'video' || w.type === 'web' || w.type === 'image') && w.fileAbs
        ? pathExistsP(w.fileAbs) : null;
      const [hasMedia, hasPreview, sceneStat, size] = await Promise.all([
        mediaCheck ?? false,
        w.previewAbs === w.fileAbs && mediaCheck !== null
          ? mediaCheck : (w.previewAbs ? pathExistsP(w.previewAbs) : false),
        w.type === 'scene' && w.fileAbs ? statOrNullP(w.fileAbs) : null,
        mediaSizeOfFn(w.fileAbs, w.type, uploadStat),
      ]);
      const sceneMtime = sceneStat ? sceneStat.mtimeMs : null;
      const hasFrame = sceneMtime !== null;
      const webMediaBase = w.type === 'web' && hasMedia ? await mediaOriginApi.mediaOriginBase() : '';
      return {
        id: w.id,
        // 「自己的」= 存储位置目录里的条目（单文件 up-* 与工坊下载 / 手工拷入的 WE 工程
        // up-dir-*）。它是客户端删除入口的唯一判据：WE 库里的壁纸没有这个字段，
        // 删除时只能提示「请到 Wallpaper Engine 删除」—— 插件对 WE 目录只读。
        own: true,
        // Project directories carry their own project.json title/rating;
        // single-file uploads use uploads/.meta.json (written by the upload route).
        title: isDirProject ? (w.title || w.id) : (me.title || w.id),
        contentrating: isDirProject ? (w.contentrating || null) : me.contentrating,
        // 图片 URL 源（Bing 每日一图 / 用户粘贴的直链）：只挂在单文件上传上。
        urlSource: isDirProject ? null : (me.source || null),
        width: size ? size.width : null,
        height: size ? size.height : null,
        sizeBytes,
        type: w.type,
        // Single-file uploads exist by construction (they came from readdir);
        // directory entries report real existence. Scenes need no media —
        // they go through frameUrl / live render.
        playable: isDirProject ? hasMedia : true,
        media: w.type === 'scene' ? null : `${BASE}/media/${tokenFor(w.fileAbs)}${mediaVersion}`,
        // 同 Steam 扫描：真实容器后缀（见那里的注释）。
        mediaExt: w.fileAbs ? extOf(w.fileAbs) : null,
        // 同 Steam 扫描：图片 / 幻灯片的图集字段（见那里的注释）。
        slideCount: w.type === 'image' && Array.isArray(w.slides) ? w.slides.length : 0,
        slidesUrl: w.type === 'image' && hasMedia && Array.isArray(w.slides) && w.slides.length > 1
          ? `${BASE}/slides/${tokenFor(w.fileAbs)}`
          : null,
        slideIntervalMs: w.type === 'image' && typeof w.slideIntervalMs === 'number'
          ? w.slideIntervalMs
          : null,
        // URL 稳定指向源图；可淘汰的缩略图只由 /preview 按需选择或重建。
        preview: hasPreview
          ? `${BASE}/preview/${tokenFor(w.previewAbs)}${mediaVersion}`
          : w.type === 'video'
            ? `${BASE}/video-preview/${tokenFor(w.fileAbs)}`
            : null,
        frameUrl: hasFrame ? `${BASE}/scene-frame/${tokenFor(w.fileAbs)}` : null,
        schemeColor: w.schemeColor || null,
        ...sceneFieldsFor(w, hasFrame, customIds, sceneMtime, sceneStat ? sceneStat.size : 0),
        // Directory-shaped web wallpapers (project.json + index.html) get the
        // same live render path as scene directories.
        ...webFieldsFor(w, hasMedia, webMediaBase, customIds),
        // 同上：propsUrl 只在条目里给一次（见 Steam 扫描处的注释）。
        propsUrl: (w.type === 'scene' || w.type === 'web') && w.fileAbs
          ? `${BASE}/props/${tokenFor(w.fileAbs)}`
          : null,
        liveFrame: w.type === 'web' && hasMedia ? `${BASE}/live-frame/${tokenFor(w.fileAbs)}` : null,
      };
    };
    // 与 WE 探测共用上限，避免大批上传把文件句柄和待完成的 I/O 一次性堆满。
    const uploads = await enumerateUploadsP(uploadsDir);
    for (let i = 0; i < uploads.length; i += PROBE_CHUNK) {
      const rows = await Promise.all(uploads.slice(i, i + PROBE_CHUNK).map(buildUpload));
      wallpapers.push(...rows);
    }
    const playableIds = new Set(wallpapers.filter((w) => w.playable).map((w) => w.id));
    const playlists = (await readPlaylistsP(installDir)).map((playlist) => {
      const ids = [];
      const seenIds = new Set();
      for (const item of playlist.items) {
        const id = playlistItemId(item, byPath, byId);
        if (id && !seenIds.has(id)) { seenIds.add(id); ids.push(id); }
      }
      return {
        id: playlist.id,
        name: playlist.name,
        order: playlist.order,
        delay: playlist.delay,
        wallpaperIds: ids,
        total: ids.length,
        portableCount: ids.filter((id) => playableIds.has(id)).length,
        unresolvedCount: Math.max(0, playlist.items.length - ids.length),
      };
    });
    // WE 的「已安装」文件夹：映射（成员键 → 壁纸 id、total / unresolvedCount、空夹丢弃）
    // 在扫描族里做一次 —— 那是**纯函数** `foldersWithIds`，守卫能直接钉它，而不是靠
    // 源码字符串猜。这里只把两张现成的映射表递进去。
    const folders = foldersWithIds(await readFoldersP(installDir), byPath, byId);
    // 场景壁纸渲染页的 mediaBase（**宿主是唯一真源**，客户端不得自己拼 `location.origin`）。
    // **不按适配器形态门控**：网页壁纸要独立源是为了绕宿主对插件路由的请求准入
    //（能力头栅栏或跨站判断），而场景壁纸要它是为了**带宽**（`scene.pkg` 实测到 336MB；
    // 走应用源那条路挤不过首帧预算）—— 两个理由都与 "是不是桌面壳" 无关，浏览器形态同样成立。
    // 库里有可实时渲染的场景才起监听（懒启动）。
    // 起不来（`mediaOriginDead`）仍返回 '' ⇒ 客户端据此回落应用源（慢但可见），而不是空白。
    const sceneMediaBase = wallpapers.some((w) => w.sceneLive) ? await mediaOriginApi.ensureSceneMediaOrigin() : '';
    const inventoryRevision = inventoryRevisionOf({ wallpapers, playlists, folders });
    const payload = {
      installDir,
      uploadDir: getUploadDir(),
      // 当前生效的**缓存根**（解析链 env → config.cacheDir → 默认，见 lib/kernel/data-dir.js
      // 的 cacheBaseDir）：设置页「高级 → 缓存位置」把它显示出来，`/cache-dir` 改完也靠
      // 重拉清单回显。这里给的就是解析链的答案 —— 设了 DSH_WE_CACHE_DIR 时它不等于
      // 用户填的值，客户端据此提示"当前由环境变量覆盖"。
      cacheDir: cacheBaseDir(),
      // WE 官方素材（local-assets）：客户端据此决定 scene-live URL 是否带
      // localAssets=1，并在设置面板展示配置状态。
      weAssetsDir: getWeAssetsDir(),
      weAssetsAvailable: weAssetsAvailable(),
      // 当前值是显式配置还是自动从安装目录带出的（'env' / 'config' / 'auto' / null）：
      // 设置面板据此标「自动探测」，客户端不必自己猜"为什么没填过却有路径"。
      weAssetsSource: getWeAssetsSource(),
      // 场景渲染页的 mediaBase（独立壁纸媒体源的 origin；'' = 回落应用源）。
      // 客户端把它拼上 `${BASE}/scene-files` 后交给渲染页 —— 见 `src/live-layer.js` 的
      // liveRenderUrl（**不要再**在那里拼 location.origin，那会把大 pkg 推回应用源那条路）。
      sceneMediaBase,
      // 这台机器上**真实存在**的 WallpaperMachine 库根数（macOS 的 WE 移植版）。保留给旧客户端
      // 的轮询门控；新客户端改为比对下面的扫描签名，不再依赖这个数（见 signatureP 的注释）。
      wallpaperMachineRoots: (await wallpaperMachineRootsP()).length,
      // 本次（或索引所基于的那次）扫描的根目录签名：客户端轮询 `?probe=signature` 拿到最新值，
      // 与这里不同才静默重拉全量。空串只可能来自旧宿主；新宿主恒为 sha1（见 scanSignatureP）。
      scanSignature: String(scanSignature || ''),
      // 完整组装出的内容版本：根签名不变时，已有项目内部改动 / 播放列表 / 文件夹变化靠它识别。
      inventoryRevision,
      total: wallpapers.length,
      portableCount: wallpapers.filter((w) => w.playable).length,
      wallpapers,
      playlists,
      // WE 自己的「已安装」文件夹（只读镜像；空数组 = 用户没建过文件夹 ⇒ 客户端不画这一栏）。
      folders,
    };
    return payload;
  }

  /**
   * 全量重扫：locate → enumerate → 逐条目探测（只有项目目录变了的才真探）→ 组装 → 落盘索引。
   * 签名在扫描**之前**算（见 lib/wallpaper-scan.js scanSignatureP 的注释：库在扫描期间又变时，
   * 存下的签名偏旧 ⇒ 下一次请求就会发现不匹配并再扫一次，保守）。
   */
  async function rescan() {
    const installDir = await locateWallpaperEngineP();
    // 探测到安装目录就地补默认素材目录（显式 env/config 优先，见 adoptWeAssetsDir）。
    // 必须在 assembleInventory **之前** —— 载荷里的 weAssetsDir/weAssetsAvailable 读的是同一份状态。
    adoptWeAssetsDir(installDir);
    const libraryDirs = await owningLibrariesP();
    const discoveredAt = Date.now();
    rememberScanRoots(installDir, libraryDirs, discoveredAt);
    const sig = await scanSignatureP(installDir, libraryDirs);
    const we = liveEntries(await enumerateWallpapersAsync(installDir, libraryDirs));
    // 探测记忆**跨扫描延续**：上一次索引里的条目只要项目目录 mtime 没变就不重探
    // （`assembleInventory` 的 revalidate 那一支）—— 于是"库里新增一张壁纸"只探测新的那一条。
    const prev = (await loadIndex())?.probes;
    const probes = prev && typeof prev === 'object' ? { ...prev } : {};
    const payload = await assembleInventory(we, probes, installDir, libraryDirs, true, sig);
    // 丢掉已经不在库里的条目：索引不该随删除无限长（也不该把早已删除的路径当"记得"）。
    const live = new Set(we.map((w) => (w.fileAbs ? pathKey(w.fileAbs) : '')).filter(Boolean));
    for (const key of Object.keys(probes)) {
      if (!live.has(key)) delete probes[key];
    }
    // builtAt 是“这次完整构建完成”的时刻（既有 SWR 30s 窗口按它计算）；扫描根发现时刻单独存
    // rootsAt，供探针的 10min TTL 用。不能用发现时刻当 builtAt，否则扫描本身慢过 30s 时，
    // 下一次完整请求会立刻再触发一轮后台重扫。
    await saveIndex({
      builtAt: Date.now(), rootsAt: discoveredAt, sig, rev: payload.inventoryRevision,
      installDir, libraryDirs, we, probes,
    });
    // 视频壁纸先排队生成 faststart 变体（轮换列表优先）：第一次切就该快，而不是"用过一次才快"。
    // 串行、只排一次、单张失败不影响其它；见 warmFaststartFavorites。
    // ⚠️ **只挂在重扫这条路上**：它是真扫描的收尾（磁盘上的变体本来就跨重启保留），
    // 签名快路径每次请求都跑一遍就变成"每次重读一遍视频头"了。
    warmFaststart(payload.wallpapers, log).catch(() => { /* 预热是优化 */ });
    // 图片缩略图后台预热：重扫收尾把本页源图的缩略图提前生成好（走让路队列，
    // 用户请求优先；面板第一次打开就是热态）。typeof 守卫：无桩 builder 不炸。
    if (typeof warmPreviewThumbs === 'function') {
      warmPreviewThumbs(payload.wallpapers, log).catch(() => { /* 预热是优化 */ });
    }
    return payload;
  }

  /**
   * 立刻重扫并把结果记为缓存；并发请求共用同一次在途扫描。
   * 失败时**抛出给调用者**（清单端点该报 500 就报 500，不要静默端旧数据）。
   */
  function rescanOnce() {
    if (rebuildInFlight) return rebuildInFlight;
    const p = rescan()
      .then((payload) => { inventoryCache = { t: Date.now(), payload }; return payload; })
      .finally(() => { if (rebuildInFlight === p) rebuildInFlight = null; });
    rebuildInFlight = p;
    return p;
  }

  /** 后台重扫（stale-while-revalidate 的 revalidate 那一半）：调用方不等待、失败静默。 */
  function scheduleRescan() {
    rescanOnce().catch(() => null);
  }

  // Build the inventory (async scan chain — fs.promises, event-loop friendly).
  // The browser half refetches live each load, so freshness semantics are
  // unchanged; only the blocking behavior is gone.
  /**
   * 并发请求共用同一次在途构建（**快路径也算**）：旧实现只有冷扫 `rescanOnce` 做了在途合并，
   * 签名快路径每次请求各做一遍"定位 + 十几次 stat + 整轮 assemble"；而 TTL 只有 3s，
   * 面板刚打开/切页那阵最容易并发。合并后两端拿到的是同一份 payload（也与序列化缓存对得上）。
   */
  let buildInFlight = null;

  async function buildInventory(options) {
    // 模型供应商可能迟迟不返回。两种请求在进入壁纸缓存之前分流，互不等待。
    if (options && options.only === 'models') {
      try {
        const models = typeof readModelCatalog === 'function' ? await readModelCatalog() : [];
        return { models: Array.isArray(models) ? models : [] };
      } catch { return { models: [] }; }
    }
    if (inventoryCache && Date.now() - inventoryCache.t < INVENTORY_TTL_MS) {
      return inventoryCache.payload;
    }
    if (buildInFlight) return buildInFlight;
    const inFlight = buildInventoryNow();
    buildInFlight = inFlight;
    try {
      return await inFlight;
    } finally {
      if (buildInFlight === inFlight) buildInFlight = null;
    }
  }

  async function buildInventoryNow() {
    // 完整构建只在启动首载、手动刷新、审批/删除后重拉或签名变化时发生：这里重新做一次
    // locate + owningLibraries，让「新装 Steam 库 / 手动刷新」能立刻发现新根；常态 30s 签名
    // 探针不走到这里（见 signatureP 复用扫描根）。steamProbeDirsP 自带 60s TTL，且这里
    // 不依赖它兜底每次探针的库发现。
    const installDir = await locateWallpaperEngineP();
    // 快路径也要走一次（同一个判据、十几次 stat 之外多半只是两次探测），否则重启后
    // 第一次请求拿到的是索引里没有的旧状态：自动带出的目录要等下一次真扫描才出现。
    adoptWeAssetsDir(installDir);
    const libraryDirs = await owningLibrariesP();
    rememberScanRoots(installDir, libraryDirs);
    const sig = await scanSignatureP(installDir, libraryDirs);
    const index = await loadIndex();
    if (index && sig && index.sig === sig) {
      // ② 快路径：库没动 ⇒ 零 fs 探测，照既有原料重组（token 重新铸造、mediaMap 重播）。
      const payload = await assembleInventory(index.we, index.probes, installDir, libraryDirs, false, sig);
      // 上传、播放列表/文件夹这类不进扫描签名的内容若已变化，本次重组会算出新的内容版本；
      // 同步内存索引，避免客户端刚拿到的 revision 被下一拍探针判成“不同”而重复拉全量。
      if (index.rev !== payload.inventoryRevision) index.rev = payload.inventoryRevision;
      // 本次现组装的新载荷；并发请求已由 buildInventory 的在途合并收口，写的是同一次构建的结果。
      inventoryCache = { t: Date.now(), payload };
      if (Date.now() - index.builtAt > INVENTORY_REVALIDATE_MS) scheduleRescan();
      return payload;
    }
    // ③' 索引对不上（或磁盘上还没有索引）：**这一次必须同步扫完**。
    //     对不上 = 库变了（见文件头的 ⚠️），回旧载荷会把别的库端出去；冷启动那一次躲不掉。
    return rescanOnce();
  }

  /**
   * 探针用的扫描根：TTL 内复用最近一次完整扫描/磁盘索引里的 installDir + libraryDirs，
   * 不调用 locateWallpaperEngineP()/owningLibrariesP()（Steam 库发现）；没有可用索引或 TTL
   * 过期才做一次低频兜底发现。首次没有索引的冷启动仍会正常发现。
   */
  function scanRootsForProbe() {
    const now = Date.now();
    if (scanRootsState && now - scanRootsState.discoveredAt < SCAN_ROOTS_TTL_MS) return Promise.resolve(scanRootsState);
    if (scanRootsInFlight) return scanRootsInFlight;
    // 与 rescanOnce 同样的单飞形状：外层同步登记在途 Promise，finally 在回调里清掉（不把 await
    // 跨在变量赋值之间）；这样并发探针共用一次低频发现，也不会触发 require-atomic-updates。
    const p = (async () => {
      // 重启后或刚发生完整扫描：优先复用磁盘索引里那次扫描的根（索引本身也只在完整扫描时写）。
      const index = await loadIndex();
      const indexAt = Number(index && (index.rootsAt || index.builtAt)) || 0;
      if (index && indexAt > 0 && now - indexAt < SCAN_ROOTS_TTL_MS) {
        return rememberScanRoots(index.installDir, index.libraryDirs, indexAt);
      }
      // 首次无可用索引 / 低频窗口已过：才重新发现一次 Steam 安装与库根。
      const installDir = await locateWallpaperEngineP();
      const libraryDirs = await owningLibrariesP();
      return rememberScanRoots(installDir, libraryDirs, now);
    })().finally(() => { if (scanRootsInFlight === p) scanRootsInFlight = null; });
    scanRootsInFlight = p;
    return p;
  }

  /**
   * 轻量扫描探测：只做 scanSignatureP（对扫描根做少量 stat），不枚举项目、不探测媒体、
   * 不组装清单；常态也不做 Steam 库发现——复用上次完整扫描/索引里的 installDir/libraryDirs。
   * 返回 `{ signature, revision }`：客户端每 30s 调它一次，任一变化才拉全量 `/inventory`。
   * signature 覆盖根目录增删；revision（索引进度允许时）覆盖已有条目内部改动与播放列表/文件夹。
   * 索引超过既有复核窗口时，在这里启动一次后台重扫：内容没变则 revision 不变（客户端不重拉），
   * 变了则下一拍探针携带新 revision（客户端只重拉一次）。这样轻量探针不会绕过 SWR 复核。
   *
   * 为什么挂在 buildInventory 函数上而不是新增一个注入键：宿主接线/子包启动表/路由 DEPS 都已有
   * 这份 builder，挂成属性无需改它们；老宿主没有这个属性时路由会回落到原来的整库响应。
   * 与 buildInventoryNow 用同一组输入与同一个 scanSignatureP，保证全量载荷里的 scanSignature
   * 与探测值可直接逐字比较（Steam 工坊根目录、本地 projects、WallpaperMachine 库的增删都计入）。
   */
  buildInventory.signatureP = async function signatureP() {
    const roots = await scanRootsForProbe();
    const sig = await scanSignatureP(roots.installDir, roots.libraryDirs);
    // 探测到库变了时，顺手作废 3s 内存缓存：否则客户端紧接着拉 /inventory 可能拿到旧载荷
    // 与旧 scanSignature，要再等一个 30s 轮询周期才真正同步。只清与本次签名不符的缓存。
    if (inventoryCache && inventoryCache.payload && inventoryCache.payload.scanSignature !== sig) {
      inventoryCache = null;
    }
    const index = await loadIndex();
    let revision = '';
    if (index && sig && index.sig === sig) {
      revision = index.rev || '';
      // 恢复既有 stale-while-revalidate：旧客户端靠 30s 完整 /inventory 走到这里；现在只发轻量
      // 探针，必须由探针显式启动后台复核，否则改已有 project.json / 原地覆盖媒体永远不刷新。
      if (Date.now() - index.builtAt > INVENTORY_REVALIDATE_MS) scheduleRescan();
    }
    return { signature: sig, revision };
  };

  return buildInventory;
}

/**
 * 从盘上的 `inventory-index.json` 读「上次清单扫描到的 **WE 库 scene 源**条数」—— 帧缓存
 * 孤儿回收用它当「源集合不完整 ⇒ 整轮不清」的期望值（见
 * `lib/media/frames-orphan-sweep.js` 的安全底线 3）。
 *
 * 返回 `null` = 无可比基线（首次运行 / 索引损坏 / 版本不符 / 缓存目录读不到）—— 调用方据此
 * **不设期望**，而不是把「没有索引」当成「0 个源」。**绝不抛**：它只是回收的兜底，索引是优化
 * 不是正确性的一部分。
 * @param {() => string} cacheBaseDir 缓存根访问器（`lib/kernel/data-dir.js` 的解析链）
 * @returns {Promise<number|null>}
 */
export async function readIndexSceneSourceCount(cacheBaseDir) {
  try {
    const dir = typeof cacheBaseDir === 'function' ? cacheBaseDir() : cacheBaseDir;
    if (!dir) return null;
    const raw = JSON.parse(await readFile(join(dir, INDEX_FILE), 'utf8'));
    if (!raw || raw.v !== INDEX_VERSION || !Array.isArray(raw.we)) return null;
    return raw.we.filter((w) => w && typeof w === 'object' && w.type === 'scene'
      && typeof w.fileAbs === 'string' && w.fileAbs).length;
  } catch { return null; }
}

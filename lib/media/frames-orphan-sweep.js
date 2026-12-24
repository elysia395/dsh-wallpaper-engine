/**
 * frames-orphan-sweep.js —— `cache/frames/` 的**孤儿回收**（帧缓存族的清扫器）。
 *
 * ## 为什么不能按体积 / mtime-LRU 裁剪
 *
 * `frames/` 里三类产物的键都由 `lib/cache-keys.js` 的唯一入口现算（`<ns>_<sha256(abs) 前 16 hex>_<mtime>`）
 * （`lib/cache-keys.js`）。键**不可逆**（该模块不变量 2：清理一律按子目录整删、读侧一律现算），
 * 所以「这份产物还能不能被命中」只能靠**枚举全部源、现算键**得出。
 *
 * 按体积 LRU 删会误删在用产物：一份「一年前抓帧、之后再没重抓」的壁纸，最旧的那份恰恰是
 * **在用**的那份。GPU 帧被删 = `/scene-frame` 404 → 回落作者预览图 / 空态，**只有实时渲染重新
 * 抓帧才自愈**（关掉实时渲染的用户就是可见降级）。
 *
 * ## 做法
 *
 * 目录为空时没有候选文件，直接结束。非空时枚举全部 scene 源（WE 库 + 上传库，
 * 两者都会发 scene-frame / scene-video / scene-audio token），现算三族键得到
 * 「仍可命中集合」，**只删集合外的产物**。
 *
 * `maxBytes` 是**单轮删除量上限**（不是「保留到多少字节」）：孤儿按 mtime 旧→新排，每轮删到
 * 上限用完即停，剩下的孤儿下一轮继续 —— 它只用来避免超大目录里一次删上万个文件卡住启动。
 *
 * ## 安全底线（任何一条不满足都宁可留着垃圾）
 *
 *   1. **枚举 / stat 失败 ⇒ 整轮不清**。源集合缺一个就会把在用产物当孤儿删掉，所以「读不到」
 *      一律不等于「没有」—— 这与 `lib/fs-paths.js` 的 `isContainedRealStrict` 同一条纪律。
 *      「VDF 已确认拥有 WE 的库根」与「上传库根」在枚举前逐个**严格**探测：非 ENOENT 直接抛；
 *      ENOENT 同样整轮放弃（离线盘与「库被删」不可区分 ⇒ 宁可留着垃圾，清理延后，不删是对的）。
 *      启发式候选根（`E:\SteamLibrary`、WSL 的 `/mnt/*`、macOS 的 `/Volumes/*`）**不**走这条
 *      严格探测 —— 普通 Linux 上读不到 `/mnt` 很常见，严格化会让回收永不运行；它们只是「候选」，
 *      不是「已确认拥有的库」。
 *   2. **源集合为空 ⇒ 整轮不清**（同上：无法证明任何产物是孤儿）。
 *   3. **源集合不完整 ⇒ 整轮不清**（严格枚举出的 **WE scene 源**条数对不上上次清单扫描的
 *      `expectedSourceCount` 时；上传库的计数不参与 —— 它的根已由第 1 条严格担保）。
 *   4. **永不碰 `live-frames/`**：它的键 `<customIdFromAbs(abs)>.jpg` **不含 mtime**，写盘是原地
 *      覆盖（`lib/media/live-frame.js`），源变化不产生新文件 —— 按 LRU 淘汰它，删掉的恰恰是
 *      最久没重抓、因而最可能仍在用的启动垫底图。
 *   5. **永不删本进程在途临时名**（`.tmp<pid><6 位序号>`，`lib/kernel/config.js` 的 `atomicTmpPath`）——
 *      删掉会打断正在写的抓帧 / 提取。
 *   6. **保守**：只删「能证明是死键」的名字（现键形态但不在在用集合里）+「现键构造器永远产不出」
 *      的已知旧形态（`lf1_` 前缀 / base64 键体）。**不删「一切不在白名单里的」**，以免误删用户
 *      自己放进来的东西或未来版本前缀的产物。
 *
 * ## 依赖纪律
 *
 * 本模块只 import `node:*` 与相对路径；**绝不** import `lib/index.js`（依赖全部由调用方显式注入）。
 */
import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createSteamDiscoveryKit } from '../steam-discovery.js';
import { createWallpaperScanKit } from '../wallpaper-scan.js';
import { createUploadDirKit } from '../upload-dir.js';
import { isContainedRealStrict, isAbsentFsError, extOf } from '../fs-paths.js';

/** 现键形态：`^(lf2|sv1|sa1)_[0-9a-f]{16}_\d+(后缀)$`。不在在用集合里的**才**是可删死键。 */
const LIVE_KEY_RE = /^(lf2|sv1|sa1)_[0-9a-f]{16}_\d+(?:_gpu\.png|\.mp4|\.(?:mp3|ogg|oga|wav|m4a|flac|aac))$/;
/**
 * 已知旧形态（现键构造器**永远产不出**）—— 旧键体是 base64(绝对路径)，前缀是 `lf1_`。
 *
 * 实测（本机真实 `cache/frames/`）：升版后留下 4 份旧键共 21.5 MB，其中 3 份是
 * `sa1_RDpcU3RlYW1c…` 形态 —— 前缀是**当前**的 `sa1_`，只有键体是旧的。只认 `lf1_` 前缀会
 * 漏掉它们，于是这批垃圾永远留着。
 *
 * 判据要**可证**而不是"看着像"：键体必须能 base64 解码成一条**绝对路径**且往返一致。
 * 现键体是 16 位 hex，解码出来是乱码、往返也对不上 ⇒ 两者不会混淆。
 * @param {string} name
 * @returns {boolean}
 */
function isLegacyKeyName(name) {
  if (/^lf1_/.test(name)) return true;
  const m = /^(?:lf1|lf2|sv1|sa1)_(.+?)_(\d+)(?:_gpu\.png|\.mp4|\.(?:mp3|ogg|oga|wav|m4a|flac|aac))$/.exec(name);
  if (!m) return false;
  const body = m[1];
  if (/^[0-9a-f]{16}$/.test(body)) return false;   // 现键体：不是旧形态
  let decoded;
  try { decoded = Buffer.from(body, 'base64').toString('utf8'); } catch { return false; }
  if (!decoded) return false;
  // 必须往返一致（排除"恰好能解码的乱码"）且看起来是绝对路径（盘符 / UNC / POSIX）。
  const roundTrip = Buffer.from(decoded, 'utf8').toString('base64').replace(/=+$/, '');
  if (roundTrip !== body.replace(/=+$/, '')) return false;
  return /^[a-zA-Z]:[\\/]/.test(decoded) || /^\\\\/.test(decoded) || /^\//.test(decoded);
}
/** 本进程在途临时名后缀：`.tmp<pid><6 位序号>`。 */
const ownTmpRe = () => new RegExp('\\.tmp' + process.pid + '\\d*$');

/** 三族命名空间与它们各自可能的后缀（与三个键构造点一致）。 */
const NS_SUFFIXES = /** @type {Array<[string, string[]]>} */ ([
  ['lf2', ['_gpu.png']],
  ['sv1', ['.mp4']],
  ['sa1', ['.mp3', '.ogg', '.oga', '.wav', '.m4a', '.flac', '.aac']],
]);

/**
 * 建一套**严格模式**的源枚举器：任何 I/O 失败都抛（⇒ 回收整轮放弃），而不是像生产扫描那样
 * 静默跳过。
 *
 * 为什么必须自己建一套、而不是复用内核那两套：生产扫描的口径是「读不到就当没有」—— 对**放行**
 * 方向安全（少列一张壁纸只是列表里少一条）。但回收是**删除**方向：把「读不到」当成「这个源不
 * 存在」，就会把它名下的在用产物判成孤儿删掉。所以这条链路要的是相反的保证。
 *
 * ⚠️ 这也意味着**枚举比生产扫描贵**（任何一次失败都要整轮重来）。回收每 3 秒后的启动清扫只跑
 * 一次，且整轮放弃的代价只是「垃圾留着」，因此这个取舍是对的。
 *
 * @param {object} deps
 * @param {string} deps.WE_APPID 工坊 appid（`steamapps/workshop/content/<appid>`）
 * @param {() => string} deps.uploadDir 上传库目录（访问器：运行期可被 /upload-dir 改写）
 * @returns {() => Promise<Array<{type?:string, fileAbs?:string, origin?:'we'|'uploads'}>>} 抛错即整轮放弃
 */
export function createStrictSourceEnumerator(deps) {
  const { WE_APPID, uploadDir } = deps;
  /** 严格钩子：一律抛 ⇒ 任何**枚举**失败都让整轮失败。 */
  const onIoError = (e) => { throw e; };
  const containedReal = isContainedRealStrict;

  /**
   * 存在性探测用**宽口径**（读不到一律当「不存在」），与严格枚举分工：
   *
   *   · **探测**（`pathExistsP`）问的是「这个候选路径在不在」—— 候选清单里本来就有一堆
   *     猜想出来的路径（`E:\SteamLibrary`、WSL 的 `/mnt/x`、各盘符下的 Steam 根）。把
   *     「读不到」当成「不在」在这里是**对的**：一个不存在的盘符本来就该被跳过。
   *     实测：沙箱里 `stat('E:\\SteamLibrary')` 回的是 `UNKNOWN` 而不是 `ENOENT`
   *     （整个卷不存在），若按严格口径抛，回收会**永远跑不起来**。
   *   · **枚举**（`readdir` / `readProjectP` / `stat` 真实源）问的是「已确认存在的目录里
   *     有哪些壁纸」—— 那里读不到就必须整轮放弃，否则漏掉一个源就会把在用产物判成孤儿。
   *     这条由 `onIoError` 与 `containedReal` 承担，不是这里。
   */
  const pathExistsP = async (p) => { try { await stat(p); return true; } catch { return false; } };
  const isFileP = async (p) => { try { return (await stat(p)).isFile(); } catch { return false; } };
  const isDirectoryP = async (p) => { try { return (await stat(p)).isDirectory(); } catch { return false; } };

  /**
   * **严格根**探针（删除型调用方专用）：只给「VDF 已确认拥有 WE 的库根」（扫描套件的
   * `scanRootsP` 里那一条）与「上传库根」用。
   *
   * 与上面的宽口径 `pathExistsP` 相反：任何异常（**含 ENOENT**）都往外抛 ⇒ 整轮放弃。
   * 为什么 ENOENT 也抛：那个根在「上一次探测 / VDF 记录」里已经确认拥有 WE，此刻读不到只可能
   * 是离线盘、盘符被拔、或权限变化 —— 与「库被删」不可区分。按本模块「宁可留着垃圾」的纪律：
   * 本轮不删，等盘回来下一轮再清。代价是**清理延后**，不删是对的。
   * ⚠️ 启发式候选根（`E:\SteamLibrary`、`/mnt/x`、`/Volumes/*`）**绝不**用这个探针：它们本来
   * 就是猜的，读不到是常态（见 `lib/steam-discovery.js` 里 `/mnt` / `/Volumes` 的注释）。
   */
  const mustExistP = async (p) => {
    const st = await stat(p);
    if (!st.isDirectory()) {
      const e = new Error('根不是目录（不当作「没有这个库」）：' + p);
      /** @type {any} */ (e).code = 'ENOTDIR';
      throw e;
    }
    return true;
  };

  const discovery = createSteamDiscoveryKit({ WE_APPID, pathExistsP, onIoError });
  const scan = createWallpaperScanKit({
    WE_APPID, pathExistsP, isFileP, isDirectoryP, extOf,
    schemeToCss: (v) => String(v == null ? '' : v),
    onIoError, containedReal,
    // 只对「VDF 已确认拥有 WE 的库根」生效：workshop content 根读不到 ⇒ 整轮放弃。
    mustExistP,
  });
  const uploads = createUploadDirKit({
    defaultUploadDir: uploadDir, resolveUploadDir: uploadDir,
    ensureDir: () => {}, pathExistsP,
    // 上传库根的严格探测（读不到 ≠ 上传库为空 ⇒ 整轮放弃）。
    mustExistP,
    moveFileP: async () => true, enqueueConfigWrite: async (fn) => fn(),
    readConfig: () => ({}), writeConfig: () => {},
    readProjectP: scan.readProjectP, resolveSceneMainFileP: scan.resolveSceneMainFileP,
    SCAN_CHUNK: scan.SCAN_CHUNK,
    onIoError, containedReal,
  });

  return async function enumerateSourcesP() {
    const out = [];
    // ⚠️ `enumerateWallpapersAsync(installDir, libraryDirs)` 要**显式给这两个参数**（内核的
    // 调用点是从内核自己的发现族取的）；这里自建一套严格实例，所以自己推导一次。
    const installDir = await discovery.locateWallpaperEngineP();
    const libraryDirs = await discovery.owningLibrariesP();
    const fromLibrary = await scan.enumerateWallpapersAsync(installDir, libraryDirs);
    // `origin` 让回收器能只拿 **WE 库**的 scene 源数去对 `expectedSourceCount`：上传库的
    // 计数不进磁盘索引（每次请求现扫），拿它当期望值会常年对不上；上传库的完整性由它自己的
    // 根严格探测担保。
    for (const w of fromLibrary) out.push({ type: w.type, fileAbs: w.fileAbs, origin: 'we' });
    const fromUploads = await uploads.enumerateUploadsP(uploadDir());
    for (const w of fromUploads) out.push({ type: w.type, fileAbs: w.fileAbs, origin: 'uploads' });
    return out;
  };
}

/**
 * 建一次孤儿回收套件。
 *
 * @param {object} deps
 * @param {() => string} deps.frameCacheDir 帧缓存目录（`cacheBaseDir()/frames`）
 * @param {() => Promise<Array<{type?:string, fileAbs?:string, origin?:'we'|'uploads'}>>} deps.enumerateSourcesP
 *   枚举全部**源**（WE 库 + 上传库）；只取 `type === 'scene'` 且有 `fileAbs` 的。
 *   **抛错 ⇒ 整轮不清**（用 `createStrictSourceEnumerator` 建，或守卫注入）。
 * @param {(ns:string, abs:string, mtime:number) => string} deps.cacheKeyFor 键派生（唯一真源）
 * @param {number|(() => number|Promise<number|null>)} [deps.expectedSourceCount]
 *   期望的 **WE（工坊库）scene 源条数**（上次清单扫描落盘在 `inventory-index.json` 的计数，
 *   见 `lib/inventory.js` 的 `readIndexSceneSourceCount`）。数字或访问器（生产传访问器：启动时
 *   磁盘索引可能还没落盘，取值必须推迟到每轮清扫）；拿不到 / 返回 `null` ⇒ 不设期望
 *   （首次运行没有可比基线）。给定时与本次严格枚举的 WE scene 源数对不上 ⇒ 整轮放弃。
 * @param {number} [deps.maxBytes] **单轮删除量上限**：孤儿按 mtime 旧→新排，本轮删到累计
 *   `deletedBytes` 再删一个就超上限即停；缺省 `Infinity` = 全部回收，剩下的孤儿下一轮继续。
 * @param {number} [deps.minAgeMs] 刚写出的产物不删（可能是在途任务的产物）
 */
export function createFramesOrphanSweepKit(deps) {
  const {
    frameCacheDir, enumerateSourcesP, cacheKeyFor,
    expectedSourceCount, maxBytes = Infinity, minAgeMs = 0,
  } = deps;

  /**
   * 现算「仍可命中集合」：每个 scene 源 × 三族命名空间 × 各自的后缀。
   *
   * 源 stat 失败的两种情况要分开：
   *   · **真的不存在**（`ENOENT` / `ENOTDIR`）：枚举与本次 stat 之间源被删了（并发删壁纸 /
   *     工坊更新）。它的产物确实再也不会被命中，但本轮**不删** —— 少一个源就少一批「在用」
   *     键，在用集合不完整时删孤儿不安全。整轮放弃，等下一轮源集合稳定了再收。
   *   · **其它 I/O 错误**（EACCES / EBUSY / UNKNOWN）：同样整轮放弃（读不到 ≠ 没有）。
   * 两条都走「整轮放弃」，所以这里统一抛，由 `sweepP` 记成 `skipped`。
   */
  async function liveKeySet(sources) {
    const live = new Set();
    for (const w of sources) {
      if (!w || w.type !== 'scene' || typeof w.fileAbs !== 'string' || !w.fileAbs) continue;
      let st;
      try { st = await stat(w.fileAbs); }
      catch (e) {
        // 「不存在」与「读不到」在这里同属整轮放弃；区分只为了让日志说清原因。
        // `cause` 带原错误：排查时能看到真正的 errno，而不是只看到这句包装文案。
        throw new Error((isAbsentFsError(e) ? '源在枚举后被删除：' : '源读取失败：') + w.fileAbs + ' — ' + String((e && e.message) || e), { cause: e });
      }
      const mtime = st.mtimeMs;
      for (const [ns, suffixes] of NS_SUFFIXES) {
        const key = cacheKeyFor(ns, w.fileAbs, mtime);
        for (const sfx of suffixes) live.add(key + sfx);
      }
    }
    return live;
  }

  /**
   * 跑一轮孤儿回收。
   * @returns {Promise<{skipped:boolean, reason?:string, removed:number, bytes:number, scanned:number}>}
   */
  async function sweepP() {
    const dir = frameCacheDir();
    /** @type {string[]} */
    let names;
    try { names = await readdir(dir); } catch { return { skipped: false, removed: 0, bytes: 0, scanned: 0 }; }
    if (names.length === 0) return { skipped: false, removed: 0, bytes: 0, scanned: 0 };

    // ── 源集合：任何不完整都整轮放弃 ────────────────────────────────────────
    /** @type {Array<{type?:string, fileAbs?:string, origin?:'we'|'uploads'}>} */
    let sources;
    try { sources = await enumerateSourcesP(); }
    catch (e) { return { skipped: true, reason: 'enumerate-failed: ' + String((e && e.message) || e), removed: 0, bytes: 0, scanned: names.length }; }

    if (!Array.isArray(sources)) {
      return { skipped: true, reason: 'enumerate-returned-non-array', removed: 0, bytes: 0, scanned: names.length };
    }
    if (sources.length === 0) {
      return { skipped: true, reason: 'no-sources', removed: 0, bytes: 0, scanned: names.length };
    }
    // 兜底：源集合不完整 ⇒ 整轮放弃（见文件头底线 3）。`expectedSourceCount` 可以是数字，
    // 也可以是**访问器**（生产从磁盘索引读上次清单扫描的 scene 源数 —— 启动 3s 时索引可能还
    // 没落盘，取值必须推迟到每轮清扫）。只比对 **WE 库**的 scene 源：上传库的计数不进索引，
    // 拿它当期望值会常年对不上；上传库的完整性由它的根严格探测担保。
    let expected;
    try {
      const raw = typeof expectedSourceCount === 'function' ? await expectedSourceCount() : expectedSourceCount;
      expected = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
    } catch { expected = null; }   // 读不到期望值 = 无可比基线（首次运行 / 索引坏了），不设期望
    if (expected !== null) {
      const weSceneCount = sources.filter((w) => w && w.type === 'scene'
        && typeof w.fileAbs === 'string' && w.fileAbs
        && (w.origin === undefined || w.origin === 'we')).length;
      if (weSceneCount !== expected) {
        return { skipped: true, reason: 'source-count-mismatch: ' + weSceneCount + ' ≠ ' + expected, removed: 0, bytes: 0, scanned: names.length };
      }
    }

    /** @type {Set<string>} */
    let live;
    try { live = await liveKeySet(sources); }
    catch (e) { return { skipped: true, reason: 'source-stat-failed: ' + String((e && e.message) || e), removed: 0, bytes: 0, scanned: names.length }; }

    // ── 分拣：死键 / 旧形态 / 不动 ──────────────────────────────────────────
    const ownTmp = ownTmpRe();
    const now = Date.now();
    /** @type {Array<{name:string, size:number, mtime:number}>} */
    const orphans = [];
    let scanned = 0;
    for (const name of names) {
      scanned++;
      if (ownTmp.test(name)) continue;            // 底线 5：在途临时名永不删
      if (live.has(name)) continue;                // 在用产物：一格不动
      const isLiveForm = LIVE_KEY_RE.test(name);
      const isLegacy = isLegacyKeyName(name);
      if (!isLiveForm && !isLegacy) continue;      // 底线 6：未知形态不动（用户文件 / 未来前缀）
      let st;
      try { st = await stat(join(dir, name)); } catch { continue; }
      if (!st.isFile()) continue;
      if (minAgeMs > 0 && now - st.mtimeMs < minAgeMs) continue;  // 刚写出的可能是在途产物
      orphans.push({ name, size: st.size, mtime: st.mtimeMs });
    }

    // ── 删除：孤儿**全部**回收；给了上限时，按 mtime 旧→新删到**本轮删除量**用完即停 ──
    // （上限只作用在**孤儿之间**；在用产物从不参与排序，也永不因上限被删）
    //
    // ⚠️ `maxBytes` 是**单轮删除量上限**，不是「把 frames/ 收敛到多少字节」：每轮最多删这么多，
    // 剩下的孤儿下一轮继续。旧实现把它当「保留量」（孤儿总量 ≤ 上限就一个都不删）⇒ 生产配置
    // （2 GiB）下几乎永远不回收；反过来孤儿总量真超过 2 GiB 时又会从最旧一路删到只剩 2 GiB
    // （可能一次删掉几千个文件）。两种形态都与「避免超大目录里一次删上万个文件卡住启动」相反。
    //
    // 为什么这里**没有** pruneCacheDirBySize 那条「永不删最新的一份」：那条纪律保护的是
    // 「猜不准谁在用」的体积裁剪（最新那份可能刚写、正在被读）。这里的孤儿是**证明过的死键**
    // —— 它的源已不存在，或源的 mtime 已变（现算的键对不上）⇒ 再没有任何读侧能命中它。
    orphans.sort((a, b) => a.mtime - b.mtime);
    let removed = 0;
    let bytes = 0;
    for (const o of orphans) {
      // 上限判定在**删之前**：再删一个就会超 ⇒ 停（剩下的孤儿下一轮再说）。
      // 例外：本轮还一个都没删（`bytes === 0`）时允许删掉第一份 —— 否则单份体积大于上限的
      // 孤儿永远删不掉（饿死）。缺省 `Infinity` = 孤儿全部回收。
      if (maxBytes !== Infinity && bytes > 0 && bytes + o.size > maxBytes) break;
      try { await unlink(join(dir, o.name)); } catch { continue; }
      removed++;
      bytes += o.size;
    }
    return { skipped: false, removed, bytes, scanned };
  }

  return { sweepP };
}
